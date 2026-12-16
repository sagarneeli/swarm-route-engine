use std::collections::BTreeMap;
use std::ops::Range;

use sha2::{Digest, Sha256};

pub type NodeId = u32;
pub type EdgeId = u32;

const MAGIC: &[u8; 4] = b"SWRG";
const VERSION: u32 = 1;
const NONE: u32 = u32::MAX;
const EARTH_RADIUS_M: f64 = 6_371_008.8;

pub struct GraphParts {
    /// Longitude, latitude.
    pub nodes: Vec<[f64; 2]>,
    pub edges: Vec<EdgeParts>,
}

pub struct EdgeParts {
    pub tail: NodeId,
    pub head: NodeId,
    pub time_s: f64,
    pub street: Option<String>,
    /// Longitude, latitude, from tail to head.
    pub shape: Vec<[f32; 2]>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum GraphError {
    NotAGraph,
    UnsupportedVersion(u32),
    Damaged(&'static str),
}

impl std::fmt::Display for GraphError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotAGraph => write!(f, "not a road graph file"),
            Self::UnsupportedVersion(v) => write!(f, "unsupported road graph version {v}"),
            Self::Damaged(what) => write!(f, "damaged road graph: {what}"),
        }
    }
}

impl std::error::Error for GraphError {}

/// A directed road network. Roads leaving a node are stored together.
#[derive(Debug, Clone)]
pub struct Graph {
    nodes: Vec<[f64; 2]>,
    first_out: Vec<u32>,
    head: Vec<NodeId>,
    time_s: Vec<f64>,
    street: Vec<u32>,
    streets: Vec<String>,
    first_shape: Vec<u32>,
    shapes: Vec<[f32; 2]>,
    reverse: Vec<u32>,
    max_speed_mps: f64,
    hash: String,
}

impl Graph {
    pub fn from_parts(parts: GraphParts) -> Result<Graph, GraphError> {
        let GraphParts { nodes, mut edges } = parts;
        if nodes.len() >= NONE as usize || edges.len() >= NONE as usize {
            return Err(GraphError::Damaged("too large"));
        }
        if edges.iter().any(|e| e.tail as usize >= nodes.len()) {
            return Err(GraphError::Damaged("road starts at an unknown node"));
        }
        edges.sort_by_key(|e| e.tail);

        let mut first_out = vec![0u32; nodes.len() + 1];
        for e in &edges {
            first_out[e.tail as usize + 1] += 1;
        }
        for i in 1..first_out.len() {
            first_out[i] += first_out[i - 1];
        }

        let mut ids = BTreeMap::new();
        for name in edges.iter().filter_map(|e| e.street.as_deref()) {
            ids.insert(name.to_owned(), 0);
        }
        for (i, id) in ids.values_mut().enumerate() {
            *id = i as u32;
        }

        let mut first_shape = vec![0u32];
        let mut shapes = Vec::new();
        for e in &edges {
            shapes.extend_from_slice(&e.shape);
            first_shape.push(shapes.len() as u32);
        }
        Self::build(
            nodes,
            first_out,
            edges.iter().map(|e| e.head).collect(),
            edges.iter().map(|e| e.time_s).collect(),
            edges.iter().map(|e| e.street.as_ref().map_or(NONE, |s| ids[s])).collect(),
            ids.into_keys().collect(),
            first_shape,
            shapes,
        )
    }

    /// Validates every index and derives reverse roads and top speed.
    #[allow(clippy::too_many_arguments)]
    fn build(
        nodes: Vec<[f64; 2]>,
        first_out: Vec<u32>,
        head: Vec<NodeId>,
        time_s: Vec<f64>,
        street: Vec<u32>,
        streets: Vec<String>,
        first_shape: Vec<u32>,
        shapes: Vec<[f32; 2]>,
    ) -> Result<Graph, GraphError> {
        let check = |ok: bool, what| {
            if ok {
                Ok(())
            } else {
                Err(GraphError::Damaged(what))
            }
        };
        let offsets_ok = |offsets: &[u32], items: usize| {
            offsets.first() == Some(&0)
                && offsets.last().map(|&n| n as usize) == Some(items)
                && offsets.windows(2).all(|w| w[0] <= w[1])
        };
        check(
            nodes.iter().all(|[lon, lat]| lon.abs() <= 180.0 && lat.abs() <= 90.0),
            "node position",
        )?;
        check(offsets_ok(&first_out, head.len()), "road index")?;
        check(head.iter().all(|&h| (h as usize) < nodes.len()), "road ends at an unknown node")?;
        check(time_s.iter().all(|t| t.is_finite() && *t > 0.0), "travel time")?;
        check(street.iter().all(|&s| s == NONE || (s as usize) < streets.len()), "street name")?;
        check(offsets_ok(&first_shape, shapes.len()), "shape index")?;
        check(shapes.iter().flatten().all(|v| v.is_finite()), "shape point")?;

        let mut g = Graph {
            reverse: vec![NONE; head.len()],
            max_speed_mps: 0.0,
            hash: String::new(),
            nodes,
            first_out,
            head,
            time_s,
            street,
            streets,
            first_shape,
            shapes,
        };
        for tail in 0..g.nodes.len() as NodeId {
            for e in g.out_edges(tail) {
                let head = g.head(e);
                let speed = g.distance_m(tail, head) / g.base_time_s(e);
                g.max_speed_mps = g.max_speed_mps.max(speed);
                let back = g.out_edges(head).find(|&r| {
                    r != e
                        && g.head(r) == tail
                        && g.street[r as usize] == g.street[e as usize]
                        && g.shape(r).iter().eq(g.shape(e).iter().rev())
                });
                g.reverse[e as usize] = back.unwrap_or(NONE);
            }
        }
        // Rounding must not push the estimate above a real travel time.
        g.max_speed_mps *= 1.0 + 1e-9;
        g.hash = Sha256::digest(g.to_bytes()).iter().map(|b| format!("{b:02x}")).collect();
        Ok(g)
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<Graph, GraphError> {
        let mut r = Reader(bytes);
        if r.take(4).map_err(|_| GraphError::NotAGraph)? != MAGIC {
            return Err(GraphError::NotAGraph);
        }
        let version = r.u32()?;
        if version != VERSION {
            return Err(GraphError::UnsupportedVersion(version));
        }
        let [nodes, edges, streets, shapes] = [r.u32()?, r.u32()?, r.u32()?, r.u32()?];
        let one_more = |n: u32| n.checked_add(1).ok_or(GraphError::Damaged("count"));
        let g = Self::build(
            r.list(nodes, |b: [u8; 16]| [f64_at(&b, 0), f64_at(&b, 8)])?,
            r.list(one_more(nodes)?, u32::from_le_bytes)?,
            r.list(edges, u32::from_le_bytes)?,
            r.list(edges, f64::from_le_bytes)?,
            r.list(edges, u32::from_le_bytes)?,
            r.strings(streets)?,
            r.list(one_more(edges)?, u32::from_le_bytes)?,
            r.list(shapes, |b: [u8; 8]| {
                [
                    f32::from_le_bytes([b[0], b[1], b[2], b[3]]),
                    f32::from_le_bytes([b[4], b[5], b[6], b[7]]),
                ]
            })?,
        )?;
        if r.0.is_empty() {
            Ok(g)
        } else {
            Err(GraphError::Damaged("extra data"))
        }
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = MAGIC.to_vec();
        let u32s = |out: &mut Vec<u8>, values: &[u32]| {
            values.iter().for_each(|v| out.extend(v.to_le_bytes()));
        };
        let counts = [self.nodes.len(), self.head.len(), self.streets.len(), self.shapes.len()];
        u32s(&mut out, &[VERSION]);
        u32s(&mut out, &counts.map(|n| n as u32));
        self.nodes.iter().flatten().for_each(|v| out.extend(v.to_le_bytes()));
        u32s(&mut out, &self.first_out);
        u32s(&mut out, &self.head);
        self.time_s.iter().for_each(|v| out.extend(v.to_le_bytes()));
        u32s(&mut out, &self.street);
        for s in &self.streets {
            u32s(&mut out, &[s.len() as u32]);
            out.extend(s.as_bytes());
        }
        u32s(&mut out, &self.first_shape);
        self.shapes.iter().flatten().for_each(|v| out.extend(v.to_le_bytes()));
        out
    }

    /// SHA-256 of the graph file, in hex.
    pub fn hash(&self) -> &str {
        &self.hash
    }

    pub fn node_count(&self) -> usize {
        self.nodes.len()
    }

    pub fn edge_count(&self) -> usize {
        self.head.len()
    }

    /// Longitude, latitude.
    pub fn position(&self, n: NodeId) -> [f64; 2] {
        self.nodes[n as usize]
    }

    pub fn out_edges(&self, n: NodeId) -> Range<EdgeId> {
        self.first_out[n as usize]..self.first_out[n as usize + 1]
    }

    pub fn tail(&self, e: EdgeId) -> NodeId {
        self.first_out.partition_point(|&first| first <= e) as NodeId - 1
    }

    pub fn head(&self, e: EdgeId) -> NodeId {
        self.head[e as usize]
    }

    pub fn base_time_s(&self, e: EdgeId) -> f64 {
        self.time_s[e as usize]
    }

    /// The same road in the other direction, if it is two-way.
    pub fn reverse(&self, e: EdgeId) -> Option<EdgeId> {
        Some(self.reverse[e as usize]).filter(|&r| r != NONE)
    }

    pub fn street(&self, e: EdgeId) -> Option<&str> {
        self.streets.get(self.street[e as usize] as usize).map(String::as_str)
    }

    pub fn shape(&self, e: EdgeId) -> &[[f32; 2]] {
        let i = e as usize;
        &self.shapes[self.first_shape[i] as usize..self.first_shape[i + 1] as usize]
    }

    /// A lower bound on travel time: straight line at the network's top speed.
    pub fn optimistic_time_s(&self, a: NodeId, b: NodeId) -> f64 {
        if a == b || self.max_speed_mps == 0.0 {
            return 0.0;
        }
        self.distance_m(a, b) / self.max_speed_mps
    }

    /// The nearer end of the closest road within `max_m` meters.
    /// Roads whose ends are both more than twice that far away do not count,
    /// because using them would move the point across town.
    // ponytail: linear scan over every road per click, add a grid if it ever runs per frame
    pub fn nearest(&self, lon: f64, lat: f64, max_m: f64) -> Option<NodeId> {
        let meters = EARTH_RADIUS_M.to_radians();
        let squeeze = libm::cos(lat.to_radians());
        // The area is small, so a flat map around the click is accurate enough.
        let flat = |[x, y]: [f64; 2]| [(x - lon) * meters * squeeze, (y - lat) * meters];
        let nearer_end = |e| {
            let away = |n| (haversine_m(self.position(n), [lon, lat]), n);
            let (tail, head) = (away(self.tail(e)), away(self.head(e)));
            if tail.0 <= head.0 {
                tail
            } else {
                head
            }
        };
        (0..self.edge_count() as EdgeId)
            .map(|e| {
                let mut a = flat(self.position(self.tail(e)));
                let shape = self.shape(e).iter().map(|&[x, y]| [x.into(), y.into()]);
                let mut closest = f64::INFINITY;
                for b in shape.chain([self.position(self.head(e))]).map(flat) {
                    closest = closest.min(from_origin(a, b));
                    a = b;
                }
                (closest, e)
            })
            .filter(|(d, _)| *d <= max_m)
            .map(|(d, e)| (d, nearer_end(e)))
            .filter(|(_, (away, _))| *away <= 2.0 * max_m)
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .map(|(_, (_, node))| node)
    }

    fn distance_m(&self, a: NodeId, b: NodeId) -> f64 {
        haversine_m(self.position(a), self.position(b))
    }
}

/// Distance from [0, 0] to the line between two points.
fn from_origin(a: [f64; 2], b: [f64; 2]) -> f64 {
    let d = [b[0] - a[0], b[1] - a[1]];
    let length = d[0] * d[0] + d[1] * d[1];
    let along = if length > 0.0 { -(a[0] * d[0] + a[1] * d[1]) / length } else { 0.0 };
    let t = along.clamp(0.0, 1.0);
    libm::hypot(a[0] + t * d[0], a[1] + t * d[1])
}

/// Uses `libm` so browser and server agree to the last bit.
pub fn haversine_m([lon1, lat1]: [f64; 2], [lon2, lat2]: [f64; 2]) -> f64 {
    let s_lat = libm::sin((lat2 - lat1).to_radians() / 2.0);
    let s_lon = libm::sin((lon2 - lon1).to_radians() / 2.0);
    let cos = libm::cos(lat1.to_radians()) * libm::cos(lat2.to_radians());
    let h = s_lat * s_lat + cos * s_lon * s_lon;
    2.0 * EARTH_RADIUS_M * libm::asin(h.sqrt().min(1.0))
}

fn f64_at(b: &[u8; 16], at: usize) -> f64 {
    f64::from_le_bytes(std::array::from_fn(|i| b[at + i]))
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], GraphError> {
        if n > self.0.len() {
            return Err(GraphError::Damaged("unexpected end"));
        }
        let (head, rest) = self.0.split_at(n);
        self.0 = rest;
        Ok(head)
    }

    fn u32(&mut self) -> Result<u32, GraphError> {
        let b = self.take(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }

    /// Checks the length against the remaining bytes before allocating.
    fn list<const N: usize, T>(
        &mut self,
        count: u32,
        read: impl Fn([u8; N]) -> T,
    ) -> Result<Vec<T>, GraphError> {
        let len = (count as usize).checked_mul(N).ok_or(GraphError::Damaged("count"))?;
        let bytes = self.take(len)?;
        Ok(bytes.as_chunks::<N>().0.iter().map(|c| read(*c)).collect())
    }

    fn strings(&mut self, count: u32) -> Result<Vec<String>, GraphError> {
        let mut out = Vec::new();
        for _ in 0..count {
            let len = self.u32()? as usize;
            let text = std::str::from_utf8(self.take(len)?)
                .map_err(|_| GraphError::Damaged("street name text"))?;
            out.push(text.to_owned());
        }
        Ok(out)
    }
}
