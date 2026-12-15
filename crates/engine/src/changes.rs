use serde::{Deserialize, Serialize};

use crate::{EdgeId, EngineError, Graph};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Blocked,
    Slowed(f64),
    Cleared,
}

/// A road change and the iteration at which it takes effect.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Change {
    pub iteration: u32,
    pub edge: EdgeId,
    pub effect: Effect,
}

/// Current travel times after road changes.
#[derive(Debug, Clone)]
pub struct CostView {
    base: Vec<f64>,
    current: Vec<f64>,
}

impl CostView {
    pub fn new(g: &Graph) -> Self {
        let base: Vec<f64> = (0..g.edge_count() as EdgeId).map(|e| g.base_time_s(e)).collect();
        Self { current: base.clone(), base }
    }

    pub fn apply(&mut self, c: &Change) -> Result<(), EngineError> {
        let i = c.edge as usize;
        let base = *self.base.get(i).ok_or(EngineError::UnknownEdge(c.edge))?;
        self.current[i] = match c.effect {
            Effect::Blocked => f64::INFINITY,
            Effect::Cleared => base,
            Effect::Slowed(by) if [1.5, 2.0, 3.0, 5.0].contains(&by) => base * by,
            Effect::Slowed(_) => return Err(EngineError::InvalidSlowdown),
        };
        Ok(())
    }

    /// Travel time in seconds, or `None` when the road is blocked.
    pub fn cost(&self, e: EdgeId) -> Option<f64> {
        let cost = self.current[e as usize];
        cost.is_finite().then_some(cost)
    }
}
