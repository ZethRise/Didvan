use std::time::Duration;

use clap::Parser;
use didvan_shared::{
    AgentHeartbeatRequest, AgentSyncResponse, AgentTrafficDelta, AgentTrafficReportRequest,
    ZurvanStatsResponse,
};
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
    #[arg(long, env = "DIDVAN_ZURVAN_API_URL", default_value = "http://127.0.0.1:9090")]
    zurvan_api_url: String,
    #[arg(long, env = "DIDVAN_ZURVAN_CONFIG", default_value = "./zurvan.toml")]
    zurvan_config_path: String,
    #[arg(long, env = "DIDVAN_HEARTBEAT_SECS", default_value_t = 15)]
    heartbeat_secs: u64,
}

#[tokio::main]
#[allow(clippy::too_many_lines)]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    let args = AgentArgs::parse();
    let base = args.controller_url.trim_end_matches('/');
    let heartbeat_url = format!("{base}/api/v1/agent/heartbeat");
    let sync_url = format!("{base}/api/v1/agent/sync");
    let traffic_url = format!("{base}/api/v1/agent/traffic");
    let zurvan_base = args.zurvan_api_url.trim_end_matches('/');
    let zurvan_reload_url = format!("{zurvan_base}/api/v1/reload");
    let zurvan_health_url = format!("{zurvan_base}/health");
    let zurvan_stats_url = format!("{zurvan_base}/api/v1/stats?reset=true");

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    let mut sys = System::new();
    let mut last_hash = String::new();
    let mut ticker = tokio::time::interval(Duration::from_secs(args.heartbeat_secs.max(5)));
    info!(node = %args.node_name, controller = %heartbeat_url, "didvan-agent started");

    loop {
        ticker.tick().await;
        sys.refresh_cpu_usage();
        sys.refresh_memory();

        let active_connections = match client.get(&zurvan_health_url).send().await {
            Ok(resp) if resp.status().is_success() => resp
                .json::<serde_json::Value>()
                .await
                .ok()
                .and_then(|v| v.get("active_connections")?.as_u64())
                .and_then(|n| usize::try_from(n).ok())
                .unwrap_or(0),
            _ => 0,
        };

        let payload = AgentHeartbeatRequest {
            node_name: args.node_name.clone(),
            active_connections,
            cpu_percent: sys.global_cpu_usage(),
            memory_used_bytes: sys.used_memory(),
        };
        let mut req = client.post(&heartbeat_url).json(&payload);
        if let Some(key) = args.api_key.as_deref().filter(|s| !s.trim().is_empty()) {
            req = req.bearer_auth(key.trim());
        }
        if let Err(err) = req.send().await {
            warn!(error = %err, "controller heartbeat failed; retrying next interval");
        }

        if let Ok(resp) = client.get(&zurvan_stats_url).send().await
            && resp.status().is_success()
            && let Ok(stats) = resp.json::<ZurvanStatsResponse>().await
        {
            let users: Vec<AgentTrafficDelta> = stats
                .users
                .into_iter()
                .filter(|u| u.bytes_up > 0 || u.bytes_down > 0)
                .map(|u| AgentTrafficDelta {
                    name: u.name,
                    bytes_up: u.bytes_up,
                    bytes_down: u.bytes_down,
                })
                .collect();
            let inbounds: Vec<AgentTrafficDelta> = stats
                .inbounds
                .into_iter()
                .filter(|i| i.bytes_up > 0 || i.bytes_down > 0)
                .map(|i| AgentTrafficDelta {
                    name: i.name,
                    bytes_up: i.bytes_up,
                    bytes_down: i.bytes_down,
                })
                .collect();
            if !users.is_empty() || !inbounds.is_empty() {
                let report = AgentTrafficReportRequest {
                    node_name: args.node_name.clone(),
                    users,
                    inbounds,
                };
                let mut tr_req = client.post(&traffic_url).json(&report);
                if let Some(key) = args.api_key.as_deref().filter(|s| !s.trim().is_empty()) {
                    tr_req = tr_req.bearer_auth(key.trim());
                }
                if let Err(err) = tr_req.send().await {
                    warn!(error = %err, "failed to report traffic deltas to controller");
                }
            }
        }

        let mut sync_req = client.get(&sync_url);
        if let Some(key) = args.api_key.as_deref().filter(|s| !s.trim().is_empty()) {
            sync_req = sync_req.bearer_auth(key.trim());
        }
        if let Ok(resp) = sync_req.send().await
            && resp.status().is_success()
            && let Ok(sync_data) = resp.json::<AgentSyncResponse>().await
            && sync_data.config_hash != last_hash
        {
            let tmp_path = format!("{}.tmp", args.zurvan_config_path);
            if tokio::fs::write(&tmp_path, &sync_data.config_toml).await.is_ok() {
                let _ = tokio::fs::rename(&tmp_path, &args.zurvan_config_path).await;
            }
            if let Ok(r) = client
                .post(&zurvan_reload_url)
                .header("content-type", "text/plain; charset=utf-8")
                .body(sync_data.config_toml)
                .send()
                .await
                && r.status().is_success()
            {
                info!(hash = %sync_data.config_hash, "synced and hot-reloaded local Zurvan Core");
                last_hash = sync_data.config_hash;
            }
        }
    }
}
