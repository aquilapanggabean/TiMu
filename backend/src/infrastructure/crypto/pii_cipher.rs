use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use rand::RngCore;
use sha2::{Digest, Sha256};
use std::{collections::HashMap, sync::Arc};
use zeroize::Zeroizing;

use crate::error::AppError;

const NONCE_LEN: usize = 12;
const V2_MAGIC: [u8; 3] = [b'T', b'M', 0x02];
const V2_HEADER_LEN: usize = 3 + 2;

#[derive(Clone)]
pub struct PiiCipher {
    active_version: u16,
    keys: Arc<HashMap<u16, Zeroizing<[u8; 32]>>>,
}

impl std::fmt::Debug for PiiCipher {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PiiCipher")
            .field("active_version", &self.active_version)
            .field("loaded_versions", &self.keys.keys().collect::<Vec<_>>())
            .finish()
    }
}

impl PiiCipher {
    pub fn new(key: [u8; 32]) -> Self {
        let mut keys = HashMap::new();
        keys.insert(1, Zeroizing::new(key));
        Self {
            active_version: 1,
            keys: Arc::new(keys),
        }
    }

    pub fn from_keyring(
        active_version: u16,
        raw_keys: HashMap<u16, [u8; 32]>,
    ) -> Result<Self, String> {
        if !raw_keys.contains_key(&active_version) {
            return Err(format!(
                "Active PII key version {active_version} missing from keyring"
            ));
        }
        let keys = raw_keys
            .into_iter()
            .map(|(v, k)| (v, Zeroizing::new(k)))
            .collect();
        Ok(Self {
            active_version,
            keys: Arc::new(keys),
        })
    }

    pub fn active_version(&self) -> i16 {
        self.active_version as i16
    }

    /// Encrypts plaintext using AES-256-GCM Self-Describing Envelope v2:
    /// `["TM\x02" (3B) | key_version u16 BE (2B) | nonce (12B) | ciphertext + GCM tag]`,
    /// bound to AAD `tm2|kv={key_version}|uid={user_id}`.
    pub fn encrypt(&self, user_id: &str, plaintext: &str) -> Result<Vec<u8>, AppError> {
        let key = self
            .keys
            .get(&self.active_version)
            .ok_or_else(|| AppError::internal("Active PII key unavailable"))?;
        let cipher = Aes256Gcm::new_from_slice(&key[..])
            .map_err(|e| AppError::internal(format!("Cipher init error: {e}")))?;

        let mut nonce_bytes = [0u8; NONCE_LEN];
        rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
        let aad = format!("tm2|kv={}|uid={user_id}", self.active_version);

        let ciphertext = cipher
            .encrypt(
                Nonce::from_slice(&nonce_bytes),
                Payload {
                    msg: plaintext.as_bytes(),
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|e| AppError::internal(format!("AES-256-GCM encrypt error: {e}")))?;

        let mut out = Vec::with_capacity(V2_HEADER_LEN + NONCE_LEN + ciphertext.len());
        out.extend_from_slice(&V2_MAGIC);
        out.extend_from_slice(&self.active_version.to_be_bytes());
        out.extend_from_slice(&nonce_bytes);
        out.extend_from_slice(&ciphertext);
        Ok(out)
    }

    pub fn decrypt(&self, user_id: &str, blob: &[u8]) -> Result<String, AppError> {
        if blob.len() > V2_HEADER_LEN + NONCE_LEN && blob[..3] == V2_MAGIC {
            let ver = u16::from_be_bytes([blob[3], blob[4]]);
            let key = self
                .keys
                .get(&ver)
                .ok_or_else(|| AppError::internal(format!("PII key version {ver} not loaded")))?;
            let cipher = Aes256Gcm::new_from_slice(&key[..])
                .map_err(|e| AppError::internal(format!("Cipher init error: {e}")))?;
            let (nonce_bytes, ciphertext) = blob[V2_HEADER_LEN..].split_at(NONCE_LEN);
            let aad = format!("tm2|kv={ver}|uid={user_id}");

            let plaintext = cipher
                .decrypt(
                    Nonce::from_slice(nonce_bytes),
                    Payload {
                        msg: ciphertext,
                        aad: aad.as_bytes(),
                    },
                )
                .map_err(|_| AppError::internal("AES-256-GCM v2 auth/AAD mismatch"))?;
            return String::from_utf8(plaintext)
                .map_err(|e| AppError::internal(format!("Decrypted PII is not valid UTF-8: {e}")));
        }

        // Backwards compatibility: legacy v1 blob `[12-byte nonce || ciphertext || 16-byte GCM tag]`
        if blob.len() <= NONCE_LEN {
            return Err(AppError::internal("Invalid encrypted PII blob length"));
        }
        let key_v1 = self
            .keys
            .get(&1)
            .ok_or_else(|| AppError::internal("Legacy PII key v1 not loaded"))?;
        let cipher = Aes256Gcm::new_from_slice(&key_v1[..])
            .map_err(|e| AppError::internal(format!("Cipher init error: {e}")))?;
        let (nonce_bytes, ciphertext) = blob.split_at(NONCE_LEN);

        let plaintext = cipher
            .decrypt(
                Nonce::from_slice(nonce_bytes),
                Payload {
                    msg: ciphertext,
                    aad: user_id.as_bytes(),
                },
            )
            .map_err(|_| AppError::internal("AES-256-GCM authentication or AAD mismatch"))?;

        String::from_utf8(plaintext)
            .map_err(|e| AppError::internal(format!("Decrypted PII is not valid UTF-8: {e}")))
    }

    /// Generates a random 32-byte per-user DEK and wraps it with the platform master keyring.
    /// Deleting the wrapped DEK permanently crypto-shreds all fields encrypted under it (UU PDP / PP 33/2026).
    pub fn generate_and_wrap_user_dek(
        &self,
        user_id: &str,
    ) -> Result<([u8; 32], Vec<u8>), AppError> {
        let mut dek = [0u8; 32];
        rand::rngs::OsRng.fill_bytes(&mut dek);
        let aad_id = format!("dek:{user_id}");
        let wrapped = self.encrypt(&aad_id, &STANDARD.encode(dek))?;
        Ok((dek, wrapped))
    }

    /// Unwraps a per-user DEK using the platform master keyring.
    pub fn unwrap_user_dek(&self, user_id: &str, wrapped: &[u8]) -> Result<[u8; 32], AppError> {
        let aad_id = format!("dek:{user_id}");
        let b64 = self.decrypt(&aad_id, wrapped)?;
        let bytes = STANDARD
            .decode(b64.trim())
            .map_err(|e| AppError::internal(format!("Invalid wrapped DEK encoding: {e}")))?;
        if bytes.len() != 32 {
            return Err(AppError::internal("Invalid unwrapped DEK length"));
        }
        let mut dek = [0u8; 32];
        dek.copy_from_slice(&bytes);
        Ok(dek)
    }

    /// Encrypts plaintext under a per-user DEK using AES-256-GCM with contextual AAD.
    pub fn encrypt_with_dek(
        dek: &[u8; 32],
        aad: &str,
        plaintext: &str,
    ) -> Result<Vec<u8>, AppError> {
        let cipher = Aes256Gcm::new_from_slice(dek)
            .map_err(|e| AppError::internal(format!("DEK cipher init error: {e}")))?;
        let mut nonce_bytes = [0u8; NONCE_LEN];
        rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
        let ciphertext = cipher
            .encrypt(
                Nonce::from_slice(&nonce_bytes),
                Payload {
                    msg: plaintext.as_bytes(),
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|e| AppError::internal(format!("DEK encrypt error: {e}")))?;
        let mut out = Vec::with_capacity(NONCE_LEN + ciphertext.len());
        out.extend_from_slice(&nonce_bytes);
        out.extend_from_slice(&ciphertext);
        Ok(out)
    }

    /// Decrypts ciphertext previously encrypted with `encrypt_with_dek`.
    pub fn decrypt_with_dek(dek: &[u8; 32], aad: &str, blob: &[u8]) -> Result<String, AppError> {
        if blob.len() <= NONCE_LEN {
            return Err(AppError::internal("Invalid DEK-encrypted blob length"));
        }
        let cipher = Aes256Gcm::new_from_slice(dek)
            .map_err(|e| AppError::internal(format!("DEK cipher init error: {e}")))?;
        let (nonce_bytes, ciphertext) = blob.split_at(NONCE_LEN);
        let plaintext = cipher
            .decrypt(
                Nonce::from_slice(nonce_bytes),
                Payload {
                    msg: ciphertext,
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|_| AppError::internal("DEK decryption or AAD mismatch"))?;
        String::from_utf8(plaintext)
            .map_err(|e| AppError::internal(format!("DEK-decrypted text is not valid UTF-8: {e}")))
    }
}

pub fn hash_email(email: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(email.trim().to_lowercase().as_bytes());
    hex::encode(hasher.finalize())
}

/// Normalizes email aliases to stop 1-inbox mass account farming:
/// - Lowercases & trims
/// - Maps `googlemail.com` -> `gmail.com`
/// - Strips `+subaddress` tags (e.g. `user+bot1@gmail.com` -> `user@gmail.com`)
/// - For Gmail, removes dots in the local part (e.g. `u.s.e.r@gmail.com` -> `user@gmail.com`)
pub fn canonicalize_email(email: &str) -> String {
    let normalized = email.trim().to_lowercase();
    let Some((local_raw, domain_raw)) = normalized.rsplit_once('@') else {
        return normalized;
    };
    let domain = if domain_raw == "googlemail.com" {
        "gmail.com"
    } else {
        domain_raw
    };
    let local_no_plus = local_raw.split('+').next().unwrap_or(local_raw);
    let local_clean = if domain == "gmail.com" {
        local_no_plus.replace('.', "")
    } else {
        local_no_plus.to_string()
    };
    format!("{local_clean}@{domain}")
}

pub fn hash_canonical_email(email: &str) -> String {
    hash_email(&canonicalize_email(email))
}

pub fn hash_sha256_hex(raw: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn mask_destination(raw: &str) -> String {
    let trimmed = raw.trim();
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 4 {
        return "••••".to_string();
    }
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("••••{tail}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pii_cipher_roundtrip_and_aad_mismatch() {
        let cipher = PiiCipher::new([7u8; 32]);
        let encrypted = cipher.encrypt("user_123", "+6281234567890").unwrap();
        assert_eq!(&encrypted[..3], &V2_MAGIC);
        assert!(encrypted.len() > V2_HEADER_LEN + 12 + 16);

        let decrypted = cipher.decrypt("user_123", &encrypted).unwrap();
        assert_eq!(decrypted, "+6281234567890");

        // Moving ciphertext to another user_id must fail due to AAD binding
        assert!(cipher.decrypt("user_999", &encrypted).is_err());

        // Header version tampering must fail AAD check
        let mut tampered = encrypted.clone();
        tampered[4] = 99;
        assert!(cipher.decrypt("user_123", &tampered).is_err());
    }

    #[test]
    fn test_pii_cipher_key_rotation_reads_v1_and_v2() {
        let key_v1 = [1u8; 32];
        let key_v2 = [2u8; 32];

        // Legacy v1 blob encrypted directly with raw AAD = user_id (without TM\x02 header)
        let cipher_v1_raw = Aes256Gcm::new_from_slice(&key_v1).unwrap();
        let nonce = [9u8; NONCE_LEN];
        let mut legacy_blob = nonce.to_vec();
        legacy_blob.extend_from_slice(
            &cipher_v1_raw
                .encrypt(
                    Nonce::from_slice(&nonce),
                    Payload {
                        msg: b"legacy@timu.id",
                        aad: b"usr_abc",
                    },
                )
                .unwrap(),
        );

        let mut keyring = HashMap::new();
        keyring.insert(1, key_v1);
        keyring.insert(2, key_v2);
        let rotated = PiiCipher::from_keyring(2, keyring).unwrap();

        assert_eq!(
            rotated.decrypt("usr_abc", &legacy_blob).unwrap(),
            "legacy@timu.id"
        );
        let v2_blob = rotated.encrypt("usr_abc", "new@timu.id").unwrap();
        assert_eq!(u16::from_be_bytes([v2_blob[3], v2_blob[4]]), 2);
        assert_eq!(rotated.decrypt("usr_abc", &v2_blob).unwrap(), "new@timu.id");
    }

    #[test]
    fn test_email_hash_is_deterministic_case_insensitive() {
        assert_eq!(
            hash_email("Talenta@TiMu.demo "),
            hash_email("talenta@timu.demo")
        );
        assert_eq!(
            canonicalize_email("B.u.d.i+bot99@googlemail.com"),
            "budi@gmail.com"
        );
        assert_eq!(
            hash_canonical_email("b.u.d.i+1@gmail.com"),
            hash_canonical_email("budi@gmail.com")
        );
        assert_eq!(
            canonicalize_email("owner+test2@company.co.id"),
            "owner@company.co.id"
        );
    }

    #[test]
    fn test_per_user_dek_crypto_shredding_roundtrip_and_isolation() {
        let master = PiiCipher::new([9u8; 32]);
        let (dek, wrapped) = master.generate_and_wrap_user_dek("usr_a").unwrap();
        let unwrapped = master.unwrap_user_dek("usr_a", &wrapped).unwrap();
        assert_eq!(dek, unwrapped);
        assert!(master.unwrap_user_dek("usr_b", &wrapped).is_err());

        let enc = PiiCipher::encrypt_with_dek(&dek, "usr_a:nik", "3273010101010001").unwrap();
        assert_eq!(
            PiiCipher::decrypt_with_dek(&unwrapped, "usr_a:nik", &enc).unwrap(),
            "3273010101010001"
        );
        assert!(PiiCipher::decrypt_with_dek(&unwrapped, "usr_a:bank", &enc).is_err());
        let (other_dek, _) = master.generate_and_wrap_user_dek("usr_b").unwrap();
        assert!(PiiCipher::decrypt_with_dek(&other_dek, "usr_a:nik", &enc).is_err());
    }
}
