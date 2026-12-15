//! Deterministic routing algorithms. No I/O, threads or clock.

mod changes;
mod exact;
mod graph;
mod rng;
mod route_colony;

pub use changes::{Change, CostView, Effect};
pub use exact::{astar, dijkstra, travel_times, Matrix, Route};
pub use graph::{haversine_m, EdgeId, EdgeParts, Graph, GraphError, GraphParts, NodeId};
pub use rng::Rng;
pub use route_colony::{AcoSettings, IterationStats, RouteColony};

#[derive(Debug, Clone, PartialEq)]
pub enum EngineError {
    UnknownEdge(EdgeId),
    InvalidSlowdown,
    UnknownNode(NodeId),
    InvalidSettings(&'static str),
}

impl std::fmt::Display for EngineError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::UnknownEdge(e) => write!(f, "road {e} does not exist in this city"),
            Self::UnknownNode(n) => write!(f, "junction {n} does not exist in this city"),
            Self::InvalidSettings(what) => write!(f, "{what}"),
            Self::InvalidSlowdown => write!(f, "traffic must slow a road by 1.5, 2, 3 or 5 times"),
        }
    }
}

impl std::error::Error for EngineError {}
