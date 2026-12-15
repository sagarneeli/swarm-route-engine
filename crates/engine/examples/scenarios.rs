//! Writes a city's fixed quality trips: `scenarios <city>`, run from the repository root.

use engine::{haversine_m, Graph, Rng};
use serde_json::json;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let city = std::env::args().nth(1).ok_or("usage: scenarios <city>")?;
    let g = Graph::from_bytes(&std::fs::read(format!("data/graphs/{city}.graph"))?)?;
    let mut rng = Rng::new(2027);
    let mut node = || rng.below(g.node_count() as u32);

    // Any pair 1 to 5 km apart counts. Hard ones stay in.
    let mut routes = Vec::new();
    while routes.len() < 20 {
        let (from, to) = (node(), node());
        if (1000.0..=5000.0).contains(&haversine_m(g.position(from), g.position(to))) {
            routes.push(json!({"type": "route", "from": from, "to": to}));
        }
    }
    let deliveries: Vec<_> = (0..20)
        .map(|i| {
            let stops: Vec<u32> = (0..5 + i % 8).map(|_| node()).collect();
            json!({"type": "deliveries", "start": node(), "stops": stops, "returnToStart": i % 2 == 0})
        })
        .collect();
    let out = json!({"graphHash": g.hash(), "routes": routes, "deliveries": deliveries});
    std::fs::create_dir_all("data/scenarios")?;
    std::fs::write(format!("data/scenarios/{city}.json"), serde_json::to_string(&out)? + "\n")?;
    Ok(())
}
