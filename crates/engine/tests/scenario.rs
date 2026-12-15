mod common;

use common::{assert_valid, boston};
use engine::{
    run, AcoSettings, Algorithm, AlgorithmResult, AntRun, Change, CostView, Effect, EngineError,
    Graph, Mode, Route, Scenario,
};
use Algorithm::*;

const FROM: u32 = 100;
const TO: u32 = 3000;

fn route(g: &Graph) -> Scenario {
    Scenario {
        city: "boston".into(),
        graph_hash: g.hash().into(),
        mode: Mode::Route { from: FROM, to: TO },
        settings: AcoSettings { ants: 20, iterations: 12, ..AcoSettings::default() },
        changes: vec![],
    }
}

fn deliveries(g: &Graph, stops: u32) -> Scenario {
    let stops = (1..=stops).map(|i| i * 200).collect();
    Scenario { mode: Mode::Deliveries { start: 50, stops, return_to_start: true }, ..route(g) }
}

fn solve(g: &Graph, s: &Scenario, algorithms: &[Algorithm]) -> Vec<AlgorithmResult> {
    run(g, s, algorithms, &|| true).unwrap().results
}

fn fails(g: &Graph, s: &Scenario) -> EngineError {
    run(g, s, &[AntsWarm], &|| true).unwrap_err()
}

/// Blocks a road in the middle of the best route from the given iteration.
fn with_block(g: &Graph, mut s: Scenario, iteration: u32) -> Scenario {
    let best = solve(g, &s, &[Dijkstra]).remove(0);
    let edge = best.edges[best.edges.len() / 2];
    s.changes = vec![Change { iteration, edge, effect: Effect::Blocked }];
    s
}

#[test]
fn route_results_are_valid() {
    let g = boston();
    let s = with_block(&g, route(&g), 6);
    let mut costs = CostView::new(&g);
    costs.apply(&s.changes[0]).unwrap();
    let report = run(&g, &s, &[Dijkstra, AStar, AntsWarm, AntsCold], &|| true).unwrap();
    assert!(report.proven_optimal);
    let best = report.results[0].cost_s.unwrap();
    for r in &report.results {
        let cost_s = r.cost_s.unwrap();
        assert!(cost_s >= best - 1e-6);
        assert!(r.work > 0 && r.order.is_none());
        assert_valid(&g, &costs, &Route { edges: r.edges.clone(), cost_s, visited: 0 }, FROM, TO);
    }
    assert_eq!(report.results[2].history.len(), 12);
}

#[test]
fn delivery_results_follow_the_roads() {
    let g = boston();
    let s = deliveries(&g, 6);
    let Mode::Deliveries { start, stops, .. } = &s.mode else { unreachable!() };
    let report = run(&g, &s, &[NearestImproved, ExactTour, AntsWarm], &|| true).unwrap();
    assert!(report.proven_optimal);
    for r in &report.results {
        let costs = CostView::new(&g);
        let cost_s = r.cost_s.unwrap();
        assert_valid(
            &g,
            &costs,
            &Route { edges: r.edges.clone(), cost_s, visited: 0 },
            *start,
            *start,
        );
        let order = r.order.as_ref().unwrap();
        assert_eq!((order.len(), order[0]), (stops.len() + 1, 0));
    }
}

#[test]
fn changes_apply_at_tagged_iteration() {
    let g = boston();
    let plain = solve(&g, &route(&g), &[AntsWarm]).remove(0);
    let blocked = solve(&g, &with_block(&g, route(&g), 6), &[AntsWarm]).remove(0);
    assert_eq!(plain.history[..5], blocked.history[..5]);
    assert_ne!(plain.history[5..], blocked.history[5..]);
}

#[test]
fn warm_and_cold_match_before_first_change() {
    let g = boston();
    let r = solve(&g, &with_block(&g, route(&g), 6), &[AntsWarm, AntsCold]);
    assert_eq!(r[0].history[..5], r[1].history[..5]);
    assert_ne!(r[0].history[5..], r[1].history[5..]);
}

#[test]
fn wrong_hash_rejected() {
    let g = boston();
    let s = Scenario { graph_hash: "0".repeat(64), ..route(&g) };
    assert_eq!(fails(&g, &s), EngineError::WrongGraph);
    let manifest = include_str!("../../../data/graphs/boston.json");
    assert!(manifest.contains(g.hash()), "the hash must match the manifest");
}

#[test]
fn limits_enforced() {
    let g = boston();
    let change = |iteration, edge| Change { iteration, edge, effect: Effect::Blocked };
    let with = |changes| Scenario { changes, ..route(&g) };
    assert_eq!(fails(&g, &with(vec![change(1, 0); 501])), EngineError::InvalidChanges);
    assert_eq!(fails(&g, &with(vec![change(5, 0), change(4, 1)])), EngineError::InvalidChanges);
    assert_eq!(fails(&g, &with(vec![change(13, 0)])), EngineError::InvalidChanges);
    let missing = g.edge_count() as u32;
    assert_eq!(fails(&g, &with(vec![change(1, missing)])), EngineError::UnknownEdge(missing));
    assert_eq!(fails(&g, &deliveries(&g, 1)), EngineError::InvalidStops);
    assert_eq!(fails(&g, &deliveries(&g, 26)), EngineError::InvalidStops);
    let nowhere = Scenario { mode: Mode::Route { from: 0, to: u32::MAX }, ..route(&g) };
    for algorithm in [Dijkstra, AntsWarm] {
        let error = run(&g, &nowhere, &[algorithm], &|| true).unwrap_err();
        assert_eq!(error, EngineError::UnknownNode(u32::MAX));
    }
}

#[test]
fn algorithm_must_fit_the_mode() {
    let g = boston();
    for (s, algorithm) in [(route(&g), ExactTour), (deliveries(&g, 3), Dijkstra)] {
        let error = run(&g, &s, &[algorithm], &|| true).unwrap_err();
        assert_eq!(error, EngineError::WrongAlgorithm);
    }
}

#[test]
fn stops_when_told() {
    let g = boston();
    let calls = std::cell::Cell::new(0);
    let keep_going = || {
        calls.set(calls.get() + 1);
        calls.get() <= 4
    };
    assert_eq!(run(&g, &route(&g), &[AntsWarm], &keep_going).unwrap_err(), EngineError::Stopped);
    assert_eq!(calls.get(), 5);
}

#[test]
fn above_12_not_proven_optimal() {
    let g = boston();
    let algorithms = [NearestImproved, ExactTour];
    assert!(run(&g, &deliveries(&g, 12), &algorithms, &|| true).unwrap().proven_optimal);
    let report = run(&g, &deliveries(&g, 13), &algorithms, &|| true).unwrap();
    assert!(!report.proven_optimal);
    assert!(report.results[0].cost_s.is_some());
    assert_eq!(report.results[1].cost_s, None);
}

#[test]
fn no_route_is_a_result_not_an_error() {
    let g = boston();
    let closed = (0..g.edge_count() as u32).filter(|&e| g.head(e) == TO);
    let changes = closed.map(|edge| Change { iteration: 1, edge, effect: Effect::Blocked });
    let s = Scenario { changes: changes.collect(), ..route(&g) };
    let report = run(&g, &s, &[Dijkstra, AntsWarm], &|| true).unwrap();
    assert!(report.results.iter().all(|r| r.cost_s.is_none() && r.edges.is_empty()));
}

#[test]
fn json_shape_is_stable() {
    let json = r#"{"city":"boston","graphHash":"abc",
        "mode":{"type":"deliveries","start":1,"stops":[2,3],"returnToStart":true},
        "settings":{"ants":10,"iterations":5,"alpha":1.0,"beta":4.0,"evaporation":0.2,"seed":4294967295},
        "changes":[{"iteration":1,"edge":7,"effect":"blocked"},
                   {"iteration":2,"edge":8,"effect":{"slowed":1.5}},
                   {"iteration":3,"edge":7,"effect":"cleared"}]}"#;
    let s: Scenario = serde_json::from_str(json).unwrap();
    assert_eq!(s.settings.seed, u32::MAX);
    assert_eq!(s.changes[1].effect, Effect::Slowed(1.5));
    let value: serde_json::Value = serde_json::from_str(json).unwrap();
    assert_eq!(serde_json::to_value(&s).unwrap(), value);
    assert!(serde_json::from_str::<Scenario>(&json.replace("\"city\"", "\"town\"")).is_err());
    let names =
        serde_json::to_string(&[Dijkstra, AStar, AntsWarm, AntsCold, NearestImproved, ExactTour]);
    assert_eq!(
        names.unwrap(),
        r#"["dijkstra","aStar","antsWarm","antsCold","nearestImproved","exactTour"]"#
    );
}

#[test]
fn live_changes_match_a_replay() {
    let g = boston();
    for s in [route(&g), deliveries(&g, 6)] {
        let best = solve(&g, &s, &[AntsWarm]).remove(0);
        let edge = best.edges[best.edges.len() / 2];
        let mut live = AntRun::new(&g, &s, true).unwrap();
        let mut history = Vec::new();
        let mut log = Vec::new();
        for i in 1..=12 {
            if i == 6 {
                log.push(live.change(&g, edge, Effect::Blocked).unwrap());
            }
            history.push(live.step(&g).unwrap());
        }
        assert_eq!(log, [Change { iteration: 6, edge, effect: Effect::Blocked }]);
        let replay = solve(&g, &Scenario { changes: log, ..s }, &[AntsWarm]).remove(0);
        assert_eq!(history, replay.history);
        assert_eq!(live.best(&g).edges, replay.edges);
    }
}

#[test]
fn live_changes_are_checked() {
    let g = boston();
    let mut live = AntRun::new(&g, &route(&g), true).unwrap();
    let missing = g.edge_count() as u32;
    let error = live.change(&g, missing, Effect::Blocked).unwrap_err();
    assert_eq!(error, EngineError::UnknownEdge(missing));
    assert_eq!(live.change(&g, 0, Effect::Slowed(4.0)), Err(EngineError::InvalidSlowdown));
    for _ in 0..500 {
        live.change(&g, 0, Effect::Blocked).unwrap();
    }
    assert_eq!(live.change(&g, 0, Effect::Cleared), Err(EngineError::InvalidChanges));
}

#[test]
fn delivery_pheromone_lands_on_roads() {
    let g = boston();
    let mut live = AntRun::new(&g, &deliveries(&g, 6), true).unwrap();
    for _ in 0..12 {
        live.step(&g).unwrap();
    }
    let trail = live.pheromone_by_road(&g);
    assert_eq!(trail.len(), g.edge_count());
    let best = live.best(&g);
    let strongest = trail.iter().copied().fold(0.0, f32::max);
    assert!(best.edges.iter().any(|&e| trail[e as usize] == strongest));
    assert!(trail.contains(&0.0), "roads on no leg stay dark");
}

#[test]
fn ant_paths_follow_roads_in_both_modes() {
    let g = boston();
    for s in [route(&g), deliveries(&g, 6)] {
        let mut live = AntRun::new(&g, &s, true).unwrap();
        live.step(&g).unwrap();
        let paths = live.ant_paths(&g, 5);
        assert_eq!(paths.len(), 5);
        for path in paths {
            assert!(path.windows(2).all(|w| g.out_edges(g.head(w[0])).contains(&w[1])));
        }
    }
}

#[test]
fn delivery_ants_avoid_a_road_that_just_closed() {
    let g = boston();
    let mut live = AntRun::new(&g, &deliveries(&g, 6), true).unwrap();
    live.step(&g).unwrap();
    let path = live.ant_paths(&g, 1).remove(0);
    let closed = path[path.len() / 2];
    live.change(&g, closed, Effect::Blocked).unwrap();
    live.step(&g).unwrap();
    assert!(live.ant_paths(&g, 20).iter().all(|p| !p.contains(&closed)));
    assert_eq!(live.pheromone_by_road(&g)[closed as usize], 0.0);
}

#[test]
fn delivery_ants_drive_home_when_asked() {
    let g = boston();
    let mut s = deliveries(&g, 6);
    for home in [true, false] {
        let Mode::Deliveries { return_to_start, .. } = &mut s.mode else { unreachable!() };
        *return_to_start = home;
        let mut live = AntRun::new(&g, &s, true).unwrap();
        live.step(&g).unwrap();
        let path = live.ant_paths(&g, 1).remove(0);
        assert_eq!(g.head(*path.last().unwrap()) == 50, home);
    }
}
