use std::time::Duration;

use futures_util::{Stream, StreamExt};
use reqwest::StatusCode;
use serde_json::{json, Value};

const LIMIT: Duration = Duration::from_secs(10);

pub struct OpenRouter {
    http: reqwest::Client,
    url: String,
    key: String,
    /// Tried in order when one is unavailable.
    models: Vec<String>,
}

/// Why the model's answer was not used. Names appear in metrics.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Failure {
    NoKey,
    DailyLimit,
    RateLimited,
    Timeout,
    Upstream,
    Malformed,
    Unsupported,
}

impl Failure {
    pub fn name(self) -> &'static str {
        match self {
            Self::NoKey => "no_key",
            Self::DailyLimit => "daily_limit",
            Self::RateLimited => "rate_limited",
            Self::Timeout => "timeout",
            Self::Upstream => "upstream",
            Self::Malformed => "malformed",
            Self::Unsupported => "unsupported",
        }
    }
}

impl From<reqwest::Error> for Failure {
    fn from(e: reqwest::Error) -> Self {
        if e.is_timeout() {
            Self::Timeout
        } else {
            Self::Upstream
        }
    }
}

impl OpenRouter {
    pub fn new(url: String, key: String, models: Vec<String>) -> Self {
        Self { http: reqwest::Client::new(), url, key, models }
    }

    /// Streams pieces of the answer. Dropping the stream cancels the request.
    pub async fn ask(
        &self,
        system: &str,
        user: &str,
    ) -> Result<impl Stream<Item = Result<String, Failure>> + use<>, Failure> {
        let reply = self
            .http
            .post(format!("{}/chat/completions", self.url))
            .timeout(LIMIT)
            .bearer_auth(&self.key)
            .json(&json!({
                "models": self.models,
                // Only providers that neither keep nor train on questions.
                "provider": {"data_collection": "deny"},
                "reasoning": {"effort": "low", "exclude": true},
                "stream": true,
                "max_tokens": 2000,
                "temperature": 0.2,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            }))
            .send()
            .await?;
        match reply.status() {
            StatusCode::OK => {}
            StatusCode::TOO_MANY_REQUESTS | StatusCode::PAYMENT_REQUIRED => {
                return Err(Failure::RateLimited);
            }
            _ => return Err(Failure::Upstream),
        }
        Ok(pieces(reply.bytes_stream()))
    }
}

fn pieces<B: AsRef<[u8]>>(
    mut bytes: impl Stream<Item = Result<B, reqwest::Error>> + Unpin,
) -> impl Stream<Item = Result<String, Failure>> {
    async_stream::try_stream! {
        let mut buffer = Vec::new();
        while let Some(chunk) = bytes.next().await {
            buffer.extend_from_slice(chunk?.as_ref());
            while let Some(end) = buffer.iter().position(|b| *b == b'\n') {
                let line: Vec<u8> = buffer.drain(..=end).collect();
                let line = String::from_utf8_lossy(&line);
                // Other lines are blank or comments that keep the connection open.
                let Some(data) = line.trim().strip_prefix("data:") else { continue };
                if data.trim() == "[DONE]" {
                    return;
                }
                let data: Value = serde_json::from_str(data).map_err(|_| Failure::Malformed)?;
                if data.get("error").is_some() {
                    Err(Failure::Upstream)?;
                }
                let choice = &data["choices"][0];
                if choice["finish_reason"] == "length" {
                    Err(Failure::Malformed)?;
                }
                if let Some(text) = choice["delta"]["content"].as_str() {
                    yield text.to_owned();
                }
            }
        }
        Err(Failure::Upstream)?;
    }
}
