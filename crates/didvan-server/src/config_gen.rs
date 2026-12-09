use std::fmt::Write;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use didvan_shared::{
    InboundRecord, OutboundRecord, RoutingRuleRecord, RuleSetRecord, ShareUriItem, SplitDnsConfig,
    SubscriptionProfile, UserRecord,
};
use serde_json::Value;

pub fn bootstrap_default_zurvan_toml(api_url: &str) -> String {
    let rest_listen = api_url
        .trim()
        .strip_prefix("http://")
        .or_else(|| api_url.trim().strip_prefix("https://"))
        .unwrap_or("127.0.0.1:9090")
        .split('/')
        .next()
        .filter(|s| !s.is_empty())
        .unwrap_or("127.0.0.1:9090");

    format!(
        "[log]\nlevel = \"info\"\nformat = \"pretty\"\n\n\
         [api]\nrest_listen = \"{rest_listen}\"\n\n\
         [[inbounds]]\ntag = \"didvan-mixed-in\"\ntype = \"mixed\"\nlisten = \"127.0.0.1\"\nlisten_port = 10808\nsniff = true\n\n\
         [[outbounds]]\ntag = \"direct\"\ntype = \"direct\"\n\n\
         [[outbounds]]\ntag = \"block\"\ntype = \"block\"\n\n\
         [route]\nfinal = \"direct\"\n"
    )
}

pub fn default_split_dns() -> SplitDnsConfig {
    SplitDnsConfig {
        servers: vec![
            didvan_shared::DnsServerEntry {
                tag: "cloudflare-doh".to_owned(),
                address: "https://1.1.1.1/dns-query".to_owned(),
                detour: None,
            },
            didvan_shared::DnsServerEntry {
                tag: "local-udp".to_owned(),
                address: "udp://8.8.8.8:53".to_owned(),
                detour: Some("direct".to_owned()),
            },
        ],
        fakeip_enabled: false,
        fakeip_inet4_range: "198.18.0.0/15".to_owned(),
        fakeip_inet6_range: "fc00::/18".to_owned(),
        cache_capacity: 4096,
        edns_client_subnet: None,
    }
}

pub fn normalize_zurvan_protocol(protocol: &str) -> &'static str {
    match protocol.trim().to_ascii_lowercase().as_str() {
        "vless" => "vless",
        "vmess" => "vmess",
        "trojan" => "trojan",
        "shadowsocks" | "shadowsocks_2022" | "ss" => "shadowsocks",
        "hysteria2" | "hy2" => "hysteria2",
        "tuic" | "tuic_v5" => "tuic",
        "any-tls" | "anytls" => "any-tls",
        "wire-guard" | "wireguard" | "amneziawg" => "wire-guard",
        "socks" | "socks5" => "socks",
        "http" => "http",
        _ => "mixed",
    }
}

pub fn synthesize_zurvan_toml(
    inbounds: &[InboundRecord],
    outbounds: &[OutboundRecord],
    rules: &[RoutingRuleRecord],
    rule_sets: &[RuleSetRecord],
    dns: &SplitDnsConfig,
    users: &[UserRecord],
) -> String {
    let mut out = String::with_capacity(4096);
    let _ = writeln!(out, "[log]");
    let _ = writeln!(out, "level = \"info\"");
    let _ = writeln!(out, "format = \"pretty\"\n");

    let _ = writeln!(out, "[api]");
    let _ = writeln!(out, "rest_listen = \"127.0.0.1:9090\"\n");

    write_dns_section(&mut out, dns);

    for ib in inbounds.iter().filter(|i| i.is_enabled) {
        write_inbound_section(&mut out, ib, users);
    }

    for ob in outbounds {
        let _ = writeln!(out, "\n[[outbounds]]");
        let _ = writeln!(out, "tag = \"{}\"", escape_toml(&ob.tag));
        let _ = writeln!(out, "type = \"{}\"", escape_toml(&ob.protocol));
        append_json_kv(&mut out, &ob.settings_json);
    }

    let default_tag = outbounds
        .iter()
        .find(|o| o.is_default)
        .map_or("direct", |o| o.tag.as_str());

    let _ = writeln!(out, "\n[route]");
    let _ = writeln!(out, "final = \"{}\"", escape_toml(default_tag));

    for rs in rule_sets {
        let _ = writeln!(out, "\n[[route.rule_sets]]");
        let _ = writeln!(out, "tag = \"{}\"", escape_toml(&rs.tag));
        let _ = writeln!(out, "type = \"{}\"", escape_toml(&rs.source_type));
        let _ = writeln!(out, "format = \"{}\"", escape_toml(&rs.format));
        if let Some(url) = rs.source_url.as_deref().filter(|s| !s.is_empty()) {
            let _ = writeln!(out, "url = \"{}\"", escape_toml(url));
        } else {
            let _ = writeln!(out, "path = \"{}\"", escape_toml(&rs.local_path));
        }
    }

    for rule in rules.iter().filter(|r| r.is_enabled) {
        let _ = writeln!(out, "\n[[route.rules]]");
        append_json_kv(&mut out, &rule.match_json);
        let _ = writeln!(out, "outbound = \"{}\"", escape_toml(&rule.outbound_tag));
    }

    out
}

fn write_dns_section(out: &mut String, dns: &SplitDnsConfig) {
    let _ = writeln!(out, "[dns]");
    let _ = writeln!(out, "cache_capacity = {}", dns.cache_capacity);
    if let Some(ecs) = dns.edns_client_subnet.as_deref().filter(|s| !s.is_empty()) {
        let _ = writeln!(out, "edns_client_subnet = \"{}\"", escape_toml(ecs));
    }
    if dns.fakeip_enabled {
        let _ = writeln!(out, "\n[dns.fakeip]");
        let _ = writeln!(out, "enabled = true");
        let _ = writeln!(
            out,
            "inet4_range = \"{}\"",
            escape_toml(&dns.fakeip_inet4_range)
        );
        let _ = writeln!(
            out,
            "inet6_range = \"{}\"",
            escape_toml(&dns.fakeip_inet6_range)
        );
    }
    for srv in &dns.servers {
        let _ = writeln!(out, "\n[[dns.servers]]");
        let _ = writeln!(out, "tag = \"{}\"", escape_toml(&srv.tag));
        let _ = writeln!(out, "address = \"{}\"", escape_toml(&srv.address));
        if let Some(detour) = srv.detour.as_deref().filter(|s| !s.is_empty()) {
            let _ = writeln!(out, "detour = \"{}\"", escape_toml(detour));
        }
    }
}

fn matching_users<'a>(_ib: &InboundRecord, users: &'a [UserRecord]) -> Vec<&'a UserRecord> {
    users.iter().filter(|u| u.status == "active").collect()
}

#[allow(clippy::too_many_lines)]
fn write_inbound_section(out: &mut String, ib: &InboundRecord, users: &[UserRecord]) {
    let proto = normalize_zurvan_protocol(&ib.protocol);
    let settings: Value = serde_json::from_str(&ib.settings_json).unwrap_or(Value::Null);
    let tls: Value = serde_json::from_str(&ib.tls_json).unwrap_or(Value::Null);
    let tr: Value = serde_json::from_str(&ib.transport_json).unwrap_or(Value::Null);
    let active_users = matching_users(ib, users);

    let _ = writeln!(out, "\n[[inbounds]]");
    let _ = writeln!(out, "tag = \"{}\"", escape_toml(&ib.tag));
    let _ = writeln!(out, "type = \"{proto}\"");
    let _ = writeln!(out, "listen = \"{}\"", escape_toml(&ib.listen));
    let _ = writeln!(out, "listen_port = {}", ib.port);
    let _ = writeln!(out, "sniff = {}", ib.sniff_enabled);

    match proto {
        "vless" => {
            if let Some(dec) = json_str(&settings, "decryption").filter(|d| *d != "none") {
                let _ = writeln!(out, "decryption = \"{}\"", escape_toml(dec));
            }
            let flow = json_str(&settings, "flow").filter(|f| *f != "none");
            let mut entries = Vec::new();
            if let Some(default_uuid) = json_str(&settings, "uuid") {
                entries.push(format_vless_user("default", default_uuid, flow));
            }
            for u in &active_users {
                entries.push(format_vless_user(&u.username, &u.id.to_string(), flow));
            }
            if entries.is_empty() {
                entries.push(format_vless_user("default", &ib.id.to_string(), flow));
            }
            let _ = writeln!(out, "users = [{}]", entries.join(", "));
        }
        "vmess" => {
            let mut entries = Vec::new();
            if let Some(default_uuid) = json_str(&settings, "uuid") {
                entries.push(format_vless_user("default", default_uuid, None));
            }
            for u in &active_users {
                entries.push(format_vless_user(&u.username, &u.id.to_string(), None));
            }
            if entries.is_empty() {
                entries.push(format_vless_user("default", &ib.id.to_string(), None));
            }
            let _ = writeln!(out, "users = [{}]", entries.join(", "));
        }
        "trojan" | "any-tls" => {
            let mut entries = Vec::new();
            if let Some(pw) = json_str(&settings, "password") {
                entries.push(format_password_user("default", pw));
            }
            for u in &active_users {
                entries.push(format_password_user(&u.username, &u.sub_token));
            }
            if entries.is_empty() {
                entries.push(format_password_user("default", &ib.id.to_string()));
            }
            let _ = writeln!(out, "users = [{}]", entries.join(", "));
        }
        "shadowsocks" => {
            let method = json_str(&settings, "method").unwrap_or("aes-256-gcm");
            let password = json_str(&settings, "password").unwrap_or("didvan-ss-default-key");
            let _ = writeln!(out, "method = \"{}\"", escape_toml(method));
            let _ = writeln!(out, "password = \"{}\"", escape_toml(password));
        }
        "hysteria2" => {
            if let Some(up) = settings.get("up_mbps").and_then(Value::as_u64) {
                let _ = writeln!(out, "up_mbps = {up}");
            }
            if let Some(down) = settings.get("down_mbps").and_then(Value::as_u64) {
                let _ = writeln!(out, "down_mbps = {down}");
            }
            let mut entries = Vec::new();
            if let Some(pw) = json_str(&settings, "password") {
                entries.push(format_password_user("default", pw));
            }
            for u in &active_users {
                entries.push(format_password_user(&u.username, &u.sub_token));
            }
            if entries.is_empty() {
                entries.push(format_password_user("default", &ib.id.to_string()));
            }
            let _ = writeln!(out, "users = [{}]", entries.join(", "));
            if let Some(obfs_pw) = json_str(&settings, "obfs_password") {
                let obfs_type = json_str(&settings, "obfs_type").unwrap_or("salamander");
                let _ = writeln!(out, "[inbounds.obfs]");
                let _ = writeln!(out, "type = \"{}\"", escape_toml(obfs_type));
                let _ = writeln!(out, "password = \"{}\"", escape_toml(obfs_pw));
            }
        }
        "tuic" => {
            let cc = json_str(&settings, "congestion_control").unwrap_or("bbr");
            let _ = writeln!(out, "congestion_control = \"{}\"", escape_toml(cc));
            let mut entries = Vec::new();
            if let Some(uuid) = json_str(&settings, "uuid") {
                let pw = json_str(&settings, "password").unwrap_or("didvan-tuic");
                entries.push(format_tuic_user("default", uuid, pw));
            }
            for u in &active_users {
                entries.push(format_tuic_user(&u.username, &u.id.to_string(), &u.sub_token));
            }
            if entries.is_empty() {
                let pw = json_str(&settings, "password").unwrap_or("didvan-tuic");
                entries.push(format_tuic_user("default", &ib.id.to_string(), pw));
            }
            let _ = writeln!(out, "users = [{}]", entries.join(", "));
        }
        "wire-guard" => {
            if let Some(pk) = json_str(&settings, "private_key") {
                let _ = writeln!(out, "private_key = \"{}\"", escape_toml(pk));
            }
            if let Some(mtu) = settings.get("mtu").and_then(Value::as_u64) {
                let _ = writeln!(out, "mtu = {mtu}");
            }
        }
        "socks" | "http" | "mixed" => {
            if let (Some(u), Some(p)) = (
                json_str(&settings, "username"),
                json_str(&settings, "password"),
            ) {
                let _ = writeln!(
                    out,
                    "users = [{{ username = \"{}\", password = \"{}\" }}]",
                    escape_toml(u),
                    escape_toml(p)
                );
            }
        }
        _ => {}
    }

    if matches!(
        proto,
        "vless" | "vmess" | "trojan" | "hysteria2" | "tuic" | "any-tls"
    ) {
        write_tls_section(out, &tls);
    }

    if matches!(proto, "vless" | "vmess" | "trojan") {
        write_transport_section(out, &tr);
    }
}

fn format_vless_user(name: &str, uuid: &str, flow: Option<&str>) -> String {
    match flow {
        Some(f) if !f.is_empty() => format!(
            "{{ name = \"{}\", uuid = \"{}\", flow = \"{}\" }}",
            escape_toml(name),
            escape_toml(uuid),
            escape_toml(f)
        ),
        _ => format!(
            "{{ name = \"{}\", uuid = \"{}\" }}",
            escape_toml(name),
            escape_toml(uuid)
        ),
    }
}

fn format_password_user(name: &str, password: &str) -> String {
    format!(
        "{{ name = \"{}\", password = \"{}\" }}",
        escape_toml(name),
        escape_toml(password)
    )
}

fn format_tuic_user(name: &str, uuid: &str, password: &str) -> String {
    format!(
        "{{ name = \"{}\", uuid = \"{}\", password = \"{}\" }}",
        escape_toml(name),
        escape_toml(uuid),
        escape_toml(password)
    )
}

fn write_tls_section(out: &mut String, tls: &Value) {
    let sec = json_str(tls, "security").unwrap_or("");
    let enabled = tls
        .get("enabled")
        .and_then(Value::as_bool)
        .unwrap_or(!sec.is_empty() && sec != "none");
    if !enabled || sec == "none" {
        return;
    }

    let is_reality = sec == "reality" || json_str(tls, "private_key").is_some();
    let server_names = parse_csv_or_array(tls, "server_names", "server_name");

    let _ = writeln!(out, "[inbounds.tls]");
    let _ = writeln!(out, "enabled = true");
    if let Some(first_sni) = server_names.first() {
        let _ = writeln!(out, "server_name = \"{}\"", escape_toml(first_sni));
    }

    if is_reality {
        let dest = json_str(tls, "dest").unwrap_or("www.cloudflare.com:443");
        let (handshake_server, handshake_port) = split_host_port(dest, 443);
        let private_key = json_str(tls, "private_key").unwrap_or("");
        let short_ids = parse_csv_or_array(tls, "short_ids", "short_id");
        let _ = writeln!(out, "[inbounds.tls.reality]");
        let _ = writeln!(out, "enabled = true");
        let _ = writeln!(
            out,
            "handshake_server = \"{}\"",
            escape_toml(&handshake_server)
        );
        let _ = writeln!(out, "handshake_port = {handshake_port}");
        let _ = writeln!(out, "private_key = \"{}\"", escape_toml(private_key));
        if !short_ids.is_empty() {
            let quoted: Vec<String> = short_ids
                .iter()
                .map(|s| format!("\"{}\"", escape_toml(s)))
                .collect();
            let _ = writeln!(out, "short_ids = [{}]", quoted.join(", "));
        }
        if !server_names.is_empty() {
            let quoted: Vec<String> = server_names
                .iter()
                .map(|s| format!("\"{}\"", escape_toml(s)))
                .collect();
            let _ = writeln!(out, "server_names = [{}]", quoted.join(", "));
        }
    } else {
        if let Some(cert) = json_str(tls, "certificate_path") {
            let _ = writeln!(out, "certificate_path = \"{}\"", escape_toml(cert));
        }
        if let Some(key) = json_str(tls, "key_path") {
            let _ = writeln!(out, "key_path = \"{}\"", escape_toml(key));
        }
        let alpn = parse_csv_or_array(tls, "alpn", "alpn");
        if !alpn.is_empty() {
            let quoted: Vec<String> = alpn
                .iter()
                .map(|a| format!("\"{}\"", escape_toml(a)))
                .collect();
            let _ = writeln!(out, "alpn = [{}]", quoted.join(", "));
        }
    }
}

fn write_transport_section(out: &mut String, tr: &Value) {
    let raw_type = json_str(tr, "type").unwrap_or("tcp").to_ascii_lowercase();
    match raw_type.as_str() {
        "ws" => {
            let _ = writeln!(out, "[inbounds.transport]");
            let _ = writeln!(out, "type = \"ws\"");
            let path = json_str(tr, "path").unwrap_or("/");
            let _ = writeln!(out, "path = \"{}\"", escape_toml(path));
            if let Some(edh) = json_str(tr, "early_data_header") {
                let _ = writeln!(out, "early_data_header = \"{}\"", escape_toml(edh));
            }
        }
        "grpc" => {
            let _ = writeln!(out, "[inbounds.transport]");
            let _ = writeln!(out, "type = \"grpc\"");
            let svc = json_str(tr, "service_name").unwrap_or("grpc");
            let _ = writeln!(out, "service_name = \"{}\"", escape_toml(svc));
        }
        "http-upgrade" | "httpupgrade" => {
            let _ = writeln!(out, "[inbounds.transport]");
            let _ = writeln!(out, "type = \"http-upgrade\"");
            let path = json_str(tr, "path").unwrap_or("/");
            let _ = writeln!(out, "path = \"{}\"", escape_toml(path));
            if let Some(h) = json_str(tr, "host") {
                let _ = writeln!(out, "host = \"{}\"", escape_toml(h));
            }
        }
        "xhttp" | "splithttp" => {
            let _ = writeln!(out, "[inbounds.transport]");
            let _ = writeln!(out, "type = \"xhttp\"");
            let path = json_str(tr, "path").unwrap_or("/");
            let _ = writeln!(out, "path = \"{}\"", escape_toml(path));
            if let Some(h) = json_str(tr, "host") {
                let _ = writeln!(out, "host = \"{}\"", escape_toml(h));
            }
            if let Some(m) = json_str(tr, "mode") {
                let _ = writeln!(out, "mode = \"{}\"", escape_toml(m));
            }
        }
        _ => {}
    }
}

fn split_host_port(raw: &str, default_port: u16) -> (String, u16) {
    let trimmed = raw.trim();
    if let Some((h, p)) = trimmed.rsplit_once(':')
        && let Ok(port) = p.parse::<u16>()
    {
        return (h.trim_matches(['[', ']']).to_owned(), port);
    }
    (trimmed.to_owned(), default_port)
}

fn parse_csv_or_array(val: &Value, array_key: &str, single_key: &str) -> Vec<String> {
    if let Some(arr) = val.get(array_key).and_then(Value::as_array) {
        let items: Vec<String> = arr
            .iter()
            .filter_map(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .collect();
        if !items.is_empty() {
            return items;
        }
    }
    if let Some(raw) = val.get(single_key).and_then(Value::as_str) {
        return raw
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .collect();
    }
    Vec::new()
}

fn url_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => {
                let _ = write!(out, "%{byte:02X}");
            }
        }
    }
    out
}

pub fn build_share_uris(
    host: &str,
    sub: &SubscriptionProfile,
    inbounds: &[InboundRecord],
) -> Vec<ShareUriItem> {
    let mut items = Vec::new();
    for ib in inbounds.iter().filter(|i| i.is_enabled) {
        let proto = normalize_zurvan_protocol(&ib.protocol);
        let settings: Value = serde_json::from_str(&ib.settings_json).unwrap_or(Value::Null);
        let tls: Value = serde_json::from_str(&ib.tls_json).unwrap_or(Value::Null);
        let tr: Value = serde_json::from_str(&ib.transport_json).unwrap_or(Value::Null);
        let raw_label = format!("{}-{}", sub.username, ib.tag);
        let encoded_label = url_encode(&raw_label);

        let uri = match proto {
            "vless" => build_vless_uri(host, ib.port, sub, &settings, &tls, &tr, &encoded_label),
            "vmess" => build_vmess_uri(host, ib.port, sub, &settings, &tls, &tr, &raw_label),
            "trojan" => build_trojan_uri(host, ib.port, sub, &settings, &tls, &tr, &encoded_label),
            "shadowsocks" => {
                let method = json_str(&settings, "method").unwrap_or("aes-256-gcm");
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let encoded = STANDARD.encode(format!("{method}:{pw}"));
                format!("ss://{encoded}@{host}:{}#{encoded_label}", ib.port)
            }
            "hysteria2" => {
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let sni = first_sni(&tls, host);
                let mut params = vec![
                    format!("sni={}", url_encode(&sni)),
                    "alpn=h3".to_owned(),
                ];
                if tls.get("allow_insecure").and_then(Value::as_bool).unwrap_or(false) {
                    params.push("insecure=1".to_owned());
                }
                if let Some(obfs_pw) = json_str(&settings, "obfs_password") {
                    let obfs_type = json_str(&settings, "obfs_type").unwrap_or("salamander");
                    params.push(format!("obfs={}", url_encode(obfs_type)));
                    params.push(format!("obfs-password={}", url_encode(obfs_pw)));
                }
                format!(
                    "hysteria2://{}@{host}:{}?{}#{encoded_label}",
                    url_encode(pw),
                    ib.port,
                    params.join("&")
                )
            }
            "tuic" => {
                let uuid = json_str(&settings, "uuid")
                    .map_or_else(|| sub.id.to_string(), ToOwned::to_owned);
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let sni = first_sni(&tls, host);
                let cc = json_str(&settings, "congestion_control").unwrap_or("bbr");
                let mut params = vec![
                    format!("congestion_control={}", url_encode(cc)),
                    "alpn=h3".to_owned(),
                    format!("sni={}", url_encode(&sni)),
                    "udp_relay_mode=native".to_owned(),
                ];
                if tls.get("allow_insecure").and_then(Value::as_bool).unwrap_or(false) {
                    params.push("allow_insecure=1".to_owned());
                }
                format!(
                    "tuic://{uuid}:{}@{host}:{}?{}#{encoded_label}",
                    url_encode(pw),
                    ib.port,
                    params.join("&")
                )
            }
            "any-tls" => {
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let sni = first_sni(&tls, host);
                let mut params = vec![format!("sni={}", url_encode(&sni))];
                if tls.get("allow_insecure").and_then(Value::as_bool).unwrap_or(false) {
                    params.push("insecure=1".to_owned());
                }
                format!(
                    "anytls://{}@{host}:{}?{}#{encoded_label}",
                    url_encode(pw),
                    ib.port,
                    params.join("&")
                )
            }
            "wire-guard" => {
                let pubkey = json_str(&settings, "public_key").unwrap_or("<server-public-key>");
                format!(
                    "[Interface]\nPrivateKey = <client-private-key>\nAddress = 10.66.0.2/32\nDNS = 1.1.1.1\n\n[Peer]\nPublicKey = {pubkey}\nEndpoint = {host}:{}\nAllowedIPs = 0.0.0.0/0, ::/0",
                    ib.port
                )
            }
            other => format!("{other}://{host}:{}#{encoded_label}", ib.port),
        };

        items.push(ShareUriItem {
            tag: ib.tag.clone(),
            protocol: ib.protocol.clone(),
            uri,
        });
    }
    items
}

fn first_sni(tls: &Value, fallback: &str) -> String {
    let names = parse_csv_or_array(tls, "server_names", "server_name");
    names.into_iter().next().unwrap_or_else(|| fallback.to_owned())
}

fn detect_security(tls: &Value) -> &'static str {
    let raw = json_str(tls, "security").unwrap_or("");
    if raw == "reality" || json_str(tls, "public_key").is_some() {
        "reality"
    } else if raw == "tls" || tls.get("enabled").and_then(Value::as_bool).unwrap_or(false) {
        "tls"
    } else {
        "none"
    }
}

fn normalized_uri_network(tr: &Value) -> &'static str {
    match json_str(tr, "type").unwrap_or("tcp").to_ascii_lowercase().as_str() {
        "ws" => "ws",
        "grpc" => "grpc",
        "http-upgrade" | "httpupgrade" => "httpupgrade",
        "xhttp" | "splithttp" => "xhttp",
        _ => "tcp",
    }
}

fn push_transport_params(params: &mut Vec<String>, tr: &Value, net: &str) {
    params.push(format!("type={net}"));
    match net {
        "tcp" => {
            params.push("headerType=none".to_owned());
        }
        "ws" | "httpupgrade" => {
            let path = json_str(tr, "path").unwrap_or("/");
            params.push(format!("path={}", url_encode(path)));
            if let Some(h) = json_str(tr, "host") {
                params.push(format!("host={}", url_encode(h)));
            }
        }
        "xhttp" => {
            let path = json_str(tr, "path").unwrap_or("/");
            params.push(format!("path={}", url_encode(path)));
            if let Some(h) = json_str(tr, "host") {
                params.push(format!("host={}", url_encode(h)));
            }
            if let Some(m) = json_str(tr, "mode") {
                params.push(format!("mode={}", url_encode(m)));
            }
        }
        "grpc" => {
            let svc = json_str(tr, "service_name").unwrap_or("grpc");
            params.push(format!("serviceName={}", url_encode(svc)));
        }
        _ => {}
    }
}

fn push_security_params(params: &mut Vec<String>, tls: &Value, host: &str, security: &str) {
    params.push(format!("security={security}"));
    let fp = json_str(tls, "fingerprint").unwrap_or("chrome");
    let sni = first_sni(tls, host);
    match security {
        "reality" => {
            params.push(format!("sni={}", url_encode(&sni)));
            params.push(format!("fp={}", url_encode(fp)));
            if let Some(pbk) = json_str(tls, "public_key") {
                params.push(format!("pbk={}", url_encode(pbk)));
            }
            let sids = parse_csv_or_array(tls, "short_ids", "short_id");
            if let Some(sid) = sids.first() {
                params.push(format!("sid={}", url_encode(sid)));
            }
            if let Some(spx) = json_str(tls, "spider_x") {
                params.push(format!("spx={}", url_encode(spx)));
            }
        }
        "tls" => {
            params.push(format!("sni={}", url_encode(&sni)));
            params.push(format!("fp={}", url_encode(fp)));
            let alpn = parse_csv_or_array(tls, "alpn", "alpn");
            if !alpn.is_empty() {
                params.push(format!("alpn={}", url_encode(&alpn.join(","))));
            }
            if tls.get("allow_insecure").and_then(Value::as_bool).unwrap_or(false) {
                params.push("allowInsecure=1".to_owned());
            }
        }
        _ => {}
    }
}

fn build_vless_uri(
    host: &str,
    port: u16,
    sub: &SubscriptionProfile,
    settings: &Value,
    tls: &Value,
    tr: &Value,
    encoded_label: &str,
) -> String {
    let uuid = json_str(settings, "uuid")
        .map_or_else(|| sub.id.to_string(), ToOwned::to_owned);
    let encryption = json_str(settings, "decryption").unwrap_or("none");
    let security = detect_security(tls);
    let net = normalized_uri_network(tr);
    let mut params = vec![format!("encryption={}", url_encode(encryption))];
    push_security_params(&mut params, tls, host, security);
    if net == "tcp"
        && matches!(security, "tls" | "reality")
        && let Some(flow) = json_str(settings, "flow").filter(|f| *f != "none")
    {
        params.push(format!("flow={}", url_encode(flow)));
    }
    push_transport_params(&mut params, tr, net);
    format!("vless://{uuid}@{host}:{port}?{}#{encoded_label}", params.join("&"))
}

fn build_vmess_uri(
    host: &str,
    port: u16,
    sub: &SubscriptionProfile,
    settings: &Value,
    tls: &Value,
    tr: &Value,
    raw_label: &str,
) -> String {
    let uuid = json_str(settings, "uuid")
        .map_or_else(|| sub.id.to_string(), ToOwned::to_owned);
    let scy = json_str(settings, "security").unwrap_or("auto");
    let net = normalized_uri_network(tr);
    let security = detect_security(tls);
    let path = if net == "grpc" {
        json_str(tr, "service_name").unwrap_or("grpc")
    } else if net == "tcp" {
        ""
    } else {
        json_str(tr, "path").unwrap_or("/")
    };
    let tr_host = json_str(tr, "host").unwrap_or("");
    let sni = if security == "tls" {
        first_sni(tls, host)
    } else {
        String::new()
    };
    let alpn = parse_csv_or_array(tls, "alpn", "alpn").join(",");
    let fp = if security == "tls" {
        json_str(tls, "fingerprint").unwrap_or("chrome")
    } else {
        ""
    };

    let payload = serde_json::json!({
        "v": "2",
        "ps": raw_label,
        "add": host,
        "port": port.to_string(),
        "id": uuid,
        "aid": "0",
        "scy": scy,
        "net": net,
        "type": "none",
        "host": tr_host,
        "path": path,
        "tls": if security == "tls" { "tls" } else { "" },
        "sni": sni,
        "alpn": alpn,
        "fp": fp,
    });
    let json_str = serde_json::to_string(&payload).unwrap_or_else(|_| "{}".to_owned());
    format!("vmess://{}", STANDARD.encode(json_str))
}

fn build_trojan_uri(
    host: &str,
    port: u16,
    sub: &SubscriptionProfile,
    settings: &Value,
    tls: &Value,
    tr: &Value,
    encoded_label: &str,
) -> String {
    let pw = json_str(settings, "password").unwrap_or(&sub.sub_token);
    let security = detect_security(tls);
    let net = normalized_uri_network(tr);
    let mut params = Vec::new();
    push_security_params(&mut params, tls, host, security);
    push_transport_params(&mut params, tr, net);
    format!(
        "trojan://{}@{host}:{port}?{}#{encoded_label}",
        url_encode(pw),
        params.join("&")
    )
}

pub fn render_subscription(
    format: &str,
    host: &str,
    sub: &SubscriptionProfile,
    inbounds: &[InboundRecord],
) -> (&'static str, String) {
    let uris = build_share_uris(host, sub, inbounds);
    match format {
        "clash" => {
            let mut yaml = String::from("mixed-port: 7890\nmode: rule\nproxies:\n");
            for item in &uris {
                let _ = writeln!(yaml, "  - name: \"{}\"", escape_toml(&item.tag));
                let _ = writeln!(yaml, "    type: {}", item.protocol);
                let _ = writeln!(yaml, "    server: {host}");
            }
            ("text/yaml; charset=utf-8", yaml)
        }
        "singbox" => {
            let outbounds: Vec<Value> = uris
                .iter()
                .map(|u| {
                    serde_json::json!({
                        "tag": u.tag,
                        "type": u.protocol,
                        "server": host,
                        "uri": u.uri,
                    })
                })
                .collect();
            let doc = serde_json::json!({
                "outbounds": outbounds,
            });
            (
                "application/json; charset=utf-8",
                serde_json::to_string_pretty(&doc).unwrap_or_else(|_| "{}".to_owned()),
            )
        }
        "zurvan" => {
            let mut toml = String::from("[log]\nlevel = \"info\"\n");
            for item in &uris {
                let _ = writeln!(toml, "\n[[outbounds]]");
                let _ = writeln!(toml, "tag = \"{}\"", escape_toml(&item.tag));
                let _ = writeln!(toml, "type = \"{}\"", escape_toml(&item.protocol));
                let _ = writeln!(toml, "server = \"{}\"", escape_toml(host));
            }
            ("text/plain; charset=utf-8", toml)
        }
        _ => {
            let joined = uris
                .iter()
                .map(|u| u.uri.as_str())
                .collect::<Vec<_>>()
                .join("\n");
            ("text/plain; charset=utf-8", STANDARD.encode(joined))
        }
    }
}

fn json_str<'a>(val: &'a Value, key: &str) -> Option<&'a str> {
    val.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}

fn escape_toml(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

fn append_json_kv(out: &mut String, raw: &str) {
    if let Ok(Value::Object(map)) = serde_json::from_str::<Value>(raw) {
        append_map_kv(out, &map);
    }
}

fn append_map_kv(out: &mut String, map: &serde_json::Map<String, Value>) {
    for (k, v) in map {
        match v {
            Value::String(s) if !s.is_empty() => {
                let _ = writeln!(out, "{k} = \"{}\"", escape_toml(s));
            }
            Value::Number(n) => {
                let _ = writeln!(out, "{k} = {n}");
            }
            Value::Bool(b) => {
                let _ = writeln!(out, "{k} = {b}");
            }
            Value::Array(arr) if !arr.is_empty() => {
                let items: Vec<String> = arr
                    .iter()
                    .filter_map(|x| match x {
                        Value::String(s) => Some(format!("\"{}\"", escape_toml(s))),
                        Value::Number(n) => Some(n.to_string()),
                        _ => None,
                    })
                    .collect();
                if !items.is_empty() {
                    let _ = writeln!(out, "{k} = [{}]", items.join(", "));
                }
            }
            _ => {}
        }
    }
}
