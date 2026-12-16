use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use axum::http::HeaderName;
use engine::Graph;

use crate::limits::{QuestionLimits, SolvePool};
use crate::metrics::Metrics;
use crate::openrouter::OpenRouter;

pub struct Config {
    pub graphs_dir: PathBuf,
    pub allowed_origins: Vec<String>,
    /// How many solves may run at once.
    pub solve_workers: usize,
    pub solve_limit: Duration,
    /// Holds the visitor's address. The proxy in front must always overwrite it.
    pub visitor_header: HeaderName,
    /// Without this, the copilot gives computed answers only.
    pub model: Option<ModelConfig>,
    /// Model answers allowed per day, across all visitors.
    pub daily_answers: u32,
}

pub struct ModelConfig {
    pub url: String,
    pub key: String,
    pub models: Vec<String>,
}

#[derive(Debug)]
pub struct StartError(pub String);

impl std::fmt::Display for StartError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for StartError {}

pub struct AppState {
    pub graphs: BTreeMap<String, Arc<Graph>>,
    pub pool: SolvePool,
    pub visitor_header: HeaderName,
    pub metrics: Metrics,
    pub questions: QuestionLimits,
    pub model: Option<OpenRouter>,
}

impl AppState {
    /// Loads every `<city>.graph` file in the graphs directory.
    pub fn load(config: Config) -> Result<Self, StartError> {
        let dir = &config.graphs_dir;
        let fail = |what: &dyn std::fmt::Display| StartError(format!("{}: {what}", dir.display()));
        let mut graphs = BTreeMap::new();
        for entry in std::fs::read_dir(dir).map_err(|e| fail(&e))? {
            let path = entry.map_err(|e| fail(&e))?.path();
            if path.extension().is_none_or(|e| e != "graph") {
                continue;
            }
            let bytes = std::fs::read(&path).map_err(|e| fail(&e))?;
            let graph = Graph::from_bytes(&bytes).map_err(|e| fail(&e))?;
            let city = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
            graphs.insert(city, Arc::new(graph));
        }
        if graphs.is_empty() {
            return Err(fail(&"no road graphs found"));
        }
        Ok(Self {
            graphs,
            pool: SolvePool::new(config.solve_workers, config.solve_limit),
            visitor_header: config.visitor_header,
            metrics: Metrics::new(),
            questions: QuestionLimits::new(config.daily_answers),
            model: config.model.map(|m| OpenRouter::new(m.url, m.key, m.models)),
        })
    }
}
