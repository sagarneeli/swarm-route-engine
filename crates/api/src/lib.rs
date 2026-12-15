//! HTTP API for the Swarm Route Engine.

mod citations;
mod copilot;
mod error;
mod limits;
mod metrics;
mod openrouter;
mod solve;
mod state;

use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, State};
use axum::http::{header, HeaderName, HeaderValue, Method};
use axum::routing::{get, post};
use axum::{middleware, Json, Router};
use serde_json::{json, Value};
use tower_http::cors::CorsLayer;

pub use state::{Config, ModelConfig, StartError};

use error::ApiError;
use state::AppState;

const MAX_BODY_BYTES: usize = 64 * 1024;

pub fn app(config: Config) -> Result<Router, StartError> {
    let origins = config
        .allowed_origins
        .iter()
        .map(|o| o.parse::<HeaderValue>().map_err(|_| StartError(format!("bad origin {o}"))))
        .collect::<Result<Vec<_>, _>>()?;
    let cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST])
        .allow_headers([header::CONTENT_TYPE])
        .expose_headers([header::RETRY_AFTER, HeaderName::from_static("server-timing")]);
    let state = Arc::new(AppState::load(config)?);
    Ok(Router::new()
        .route("/healthz", get(health))
        .route("/metrics", get(metrics::show))
        .route("/v1/solve", post(solve::solve))
        .route("/v1/copilot", post(copilot::copilot))
        .fallback(|| async { ApiError::NotFound })
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .layer(middleware::from_fn_with_state(state.clone(), metrics::record))
        .layer(cors)
        .with_state(state))
}

async fn health(State(state): State<Arc<AppState>>) -> Json<Value> {
    let graphs: serde_json::Map<_, _> =
        state.graphs.iter().map(|(city, g)| (city.clone(), g.hash().into())).collect();
    Json(json!({"status": "ok", "version": env!("CARGO_PKG_VERSION"), "graphs": graphs}))
}
