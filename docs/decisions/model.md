# Copilot model

Decided 2026-12-15 from models then free on OpenRouter.

**Choice:** `meta/muse-ember-1.1:free`, then `google/gemma-4-31b-it:free` if it is unavailable.
Every request sets `data_collection: deny`, so OpenRouter uses only providers that do not collect prompts.

Each model explained the same Boston facts. A sentence passes when it cites a fact and takes all its numbers from the facts it cites.

| Model | No data collection | Sentences passed | First text | Result |
|---|---|---|---|---|
| Muse Ember 1.1 | Yes | 7 of 7 | 4.0 to 5.4 s | Chosen |
| Nemotron 3.5 Super VL | No | 11 of 12 | 0.3 to 2.7 s | Fast, but trains on prompts |
| Nemotron 3.5 Lightning | No | 2 of 3 | 0.2 s | Misattributed a result |
| Nemotron 3 Ultra | No | 3 of 4 | 0.8 s | Cited the wrong fact |
| Gemma 4 31B and 26B | Yes | Not tested | - | Rate limited upstream each time |
| GLM 5.3 | Yes | Not tested | - | Rate limited upstream |
| Flint 1.1 | Yes | Not tested | - | No answer within 20 s |

Samples are tiny: one or two questions per model. The server repeats the citation check on every answer, so a weak answer becomes a computed summary.

The 400 ms first-text goal is missed. Visitors see solver steps while they wait.
