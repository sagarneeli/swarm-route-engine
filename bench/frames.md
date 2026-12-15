# Interface speed

Measured on 2026-12-15 on an Apple M1 with headless Chrome against the Compose stack.

| Measure | Result | Target |
|---|---|---|
| Frame time, 200 ants, Boston and Bengaluru, 30 s | p50 16.7 ms, p95 16.7 ms | p95 at most 16.7 ms |
| New exact route after a road change, 20 changes | p95 16.8 to 22.6 ms | p95 under 100 ms |
| One lap of 200 ants in the browser engine, slowest city | p95 10.6 ms | p95 under 60 ms |
| Lighthouse mobile, performance, median of 7 | 90 (83 to 94) | at least 90 |
| Lighthouse mobile, accessibility | 100 | at least 95 |
| First download before the map | 87 KB of script | none set |

Server compute time, API container limited to 1 CPU and 256 MB, 42,643 requests, no failures:

| Request | p50 | p95 | p99 | Target |
|---|---|---|---|---|
| Dijkstra and A* | 0.51 ms | 1.4 ms | 1.8 ms | p95 under 100 ms |
| 200 ants, 60 laps | 78 ms | 271 ms | 410 ms | p95 under 1.5 s |

The Lighthouse score has no margin and varies with other work on the machine. It was measured before the map began drawing the streets itself, and has to be measured again. On GitHub's machines, which have no graphics card, performance is 66 and accessibility is 100. The phone has not been measured yet.
Open the site with `?perf=1` to see frame times on any device.
