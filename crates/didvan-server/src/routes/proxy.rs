use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use chrono::{Duration, Utc};
use didvan_shared::{
    AdminRole, AlertSeverity, CertificateView, CliCommandOutput, ConfigRevisionDetail,
    ConvertConfigRequest, CreateCertificateRequest, CreateRuleSetRequest, GeneratedConfigResponse,
    InboundRecord, OutboundRecord, RoutingRuleRecord, RuleSetRecord, SplitDnsConfig,
    UpsertInboundRequest, UpsertOutboundRequest, UpsertRoutingRuleRequest,
};
use uuid::Uuid;

use crate::auth::AuthContext;
use crate::config_gen::{default_split_dns, synthesize_zurvan_toml};
use crate::error::ApiError;
use crate::state::AppState;

const DNS_SETTINGS_KEY: &str = "split_dns_config";

pub async fn list_inbounds(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<Vec<InboundRecord>>, ApiError> {
    let items = state.db.list_inbounds().await?;
    Ok(Json(items))
}

pub async fn create_inbound(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<UpsertInboundRequest>,
) -> Result<(StatusCode, Json<InboundRecord>), ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if req.tag.trim().is_empty() || req.port == 0 {
        return Err(ApiError::BadRequest("tag and non-zero port are required".to_owned()));
    }
    if req.is_enabled && state.db.has_port_conflict(req.port, None).await? {
        return Err(ApiError::Conflict(format!(
            "port {} is already assigned to an enabled inbound",
            req.port
        )));
    }
    let node_id = state.db.ensure_local_node().await?;
    let created = state.db.create_inbound(node_id, &req).await?;
    state.events.publish_alert(
        AlertSeverity::Info,
        "Inbound Created",
        format!("{} ({}) on port {}", created.tag, created.protocol, created.port),
    );
    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn update_inbound(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<UpsertInboundRequest>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if req.is_enabled && state.db.has_port_conflict(req.port, Some(id)).await? {
        return Err(ApiError::Conflict(format!(
            "port {} is already assigned to another enabled inbound",
            req.port
        )));
    }
    let updated = state.db.update_inbound(id, &req).await?;
    if !updated {
        return Err(ApiError::NotFound("inbound not found".to_owned()));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete_inbound(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if !state.db.delete_inbound(id).await? {
        return Err(ApiError::NotFound("inbound not found".to_owned()));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_outbounds(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<Vec<OutboundRecord>>, ApiError> {
    let _ = state.db.ensure_local_node().await?;
    let items = state.db.list_outbounds().await?;
    Ok(Json(items))
}

pub async fn create_outbound(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<UpsertOutboundRequest>,
) -> Result<(StatusCode, Json<OutboundRecord>), ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if req.tag.trim().is_empty() {
        return Err(ApiError::BadRequest("outbound tag is required".to_owned()));
    }
    let node_id = state.db.ensure_local_node().await?;
    let created = state.db.create_outbound(node_id, &req).await?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn delete_outbound(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if !state.db.delete_outbound(id).await? {
        return Err(ApiError::NotFound("outbound not found".to_owned()));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_certificates(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<Vec<CertificateView>>, ApiError> {
    let items = state.db.list_certificates().await?;
    Ok(Json(items))
}

pub async fn create_certificate(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateCertificateRequest>,
) -> Result<(StatusCode, Json<CertificateView>), ApiError> {
    auth.require_role(AdminRole::Admin)?;
    let domain = req.domain.trim();
    if domain.is_empty() {
        return Err(ApiError::BadRequest("domain is required".to_owned()));
    }

    let (cert_pem, key_pem, expires_at) = if req.provider == "self_signed" {
        let certified = rcgen::generate_simple_self_signed(vec![domain.to_owned()])
            .map_err(|e| ApiError::Internal(format!("rcgen failed: {e}")))?;
        (
            certified.cert.pem(),
            certified.key_pair.serialize_pem(),
            Utc::now() + Duration::days(365),
        )
    } else {
        let cert = req
            .cert_pem
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| ApiError::BadRequest("cert_pem is required for custom/ACME import".to_owned()))?;
        let key = req
            .key_pem
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| ApiError::BadRequest("key_pem is required for custom/ACME import".to_owned()))?;
        (cert.to_owned(), key.to_owned(), Utc::now() + Duration::days(90))
    };

    let cert_enc = state
        .vault
        .encrypt(&cert_pem)
        .map_err(|e| ApiError::Internal(e.to_string()))?;
    let key_enc = state
        .vault
        .encrypt(&key_pem)
        .map_err(|e| ApiError::Internal(e.to_string()))?;

    let created = state
        .db
        .create_certificate(domain, &req.provider, &cert_enc, &key_enc, expires_at, req.auto_renew)
        .await?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn delete_certificate(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if !state.db.delete_certificate(id).await? {
        return Err(ApiError::NotFound("certificate not found".to_owned()));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_rule_sets(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<Vec<RuleSetRecord>>, ApiError> {
    let items = state.db.list_rule_sets().await?;
    Ok(Json(items))
}

pub async fn create_rule_set(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateRuleSetRequest>,
) -> Result<(StatusCode, Json<RuleSetRecord>), ApiError> {
    auth.require_role(AdminRole::Admin)?;
    let tag = req.tag.trim();
    if tag.is_empty() {
        return Err(ApiError::BadRequest("rule-set tag is required".to_owned()));
    }

    let safe_tag: String = tag
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let dir = std::env::temp_dir().join("didvan-rulesets");
    let _ = tokio::fs::create_dir_all(&dir).await;
    let output_path = dir.join(format!("{safe_tag}.zrs"));
    let mut rule_count = 0_i64;

    if let Some(raw) = req.raw_rules.as_deref().filter(|s| !s.trim().is_empty()) {
        rule_count = i64::try_from(
            raw.lines()
                .map(str::trim)
                .filter(|l| !l.is_empty())
                .count(),
        )
        .unwrap_or(0);
        let input_path = dir.join(format!("{safe_tag}.txt"));
        tokio::fs::write(&input_path, raw)
            .await
            .map_err(|e| ApiError::Internal(format!("failed to write rule-set input: {e}")))?;
        let in_str = input_path.to_string_lossy().into_owned();
        let out_str = output_path.to_string_lossy().into_owned();
        let _ = state.zurvan.cli.compile_rules(&in_str, &out_str).await;
    }

    let created = state
        .db
        .create_rule_set(
            tag,
            &req.source_type,
            req.source_url.as_deref(),
            &output_path.to_string_lossy(),
            &req.format,
            rule_count,
        )
        .await?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn delete_rule_set(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if !state.db.delete_rule_set(id).await? {
        return Err(ApiError::NotFound("rule-set not found".to_owned()));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_routing_rules(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<Vec<RoutingRuleRecord>>, ApiError> {
    let items = state.db.list_routing_rules().await?;
    Ok(Json(items))
}

pub async fn create_routing_rule(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<UpsertRoutingRuleRequest>,
) -> Result<(StatusCode, Json<RoutingRuleRecord>), ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if req.name.trim().is_empty() || req.outbound_tag.trim().is_empty() {
        return Err(ApiError::BadRequest("name and outbound_tag are required".to_owned()));
    }
    let node_id = state.db.ensure_local_node().await?;
    let created = state.db.create_routing_rule(node_id, &req).await?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn delete_routing_rule(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if !state.db.delete_routing_rule(id).await? {
        return Err(ApiError::NotFound("routing rule not found".to_owned()));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_dns_config(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<SplitDnsConfig>, ApiError> {
    let cfg = match state.db.get_setting(DNS_SETTINGS_KEY).await? {
        Some(raw) => serde_json::from_str::<SplitDnsConfig>(&raw).unwrap_or_else(|_| default_split_dns()),
        None => default_split_dns(),
    };
    Ok(Json(cfg))
}

pub async fn update_dns_config(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(cfg): Json<SplitDnsConfig>,
) -> Result<Json<SplitDnsConfig>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    let raw = serde_json::to_string(&cfg).map_err(|e| ApiError::Internal(e.to_string()))?;
    state.db.set_setting(DNS_SETTINGS_KEY, &raw).await?;
    Ok(Json(cfg))
}

pub async fn synthesize_config(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<GeneratedConfigResponse>, ApiError> {
    let _ = state.db.ensure_local_node().await?;
    let inbounds = state.db.list_inbounds().await?;
    let outbounds = state.db.list_outbounds().await?;
    let rules = state.db.list_routing_rules().await?;
    let rule_sets = state.db.list_rule_sets().await?;
    let dns = match state.db.get_setting(DNS_SETTINGS_KEY).await? {
        Some(raw) => serde_json::from_str::<SplitDnsConfig>(&raw).unwrap_or_else(|_| default_split_dns()),
        None => default_split_dns(),
    };

    let config_toml = synthesize_zurvan_toml(&inbounds, &outbounds, &rules, &rule_sets, &dns);
    Ok(Json(GeneratedConfigResponse {
        config_toml,
        inbound_count: inbounds.iter().filter(|i| i.is_enabled).count(),
        outbound_count: outbounds.len(),
        rule_count: rules.iter().filter(|r| r.is_enabled).count(),
    }))
}

pub async fn get_revision_detail(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<i64>,
) -> Result<Json<ConfigRevisionDetail>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    let rev = state
        .db
        .get_config_revision(id)
        .await?
        .ok_or_else(|| ApiError::NotFound("config revision not found".to_owned()))?;
    Ok(Json(rev))
}

pub async fn convert_legacy_config(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<ConvertConfigRequest>,
) -> Result<Json<CliCommandOutput>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    if req.raw_config.trim().is_empty() {
        return Err(ApiError::BadRequest("raw_config is empty".to_owned()));
    }
    let ext = match req.source_format.as_str() {
        "yaml" | "clash" => "yaml",
        _ => "json",
    };
    let dir = tempfile::tempdir().map_err(|e| ApiError::Internal(e.to_string()))?;
    let in_path = dir.path().join(format!("import.{ext}"));
    let out_path = dir.path().join("converted.toml");
    tokio::fs::write(&in_path, &req.raw_config)
        .await
        .map_err(|e| ApiError::Internal(e.to_string()))?;

    let mut out = state
        .zurvan
        .cli
        .convert_config(
            &in_path.to_string_lossy(),
            &out_path.to_string_lossy(),
        )
        .await?;

    if out.success
        && let Ok(converted) = tokio::fs::read_to_string(&out_path).await
    {
        out.stdout = converted;
    }
    Ok(Json(out))
}
