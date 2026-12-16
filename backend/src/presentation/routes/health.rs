use axum::{extract::State, http::StatusCode, response::IntoResponse, Json};
use serde::Serialize;
use std::sync::atomic::Ordering;
use utoipa::ToSchema;

use crate::presentation::dto::PaymentProvidersSummary;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct HealthResponse {
    pub ok: bool,
    pub database: String,
    pub scheduler: String,
    pub s3_configured: bool,
    pub payment_providers: PaymentProvidersSummary,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResponse {
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub database: Option<String>,
}

#[utoipa::path(
    get,
    path = "/api/health",
    responses((status = 200, description = "Service health status", body = HealthResponse)),
    tag = "System"
)]
pub async fn health_check(State(state): State<AppState>) -> Json<HealthResponse> {
    let db_ok = sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.db)
        .await
        .is_ok();

    let shutting_down = state.shutting_down.load(Ordering::Acquire);

    Json(HealthResponse {
        ok: db_ok && !shutting_down,
        database: if db_ok { "connected" } else { "error" }.to_string(),
        scheduler: if shutting_down {
            "draining"
        } else {
            "running"
        }
        .to_string(),
        s3_configured: state.s3.is_configured(),
        payment_providers: state.payments.summary(),
    })
}

/// Pure local process liveness probe (no DB or external checks to prevent cascade restarts).
#[utoipa::path(
    get,
    path = "/livez",
    responses((status = 200, body = ProbeResponse)),
    tag = "System"
)]
pub async fn livez() -> Json<ProbeResponse> {
    Json(ProbeResponse {
        status: "alive".to_string(),
        database: None,
    })
}

/// Readiness probe: returns 503 during graceful shutdown or when PostgreSQL is unreachable.
#[utoipa::path(
    get,
    path = "/readyz",
    responses((status = 200, body = ProbeResponse), (status = 503, body = ProbeResponse)),
    tag = "System"
)]
pub async fn readyz(State(state): State<AppState>) -> impl IntoResponse {
    if state.shutting_down.load(Ordering::Acquire) {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(ProbeResponse {
                status: "shutting_down".to_string(),
                database: None,
            }),
        );
    }

    let db_ok = sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.db)
        .await
        .is_ok();

    if db_ok {
        (
            StatusCode::OK,
            Json(ProbeResponse {
                status: "ready".to_string(),
                database: Some("connected".to_string()),
            }),
        )
    } else {
        (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(ProbeResponse {
                status: "not_ready".to_string(),
                database: Some("disconnected".to_string()),
            }),
        )
    }
}
