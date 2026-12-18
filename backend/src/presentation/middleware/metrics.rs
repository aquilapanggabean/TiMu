use axum::{
    extract::{MatchedPath, Request, State},
    http::{header, HeaderValue, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
};
use std::{collections::HashMap, sync::Arc, time::Instant};
use tokio::sync::RwLock;

use crate::presentation::state::AppState;

const LATENCY_BUCKETS: [f64; 10] = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0];
const MAX_TRACKED_ROUTE_SERIES: usize = 256;

#[derive(Default)]
struct LatencyHist {
    counts: [u64; 11], // 10 buckets + +Inf
    sum: f64,
    total: u64,
}

type RequestMetricKey = (String, String, &'static str);
type DurationMetricKey = (String, String);

#[derive(Clone, Default)]
pub struct RedMetrics {
    requests: Arc<RwLock<HashMap<RequestMetricKey, u64>>>,
    durations: Arc<RwLock<HashMap<DurationMetricKey, LatencyHist>>>,
}

impl RedMetrics {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn record(&self, method: String, route: String, status_code: u16, elapsed_secs: f64) {
        let status_class = match status_code {
            200..=299 => "2xx",
            300..=399 => "3xx",
            400..=499 => "4xx",
            _ => "5xx",
        };

        {
            let mut reqs = self.requests.write().await;
            if reqs.len() < MAX_TRACKED_ROUTE_SERIES
                || reqs.contains_key(&(method.clone(), route.clone(), status_class))
            {
                *reqs
                    .entry((method.clone(), route.clone(), status_class))
                    .or_insert(0) += 1;
            }
        }

        {
            let mut durs = self.durations.write().await;
            if durs.len() < MAX_TRACKED_ROUTE_SERIES
                || durs.contains_key(&(method.clone(), route.clone()))
            {
                let hist = durs.entry((method, route)).or_default();
                hist.sum += elapsed_secs;
                hist.total += 1;
                for (idx, bound) in LATENCY_BUCKETS.iter().enumerate() {
                    if elapsed_secs <= *bound {
                        hist.counts[idx] += 1;
                    }
                }
                hist.counts[10] += 1; // +Inf
            }
        }
    }
}

pub async fn red_metrics_middleware(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let start = Instant::now();
    let method = req.method().as_str().to_owned();
    // Bounded cardinality: always extract template MatchedPath, map unmatched 404 probes to "unmatched"
    let route = req
        .extensions()
        .get::<MatchedPath>()
        .map(|p| p.as_str().to_owned())
        .unwrap_or_else(|| "unmatched".to_owned());

    let resp = next.run(req).await;
    let status = resp.status().as_u16();
    let elapsed = start.elapsed().as_secs_f64();

    state.metrics.record(method, route, status, elapsed).await;
    resp
}

pub async fn metrics_handler(State(state): State<AppState>) -> impl IntoResponse {
    let mut out = String::with_capacity(4096);
    out.push_str("# HELP timu_http_requests_total Total HTTP requests processed by route template and status class.\n");
    out.push_str("# TYPE timu_http_requests_total counter\n");
    {
        let reqs = state.metrics.requests.read().await;
        for ((method, route, class), count) in reqs.iter() {
            out.push_str(&format!(
                "timu_http_requests_total{{method=\"{method}\",route=\"{route}\",status_class=\"{class}\"}} {count}\n"
            ));
        }
    }

    out.push_str("# HELP timu_http_request_duration_seconds HTTP request duration histogram.\n");
    out.push_str("# TYPE timu_http_request_duration_seconds histogram\n");
    {
        let durs = state.metrics.durations.read().await;
        for ((method, route), hist) in durs.iter() {
            for (idx, bound) in LATENCY_BUCKETS.iter().enumerate() {
                out.push_str(&format!(
                    "timu_http_request_duration_seconds_bucket{{method=\"{method}\",route=\"{route}\",le=\"{bound}\"}} {}\n",
                    hist.counts[idx]
                ));
            }
            out.push_str(&format!(
                "timu_http_request_duration_seconds_bucket{{method=\"{method}\",route=\"{route}\",le=\"+Inf\"}} {}\n",
                hist.counts[10]
            ));
            out.push_str(&format!(
                "timu_http_request_duration_seconds_sum{{method=\"{method}\",route=\"{route}\"}} {:.6}\n",
                hist.sum
            ));
            out.push_str(&format!(
                "timu_http_request_duration_seconds_count{{method=\"{method}\",route=\"{route}\"}} {}\n",
                hist.total
            ));
        }
    }

    // USE metrics: DB pool, Argon2 semaphore, Midtrans circuit breaker
    let total_conns = state.db.size() as usize;
    let idle_conns = state.db.num_idle();
    let active_conns = total_conns.saturating_sub(idle_conns);
    out.push_str(
        "# HELP timu_db_pool_connections Current SQLx PostgreSQL pool connections by state.\n",
    );
    out.push_str("# TYPE timu_db_pool_connections gauge\n");
    out.push_str(&format!(
        "timu_db_pool_connections{{state=\"active\"}} {active_conns}\n"
    ));
    out.push_str(&format!(
        "timu_db_pool_connections{{state=\"idle\"}} {idle_conns}\n"
    ));

    let argon2_inflight = state.password_service.inflight_permits();
    out.push_str("# HELP timu_argon2_inflight_permits Current in-flight Argon2id operations.\n");
    out.push_str("# TYPE timu_argon2_inflight_permits gauge\n");
    out.push_str(&format!("timu_argon2_inflight_permits {argon2_inflight}\n"));

    let cb_open = if state.payments.circuit_breaker.is_open().await {
        1
    } else {
        0
    };
    out.push_str("# HELP timu_midtrans_circuit_open Whether Midtrans outbound circuit breaker is OPEN (1) or closed/half-open (0).\n");
    out.push_str("# TYPE timu_midtrans_circuit_open gauge\n");
    out.push_str(&format!("timu_midtrans_circuit_open {cb_open}\n"));

    (
        StatusCode::OK,
        [(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/plain; version=0.0.4; charset=utf-8"),
        )],
        out,
    )
}
