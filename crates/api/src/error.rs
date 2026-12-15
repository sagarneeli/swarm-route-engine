use axum::extract::rejection::JsonRejection;
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use engine::EngineError;
use serde_json::json;

#[derive(Debug)]
pub enum ApiError {
    UnknownCity,
    Engine(EngineError),
    NoAlgorithms,
    Json(String),
    TooLarge,
    Busy,
    NotFound,
    Internal,
}

impl From<EngineError> for ApiError {
    fn from(e: EngineError) -> Self {
        Self::Engine(e)
    }
}

impl From<JsonRejection> for ApiError {
    fn from(r: JsonRejection) -> Self {
        match r.status() {
            StatusCode::PAYLOAD_TOO_LARGE => Self::TooLarge,
            _ => Self::Json(r.body_text()),
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            Self::UnknownCity => {
                (StatusCode::BAD_REQUEST, "unknown_city", "This city is not available.".into())
            }
            Self::Engine(EngineError::WrongGraph) => {
                (StatusCode::CONFLICT, "graph_mismatch", EngineError::WrongGraph.to_string())
            }
            Self::Engine(EngineError::Stopped) => {
                (StatusCode::GATEWAY_TIMEOUT, "too_slow", EngineError::Stopped.to_string())
            }
            Self::Engine(e) => (StatusCode::BAD_REQUEST, "invalid_scenario", e.to_string()),
            Self::NoAlgorithms => (
                StatusCode::BAD_REQUEST,
                "invalid_scenario",
                "Choose between 1 and 6 algorithms.".into(),
            ),
            Self::Json(why) => (StatusCode::BAD_REQUEST, "invalid_json", why),
            Self::TooLarge => (
                StatusCode::PAYLOAD_TOO_LARGE,
                "too_large",
                "The request is larger than 64 KB.".into(),
            ),
            Self::Busy => (
                StatusCode::TOO_MANY_REQUESTS,
                "busy",
                "The server is busy. Try again in a moment.".into(),
            ),
            Self::NotFound => (StatusCode::NOT_FOUND, "not_found", "Nothing lives here.".into()),
            Self::Internal => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal",
                "Something went wrong on the server.".into(),
            ),
        };
        let body = Json(json!({"error": {"code": code, "message": message}}));
        let mut response = (status, body).into_response();
        if status == StatusCode::TOO_MANY_REQUESTS {
            response.headers_mut().insert(header::RETRY_AFTER, 1.into());
        }
        response
    }
}
