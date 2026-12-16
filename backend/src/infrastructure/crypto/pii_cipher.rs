use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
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
}

pub fn hash_email(email: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(email.trim().to_lowercase().as_bytes());
    hex::encode(hasher.finalize())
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
    }
}
