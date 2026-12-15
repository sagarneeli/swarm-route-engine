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
    /// Seconds until this visitor may ask again.
    QuestionLimit(u64),
    InvalidQuestion,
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

impl ApiError {
    pub fn parts(&self) -> (StatusCode, &'static str, String) {
        match self {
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
            Self::Json(why) => (StatusCode::BAD_REQUEST, "invalid_json", why.clone()),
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
            Self::QuestionLimit(seconds) => (
                StatusCode::TOO_MANY_REQUESTS,
                "question_limit",
                format!(
                    "You can ask 5 questions an hour. Try again in {} min.",
                    seconds.div_ceil(60)
                ),
            ),
            Self::InvalidQuestion => (
                StatusCode::BAD_REQUEST,
                "invalid_question",
                "Ask a question of 1 to 500 characters.".into(),
            ),
            Self::NotFound => (StatusCode::NOT_FOUND, "not_found", "Nothing lives here.".into()),
            Self::Internal => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal",
                "Something went wrong on the server.".into(),
            ),
        }
    }

    pub fn body(&self) -> serde_json::Value {
        let (_, code, message) = self.parts();
        json!({"code": code, "message": message})
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = self.parts().0;
        let mut response = (status, Json(json!({"error": self.body()}))).into_response();
        let wait = match self {
            Self::Busy => 1,
            Self::QuestionLimit(seconds) => seconds,
            _ => return response,
        };
        response.headers_mut().insert(header::RETRY_AFTER, wait.into());
        response
    }
}
