use didvan_shared::{AlertSeverity, SplitDnsConfig, ZurvanDynamicUser};
use serde_json::Value;
use uuid::Uuid;

use crate::config_gen::{
    default_split_dns, derive_live_credential, normalize_zurvan_protocol, synthesize_zurvan_toml,
};
use crate::error::ApiError;
use crate::state::AppState;

const DNS_SETTINGS_KEY: &str = "split_dns_config";

pub async fn synthesize_current_config(state: &AppState) -> Result<String, ApiError> {
    let _ = state.db.ensure_local_node().await?;
    let inbounds = state.db.list_inbounds().await?;
    let outbounds = state.db.list_outbounds().await?;
    let rules = state.db.list_routing_rules().await?;
    let rule_sets = state.db.list_rule_sets().await?;
    let users = state.db.list_users().await?;
    let bindings = state.db.list_all_user_inbound_bindings().await?;
    let dns = match state.db.get_setting(DNS_SETTINGS_KEY).await? {
        Some(raw) => serde_json::from_str::<SplitDnsConfig>(&raw).unwrap_or_else(|_| default_split_dns()),
        None => default_split_dns(),
    };
    let api_url = state.zurvan.api.base_url();
    Ok(synthesize_zurvan_toml(
        &inbounds, &outbounds, &rules, &rule_sets, &dns, &users, &bindings, api_url, None,
    ))
}

pub async fn auto_sync_zurvan(
    state: &AppState,
    author_admin_id: Option<Uuid>,
    summary: &str,
) -> Result<(), ApiError> {
    let config_toml = synthesize_current_config(state).await?;

    if state.zurvan.cli.is_available() {
        let tmp = tempfile::NamedTempFile::new()
            .map_err(|e| ApiError::Internal(format!("temp config file error: {e}")))?;
        tokio::fs::write(tmp.path(), &config_toml)
            .await
            .map_err(|e| ApiError::Internal(format!("failed to write temp config: {e}")))?;
        let tmp_path = tmp.path().to_string_lossy().into_owned();
        if let Ok(check_out) = state.zurvan.cli.check_config(&tmp_path).await
            && !check_out.success
        {
            let msg = if check_out.stderr.is_empty() {
                check_out.stdout
            } else {
                check_out.stderr
            };
            return Err(ApiError::BadRequest(format!(
                "zurvan config validation failed: {msg}"
            )));
        }
    }

    let config_path = state.zurvan.supervisor.config_path();
    if let Some(parent) = std::path::Path::new(config_path).parent()
        && !parent.as_os_str().is_empty()
    {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    let tmp_persist = format!("{config_path}.tmp");
    if tokio::fs::write(&tmp_persist, &config_toml).await.is_ok() {
        let _ = tokio::fs::rename(&tmp_persist, config_path).await;
    }

    let generation = if state.zurvan.cli.is_available() {
        let _ = state.zurvan.supervisor.restart().await;
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
        state
            .zurvan
            .api
            .health()
            .await
            .map_or(1_i64, |h| i64::try_from(h.generation).unwrap_or(1))
    } else if let Ok(generation) = state.zurvan.api.trigger_reload(&config_toml).await {
        i64::try_from(generation).unwrap_or(1)
    } else {
        1
    };

    let _ = state
        .db
        .insert_config_revision(generation, &config_toml, author_admin_id, summary)
        .await;
    let _ = sync_hy2_port_hopping_nft(state).await;
    state.events.publish_alert(
        AlertSeverity::Info,
        "Zurvan Config Synced",
        format!("{summary} (gen {generation})"),
    );
    Ok(())
}

async fn sync_hy2_port_hopping_nft(state: &AppState) -> Result<(), ()> {
    use std::fmt::Write;
    let inbounds = state.db.list_inbounds().await.map_err(|_| ())?;
    let mut redirects: Vec<(String, u16)> = Vec::new();
    for ib in inbounds
        .iter()
        .filter(|i| i.is_enabled && i.protocol == "hysteria2")
    {
        if let Ok(settings) = serde_json::from_str::<Value>(&ib.settings_json)
            && let Some(raw_hop) = settings
                .get("port_hopping")
                .or_else(|| settings.get("ports"))
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
        {
            for range in raw_hop.split(',').map(str::trim).filter(|s| !s.is_empty()) {
                if range.chars().all(|c| c.is_ascii_digit() || c == '-') {
                    redirects.push((range.to_owned(), ib.port));
                }
            }
        }
    }
    if redirects.is_empty() {
        return Ok(());
    }
    let mut script = String::from(
        "table inet didvan_hy2_hop\ndelete table inet didvan_hy2_hop\ntable inet didvan_hy2_hop {\n  chain prerouting {\n    type nat hook prerouting priority dstnat; policy accept;\n",
    );
    for (range, port) in redirects {
        let _ = writeln!(script, "    udp dport {range} redirect to :{port}");
    }
    script.push_str("  }\n}\n");

    let mut child = tokio::process::Command::new("nft")
        .arg("-f")
        .arg("-")
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|_| ())?;
    if let Some(mut stdin) = child.stdin.take() {
        use tokio::io::AsyncWriteExt;
        let _ = stdin.write_all(script.as_bytes()).await;
    }
    let _ = child.wait().await;
    Ok(())
}

pub async fn sync_user_live_add(state: &AppState, user_id: Uuid) {
    let Ok(Some(user)) = state.db.get_user_by_id(user_id).await else {
        return;
    };
    if !matches!(user.status.as_str(), "active" | "on_hold") {
        return;
    }
    let Ok(inbounds) = state.db.list_inbounds().await else {
        return;
    };
    let bindings = state
        .db
        .list_all_user_inbound_bindings()
        .await
        .unwrap_or_default();

    for ib in inbounds.iter().filter(|i| i.is_enabled) {
        let allowed = ib.allow_all_users
            || bindings
                .iter()
                .any(|b| b.enabled && b.user_id == user.id && b.inbound_id == ib.id);
        if !allowed {
            continue;
        }
        let proto = normalize_zurvan_protocol(&ib.protocol);
        let settings: Value = serde_json::from_str(&ib.settings_json).unwrap_or(Value::Null);
        let credential = derive_live_credential(proto, &settings, &ib.tag, user.id, &user.sub_token);
        let dyn_user = ZurvanDynamicUser {
            id: user.username.clone(),
            inbound_tag: ib.tag.clone(),
            credential,
        };
        let _ = state.zurvan.api.add_user(&dyn_user).await;
    }
}

pub async fn sync_user_live_remove(state: &AppState, username: &str) {
    let _ = state.zurvan.api.remove_user(username).await;
}
