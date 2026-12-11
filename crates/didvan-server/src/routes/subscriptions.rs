use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use chrono::{Duration, Utc};
use didvan_shared::{
    AdminRole, CreateSubscriptionRequest, PublicSubPortalData, ShareUriItem, SubscriptionProfile,
};
use serde::Deserialize;
use uuid::Uuid;

use crate::auth::{AuthContext, password};
use crate::error::ApiError;
use crate::share_uri::{build_share_uris, render_subscription};
use crate::state::AppState;
use crate::sync::{sync_user_live_add, sync_user_live_remove};

#[derive(Debug, Deserialize)]
pub struct SubFormatQuery {
    pub format: Option<String>,
}

fn extract_host(headers: &HeaderMap) -> String {
    headers
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .and_then(|h| h.split(':').next())
        .filter(|h| !h.is_empty())
        .unwrap_or("127.0.0.1")
        .to_owned()
}

pub async fn list_subscriptions(
    State(state): State<AppState>,
    auth: AuthContext,
) -> Result<Json<Vec<SubscriptionProfile>>, ApiError> {
    auth.require_role(AdminRole::Reseller)?;
    let subs = state.db.list_subscriptions().await?;
    Ok(Json(subs))
}

pub async fn create_subscription(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateSubscriptionRequest>,
) -> Result<(StatusCode, Json<SubscriptionProfile>), ApiError> {
    auth.require_role(AdminRole::Reseller)?;
    let username = req.username.trim();
    if username.len() < 2 || username.len() > 64 {
        return Err(ApiError::BadRequest(
            "username must be between 2 and 64 characters".to_owned(),
        ));
    }
    let limit_bytes = i64::try_from(req.traffic_limit_gb.saturating_mul(1024 * 1024 * 1024))
        .unwrap_or(i64::MAX);
    let expire_at = req
        .expire_days
        .filter(|&d| d > 0)
        .map(|d| Utc::now() + Duration::days(i64::from(d)));
    let token = password::generate_token();

    let created = state
        .db
        .create_subscription(
            username,
            req.email.as_deref(),
            limit_bytes,
            expire_at,
            req.ip_limit,
            &token,
            Some(auth.admin.id),
        )
        .await?;
    sync_user_live_add(&state, created.id).await;
    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn delete_subscription(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    auth.require_role(AdminRole::Reseller)?;
    let existing = state.db.get_user_by_id(id).await?;
    if !state.db.delete_subscription(id).await? {
        return Err(ApiError::NotFound("subscription not found".to_owned()));
    }
    if let Some(u) = existing {
        sync_user_live_remove(&state, &u.username).await;
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn subscription_uris(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    Path(token): Path<String>,
) -> Result<Json<Vec<ShareUriItem>>, ApiError> {
    auth.require_role(AdminRole::Reseller)?;
    let sub = state
        .db
        .get_subscription_by_token(&token)
        .await?
        .ok_or_else(|| ApiError::NotFound("subscription not found".to_owned()))?;
    let inbounds = state.db.list_inbounds().await?;
    let bindings = state.db.list_all_user_inbound_bindings().await?;
    let host = extract_host(&headers);
    Ok(Json(build_share_uris(&host, None, &sub, &inbounds, &bindings)))
}

pub async fn public_portal_data(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(token): Path<String>,
) -> Result<Json<PublicSubPortalData>, ApiError> {
    let sub = state
        .db
        .get_subscription_by_token(&token)
        .await?
        .ok_or_else(|| ApiError::NotFound("subscription not found".to_owned()))?;
    let inbounds = state.db.list_inbounds().await?;
    let bindings = state.db.list_all_user_inbound_bindings().await?;
    let host = extract_host(&headers);
    let full_host = headers
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("127.0.0.1:8443");
    let uris = build_share_uris(&host, None, &sub, &inbounds, &bindings);

    Ok(Json(PublicSubPortalData {
        username: sub.username,
        status: sub.status,
        traffic_limit_bytes: sub.traffic_limit_bytes,
        traffic_used_bytes: sub.traffic_used_bytes,
        expire_at: sub.expire_at,
        sub_url: format!("http://{full_host}/sub/{token}"),
        uris,
    }))
}

pub async fn public_sub_endpoint(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(token): Path<String>,
    Query(query): Query<SubFormatQuery>,
) -> Result<Response, ApiError> {
    let sub = state
        .db
        .get_subscription_by_token(&token)
        .await?
        .ok_or_else(|| ApiError::NotFound("subscription not found".to_owned()))?;
    let inbounds = state.db.list_inbounds().await?;
    let bindings = state.db.list_all_user_inbound_bindings().await?;
    let host = extract_host(&headers);

    let ua = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();

    let format = query.format.as_deref().unwrap_or_else(|| {
        if ua.contains("clash") || ua.contains("mihomo") {
            "clash"
        } else if ua.contains("sing-box") || ua.contains("sfa") || ua.contains("sfi") {
            "singbox"
        } else if ua.contains("zurvan") {
            "zurvan"
        } else {
            "base64"
        }
    });

    let (content_type, body) = render_subscription(format, &host, None, &sub, &inbounds, &bindings);
    let expire_ts = sub.expire_at.map_or(0, |dt| dt.timestamp());
    let userinfo = format!(
        "upload=0; download={}; total={}; expire={expire_ts}",
        sub.traffic_used_bytes, sub.traffic_limit_bytes
    );

    let mut resp = body.into_response();
    if let Ok(ct) = HeaderValue::from_str(content_type) {
        resp.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    if let Ok(ui) = HeaderValue::from_str(&userinfo) {
        resp.headers_mut().insert("subscription-userinfo", ui);
    }
    resp.headers_mut()
        .insert("profile-update-interval", HeaderValue::from_static("12"));
    Ok(resp)
}
