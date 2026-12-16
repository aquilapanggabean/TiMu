use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use utoipa::IntoParams;

use crate::error::AppError;

#[derive(Debug, Clone, Deserialize, IntoParams)]
pub struct CursorQuery {
    pub cursor: Option<String>,
    pub limit: Option<i64>,
}

impl CursorQuery {
    pub fn effective_limit(&self, default_limit: i64, max_limit: i64) -> i64 {
        self.limit.unwrap_or(default_limit).clamp(1, max_limit)
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TimeIdCursor {
    pub ts: DateTime<Utc>,
    pub id: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CodeIdCursor {
    pub code: String,
    pub id: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PriorityTimeIdCursor {
    pub is_priority: bool,
    pub ts: DateTime<Utc>,
    pub id: String,
}

pub fn encode_cursor<T: Serialize>(cursor: &T) -> Result<String, AppError> {
    let bytes = serde_json::to_vec(cursor).map_err(AppError::internal)?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

pub fn decode_cursor<T: for<'de> Deserialize<'de>>(raw: &str) -> Result<T, AppError> {
    let bytes = URL_SAFE_NO_PAD
        .decode(raw.trim())
        .map_err(|_| AppError::bad_request("Parameter cursor tidak valid."))?;
    serde_json::from_slice(&bytes)
        .map_err(|_| AppError::bad_request("Format cursor tidak valid."))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cursor_roundtrip_and_bounds() {
        let c = CodeIdCursor {
            code: "TM-4082".to_string(),
            id: "cand_nadia".to_string(),
        };
        let encoded = encode_cursor(&c).unwrap();
        let decoded: CodeIdCursor = decode_cursor(&encoded).unwrap();
        assert_eq!(decoded.code, "TM-4082");
        assert_eq!(decoded.id, "cand_nadia");

        let q = CursorQuery {
            cursor: None,
            limit: Some(500),
        };
        assert_eq!(q.effective_limit(20, 50), 50);
    }
}
