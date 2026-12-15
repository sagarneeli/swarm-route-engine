use crate::{CostView, EdgeId, EngineError, Graph, NodeId, Rng, Route};

/// Pheromone stays in `FLOOR..=1` so no road is ever ruled out.
const FLOOR: f32 = 0.002;

#[derive(Debug, Clone, Copy, PartialEq)]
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
        Self { ants: 200, iterations: 60, alpha: 1.0, beta: 4.0, evaporation: 0.2, seed: 1 }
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

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IterationStats {
    /// Counts from 1.
    pub iteration: u32,
    pub best_s: Option<f64>,
    pub iteration_best_s: Option<f64>,
    pub arrived: u16,
}

/// Ants walking junction to junction between two points.
pub struct RouteColony {
    from: NodeId,
    to: NodeId,
    settings: AcoSettings,
    rng: Rng,
    iteration: u32,
    /// Nodes the ants may use, or `None` when no route exists.
    corridor: Option<Vec<bool>>,
    /// Each road's own appeal, already raised to beta.
    appeal: Vec<f64>,
    pheromone: Vec<f32>,
    weight: Vec<f64>,
    best: Option<Route>,
    paths: Vec<Vec<EdgeId>>,
    /// The last ant to visit each node.
    seen_by: Vec<u32>,
    ant: u32,
}

impl RouteColony {
    pub fn new(
        g: &Graph,
        c: &CostView,
        from: NodeId,
        to: NodeId,
        settings: AcoSettings,
    ) -> Result<Self, EngineError> {
        settings.validate()?;
        if let Some(&n) = [from, to].iter().find(|&&n| n as usize >= g.node_count()) {
            return Err(EngineError::UnknownNode(n));
        }
        let mut colony = Self {
            from,
            to,
            settings,
            rng: Rng::new(settings.seed),
            iteration: 0,
            corridor: None,
            appeal: Vec::new(),
            pheromone: vec![1.0; g.edge_count()],
            weight: vec![0.0; g.edge_count()],
            best: None,
            paths: Vec::new(),
            seen_by: vec![0; g.node_count()],
            ant: 0,
        };
        colony.prepare(g, c);
        Ok(colony)
    }

    pub fn step(&mut self, g: &Graph, c: &CostView) -> IterationStats {
        self.iteration += 1;
        self.paths.clear();
        for (w, (&p, &a)) in self.weight.iter_mut().zip(self.pheromone.iter().zip(&self.appeal)) {
            *w = libm::pow(f64::from(p), self.settings.alpha) * a;
        }
        let mut leader: Option<(f64, usize)> = None;
        if self.corridor.is_some() {
            for _ in 0..self.settings.ants {
                let Some(path) = self.walk(g) else { continue };
                let cost = path.iter().map(|&e| c.cost(e).unwrap_or(f64::INFINITY)).sum();
                if leader.is_none_or(|(best, _)| cost < best) {
                    leader = Some((cost, self.paths.len()));
                }
                self.paths.push(path);
            }
        }
        if let Some((cost_s, i)) = leader {
            if self.best.as_ref().is_none_or(|b| cost_s < b.cost_s) {
                self.best = Some(Route { edges: self.paths[i].clone(), cost_s, visited: 0 });
            }
            self.reinforce(i);
        }
        IterationStats {
            iteration: self.iteration,
            best_s: self.best.as_ref().map(|b| b.cost_s),
            iteration_best_s: leader.map(|(cost, _)| cost),
            arrived: self.paths.len() as u16,
        }
    }

    /// Call after any road change, before the next step.
    pub fn roads_changed(&mut self, g: &Graph, c: &CostView, keep_pheromone: bool) {
        if !keep_pheromone {
            self.pheromone.fill(1.0);
        }
        self.best = self.best.take().and_then(|mut route| {
            route.cost_s = route.edges.iter().map(|&e| c.cost(e)).sum::<Option<f64>>()?;
            Some(route)
        });
        self.prepare(g, c);
    }

    pub fn best(&self) -> Option<&Route> {
        self.best.as_ref()
    }

    /// One value per road.
    pub fn pheromone(&self) -> &[f32] {
        &self.pheromone
    }

    /// Roads used by each ant that arrived in the latest iteration.
    pub fn ant_paths(&self) -> &[Vec<EdgeId>] {
        &self.paths
    }

    fn prepare(&mut self, g: &Graph, c: &CostView) {
        self.corridor = self.find_corridor(g, c);
        let Some(inside) = &self.corridor else { return };
        self.appeal = vec![0.0; g.edge_count()];
        for tail in (0..g.node_count() as NodeId).filter(|&n| inside[n as usize]) {
            for e in g.out_edges(tail) {
                let head = g.head(e);
                if let (Some(cost), true) = (c.cost(e), inside[head as usize]) {
                    let heuristic = 1.0 / (cost + g.optimistic_time_s(head, self.to));
                    self.appeal[e as usize] = libm::pow(heuristic, self.settings.beta);
                }
            }
        }
    }

    /// The smallest tested ellipse around both ends that contains a route.
    fn find_corridor(&self, g: &Graph, c: &CostView) -> Option<Vec<bool>> {
        let direct = g.optimistic_time_s(self.from, self.to);
        for stretch in [1.25, 1.6, 2.5, f64::INFINITY] {
            let limit = direct * stretch + 1.0;
            let inside: Vec<bool> = (0..g.node_count() as NodeId)
                .map(|n| {
                    g.optimistic_time_s(self.from, n) + g.optimistic_time_s(n, self.to) <= limit
                        || stretch.is_infinite()
                })
                .collect();
            if self.reachable(g, c, &inside) {
                return Some(inside);
            }
        }
        None
    }

    fn reachable(&self, g: &Graph, c: &CostView, inside: &[bool]) -> bool {
        let mut seen = vec![false; g.node_count()];
        seen[self.from as usize] = true;
        let mut stack = vec![self.from];
        while let Some(node) = stack.pop() {
            if node == self.to {
                return true;
            }
            for e in g.out_edges(node).filter(|&e| c.cost(e).is_some()) {
                let head = g.head(e) as usize;
                if inside[head] && !std::mem::replace(&mut seen[head], true) {
                    stack.push(head as NodeId);
                }
            }
        }
        false
    }

    /// One ant's trip. Dead ends are backed out of, so the result has no loops.
    fn walk(&mut self, g: &Graph) -> Option<Vec<EdgeId>> {
        self.ant += 1;
        let mut path = Vec::new();
        let mut nodes = vec![self.from];
        self.seen_by[self.from as usize] = self.ant;
        for _ in 0..4 * g.node_count() {
            let at = *nodes.last()?;
            if at == self.to {
                return Some(path);
            }
            let open = |e: &EdgeId| {
                self.weight[*e as usize] > 0.0 && self.seen_by[g.head(*e) as usize] != self.ant
            };
            let total: f64 = g.out_edges(at).filter(open).map(|e| self.weight[e as usize]).sum();
            let mut pick = self.rng.unit() * total;
            let mut chosen = None;
            for e in g.out_edges(at).filter(open) {
                chosen = Some(e);
                pick -= self.weight[e as usize];
                if pick < 0.0 {
                    break;
                }
            }
            if let Some(e) = chosen {
                self.seen_by[g.head(e) as usize] = self.ant;
                path.push(e);
                nodes.push(g.head(e));
            } else {
                path.pop();
                nodes.pop();
            }
        }
        None
    }

    /// Evaporates everywhere, then rewards this iteration's best and the overall best.
    fn reinforce(&mut self, leader: usize) {
        let rate = self.settings.evaporation as f32;
        for p in &mut self.pheromone {
            *p *= 1.0 - rate;
        }
        let best = self.best.as_ref().map_or(&[][..], |b| &b.edges);
        for &e in self.paths[leader].iter().chain(best) {
            self.pheromone[e as usize] += rate / 2.0;
        }
        for p in &mut self.pheromone {
            *p = p.clamp(FLOOR, 1.0);
        }
    }
}
