# Swarm Route Engine: Stage 1 Design

Status: approved by the owner on 2026-12-15, including the five-city picker. Project 1 of 5 in build order (portfolio item 5).

Items marked **[call]** are the author's proposals, not decisions the owner made.

## Intent

Build a live web app that shows ant colony optimization (ACO) searching real streets, next to exact route finding.

A visitor should learn in under a minute what ants do on a real road network, when they lose to exact algorithms, and where they might help. Honest comparison is the point. **[call]**

This is a new build.

## Goals

- Animate ants, pheromone and rerouting on real streets in five cities: Boston, Manhattan, San Francisco, London and Bengaluru.
- Show whether street layout changes how well ants perform, using the same tests in every city.
- Compare ACO with Dijkstra and A* side by side, with visible convergence.
- Let visitors block roads, add traffic and add delivery stops, then watch the result change.
- Offer a copilot that explains trade-offs and proposes `alpha`, `beta` and evaporation settings.
- Ship a public repo, containers, CI/CD, benchmarks, a live URL and LinkedIn copy.

## Non-goals

Turn-by-turn navigation, live traffic feeds, accounts, saved history, cities beyond the five, native mobile apps, and app store builds. The web app must work on phones and tablets.

## Anti-goals

- Claiming or implying that ACO beats exact algorithms where measurements say otherwise.
- A demo that breaks when the AI quota runs out or the API is asleep.
- Copilot numbers that did not come from a real engine run.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | Browser only: Rust to WebAssembly in a worker | Smooth, nearly free, little backend |
| B | Server only: Rust streams steps over WebSocket | Strong backend, but lag, cold starts, cost per visitor |
| **C** | **Shared Rust engine in browser and server** | **Both strengths; two builds must stay in sync** |

The owner picked C.

## Architecture

```text
Browser                                      Render
+-------------------------------+            +---------------------------+
| React UI + MapLibre + deck.gl |            | api (Rust, axum)          |
|        ^ typed arrays         |   HTTPS    |  /v1/solve    engine      |
|        v                      | ---------> |  /v1/copilot  facts + LLM |
| Web Worker: engine (WASM)     | <--- SSE - |  /healthz /metrics        |
+-------------------------------+            +-------------+-------------+
   ^ static files + city graphs                            |
Vercel CDN                                             OpenRouter
```

### Repository layout

| Path | Responsibility |
|---|---|
| `crates/engine` | Graph, Dijkstra, A*, ACO, tour solvers. No I/O, threads or clock |
| `crates/engine-wasm` | Thin browser bindings |
| `crates/api` | HTTP, limits, metrics, copilot |
| `crates/graph-builder` | OpenStreetMap extract to one `<city>.graph` per city |
| `web` | Vite, React, TypeScript |
| `data` | City definitions, graphs, manifests, data license |
| `bench` | k6 scripts and recorded results |

There is no database, because nothing needs to persist. Named volumes are therefore omitted, and "seeding" means built-in demo scenarios.

### Road graph

- One file per city, covering a central area rather than the whole metro. Boston is the default; other files download only when selected.
- Drivable roads, with one-way streets, street names, lengths and speed limits. Missing speeds use a default per road class. Turn restrictions are ignored, and the UI says so. **[call]**
- Shape-only points are merged into edges, and only the largest strongly connected component is kept.
- Edge cost is travel time in seconds. A* uses straight-line distance divided by the network's maximum speed, so it stays optimal.
- Each file is committed, at most 2 MB compressed. Its manifest records extract date, node and edge counts, and SHA-256.
- The API and browser both report the graph hash. On mismatch, Verify on server and the copilot are disabled with a message.
- Map data is under ODbL with visible OpenStreetMap attribution. Code is MIT. **[call]**

### Two problem modes

**1. Single route.** Ants walk intersection to intersection.

- Search is limited to an ellipse around start and destination, widened automatically if no route exists inside it.
- Choice weight is `pheromone^alpha * heuristic^beta`, with `heuristic = 1 / (edge cost + optimistic time to destination)`.
- Ants avoid revisits, backtrack from dead ends and stop at a step limit.
- Pheromone has minimum and maximum bounds to avoid early stagnation.
- Baselines: Dijkstra and A*.

**2. Deliveries.** One vehicle, a fixed start, 2 to 25 stops, with an optional return to start.

- Dijkstra computes travel times between all stops, then ants build visiting orders.
- The map shows pheromone projected onto the roads each leg uses.
- Baselines: nearest neighbor with local improvement for all sizes, and an exact dynamic program up to 12 stops. Above 12, the UI says "best known", never "optimal".

### Road changes

- A painted edge is either blocked or slowed by 1.5x, 2x, 3x or 5x. Painting affects both directions unless the user selects one.
- Because traffic only adds cost, the A* estimate remains valid.
- After a change, the app compares warm ants (pheromone kept), cold ants (pheromone reset) and exact recomputation. This is the main experiment, and results are published whichever wins.
- If no route remains, the app says so, marks the blocked roads and offers Undo.

### Matching results in both builds

- Road changes are an ordered log, each tagged with the iteration when it took effect. This makes warm-ant runs repeatable in the browser, API, copilot and shared links. **[call]**
- The same graph hash, seed, settings and change log must return the same route, cost and iteration history.
- The engine uses one seeded generator, stable iteration order and a pure Rust math library for powers, since platform math can differ.
- CI runs 50 fixed cases through native and WASM builds and compares them exactly.

## API

| Endpoint | Behavior |
|---|---|
| `GET /healthz` | Status, build version, graph hash |
| `GET /metrics` | Prometheus latency histograms, limits, copilot outcomes |
| `POST /v1/solve` | Mode, points, settings, seed, ordered road-change log; returns every requested algorithm's route, cost, work done and compute time |
| `POST /v1/copilot` | Question plus current scenario; streams `step`, `token`, `reset`, `proposal`, `done` and `error` events |

- Inputs are bounded: 25 stops, 500 road changes, 500 ants, 500 iterations, 500-character questions.
- Solves run in a bounded pool with a 2-second limit. Overload returns 429 with `Retry-After`.
- Responses include `Server-Timing`. Errors share one JSON shape with a readable message.
- CORS allows only the production site, configured preview URLs and localhost.

## Copilot

1. The server runs the visitor's scenario and a small fixed grid of settings. Each completed run is shown as a step.
2. Results become numbered facts, such as `f3: evaporation 0.3 reached within 5% in 18 iterations`.
3. One OpenRouter call explains those facts and must cite fact numbers. The interface links each citation to its run. Uncited numbers or unknown citations cause the answer to be replaced by the fallback.
4. The best measured settings become a proposal card with **Apply** and **Undo**. Nothing changes without a click.

To check citations before display, text is released sentence by sentence. If a later sentence fails, streaming stops, the partial answer is removed and the fallback appears.

The fallback is a templated explanation built from the same facts, labeled "Computed summary". It covers quota exhaustion, timeouts and provider errors.

Limits: 5 questions per IP per hour and a configurable global daily cap. Counters live in memory, so a restart resets them; OpenRouter's own limit is the backstop. The key exists only as a Render secret. The app does not log questions, but a free model's provider may retain them, so the copilot panel says this and asks visitors not to enter personal information. Prefer a free model whose provider does not train on prompts. **[call]** The model is configurable and selected during implementation from models then available for free.

## Interface

**Direction [call]:** a precise survey chart that comes alive. Near-black ink or warm paper background, muted streets and one ember scale for pheromone. Exact routes use a contrasting cool line and a dash pattern, so color is never the only cue. IBM Plex Sans and Plex Mono. No purple gradients, glass panels or decorative glow outside pheromone.

```text
Desktop
+----------------------------------------------------------------+
| Swarm Route Engine  City v [Route | Deliveries]  Scenario v  ☾ |
+-----------------------------------------------+----------------+
|                                               | RESULTS        |
|                  City map                     | Dijkstra  best |
|        ants, pheromone, exact route           | A*        best |
|                                               | Ants     +x.x% |
| [Pan] [Stop] [Block] [Traffic] [Undo]         | convergence    |
|                                               | chart          |
| [Pause] [Step] [Reset]  speed ---o---         | [Ask copilot]  |
+-----------------------------------------------+----------------+

Phone
+----------------------+
| Title      Scenario v|
|         map          |
|  [Block] [Traffic]   |
|==== drag handle =====|
| Ants +x.x%  [Pause]  |
| Results|Tune|Copilot |
+----------------------+
```

- **First visit:** a prepared scenario starts without signup. One line explains what is happening, and a "Block this road" prompt leads to the rerouting moment.
- **City picker:** searchable, with Boston selected by default.
- **Scenarios:** one single route, one roadblock and one 10-stop delivery run in each city.
- **Tablet:** map beside a collapsible panel in landscape; phone-style sheet in portrait.
- **Keyboard access:** stops and road changes can also be added through a street-name search and edited as lists.
- **Reduced motion:** ants do not autoplay, and results update in steps.
- **Sharing:** city, scenario, settings, seed and road-change log are stored in the URL. If the link would exceed 4,000 characters, sharing is disabled with an explanation.
- **Verify on server:** a button in Results reruns the current scenario through the API and shows whether its cost matches, plus server compute time. It is disabled if graph hashes differ. **[call]**
- **States:** loading skeleton, no WebGL, map tiles unavailable, offline, API waking, rate limited and no route each have designed messages.

Basemap tiles come from OpenFreeMap. If they fail, the app draws streets from its own graph.

## Budgets

| Measure | Target | Where checked |
|---|---|---|
| Dijkstra or A* via API, warm | p95 < 100 ms server time | k6 in CI and live |
| Default ACO solve via API | p95 < 1.5 s server time | k6 in CI and live |
| Exact route after painting a road | p95 < 100 ms | Browser test |
| Desktop animation, default 200 ants | p95 frame <= 16.7 ms | Recorded on the M1 |
| Phone animation, at least 75 ants | p95 frame <= 33 ms | Owner's Google Pixel 10a, recorded |
| First copilot step event, API warm | p95 < 100 ms | Integration test |
| First copilot text | 400 ms goal, reported, not a gate | Live measurement |
| Lighthouse, mobile profile | Performance >= 90, accessibility >= 95 | CI |
| ACO quality, single route: 20 fixed scenarios per city, 5 seeds each | median cost within 10% of optimal | CI |
| ACO quality, deliveries: 20 fixed scenarios of 5 to 12 stops per city, 5 seeds each | median cost within 10% of optimal | CI |

CI machines lack a real GPU, so frame rates are measured on devices and CI limits engine step time instead. The README reports p50, p95 and p99 with hardware and date.

Each ACO mode must pass separately in each city, using the same default settings that meet the 1.5 s API budget. **[call]**

**First implementation task:** prove both ACO quality targets on Boston before building the interface, then add the other cities. If tuning cannot reach them, return to the owner with measurements.

## Containers

- `api`: multi-stage Rust build, static binary, distroless non-root image.
- `web`: multi-stage build served by an unprivileged static server. Vercel serves the same build in production.
- `docker compose up` starts both with health checks and an isolated network. An OpenRouter key is optional.
- Lockfiles and base image digests are pinned.

## Tests and CI/CD

- **Engine:** unit tests, randomized checks that A* equals Dijkstra, exact tour checks by brute force on small cases, native/WASM comparison.
- **API integration:** Testcontainers runs the real API image with a containerized OpenRouter stub covering streaming, 429, timeout and malformed output.
- **Playwright:** desktop, tablet and phone journeys for scenarios, painting, undo, deliveries, copilot, fallback, offline, API failure, keyboard use and both themes.
- **Accessibility:** automated axe checks plus a manual keyboard pass.
- **CI:** format, lint, tests, builds, Lighthouse, short k6 run, SBOM and Trivy scan. Fixable high or critical vulnerabilities fail the build.
- **Deploy:** main deploys after CI passes, then smoke tests run on live URLs. Rollback uses the previous Vercel and Render deployments.

## Hosting and cost

Vercel hosts the web app. Render runs one free instance that sleeps when idle and takes about a minute to wake. The target is $0 per month. The app remains useful while the API wakes because interactive solving is local.

The owner connects the repository in Render and enters the OpenRouter key there. The site uses the free Vercel and Render addresses, with no custom domain. **[call]**

## Privacy and security

No accounts, cookies or visitor analytics. IP addresses are used in memory for rate limits and are not logged by the application. All request limits are enforced on the server. Secrets never enter the repo or browser bundle.

## Tools by stage

- **Design:** `impeccable` for interface direction and critique, `dataviz` for charts, Figma for the architecture diagram.
- **Build:** `superpowers:writing-plans`, then `test-driven-development`.
- **Verify:** Playwright, Chrome DevTools, `code-review`, `security-review`.
- **Deploy:** `gh`, Vercel tools and the Render dashboard.

## Done when

- The live site and `docker compose up` both complete all three scenarios.
- Every gated budget passes, with recorded results in the README.
- CI is green, and the live smoke tests pass.
- The README contains diagrams, screenshots, a GIF, benchmarks, limitations and links to the owner's GitHub and LinkedIn.
- LinkedIn copy and a demo guide are delivered.

## Future iteration

Let visitors supply their own city data and run the engine on it. Not part of this build.

## Left to the builder

Internal types, component structure, binary graph encoding, exact ACO defaults, local-improvement method and copy, within the limits above.
