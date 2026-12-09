CREATE TABLE IF NOT EXISTS panel_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    listen_host TEXT NOT NULL DEFAULT '0.0.0.0',
    listen_port INTEGER NOT NULL DEFAULT 8443,
    panel_path TEXT NOT NULL DEFAULT '/',
    ip_allowlist TEXT NOT NULL DEFAULT '',
    https_enabled INTEGER NOT NULL DEFAULT 0,
    tls_mode TEXT NOT NULL DEFAULT 'self_signed' CHECK (tls_mode IN ('self_signed', 'custom', 'acme')),
    tls_domain TEXT NOT NULL DEFAULT '',
    acme_email TEXT NOT NULL DEFAULT '',
    acme_challenge TEXT NOT NULL DEFAULT 'http_01' CHECK (acme_challenge IN ('http_01', 'dns_01')),
    tls_cert_path TEXT NOT NULL DEFAULT '',
    tls_key_path TEXT NOT NULL DEFAULT '',
    tls_expires_at TEXT,
    secure_cookies INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backup_schedule (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 0,
    interval_hours INTEGER NOT NULL DEFAULT 24,
    retention_count INTEGER NOT NULL DEFAULT 14,
    local_dir TEXT NOT NULL DEFAULT './backups',
    s3_endpoint TEXT NOT NULL DEFAULT '',
    s3_bucket TEXT NOT NULL DEFAULT '',
    s3_access_key_enc TEXT,
    s3_secret_key_enc TEXT,
    last_run_at TEXT,
    last_status TEXT NOT NULL DEFAULT 'idle',
    updated_at TEXT NOT NULL
);
