---
name: Swarm Route Engine
description: A live survey sheet where ants search real streets and are measured against exact algorithms.
colors:
  ground: "#ece7da"
  sheet: "#f7f4ea"
  field: "#fffdf6"
  ink: "#1c2427"
  ink-soft: "#505a5d"
  rule: "#cbc4b1"
  edge: "#8d8674"
  well: "#e0dac9"
  ember: "#a3330d"
  exact: "#00679b"
  cleared: "#7a6a00"
  ground-dark: "#0e1214"
  sheet-dark: "#171d1f"
  field-dark: "#20282b"
  ink-dark: "#ece8dc"
  ink-soft-dark: "#a4adae"
  rule-dark: "#343e41"
  edge-dark: "#6a7679"
  well-dark: "#070a0b"
  ember-dark: "#ffbe66"
  exact-dark: "#68d4ec"
  cleared-dark: "#a39a3c"
  map-land: "#f3efe4"
  map-water: "#c3d6da"
  map-park: "#dfe3cd"
  map-street: "#aca696"
  map-label: "#4b5357"
  map-trail-weak: "#eeb280"
  map-trail-mid: "#e06220"
  map-trail-strong: "#9e280a"
  map-ant: "#4a1204"
  map-land-dark: "#14191b"
  map-water-dark: "#0b2229"
  map-park-dark: "#182320"
  map-street-dark: "#485255"
  map-label-dark: "#a7b0b1"
  map-trail-weak-dark: "#682c16"
  map-trail-mid-dark: "#e25c20"
  map-trail-strong-dark: "#ffbe66"
  map-ant-dark: "#fff4dc"
typography:
  headline:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  wordmark:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  title:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  note:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
  micro:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.75rem"
    lineHeight: 1.5
  coordinate:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "0.6875rem"
    fontWeight: 400
rounded:
  control: "10px"
  tray: "13px"
  menu: "14px"
spacing:
  xs: "0.375rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.25rem"
  xl: "1.75rem"
components:
  button:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 0.875rem"
    height: "2.5rem"
  button-hover:
    backgroundColor: "{colors.field}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.control}"
    padding: "0 0.875rem"
    height: "2.5rem"
  button-pressed:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
  button-icon:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    size: "2.5rem"
  select:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 2.25rem 0 0.875rem"
    height: "2.5rem"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 0.625rem"
    height: "2.5rem"
  tray:
    backgroundColor: "{colors.well}"
    rounded: "{rounded.tray}"
    padding: "0.25rem"
  tab:
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.control}"
    padding: "0 0.5rem"
    height: "2.5rem"
  tab-selected:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
---

# Design System: Swarm Route Engine

## Overview

**Creative North Star: "The Survey Sheet"**

The interface is a printed survey sheet that happens to be alive. The map fills most of the screen inside a ruled frame with real coordinates. Around it sit warm paper, near-black ink and plain controls, so the only strong color belongs to the thing being studied: the ants' trail and the exact route it is measured against.

Everything beside the map reads like the margin of that sheet. Results are a ruled table, not a row of cards. Type is one sans family at modest sizes, with monospace kept for coordinates. The light theme is paper and the dark theme is the same sheet at night, with the same roles and the same hierarchy.

Motion carries information. Ants move along the routes they chose and trails strengthen lap by lap. The interface itself barely moves.

**Key Characteristics:**
- A map-first layout with a survey frame that follows the view.
- Warm paper and ink neutrals, with color reserved for data.
- Line style and color together identify each method.
- Flat surfaces divided by thin rules.
- Light and dark themes with equal standing.

## Colors

Warm paper and cool ink, with one hot color for ants and one cold color for exact algorithms. Names ending in `-dark` are the dark theme's values for the same role.

### Primary
- **Ember** (`ember`): everything the ants produced. It colors their route, chart line, table key and current point. It is a burnt red on paper and a glowing amber at night.

### Secondary
- **Survey Blue** (`exact`): exact algorithms and other comparison methods. The same value draws the focus outline.

### Tertiary
- **Faded Olive** (`cleared`): ants whose trail was cleared after a road change. It appears only in the chart and its tables.

### Neutral
- **Desk** (`ground`): the page behind everything, including the results panel.
- **Sheet** (`sheet`): buttons, menus and messages that float over the map.
- **Field** (`field`): text inputs, hovered controls and map markers.
- **Ink** (`ink`): main text, the map frame, and the fill of primary and pressed buttons.
- **Soft Ink** (`ink-soft`): notes, field names, inactive tabs, and checkbox borders.
- **Rule** (`rule`): table lines, dividers and button borders.
- **Edge** (`edge`): text field borders, and buttons and menus on hover.
- **Well** (`well`): the tray behind the map tools and the tabs.

### Map
- **Base map** (`map-land`, `map-water`, `map-park`, `map-street`, `map-label`): quiet tints, so trails stay the strongest marks. Place names carry a halo in the land color.
- **Trail** (`map-trail-weak`, `map-trail-mid`, `map-trail-strong`): a continuous ramp for pheromone strength. Stronger trails are also wider (1.5px to 6px) and more opaque. On paper they get darker. At night they get brighter.
- **Ant** (`map-ant`): the moving ants and their fading tails.

### Named Rules
**The Data Owns Color Rule.** Ember, Survey Blue and Faded Olive identify results. Buttons, tabs and panels use ink and paper. Focus is the one exception, and it uses Survey Blue.

**The Two Cues Rule.** Color never stands alone. Ants are a solid line, exact methods are dashed, and cleared trails are dotted, on every surface where they appear.

## Typography

**Body Font:** IBM Plex Sans (with system-ui)
**Label/Mono Font:** IBM Plex Mono (with ui-monospace)

**Character:** Technical and plain. Two weights, 400 and 600, carry the whole hierarchy. The base map uses Noto Sans for street and place names.

### Hierarchy
- **Headline** (600, 1.375rem, 1.25): the result in one sentence. It drops to 1.125rem when the panel moves below the map.
- **Wordmark** (600, 1.0625rem): the product name in the header, 1rem on phones.
- **Title** (600, 1rem): section headings in the panel. Chart and table captions use the same weight at body size.
- **Body** (400, 0.9375rem, 1.5): controls, table cells and answers.
- **Note** (400, 0.875rem): explanations and status messages, in Soft Ink.
- **Label** (400, 0.8125rem): table headers, axis notes and setting hints, in Soft Ink.
- **Micro** (0.75rem): map credit, stop numbers, citations and phone tool names.
- **Coordinate** (mono, 400, 0.6875rem): latitude and longitude on the map frame.

### Named Rules
**The Steady Numbers Rule.** Numbers that change or line up in columns use tabular figures.

**The Coordinates Only Rule.** Monospace belongs to measurements on the map. Interface text stays in the sans family.

## Layout

The app fills the viewport. A header runs across the top, the map takes the remaining width, the controls sit under the map, and a 22rem results panel scrolls on the right. The comparison comes first in the panel. Progress, Edit and Copilot share the space below it as tabs.

Spacing is compact. Related controls sit 0.5rem apart, page edges and paired content use 1rem, the panel and its blocks use 1.25rem, and form sections are separated by 1.75rem.

- **At 56rem and below:** the order becomes header, map, controls, results. The map runs edge to edge. The panel folds to the headline, two results and any prompt, and opens to at most 55% of the viewport height.
- **At 34rem and below:** the two menus take a second header row. Buttons and menus grow to 2.75rem, and map tools stack their icon over their name at 3.25rem.

Loading content reserves its space, so the headline and panel do not jump when a city arrives.

## Elevation & Depth

The system is flat. The page, controls and inputs are separated by tone and 1px rules. Objects that sit on top of the map cast a shadow, and so does an open menu. The selected tab has a faint one.

### Shadow Vocabulary
- **On the map, light** (`box-shadow: 0 2px 10px rgb(60 48 20 / 0.16)`): markers, instructions and notices.
- **On the map, dark** (`box-shadow: 0 2px 12px rgb(0 0 0 / 0.5)`): the same objects at night.
- **Open menu, light** (`box-shadow: 0 12px 32px -8px rgb(60 48 20 / 0.28), 0 2px 6px rgb(60 48 20 / 0.08)`): a menu while it is open.
- **Open menu, dark** (`box-shadow: 0 16px 40px -8px rgb(0 0 0 / 0.7), 0 2px 6px rgb(0 0 0 / 0.3)`): the same menu at night.
- **Selected tab** (`box-shadow: 0 1px 3px rgb(0 0 0 / 0.14)`): lifts the tab off its tray.

### Named Rules
**The Map Shadow Rule.** A shadow means an object is lying on the map. In the header, controls and panel, only an open menu and the selected tab have one.

## Shapes

Controls have rounded corners (10px), and open menus 14px. The map and its frame are square, as a printed sheet would be. Tables and lists have no outer box and use only a 1px line under each row.

Map markers are told apart by shape. The start is a circle, the finish is a square with a filled center, and delivery stops are numbered rounded squares. All three are 1.5rem wide with an ink border.

Icons are 1.125rem outlines with a 1.75 stroke.

## Components

### Buttons
Plain, quiet and the same height everywhere.
- **Shape:** rounded (10px), at least 2.5rem tall, with a 1px Rule border on Sheet. A press shrinks the button slightly.
- **Primary:** Ink fill with Sheet text at weight 600, and at least 8rem wide (7.5rem on phones) so its label can change without moving its neighbors. Only the run control uses it.
- **Hover / Focus:** the fill moves to Field and the border darkens over 150ms. Keyboard focus adds a 2px Survey Blue outline with a 2px offset.
- **Tools:** the map tools share one tray with 13px corners and no borders of their own. An active tool takes the same Ink fill as the primary button.
- **Disabled:** Soft Ink text at 60% opacity.
- **Icon only:** a 2.5rem square with an accessible name.

### Inputs / Fields
- **Menus:** real select elements with a drawn arrow. The city and trip menus use weight 600. An open menu is a floating Field sheet with 14px corners, 2.5rem rows and a check mark. Browsers that cannot style an open menu show their own.
- **Checkboxes:** 1.25rem with 6px corners, filled with Ink when checked.
- **Text fields:** Field background with a 1px border, which is stronger than a button's so the entry area is clear.
- **Labels:** above the field at weight 600. Compact settings place the label on the left and a right-aligned 6.5rem input on the right.

### Navigation
Three equal tabs share a tray like the map tools. The selected tab sits on Field with Ink text at weight 600. They move with the arrow keys.

### Comparison Table
The main result. Each row has a line sample, a method name, a drive time and the gap to the best result. Names align left and numbers align right. The line sample matches the map and chart: 5px solid for ants, 3px dashed for exact methods, 3px dotted for a cleared trail.

### Progress Chart
A 2px line for each method over three horizontal guides. A vertical line marks a road change. Pointer and arrow keys move through laps, and the values appear as text below the chart.

### Map Frame
The signature element. Alternating 5px ink bands and degree, minute and second labels surround the map and follow it as it moves. Tick spacing adapts so labels stay at least 110px apart. The frame ignores the pointer and is hidden from assistive technology.

### Map Results and Road Changes
The ants' best route is a solid 7px line. The exact route is a 3.5px dashed line drawn on top, so both stay visible where they agree. Closed roads are solid Ink and slowed roads are broken Ink, each with a small label such as "Closed" or "2x".

### Map Messages
Tool instructions and notices float near the top of the map on Sheet, rounded and shadowed. The map credit stays visible in the lower right corner.

### Citations
Small numbered buttons inside an answer (at least 1.5rem square, weight 600). Each one opens and focuses the fact it refers to.

## Do's and Don'ts

### Do:
- **Do** give the map the largest area at every screen size.
- **Do** use the same color and line style for a method on the map, in the chart and in tables.
- **Do** define every new color for both themes and check it against WCAG AA.
- **Do** use ink fill for the run action and the active map tool.
- **Do** separate rows and sections with 1px rules and space.
- **Do** start paused and remove interface transitions when the visitor prefers reduced motion.

### Don't:
- **Don't** use Ember or Faded Olive for buttons, links or decoration.
- **Don't** rely on color alone to identify a method, marker or road change.
- **Don't** put results in cards or add shadows outside the map. Open menus and the selected tab are the exceptions.
- **Don't** set interface text in monospace.
- **Don't** cover or hide the map credit.
