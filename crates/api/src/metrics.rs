use std::sync::Arc;
use std::time::Instant;

use axum::extract::{MatchedPath, Request, State};
use axum::http::header;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use prometheus::{
    Histogram, HistogramOpts, HistogramVec, IntCounterVec, Opts, Registry, TextEncoder,
};

use crate::state::AppState;

pub struct Metrics {
    registry: Registry,
    requests: IntCounterVec,
    pub solve_seconds: HistogramVec,
    /// Copilot answers by outcome: "model", or why a computed answer was used.
    pub answers: IntCounterVec,
    pub first_text_seconds: Histogram,
}

impl Metrics {
    pub fn new() -> Self {
        let registry = Registry::new();
        let requests = IntCounterVec::new(
            Opts::new("http_requests_total", "Requests by route and status."),
            &["route", "status"],
        )
        .expect("valid metric");
        let solve_seconds = HistogramVec::new(
            HistogramOpts::new("solve_duration_seconds", "Time spent solving.").buckets(vec![
                0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 1.5, 2.0,
            ]),
            &["mode"],
        )
        .expect("valid metric");
        registry.register(Box::new(requests.clone())).expect("registered once");
        registry.register(Box::new(solve_seconds.clone())).expect("registered once");
        let answers = IntCounterVec::new(
            Opts::new("copilot_answers_total", "Copilot answers by outcome."),
            &["outcome"],
        )
        .expect("valid metric");
        let first_text_seconds = Histogram::with_opts(
            HistogramOpts::new("copilot_first_text_seconds", "Time to the first model sentence.")
                .buckets(vec![0.4, 0.8, 1.5, 3.0, 5.0, 10.0, 16.0]),
        )
        .expect("valid metric");
        registry.register(Box::new(answers.clone())).expect("registered once");
        registry.register(Box::new(first_text_seconds.clone())).expect("registered once");
        Self { registry, requests, solve_seconds, answers, first_text_seconds }
    }
}

pub async fn show(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let text = TextEncoder::new().encode_to_string(&state.metrics.registry.gather());
    ([(header::CONTENT_TYPE, "text/plain; version=0.0.4")], text.unwrap_or_default())
}

/// Counts and logs each request. Visitor addresses are deliberately left out.
pub async fn record(State(state): State<Arc<AppState>>, request: Request, next: Next) -> Response {
    // Unknown paths share one label so strangers cannot create endless metrics.
    let route = request
        .extensions()
        .get::<MatchedPath>()
        .map_or_else(|| "unknown".to_owned(), |p| p.as_str().to_owned());
    let clock = Instant::now();
    let response = next.run(request).await;
    let status = response.status().as_u16();
    state.metrics.requests.with_label_values(&[route.as_str(), &status.to_string()]).inc();
    let ms = clock.elapsed().as_secs_f64() * 1000.0;
    tracing::info!(route, status, ms, "request");
    response
}
