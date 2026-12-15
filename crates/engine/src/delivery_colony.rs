use crate::ants::{pick, reinforce};
use crate::{AcoSettings, EngineError, IterationStats, Matrix, Rng, Tour};

/// Ants choosing the order in which one vehicle visits its stops.
pub struct DeliveryColony {
    matrix: Matrix,
    return_to_start: bool,
    settings: AcoSettings,
    rng: Rng,
    iteration: u32,
    /// One value per ordered pair of points, as are the fields below.
    pheromone: Vec<f32>,
    appeal: Vec<f64>,
    weight: Vec<f64>,
    best: Option<Tour>,
    /// Visiting orders from the latest iteration.
    orders: Vec<Vec<u8>>,
}

impl DeliveryColony {
    /// Point 0 is the start, followed by 2 to 25 stops.
    pub fn new(m: Matrix, return_to_start: bool, s: AcoSettings) -> Result<Self, EngineError> {
        s.validate()?;
        if !(3..=26).contains(&m.n) || m.cost_s.len() != m.n * m.n {
            return Err(EngineError::InvalidStops);
        }
        Ok(Self {
            appeal: appeal(&m, s.beta),
            pheromone: vec![1.0; m.cost_s.len()],
            weight: vec![0.0; m.cost_s.len()],
            rng: Rng::new(s.seed),
            settings: s,
            iteration: 0,
            best: None,
            orders: Vec::new(),
            matrix: m,
            return_to_start,
        })
    }

    pub fn step(&mut self) -> IterationStats {
        self.iteration += 1;
        for (w, (&p, &a)) in self.weight.iter_mut().zip(self.pheromone.iter().zip(&self.appeal)) {
            *w = libm::pow(f64::from(p), self.settings.alpha) * a;
        }
        self.orders.clear();
        let mut leader: Option<Tour> = None;
        for _ in 0..self.settings.ants {
            let Some(tour) = self.walk() else { continue };
            self.orders.push(tour.order.clone());
            if leader.as_ref().is_none_or(|l| tour.cost_s < l.cost_s) {
                leader = Some(tour);
            }
        }
        let iteration_best_s = leader.as_ref().map(|l| l.cost_s);
        if let Some(leader) = leader {
            let mut rewarded = self.legs(&leader.order);
            if self.best.as_ref().is_none_or(|b| leader.cost_s < b.cost_s) {
                self.best = Some(leader);
            }
            rewarded.extend(self.best.iter().flat_map(|b| self.legs(&b.order)));
            reinforce(&mut self.pheromone, self.settings.evaporation, rewarded.into_iter());
        }
        IterationStats {
            iteration: self.iteration,
            best_s: self.best.as_ref().map(|b| b.cost_s),
            iteration_best_s,
            arrived: self.orders.len() as u16,
        }
    }

    /// Call with new travel times for the same points after any road change.
    pub fn roads_changed(&mut self, m: Matrix, keep_pheromone: bool) {
        assert_eq!(m.n, self.matrix.n, "the stops must stay the same");
        if !keep_pheromone {
            self.pheromone.fill(1.0);
        }
        self.appeal = appeal(&m, self.settings.beta);
        self.best = self.best.take().and_then(|mut tour| {
            tour.cost_s = m.tour_cost(&tour.order, self.return_to_start);
            tour.cost_s.is_finite().then_some(tour)
        });
        self.matrix = m;
    }

    pub fn best(&self) -> Option<&Tour> {
        self.best.as_ref()
    }

    pub fn orders(&self) -> &[Vec<u8>] {
        &self.orders
    }

    /// One value per ordered pair of points, row by row.
    pub fn pheromone(&self) -> &[f32] {
        &self.pheromone
    }

    /// One ant's tour. When it gets stuck it undoes its last choice and tries another.
    fn walk(&mut self) -> Option<Tour> {
        let n = self.matrix.n;
        let mut order = vec![0u8];
        // Bit sets of points: those already on the tour, and those that led nowhere at each depth.
        let mut on_tour = 1u32;
        let mut tried = vec![0u32];
        for _ in 0..40 * n {
            if order.len() == n {
                let cost_s = self.matrix.tour_cost(&order, self.return_to_start);
                if cost_s.is_finite() {
                    return Some(Tour { order, cost_s });
                }
            }
            let closed = on_tour | tried.last()?;
            let row = *order.last()? as usize * n;
            let options = (0..n as u8)
                .filter(|&s| closed & (1 << s) == 0)
                .map(|s| (s, self.weight[row + s as usize]));
            if let Some(s) = pick(&mut self.rng, options) {
                *tried.last_mut()? |= 1 << s;
                on_tour |= 1 << s;
                order.push(s);
                tried.push(0);
            } else {
                on_tour &= !(1 << order.pop()?);
                tried.pop();
            }
        }
        None
    }

    fn legs(&self, order: &[u8]) -> Vec<usize> {
        let home = self.return_to_start.then_some(order[0]);
        let next = order[1..].iter().copied().chain(home);
        order.iter().zip(next).map(|(&a, b)| a as usize * self.matrix.n + b as usize).collect()
    }
}

/// Shorter legs appeal more. Closed legs get zero, and one second is added so that
/// repeated stops do not divide by zero.
fn appeal(m: &Matrix, beta: f64) -> Vec<f64> {
    m.cost_s
        .iter()
        .map(|&c| if c.is_finite() { libm::pow(1.0 / (c + 1.0), beta) } else { 0.0 })
        .collect()
}
