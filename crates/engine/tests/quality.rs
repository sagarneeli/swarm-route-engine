//! Do ants get within 10% of the best possible result? Run with:
//! cargo test -p engine --release --test quality -- --nocapture

use std::time::Instant;

use engine::{run, AcoSettings, Algorithm, Graph, Mode, Scenario};
use serde::Deserialize;

const CITIES: [&str; 5] = ["boston", "manhattan", "san-francisco", "london", "bengaluru"];
const SEEDS: u32 = 5;
const MAX_MEDIAN_GAP: f64 = 0.10;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Trips {
    graph_hash: String,
    routes: Vec<Mode>,
    deliveries: Vec<Mode>,
}

fn at(sorted: &[f64], share: f64) -> f64 {
    sorted[((sorted.len() - 1) as f64 * share).round() as usize]
}

#[test]
#[cfg_attr(debug_assertions, ignore = "needs --release")]
fn ants_are_close_to_optimal_in_every_city() {
    let data = concat!(env!("CARGO_MANIFEST_DIR"), "/../../data");
    let mut misses = Vec::new();
    println!("| City | Trip | Median gap | p95 gap | Worst gap | Exact best found | Median ms | Slowest ms |");
    println!("|---|---|---|---|---|---|---|---|");
    for city in CITIES {
        let g = Graph::from_bytes(&std::fs::read(format!("{data}/graphs/{city}.graph")).unwrap())
            .unwrap();
        let trips = std::fs::read(format!("{data}/scenarios/{city}.json")).unwrap();
        let trips: Trips = serde_json::from_slice(&trips).unwrap();
        let modes = [
            ("Single route", trips.routes, Algorithm::Dijkstra),
            ("Deliveries", trips.deliveries, Algorithm::ExactTour),
        ];
        for (name, modes, exact) in modes {
            assert_eq!(modes.len(), 20);
            let (mut gaps, mut times) = (Vec::new(), Vec::new());
            for (i, mode) in modes.into_iter().enumerate() {
                let mut s = Scenario {
                    city: city.into(),
                    graph_hash: trips.graph_hash.clone(),
                    mode,
                    settings: AcoSettings::default(),
                    changes: vec![],
                };
                let solve = |s: &Scenario, a| run(&g, s, &[a], &|| true).unwrap().results.remove(0);
                let best = solve(&s, exact).cost_s.unwrap();
                for seed in 1..=SEEDS {
                    s.settings.seed = seed;
                    let clock = Instant::now();
                    let ants = solve(&s, Algorithm::AntsWarm);
                    times.push(clock.elapsed().as_secs_f64() * 1000.0);
                    let cost =
                        ants.cost_s.unwrap_or_else(|| panic!("{city} {name} {i}: no result"));
                    assert!(cost >= best - 1e-6, "{city} {name} {i}: better than possible");
                    gaps.push((cost / best - 1.0).max(0.0));
                }
            }
            gaps.sort_by(f64::total_cmp);
            times.sort_by(f64::total_cmp);
            let exact_share = gaps.iter().filter(|g| **g < 1e-9).count() * 100 / gaps.len();
            println!(
                "| {city} | {name} | {:.1}% | {:.1}% | {:.1}% | {exact_share}% of runs | {:.0} | {:.0} |",
                at(&gaps, 0.5) * 100.0, at(&gaps, 0.95) * 100.0, at(&gaps, 1.0) * 100.0,
                at(&times, 0.5), at(&times, 1.0),
            );
            if at(&gaps, 0.5) > MAX_MEDIAN_GAP {
                misses.push(format!("{city} {name}"));
            }
        }
    }
    assert!(misses.is_empty(), "over the limit: {misses:?}");
}
