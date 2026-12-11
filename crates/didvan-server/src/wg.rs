use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use sha2::{Digest, Sha256};
use uuid::Uuid;
use x25519_dalek::{PublicKey, StaticSecret};

#[derive(Debug, Clone)]
pub struct WgClientProfile {
    pub private_key: String,
    pub public_key: String,
    pub address_v4: String,
    pub address_v6: String,
}

pub fn derive_wg_client_profile(
    user_id: Uuid,
    sub_token: &str,
    inbound_tag: &str,
) -> WgClientProfile {
    let mut hasher = Sha256::new();
    hasher.update(b"didvan-wg-client-v1:");
    hasher.update(user_id.as_bytes());
    hasher.update(b":");
    hasher.update(sub_token.as_bytes());
    hasher.update(b":");
    hasher.update(inbound_tag.as_bytes());
    let digest = hasher.finalize();

    let mut key_bytes = [0_u8; 32];
    key_bytes.copy_from_slice(&digest);
    let secret = StaticSecret::from(key_bytes);
    let public = PublicKey::from(&secret);

    let mut ip_hasher = Sha256::new();
    ip_hasher.update(b"didvan-wg-ipam-v1:");
    ip_hasher.update(user_id.as_bytes());
    ip_hasher.update(b":");
    ip_hasher.update(inbound_tag.as_bytes());
    let ip_digest = ip_hasher.finalize();
    let octet3 = ip_digest[0] % 254;
    let octet4 = (ip_digest[1] % 252).saturating_add(2);

    WgClientProfile {
        private_key: STANDARD.encode(secret.to_bytes()),
        public_key: STANDARD.encode(public.as_bytes()),
        address_v4: format!("10.66.{octet3}.{octet4}/32"),
        address_v6: format!("fd66::{octet3:x}:{octet4:x}/128"),
    }
}

pub fn derive_wg_server_public_key(private_key_b64: &str) -> Option<String> {
    let raw = STANDARD.decode(private_key_b64.trim()).ok()?;
    if raw.len() != 32 {
        return None;
    }
    let mut bytes = [0_u8; 32];
    bytes.copy_from_slice(&raw);
    let secret = StaticSecret::from(bytes);
    let public = PublicKey::from(&secret);
    Some(STANDARD.encode(public.as_bytes()))
}
