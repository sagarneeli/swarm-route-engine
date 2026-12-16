mod common;

use engine::{Change, CostView, EdgeParts, Effect, EngineError, Graph, GraphParts};

/// About 100 m of latitude.
const M100: f64 = 0.0009;

fn edge(tail: u32, head: u32, time_s: f64, street: Option<&str>, shape: &[[f32; 2]]) -> EdgeParts {
    EdgeParts { tail, head, time_s, street: street.map(str::to_owned), shape: shape.to_vec() }
}

/// 0 <-> 1 -> 2 -> 0, listed out of tail order on purpose.
fn parts() -> GraphParts {
    let nodes = vec![[-71.0, 42.0], [-71.0, 42.0 + M100], [-71.001, 42.0 + M100]];
    let p = |i: usize| [nodes[i][0] as f32, nodes[i][1] as f32];
    let mid = [-71.0002, 42.0004];
    GraphParts {
        edges: vec![
            edge(2, 0, 30.0, None, &[p(2), p(0)]),
            edge(0, 1, 10.0, Some("Main Street"), &[p(0), mid, p(1)]),
            edge(1, 0, 10.0, Some("Main Street"), &[p(1), mid, p(0)]),
            edge(1, 2, 12.0, Some("Çedar Way"), &[p(1), p(2)]),
        ],
        nodes,
    }
}

fn graph() -> Graph {
    Graph::from_parts(parts()).unwrap()
}

fn find(g: &Graph, tail: u32, head: u32) -> u32 {
    g.out_edges(tail).find(|&e| g.head(e) == head).unwrap()
}

#[test]
fn round_trip_preserves_graph() {
    let a = graph();
    let b = Graph::from_bytes(&a.to_bytes()).unwrap();
    assert_eq!((b.node_count(), b.edge_count()), (3, 4));
    assert_eq!(a.to_bytes(), b.to_bytes());
    for n in 0..3 {
        assert_eq!(a.out_edges(n), b.out_edges(n));
        assert_eq!(a.position(n), b.position(n));
    }
    for e in 0..4 {
        assert_eq!(a.head(e), b.head(e));
        assert_eq!(a.base_time_s(e), b.base_time_s(e));
        assert_eq!(a.reverse(e), b.reverse(e));
        assert_eq!(a.street(e), b.street(e));
        assert_eq!(a.shape(e), b.shape(e));
    }
    assert_eq!(b.street(find(&b, 1, 2)), Some("Çedar Way"));
    assert_eq!(b.street(find(&b, 2, 0)), None);
    assert_eq!(b.shape(find(&b, 0, 1)).len(), 3);
}

#[test]
fn reverse_pairs_only_two_way_roads() {
    let g = graph();
    let (out, back) = (find(&g, 0, 1), find(&g, 1, 0));
    assert_eq!(g.reverse(out), Some(back));
    assert_eq!(g.reverse(back), Some(out));
    assert_eq!(g.reverse(find(&g, 1, 2)), None);
}

#[test]
fn corrupt_bytes_return_error() {
    let good = graph().to_bytes();
    for len in 0..good.len() {
        assert!(Graph::from_bytes(&good[..len]).is_err(), "truncated at {len}");
    }
    let mut longer = good.clone();
    longer.push(0);
    assert!(Graph::from_bytes(&longer).is_err(), "trailing byte");
    // Any single damaged byte may or may not be detectable, but must never panic.
    for i in 0..good.len() {
        for value in [0x00, 0x7f, 0xff] {
            let mut bad = good.clone();
            bad[i] = value;
            let _ = Graph::from_bytes(&bad);
        }
    }
}

#[test]
fn invalid_parts_return_error() {
    let mut p = parts();
    p.edges[0].head = 3;
    assert!(Graph::from_parts(p).is_err());
    for time in [0.0, -1.0, f64::NAN, f64::INFINITY] {
        let mut p = parts();
        p.edges[0].time_s = time;
        assert!(Graph::from_parts(p).is_err(), "time {time}");
    }
    let mut p = parts();
    p.nodes[0][0] = f64::NAN;
    assert!(Graph::from_parts(p).is_err());
}

#[test]
fn optimistic_time_never_exceeds_edge_time() {
    let g = graph();
    for n in 0..3 {
        for e in g.out_edges(n) {
            assert!(g.optimistic_time_s(n, g.head(e)) <= g.base_time_s(e));
        }
        assert_eq!(g.optimistic_time_s(n, n), 0.0);
    }
    assert!(g.optimistic_time_s(0, 1) > 0.0);
}

#[test]
fn nearest_respects_limit() {
    let g = graph();
    assert_eq!(g.nearest(-71.0, 42.0 - M100, 250.0), Some(0));
    assert_eq!(g.nearest(-71.0, 42.0 - 10.0 * M100, 250.0), None);
    assert_eq!(g.nearest(f64::NAN, 42.0, 250.0), None);
}

#[test]
fn changes_apply_and_clear() {
    let g = graph();
    let mut c = CostView::new(&g);
    let e = find(&g, 0, 1);
    let mut set = |effect| {
        c.apply(&Change { iteration: 0, edge: e, effect }).unwrap();
        c.cost(e)
    };
    assert_eq!(set(Effect::Slowed(2.0)), Some(20.0));
    assert_eq!(set(Effect::Slowed(3.0)), Some(30.0), "slowdowns replace, not stack");
    assert_eq!(set(Effect::Blocked), None);
    assert_eq!(set(Effect::Cleared), Some(10.0));
}

#[test]
fn invalid_changes_rejected() {
    let g = graph();
    let mut c = CostView::new(&g);
    for ok in [1.5, 2.0, 3.0, 5.0] {
        assert!(c.apply(&Change { iteration: 0, edge: 0, effect: Effect::Slowed(ok) }).is_ok());
    }
    for bad in [0.5, 1.0, 4.0, -2.0, f64::NAN, f64::INFINITY] {
        let change = Change { iteration: 0, edge: 0, effect: Effect::Slowed(bad) };
        assert_eq!(c.apply(&change), Err(EngineError::InvalidSlowdown), "{bad}");
    }
    let change = Change { iteration: 0, edge: 4, effect: Effect::Blocked };
    assert_eq!(c.apply(&change), Err(EngineError::UnknownEdge(4)));
}

#[test]
fn a_click_in_the_middle_of_a_long_road_finds_its_nearer_end() {
    let m = 1.0 / 111_195.0;
    let g = common::small(&[(0.0, 0.0), (1000.0, 0.0)], &[(0, 1, 60.0), (1, 0, 60.0)]);
    assert_eq!(g.nearest(400.0 * m, 20.0 * m, 250.0), Some(0));
    assert_eq!(g.nearest(600.0 * m, 20.0 * m, 250.0), Some(1));
    assert_eq!(g.nearest(400.0 * m, 300.0 * m, 250.0), None);
}

#[test]
fn a_click_never_moves_a_point_across_town() {
    let m = 1.0 / 111_195.0;
    let long = [(0.0, 0.0), (3000.0, 0.0)];
    let g = common::small(&long, &[(0, 1, 60.0), (1, 0, 60.0)]);
    assert_eq!(g.nearest(1500.0 * m, 20.0 * m, 250.0), None, "both ends are 1.5 km away");

    // A street a little farther away than the long road, but with an end close by.
    let nodes = [long[0], long[1], (1500.0, 120.0), (1600.0, 120.0)];
    let g = common::small(&nodes, &[(0, 1, 60.0), (1, 0, 60.0), (2, 3, 9.0), (3, 2, 9.0)]);
    assert_eq!(g.nearest(1500.0 * m, 20.0 * m, 250.0), Some(2));
}
