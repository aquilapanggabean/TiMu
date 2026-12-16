use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde::Serialize;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ErrorResponseBody {
    // RFC 9457 Problem Details fields
    #[serde(rename = "type")]
    pub problem_type: String,
    pub title: String,
    pub status: u16,
    pub detail: String,
    pub instance: String,
    // Backwards-compatible TiMu frontend fields
    pub error: String,
    pub code: String,
    pub insufficient_tokens: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub required_tokens: Option<i32>,
}

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{message}")]
    BadRequest { code: &'static str, message: String },

    #[error("{message}")]
    Unauthorized { code: &'static str, message: String },

    #[error("{message}")]
    PaymentRequired {
        message: String,
        required_tokens: Option<i32>,
    },

    #[error("{message}")]
    Forbidden { code: &'static str, message: String },

    #[error("{message}")]
    NotFound { code: &'static str, message: String },

    #[error("{message}")]
    Conflict { code: &'static str, message: String },

    #[error("{message}")]
    UnprocessableEntity { code: &'static str, message: String },

    #[error("{message}")]
    TooManyRequests { code: &'static str, message: String },

    #[error("{message}")]
    ServiceUnavailable { code: &'static str, message: String },

    #[error("Internal error: {0}")]
    Internal(String),
}

impl AppError {
    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::BadRequest {
            code: "BAD_REQUEST",
            message: message.into(),
        }
    }

    pub fn unauthorized(message: impl Into<String>) -> Self {
        Self::Unauthorized {
            code: "UNAUTHORIZED",
            message: message.into(),
        }
    }

    pub fn insufficient_tokens(message: impl Into<String>, required_tokens: Option<i32>) -> Self {
        Self::PaymentRequired {
            message: message.into(),
            required_tokens,
        }
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::Forbidden {
            code: "FORBIDDEN",
            message: message.into(),
        }
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::NotFound {
            code: "NOT_FOUND",
            message: message.into(),
        }
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self::Conflict {
            code: "CONFLICT",
            message: message.into(),
        }
    }

    pub fn unprocessable(code: &'static str, message: impl Into<String>) -> Self {
        Self::UnprocessableEntity {
            code,
            message: message.into(),
        }
    }

    pub fn too_many_requests(message: impl Into<String>) -> Self {
        Self::TooManyRequests {
            code: "RATE_LIMIT_EXCEEDED",
            message: message.into(),
        }
    }

    pub fn service_unavailable(message: impl Into<String>) -> Self {
        Self::ServiceUnavailable {
            code: "SERVICE_UNAVAILABLE",
            message: message.into(),
        }
    }

    pub fn internal(err: impl std::fmt::Display) -> Self {
        Self::Internal(err.to_string())
    }

    pub fn to_problem_body(&self) -> (StatusCode, ErrorResponseBody) {
        let (status, code, title, detail, insufficient_tokens, required_tokens) = match self {
            AppError::BadRequest { code, message } => (
                StatusCode::BAD_REQUEST,
                *code,
                "Bad Request",
                message.clone(),
                false,
                None,
            ),
            AppError::Unauthorized { code, message } => (
                StatusCode::UNAUTHORIZED,
                *code,
                "Unauthorized",
                message.clone(),
                false,
                None,
            ),
            AppError::PaymentRequired {
                message,
                required_tokens,
            } => (
                StatusCode::PAYMENT_REQUIRED,
                "INSUFFICIENT_TOKENS",
                "Insufficient Tokens",
                message.clone(),
                true,
                *required_tokens,
            ),
            AppError::Forbidden { code, message } => (
                StatusCode::FORBIDDEN,
                *code,
                "Forbidden",
                message.clone(),
                false,
                None,
            ),
            AppError::NotFound { code, message } => (
                StatusCode::NOT_FOUND,
                *code,
                "Not Found",
                message.clone(),
                false,
                None,
            ),
            AppError::Conflict { code, message } => (
                StatusCode::CONFLICT,
                *code,
                "Conflict",
                message.clone(),
                false,
                None,
            ),
            AppError::UnprocessableEntity { code, message } => (
                StatusCode::UNPROCESSABLE_ENTITY,
                *code,
                "Unprocessable Content",
                message.clone(),
                false,
                None,
            ),
            AppError::TooManyRequests { code, message } => (
                StatusCode::TOO_MANY_REQUESTS,
                *code,
                "Too Many Requests",
                message.clone(),
                false,
                None,
            ),
            AppError::ServiceUnavailable { code, message } => (
                StatusCode::SERVICE_UNAVAILABLE,
                *code,
                "Service Unavailable",
                message.clone(),
                false,
                None,
            ),
            AppError::Internal(err_detail) => {
                tracing::error!(detail = %err_detail, "Unhandled internal server error");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "INTERNAL_ERROR",
                    "Internal Server Error",
                    "Internal server error.".to_string(),
                    false,
                    None,
                )
            }
        };

        let slug = code.to_ascii_lowercase().replace('_', "-");
        let body = ErrorResponseBody {
            problem_type: format!("urn:timu:problem:{slug}"),
            title: title.to_string(),
            status: status.as_u16(),
            detail: detail.clone(),
            instance: format!("urn:timu:event:{}", Uuid::new_v4()),
            error: detail,
            code: code.to_string(),
            insufficient_tokens,
            required_tokens,
        };
        (status, body)
    }
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        tracing::error!(error = %err, "Database error");
        match err {
            sqlx::Error::RowNotFound => Self::not_found("Resource not found."),
            _ => Self::Internal("Database operation failed.".to_string()),
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, body) = self.to_problem_body();
        // Keep `application/json` (via `Json`) for WorkspaceContext.tsx `contentType.includes('application/json')`
        (status, Json(body)).into_response()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rfc9457_and_legacy_fields_present() {
        let err = AppError::insufficient_tokens("Saldo kurang", Some(5));
        let (status, body) = err.to_problem_body();
        assert_eq!(status, StatusCode::PAYMENT_REQUIRED);
        let json = serde_json::to_value(&body).unwrap();
        assert_eq!(json["type"], "urn:timu:problem:insufficient-tokens");
        assert_eq!(json["title"], "Insufficient Tokens");
        assert_eq!(json["status"], 402);
        assert_eq!(json["detail"], "Saldo kurang");
        assert!(json["instance"]
            .as_str()
            .unwrap()
            .starts_with("urn:timu:event:"));
        assert_eq!(json["error"], "Saldo kurang");
        assert_eq!(json["code"], "INSUFFICIENT_TOKENS");
        assert_eq!(json["insufficientTokens"], true);
        assert_eq!(json["requiredTokens"], 5);
    }
}
