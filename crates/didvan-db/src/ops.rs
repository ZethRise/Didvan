use chrono::{DateTime, Utc};
use didvan_shared::{
    CreateNodeRequest, CreatePlanPresetRequest, FirewallBanRecord, NodeRecord,
    NotificationChannelView, PlanPresetRecord, ResellerQuotaView, UpsertResellerQuotaRequest,
    UserRecord,
};
use sqlx::Row;
use uuid::Uuid;

use crate::{Database, DbError, parse_dt, parse_uuid};

impl Database {
    pub async fn list_users(&self) -> Result<Vec<UserRecord>, DbError> {
        let rows = sqlx::query(
            "SELECT id, username, email, status, traffic_limit_bytes, traffic_used_bytes, \
             expire_at, on_hold_duration_secs, ip_limit, sub_token, reset_strategy, \
             owner_admin_id, created_at, updated_at FROM users ORDER BY created_at DESC",
        )
        .fetch_all(self.pool())
        .await?;
        rows.iter().map(parse_user_row).collect()
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn create_user(
        &self,
        username: &str,
        email: Option<&str>,
        status: &str,
        traffic_limit_bytes: i64,
        expire_at: Option<DateTime<Utc>>,
        on_hold_duration_secs: Option<i64>,
        ip_limit: i32,
        sub_token: &str,
        reset_strategy: &str,
        owner_admin_id: Option<Uuid>,
    ) -> Result<UserRecord, DbError> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        let now_str = now.to_rfc3339();
        sqlx::query(
            "INSERT INTO users (id, username, email, status, traffic_limit_bytes, traffic_used_bytes, \
             expire_at, on_hold_duration_secs, ip_limit, sub_token, reset_strategy, owner_admin_id, \
             created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
        )
        .bind(id.to_string())
        .bind(username.trim())
        .bind(email)
        .bind(status)
        .bind(traffic_limit_bytes)
        .bind(expire_at.map(|d| d.to_rfc3339()))
        .bind(on_hold_duration_secs)
        .bind(i64::from(ip_limit))
        .bind(sub_token)
        .bind(reset_strategy)
        .bind(owner_admin_id.map(|u| u.to_string()))
        .bind(&now_str)
        .execute(self.pool())
        .await?;

        Ok(UserRecord {
            id,
            username: username.trim().to_owned(),
            email: email.map(str::to_owned),
            status: status.to_owned(),
            traffic_limit_bytes,
            traffic_used_bytes: 0,
            expire_at,
            on_hold_duration_secs,
            ip_limit,
            sub_token: sub_token.to_owned(),
            reset_strategy: reset_strategy.to_owned(),
            owner_admin_id,
            created_at: now,
            updated_at: now,
        })
    }

    pub async fn bind_user_inbounds(
        &self,
        user_id: Uuid,
        inbound_ids: &[Uuid],
        credential_enc: &str,
    ) -> Result<(), DbError> {
        for inbound_id in inbound_ids {
            let _ = sqlx::query(
                "INSERT OR IGNORE INTO user_inbounds (user_id, inbound_id, credential_enc) VALUES (?1, ?2, ?3)",
            )
            .bind(user_id.to_string())
            .bind(inbound_id.to_string())
            .bind(credential_enc)
            .execute(self.pool())
            .await?;
        }
        Ok(())
    }

    pub async fn update_user_status(&self, id: Uuid, status: &str) -> Result<bool, DbError> {
        let now = Utc::now().to_rfc3339();
        let res = sqlx::query("UPDATE users SET status = ?1, updated_at = ?2 WHERE id = ?3")
            .bind(status)
            .bind(&now)
            .bind(id.to_string())
            .execute(self.pool())
            .await?;
        Ok(res.rows_affected() > 0)
    }

    pub async fn reset_user_traffic(&self, id: Uuid) -> Result<bool, DbError> {
        let now = Utc::now().to_rfc3339();
        let res = sqlx::query(
            "UPDATE users SET traffic_used_bytes = 0, status = CASE WHEN status = 'limited' THEN 'active' ELSE status END, updated_at = ?1 WHERE id = ?2",
        )
        .bind(&now)
        .bind(id.to_string())
        .execute(self.pool())
        .await?;
        Ok(res.rows_affected() > 0)
    }

    pub async fn record_user_traffic_delta(
        &self,
        username: &str,
        bytes_up: u64,
        bytes_down: u64,
    ) -> Result<Option<(Uuid, String, i64, i64)>, DbError> {
        let delta = i64::try_from(bytes_up.saturating_add(bytes_down)).unwrap_or(i64::MAX);
        let now = Utc::now();
        let now_str = now.to_rfc3339();
        sqlx::query(
            "UPDATE users SET traffic_used_bytes = traffic_used_bytes + ?1, updated_at = ?2 WHERE username = ?3",
        )
        .bind(delta)
        .bind(&now_str)
        .bind(username)
        .execute(self.pool())
        .await?;

        let bucket = now.format("%Y-%m-%dT%H:00:00Z").to_string();
        let up_i = i64::try_from(bytes_up).unwrap_or(i64::MAX);
        let down_i = i64::try_from(bytes_down).unwrap_or(i64::MAX);
        let _ = sqlx::query(
            "INSERT INTO traffic_rollups (entity_type, entity_id, bucket_ts, resolution, bytes_up, bytes_down) \
             VALUES ('user', ?1, ?2, 'hourly', ?3, ?4) \
             ON CONFLICT(entity_type, entity_id, bucket_ts, resolution) DO UPDATE \
             SET bytes_up = bytes_up + excluded.bytes_up, bytes_down = bytes_down + excluded.bytes_down",
        )
        .bind(username)
        .bind(&bucket)
        .bind(up_i)
        .bind(down_i)
        .execute(self.pool())
        .await;

        let row = sqlx::query(
            "SELECT id, status, traffic_limit_bytes, traffic_used_bytes FROM users WHERE username = ?1",
        )
        .bind(username)
        .fetch_optional(self.pool())
        .await?;

        let Some(r) = row else {
            return Ok(None);
        };
        let id_str: String = r.try_get("id")?;
        Ok(Some((
            parse_uuid(&id_str)?,
            r.try_get("status")?,
            r.try_get("traffic_limit_bytes")?,
            r.try_get("traffic_used_bytes")?,
        )))
    }

    pub async fn expire_overdue_users(&self) -> Result<Vec<String>, DbError> {
        let now = Utc::now().to_rfc3339();
        let rows = sqlx::query(
            "SELECT username FROM users WHERE status = 'active' AND expire_at IS NOT NULL AND expire_at < ?1",
        )
        .bind(&now)
        .fetch_all(self.pool())
        .await?;
        let mut expired = Vec::with_capacity(rows.len());
        for row in rows {
            if let Ok(name) = row.try_get::<String, _>("username") {
                expired.push(name);
            }
        }
        if !expired.is_empty() {
            sqlx::query(
                "UPDATE users SET status = 'expired', updated_at = ?1 WHERE status = 'active' AND expire_at IS NOT NULL AND expire_at < ?1",
            )
            .bind(&now)
            .execute(self.pool())
            .await?;
        }
        Ok(expired)
    }

    pub async fn list_plan_presets(&self) -> Result<Vec<PlanPresetRecord>, DbError> {
        let rows = sqlx::query(
            "SELECT id, name, traffic_limit_gb, expire_days, ip_limit, reset_strategy, created_at \
             FROM plan_presets ORDER BY created_at DESC",
        )
        .fetch_all(self.pool())
        .await?;
        rows.iter().map(parse_preset_row).collect()
    }

    pub async fn create_plan_preset(
        &self,
        req: &CreatePlanPresetRequest,
    ) -> Result<PlanPresetRecord, DbError> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query(
            "INSERT INTO plan_presets (id, name, traffic_limit_gb, expire_days, ip_limit, reset_strategy, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        )
        .bind(id.to_string())
        .bind(req.name.trim())
        .bind(req.traffic_limit_gb)
        .bind(i64::from(req.expire_days))
        .bind(i64::from(req.ip_limit))
        .bind(&req.reset_strategy)
        .bind(now.to_rfc3339())
        .execute(self.pool())
        .await?;

        Ok(PlanPresetRecord {
            id,
            name: req.name.trim().to_owned(),
            traffic_limit_gb: req.traffic_limit_gb,
            expire_days: req.expire_days,
            ip_limit: req.ip_limit,
            reset_strategy: req.reset_strategy.clone(),
            created_at: now,
        })
    }

    pub async fn delete_plan_preset(&self, id: Uuid) -> Result<bool, DbError> {
        let res = sqlx::query("DELETE FROM plan_presets WHERE id = ?1")
            .bind(id.to_string())
            .execute(self.pool())
            .await?;
        Ok(res.rows_affected() > 0)
    }

    pub async fn list_reseller_quotas(&self) -> Result<Vec<ResellerQuotaView>, DbError> {
        let rows = sqlx::query(
            "SELECT admin_id, max_users, max_traffic_gb, credit_balance, updated_at FROM reseller_quotas",
        )
        .fetch_all(self.pool())
        .await?;
        rows.iter().map(parse_reseller_row).collect()
    }

    pub async fn upsert_reseller_quota(
        &self,
        req: &UpsertResellerQuotaRequest,
    ) -> Result<ResellerQuotaView, DbError> {
        let now = Utc::now();
        sqlx::query(
            "INSERT INTO reseller_quotas (admin_id, max_users, max_traffic_gb, credit_balance, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5) \
             ON CONFLICT(admin_id) DO UPDATE SET max_users = excluded.max_users, \
             max_traffic_gb = excluded.max_traffic_gb, credit_balance = excluded.credit_balance, \
             updated_at = excluded.updated_at",
        )
        .bind(req.admin_id.to_string())
        .bind(i64::from(req.max_users))
        .bind(req.max_traffic_gb)
        .bind(req.credit_balance)
        .bind(now.to_rfc3339())
        .execute(self.pool())
        .await?;

        Ok(ResellerQuotaView {
            admin_id: req.admin_id,
            max_users: req.max_users,
            max_traffic_gb: req.max_traffic_gb,
            credit_balance: req.credit_balance,
            updated_at: now,
        })
    }

    pub async fn list_notification_channels(&self) -> Result<Vec<NotificationChannelView>, DbError> {
        let rows = sqlx::query(
            "SELECT id, name, channel_type, events_json, is_enabled, created_at \
             FROM notification_channels ORDER BY created_at DESC",
        )
        .fetch_all(self.pool())
        .await?;
        rows.iter().map(parse_channel_row).collect()
    }

    pub async fn get_notification_channel_secret(
        &self,
        id: Uuid,
    ) -> Result<Option<(String, String)>, DbError> {
        let row = sqlx::query(
            "SELECT channel_type, config_enc FROM notification_channels WHERE id = ?1",
        )
        .bind(id.to_string())
        .fetch_optional(self.pool())
        .await?;
        let Some(r) = row else {
            return Ok(None);
        };
        Ok(Some((r.try_get("channel_type")?, r.try_get("config_enc")?)))
    }

    pub async fn create_notification_channel(
        &self,
        name: &str,
        channel_type: &str,
        config_enc: &str,
        events_json: &str,
    ) -> Result<NotificationChannelView, DbError> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query(
            "INSERT INTO notification_channels (id, name, channel_type, config_enc, events_json, is_enabled, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)",
        )
        .bind(id.to_string())
        .bind(name.trim())
        .bind(channel_type.trim())
        .bind(config_enc)
        .bind(events_json)
        .bind(now.to_rfc3339())
        .execute(self.pool())
        .await?;

        Ok(NotificationChannelView {
            id,
            name: name.trim().to_owned(),
            channel_type: channel_type.trim().to_owned(),
            events_json: events_json.to_owned(),
            is_enabled: true,
            created_at: now,
        })
    }

    pub async fn delete_notification_channel(&self, id: Uuid) -> Result<bool, DbError> {
        let res = sqlx::query("DELETE FROM notification_channels WHERE id = ?1")
            .bind(id.to_string())
            .execute(self.pool())
            .await?;
        Ok(res.rows_affected() > 0)
    }

    pub async fn list_nodes(&self) -> Result<Vec<NodeRecord>, DbError> {
        let _ = self.ensure_local_node().await?;
        let rows = sqlx::query(
            "SELECT id, name, address, api_port, is_local, status, tags_json, country_code, \
             lat, lon, last_seen_at, created_at FROM nodes ORDER BY is_local DESC, created_at ASC",
        )
        .fetch_all(self.pool())
        .await?;
        rows.iter().map(parse_node_row).collect()
    }

    pub async fn create_node(&self, req: &CreateNodeRequest) -> Result<NodeRecord, DbError> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        let tags_json = serde_json::to_string(&req.tags).unwrap_or_else(|_| "[]".to_owned());
        sqlx::query(
            "INSERT INTO nodes (id, name, address, api_port, is_local, status, tags_json, country_code, lat, lon, created_at) \
             VALUES (?1, ?2, ?3, ?4, 0, 'provisioning', ?5, ?6, ?7, ?8, ?9)",
        )
        .bind(id.to_string())
        .bind(req.name.trim())
        .bind(req.address.trim())
        .bind(i64::from(req.api_port))
        .bind(&tags_json)
        .bind(req.country_code.as_deref())
        .bind(req.lat)
        .bind(req.lon)
        .bind(now.to_rfc3339())
        .execute(self.pool())
        .await?;

        Ok(NodeRecord {
            id,
            name: req.name.trim().to_owned(),
            address: req.address.trim().to_owned(),
            api_port: req.api_port,
            is_local: false,
            status: "provisioning".to_owned(),
            tags_json,
            country_code: req.country_code.clone(),
            lat: req.lat,
            lon: req.lon,
            last_seen_at: None,
            created_at: now,
        })
    }

    pub async fn touch_node_heartbeat(&self, name: &str) -> Result<bool, DbError> {
        let now = Utc::now().to_rfc3339();
        let res = sqlx::query("UPDATE nodes SET status = 'online', last_seen_at = ?1 WHERE name = ?2")
            .bind(&now)
            .bind(name)
            .execute(self.pool())
            .await?;
        Ok(res.rows_affected() > 0)
    }

    pub async fn delete_node(&self, id: Uuid) -> Result<bool, DbError> {
        let res = sqlx::query("DELETE FROM nodes WHERE id = ?1 AND is_local = 0")
            .bind(id.to_string())
            .execute(self.pool())
            .await?;
        Ok(res.rows_affected() > 0)
    }

    pub async fn list_firewall_bans(&self) -> Result<Vec<FirewallBanRecord>, DbError> {
        let rows = sqlx::query(
            "SELECT id, ip_address, reason, expires_at, created_at FROM firewall_bans ORDER BY created_at DESC",
        )
        .fetch_all(self.pool())
        .await?;
        rows.iter().map(parse_ban_row).collect()
    }

    pub async fn create_firewall_ban(
        &self,
        ip_address: &str,
        reason: &str,
        expires_at: Option<DateTime<Utc>>,
    ) -> Result<FirewallBanRecord, DbError> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query(
            "INSERT INTO firewall_bans (id, ip_address, reason, expires_at, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )
        .bind(id.to_string())
        .bind(ip_address.trim())
        .bind(reason.trim())
        .bind(expires_at.map(|d| d.to_rfc3339()))
        .bind(now.to_rfc3339())
        .execute(self.pool())
        .await?;

        Ok(FirewallBanRecord {
            id,
            ip_address: ip_address.trim().to_owned(),
            reason: reason.trim().to_owned(),
            expires_at,
            created_at: now,
        })
    }

    pub async fn delete_firewall_ban(&self, id: Uuid) -> Result<bool, DbError> {
        let res = sqlx::query("DELETE FROM firewall_bans WHERE id = ?1")
            .bind(id.to_string())
            .execute(self.pool())
            .await?;
        Ok(res.rows_affected() > 0)
    }
}

fn parse_user_row(row: &sqlx::sqlite::SqliteRow) -> Result<UserRecord, DbError> {
    let id_str: String = row.try_get("id")?;
    let expire_str: Option<String> = row.try_get("expire_at")?;
    let owner_str: Option<String> = row.try_get("owner_admin_id")?;
    let created_str: String = row.try_get("created_at")?;
    let updated_str: String = row.try_get("updated_at")?;
    let ip_limit_i: i64 = row.try_get("ip_limit")?;

    Ok(UserRecord {
        id: parse_uuid(&id_str)?,
        username: row.try_get("username")?,
        email: row.try_get("email")?,
        status: row.try_get("status")?,
        traffic_limit_bytes: row.try_get("traffic_limit_bytes")?,
        traffic_used_bytes: row.try_get("traffic_used_bytes")?,
        expire_at: expire_str.as_deref().map(parse_dt).transpose()?,
        on_hold_duration_secs: row.try_get("on_hold_duration_secs")?,
        ip_limit: i32::try_from(ip_limit_i).unwrap_or(0),
        sub_token: row.try_get("sub_token")?,
        reset_strategy: row.try_get("reset_strategy")?,
        owner_admin_id: owner_str.as_deref().map(parse_uuid).transpose()?,
        created_at: parse_dt(&created_str)?,
        updated_at: parse_dt(&updated_str)?,
    })
}

fn parse_preset_row(row: &sqlx::sqlite::SqliteRow) -> Result<PlanPresetRecord, DbError> {
    let id_str: String = row.try_get("id")?;
    let created_str: String = row.try_get("created_at")?;
    let exp_i: i64 = row.try_get("expire_days")?;
    let ip_i: i64 = row.try_get("ip_limit")?;
    Ok(PlanPresetRecord {
        id: parse_uuid(&id_str)?,
        name: row.try_get("name")?,
        traffic_limit_gb: row.try_get("traffic_limit_gb")?,
        expire_days: i32::try_from(exp_i).unwrap_or(30),
        ip_limit: i32::try_from(ip_i).unwrap_or(2),
        reset_strategy: row.try_get("reset_strategy")?,
        created_at: parse_dt(&created_str)?,
    })
}

fn parse_reseller_row(row: &sqlx::sqlite::SqliteRow) -> Result<ResellerQuotaView, DbError> {
    let id_str: String = row.try_get("admin_id")?;
    let updated_str: String = row.try_get("updated_at")?;
    let max_u: i64 = row.try_get("max_users")?;
    Ok(ResellerQuotaView {
        admin_id: parse_uuid(&id_str)?,
        max_users: i32::try_from(max_u).unwrap_or(100),
        max_traffic_gb: row.try_get("max_traffic_gb")?,
        credit_balance: row.try_get("credit_balance")?,
        updated_at: parse_dt(&updated_str)?,
    })
}

fn parse_channel_row(row: &sqlx::sqlite::SqliteRow) -> Result<NotificationChannelView, DbError> {
    let id_str: String = row.try_get("id")?;
    let created_str: String = row.try_get("created_at")?;
    let enabled_i: i64 = row.try_get("is_enabled")?;
    Ok(NotificationChannelView {
        id: parse_uuid(&id_str)?,
        name: row.try_get("name")?,
        channel_type: row.try_get("channel_type")?,
        events_json: row.try_get("events_json")?,
        is_enabled: enabled_i != 0,
        created_at: parse_dt(&created_str)?,
    })
}

fn parse_node_row(row: &sqlx::sqlite::SqliteRow) -> Result<NodeRecord, DbError> {
    let id_str: String = row.try_get("id")?;
    let created_str: String = row.try_get("created_at")?;
    let seen_str: Option<String> = row.try_get("last_seen_at")?;
    let port_i: i64 = row.try_get("api_port")?;
    let local_i: i64 = row.try_get("is_local")?;
    Ok(NodeRecord {
        id: parse_uuid(&id_str)?,
        name: row.try_get("name")?,
        address: row.try_get("address")?,
        api_port: u16::try_from(port_i).unwrap_or(9090),
        is_local: local_i != 0,
        status: row.try_get("status")?,
        tags_json: row.try_get("tags_json")?,
        country_code: row.try_get("country_code")?,
        lat: row.try_get("lat")?,
        lon: row.try_get("lon")?,
        last_seen_at: seen_str.as_deref().map(parse_dt).transpose()?,
        created_at: parse_dt(&created_str)?,
    })
}

fn parse_ban_row(row: &sqlx::sqlite::SqliteRow) -> Result<FirewallBanRecord, DbError> {
    let id_str: String = row.try_get("id")?;
    let created_str: String = row.try_get("created_at")?;
    let exp_str: Option<String> = row.try_get("expires_at")?;
    Ok(FirewallBanRecord {
        id: parse_uuid(&id_str)?,
        ip_address: row.try_get("ip_address")?,
        reason: row.try_get("reason")?,
        expires_at: exp_str.as_deref().map(parse_dt).transpose()?,
        created_at: parse_dt(&created_str)?,
    })
}
