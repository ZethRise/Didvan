use std::net::{IpAddr, SocketAddr};

use clap::Parser;
use didvan_db::{Database, SecretVault};
use didvan_zurvan::ZurvanBridge;
use tokio::net::TcpListener;
use tokio::sync::broadcast;
use tracing::{error, info, warn};

use didvan_server::accounting::spawn_accounting_task;
use didvan_server::build_router;
use didvan_server::routes::system::spawn_backup_scheduler;
use didvan_server::state::AppState;
use didvan_server::telemetry::{EventBus, spawn_telemetry_tasks};

#[derive(Debug, Parser)]
#[command(
    name = "didvan-server",
    version,
    about = "Didvan proxy management panel for Zurvan Core"
)]
struct ServerArgs {
    #[arg(long, env = "DIDVAN_LISTEN", default_value = "0.0.0.0:8443")]
    listen: SocketAddr,
    #[arg(long, env = "DIDVAN_DATABASE_URL", default_value = "sqlite://didvan.db")]
    database_url: String,
    #[arg(long, env = "DIDVAN_MASTER_KEY", default_value = "didvan-dev-master-key-change-me")]
    master_key: String,
    #[arg(long, env = "DIDVAN_PANEL_PATH", default_value = "/")]
    panel_path: String,
    #[arg(long, env = "DIDVAN_ZURVAN_BIN", default_value = "zurvan")]
    zurvan_bin: String,
    #[arg(long, env = "DIDVAN_ZURVAN_CONFIG", default_value = "./zurvan.toml")]
    zurvan_config: String,
    #[arg(long, env = "DIDVAN_ZURVAN_API", default_value = "http://127.0.0.1:9090")]
    zurvan_api: String,
    #[arg(long, env = "DIDVAN_ZURVAN_TOKEN")]
    zurvan_token: Option<String>,
    #[arg(long, env = "DIDVAN_SECURE_COOKIES", default_value_t = false)]
    secure_cookies: bool,
    #[arg(long, env = "DIDVAN_IP_ALLOWLIST", value_delimiter = ',')]
    ip_allowlist: Vec<IpAddr>,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info,didvan_server=debug")),
        )
        .init();

    let args = ServerArgs::parse();

    let db = match Database::connect(&args.database_url).await {
        Ok(db) => db,
        Err(err) => {
            error!(error = %err, "failed to initialize database");
            std::process::exit(1);
        }
    };

    if args.master_key == "didvan-dev-master-key-change-me" {
        warn!("DIDVAN_MASTER_KEY is set to the development default; set a strong 32-byte key in production");
    }

    let vault = match SecretVault::from_passphrase(&args.master_key, b"didvan-vault-v1!") {
        Ok(v) => v,
        Err(err) => {
            error!(error = %err, "failed to initialize secret vault");
            std::process::exit(1);
        }
    };

    let (log_tx, log_rx) = broadcast::channel(512);
    let zurvan = match ZurvanBridge::new(
        args.zurvan_bin,
        args.zurvan_config,
        args.zurvan_api,
        args.zurvan_token.as_deref(),
        log_tx,
    ) {
        Ok(z) => z,
        Err(err) => {
            error!(error = %err, "failed to initialize zurvan bridge");
            std::process::exit(1);
        }
    };

    let events = EventBus::new(512);
    spawn_telemetry_tasks(events.clone(), zurvan.clone(), log_rx);
    spawn_accounting_task(db.clone(), zurvan.clone(), events.clone());

    let zurvan_autostart = zurvan.clone();
    tokio::spawn(async move {
        if let Err(err) = zurvan_autostart.supervisor.start().await {
            warn!(error = %err, "zurvan core auto-start failed");
        } else {
            info!("zurvan core auto-started");
        }
    });

    let state = AppState::new(
        db.clone(),
        vault,
        zurvan,
        events.clone(),
        args.panel_path,
        args.ip_allowlist,
        args.secure_cookies,
    )
    .with_listen(args.listen);

    spawn_backup_scheduler(db, state.vault.clone(), events);

    let app = build_router(state);
    let listener = match TcpListener::bind(args.listen).await {
        Ok(l) => l,
        Err(err) => {
            error!(listen = %args.listen, error = %err, "failed to bind tcp listener");
            std::process::exit(1);
        }
    };

    info!(listen = %args.listen, "Didvan server listening");
    if let Err(err) = axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    {
        error!(error = %err, "server error");
        std::process::exit(1);
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
    info!("shutdown signal received, stopping Didvan server");
}
