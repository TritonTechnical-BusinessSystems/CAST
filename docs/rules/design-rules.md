---
status: active
read-when: Writing or reviewing ANY CAST web UI — a screen, a component, or a style: the tokens, the `ui/` primitives and the rules for adding either.
related: [how-we-build.md, ../decisions/0007-web-app-design-system.md, ../architecture/cast-web-app-mockup.md, naming-lexicon.md]
updated: 2026-11-18
---

# CAST design rules — rules and inventory

One Triton design language across the app. Adopts Logistics Coordinator's palette;
names are CAST's own (intentional, semantic, theme-invariant). This is the
governance SOC wished it had written first — SOC fragmented into six per-page row
classes and 554 inline styles *before* it wrote the rules. We write them first.

## The rules (non-negotiable)
1. **Tokens are the only source** of color/space/type (`styles/tokens.css`). Never
   hardcode a value that belongs in a token. No raw hex/px in components or features.
2. **Reusable-first.** Every repeated UI atom is a `components/web/src/ui/` primitive.
   Never style a raw element unless it's genuinely one-off — and then centralize the
   class in `components.css`, don't inline it.
3. **No per-feature class prefixes** (`.vessel-*`, `.health-*`). Feature pages
   COMPOSE primitives; they never define component classes.
4. **No inline `style=`** except for genuinely runtime-dynamic values (e.g. a gauge
   width from data). Static styling is a class.
5. **Theme-invariant names** (no "navy"/"charcoal") — dark mode is a value override
   in `:root[data-theme="dark"]`.

## Files
- `styles/tokens.css` — tokens (light `:root` + dark override).
- `styles/base.css` — reset, element defaults, a small utility set (row/col/gap/muted…).
- `styles/components.css` — the class contracts the `ui/` primitives apply.
- `ui/` — the React primitive library (the only way to build UI atoms) + `ui/index.ts` barrel.

## Token taxonomy
- Brand: `--color-brand` `-strong` `-wash`, `--color-accent`
- Surfaces: `--color-surface-page` `-surface` `-sunken` `-rail` `-hover`
- Text: `--color-text` `-soft` `-muted` `-faint` `-inverse`, `--color-link`
- Border: `--color-border` `-subtle`, `--color-focus`
- Status: `--color-{success,warning,danger,info}` (+ `-wash`)
- Type: `--font-{heading,body,mono}`, `--text-{xs..3xl}`, `--weight-*`, `--leading-*`
- Scale: `--space-1..12` (4px grid), `--radius-{sm,md,lg,pill}`, `--shadow-{sm,md,lg,focus}`
- Layout/motion/z: `--rail-width` `--topbar-height` `--content-max`; `--ease-*`; `--z-*`

## Primitive inventory (`ui/`)
`Button` · `Card`(+Header/Body/Footer) · `Badge` · `StatusDot` · `Field`(+Input/Select/Textarea/Checkbox)
· `Table` · `EmptyState` · `PageHeader` · `Tabs` · `Gauge` · `Modal` · `Toast`(+`useToast`) · `Banner` · `Spinner`
· `Disclosure` (collapsible header/body row + an always-visible non-clickable `subheader` zone added `v0.11.0` for content a `<button>` can't legally contain, e.g. a `<table>` — Vessel Location's history tree + write-preview) · `Icons`
· `RadialGauge` (circular meter, same threshold coloring as `Gauge`) · `TimeSeriesChart` (hand-rolled SVG line chart —
crosshair+tooltip hover, direct end-labels, legend for ≥2 series, table-view fallback; built for System Health's
resource-usage charts, dataviz skill).

**Chart color** (`--chart-series-1`/`-2` in `tokens.css`): categorical, fixed order, reused identically across every
2-series chart on the page (series-1 = primary/received, series-2 = secondary/sent) — never picked per-chart.
`--chart-series-2` (`#d9711f`) is validated with `dataviz`'s `scripts/validate_palette.js` against **both**
`--color-brand` (light) and its dark override, so the same hex works unchanged in both modes. A 3rd+ series
(e.g. per-container comparisons) is deliberately NOT a 3rd categorical hue — use small multiples (System Health's
per-container table rows, each with its own single-hue `Gauge`) instead, since CAST's token set has no validated
3rd chart hue yet.

**Adding a primitive:** class in `components.css` → thin component in `ui/` → export from `ui/index.ts`.

## Adding a screen
Compose primitives in a `pages/` file. `<PageHeader>` for the header; `<Card>`/`<Table>` for content;
loading → `<Spinner>`, empty → `<EmptyState>`, errors → `<Banner tone="danger">`, feedback → `useToast()`.

## Against the shared design rules

The shared design rules (`F-DES-001` to `F-DES-028`) apply to every screen. CAST's web app was built before them and differs on how styles are
written: its tokens live in `styles/tokens.css` (not a `tokens.json`), its component styles are global classes in `components.css` (not one CSS
Module per component), and states are classes (not data attributes). Which of those CAST keeps as recorded overrides and which it moves to the shared
form is open, waiting on a design review with the owner; until then the rules above are the working ones, and a new rule here that touches one of
those cites the `F-DES` id it differs from.
