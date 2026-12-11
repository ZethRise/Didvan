use std::time::Duration;

use didvan_db::Database;
use didvan_shared::AlertSeverity;
use didvan_zurvan::ZurvanBridge;
use serde_json::Value;

use crate::telemetry::EventBus;

#[allow(clippy::too_many_lines)]
pub fn spawn_accounting_task(db: Database, zurvan: ZurvanBridge, events: EventBus) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(10));
        loop {
            interval.tick().await;

            if let Ok(stats) = zurvan.api.query_stats(true).await {
                for item in stats.users {
                    if item.bytes_up == 0 && item.bytes_down == 0 {
                        continue;
                    }
                    if let Ok(Some((user_id, status, limit, used))) = db
                        .record_user_traffic_delta(&item.name, item.bytes_up, item.bytes_down)
                        .await
                        && status == "active"
                        && limit > 0
                        && used >= limit
                    {
                        let _ = db.update_user_status(user_id, "limited").await;
                        let _ = zurvan.api.remove_user(&item.name).await;
                        events.publish_alert(
                            AlertSeverity::Warning,
                            "Quota Exceeded",
                            format!("User '{}' reached traffic cap and was suspended", item.name),
                        );
                    }
                }
                let mut inbound_disabled = false;
                for item in stats.inbounds {
                    if item.bytes_up == 0 && item.bytes_down == 0 {
                        continue;
                    }
                    if let Ok(Some((inbound_id, is_enabled, limit, used))) = db
                        .record_inbound_traffic_delta(&item.name, item.bytes_up, item.bytes_down)
                        .await
                        && is_enabled
                        && limit > 0
                        && used >= limit
                    {
                        let _ = db.set_inbound_enabled(inbound_id, false).await;
                        inbound_disabled = true;
                        events.publish_alert(
                            AlertSeverity::Warning,
                            "Inbound Traffic Cap Reached",
                            format!("Inbound '{}' reached its total flow cap and was disabled", item.name),
                        );
                    }
                }
                if let Ok(expired_inbounds) = db.expire_overdue_inbounds().await {
                    for tag in expired_inbounds {
                        inbound_disabled = true;
                        events.publish_alert(
                            AlertSeverity::Warning,
                            "Inbound Expired",
                            format!("Inbound '{tag}' expired and was disabled"),
                        );
                    }
                }
                if inbound_disabled
                    && let (Ok(inbounds), Ok(outbounds), Ok(rules), Ok(rule_sets), Ok(users), Ok(bindings)) = (
                        db.list_inbounds().await,
                        db.list_outbounds().await,
                        db.list_routing_rules().await,
                        db.list_rule_sets().await,
                        db.list_users().await,
                        db.list_all_user_inbound_bindings().await,
                    )
                {
                    let dns = match db.get_setting("split_dns_config").await.ok().flatten() {
                        Some(raw) => serde_json::from_str(&raw)
                            .unwrap_or_else(|_| crate::config_gen::default_split_dns()),
                        None => crate::config_gen::default_split_dns(),
                    };
                    let toml = crate::config_gen::synthesize_zurvan_toml(
                        &inbounds,
                        &outbounds,
                        &rules,
                        &rule_sets,
                        &dns,
                        &users,
                        &bindings,
                        zurvan.api.base_url(),
                        None,
                    );
                    let _ = zurvan.api.trigger_reload(&toml).await;
                }
            }

            if let Ok(reset_count) = db.run_scheduled_traffic_resets().await
                && reset_count > 0
            {
                events.publish_alert(
                    AlertSeverity::Info,
                    "Scheduled Traffic Reset",
                    format!("Reset periodic traffic counters for {reset_count} record(s)"),
                );
            }

            if let Ok(expired_users) = db.expire_overdue_users().await {
                for username in expired_users {
                    let _ = zurvan.api.remove_user(&username).await;
                    events.publish_alert(
                        AlertSeverity::Warning,
                        "Subscription Expired",
                        format!("User '{username}' expired and was revoked from Zurvan Core"),
                    );
                }
            }
        }
    });
}

fn validate_webhook_url(raw: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(raw.trim()).map_err(|e| format!("invalid webhook URL: {e}"))?;
    if !matches!(url.scheme(), "https" | "http") {
        return Err("webhook URL must use http or https".to_owned());
    }
    let Some(host) = url.host_str() else {
        return Err("webhook URL missing host".to_owned());
    };
    let lower = host.to_ascii_lowercase();
    let tld = lower.rsplit('.').next().unwrap_or("");
    if lower == "localhost" || matches!(tld, "localhost" | "local" | "internal") {
        return Err("webhook host points to a local or internal address".to_owned());
    }
    let clean_host = lower.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = clean_host.parse::<std::net::IpAddr>() {
        let forbidden = match ip {
            std::net::IpAddr::V4(v4) => {
                v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified()
                    || v4.is_multicast()
                    || v4.is_broadcast()
            }
            std::net::IpAddr::V6(v6) => {
                v6.is_loopback()
                    || v6.is_unspecified()
                    || v6.is_multicast()
                    || (v6.segments()[0] & 0xfe00) == 0xfc00
                    || (v6.segments()[0] & 0xffc0) == 0xfe80
            }
        };
        if forbidden {
            return Err("webhook IP address is in a blocked private or loopback range".to_owned());
        }
    }
    Ok(url)
}

#[allow(clippy::too_many_lines)]
pub async fn dispatch_notification(
    channel_type: &str,
    config_json: &str,
    title: &str,
    body: &str,
) -> Result<(), String> {
    let cfg: Value = serde_json::from_str(config_json)
        .map_err(|e| format!("invalid channel config JSON: {e}"))?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())?;

    match channel_type {
        "discord" => {
            let raw_url = cfg
                .get("webhook_url")
                .and_then(Value::as_str)
                .ok_or_else(|| "missing webhook_url".to_owned())?;
            let url = validate_webhook_url(raw_url)?;
            let resp = client
                .post(url)
                .json(&serde_json::json!({
                    "content": format!("**{title}**\n{body}"),
                }))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!("Discord webhook returned {}", resp.status()));
            }
            Ok(())
        }
        "telegram" => {
            let bot_token = cfg
                .get("bot_token")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "missing bot_token".to_owned())?;
            let chat_id = cfg
                .get("chat_id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "missing chat_id".to_owned())?;
            let tg_url = format!("https://api.telegram.org/bot{bot_token}/sendMessage");
            let resp = client
                .post(&tg_url)
                .json(&serde_json::json!({
                    "chat_id": chat_id,
                    "text": format!("{title}\n\n{body}"),
                }))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!("Telegram API returned {}", resp.status()));
            }
            Ok(())
        }
        "slack" => {
            let raw_url = cfg
                .get("webhook_url")
                .or_else(|| cfg.get("url"))
                .and_then(Value::as_str)
                .ok_or_else(|| "missing webhook_url".to_owned())?;
            let url = validate_webhook_url(raw_url)?;
            let resp = client
                .post(url)
                .json(&serde_json::json!({
                    "text": format!("*{title}*\n{body}"),
                }))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!("Slack webhook returned {}", resp.status()));
            }
            Ok(())
        }
        "smtp" | "email" => {
            let raw_url = cfg
                .get("relay_url")
                .or_else(|| cfg.get("url"))
                .and_then(Value::as_str)
                .ok_or_else(|| "missing relay_url for email notification".to_owned())?;
            let to = cfg
                .get("to")
                .and_then(Value::as_str)
                .unwrap_or("admin@localhost");
            let url = validate_webhook_url(raw_url)?;
            let resp = client
                .post(url)
                .json(&serde_json::json!({
                    "to": to,
                    "subject": title,
                    "text": body,
                }))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!("Email relay returned {}", resp.status()));
            }
            Ok(())
        }
        "webhook" => {
            let raw_url = cfg
                .get("url")
                .and_then(Value::as_str)
                .ok_or_else(|| "missing url".to_owned())?;
            let url = validate_webhook_url(raw_url)?;
            let resp = client
                .post(url)
                .json(&serde_json::json!({
                    "source": "didvan",
                    "title": title,
                    "message": body,
                }))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!("Webhook returned {}", resp.status()));
            }
            Ok(())
        }
        other => Err(format!("unsupported channel type: {other}")),
    }
}
