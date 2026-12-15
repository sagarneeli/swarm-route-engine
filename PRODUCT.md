# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Vite, React, TypeScript, MapLibre GL and deck.gl, with a Rust engine compiled to WebAssembly. Chosen in the approved design.

## Users
Curious visitors and engineers, often with a minute to spare, on a laptop or phone.

## Product Purpose
Show what ant colony optimization does on real streets, when it loses to exact algorithms, and where it might help. Success is a visitor understanding that within a minute, without signing up.

## Positioning
The same deterministic engine runs in the browser and on the server, and every comparison with exact algorithms is measured and shown, including the ones ants lose.

## Capabilities and Constraints
- Five cities: Boston (default), Manhattan, San Francisco, London and Bengaluru.
- Two modes: a single route, and deliveries with 2 to 25 stops.
- Say "optimal" only when it is proven. Above 12 delivery stops, say "best known".
- Turn restrictions are ignored, and the interface says so.
- The app works without the API. The copilot falls back to computed summaries.
- No accounts, cookies, analytics, or logging of questions or IP addresses.
- OpenStreetMap attribution stays visible.

## Evidence on Hand
Measured results are in `bench/results/`. There are no testimonials, customers or usage figures, and none may be invented.

## Product Principles
1. The map is the explanation. Panels support it.
2. Honest comparison beats a flattering one.
3. Nothing changes without the visitor's action, and every change can be undone.
4. Useful offline from the server, on a phone, and from a keyboard.

## Accessibility & Inclusion
WCAG AA in both themes. Color is never the only cue. Reduced motion starts paused.
