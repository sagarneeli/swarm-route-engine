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

The Lighthouse score in this table was measured before the map began drawing the streets itself. On GitHub's machines, which have no graphics card, performance is 66 and accessibility is 100. No physical phone has been measured yet.

## Live site

Measured on 2026-12-16 (UTC) from Boston. The website is on Vercel and the API on Render's free plan, which gives it a tenth of a processor.

| Request, 100 each, one at a time | Server p50 | Server p95 | Server p99 | Round trip p95 |
|---|---|---|---|---|
| Dijkstra | 0.7 ms | 1.3 ms | 1.4 ms | 54 ms |
| A* | 0.8 ms | 1.4 ms | 1.6 ms | 50 ms |
| 200 ants, 60 laps | 758 ms | 2,851 ms | 3,563 ms | 2,914 ms |

| Other measure | Result |
|---|---|
| Lighthouse mobile, performance, median of 5 | 95 (68 to 97) |
| Lighthouse mobile, accessibility | 100 |
| New exact route after a road change, 20 changes | p95 17.3 ms |
| First copilot text, one question | 6.9 s |
| Whole copilot answer, four questions | 4.0 to 9.1 s |
| First reply after 17 idle minutes | 12.8 s |

The ant runs miss the 1.5 s target on this server. They meet it with one full processor, as the container table shows. The page solves routes in the browser, so this only affects server checks and the copilot.

Open the site with `?perf=1` to see frame times on any device.
