//! Prints street layout figures for each city. Run from the repository root.

use engine::Graph;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    println!(
        "| City | Junctions | Roads | One-way roads | Roads out per junction | Mean road time |"
    );
    println!("|---|---|---|---|---|---|");
    for city in ["boston", "manhattan", "san-francisco", "london", "bengaluru"] {
        let g = Graph::from_bytes(&std::fs::read(format!("data/graphs/{city}.graph"))?)?;
        let roads = g.edge_count() as f64;
        let one_way = (0..g.edge_count() as u32).filter(|&e| g.reverse(e).is_none()).count();
        let time: f64 = (0..g.edge_count() as u32).map(|e| g.base_time_s(e)).sum();
        println!(
            "| {city} | {} | {} | {:.0}% | {:.2} | {:.1} s |",
            g.node_count(),
            g.edge_count(),
            one_way as f64 / roads * 100.0,
            roads / g.node_count() as f64,
            time / roads
        );
    }
    Ok(())
}
