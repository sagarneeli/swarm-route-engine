//! What both kinds of colony share.

use serde::{Deserialize, Serialize};

use crate::{EngineError, Rng};

/// Pheromone stays in `FLOOR..=1` so no road is ever ruled out.
const FLOOR: f32 = 0.002;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AcoSettings {
    pub ants: u16,
    pub iterations: u16,
    /// Influence of pheromone.
    pub alpha: f64,
    /// Influence of the road's own appeal.
    pub beta: f64,
    /// Share of pheromone replaced each iteration.
    pub evaporation: f64,
    /// 32 bits, so JavaScript can represent it exactly.
    pub seed: u32,
}

impl Default for AcoSettings {
    fn default() -> Self {
        Self { ants: 200, iterations: 60, alpha: 1.0, beta: 4.0, evaporation: 0.1, seed: 1 }
    }
}

impl AcoSettings {
    pub fn validate(&self) -> Result<(), EngineError> {
        let check = |ok, what| if ok { Ok(()) } else { Err(EngineError::InvalidSettings(what)) };
        check((1..=500).contains(&self.ants), "ants must be between 1 and 500")?;
        check((1..=500).contains(&self.iterations), "iterations must be between 1 and 500")?;
        check((0.0..=5.0).contains(&self.alpha), "alpha must be between 0 and 5")?;
        check((0.0..=10.0).contains(&self.beta), "beta must be between 0 and 10")?;
        check(
            (0.01..=0.95).contains(&self.evaporation),
            "evaporation must be between 0.01 and 0.95",
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IterationStats {
    /// Counts from 1.
    pub iteration: u32,
    pub best_s: Option<f64>,
    pub iteration_best_s: Option<f64>,
    pub arrived: u16,
}

/// Picks an option with probability proportional to its weight.
pub fn pick<T>(rng: &mut Rng, options: impl Iterator<Item = (T, f64)> + Clone) -> Option<T> {
    let options = options.filter(|(_, weight)| *weight > 0.0);
    let total: f64 = options.clone().map(|(_, weight)| weight).sum();
    let mut left = rng.unit() * total;
    let mut chosen = None;
    for (option, weight) in options {
        chosen = Some(option);
        left -= weight;
        if left < 0.0 {
            break;
        }
    }
    chosen
}

/// Evaporates everywhere, then adds half a share per reward. Callers reward this
/// iteration's best and the overall best.
pub fn reinforce(pheromone: &mut [f32], evaporation: f64, rewarded: impl Iterator<Item = usize>) {
    let rate = evaporation as f32;
    for p in pheromone.iter_mut() {
        *p *= 1.0 - rate;
    }
    for i in rewarded {
        pheromone[i] += rate / 2.0;
    }
    for p in pheromone {
        *p = p.clamp(FLOOR, 1.0);
    }
}
