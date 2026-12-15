# Ant quality against exact algorithms

Measured 2026-12-15 on an Apple M1 (8 GB), native release build, graph extract dated 2026-12-14.

| City | Trip | Median gap | p95 gap | Worst gap | Exact best found | Median ms | Slowest ms |
|---|---|---|---|---|---|---|---|
| boston | Single route | 0.0% | 7.3% | 13.6% | 53% of runs | 65 | 118 |
| boston | Deliveries | 0.0% | 0.9% | 2.0% | 87% of runs | 7 | 11 |

- 20 fixed trips per mode, 5 seeds each, default settings: 200 ants, 60 iterations, alpha 1, beta 4, evaporation 0.1.
- "Gap" is how much slower the ants' result is than the best possible one.
- Trips were generated from a fixed seed before tuning. Settings were tuned on different trips.
- The gate requires a median gap of at most 10% in each mode.

Reproduce:

```bash
cargo test -p engine --release --test quality -- --nocapture
```
