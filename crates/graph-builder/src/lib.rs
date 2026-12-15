//! Turns OpenStreetMap data into a compact road graph.

use std::collections::{BTreeMap, BTreeSet};

use engine::{haversine_m, EdgeParts, GraphParts};

/// Whether a point lies in an outline, by counting the sides a ray crosses.
pub fn inside(outline: &[[f64; 2]], [x, y]: [f64; 2]) -> bool {
    let sides = outline.iter().zip(outline.iter().cycle().skip(1));
    let crossed = sides.filter(|([x1, y1], [x2, y2])| {
        (*y1 > y) != (*y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1
    });
    crossed.count() % 2 == 1
}

/// OpenStreetMap data already limited to one city's box.
#[derive(Default)]
pub struct RawMap {
    /// Longitude, latitude by OpenStreetMap node ID.
    pub nodes: BTreeMap<i64, [f64; 2]>,
    pub ways: Vec<Way>,
}

pub struct Way {
    pub nodes: Vec<i64>,
    pub tags: BTreeMap<String, String>,
}

impl Way {
    fn tag(&self, key: &str) -> Option<&str> {
        self.tags.get(key).map(String::as_str)
    }

    pub fn is_drivable(&self) -> bool {
        // The tag that is most specific to cars wins.
        let access =
            ["motorcar", "motor_vehicle", "vehicle", "access"].iter().find_map(|k| self.tag(k));
        self.default_kmh().is_some()
            && !matches!(access, Some("no" | "private"))
            && self.tag("oneway") != Some("reversible")
    }

    fn default_kmh(&self) -> Option<f64> {
        Some(match self.tag("highway")? {
            "motorway" => 90.0,
            "trunk" => 70.0,
            "primary" => 50.0,
            "secondary" => 45.0,
            "motorway_link" | "trunk_link" | "primary_link" | "secondary_link"
            | "tertiary_link" | "tertiary" => 40.0,
            "unclassified" => 35.0,
            "residential" => 30.0,
            "living_street" => 10.0,
            _ => return None,
        })
    }

    fn meters_per_second(&self) -> Option<f64> {
        let tagged = self.tag("maxspeed").and_then(|text| {
            let (number, factor) = match text.strip_suffix("mph") {
                Some(n) => (n, 1.609344),
                None => (text, 1.0),
            };
            number.trim().parse::<f64>().ok().map(|n| n * factor)
        });
        let kmh = tagged.filter(|k| (5.0..=150.0).contains(k)).or(self.default_kmh())?;
        Some(kmh / 3.6)
    }

    /// Whether traffic may follow the node order, and go against it.
    fn directions(&self) -> (bool, bool) {
        match self.tag("oneway") {
            Some("yes" | "true" | "1") => (true, false),
            Some("-1" | "reverse") => (false, true),
            Some("no" | "false" | "0") => (true, true),
            _ if self.tag("junction") == Some("roundabout")
                || self.tag("highway") == Some("motorway") =>
            {
                (true, false)
            }
            _ => (true, true),
        }
    }
}

struct Segment<'a> {
    tail: usize,
    head: usize,
    time_s: f64,
    street: Option<&'a str>,
}

/// Keeps the largest area where every point can reach every other, then merges
/// points that only give a road its shape.
pub fn build(map: &RawMap) -> GraphParts {
    let positions: Vec<[f64; 2]> = map.nodes.values().copied().collect();
    let index: BTreeMap<i64, usize> =
        map.nodes.keys().enumerate().map(|(i, &id)| (id, i)).collect();

    let segments = segments(map, &index, &positions);
    let keep = largest_strong_part(positions.len(), &segments);
    let segments: Vec<_> = segments.into_iter().filter(|s| keep[s.tail] && keep[s.head]).collect();
    merge_shape_points(&positions, &segments)
}

fn segments<'a>(
    map: &'a RawMap,
    index: &BTreeMap<i64, usize>,
    positions: &[[f64; 2]],
) -> Vec<Segment<'a>> {
    let mut out = Vec::new();
    for way in map.ways.iter().filter(|w| w.is_drivable()) {
        let Some(speed) = way.meters_per_second() else {
            continue;
        };
        let (forward, backward) = way.directions();
        for pair in way.nodes.windows(2) {
            let (Some(&a), Some(&b)) = (index.get(&pair[0]), index.get(&pair[1])) else {
                continue;
            };
            let time_s = haversine_m(positions[a], positions[b]) / speed;
            if time_s <= 0.0 {
                continue;
            }
            let street = way.tag("name");
            if forward {
                out.push(Segment { tail: a, head: b, time_s, street });
            }
            if backward {
                out.push(Segment { tail: b, head: a, time_s, street });
            }
        }
    }
    out
}

/// Kosaraju's algorithm with explicit stacks, since real streets overflow recursion.
fn largest_strong_part(n: usize, segments: &[Segment]) -> Vec<bool> {
    let (mut out, mut into) = (vec![Vec::new(); n], vec![Vec::new(); n]);
    for s in segments {
        out[s.tail].push(s.head);
        into[s.head].push(s.tail);
    }
    let mut seen = vec![false; n];
    let mut finished = Vec::with_capacity(n);
    for start in 0..n {
        if std::mem::replace(&mut seen[start], true) {
            continue;
        }
        let mut stack = vec![(start, 0)];
        while let Some((node, next)) = stack.last_mut() {
            if let Some(&to) = out[*node].get(*next) {
                *next += 1;
                if !std::mem::replace(&mut seen[to], true) {
                    stack.push((to, 0));
                }
            } else {
                finished.push(*node);
                stack.pop();
            }
        }
    }
    let mut part = vec![usize::MAX; n];
    let mut best = (0, usize::MAX);
    for &start in finished.iter().rev() {
        if part[start] != usize::MAX {
            continue;
        }
        part[start] = start;
        let (mut size, mut stack) = (0, vec![start]);
        while let Some(node) = stack.pop() {
            size += 1;
            for &from in &into[node] {
                if part[from] == usize::MAX {
                    part[from] = start;
                    stack.push(from);
                }
            }
        }
        if size > best.0 {
            best = (size, start);
        }
    }
    part.into_iter().map(|p| p == best.1).collect()
}

fn merge_shape_points(positions: &[[f64; 2]], segments: &[Segment]) -> GraphParts {
    let (mut out, mut into) =
        (vec![Vec::new(); positions.len()], vec![Vec::new(); positions.len()]);
    for s in segments {
        out[s.tail].push(s);
        into[s.head].push(s);
    }
    let passes_through = |v: usize| {
        let neighbors: BTreeSet<usize> =
            out[v].iter().map(|s| s.head).chain(into[v].iter().map(|s| s.tail)).collect();
        let streets: BTreeSet<_> = out[v].iter().chain(&into[v]).map(|s| s.street).collect();
        let roads = (out[v].len(), into[v].len());
        neighbors.len() == 2
            && streets.len() == 1
            && match roads {
                (1, 1) => out[v][0].head != into[v][0].tail,
                (2, 2) => out[v][0].head != out[v][1].head && into[v][0].tail != into[v][1].tail,
                _ => false,
            }
    };
    let merged: Vec<bool> = (0..positions.len()).map(passes_through).collect();

    let mut ids = BTreeMap::new();
    for v in 0..positions.len() {
        if !merged[v] && !(out[v].is_empty() && into[v].is_empty()) {
            ids.insert(v, ids.len() as u32);
        }
    }
    let point = |v: usize| positions[v].map(|x| x as f32);
    let mut edges = Vec::new();
    for (&start, &tail) in &ids {
        for first in &out[start] {
            let mut segment = *first;
            let mut time_s = segment.time_s;
            let mut shape = vec![point(start), point(segment.head)];
            while merged[segment.head] {
                let (came_from, at) = (segment.tail, segment.head);
                segment = out[at].iter().find(|s| s.head != came_from).expect("checked above");
                time_s += segment.time_s;
                shape.push(point(segment.head));
            }
            // A loop back to the same junction can never be part of a shortest route.
            if segment.head != start {
                edges.push(EdgeParts {
                    tail,
                    head: ids[&segment.head],
                    time_s,
                    street: first.street.map(str::to_owned),
                    shape,
                });
            }
        }
    }
    GraphParts { nodes: ids.keys().map(|&v| positions[v]).collect(), edges }
}
