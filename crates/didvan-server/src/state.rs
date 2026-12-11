use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::{Duration, Instant};

use dashmap::DashMap;
use didvan_db::{Database, SecretVault};
use didvan_zurvan::ZurvanBridge;
use uuid::Uuid;

use crate::auth::rate_limit::RateLimiter;
use crate::telemetry::EventBus;

#[derive(Debug, Clone)]
pub struct AppState {
    pub db: Database,
    pub vault: Arc<SecretVault>,
    pub zurvan: ZurvanBridge,
    pub events: EventBus,
    pub login_limiter: Arc<RateLimiter>,
    pub panel_path: String,
    pub ip_allowlist: Arc<Vec<IpAddr>>,
    pub secure_cookies: bool,
    pub listen_host: String,
    pub listen_port: u16,
    pub acme_challenges: Arc<DashMap<String, String>>,
    pub passkey_challenges: Arc<DashMap<String, (Option<Uuid>, Instant)>>,
}

impl AppState {
    pub fn new(
        db: Database,
        vault: SecretVault,
        zurvan: ZurvanBridge,
        events: EventBus,
        panel_path: String,
        ip_allowlist: Vec<IpAddr>,
        secure_cookies: bool,
    ) -> Self {
        Self {
            db,
            vault: Arc::new(vault),
            zurvan,
            events,
            login_limiter: Arc::new(RateLimiter::new(10, Duration::from_secs(300))),
            panel_path,
            ip_allowlist: Arc::new(ip_allowlist),
            secure_cookies,
            listen_host: "0.0.0.0".to_owned(),
            listen_port: 8443,
            acme_challenges: Arc::new(DashMap::new()),
            passkey_challenges: Arc::new(DashMap::new()),
        }
    }

    #[must_use]
    pub fn with_listen(mut self, addr: SocketAddr) -> Self {
        self.listen_host = addr.ip().to_string();
        self.listen_port = addr.port();
        self
    }

    pub fn is_ip_allowed(&self, ip: IpAddr) -> bool {
        self.ip_allowlist.is_empty() || self.ip_allowlist.contains(&ip)
    }
}
