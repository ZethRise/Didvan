ALTER TABLE inbounds ADD COLUMN remark TEXT NOT NULL DEFAULT '';
ALTER TABLE inbounds ADD COLUMN share_address_strategy TEXT NOT NULL DEFAULT 'panel_host';
ALTER TABLE inbounds ADD COLUMN share_host_override TEXT;
ALTER TABLE inbounds ADD COLUMN sub_sort_order INTEGER NOT NULL DEFAULT 1;
ALTER TABLE inbounds ADD COLUMN traffic_limit_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inbounds ADD COLUMN traffic_used_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inbounds ADD COLUMN traffic_reset_strategy TEXT NOT NULL DEFAULT 'never';
ALTER TABLE inbounds ADD COLUMN expire_at TEXT;
ALTER TABLE inbounds ADD COLUMN sniff_override_destination INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inbounds ADD COLUMN sniff_protocols_json TEXT NOT NULL DEFAULT '["http","tls","quic"]';
ALTER TABLE inbounds ADD COLUMN sockopt_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE inbounds ADD COLUMN finalmask_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE inbounds ADD COLUMN fallbacks_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE inbounds ADD COLUMN allow_all_users INTEGER NOT NULL DEFAULT 1;

ALTER TABLE user_inbounds ADD COLUMN credential_kind TEXT NOT NULL DEFAULT 'uuid';
ALTER TABLE user_inbounds ADD COLUMN extra_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE user_inbounds ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE user_inbounds ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
