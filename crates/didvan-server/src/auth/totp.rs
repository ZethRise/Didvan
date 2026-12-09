use chrono::Utc;
use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, Mac};
use rand::RngCore;
use sha1::Sha1;
use subtle::ConstantTimeEq;

type HmacSha1 = Hmac<Sha1>;

const TOTP_STEP_SECS: i64 = 30;
const TOTP_DIGITS: u32 = 1_000_000;

pub fn generate_secret_base32() -> String {
    let mut bytes = [0u8; 20];
    rand::thread_rng().fill_bytes(&mut bytes);
    BASE32_NOPAD.encode(&bytes)
}

pub fn generate_recovery_codes(count: usize) -> Vec<String> {
    let mut codes = Vec::with_capacity(count);
    let mut buf = [0u8; 4];
    for _ in 0..count {
        rand::thread_rng().fill_bytes(&mut buf);
        let a = u16::from_be_bytes([buf[0], buf[1]]);
        let b = u16::from_be_bytes([buf[2], buf[3]]);
        codes.push(format!("{a:04X}-{b:04X}"));
    }
    codes
}

pub fn build_otpauth_uri(issuer: &str, username: &str, secret_base32: &str) -> String {
    format!(
        "otpauth://totp/{issuer}:{username}?secret={secret_base32}&issuer={issuer}&algorithm=SHA1&digits=6&period=30"
    )
}

pub fn compute_totp_at(secret_base32: &str, unix_secs: i64) -> Option<String> {
    let secret = BASE32_NOPAD
        .decode(secret_base32.trim().to_ascii_uppercase().as_bytes())
        .ok()?;
    let counter = u64::try_from(unix_secs.div_euclid(TOTP_STEP_SECS)).ok()?;
    let mut mac = HmacSha1::new_from_slice(&secret).ok()?;
    mac.update(&counter.to_be_bytes());
    let result = mac.finalize().into_bytes();
    let offset = usize::from(result[19] & 0x0f);
    let bin_code = u32::from_be_bytes([
        result[offset] & 0x7f,
        result[offset + 1],
        result[offset + 2],
        result[offset + 3],
    ]);
    let code = bin_code % TOTP_DIGITS;
    Some(format!("{code:06}"))
}

pub fn verify_totp(secret_base32: &str, code: &str) -> bool {
    let cleaned = code.trim();
    if cleaned.len() != 6 || !cleaned.bytes().all(|b| b.is_ascii_digit()) {
        return false;
    }
    let now = Utc::now().timestamp();
    for skew in [-1_i64, 0, 1] {
        let ts = now + skew * TOTP_STEP_SECS;
        if let Some(expected) = compute_totp_at(secret_base32, ts)
            && bool::from(expected.as_bytes().ct_eq(cleaned.as_bytes()))
        {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn totp_generation_and_verification() {
        let secret = generate_secret_base32();
        let now = Utc::now().timestamp();
        let code = compute_totp_at(&secret, now).unwrap_or_default();
        assert_eq!(code.len(), 6);
        assert!(verify_totp(&secret, &code));
        assert!(!verify_totp(&secret, "000000") || code == "000000");
    }
}
