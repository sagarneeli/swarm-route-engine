#![allow(dead_code)]

use engine::{Change, CostView, EdgeId, EdgeParts, Effect, Graph, GraphParts, NodeId, Rng, Route};

pub fn boston() -> Graph {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../data/graphs/boston.graph");
    Graph::from_bytes(&std::fs::read(path).unwrap()).unwrap()
}

pub fn random_node(g: &Graph, rng: &mut Rng) -> NodeId {
    rng.below(g.node_count() as u32)
}

/// Applies a random mix of blocks and slowdowns.
pub fn random_changes(g: &Graph, rng: &mut Rng, count: usize) -> CostView {
    let mut costs = CostView::new(g);
    for _ in 0..count {
        let effect = match rng.below(5) {
            0 => Effect::Blocked,
            i => Effect::Slowed([1.5, 2.0, 3.0, 5.0][i as usize - 1]),
        };
        let edge = rng.below(g.edge_count() as u32);
        costs.apply(&Change { iteration: 0, edge, effect }).unwrap();
    }
    costs
}

pub fn block(costs: &mut CostView, edge: EdgeId) {
    costs.apply(&Change { iteration: 0, edge, effect: Effect::Blocked }).unwrap();
}

/// Checks that a route is connected, open and priced correctly.
pub fn assert_valid(g: &Graph, c: &CostView, r: &Route, from: NodeId, to: NodeId) {
    let mut at = from;
    let mut cost = 0.0;
    for &e in &r.edges {
        assert!(g.out_edges(at).contains(&e), "road {e} does not leave node {at}");
        cost += c.cost(e).expect("route uses a blocked road");
        at = g.head(e);
    }
    assert_eq!(at, to);
    assert!((cost - r.cost_s).abs() < 1e-6, "stated {} but costs {cost}", r.cost_s);
}

/// Nodes are (east, north) in meters. Roads are one-way: tail, head, seconds.
pub fn small(nodes: &[(f64, f64)], roads: &[(u32, u32, f64)]) -> Graph {
    Graph::from_parts(GraphParts {
        nodes: nodes.iter().map(|(x, y)| [x / 111_195.0, y / 111_195.0]).collect(),
        edges: roads
            .iter()
            .map(|&(tail, head, time_s)| EdgeParts {
                tail,
                head,
                time_s,
                street: None,
                shape: vec![],
            })
            .collect(),
    })
    .unwrap()
}
