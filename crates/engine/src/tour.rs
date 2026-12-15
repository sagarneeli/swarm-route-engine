use crate::Matrix;

/// The most stops the exact solver accepts.
pub const EXACT_STOPS: usize = 12;

/// Stands in for a closed leg so that fewer closed legs always looks better.
const CLOSED: f64 = 1e12;

/// Visiting order as matrix indices. It begins with the start, index 0.
#[derive(Debug, Clone, PartialEq)]
pub struct Tour {
    pub order: Vec<u8>,
    pub cost_s: f64,
}

impl Matrix {
    pub(crate) fn leg(&self, from: u8, to: u8) -> f64 {
        self.cost_s[from as usize * self.n + to as usize]
    }

    /// Infinite when any leg is closed.
    pub(crate) fn tour_cost(&self, order: &[u8], return_to_start: bool) -> f64 {
        self.sum_legs(order, return_to_start, |cost| cost)
    }

    fn sum_legs(&self, order: &[u8], home: bool, price: impl Fn(f64) -> f64) -> f64 {
        let legs: f64 = order.windows(2).map(|w| price(self.leg(w[0], w[1]))).sum();
        match (home, order) {
            (true, [first, .., last]) => legs + price(self.leg(*last, *first)),
            _ => legs,
        }
    }
}

/// Goes to the nearest unvisited stop, then moves and reverses sections while that helps.
pub fn nearest_improved(m: &Matrix, return_to_start: bool) -> Option<Tour> {
    let mut order = vec![0u8];
    let mut left: Vec<u8> = (1..m.n as u8).collect();
    while !left.is_empty() {
        let at = order[order.len() - 1];
        let next =
            (0..left.len()).min_by(|&a, &b| m.leg(at, left[a]).total_cmp(&m.leg(at, left[b])))?;
        order.push(left.remove(next));
    }
    // ponytail: reprices the whole tour per move, fine for 25 stops
    let price = |order: &[u8]| m.sum_legs(order, return_to_start, |c| c.min(CLOSED));
    let mut cost = price(&order);
    while let Some((better, lower)) = neighbors(&order)
        .map(|o| (price(&o), o))
        .filter(|(c, _)| *c < cost - 1e-9)
        .min_by(|a, b| a.0.total_cmp(&b.0))
        .map(|(c, o)| (o, c))
    {
        (order, cost) = (better, lower);
    }
    let cost_s = m.tour_cost(&order, return_to_start);
    cost_s.is_finite().then_some(Tour { order, cost_s })
}

/// Every order made by reversing one section or moving up to three stops.
fn neighbors(order: &[u8]) -> impl Iterator<Item = Vec<u8>> + '_ {
    let n = order.len();
    let reversed = (1..n).flat_map(move |i| {
        (i + 1..n).map(move |j| {
            let mut o = order.to_vec();
            o[i..=j].reverse();
            o
        })
    });
    let moved = (1..n).flat_map(move |i| {
        (i + 1..=n.min(i + 3)).flat_map(move |j| {
            (1..=n - (j - i)).filter(move |&to| to != i).map(move |to| {
                let mut o = order.to_vec();
                let section: Vec<u8> = o.drain(i..j).collect();
                o.splice(to..to, section);
                o
            })
        })
    });
    reversed.chain(moved)
}

/// Held-Karp. Returns `None` above `EXACT_STOPS` stops or when no order is possible.
pub fn exact_tour(m: &Matrix, return_to_start: bool) -> Option<Tour> {
    let stops = m.n.checked_sub(1)?;
    if stops > EXACT_STOPS {
        return None;
    }
    if stops == 0 {
        return Some(Tour { order: vec![0], cost_s: 0.0 });
    }
    // best[visited][last] over stops numbered from zero
    let full = (1usize << stops) - 1;
    let at = |visited: usize, last: usize| visited * stops + last;
    let mut best = vec![f64::INFINITY; (full + 1) * stops];
    let mut previous = vec![u8::MAX; best.len()];
    for s in 0..stops {
        best[at(1 << s, s)] = m.leg(0, s as u8 + 1);
    }
    for visited in 1..=full {
        for last in (0..stops).filter(|s| visited & (1 << s) != 0) {
            let so_far = best[at(visited, last)];
            for next in (0..stops).filter(|s| visited & (1 << s) == 0) {
                let cost = so_far + m.leg(last as u8 + 1, next as u8 + 1);
                let slot = at(visited | (1 << next), next);
                if cost < best[slot] {
                    best[slot] = cost;
                    previous[slot] = last as u8;
                }
            }
        }
    }
    let total = |last: usize| {
        best[at(full, last)] + if return_to_start { m.leg(last as u8 + 1, 0) } else { 0.0 }
    };
    let mut last = (0..stops).min_by(|&a, &b| total(a).total_cmp(&total(b)))?;
    if !total(last).is_finite() {
        return None;
    }
    let (mut order, mut visited) = (Vec::with_capacity(m.n), full);
    loop {
        order.push(last as u8 + 1);
        let before = previous[at(visited, last)];
        visited &= !(1 << last);
        if visited == 0 {
            break;
        }
        last = before as usize;
    }
    order.push(0);
    order.reverse();
    let cost_s = m.tour_cost(&order, return_to_start);
    Some(Tour { order, cost_s })
}
