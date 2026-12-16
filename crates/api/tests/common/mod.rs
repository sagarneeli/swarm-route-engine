#![allow(dead_code)]

use std::time::Duration;

use api::{app, Config};
use axum::body::Body;
use axum::http::{HeaderMap, HeaderName, Request, StatusCode};
use axum::Router;
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

pub const SITE: &str = "https://swarm.example";

pub fn config() -> Config {
    Config {
        graphs_dir: concat!(env!("CARGO_MANIFEST_DIR"), "/../../data/graphs").into(),
        allowed_origins: vec![SITE.into()],
        solve_workers: 2,
        // Tests run unoptimized, so the real limit would be too tight.
        solve_limit: Duration::from_secs(60),
        visitor_header: HeaderName::from_static("x-visitor-address"),
        model: None,
        daily_answers: 0,
    }
}

pub fn server(config: Config) -> Router {
    app(config).unwrap()
}

pub struct Reply {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub text: String,
}

impl Reply {
    pub fn json(&self) -> Value {
        serde_json::from_str(&self.text).unwrap_or_else(|_| panic!("not JSON: {}", self.text))
    }

    /// The code of an error reply, which must also carry a readable message.
    pub fn error(&self) -> (u16, String) {
        let body = self.json();
        assert!(body["error"]["message"].as_str().is_some_and(|m| m.len() > 10), "{body}");
        (self.status.as_u16(), body["error"]["code"].as_str().unwrap().to_owned())
    }
}

pub async fn send(app: &Router, request: Request<Body>) -> Reply {
    let response = app.clone().oneshot(request).await.unwrap();
    let (parts, body) = response.into_parts();
    let bytes = body.collect().await.unwrap().to_bytes();
    Reply {
        status: parts.status,
        headers: parts.headers,
        text: String::from_utf8(bytes.to_vec()).unwrap(),
    }
}

pub async fn get(app: &Router, path: &str) -> Reply {
    send(app, Request::get(path).body(Body::empty()).unwrap()).await
}

pub async fn post(app: &Router, path: &str, body: impl Into<Body>) -> Reply {
    let request = Request::post(path)
        .header("content-type", "application/json")
        .header("origin", SITE)
        .header("x-visitor-address", "203.0.113.77")
        .header("x-forwarded-for", "203.0.113.77");
    send(app, request.body(body.into()).unwrap()).await
}

pub fn boston_hash() -> String {
    let manifest = include_str!("../../../../data/graphs/boston.json");
    let manifest: Value = serde_json::from_str(manifest).unwrap();
    manifest["sha256"].as_str().unwrap().to_owned()
}

pub fn scenario() -> Value {
    json!({
        "city": "boston",
        "graphHash": boston_hash(),
        "mode": {"type": "route", "from": 100, "to": 3000},
        "settings": {"ants": 10, "iterations": 5, "alpha": 1.0, "beta": 4.0, "evaporation": 0.1, "seed": 7},
        "changes": [{"iteration": 2, "edge": 40, "effect": "blocked"}]
    })
}
