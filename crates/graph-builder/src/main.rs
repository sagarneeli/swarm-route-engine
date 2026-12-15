//! graph-builder --city <id> --pbf <path> --out <dir> [--cities <path>]

use std::collections::BTreeSet;
use std::error::Error;
use std::path::{Path, PathBuf};

use engine::Graph;
use graph_builder::{build, inside, RawMap, Way};
use osmpbf::{BlobDecode, BlobReader, Element};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Deserialize)]
struct City {
    id: String,
    name: String,
    /// West, south, east, north.
    bbox: [f64; 4],
    center: [f64; 2],
    /// Cuts the box down further where a rectangle would include a neighbor.
    outline: Option<Vec<[f64; 2]>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Manifest<'a> {
    city: &'a str,
    name: &'a str,
    bbox: [f64; 4],
    center: [f64; 2],
    extract_date: String,
    nodes: usize,
    edges: usize,
    sha256: String,
}

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |name: &str| {
        args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).map(String::as_str)
    };
    let usage = "usage: graph-builder --city <id> --pbf <path> --out <dir> [--cities <path>]";
    let (id, pbf, out) = match (arg("--city"), arg("--pbf"), arg("--out")) {
        (Some(id), Some(pbf), Some(out)) => (id, Path::new(pbf), PathBuf::from(out)),
        _ => return Err(usage.into()),
    };
    let cities: Vec<City> =
        serde_json::from_slice(&std::fs::read(arg("--cities").unwrap_or("data/cities.json"))?)?;
    let city = cities.iter().find(|c| c.id == id).ok_or_else(|| format!("unknown city {id}"))?;

    let (map, extract_date) = read(pbf, city)?;
    let graph = Graph::from_parts(build(&map))?;
    let bytes = graph.to_bytes();
    let manifest = Manifest {
        city: &city.id,
        name: &city.name,
        bbox: city.bbox,
        center: city.center,
        extract_date,
        nodes: graph.node_count(),
        edges: graph.edge_count(),
        sha256: Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect(),
    };
    std::fs::create_dir_all(&out)?;
    std::fs::write(out.join(format!("{id}.graph")), &bytes)?;
    let json = serde_json::to_string_pretty(&manifest)? + "\n";
    std::fs::write(out.join(format!("{id}.json")), &json)?;
    print!("{json}");
    Ok(())
}

/// Reads one pass. Geofabrik files list every node before the first way.
fn read(path: &Path, city: &City) -> Result<(RawMap, String), Box<dyn Error>> {
    let [west, south, east, north] = city.bbox;
    let mut map = RawMap::default();
    let mut date = None;
    let add_node = |map: &mut RawMap, id, lon: f64, lat: f64| {
        if (west..=east).contains(&lon)
            && (south..=north).contains(&lat)
            && city.outline.as_ref().is_none_or(|o| inside(o, [lon, lat]))
        {
            map.nodes.insert(id, [lon, lat]);
        }
    };
    for blob in BlobReader::from_path(path)? {
        match blob?.decode()? {
            BlobDecode::OsmHeader(h) => {
                date = h.osmosis_replication_timestamp().map(date_from_unix);
            }
            BlobDecode::OsmData(block) => block.for_each_element(|element| match element {
                Element::Node(n) => add_node(&mut map, n.id(), n.lon(), n.lat()),
                Element::DenseNode(n) => add_node(&mut map, n.id(), n.lon(), n.lat()),
                Element::Way(w) => {
                    let way = Way {
                        nodes: w.refs().collect(),
                        tags: w.tags().map(|(k, v)| (k.to_owned(), v.to_owned())).collect(),
                    };
                    if way.is_drivable() && way.nodes.iter().any(|id| map.nodes.contains_key(id)) {
                        map.ways.push(way);
                    }
                }
                Element::Relation(_) => {}
            }),
            BlobDecode::Unknown(_) => {}
        }
    }
    let used: BTreeSet<i64> = map.ways.iter().flat_map(|w| &w.nodes).copied().collect();
    map.nodes.retain(|id, _| used.contains(id));
    Ok((map, date.ok_or("the map file does not state its date")?))
}

/// Civil date from Unix seconds, after Howard Hinnant's algorithm.
fn date_from_unix(seconds: i64) -> String {
    let z = seconds.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (day, month) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

#[cfg(test)]
mod tests {
    use super::date_from_unix;

    #[test]
    fn dates_from_unix_time() {
        assert_eq!(date_from_unix(0), "1970-01-01");
        assert_eq!(date_from_unix(951_782_400), "2000-02-29");
        assert_eq!(date_from_unix(1_767_225_599), "2025-12-31");
    }
}
