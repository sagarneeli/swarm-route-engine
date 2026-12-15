//! Deterministic routing algorithms. No I/O, threads or clock.

mod changes;
mod exact;
mod graph;
mod rng;

pub use changes::{Change, CostView, Effect};
pub use exact::{astar, dijkstra, travel_times, Matrix, Route};
pub use graph::{haversine_m, EdgeId, EdgeParts, Graph, GraphError, GraphParts, NodeId};
pub use rng::Rng;

#[derive(Debug, Clone, PartialEq)]
pub enum EngineError {
    UnknownEdge(EdgeId),
    InvalidSlowdown,
}

impl std::fmt::Display for EngineError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::UnknownEdge(e) => write!(f, "road {e} does not exist in this city"),
            Self::InvalidSlowdown => write!(f, "traffic must slow a road by 1.5, 2, 3 or 5 times"),
        }
    }
}

impl std::error::Error for EngineError {}
