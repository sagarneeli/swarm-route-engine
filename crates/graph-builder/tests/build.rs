use engine::{EdgeId, Graph, NodeId};
use graph_builder::{build, inside, RawMap, Way};

/// Node IDs and tags.
type TestWay<'a> = (&'a [i64], &'a [(&'a str, &'a str)]);

/// A 4 x 2 grid of points about 100 m apart, numbered 1 to 8 from the south-west.
fn map(ways: &[TestWay]) -> RawMap {
    let nodes = (1..=8)
        .map(|id| {
            let (col, row) = ((id - 1) % 4, (id - 1) / 4);
            (id, [-71.0 + col as f64 * 0.0012, 42.0 + row as f64 * 0.0009])
        })
        .collect();
    let ways = ways
        .iter()
        .map(|(refs, tags)| Way {
            nodes: refs.to_vec(),
            tags: tags.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
        })
        .collect();
    RawMap { nodes, ways }
}

const ROAD: (&str, &str) = ("highway", "residential");

fn graph(ways: &[TestWay]) -> Graph {
    Graph::from_parts(build(&map(ways))).unwrap()
}

fn edges(g: &Graph) -> Vec<(NodeId, EdgeId)> {
    (0..g.node_count() as NodeId).flat_map(|n| g.out_edges(n).map(move |e| (n, e))).collect()
}

#[test]
fn two_way_has_reverse() {
    let g = graph(&[(&[1, 2], &[ROAD])]);
    assert_eq!((g.node_count(), g.edge_count()), (2, 2));
    assert!(edges(&g).iter().all(|&(_, e)| g.reverse(e).is_some()));
}

#[test]
fn one_way_has_no_reverse() {
    // A one-way block with three distinct street names so no corner is merged.
    let g = graph(&[
        (&[1, 2], &[ROAD, ("oneway", "yes"), ("name", "A")]),
        (&[2, 6], &[ROAD, ("oneway", "yes"), ("name", "B")]),
        (&[1, 6], &[ROAD, ("oneway", "-1"), ("name", "C")]),
    ]);
    assert_eq!((g.node_count(), g.edge_count()), (3, 3));
    assert!(edges(&g).iter().all(|&(_, e)| g.reverse(e).is_none()));
}

#[test]
fn roundabout_is_one_way() {
    let g = graph(&[
        (&[1, 2, 6, 5, 1], &[ROAD, ("junction", "roundabout"), ("name", "R")]),
        (&[2, 3], &[ROAD, ("name", "A")]),
        (&[6, 7], &[ROAD, ("name", "B")]),
    ]);
    let round = edges(&g).into_iter().filter(|&(_, e)| g.street(e) == Some("R")).count();
    assert_eq!(round, 2, "one road each way round between the two exits");
}

#[test]
fn undrivable_ways_excluded() {
    let g = graph(&[
        (&[1, 2], &[ROAD]),
        (&[2, 3], &[("highway", "footway")]),
        (&[2, 6], &[("highway", "service")]),
        (&[2, 7], &[ROAD, ("access", "private")]),
        (&[1, 5], &[ROAD, ("motor_vehicle", "no")]),
        (&[1, 6], &[("building", "yes")]),
        (&[2, 5], &[ROAD, ("vehicle", "no"), ("name", "V")]),
        (&[1, 7], &[ROAD, ("motorcar", "no"), ("name", "M")]),
    ]);
    assert_eq!((g.node_count(), g.edge_count()), (2, 2));
}

#[test]
fn the_most_specific_access_tag_wins() {
    let g = graph(&[(&[1, 2], &[ROAD, ("access", "no"), ("motor_vehicle", "yes")])]);
    assert_eq!(g.edge_count(), 2);
}

#[test]
fn shape_points_merge() {
    let g = graph(&[(&[1, 2, 3, 4], &[ROAD, ("maxspeed", "36")])]);
    assert_eq!((g.node_count(), g.edge_count()), (2, 2));
    for (_, e) in edges(&g) {
        assert_eq!(g.shape(e).len(), 4);
        // Three segments of about 99.2 m at 10 m/s.
        assert!((g.base_time_s(e) - 29.75).abs() < 0.1, "{}", g.base_time_s(e));
    }
}

#[test]
fn merges_same_street_split_across_ways() {
    let split = |second| {
        graph(&[(&[1, 2], &[ROAD, ("name", "A")]), (&[2, 3], &[ROAD, ("name", second)])])
            .node_count()
    };
    assert_eq!(split("A"), 2);
    assert_eq!(split("B"), 3, "a name change keeps the junction");
}

#[test]
fn keeps_largest_strongly_connected_part() {
    let g = graph(&[
        (&[1, 2], &[ROAD, ("name", "A")]),
        (&[2, 3], &[ROAD, ("name", "B")]),
        (&[3, 4], &[ROAD, ("oneway", "yes"), ("name", "No way back")]),
        (&[5, 6], &[ROAD, ("name", "Island")]),
    ]);
    assert_eq!((g.node_count(), g.edge_count()), (3, 4));
    assert!(edges(&g).iter().all(|&(_, e)| matches!(g.street(e), Some("A" | "B"))));
}

#[test]
fn speeds_use_tag_then_class_default() {
    let time = |tags: &[(&str, &str)]| graph(&[(&[1, 2], tags)]).base_time_s(0);
    let metric = time(&[ROAD, ("maxspeed", "50")]);
    let mph = time(&[ROAD, ("maxspeed", "50 mph")]);
    assert!((metric / mph - 1.609344).abs() < 1e-9);
    let default = time(&[ROAD]);
    assert_eq!(default, time(&[ROAD, ("maxspeed", "signals")]));
    assert_eq!(default, time(&[ROAD, ("maxspeed", "0")]));
    assert!(default > time(&[("highway", "motorway"), ("oneway", "no")]));
}

#[test]
fn ways_leaving_the_area_are_cut() {
    // Node 99 was never loaded because it lies outside the city box.
    let g = graph(&[(&[1, 2, 99, 3, 4], &[ROAD]), (&[2, 3], &[ROAD])]);
    assert_eq!((g.node_count(), g.edge_count()), (2, 2));
}

#[test]
fn same_input_gives_same_bytes() {
    let ways: &[TestWay] = &[
        (&[1, 2, 3], &[ROAD, ("name", "A")]),
        (&[2, 6, 7], &[ROAD, ("name", "B")]),
        (&[3, 7], &[ROAD, ("name", "C")]),
    ];
    assert_eq!(graph(ways).to_bytes(), graph(ways).to_bytes());
}

#[test]
fn outline_decides_what_is_inside() {
    // An L shape: the notch at the top right is outside.
    let l = [[0.0, 0.0], [2.0, 0.0], [2.0, 1.0], [1.0, 1.0], [1.0, 2.0], [0.0, 2.0]];
    for point in [[0.5, 0.5], [1.5, 0.5], [0.5, 1.5]] {
        assert!(inside(&l, point), "{point:?}");
    }
    for point in [[1.5, 1.5], [-0.5, 0.5], [2.5, 0.5], [0.5, 2.5]] {
        assert!(!inside(&l, point), "{point:?}");
    }
}
