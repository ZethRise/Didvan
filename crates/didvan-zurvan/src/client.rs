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

    pub async fn trigger_reload(&self, config_toml: &str) -> Result<(), ApiClientError> {
        let url = format!("{}/reload", self.base_url);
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
        Ok(())
    }

    pub async fn list_users(&self) -> Result<Vec<ZurvanDynamicUser>, ApiClientError> {
        let url = format!("{}/users", self.base_url);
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
        let url = format!("{}/users", self.base_url);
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
        let url = format!("{}/users/{id}", self.base_url);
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
        let users_url = format!("{}/stats/users{suffix}", self.base_url);
        let inbounds_url = format!("{}/stats/inbounds{suffix}", self.base_url);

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
