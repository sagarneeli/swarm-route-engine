//! Browser bindings for the engine. Structured values cross as JSON, bulk values as typed arrays.

use std::collections::BTreeMap;

use engine::{
    run, Algorithm, AlgorithmResult, AntRun, Change, EdgeId, Effect, Graph, IterationStats, Mode,
    NodeId, Scenario,
};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Engine {
    graph: Graph,
    live: Option<(Scenario, AntRun)>,
    comparison: Option<Comparison>,
}

/// Trail kept against trail cleared, one lap of each at a time so the page stays responsive.
struct Comparison {
    scenario: Scenario,
    runs: [(AntRun, Vec<IterationStats>); 2],
}

#[derive(Deserialize)]
struct RoadChange {
    edge: EdgeId,
    effect: Effect,
}

#[derive(Serialize)]
struct Street<'a> {
    name: &'a str,
    edges: Vec<EdgeId>,
    nodes: Vec<NodeId>,
}

#[wasm_bindgen]
pub struct Roads {
    positions: Vec<f32>,
    starts: Vec<u32>,
}

#[wasm_bindgen]
impl Roads {
    /// Longitude, latitude pairs for every road in turn.
    #[wasm_bindgen(getter)]
    pub fn positions(&self) -> Vec<f32> {
        self.positions.clone()
    }

    /// The index of each road's first point, plus one final entry for the end.
    #[wasm_bindgen(getter)]
    pub fn starts(&self) -> Vec<u32> {
        self.starts.clone()
    }
}

fn parse<'a, T: Deserialize<'a>>(json: &'a str) -> Result<T, JsError> {
    Ok(serde_json::from_str(json)?)
}

fn to_json(value: &impl Serialize) -> Result<String, JsError> {
    Ok(serde_json::to_string(value)?)
}

#[wasm_bindgen]
impl Engine {
    #[wasm_bindgen(constructor)]
    pub fn new(graph: &[u8]) -> Result<Engine, JsError> {
        Ok(Self { graph: Graph::from_bytes(graph)?, live: None, comparison: None })
    }

    pub fn hash(&self) -> String {
        self.graph.hash().to_owned()
    }

    pub fn start(&mut self, scenario: &str) -> Result<(), JsError> {
        let scenario: Scenario = parse(scenario)?;
        let ants = AntRun::new(&self.graph, &scenario, true)?;
        self.live = Some((scenario, ants));
        Ok(())
    }

    /// Runs one iteration and returns its statistics.
    pub fn step(&mut self) -> Result<String, JsError> {
        let graph = &self.graph;
        to_json(&live(&mut self.live)?.1.step(graph)?)
    }

    /// Changes a road before the next step. Takes `{edge, effect}` and returns the log entry.
    #[wasm_bindgen(js_name = applyChange)]
    pub fn apply_change(&mut self, change: &str) -> Result<String, JsError> {
        let RoadChange { edge, effect } = parse(change)?;
        let (scenario, ants) = live(&mut self.live)?;
        let entry = ants.change(&self.graph, edge, effect)?;
        let later = scenario.changes.partition_point(|c| c.iteration <= entry.iteration);
        scenario.changes.insert(later, entry);
        to_json(&entry)
    }

    pub fn best(&self) -> Result<String, JsError> {
        let (_, ants) = self.live.as_ref().ok_or_else(not_started)?;
        to_json(&ants.best(&self.graph))
    }

    #[wasm_bindgen(js_name = pheromoneByRoad)]
    pub fn pheromone_by_road(&mut self) -> Result<Vec<f32>, JsError> {
        Ok(live(&mut self.live)?.1.pheromone_by_road(&self.graph))
    }

    /// Each path is its length followed by its roads.
    #[wasm_bindgen(js_name = antPaths)]
    pub fn ant_paths(&mut self, limit: usize) -> Result<Vec<u32>, JsError> {
        let paths = live(&mut self.live)?.1.ant_paths(&self.graph, limit);
        Ok(paths
            .iter()
            .flat_map(|p| std::iter::once(p.len() as u32).chain(p.iter().copied()))
            .collect())
    }

    /// Exact answers for the roads as they are now, without any ants.
    pub fn exact(&mut self) -> Result<String, JsError> {
        let (scenario, ants) = live(&mut self.live)?;
        let mut now = scenario.clone();
        now.changes.retain(|c| c.iteration <= ants.next_iteration());
        now.changes.iter_mut().for_each(|c: &mut Change| c.iteration = 0);
        to_json(&run(&self.graph, &now, &baselines(&now.mode), &|| true)?)
    }

    /// Runs a whole scenario with every algorithm that fits it.
    pub fn run(&self, scenario: &str) -> Result<String, JsError> {
        let scenario: Scenario = parse(scenario)?;
        let [a, b] = baselines(&scenario.mode);
        let all = [a, b, Algorithm::AntsWarm, Algorithm::AntsCold];
        to_json(&run(&self.graph, &scenario, &all, &|| true)?)
    }

    #[wasm_bindgen(js_name = startComparison)]
    pub fn start_comparison(&mut self, scenario: &str) -> Result<(), JsError> {
        let scenario: Scenario = parse(scenario)?;
        let ants = |keep| AntRun::new(&self.graph, &scenario, keep).map(|run| (run, Vec::new()));
        let runs = [ants(true)?, ants(false)?];
        self.comparison = Some(Comparison { scenario, runs });
        Ok(())
    }

    /// Runs one more lap of each. Returns the same report as `run` once all laps are done.
    #[wasm_bindgen(js_name = stepComparison)]
    pub fn step_comparison(&mut self) -> Result<Option<String>, JsError> {
        let Comparison { scenario, runs } = self.comparison.as_mut().ok_or_else(not_started)?;
        let laps = scenario.settings.iterations;
        for (ants, history) in runs.iter_mut() {
            history.push(ants.step(&self.graph)?);
        }
        if runs[0].1.len() < laps as usize {
            return Ok(None);
        }
        let mut report = run(&self.graph, scenario, &baselines(&scenario.mode), &|| true)?;
        for (ants, history) in runs.iter_mut() {
            let work = u64::from(scenario.settings.ants) * u64::from(laps);
            let history = std::mem::take(history);
            report.results.push(AlgorithmResult { work, history, ..ants.best(&self.graph) });
        }
        self.comparison = None;
        Ok(Some(to_json(&report)?))
    }

    pub fn nearest(&self, lon: f64, lat: f64, max_meters: f64) -> Option<u32> {
        self.graph.nearest(lon, lat, max_meters)
    }

    /// Longitude, latitude.
    pub fn position(&self, node: NodeId) -> Option<Vec<f64>> {
        ((node as usize) < self.graph.node_count()).then(|| self.graph.position(node).to_vec())
    }

    /// The same road in the other direction, if it is two-way.
    pub fn reverse(&self, edge: EdgeId) -> Option<u32> {
        ((edge as usize) < self.graph.edge_count()).then(|| self.graph.reverse(edge)).flatten()
    }

    #[wasm_bindgen(js_name = streetName)]
    pub fn street_name(&self, edge: EdgeId) -> Option<String> {
        let known = (edge as usize) < self.graph.edge_count();
        known.then(|| self.graph.street(edge)).flatten().map(str::to_owned)
    }

    pub fn roads(&self) -> Roads {
        let mut roads = Roads { positions: Vec::new(), starts: vec![0] };
        for e in 0..self.graph.edge_count() as EdgeId {
            roads.positions.extend(self.graph.shape(e).iter().flatten());
            roads.starts.push(roads.positions.len() as u32 / 2);
        }
        roads
    }

    /// Up to 20 streets whose names contain the text, best matches first.
    pub fn streets(&self, query: &str) -> Result<String, JsError> {
        let query = query.trim().to_lowercase();
        let mut found: BTreeMap<&str, Street> = BTreeMap::new();
        for tail in 0..self.graph.node_count() as NodeId {
            for e in self.graph.out_edges(tail) {
                let Some(name) = self.graph.street(e) else { continue };
                if query.is_empty() || !name.to_lowercase().contains(&query) {
                    continue;
                }
                let street =
                    found.entry(name).or_insert(Street { name, edges: vec![], nodes: vec![] });
                street.edges.push(e);
                street.nodes.push(tail);
            }
        }
        let mut found: Vec<Street> = found.into_values().collect();
        found.sort_by_key(|s| (!s.name.to_lowercase().starts_with(&query), s.name.len()));
        found.truncate(20);
        for street in &mut found {
            street.nodes.dedup();
        }
        to_json(&found)
    }
}

fn not_started() -> JsError {
    JsError::new("start a scenario first")
}

fn live(run: &mut Option<(Scenario, AntRun)>) -> Result<&mut (Scenario, AntRun), JsError> {
    run.as_mut().ok_or_else(not_started)
}

fn baselines(mode: &Mode) -> [Algorithm; 2] {
    match mode {
        Mode::Route { .. } => [Algorithm::Dijkstra, Algorithm::AStar],
        Mode::Deliveries { .. } => [Algorithm::NearestImproved, Algorithm::ExactTour],
    }
}
