mod common;

use common::{assert_valid, block, boston, random_changes, random_node};
use engine::{astar, dijkstra, travel_times, CostView, Rng};

#[test]
fn astar_matches_dijkstra_and_visits_fewer() {
    let g = boston();
    let mut rng = Rng::new(7);
    let costs = random_changes(&g, &mut rng, 50);
    let (mut d_visits, mut a_visits, mut found) = (0u64, 0u64, 0);
    for _ in 0..500 {
        let (from, to) = (random_node(&g, &mut rng), random_node(&g, &mut rng));
        let (d, a) = (dijkstra(&g, &costs, from, to), astar(&g, &costs, from, to));
        assert_eq!(d.is_some(), a.is_some());
        let (Some(d), Some(a)) = (d, a) else { continue };
        assert!((d.cost_s - a.cost_s).abs() < 1e-6, "{from}->{to}: {} vs {}", d.cost_s, a.cost_s);
        assert_valid(&g, &costs, &d, from, to);
        assert_valid(&g, &costs, &a, from, to);
        d_visits += d.visited as u64;
        a_visits += a.visited as u64;
        found += 1;
    }
    assert!(found > 450, "only {found} routes found");
    assert!(a_visits < d_visits, "A* visited {a_visits}, Dijkstra {d_visits}");
}

#[test]
fn same_point_is_zero() {
    let g = boston();
    let costs = CostView::new(&g);
    for route in [dijkstra(&g, &costs, 5, 5), astar(&g, &costs, 5, 5)] {
        let route = route.unwrap();
        assert_eq!((route.cost_s, route.edges.len()), (0.0, 0));
    }
}

#[test]
fn blocked_destination_returns_none() {
    let g = boston();
    let mut costs = CostView::new(&g);
    for e in (0..g.edge_count() as u32).filter(|&e| g.head(e) == 5) {
        block(&mut costs, e);
    }
    assert!(dijkstra(&g, &costs, 100, 5).is_none());
    assert!(astar(&g, &costs, 100, 5).is_none());
    assert!(dijkstra(&g, &costs, 5, 100).is_some(), "leaving is still possible");
}

#[test]
fn matrix_matches_dijkstra() {
    let g = boston();
    let mut rng = Rng::new(11);
    let mut costs = random_changes(&g, &mut rng, 50);
    let mut points: Vec<u32> = (0..6).map(|_| random_node(&g, &mut rng)).collect();
    points.push(points[0]); // a repeated stop
    for e in (0..g.edge_count() as u32).filter(|&e| g.head(e) == points[3]) {
        block(&mut costs, e);
    }
    let m = travel_times(&g, &costs, &points);
    assert_eq!((m.n, m.cost_s.len()), (7, 49));
    let mut one_way_differences = 0;
    for i in 0..7 {
        for j in 0..7 {
            let expected =
                dijkstra(&g, &costs, points[i], points[j]).map_or(f64::INFINITY, |r| r.cost_s);
            let actual = m.cost_s[i * 7 + j];
            assert!(actual == expected || (actual - expected).abs() < 1e-6, "{i}->{j}");
            one_way_differences += usize::from((actual - m.cost_s[j * 7 + i]).abs() > 1.0);
        }
    }
    assert_eq!((m.cost_s[6], m.cost_s[0]), (0.0, 0.0));
    assert!(m.cost_s[3].is_infinite());
    assert!(one_way_differences > 0, "direction must matter");
}
