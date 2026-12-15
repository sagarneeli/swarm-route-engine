use engine::{
    exact_tour, nearest_improved, AcoSettings, DeliveryColony, EngineError, Matrix, Rng, Tour,
};

/// Random one-way travel times, different in each direction.
fn random_matrix(rng: &mut Rng, stops: usize) -> Matrix {
    let n = stops + 1;
    let cost_s =
        (0..n * n).map(|i| if i / n == i % n { 0.0 } else { 10.0 + rng.unit() * 500.0 }).collect();
    Matrix { n, cost_s }
}

fn price(m: &Matrix, order: &[u8], return_to_start: bool) -> f64 {
    let leg = |a: u8, b: u8| m.cost_s[a as usize * m.n + b as usize];
    let home = if return_to_start { leg(*order.last().unwrap(), order[0]) } else { 0.0 };
    order.windows(2).map(|w| leg(w[0], w[1])).sum::<f64>() + home
}

fn brute_force(m: &Matrix, return_to_start: bool) -> f64 {
    fn visit(m: &Matrix, home: bool, order: &mut Vec<u8>, best: &mut f64) {
        if order.len() == m.n {
            *best = best.min(price(m, order, home));
        }
        for next in 1..m.n as u8 {
            if !order.contains(&next) {
                order.push(next);
                visit(m, home, order, best);
                order.pop();
            }
        }
    }
    let mut best = f64::INFINITY;
    visit(m, return_to_start, &mut vec![0], &mut best);
    best
}

fn ants(m: &Matrix, return_to_start: bool, seed: u32) -> Option<Tour> {
    let s = AcoSettings { ants: 30, seed, ..AcoSettings::default() };
    let mut colony = DeliveryColony::new(m.clone(), return_to_start, s).unwrap();
    for _ in 0..30 {
        colony.step();
    }
    colony.best().cloned()
}

fn assert_valid(m: &Matrix, t: &Tour, return_to_start: bool) {
    let mut sorted = t.order.clone();
    sorted.sort_unstable();
    assert_eq!(t.order[0], 0);
    assert_eq!(sorted, (0..m.n as u8).collect::<Vec<_>>());
    assert!((price(m, &t.order, return_to_start) - t.cost_s).abs() < 1e-6);
}

#[test]
fn exact_matches_brute_force() {
    let mut rng = Rng::new(3);
    for case in 0..100 {
        let m = random_matrix(&mut rng, 2 + case % 6);
        for home in [true, false] {
            let t = exact_tour(&m, home).unwrap();
            assert_valid(&m, &t, home);
            assert!((t.cost_s - brute_force(&m, home)).abs() < 1e-6, "case {case}");
        }
    }
}

#[test]
fn every_stop_once() {
    let mut rng = Rng::new(4);
    for stops in [2, 12, 25] {
        let m = random_matrix(&mut rng, stops);
        for home in [true, false] {
            assert_valid(&m, &nearest_improved(&m, home).unwrap(), home);
            assert_valid(&m, &ants(&m, home, 1).unwrap(), home);
            match exact_tour(&m, home) {
                Some(t) => assert_valid(&m, &t, home),
                None => assert_eq!(stops, 25, "exact solver must handle {stops} stops"),
            }
        }
    }
}

#[test]
fn heuristics_never_beat_exact() {
    let mut rng = Rng::new(5);
    for stops in 2..=12 {
        let m = random_matrix(&mut rng, stops);
        for home in [true, false] {
            let best = exact_tour(&m, home).unwrap().cost_s;
            assert!(nearest_improved(&m, home).unwrap().cost_s >= best - 1e-6);
            assert!(ants(&m, home, 2).unwrap().cost_s >= best - 1e-6);
        }
    }
}

#[test]
fn duplicate_stops_are_finite() {
    for m in [
        Matrix { n: 4, cost_s: vec![0.0; 16] },
        Matrix {
            n: 4,
            cost_s: vec![0., 9., 9., 5., 9., 0., 0., 7., 9., 0., 0., 7., 5., 7., 7., 0.],
        },
    ] {
        let best = exact_tour(&m, true).unwrap().cost_s;
        assert!(best.is_finite());
        assert_eq!(nearest_improved(&m, true).unwrap().cost_s, best);
        assert_eq!(ants(&m, true, 1).unwrap().cost_s, best);
    }
}

#[test]
fn unreachable_stop_returns_none() {
    let mut m = random_matrix(&mut Rng::new(6), 4);
    for from in (0..5).filter(|&f| f != 2) {
        m.cost_s[from * 5 + 2] = f64::INFINITY;
    }
    assert_eq!(exact_tour(&m, false), None);
    assert_eq!(nearest_improved(&m, false), None);
    assert_eq!(ants(&m, false, 1), None);
}

#[test]
fn one_possible_order_is_found() {
    // Only 0 -> 3 -> 1 -> 2 is open, and the cheapest first leg is a trap.
    let x = f64::INFINITY;
    let m =
        Matrix { n: 4, cost_s: vec![0., 1., x, 50., x, 0., 20., x, x, x, 0., x, x, 30., x, 0.] };
    for t in [exact_tour(&m, false), nearest_improved(&m, false), ants(&m, false, 1)] {
        assert_eq!(t, Some(Tour { order: vec![0, 3, 1, 2], cost_s: 100.0 }));
    }
}

#[test]
fn same_seed_repeats_exactly() {
    let m = random_matrix(&mut Rng::new(8), 15);
    let run = |seed| {
        let s = AcoSettings { ants: 20, seed, ..AcoSettings::default() };
        let mut colony = DeliveryColony::new(m.clone(), true, s).unwrap();
        let stats: Vec<_> = (0..10).map(|_| colony.step()).collect();
        (stats, colony.best().cloned(), colony.pheromone().to_vec())
    };
    assert_eq!(run(1), run(1));
    assert_ne!(run(1).0, run(2).0);
}

#[test]
fn road_changes_reprice_or_drop_best() {
    let mut m = random_matrix(&mut Rng::new(9), 5);
    let mut colony = DeliveryColony::new(m.clone(), false, AcoSettings::default()).unwrap();
    colony.step();
    let fresh = DeliveryColony::new(m.clone(), false, AcoSettings::default()).unwrap();
    let learned = colony.pheromone().to_vec();
    let (a, b) = (colony.best().unwrap().order[0], colony.best().unwrap().order[1]);
    let leg = a as usize * 6 + b as usize;

    let before = colony.best().unwrap().cost_s;
    m.cost_s[leg] += 1000.0;
    colony.roads_changed(m.clone(), true);
    assert!((colony.best().unwrap().cost_s - before - 1000.0).abs() < 1e-6);
    assert_eq!(colony.pheromone(), learned);

    m.cost_s[leg] = f64::INFINITY;
    colony.roads_changed(m, false);
    assert!(colony.best().is_none());
    assert_eq!(colony.pheromone(), fresh.pheromone());
    assert!(colony.step().best_s.is_some());
}

#[test]
fn stop_count_is_limited() {
    let mut rng = Rng::new(10);
    for stops in [0, 1, 26] {
        let m = random_matrix(&mut rng, stops);
        let colony = DeliveryColony::new(m, true, AcoSettings::default());
        assert!(matches!(colony, Err(EngineError::InvalidStops)), "{stops}");
    }
}
