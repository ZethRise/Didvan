use std::fmt::Write;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use didvan_shared::{
    InboundRecord, OutboundRecord, RoutingRuleRecord, RuleSetRecord, ShareUriItem, SplitDnsConfig,
    SubscriptionProfile,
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

pub fn synthesize_zurvan_toml(
    inbounds: &[InboundRecord],
    outbounds: &[OutboundRecord],
    rules: &[RoutingRuleRecord],
    rule_sets: &[RuleSetRecord],
    dns: &SplitDnsConfig,
) -> String {
    let mut out = String::with_capacity(2048);
    let _ = writeln!(out, "[log]");
    let _ = writeln!(out, "level = \"info\"");
    let _ = writeln!(out, "format = \"pretty\"\n");

    let _ = writeln!(out, "[api]");
    let _ = writeln!(out, "rest_listen = \"127.0.0.1:9090\"\n");

    let _ = writeln!(out, "[dns]");
    let _ = writeln!(out, "cache_capacity = {}", dns.cache_capacity);
    if let Some(ecs) = dns.edns_client_subnet.as_deref().filter(|s| !s.is_empty()) {
        let _ = writeln!(out, "edns_client_subnet = \"{}\"", escape_toml(ecs));
    }
    if dns.fakeip_enabled {
        let _ = writeln!(out, "\n[dns.fakeip]");
        let _ = writeln!(out, "enabled = true");
        let _ = writeln!(out, "inet4_range = \"{}\"", escape_toml(&dns.fakeip_inet4_range));
        let _ = writeln!(out, "inet6_range = \"{}\"", escape_toml(&dns.fakeip_inet6_range));
    }
    for srv in &dns.servers {
        let _ = writeln!(out, "\n[[dns.servers]]");
        let _ = writeln!(out, "tag = \"{}\"", escape_toml(&srv.tag));
        let _ = writeln!(out, "address = \"{}\"", escape_toml(&srv.address));
        if let Some(detour) = srv.detour.as_deref().filter(|s| !s.is_empty()) {
            let _ = writeln!(out, "detour = \"{}\"", escape_toml(detour));
        }
    }

    for ib in inbounds.iter().filter(|i| i.is_enabled) {
        let _ = writeln!(out, "\n[[inbounds]]");
        let _ = writeln!(out, "tag = \"{}\"", escape_toml(&ib.tag));
        let _ = writeln!(out, "type = \"{}\"", escape_toml(&ib.protocol));
        let _ = writeln!(out, "listen = \"{}\"", escape_toml(&ib.listen));
        let _ = writeln!(out, "listen_port = {}", ib.port);
        let _ = writeln!(out, "sniff = {}", ib.sniff_enabled);
        append_json_kv(&mut out, &ib.settings_json);

        if let Ok(Value::Object(tls)) = serde_json::from_str::<Value>(&ib.tls_json)
            && !tls.is_empty()
        {
            let _ = writeln!(out, "[inbounds.tls]");
            append_map_kv(&mut out, &tls);
        }
        if let Ok(Value::Object(tr)) = serde_json::from_str::<Value>(&ib.transport_json)
            && !tr.is_empty()
        {
            let _ = writeln!(out, "[inbounds.transport]");
            append_map_kv(&mut out, &tr);
        }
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

pub fn build_share_uris(
    host: &str,
    sub: &SubscriptionProfile,
    inbounds: &[InboundRecord],
) -> Vec<ShareUriItem> {
    let mut items = Vec::new();
    for ib in inbounds.iter().filter(|i| i.is_enabled) {
        let settings: Value = serde_json::from_str(&ib.settings_json).unwrap_or(Value::Null);
        let tls: Value = serde_json::from_str(&ib.tls_json).unwrap_or(Value::Null);
        let tr: Value = serde_json::from_str(&ib.transport_json).unwrap_or(Value::Null);
        let label = format!("{}-{}", sub.username, ib.tag);

        let uri = match ib.protocol.as_str() {
            "vless" => {
                let uuid = json_str(&settings, "uuid").unwrap_or(&sub.id.to_string()).to_owned();
                let flow = json_str(&settings, "flow").unwrap_or("xtls-rprx-vision");
                let sni = json_str(&tls, "server_name").unwrap_or(host);
                let pbk = json_str(&tls, "public_key").unwrap_or("");
                let sid = json_str(&tls, "short_id").unwrap_or("");
                let net = json_str(&tr, "type").unwrap_or("tcp");
                let security = if pbk.is_empty() { "tls" } else { "reality" };
                format!(
                    "vless://{uuid}@{host}:{}?encryption=none&flow={flow}&security={security}&sni={sni}&fp=chrome&pbk={pbk}&sid={sid}&type={net}#{label}",
                    ib.port
                )
            }
            "hysteria2" => {
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let sni = json_str(&tls, "server_name").unwrap_or(host);
                let obfs = json_str(&settings, "obfs_password").unwrap_or("");
                let obfs_q = if obfs.is_empty() {
                    String::new()
                } else {
                    format!("&obfs=salamander&obfs-password={obfs}")
                };
                format!("hy2://{pw}@{host}:{}?sni={sni}{obfs_q}#{label}", ib.port)
            }
            "tuic" | "tuic_v5" => {
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let sni = json_str(&tls, "server_name").unwrap_or(host);
                format!(
                    "tuic://{}:{pw}@{host}:{}?congestion_control=bbr&alpn=h3&sni={sni}#{label}",
                    sub.id, ib.port
                )
            }
            "trojan" => {
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let sni = json_str(&tls, "server_name").unwrap_or(host);
                format!("trojan://{pw}@{host}:{}?security=tls&sni={sni}#{label}", ib.port)
            }
            "shadowsocks" | "shadowsocks_2022" => {
                let method = json_str(&settings, "method").unwrap_or("2022-blake3-aes-128-gcm");
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let encoded = STANDARD.encode(format!("{method}:{pw}"));
                format!("ss://{encoded}@{host}:{}#{label}", ib.port)
            }
            "anytls" => {
                let pw = json_str(&settings, "password").unwrap_or(&sub.sub_token);
                let sni = json_str(&tls, "server_name").unwrap_or(host);
                format!("anytls://{pw}@{host}:{}?sni={sni}#{label}", ib.port)
            }
            "wireguard" | "amneziawg" => {
                let pubkey = json_str(&settings, "public_key").unwrap_or("<server-public-key>");
                format!(
                    "[Interface]\nPrivateKey = <client-private-key>\nAddress = 10.66.0.2/32\nDNS = 1.1.1.1\n\n[Peer]\nPublicKey = {pubkey}\nEndpoint = {host}:{}\nAllowedIPs = 0.0.0.0/0, ::/0",
                    ib.port
                )
            }
            other => format!("{other}://{host}:{}#{label}", ib.port),
        };

        items.push(ShareUriItem {
            tag: ib.tag.clone(),
            protocol: ib.protocol.clone(),
            uri,
        });
    }
    items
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
