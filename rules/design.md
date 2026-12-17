---
read-when: Before designing, building or reviewing any screen, component or style in any product, adding or changing a design token, or a token lint or token build failure.
applies-to:
  - "**/*.{css,scss,less}"
  - "**/*.{tsx,jsx,vue,svelte,html,astro}"
  - "**/*.blade.php"
  - "**/tokens.json"
---

# How styling is built, and the quality every screen meets

How a product's screens are built and the bar they meet. What a product looks like and how it behaves (its brand,
its token values, its colours' meanings, its typefaces, its interaction preferences) is the product's own, in its
design rules (`docs/rules/`), which cite the ids here.

## Tokens are the only source of a visual value

**F-DES-001** Every visual value (colour, font, size, space, radius, shadow, motion, layer, breakpoint) comes from a
design token. No page, component or session invents a style. When no token fits, a reusable token is designed first,
then used. The product's token package is the only place a literal value exists.

**F-DES-002** The single source is the product's `tokens.json` (W3C design-token format). The token build emits the
CSS custom properties, a typed module, the lint manifest, the contrast report and a generated reference. The
generated reference is never edited by hand, and the build fails when the committed copy is stale.

**F-DES-003** Tokens sit in three layers, and each refers only to the layer below:

1. **Primitives** are the literal values, named for what they are (`green-600`, `space-4`).
2. **Semantic tokens** are roles, named for what they are for (`accent`, `ink-muted`); each value is a primitive.
3. **Component tokens** are what one element uses (`button-background`); each refers to a role or a scale primitive,
   never a colour primitive or a literal colour. A literal dimension is allowed only when no scale step fits and the
   value is peculiar to that element.

A rebrand changes primitives in one place; a theme changes roles only.

**F-DES-004** App code may use scale primitives (space, radius, size, font, shadow, motion, layer, breakpoint), never a
colour primitive: it uses the role or the component token.

**F-DES-005** Themes override semantic tokens only, and reference primitives only. The default theme is the semantic
layer itself. Where a product has more than one theme, every semantic colour has its value in each.

**F-DES-006** Spacing, radius, elevation, motion, layering, breakpoints and the type ramp are tokens on a scale. The
product sets its scales; a value close to a step uses the step.

## The check before writing any style

**F-DES-007** Before writing a style, in order: (1) name the element in the product's lexicon; (2) a component token
set exists: use it, and if it is wrong, change the token, never adjust locally; (3) an existing role fits by meaning,
not because the value looks right: use it; (4) a scale step fits: use it; (5) only then design a token.

**F-DES-008** A new token: pick the layer (a new meaning is semantic, a new element's recipe is component, a new shared
value is a primitive with at least one role using it); reference downward only; give it a one-line description; add
its contrast pairs where it carries text; add its value in every theme where it is a semantic colour; update the
product's design rules in the same change if a meaning changed.

**F-DES-009** Tokens are named for role or element, never appearance (`line-divider`, not `gray-border`), in kebab-case:
`-fg`/`-bg` for a pair, `-hover`, `-selected`, `-disabled` for states, `-sm`, `-lg`, `-touch` for sizes. Semantic and
component names never collide.

**F-DES-010** Changing a value is done at its primitive or role, then the contrast report is read. A rename is searched
across the repo by both its JSON key and its CSS name. A retired token is removed and the lint finds what still uses
it.

## How CSS is written

**F-DES-011** Styling is plain CSS on token custom properties: no Tailwind and no styling library. This is the owner's
standard; a product may override it (F-KNW-010).

**F-DES-012** One CSS Module per component, beside it, with one class per element part named for what it is (`.root`,
`.head`, `.title`); no utility classes or modifier classes.

**F-DES-013** States and variants are data attributes (`[data-variant="secondary"]`, `[data-state="open"]`).

**F-DES-014** Only token values in declarations. Layout units that are not design decisions stay free: `%`, `fr`,
`vw`/`vh`/`dvh`, `ch`, `deg`, `auto`, `0`, `transparent`, `currentColor`.

**F-DES-015** Never, outside the token package: a literal colour (hex, named, `rgb()`, `hsl()`, `oklch()`,
`color-mix()`); a `px`, `rem`, `em`, `ms` or `s` value in a declaration; a literal `font-*`, `line-height`,
`letter-spacing`, `box-shadow` or `z-index`; a local custom property; an inline `<style>` block or a design literal in
a `style` prop.

**F-DES-016** Global CSS is only the token stylesheet and one base stylesheet (reset and element defaults); a page or
feature never has its own. Tokens and base are cascade layers and modules are not, so a module always wins over the
reset; no `!important` and no id selectors.

**F-DES-017** Breakpoints in `@media` are written as the literal value of a breakpoint token, because CSS does not allow
`var()` there; the lint checks the value. Base styles are the narrowest layout and `@media (min-width: …)` adds wider
ones.

**F-DES-018** From script, nothing visual is set except a token or a genuinely runtime value such as a drag offset.

**F-DES-019** An exception needs its reason on the line: `tokens-lint: allow — <why>` in script or markup,
`/* stylelint-disable-next-line <rule> -- <why> */` in a stylesheet. Each one signals a missing token, and the
reviewer names which.

## Accessible by construction

**F-DES-020** Every text and background role pair is listed in the token file's contrast pairs and checked in every
theme against WCAG 2.2 AA (4.5:1 for text, 3:1 for control edges that are not text); the token build fails on a miss.
This is the owner's standard; a product may raise it, never lower it.

**F-DES-021** Keyboard focus is always visible on every interactive element and never removed. Its look is the
product's.

## Phone-equal, with a native feel

**F-DES-022** Every screen works fully on a phone: whatever the desktop does, the phone does, and nothing is built for
desktop first and fitted to the phone later. This is the owner's standard; a product may override it to phone-first.

**F-DES-023** Every UI change is checked at phone (390), tablet (820) and desktop (1280) width before it is done.

**F-DES-024** A web screen on a phone never feels like a website:

1. **No zoom when typing:** every input, textarea and select is at least 16 px on a touch device.
2. **No sticky hover or tap flash:** hover styles sit inside `@media (hover: hover) and (pointer: fine)`; the tap
   highlight is transparent and every tappable element has its own pressed state.
3. **Clear of the notch and home bar:** the viewport is edge to edge and anything fixed to an edge pads itself with
   `env(safe-area-inset-*)`.
4. **Only content scrolls:** the shell is fixed, one content region scrolls, and overscroll never drags the shell or
   what is under a sheet.
5. **The keyboard never hides the field being typed into:** layouts use `dvh` and the visual viewport, never `100vh`.
6. **Back works like the phone's back:** every screen has its own address, and history holds only real navigation.
7. **The first screen is fast:** no blank flash and no layout jump as fonts arrive.
8. **Text selects only where it should:** controls, tabs, cards and buttons are not selectable and have no long-press
   menu; people's words stay selectable.
9. **Scrolling never stutters:** long lists render only what is on screen, and animations use only `transform` and
   `opacity`.
10. **Dragging never fights scrolling:** a drag starts only after a short press-and-hold; a quick swipe always scrolls.
11. **Sheets and swipes follow the finger** one to one and dismiss on a fast flick; every swipe action is also a
    visible button somewhere.
12. **The phone's own controls where they exist** (date and time pickers, share, haptics), with the web version as the
    fallback.
13. **Coming back returns you where you were:** drafts save as you type, and scroll position is restored.
14. **Tap targets are at least 44 by 44 points**, spaced so a thumb does not hit the neighbour.

## Instant

**F-DES-025** Every interaction feels instant. A tap answers in the same frame (its pressed state, then the change),
never after the network. A choice that belongs to the current screen changes it in place instead of navigating. What
the person is likely to do next is ready before they reach for it. Changes show at once and save behind, with
background refresh and conflict-safe merges. No spinner, full redraw or blank screen for a step the person expected.
Anything that feels laggy is a bug.

**F-DES-026** The bar: under 200 ms perceived for any interaction, under 300 ms for search results. This is the owner's
standard; a product may tighten it, never loosen it.

## Exact

**F-DES-027** Any letter, number or icon inside a shape (a badge, a button, an avatar) is visually centred to within
0.5 px, measured in the rendered page, never judged by eye.

## Done for any UI change

**F-DES-028** A UI change is done when: the token lint is clean with no new exception; styles are in the component's
module with data-attribute states; new tokens meet F-DES-008; the token build has run and its generated reference is
committed; the product's design rules are updated if a meaning changed; it was checked at the three widths
(F-DES-023) against the native-feel list (F-DES-024), with visible focus and centred glyphs.

## What enforces it

The repository's own checks: the token build (layers, downward references, themes, the contrast gate, the generated
reference), the token lint (stylesheets, script and markup, global stylesheets, the safe-area and control-selection
rules) and their tests, each proving a rule fires on bad code and stays quiet on clean code (F-BLD-016). The product's
settings for them (its UI folders, its token package, its global stylesheets) live in its repository's own
configuration (F-KNW-023).
