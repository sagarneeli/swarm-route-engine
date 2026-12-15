use std::cmp::Ordering;
use std::collections::BinaryHeap;

use crate::{CostView, EdgeId, Graph, NodeId};

const NO_EDGE: EdgeId = EdgeId::MAX;

#[derive(Debug, Clone, PartialEq)]
pub struct Route {
    pub edges: Vec<EdgeId>,
    pub cost_s: f64,
    /// Nodes expanded while searching.
    pub visited: u32,
}

/// Travel times between every pair of points. Unreachable pairs are infinite.
#[derive(Debug, Clone, PartialEq)]
pub struct Matrix {
    pub n: usize,
    pub cost_s: Vec<f64>,
}

pub fn dijkstra(g: &Graph, c: &CostView, from: NodeId, to: NodeId) -> Option<Route> {
    Search::run(g, c, from, Some(to), |_| 0.0).route(g, from, to)
}

pub fn astar(g: &Graph, c: &CostView, from: NodeId, to: NodeId) -> Option<Route> {
    Search::run(g, c, from, Some(to), |n| g.optimistic_time_s(n, to)).route(g, from, to)
}

pub fn travel_times(g: &Graph, c: &CostView, points: &[NodeId]) -> Matrix {
    let cost_s = points
        .iter()
        .flat_map(|&from| {
            let times = Search::run(g, c, from, None, |_| 0.0).cost_s;
            points.iter().map(move |&to| times[to as usize]).collect::<Vec<_>>()
        })
        .collect();
    Matrix { n: points.len(), cost_s }
}

/// The fastest roads between every pair of points, row by row like `Matrix`.
/// Unreachable pairs are empty.
pub fn legs(g: &Graph, c: &CostView, points: &[NodeId]) -> Vec<Vec<EdgeId>> {
    points
        .iter()
        .flat_map(|&from| {
            let search = Search::run(g, c, from, None, |_| 0.0);
            let leg = |&to| search.edges_to(g, from, to).unwrap_or_default();
            points.iter().map(leg).collect::<Vec<_>>()
        })
        .collect()
}

struct Search {
    cost_s: Vec<f64>,
    arrived_by: Vec<EdgeId>,
    visited: u32,
}

impl Search {
    /// Best-first search. `estimate` must never exceed the real remaining time.
    fn run(
        g: &Graph,
        c: &CostView,
        from: NodeId,
        to: Option<NodeId>,
        estimate: impl Fn(NodeId) -> f64,
    ) -> Self {
        let mut s = Self {
            cost_s: vec![f64::INFINITY; g.node_count()],
            arrived_by: vec![NO_EDGE; g.node_count()],
            visited: 0,
        };
        s.cost_s[from as usize] = 0.0;
        let mut queue = BinaryHeap::from([Entry { total: 0.0, cost: 0.0, node: from }]);
        while let Some(Entry { cost, node, .. }) = queue.pop() {
            if cost > s.cost_s[node as usize] {
                continue; // a better way here was found after this was queued
            }
            s.visited += 1;
            if Some(node) == to {
                break;
            }
            for e in g.out_edges(node) {
                let Some(time) = c.cost(e) else { continue };
                let (head, cost) = (g.head(e), cost + time);
                if cost < s.cost_s[head as usize] {
                    s.cost_s[head as usize] = cost;
                    s.arrived_by[head as usize] = e;
                    queue.push(Entry { total: cost + estimate(head), cost, node: head });
                }
            }
        }
        s
    }

    fn route(self, g: &Graph, from: NodeId, to: NodeId) -> Option<Route> {
        let edges = self.edges_to(g, from, to)?;
        Some(Route { edges, cost_s: self.cost_s[to as usize], visited: self.visited })
    }

    fn edges_to(&self, g: &Graph, from: NodeId, to: NodeId) -> Option<Vec<EdgeId>> {
        if !self.cost_s[to as usize].is_finite() {
            return None;
        }
        let mut edges = Vec::new();
        let mut at = to;
        while at != from {
            let e = self.arrived_by[at as usize];
            edges.push(e);
            at = g.tail(e);
        }
        edges.reverse();
        Some(edges)
    }
}

struct Entry {
    total: f64,
    cost: f64,
    node: NodeId,
}

/// Reversed so the heap returns the smallest total first, then the lowest node.
impl Ord for Entry {
    fn cmp(&self, other: &Self) -> Ordering {
        other.total.total_cmp(&self.total).then_with(|| other.node.cmp(&self.node))
    }
}

impl PartialOrd for Entry {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl PartialEq for Entry {
    fn eq(&self, other: &Self) -> bool {
        self.cmp(other) == Ordering::Equal
    }
}

impl Eq for Entry {}
