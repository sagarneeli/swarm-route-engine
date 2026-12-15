use serde::{Deserialize, Serialize};

use crate::{
    astar, dijkstra, exact_tour, nearest_improved, travel_times, AcoSettings, Change, CostView,
    DeliveryColony, EdgeId, EngineError, Graph, IterationStats, NodeId, RouteColony, Tour,
};

const MAX_CHANGES: usize = 500;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Mode {
    Route { from: NodeId, to: NodeId },
    Deliveries { start: NodeId, stops: Vec<NodeId>, return_to_start: bool },
}

impl Mode {
    /// Every chosen junction, beginning with the start.
    fn points(&self) -> Vec<NodeId> {
        match self {
            Mode::Route { from, to } => vec![*from, *to],
            Mode::Deliveries { start, stops, .. } => {
                std::iter::once(start).chain(stops).copied().collect()
            }
        }
    }
}

/// Everything needed to repeat a run exactly.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Scenario {
    pub city: String,
    pub graph_hash: String,
    pub mode: Mode,
    pub settings: AcoSettings,
    /// In the order they happened. Each takes effect before its iteration.
    pub changes: Vec<Change>,
}

impl Scenario {
    pub fn validate(&self, g: &Graph) -> Result<(), EngineError> {
        if self.graph_hash != g.hash() {
            return Err(EngineError::WrongGraph);
        }
        self.settings.validate()?;
        let points = self.mode.points();
        if let Some(&n) = points.iter().find(|&&n| n as usize >= g.node_count()) {
            return Err(EngineError::UnknownNode(n));
        }
        if matches!(self.mode, Mode::Deliveries { .. }) && !(3..=26).contains(&points.len()) {
            return Err(EngineError::InvalidStops);
        }
        let in_order = self.changes.windows(2).all(|w| w[0].iteration <= w[1].iteration);
        let in_run =
            self.changes.iter().all(|c| c.iteration <= u32::from(self.settings.iterations));
        if self.changes.len() > MAX_CHANGES || !in_order || !in_run {
            return Err(EngineError::InvalidChanges);
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Algorithm {
    Dijkstra,
    AStar,
    /// Keeps pheromone when roads change.
    AntsWarm,
    /// Starts pheromone over when roads change.
    AntsCold,
    NearestImproved,
    ExactTour,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlgorithmResult {
    pub algorithm: Algorithm,
    pub cost_s: Option<f64>,
    pub edges: Vec<EdgeId>,
    /// Visiting order, for deliveries. 0 is the start.
    pub order: Option<Vec<u8>>,
    /// Junctions expanded by Dijkstra and A*, or trips attempted by ants. Zero for tour solvers.
    pub work: u64,
    pub history: Vec<IterationStats>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunReport {
    pub results: Vec<AlgorithmResult>,
    /// Whether a result is certain to be the best possible.
    pub proven_optimal: bool,
}

/// Runs each algorithm. Exact ones see the roads as they are after every change.
/// `keep_going` is asked before each algorithm and each iteration.
pub fn run(
    g: &Graph,
    s: &Scenario,
    algorithms: &[Algorithm],
    keep_going: &dyn Fn() -> bool,
) -> Result<RunReport, EngineError> {
    s.validate(g)?;
    let check = || if keep_going() { Ok(()) } else { Err(EngineError::Stopped) };
    let mut costs = CostView::new(g);
    for change in &s.changes {
        costs.apply(change)?;
    }
    let mut results = Vec::new();
    for &algorithm in algorithms {
        results.push(match (algorithm, &s.mode) {
            (Algorithm::AntsWarm | Algorithm::AntsCold, _) => {
                let mut ants = AntRun::new(g, s, algorithm == Algorithm::AntsWarm)?;
                let mut history = Vec::new();
                for _ in 0..s.settings.iterations {
                    check()?;
                    history.push(ants.step(g)?);
                }
                let work = u64::from(s.settings.ants) * u64::from(s.settings.iterations);
                AlgorithmResult { work, history, ..ants.result(g, algorithm) }
            }
            (Algorithm::Dijkstra | Algorithm::AStar, &Mode::Route { from, to }) => {
                check()?;
                let solve = if algorithm == Algorithm::Dijkstra { dijkstra } else { astar };
                let route = solve(g, &costs, from, to);
                AlgorithmResult {
                    algorithm,
                    cost_s: route.as_ref().map(|r| r.cost_s),
                    work: route.as_ref().map_or(0, |r| r.visited.into()),
                    edges: route.map(|r| r.edges).unwrap_or_default(),
                    order: None,
                    history: Vec::new(),
                }
            }
            (
                Algorithm::NearestImproved | Algorithm::ExactTour,
                Mode::Deliveries { return_to_start, .. },
            ) => {
                check()?;
                let points = s.mode.points();
                let solve =
                    if algorithm == Algorithm::ExactTour { exact_tour } else { nearest_improved };
                let tour = solve(&travel_times(g, &costs, &points), *return_to_start);
                tour_result(g, &costs, &points, *return_to_start, algorithm, tour.as_ref())
            }
            _ => return Err(EngineError::WrongAlgorithm),
        });
    }
    let exact = [Algorithm::Dijkstra, Algorithm::AStar, Algorithm::ExactTour];
    let proven_optimal = results.iter().any(|r| exact.contains(&r.algorithm) && r.cost_s.is_some());
    Ok(RunReport { results, proven_optimal })
}

enum Colony {
    Route(RouteColony),
    Deliveries { colony: DeliveryColony, points: Vec<NodeId>, return_to_start: bool },
}

/// One colony working through a scenario's road changes. The browser steps this
/// directly, so live and replayed runs share every line.
pub struct AntRun {
    colony: Colony,
    costs: CostView,
    keep_pheromone: bool,
    /// Changes still to come, latest first.
    pending: Vec<Change>,
    /// The iteration the next step will run.
    next: u32,
}

impl AntRun {
    pub fn new(g: &Graph, s: &Scenario, keep_pheromone: bool) -> Result<Self, EngineError> {
        s.validate(g)?;
        let costs = CostView::new(g);
        let colony = match &s.mode {
            &Mode::Route { from, to } => {
                Colony::Route(RouteColony::new(g, &costs, from, to, s.settings)?)
            }
            Mode::Deliveries { return_to_start, .. } => {
                let points = s.mode.points();
                let matrix = travel_times(g, &costs, &points);
                let colony = DeliveryColony::new(matrix, *return_to_start, s.settings)?;
                Colony::Deliveries { colony, points, return_to_start: *return_to_start }
            }
        };
        let pending = s.changes.iter().rev().copied().collect();
        Ok(Self { colony, costs, keep_pheromone, pending, next: 1 })
    }

    pub fn step(&mut self, g: &Graph) -> Result<IterationStats, EngineError> {
        let mut changed = false;
        while self.pending.last().is_some_and(|c| c.iteration <= self.next) {
            let change = self.pending.pop().expect("checked above");
            self.costs.apply(&change)?;
            changed = true;
        }
        if changed {
            match &mut self.colony {
                Colony::Route(colony) => colony.roads_changed(g, &self.costs, self.keep_pheromone),
                Colony::Deliveries { colony, points, .. } => {
                    colony.roads_changed(travel_times(g, &self.costs, points), self.keep_pheromone)
                }
            }
        }
        self.next += 1;
        Ok(match &mut self.colony {
            Colony::Route(colony) => colony.step(g, &self.costs),
            Colony::Deliveries { colony, .. } => colony.step(),
        })
    }

    fn result(&self, g: &Graph, algorithm: Algorithm) -> AlgorithmResult {
        match &self.colony {
            Colony::Route(colony) => AlgorithmResult {
                algorithm,
                cost_s: colony.best().map(|r| r.cost_s),
                edges: colony.best().map(|r| r.edges.clone()).unwrap_or_default(),
                order: None,
                work: 0,
                history: Vec::new(),
            },
            Colony::Deliveries { colony, points, return_to_start } => {
                tour_result(g, &self.costs, points, *return_to_start, algorithm, colony.best())
            }
        }
    }
}

/// Turns a visiting order into the roads that connect it.
fn tour_result(
    g: &Graph,
    costs: &CostView,
    points: &[NodeId],
    return_to_start: bool,
    algorithm: Algorithm,
    tour: Option<&Tour>,
) -> AlgorithmResult {
    let mut edges = Vec::new();
    if let Some(tour) = tour {
        let home = return_to_start.then_some(0);
        let next = tour.order[1..].iter().copied().chain(home);
        for (&a, b) in tour.order.iter().zip(next) {
            let leg = astar(g, costs, points[a as usize], points[b as usize]);
            edges.extend(leg.map(|r| r.edges).unwrap_or_default());
        }
    }
    AlgorithmResult {
        algorithm,
        cost_s: tour.map(|t| t.cost_s),
        edges,
        order: tour.map(|t| t.order.clone()),
        work: 0,
        history: Vec::new(),
    }
}
