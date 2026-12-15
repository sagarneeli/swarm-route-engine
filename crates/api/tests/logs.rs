//! Alone in its file because log capture is shared by every test in a process.

mod common;

use std::io::Write;
use std::sync::{Arc, Mutex};

use common::*;
use serde_json::json;

#[derive(Clone, Default)]
struct Log(Arc<Mutex<Vec<u8>>>);

impl Write for Log {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend(bytes);
        Ok(bytes.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

#[tokio::test]
async fn metrics_and_logs_describe_requests_without_addresses() {
    let log = Log::default();
    let writer = log.clone();
    let subscriber = tracing_subscriber::fmt()
        .json()
        .with_max_level(tracing::Level::TRACE)
        .with_writer(move || writer.clone())
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let app = server(config());
    let body = json!({"scenario": scenario(), "algorithms": ["dijkstra"]}).to_string();
    assert_eq!(post(&app, "/v1/solve", body).await.status, 200);
    let metrics = get(&app, "/metrics").await;
    assert!(metrics.text.contains("solve_duration_seconds_bucket"), "{}", metrics.text);
    assert!(metrics.text.contains(r#"http_requests_total{route="/v1/solve",status="200"} 1"#));

    let text = String::from_utf8(log.0.lock().unwrap().clone()).unwrap();
    assert!(text.contains("/v1/solve") && text.contains("200"), "{text}");
    assert!(!text.contains("203.0.113.77") && !metrics.text.contains("203.0.113.77"));
}
