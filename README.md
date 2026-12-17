# Swarm Route Engine

Watch ant colony optimization search real city streets, and see how it compares with exact route finding.

**[Open the live app](https://swarm-route-engine.vercel.app)** · No sign-up · Light and dark, desktop, tablet and phone

![Ants find a new route in Boston after a road closes](docs/images/demo.gif)

[![CI](https://github.com/sagarneeli/swarm-route-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/sagarneeli/swarm-route-engine/actions/workflows/ci.yml)

## What it does

- **Real streets.** Five cities from OpenStreetMap: Boston, Manhattan, San Francisco, London and Bengaluru.
- **Live search.** 200 ants explore, quicker routes keep a stronger trail, and Dijkstra and A* show the best possible answer beside them.
- **Road changes.** Close or slow a road during a run. The app compares ants that keep their old trail with ants that start over.
- **Deliveries.** Plan 2 to 25 stops. Up to 12 stops the result is checked against an exact search, and above that the app says "best known", never "optimal".
- **Copilot with sources.** An AI model explains measured results. The server checks every sentence, and one that cites no fact, or uses a number its facts do not contain, is never shown.

One Rust engine runs in the browser as WebAssembly and on the server as a native program. CI runs 50 fixed cases through both and requires identical results.

| Deliveries in London | Copilot with cited facts |
|---|---|
| ![Ten deliveries in London, light theme](docs/images/desktop-light.png) | ![Copilot summary with fact numbers, dark theme](docs/images/copilot.png) |

<img src="docs/images/phone.png" width="260" alt="The app on a phone-sized screen">

## Run it

You need Docker.

```bash
git clone https://github.com/sagarneeli/swarm-route-engine.git
cd swarm-route-engine
docker compose up --build --wait
```

Open http://localhost:3000. Without an AI key, the copilot writes summaries from the measured results instead.

The [demo guide](docs/demo-guide.md) has a two-minute tour.

## How it fits together

```mermaid
flowchart LR
  subgraph Browser
    UI[React interface and map] <--> W[Web Worker<br/>Rust engine as WebAssembly]
  end
  V[Vercel<br/>website and city files] --> UI
  T[OpenFreeMap<br/>water, parks, names] --> UI
  UI -->|check a result, ask a question| API
  subgraph Render
    API[Rust API<br/>same engine, native]
  end
  API -->|measured facts and the question| AI[OpenRouter<br/>free model]
```

Routes are solved in the browser, so the app keeps working while the server sleeps or is down. [Architecture](docs/architecture.md) explains the main decisions.

## Do ants find good routes?

Often, but not reliably. Exact algorithms are faster and always right for a single route. 20 fixed trips per mode and city, 5 random seeds each:

| City | Single route: median gap | Single route: 95% within | Deliveries: median gap | Deliveries: 95% within |
|---|---|---|---|---|
| Boston | 0.0% | 12.0% | 0.0% | 1.7% |
| Manhattan | 0.0% | 13.9% | 0.0% | 0.5% |
| San Francisco | 2.5% | 23.4% | 0.0% | 0.0% |
| London | 2.6% | 20.7% | 0.0% | 1.9% |
| Bengaluru | 0.5% | 27.2% | 0.0% | 0.0% |

"Gap" is how much slower the ants' result is than the best possible one. The worst single route was 54.3% slower, in Bengaluru. See [all results](bench/results/cities.md).

**The built-in trips are not typical.** They were picked to make the search easy to see: single routes are ones the ants solve exactly, and road closures are ones with a wide detour. The table above uses trips generated before any tuning.

## Speed

Measured on 2026-12-15 and 2026-12-16 (UTC).

**Live site**

| Measure | p50 | p95 | p99 | Target |
|---|---|---|---|---|
| Dijkstra on the server | 0.7 ms | 1.3 ms | 1.4 ms | p95 under 100 ms |
| A* on the server | 0.8 ms | 1.4 ms | 1.6 ms | p95 under 100 ms |
| 200 ants, 60 laps, on the server | 758 ms | 2,851 ms | 3,563 ms | p95 under 1,500 ms, **missed** |

- 100 requests each, one at a time, server compute time. The free server has a tenth of a processor. With one full processor on an Apple M1, ant runs take 271 ms at p95.
- A new exact route after a road change appears in 17 ms at p95, measured in the browser on an Apple M1.
- Lighthouse on mobile: performance 95 (median of 5, from 68 to 97), accessibility 100.
- The copilot's answer began after 6.9 s in the one live run timed. The 400 ms goal is **missed**, so visitors see each engine run as it finishes.
- Waking the server after 17 idle minutes took 12.8 s.

[Interface and container benchmarks](bench/frames.md) have the details.

## Tests

| What | How |
|---|---|
| Engine | Unit tests, randomized checks of A* against Dijkstra, and a quality gate in every city |
| Browser and server | 50 fixed cases must match exactly |
| API | Testcontainers runs the real image with a stand-in AI provider |
| Whole app | Playwright at four screen sizes in both themes, including failures, keyboard use and accessibility checks |
| Speed | k6 for the API, a lap-time check for the engine, Lighthouse for the page |
| Supply chain | Trivy scans, a software bill of materials, pinned images and lockfiles |

```bash
cargo test --workspace --release --tests
npm --prefix web ci
scripts/build-wasm.sh && npm --prefix web test
cd web && npx playwright test   # needs the containers running
```

## Settings

All are optional environment variables for the API.

| Name | Default | Purpose |
|---|---|---|
| `OPENROUTER_API_KEY` | none | Turns on AI answers. Compose reads it from a `.env` file, which Git ignores. |
| `OPENROUTER_MODEL` | two free models | Comma-separated, tried in order. See [how they were chosen](docs/decisions/model.md). |
| `COPILOT_DAILY_LIMIT` | 25 | AI answers a day for everyone together |
| `ALLOWED_ORIGINS` | localhost | Websites that may call the API |
| `SOLVE_WORKERS` | 2 | Routes solved at the same time |
| `SOLVE_LIMIT_SECONDS` | 2 | Longest a solve may take |
| `VISITOR_HEADER` | `x-visitor-address` | Header holding the visitor's address. It must be one your proxy sets and visitors cannot forge. |
| `PORT` | 8080 | Port to listen on |

Every visitor can ask five questions an hour.

## Limitations

- Turn restrictions are ignored, so do not drive by these routes.
- Drive times come from speed limits or typical speeds, not live traffic.
- Each city covers a central area, not the whole metro.
- Limits are kept in memory, so the API must run as a single instance, and a restart clears them.
- Frame rate has been measured on an Apple M1 but not yet on a physical phone. Add `?perf=1` to the address to see frame times on your device.

## Privacy

No accounts, cookies or visitor analytics. The API does not log questions or addresses. Questions go to an AI provider, which may keep them, and the app says so before you ask.

## Credits

Built by Sagar Neeli: [GitHub](https://github.com/sagarneeli) · [LinkedIn](https://www.linkedin.com/in/sagarneeli/)

Code is under the [MIT License](LICENSE). Street data is © OpenStreetMap contributors under the [ODbL](data/LICENSE). Background map by OpenFreeMap and OpenMapTiles.
