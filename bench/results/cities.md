# Does street layout change how well ants do?

Measured 2026-12-15 on an Apple M1 (8 GB), native release build, graph extracts dated 2026-12-14.
Every city uses the same settings, tuned only on Boston.

## Quality

| City | Trip | Median gap | p95 gap | Worst gap | Exact best found | Median ms | Slowest ms |
|---|---|---|---|---|---|---|---|
| boston | Single route | 0.0% | 12.0% | 13.4% | 56% of runs | 64 | 200 |
| boston | Deliveries | 0.0% | 1.7% | 9.0% | 84% of runs | 8 | 11 |
| manhattan | Single route | 0.0% | 13.9% | 28.0% | 66% of runs | 25 | 118 |
| manhattan | Deliveries | 0.0% | 0.5% | 5.2% | 92% of runs | 6 | 10 |
| san-francisco | Single route | 2.5% | 23.4% | 28.0% | 36% of runs | 58 | 159 |
| san-francisco | Deliveries | 0.0% | 0.0% | 0.9% | 95% of runs | 11 | 16 |
| london | Single route | 2.6% | 20.7% | 34.5% | 33% of runs | 133 | 432 |
| london | Deliveries | 0.0% | 1.9% | 3.5% | 91% of runs | 10 | 14 |
| bengaluru | Single route | 0.5% | 27.2% | 54.3% | 47% of runs | 96 | 252 |
| bengaluru | Deliveries | 0.0% | 0.0% | 1.1% | 93% of runs | 10 | 20 |

20 fixed trips per mode and city, 5 seeds each. The gate is a median gap of at most 10%.

## Street layout

| City | Junctions | Roads | One-way roads | Roads out per junction | Mean road time |
|---|---|---|---|---|---|
| boston | 6291 | 13803 | 35% | 2.19 | 8.6 s |
| manhattan | 4462 | 9576 | 65% | 2.15 | 10.8 s |
| san-francisco | 9934 | 27215 | 19% | 2.74 | 11.8 s |
| london | 9162 | 20029 | 23% | 2.19 | 7.7 s |
| bengaluru | 9167 | 23126 | 12% | 2.52 | 6.9 s |

"One-way roads" also counts the few two-way roads whose two directions are drawn differently in OpenStreetMap.

## What the numbers show

- Deliveries stay within 2% of optimal in at least 95% of runs in every city.
- Single routes have a low median gap everywhere, but a long tail: the worst 5% of runs are at least 12% slower than the best route in Boston, and at least 14% to 27% slower in the other four cities.
- Five cities are too few to say which street feature causes the difference. The settings were tuned on Boston, which may also favor it.

Reproduce with:

```bash
cargo test -p engine --release --test quality -- --nocapture
cargo run --release -p engine --example city_stats
```
