mod common;

use common::{assert_valid, block, boston, small};
use engine::{
    astar, AcoSettings, Change, CostView, Effect, EngineError, Graph, IterationStats, RouteColony,
};

fn settings(seed: u32) -> AcoSettings {
    AcoSettings { ants: 30, seed, ..AcoSettings::default() }
}

fn steps(colony: &mut RouteColony, g: &Graph, c: &CostView, n: usize) -> Vec<IterationStats> {
    (0..n).map(|_| colony.step(g, c)).collect()
}

/// Two ways from 0 to 3: 20 s through node 1, 40 s through node 2.
fn diamond() -> Graph {
    small(
        &[(0.0, 0.0), (100.0, 80.0), (100.0, -80.0), (200.0, 0.0)],
        &[(0, 1, 10.0), (1, 3, 10.0), (0, 2, 20.0), (2, 3, 20.0)],
    )
}

#[test]
fn finds_short_side_of_diamond() {
    let g = diamond();
    let c = CostView::new(&g);
    let mut colony = RouteColony::new(&g, &c, 0, 3, settings(1)).unwrap();
    let stats = steps(&mut colony, &g, &c, 20);
    assert_eq!(colony.best().unwrap().cost_s, 20.0);
    assert_valid(&g, &c, colony.best().unwrap(), 0, 3);
    let last = stats.last().unwrap();
    assert_eq!((last.iteration, last.best_s, last.arrived), (20, Some(20.0), 30));
    let short = g.out_edges(0).find(|&e| g.head(e) == 1).unwrap() as usize;
    let long = g.out_edges(0).find(|&e| g.head(e) == 2).unwrap() as usize;
    assert!(colony.pheromone()[short] > colony.pheromone()[long]);
}

#[test]
fn same_seed_repeats_exactly() {
    let g = boston();
    let c = CostView::new(&g);
    let run = |seed| {
        let mut colony = RouteColony::new(&g, &c, 100, 3000, settings(seed)).unwrap();
        let stats = steps(&mut colony, &g, &c, 5);
        (stats, colony.best().cloned(), colony.ant_paths().to_vec(), colony.pheromone().to_vec())
    };
    assert_eq!(run(4), run(4));
    assert_ne!(run(4).2, run(5).2);
}

#[test]
fn escapes_dead_end() {
    // Node 1 points straight at the goal but leads nowhere.
    let g = small(
        &[(0.0, 0.0), (90.0, 0.0), (50.0, 100.0), (200.0, 0.0)],
        &[(0, 1, 5.0), (1, 0, 5.0), (0, 2, 10.0), (2, 3, 10.0)],
    );
    let c = CostView::new(&g);
    let mut colony = RouteColony::new(&g, &c, 0, 3, settings(1)).unwrap();
    assert_eq!(colony.step(&g, &c).arrived, 30);
    assert_eq!(colony.best().unwrap().cost_s, 20.0);
    assert!(colony.ant_paths().iter().all(|p| p.len() == 2), "dead ends are not part of a path");
}

#[test]
fn blocked_best_is_removed() {
    let g = boston();
    let mut c = CostView::new(&g);
    let mut colony = RouteColony::new(&g, &c, 100, 3000, settings(2)).unwrap();
    steps(&mut colony, &g, &c, 10);
    let best = colony.best().unwrap().clone();
    let closed = best.edges[best.edges.len() / 2];
    block(&mut c, closed);
    for keep in [true, false] {
        colony.roads_changed(&g, &c, keep);
        assert!(colony.best().is_none_or(|r| !r.edges.contains(&closed)));
        let stats = steps(&mut colony, &g, &c, 5);
        assert!(stats[4].best_s.is_some());
        assert_valid(&g, &c, colony.best().unwrap(), 100, 3000);
        assert!(colony.ant_paths().iter().all(|p| !p.contains(&closed)));
    }
}

#[test]
fn slowed_best_is_repriced() {
    let g = diamond();
    let mut c = CostView::new(&g);
    let mut colony = RouteColony::new(&g, &c, 0, 3, settings(1)).unwrap();
    steps(&mut colony, &g, &c, 5);
    let edge = g.out_edges(0).find(|&e| g.head(e) == 1).unwrap();
    c.apply(&Change { iteration: 5, edge, effect: Effect::Slowed(5.0) }).unwrap();
    colony.roads_changed(&g, &c, true);
    assert_eq!(colony.best().unwrap().cost_s, 60.0);
    steps(&mut colony, &g, &c, 20);
    assert_eq!(colony.best().unwrap().cost_s, 40.0, "ants move to the other side");
}

#[test]
fn warm_restart_keeps_pheromone_and_cold_resets_it() {
    let g = diamond();
    let c = CostView::new(&g);
    let mut colony = RouteColony::new(&g, &c, 0, 3, settings(1)).unwrap();
    let fresh = colony.pheromone().to_vec();
    steps(&mut colony, &g, &c, 5);
    let learned = colony.pheromone().to_vec();
    assert_ne!(fresh, learned);
    colony.roads_changed(&g, &c, true);
    assert_eq!(colony.pheromone(), learned);
    colony.roads_changed(&g, &c, false);
    assert_eq!(colony.pheromone(), fresh);
}

#[test]
fn corridor_widens_when_needed() {
    // The only way from 0 to 1, 500 m apart, is through a bridge 8 km north.
    let g = small(&[(0.0, 0.0), (500.0, 0.0), (250.0, 8000.0)], &[(0, 2, 400.0), (2, 1, 400.0)]);
    let c = CostView::new(&g);
    let mut colony = RouteColony::new(&g, &c, 0, 1, settings(1)).unwrap();
    assert_eq!(colony.step(&g, &c).best_s, Some(800.0));
}

#[test]
fn no_route_is_reported() {
    let g = small(&[(0.0, 0.0), (500.0, 0.0)], &[(0, 1, 60.0)]);
    let mut c = CostView::new(&g);
    block(&mut c, 0);
    let mut colony = RouteColony::new(&g, &c, 0, 1, settings(1)).unwrap();
    let stats = colony.step(&g, &c);
    assert_eq!((stats.best_s, stats.arrived), (None, 0));
    c.apply(&Change { iteration: 1, edge: 0, effect: Effect::Cleared }).unwrap();
    colony.roads_changed(&g, &c, true);
    assert_eq!(colony.step(&g, &c).best_s, Some(60.0), "recovers once the road reopens");
}

#[test]
fn same_point_is_zero() {
    let g = boston();
    let c = CostView::new(&g);
    let mut colony = RouteColony::new(&g, &c, 9, 9, settings(1)).unwrap();
    let stats = colony.step(&g, &c);
    assert_eq!((stats.best_s, stats.arrived), (Some(0.0), 30));
    assert!(colony.best().unwrap().edges.is_empty());
}

#[test]
fn extreme_settings_stay_finite() {
    let g = boston();
    let c = CostView::new(&g);
    for (alpha, beta, evaporation) in [(0.0, 0.0, 0.01), (5.0, 10.0, 0.95), (5.0, 0.0, 0.95)] {
        let s = AcoSettings { alpha, beta, evaporation, ..settings(3) };
        let mut colony = RouteColony::new(&g, &c, 100, 3000, s).unwrap();
        for stats in steps(&mut colony, &g, &c, 10) {
            assert!(stats.best_s.is_none_or(f64::is_finite));
        }
        assert!(colony.pheromone().iter().all(|p| p.is_finite() && *p > 0.0));
    }
}

#[test]
fn invalid_input_rejected() {
    let ok = AcoSettings::default();
    assert_eq!(ok.validate(), Ok(()));
    for bad in [
        AcoSettings { ants: 0, ..ok },
        AcoSettings { ants: 501, ..ok },
        AcoSettings { iterations: 0, ..ok },
        AcoSettings { iterations: 501, ..ok },
        AcoSettings { alpha: -0.1, ..ok },
        AcoSettings { alpha: f64::NAN, ..ok },
        AcoSettings { beta: 10.1, ..ok },
        AcoSettings { evaporation: 0.0, ..ok },
        AcoSettings { evaporation: 1.0, ..ok },
    ] {
        assert!(matches!(bad.validate(), Err(EngineError::InvalidSettings(_))), "{bad:?}");
    }
    let g = diamond();
    let c = CostView::new(&g);
    assert!(matches!(RouteColony::new(&g, &c, 0, 4, ok), Err(EngineError::UnknownNode(4))));
}

#[test]
fn reaches_useful_routes_in_boston() {
    let g = boston();
    let c = CostView::new(&g);
    let mut colony = RouteColony::new(&g, &c, 100, 3000, AcoSettings::default()).unwrap();
    steps(&mut colony, &g, &c, 60);
    let best = astar(&g, &c, 100, 3000).unwrap().cost_s;
    assert!(colony.best().unwrap().cost_s >= best - 1e-6, "ants cannot beat the true best");
}
