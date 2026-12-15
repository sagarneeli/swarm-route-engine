//! Deterministic routing algorithms. No I/O, threads or clock.

mod ants;
mod changes;
mod delivery_colony;
mod exact;
mod graph;
mod rng;
mod route_colony;
mod tour;

pub use ants::{AcoSettings, IterationStats};
pub use changes::{Change, CostView, Effect};
pub use delivery_colony::DeliveryColony;
pub use exact::{astar, dijkstra, travel_times, Matrix, Route};
pub use graph::{haversine_m, EdgeId, EdgeParts, Graph, GraphError, GraphParts, NodeId};
pub use rng::Rng;
pub use route_colony::RouteColony;
pub use tour::{exact_tour, nearest_improved, Tour, EXACT_STOPS};

#[derive(Debug, Clone, PartialEq)]
pub enum EngineError {
    UnknownEdge(EdgeId),
    InvalidSlowdown,
    UnknownNode(NodeId),
    InvalidSettings(&'static str),
    InvalidStops,
}

impl std::fmt::Display for EngineError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::UnknownEdge(e) => write!(f, "road {e} does not exist in this city"),
            Self::UnknownNode(n) => write!(f, "junction {n} does not exist in this city"),
            Self::InvalidSettings(what) => write!(f, "{what}"),
            Self::InvalidStops => write!(f, "choose between 2 and 25 stops"),
            Self::InvalidSlowdown => write!(f, "traffic must slow a road by 1.5, 2, 3 or 5 times"),
        }
    }
}

impl std::error::Error for EngineError {}
