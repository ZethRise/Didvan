use std::time::Duration;

use clap::Parser;
use didvan_shared::AgentHeartbeatRequest;
use sysinfo::System;
use tracing::{info, warn};

#[derive(Debug, Parser)]
#[command(name = "didvan-agent", version, about = "Didvan edge node daemon for Zurvan Core")]
struct AgentArgs {
    #[arg(long, env = "DIDVAN_CONTROLLER_URL", default_value = "http://127.0.0.1:8443")]
    controller_url: String,
    #[arg(long, env = "DIDVAN_NODE_NAME", default_value = "edge-node")]
    node_name: String,
    #[arg(long, env = "DIDVAN_API_KEY")]
    api_key: Option<String>,
    #[arg(long, env = "DIDVAN_HEARTBEAT_SECS", default_value_t = 15)]
    heartbeat_secs: u64,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    let args = AgentArgs::parse();
    let endpoint = format!(
        "{}/api/v1/agent/heartbeat",
        args.controller_url.trim_end_matches('/')
    );
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    let mut sys = System::new();
    let mut ticker = tokio::time::interval(Duration::from_secs(args.heartbeat_secs.max(5)));
    info!(node = %args.node_name, controller = %endpoint, "didvan-agent started");

    loop {
        ticker.tick().await;
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        let payload = AgentHeartbeatRequest {
            node_name: args.node_name.clone(),
            active_connections: 0,
            cpu_percent: sys.global_cpu_usage(),
            memory_used_bytes: sys.used_memory(),
        };
        let mut req = client.post(&endpoint).json(&payload);
        if let Some(key) = args.api_key.as_deref().filter(|s| !s.trim().is_empty()) {
            req = req.bearer_auth(key.trim());
        }
        if let Err(err) = req.send().await {
            warn!(error = %err, "controller heartbeat failed; retrying next interval");
        }
    }
}
