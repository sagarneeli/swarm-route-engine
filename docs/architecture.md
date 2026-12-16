# Architecture

## One engine, two places

`crates/engine` holds all routing code: the city graph, Dijkstra, A*, exact delivery planning and both ant colonies. It is compiled twice.

- **In the browser**, as WebAssembly inside a Web Worker, so searching never blocks the page.
- **On the server**, as native code inside the API.

A seeded random generator, a fixed order of work and a pure Rust math library make both give the same answer. CI compares 50 cases and fails on any difference.

**Why:** visitors get an instant search, and the server can confirm any result or run the copilot's experiments without a second implementation.

## From map data to a city file

```mermaid
flowchart LR
  O[OpenStreetMap extract] --> B[graph-builder]
  B --> G[City file and SHA-256 hash]
  G --> W[Browser engine]
  G --> A[API engine]
```

The builder keeps drivable roads, merges points that only describe a curve, and keeps the largest part of the network where every junction can reach every other. The browser and server compare file hashes before trusting each other's results.

## What happens when a road closes

```mermaid
sequenceDiagram
  participant V as Visitor
  participant P as Page
  participant W as Worker
  V->>P: Close a road
  P->>W: Change and lap number
  W->>W: Find the new best route
  W-->>P: Best route, about 17 ms at p95
  loop Every lap
    W-->>P: Trails, ants and best route so far
  end
```

Changes are stored as an ordered list with lap numbers. That list, the seed and the settings are enough to replay a run in the browser, on the server or from a shared link.

## Copilot

```mermaid
sequenceDiagram
  participant P as Page
  participant A as API
  participant M as AI model
  P->>A: Trip and question
  A->>A: Run the trip and test other settings
  A-->>P: Each step as it finishes
  A->>M: Numbered facts and the question
  M-->>A: Answer
  A->>A: Check every sentence
  A-->>P: Checked sentences, or a computed summary
```

The model never calculates. It explains facts the engine measured. Each sentence must cite a fact, and every number in it must appear in a fact it cites. If one fails, the partial answer is replaced with a summary built from the same facts. Suggested settings change nothing until the visitor applies them.

## Limits and safety

- Inputs are bounded: 25 stops, 500 road changes, 500 ants, 500 laps and 500 characters.
- Each visitor gets one server solve at a time and five questions an hour. Addresses stay in memory and are never logged.
- On Render, the address comes from `cf-connecting-ip`. In a live test, requests that faked this header were refused before reaching the API, and faking other address headers did not get around the limit.
- The API runs in a container with no shell, as a non-root user. Under Compose, its file system is read-only.

## Hosting

Vercel builds and serves the website. Render builds and runs the API from `render.yaml` after CI passes. Both use free plans.

| Choice | Benefit | Cost |
|---|---|---|
| Solve in the browser | Works while the server sleeps | City files of 0.4 to 1.2 MB to download |
| One free API instance | No hosting bill | Sleeps when idle, and slow for ant runs |
| Limits in memory | No database to run | A restart clears them, and a second instance would not share them |
| A free AI model that does not collect prompts | No bill, better privacy | Several seconds before the first words |
