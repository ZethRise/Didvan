CREATE TABLE IF NOT EXISTS plan_presets (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL UNIQUE,
    traffic_limit_gb INTEGER NOT NULL DEFAULT 50,
    expire_days INTEGER NOT NULL DEFAULT 30,
    ip_limit INTEGER NOT NULL DEFAULT 2,
    reset_strategy TEXT NOT NULL DEFAULT 'none',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reseller_quotas (
    admin_id TEXT PRIMARY KEY NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
    max_users INTEGER NOT NULL DEFAULT 100,
    max_traffic_gb INTEGER NOT NULL DEFAULT 1000,
    credit_balance REAL NOT NULL DEFAULT 0.0,
    allowed_node_ids_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_channels (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL UNIQUE,
    channel_type TEXT NOT NULL CHECK (channel_type IN ('telegram', 'discord', 'webhook')),
    config_enc TEXT NOT NULL,
    events_json TEXT NOT NULL DEFAULT '["*"]',
    is_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS firewall_bans (
    id TEXT PRIMARY KEY NOT NULL,
    ip_address TEXT NOT NULL UNIQUE,
    reason TEXT NOT NULL,
    expires_at TEXT,
    created_at TEXT NOT NULL
);
