mod common;

use std::time::Duration;

use api::Config;
use axum::body::Body;
use axum::http::Request;
use common::*;
use engine::{run, Algorithm, Graph, Scenario};
use serde_json::json;

fn request(scenario: serde_json::Value) -> String {
    json!({"scenario": scenario, "algorithms": ["dijkstra", "aStar", "antsWarm"]}).to_string()
}

#[tokio::test]
async fn result_matches_the_engine() {
    let app = server(config());
    let reply = post(&app, "/v1/solve", request(scenario())).await;
    assert_eq!(reply.status, 200, "{}", reply.text);

    let bytes = std::fs::read(config().graphs_dir.join("boston.graph")).unwrap();
    let g = Graph::from_bytes(&bytes).unwrap();
    let s: Scenario = serde_json::from_value(scenario()).unwrap();
    let algorithms = [Algorithm::Dijkstra, Algorithm::AStar, Algorithm::AntsWarm];
    let expected = run(&g, &s, &algorithms, &|| true).unwrap();
    let body = reply.json();
    assert_eq!(body["report"], serde_json::to_value(expected).unwrap());
    assert_eq!(body["graphHash"], boston_hash());
    assert!(body["computeMs"].as_f64().unwrap() > 0.0);
    let timing = reply.headers["server-timing"].to_str().unwrap();
    assert!(timing.starts_with("solve;dur="), "{timing}");
}

#[tokio::test]
async fn bad_requests_are_explained() {
    let app = server(config());
    let with = |pointer: &str, value: serde_json::Value| {
        let mut s = scenario();
        *s.pointer_mut(pointer).unwrap() = value;
        request(s)
    };
    let no_algorithms = json!({"scenario": scenario(), "algorithms": []}).to_string();
    let wrong_algorithm = json!({"scenario": scenario(), "algorithms": ["exactTour"]}).to_string();
    for (body, expected) in [
        (with("/city", json!("atlantis")), (400, "unknown_city")),
        (with("/graphHash", json!("abc")), (409, "graph_mismatch")),
        (with("/changes/0/edge", json!(9_999_999)), (400, "invalid_scenario")),
        (with("/mode/to", json!(9_999_999)), (400, "invalid_scenario")),
        (with("/settings/ants", json!(501)), (400, "invalid_scenario")),
        (with("/settings/iterations", json!(501)), (400, "invalid_scenario")),
        (with("/settings/ants", json!("many")), (400, "invalid_json")),
        ("{".to_owned(), (400, "invalid_json")),
        (no_algorithms, (400, "invalid_scenario")),
        (wrong_algorithm, (400, "invalid_scenario")),
        (" ".repeat(65 * 1024), (413, "too_large")),
    ] {
        let reply = post(&app, "/v1/solve", body).await;
        assert_eq!(reply.error(), (expected.0, expected.1.to_owned()), "{}", reply.text);
    }
    assert_eq!(get(&app, "/nothing").await.error(), (404, "not_found".into()));
}

#[tokio::test]
async fn full_pool_asks_visitors_to_retry() {
    let app = server(Config { solve_workers: 0, ..config() });
    let reply = post(&app, "/v1/solve", request(scenario())).await;
    assert_eq!(reply.error(), (429, "busy".into()));
    assert_eq!(reply.headers["retry-after"], "1");
}

#[tokio::test]
async fn slow_solve_stops_and_frees_its_worker() {
    let app = server(Config { solve_workers: 1, solve_limit: Duration::ZERO, ..config() });
    for _ in 0..3 {
        let reply = post(&app, "/v1/solve", request(scenario())).await;
        assert_eq!(reply.error(), (504, "too_slow".into()));
    }
}

#[tokio::test]
async fn only_the_site_gets_cors_headers() {
    let app = server(config());
    for (origin, allowed) in [(SITE, true), ("https://evil.example", false)] {
        let request = Request::builder()
            .method("OPTIONS")
            .uri("/v1/solve")
            .header("origin", origin)
            .header("access-control-request-method", "POST")
            .header("access-control-request-headers", "content-type");
        let reply = send(&app, request.body(Body::empty()).unwrap()).await;
        assert_eq!(reply.headers.contains_key("access-control-allow-origin"), allowed, "{origin}");
    }
}

#[tokio::test]
async fn health_lists_every_city() {
    let body = get(&server(config()), "/healthz").await.json();
    assert_eq!(body["status"], "ok");
    assert_eq!(body["version"], env!("CARGO_PKG_VERSION"));
    let graphs = body["graphs"].as_object().unwrap();
    let cities: Vec<_> = graphs.keys().map(String::as_str).collect();
    assert_eq!(cities, ["bengaluru", "boston", "london", "manhattan", "san-francisco"]);
    assert_eq!(graphs["boston"], boston_hash());
}
