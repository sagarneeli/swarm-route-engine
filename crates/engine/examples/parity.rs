//! Runs the shared comparison cases natively. From the repository root:
//! `parity generate` writes tests/parity/cases.json, `parity run` prints one report per line.

use engine::{run, AcoSettings, Algorithm, Change, Effect, Graph, Mode, Rng, Scenario};

const CASES: &str = "tests/parity/cases.json";
const CITIES: [&str; 5] = ["boston", "manhattan", "san-francisco", "london", "bengaluru"];

fn load(city: &str) -> Graph {
    let bytes = std::fs::read(format!("data/graphs/{city}.graph")).expect("graph file");
    Graph::from_bytes(&bytes).expect("valid graph")
}

fn algorithms(mode: &Mode) -> [Algorithm; 4] {
    use Algorithm::*;
    match mode {
        Mode::Route { .. } => [Dijkstra, AStar, AntsWarm, AntsCold],
        Mode::Deliveries { .. } => [NearestImproved, ExactTour, AntsWarm, AntsCold],
    }
}

fn generate() {
    let mut rng = Rng::new(50);
    let mut cases = Vec::new();
    for city in CITIES {
        let g = load(city);
        for i in 0..10u32 {
            let mut node = || rng.below(g.node_count() as u32);
            let mode = if i < 6 {
                Mode::Route { from: node(), to: node() }
            } else {
                let stops = (0..[2, 7, 12, 25][i as usize - 6]).map(|_| node()).collect();
                Mode::Deliveries { start: node(), stops, return_to_start: i % 2 == 0 }
            };
            // Fractional and extreme settings exercise the power function.
            let settings = AcoSettings {
                ants: 40,
                iterations: 20,
                alpha: [1.0, 0.7, 2.3, 5.0, 0.0][i as usize % 5],
                beta: [4.0, 3.3, 1.7, 10.0, 0.5][i as usize % 5],
                evaporation: [0.1, 0.35, 0.05, 0.95, 0.01][i as usize % 5],
                seed: u32::MAX - rng.below(1_000_000),
            };
            let mut s = Scenario {
                city: city.into(),
                graph_hash: g.hash().into(),
                mode,
                settings,
                changes: vec![],
            };
            if i % 3 != 0 {
                // Change roads the best result uses, so the ants must react.
                let first = algorithms(&s.mode)[0];
                let used = run(&g, &s, &[first], &|| true).unwrap().results.remove(0).edges;
                for (iteration, effect) in [
                    (1, Effect::Slowed(1.5)),
                    (8, Effect::Blocked),
                    (8, Effect::Slowed(5.0)),
                    (14, Effect::Cleared),
                ] {
                    if !used.is_empty() {
                        let edge = used[rng.below(used.len() as u32) as usize];
                        s.changes.push(Change { iteration, edge, effect });
                    }
                }
            }
            cases.push(s);
        }
    }
    std::fs::write(CASES, serde_json::to_string_pretty(&cases).unwrap() + "\n").unwrap();
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("generate") {
        return generate();
    }
    let cases: Vec<Scenario> =
        serde_json::from_slice(&std::fs::read(CASES).expect("cases file")).expect("valid cases");
    let mut current = None;
    for s in cases {
        if current.as_ref().is_none_or(|(city, _)| *city != s.city) {
            current = Some((s.city.clone(), load(&s.city)));
        }
        let (_, g) = current.as_ref().expect("just loaded");
        let report = run(g, &s, &algorithms(&s.mode), &|| true).unwrap();
        println!("{}", serde_json::to_string(&report).unwrap());
    }
}
