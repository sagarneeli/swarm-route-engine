use std::sync::Arc;
use std::time::Instant;

use axum::extract::rejection::JsonRejection;
use axum::extract::State;
use axum::response::IntoResponse;
use axum::Json;
use engine::{run, Algorithm, Mode, RunReport, Scenario};
use serde::{Deserialize, Serialize};

use crate::error::ApiError;
use crate::state::AppState;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SolveRequest {
    scenario: Scenario,
    algorithms: Vec<Algorithm>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SolveReply {
    report: RunReport,
    compute_ms: f64,
    graph_hash: String,
}

pub async fn solve(
    State(state): State<Arc<AppState>>,
    body: Result<Json<SolveRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    let Json(SolveRequest { scenario, algorithms }) = body?;
    if !(1..=6).contains(&algorithms.len()) {
        return Err(ApiError::NoAlgorithms);
    }
    let graph = state.graphs.get(&scenario.city).ok_or(ApiError::UnknownCity)?.clone();
    let graph_hash = graph.hash().to_owned();
    let mode = match scenario.mode {
        Mode::Route { .. } => "route",
        Mode::Deliveries { .. } => "deliveries",
    };
    let (report, seconds) = state
        .pool
        .run(move |keep_going| {
            let clock = Instant::now();
            let report = run(&graph, &scenario, &algorithms, keep_going);
            (report, clock.elapsed().as_secs_f64())
        })
        .await?;
    state.metrics.solve_seconds.with_label_values(&[mode]).observe(seconds);
    let compute_ms = seconds * 1000.0;
    let timing = [("server-timing", format!("solve;dur={compute_ms:.2}"))];
    Ok((timing, Json(SolveReply { report: report?, compute_ms, graph_hash })))
}
