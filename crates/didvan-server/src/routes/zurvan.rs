use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use didvan_shared::{
    AdminRole, AlertSeverity, CliCommandOutput, ConfigRevisionEntry, RealityCheckRequest,
    ZurvanDynamicUser, ZurvanReloadRequest, ZurvanStatsResponse, ZurvanStatusResponse,
};

use crate::auth::AuthContext;
use crate::config_gen::bootstrap_default_zurvan_toml;
use crate::error::ApiError;
use crate::state::AppState;

pub async fn ensure_zurvan_config(config_path: &str, api_base_url: &str) -> Result<(), String> {
    if tokio::fs::try_exists(config_path).await.unwrap_or(false) {
        return Ok(());
    }
    if let Some(parent) = std::path::Path::new(config_path).parent()
        && !parent.as_os_str().is_empty()
    {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("cannot create config dir: {e}"))?;
    }
    let default_toml = bootstrap_default_zurvan_toml(api_base_url);
    tokio::fs::write(config_path, default_toml)
        .await
        .map_err(|e| format!("cannot write default config '{config_path}': {e}"))?;
    Ok(())
}

async fn ensure_config_exists(state: &AppState) -> Result<(), ApiError> {
    ensure_zurvan_config(
        state.zurvan.supervisor.config_path(),
        state.zurvan.api.base_url(),
    )
    .await
    .map_err(ApiError::BadRequest)
}

pub async fn status(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Json<ZurvanStatusResponse> {
    Json(state.zurvan.status().await)
}

pub async fn start_core(
    State(state): State<AppState>,
    auth: AuthContext,
) -> Result<Json<ZurvanStatusResponse>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    ensure_config_exists(&state).await?;
    state
        .zurvan
        .supervisor
        .start()
        .await
        .map_err(ApiError::BadRequest)?;
    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    let status = state.zurvan.status().await;
    if let Some(err) = status.last_error.as_deref()
        && status.supervisor_state == didvan_shared::SupervisorState::Crashed
    {
        return Err(ApiError::BadRequest(err.to_owned()));
    }
    state.events.publish_alert(
        AlertSeverity::Info,
        "Zurvan Core Started",
        format!("Started by {}", auth.admin.username),
    );
    Ok(Json(status))
}

pub async fn stop_core(
    State(state): State<AppState>,
    auth: AuthContext,
) -> Result<Json<ZurvanStatusResponse>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    state
        .zurvan
        .supervisor
        .stop()
        .await
        .map_err(ApiError::BadRequest)?;
    state.events.publish_alert(
        AlertSeverity::Warning,
        "Zurvan Core Stopped",
        format!("Stopped by {}", auth.admin.username),
    );
    Ok(Json(state.zurvan.status().await))
}

pub async fn restart_core(
    State(state): State<AppState>,
    auth: AuthContext,
) -> Result<Json<ZurvanStatusResponse>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    ensure_config_exists(&state).await?;
    state
        .zurvan
        .supervisor
        .restart()
        .await
        .map_err(ApiError::BadRequest)?;
    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    state.events.publish_alert(
        AlertSeverity::Info,
        "Zurvan Core Restarted",
        format!("Restarted by {}", auth.admin.username),
    );
    Ok(Json(state.zurvan.status().await))
}

pub async fn hot_reload(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<ZurvanReloadRequest>,
) -> Result<Json<CliCommandOutput>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    let tmp = tempfile::NamedTempFile::new()
        .map_err(|e| ApiError::Internal(format!("temp config file error: {e}")))?;
    tokio::fs::write(tmp.path(), &req.config_toml)
        .await
        .map_err(|e| ApiError::Internal(format!("failed to write temp config: {e}")))?;

    let tmp_path = tmp.path().to_string_lossy().into_owned();
    let check_out = state.zurvan.cli.check_config(&tmp_path).await?;
    if !check_out.success {
        return Err(ApiError::BadRequest(format!(
            "config validation failed: {}",
            if check_out.stderr.is_empty() {
                check_out.stdout
            } else {
                check_out.stderr
            }
        )));
    }

    let config_path = state.zurvan.supervisor.config_path();
    if let Some(parent) = std::path::Path::new(config_path).parent()
        && !parent.as_os_str().is_empty()
    {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    tokio::fs::write(config_path, &req.config_toml)
        .await
        .map_err(|e| ApiError::Internal(format!("failed to persist config: {e}")))?;

    let _ = state.zurvan.supervisor.restart().await;
    tokio::time::sleep(std::time::Duration::from_millis(200)).await;

    let generation = state
        .zurvan
        .api
        .health()
        .await
        .map_or(1_i64, |h| i64::try_from(h.generation).unwrap_or(1));
    let summary = req
        .summary
        .unwrap_or_else(|| "Hot reload via Didvan".to_owned());
    let _ = state
        .db
        .insert_config_revision(generation, &req.config_toml, Some(auth.admin.id), &summary)
        .await;

    state.events.publish_alert(
        AlertSeverity::Info,
        "Zurvan Hot Reload Applied",
        format!("Generation {generation} committed by {}", auth.admin.username),
    );

    Ok(Json(check_out))
}

pub async fn doctor(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<CliCommandOutput>, ApiError> {
    let out = state.zurvan.cli.doctor().await?;
    Ok(Json(out))
}

pub async fn keygen(
    State(state): State<AppState>,
    auth: AuthContext,
) -> Result<Json<CliCommandOutput>, ApiError> {
    auth.require_role(AdminRole::Reseller)?;
    let out = state.zurvan.cli.keygen().await?;
    Ok(Json(out))
}

pub async fn reality_check(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<RealityCheckRequest>,
) -> Result<Json<CliCommandOutput>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    let target = req.target.trim();
    if target.is_empty() || target.len() > 255 || target.contains(char::is_whitespace) {
        return Err(ApiError::BadRequest("invalid reality target".to_owned()));
    }
    let out = state.zurvan.cli.reality_check(target).await?;
    Ok(Json(out))
}

pub async fn list_users(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<Vec<ZurvanDynamicUser>>, ApiError> {
    let users = state.zurvan.api.list_users().await.unwrap_or_default();
    Ok(Json(users))
}

pub async fn add_user(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(user): Json<ZurvanDynamicUser>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Reseller)?;
    state.zurvan.api.add_user(&user).await?;
    Ok(StatusCode::CREATED)
}

pub async fn remove_user(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Reseller)?;
    state.zurvan.api.remove_user(&id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn stats(
    State(state): State<AppState>,
    _auth: AuthContext,
) -> Result<Json<ZurvanStatsResponse>, ApiError> {
    let traffic = state
        .zurvan
        .api
        .query_stats(false)
        .await
        .unwrap_or(ZurvanStatsResponse {
            users: Vec::new(),
            inbounds: Vec::new(),
        });
    Ok(Json(traffic))
}

pub async fn kill_session(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(session_id): Path<u64>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    state.zurvan.api.kill_session(session_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_revisions(
    State(state): State<AppState>,
    auth: AuthContext,
) -> Result<Json<Vec<ConfigRevisionEntry>>, ApiError> {
    auth.require_role(AdminRole::Admin)?;
    let revisions = state.db.list_config_revisions(50).await?;
    Ok(Json(revisions))
}
