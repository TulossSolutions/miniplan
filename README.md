# MiniPlan — Visual Project Roadmap

A zero-build, local-first visual project roadmap and mini-planning web app with a PowerPoint-style swimlane-chevron layout.

Live demo: **https://x.tuloss.com/miniplan/**

![MiniPlan — Visual Project Roadmap](./home.png)

## Features

- **5 Calendar Scales**: `Year`, `Sem` (`S1`/`S2`), `Month`, `Week`, and `Day` with custom date range and one-click `Fit`.
- **Team Swimlanes & Chevron Bars**: Assign teams/owners with custom or curated colors, solid (`Normal`) or cross-hatched (`Hatched`) bars, automatic sub-row packing, and live color syncing.
- **Milestones**: Single-day milestones on a dedicated top track (or directly on a team's swimlane) with 4 icon styles (`Star`, `Pin`, `Dot`, `Diamond`) and optional full-height vertical dashed guide lines.
- **Direct Manipulation & Auto-Shifting**: Double-click any lane or milestone track to add items, drag bars/milestones to shift dates, drag edges to resize durations, and automatically cascade finish-to-start dependencies (or lock dates per item).
- **Batch Series Generator ("Stamp-Out")**: Create repeated independent tasks using **By Interval** or **Evenly Distribute** modes with optional auto-numbering, dependency chaining, and same-row alignment.
- **EN / FR Canvas Language Toggle**: Switch calendar headers, `MILESTONES`/`JALONS`, `TODAY`/`AUJOURD'HUI`, and default legend descriptions between English and French.
- **Editable Legend & Today Marker**: Toggle `Today`, `Arrows`, and `Legend`, and click the legend or edit icon to customize legend labels.
- **Local-First Persistence & Undo**: Auto-saves to `localStorage` with a 40-step Undo stack (`Ctrl/Cmd+Z`).
- **Share & Round-Trip Exports**:
  - **Shareable URL**: Compresses roadmap state into `#data=z....` using `CompressionStream('deflate-raw')` (with backward compatibility for uncompressed `#data=` / `#plan=` hashes).
  - **Editable SVG & 2x High-DPI PNG**: Embeds roadmap JSON in SVG `<metadata>` and PNG `iTXt` chunks; drop any exported `.json`, `.svg`, or `.png` back onto the canvas to restore and continue editing.

## Architecture & File Structure

Pure static files using native ES modules and pre-compiled Tailwind CSS — no runtime CDN dependencies and no build step required to run or deploy.

```text
miniplan/
├── index.html          # App shell, toolbar, canvas workspace, and modals
├── styles.css          # Pre-compiled, minified Tailwind v3 stylesheet
├── styles.input.css    # Tailwind input & custom SVG/scrollbar styles
└── js/
    ├── constants.js    # Layout metrics, palette, storage keys, EN/FR locales
    ├── utils.js        # UTC date math, text measurement, sanitization, URL compression
    ├── state.js        # State management, undo stack, dependency cascading, locale toggle
    ├── renderer.js     # SVG timeline renderer & geometry cache
    ├── io.js           # JSON/SVG/PNG import/export & share link copy
    └── app.js          # UI event wiring, pointer drag/resize, modals, bootstrap
```

## Local Usage

Because `index.html` loads `./js/app.js` as a native ES module (`type="module"`), serve the folder over HTTP/HTTPS rather than opening `index.html` via `file://`:

```bash
# Example with Python or Node
python -m http.server 4173
# or
npx serve .
```

Then open `http://localhost:4173/`.

## Rebuilding CSS

If you add or modify Tailwind utility classes in `index.html` or `js/*.js`, regenerate `styles.css` with:

```bash
npx --yes tailwindcss@3 -i styles.input.css -o styles.css --content "./index.html,./js/*.js" --minify
```
