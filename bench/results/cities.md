# Does street layout change how well ants do?

Measured 2026-12-15 on an Apple M1 (8 GB), native release build, graph extracts dated 2026-12-14.
Every city uses the same settings, tuned only on Boston.

## Quality

| City | Trip | Median gap | p95 gap | Worst gap | Exact best found | Median ms | Slowest ms |
|---|---|---|---|---|---|---|---|
| boston | Single route | 0.0% | 7.3% | 13.6% | 53% of runs | 68 | 131 |
| boston | Deliveries | 0.0% | 0.9% | 2.0% | 87% of runs | 7 | 11 |
| manhattan | Single route | 0.0% | 13.9% | 28.0% | 66% of runs | 28 | 138 |
| manhattan | Deliveries | 0.0% | 0.5% | 5.2% | 92% of runs | 6 | 14 |
| san-francisco | Single route | 2.1% | 24.6% | 27.4% | 41% of runs | 74 | 315 |
| san-francisco | Deliveries | 0.0% | 0.8% | 1.2% | 93% of runs | 11 | 16 |
| london | Single route | 0.3% | 26.5% | 38.4% | 48% of runs | 109 | 234 |
| london | Deliveries | 0.0% | 0.7% | 2.4% | 92% of runs | 9 | 13 |
| bengaluru | Single route | 0.2% | 27.0% | 43.9% | 43% of runs | 112 | 763 |
| bengaluru | Deliveries | 0.0% | 0.0% | 4.3% | 96% of runs | 10 | 15 |

20 fixed trips per mode and city, 5 seeds each. The gate is a median gap of at most 10%.

## Street layout

| City | Junctions | Roads | One-way roads | Roads out per junction | Mean road time |
|---|---|---|---|---|---|
| boston | 6290 | 13801 | 35% | 2.19 | 8.6 s |
| manhattan | 4462 | 9576 | 65% | 2.15 | 10.8 s |
| san-francisco | 9930 | 27205 | 19% | 2.74 | 11.8 s |
| london | 9199 | 20105 | 24% | 2.19 | 7.7 s |
| bengaluru | 9201 | 23211 | 12% | 2.52 | 6.9 s |

"One-way roads" also counts the few two-way roads whose two directions are drawn differently in OpenStreetMap.

## What the numbers show

- Deliveries stay within 1% of optimal in at least 95% of runs in every city.
- Single routes have a low median gap everywhere, but a longer tail outside Boston: the worst 5% of runs are 14% to 27% slower than the best route in the other four cities.
- Five cities are too few to say which street feature causes the difference. The settings were tuned on Boston, which may also favor it.

Reproduce with:

```bash
cargo test -p engine --release --test quality -- --nocapture
cargo run --release -p engine --example city_stats
```
