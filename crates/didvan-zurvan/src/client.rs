use std::time::Duration;

use didvan_shared::{
    ZurvanDynamicUser, ZurvanHealthInfo, ZurvanStatsResponse, ZurvanTrafficStat,
};
use reqwest::header::{AUTHORIZATION, HeaderMap, HeaderValue};
use serde::Deserialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ApiClientError {
    #[error("http request error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("zurvan api returned status {status}: {body}")]
    Status { status: u16, body: String },
    #[error("invalid auth token header")]
    InvalidToken,
}

#[derive(Debug, Clone)]
pub struct ZurvanApiClient {
    base_url: String,
    http: reqwest::Client,
}

#[derive(Debug, Deserialize)]
struct ApiUsersEnvelope {
    #[serde(default)]
    users: Vec<ZurvanDynamicUser>,
}

#[derive(Debug, Deserialize)]
struct ReloadEnvelope {
    #[serde(default)]
    generation: u64,
}

#[derive(Debug, Deserialize)]
pub struct ZurvanConnectionsEnvelope {
    #[serde(default, rename = "downloadTotal")]
    pub download_total: u64,
    #[serde(default, rename = "uploadTotal")]
    pub upload_total: u64,
    #[serde(default)]
    pub connections: Vec<serde_json::Value>,
}

impl ZurvanApiClient {
    pub fn new(base_url: impl Into<String>, auth_token: Option<&str>) -> Result<Self, ApiClientError> {
        let mut headers = HeaderMap::new();
        if let Some(token) = auth_token
            && !token.is_empty()
        {
            let value = HeaderValue::from_str(&format!("Bearer {token}"))
                .map_err(|_| ApiClientError::InvalidToken)?;
            headers.insert(AUTHORIZATION, value);
        }

        let http = reqwest::Client::builder()
            .default_headers(headers)
            .timeout(Duration::from_secs(5))
            .build()?;

        Ok(Self {
            base_url: base_url.into().trim_end_matches('/').to_owned(),
            http,
        })
    }

    pub fn base_url(&self) -> &str {
        &self.base_url
    }

    pub async fn health(&self) -> Result<ZurvanHealthInfo, ApiClientError> {
        let url = format!("{}/health", self.base_url);
        let resp = self.http.get(&url).send().await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        Ok(resp.json::<ZurvanHealthInfo>().await?)
    }

    pub async fn trigger_reload(&self, config_toml: &str) -> Result<u64, ApiClientError> {
        let url = format!("{}/api/v1/reload", self.base_url);
        let resp = self
            .http
            .post(&url)
            .header("content-type", "text/plain; charset=utf-8")
            .body(config_toml.to_owned())
            .send()
            .await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        let body = resp.text().await.unwrap_or_default();
        let generation = serde_json::from_str::<ReloadEnvelope>(&body)
            .map_or(1, |e| e.generation.max(1));
        Ok(generation)
    }

    pub async fn list_users(&self) -> Result<Vec<ZurvanDynamicUser>, ApiClientError> {
        let url = format!("{}/api/v1/users", self.base_url);
        let resp = self.http.get(&url).send().await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        let body = resp.text().await?;
        if let Ok(list) = serde_json::from_str::<Vec<ZurvanDynamicUser>>(&body) {
            return Ok(list);
        }
        let env: ApiUsersEnvelope = serde_json::from_str(&body).unwrap_or(ApiUsersEnvelope {
            users: Vec::new(),
        });
        Ok(env.users)
    }

    pub async fn add_user(&self, user: &ZurvanDynamicUser) -> Result<(), ApiClientError> {
        let url = format!("{}/api/v1/users", self.base_url);
        let resp = self.http.post(&url).json(user).send().await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        Ok(())
    }

    pub async fn remove_user(&self, id: &str) -> Result<(), ApiClientError> {
        let url = format!("{}/api/v1/users/{id}", self.base_url);
        let resp = self.http.delete(&url).send().await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        Ok(())
    }

    pub async fn query_stats(&self, reset: bool) -> Result<ZurvanStatsResponse, ApiClientError> {
        let suffix = if reset { "?reset=true" } else { "" };
        let users_url = format!("{}/api/v1/stats/users{suffix}", self.base_url);
        let inbounds_url = format!("{}/api/v1/stats/inbounds{suffix}", self.base_url);

        let users = match self.http.get(&users_url).send().await {
            Ok(resp) if resp.status().is_success() => {
                resp.json::<Vec<ZurvanTrafficStat>>().await.unwrap_or_default()
            }
            _ => Vec::new(),
        };

        let inbounds = match self.http.get(&inbounds_url).send().await {
            Ok(resp) if resp.status().is_success() => {
                resp.json::<Vec<ZurvanTrafficStat>>().await.unwrap_or_default()
            }
            _ => Vec::new(),
        };

        Ok(ZurvanStatsResponse { users, inbounds })
    }

    pub async fn list_connections(&self) -> Result<ZurvanConnectionsEnvelope, ApiClientError> {
        let url = format!("{}/connections", self.base_url);
        let resp = self.http.get(&url).send().await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        Ok(resp.json::<ZurvanConnectionsEnvelope>().await?)
    }

    pub async fn list_selectors(&self) -> Result<Vec<(String, String)>, ApiClientError> {
        let url = format!("{}/proxies", self.base_url);
        let resp = self.http.get(&url).send().await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        let val = resp.json::<serde_json::Value>().await?;
        let mut out = Vec::new();
        if let Some(map) = val.get("proxies").and_then(serde_json::Value::as_object) {
            for (k, v) in map {
                if let Some(now) = v.get("now").and_then(serde_json::Value::as_str) {
                    out.push((k.clone(), now.to_owned()));
                }
            }
        }
        Ok(out)
    }

    pub async fn switch_selector(&self, group: &str, target: &str) -> Result<(), ApiClientError> {
        let url = format!("{}/proxies/{group}", self.base_url);
        let resp = self
            .http
            .put(&url)
            .json(&serde_json::json!({ "name": target }))
            .send()
            .await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        Ok(())
    }

    pub async fn kill_session(&self, session_id: u64) -> Result<(), ApiClientError> {
        let url = format!("{}/connections/{session_id}", self.base_url);
        let resp = self.http.delete(&url).send().await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(ApiClientError::Status {
                status: status.as_u16(),
                body,
            });
        }
        Ok(())
    }
}
