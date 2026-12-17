---
status: active
read-when: Working on Vessel Location Updating's position history, the Vessel Location screen, the confidence-tiered ConnectWise write, the Time Zone field, the write allowlist or the go-live of CW writes.
related: [vessel-location-updating-aisstream.md, connectwise-api-integration.md]
updated: 2026-08-18
---

# Vessel Location Updating — history, UI and the CW write (from 2026-08-17)

The pipeline and design are in `vessel-location-updating-aisstream.md`; this file holds what was resolved from 2026-08-17 on.

## 5. Resolved 2026-08-17 — the outage ended, and it was hiding a real CAST bug

The prediction the previous section closed on ("if messages are still zero
after aisstream confirms a fix, a protocol issue would be a live enough
possibility to reopen debugging") is exactly what happened. **aisstream's
outage was real, and CAST had an independent defect that would have produced
the identical symptom on its own.** Both were true at once, which is why the
first was such a convincing explanation for the second.

**aisstream sends its JSON as BINARY WebSocket frames, not text frames.**
Node's native `WebSocket` hands a binary frame back as a **`Blob`**, so
`aisListener.ts`'s `JSON.parse(String(ev.data))` was parsing the literal
string `"[object Blob]"` on every single message — throwing, and hitting the
`catch { return }` before anything was recorded. **Not a field-name or
protocol-format problem at all** (§4's field-name cross-check was and remains
correct); a frame-encoding one, a layer below where all the previous
debugging looked.

**Why it stayed invisible for six days — the diagnostic was the bug's
accomplice.** `onMessage` incremented its message counters *after* the
`JSON.parse`, so an unreadable feed and a dead feed rendered byte-for-byte
identically: `0 msg/min, connected=true`. (The `v0.8.1` changelog's claim
that "the message-count gauges increment before field parsing" was true of
*field* parsing and false of *JSON* parsing — the distinction that mattered.)
Compounding it: the listener was written **2026-08-11, six days after the
outage began**, so it never once ran against a working feed. There was no
"it used to work" signal to contradict the outage explanation.

**Proof it never worked**, gathered before any code changed: `vessel_positions`
had **0 rows, ever**, on the production host — while `checkins` had 5, ruling
out the database. And a probe with the production key run *from inside the
`cast-api` container* returned real `PositionReport`/`ShipStaticData` frames
whose `ev.data.constructor.name` was `Blob` — same result under the
container's Node 22 as under Node 24, so this was never a version artifact.

**Fix** (`components/api/src/vessels/aisListener.ts`):

1. `ws.binaryType = "arraybuffer"` on every connection, then an explicit
   `TextDecoder` decode (text frames still accepted if the server ever sends
   one). ArrayBuffer over Blob deliberately: `Blob.text()` is async and would
   have forced `onMessage` to become async, changing the ordering guarantees
   of the processing-time gauge for no benefit.
2. **Frame counters moved *before* the parse.** The gauge now means "a frame
   landed", not "a frame parsed" — the distinction that cost six days.
3. New **`parseFailuresTotal`** on `ConnState`, surfaced in the 60s summary
   line as `badFrames=`, with a rate-limited warn (first failure, then every
   100th). *Live feed we can't read* is now a distinct, visible state rather
   than one indistinguishable from an outage. **This is the durable lesson:
   a health gauge that only increments on the success path can't report the
   failure it's there to catch.**

**Verified end to end before shipping** — the real module (not a replica) run
against the live feed in an isolated data dir with the production key and the
real 50 Tier 1 MMSIs: **5 frames, 0 parse failures, 5 positions stored** with
real coordinates and `navStatus=5` (moored). Fleet transmission is
intermittent by nature (~5 of 50 vessels in a ~2-minute window) — moored
yachts transmit every few minutes, exactly as §3.3's shore-biased-coverage
note predicts. **Do not read a low msg/min as a fault**; read `badFrames` and
`vessel_positions` row count instead.

**Voyage-only rows are expected.** A `ShipStaticData`-only vessel creates a
`vessel_positions` row via `upsertVoyage` with null lat/lon. `formatSiteUpdate`
already returns null on those (and on the `unknown` bucket), so they cannot
produce a CW write — checked, not assumed.

## 6. Resolved 2026-08-17 (same day) — position history + the real Vessel Location UI (`INIT-0033`)

With the frame-decode fix landing and real data finally flowing, `INIT-0033`'s
storage/capture side was built the same day: a new insert-only
`vessel_position_history` table (`components/api/src/store/db.ts`), written
alongside every existing `vessel_positions` upsert
(`positionStore.ts`'s `upsertPosition`/`upsertVoyage`) — one row per real
update received, not a synthetic periodic snapshot (the fleet's actual
observed delivery rate is sparse enough that this stays cheap indefinitely,
per `INIT-0033`'s storage estimate).

**The Vessel Location tab (`pages/Vessel.tsx`) is now real**, replacing the
fully illustrative stub table it showed since scaffolding: a collapsible tree
(new `Disclosure` primitive), one row per vessel with a Monitoring Tier
assignment (Tier 1/2 — a Tracked Vessel with neither gets zero AIS coverage
under the priority engine, so it's excluded here rather than padding the list
with permanently-empty rows), alphabetical by vessel name. Each row's current
status is produced by the SAME `formatSiteUpdate()` the real ConnectWise
write path uses (`GET /api/vessels/tracked`), so the page can never drift
from what a real write would produce. Expanding a vessel lazily fetches
`GET /api/vessels/history/:mmsi?limit=N` (default 20, selectable 10/20/50/100)
— raw per-entry facts (position: lat/lon/nav code/speed; voyage:
destination/ETA), not reformatted through `formatSiteUpdate`, so a person can
see exactly what arrived.

**Real bug found and fixed via browser testing before shipping:** history was
first sorted by insertion order (`id`), reasoned as robust against clock
skew — but a position row's timestamp is the AIS station's own self-reported
time, while a voyage row's is CAST's own receipt time, two clocks with no
shared ordering guarantee. Seeded fixture data reproduced a visibly
out-of-order row (a voyage entry above a more recent position entry) the
first time the page was actually opened in a browser. Fixed to sort by the
displayed `recorded_at` column instead, `id` only as a tiebreak — what's
shown top-to-bottom is what determines the order a person reads it in.

## 7. Resolved 2026-08-18 — confidence-tiered CW write + Time Zone + the Vessel Location "will write" preview

The single flat 6-hour staleness clock proposed in §"Proposed 2026-08-17" (now
superseded) was replaced with a real, shipped design — decided directly with
the user, colors specified by them, thresholds proposed by CAST and
confirmed. Full rationale for *why* per-bucket persistence beats a flat
timeout is unchanged from that proposal; this section records what actually
shipped, which differs in specifics (a third "still show it, just distrust
it" tier the original proposal didn't have).

**Three confidence tiers, not two** (`components/api/src/vessels/confidence.ts`):

- 🟢 **current** — ≤2h old (`FRESH_WINDOW_MS`).
- 🔵 **presumed** — older, but a reasoned-safe guess: a **stationary** vessel
  (docked/anchored — NOT aground, see below) persists indefinitely; an
  **underway** vessel with a stated destination + ETA persists through
  ETA + 48h (`ETA_GRACE_MS`).
- 🟠 **stale** — no reasoning basis left, but still a real last-known fact —
  shown with distrust rather than gone silent. Applies to underway-with-no-
  destination, aground, and any unrecognized/reserved nav-status code, as
  soon as they're not fresh.
- Past `vesselStatusFallbackDays()` (default 90, runtime-adjustable,
  `config.ts` — the user asked CAST to pick the number directly) with
  nothing fresher at all, confidence in ANYTHING runs out — the name reverts
  to a bare, unstatused **"Vessel"**, and `addressLine1`/`timeZoneSetupId`
  are omitted from the write entirely (left untouched, not cleared) rather
  than keep asserting a position/zone with zero confidence behind it.

**Aground is deliberately NOT stationary** (user, 2026-08-17, asked directly
what "aground" means first): it's AIS nav-status code 6, set manually by the
crew's transponder — an incident, not a resting state. Groundings typically
resolve in hours to days, so letting it persist silently for weeks the way a
genuine shipyard stay does would be actively misleading almost always. It
gets the same short-fresh-then-stale tiering as underway-with-no-destination.
Proactive alerting on a real grounding (rather than a passive color change)
belongs to `INIT-0017` (Geo Alerts), not this scheme — not built.

**Site name text now emoji-prefixed** — "🟢 Vessel docked in Napoli, Italy" /
"🔵 Vessel underway to Sundneset (ETA: 17 Aug 23:00 UTC)". `siteWriter.ts`'s
`formatSiteUpdate()` now always returns *something* once any update has ever
been received (previously: null/no-op once stale) — the "always write, never
freeze silently" principle from the original proposal, realized.

**Coordinates: native feed precision, no rounding, no space** — decided
2026-08-17 (user: "we'll allow what the feed gives... I don't want to force
it"). `addressLine1` is `${lat},${lon}` via plain JS number-to-string, not
`.toFixed(N)` — different AIS sources have different natural precision, and
forcing a fixed decimal count would sometimes pad zeros that were never
really there.

**"Last AIS Data Update" — a new custom field, replacing an earlier "Site
Notes" plan mid-design** (user created it live, 2026-08-17: *"I want to use
a new 'Last AIS Data Update' custom field instead... For the date
updated... not the status."*). A plain `Text`-type custom field on the
**Site** (not the Company — verified live, id 73, `podId: "company_site"`),
written the same GET-splice-PATCH way IMO/MMSI already are on companies.
Caption configurable (`config.cwLastAisUpdateFieldCaption`, default
`"Last AIS Data Update"`), matching the existing IMO/MMSI caption pattern.
Written in **every** tier including "expired" — the whole point of the field
is showing exactly how stale things are, even once the name itself has
reverted to a bare "Vessel".

**Time Zone — a real, writable reference field, resolved from coordinates.**
Verified live (read-only) against a real Vessel site: `timeZone` is
`{id, name}`, referencing `/system/timeZoneSetups` — a fixed, 94-entry list
with **Windows-era city labels** ("GMT-5/Eastern Time: US & Canada",
"GMT+1/Amsterdam, Berlin, Bern"), NOT IANA names. This is a *different*
endpoint from `/system/timeZones` (Windows "Standard Time" names with their
own offset/DST fields) — an early check against the wrong one, corrected
same session. CW's list exposes no offset/DST data of its own, so matching
can't be a name lookup:

- `components/api/src/vessels/timezone.ts` hand-maps each of the 94 entries
  to one representative real IANA zone **plus approximate coordinates**
  (built from the live list, 2026-08-17).
- At request time: `tz-lookup` (npm, ~150KB, no deps, covers the whole globe
  including open ocean via longitude-banded nautical zones) resolves the
  vessel's coordinates to an IANA zone. Each candidate CW entry's CURRENT
  real UTC offset is computed live via `Intl.DateTimeFormat` — correct for
  today's actual DST state, so a label 20+ years stale (e.g. entry 46 groups
  Minsk with Kyiv/Sofia at "GMT+2", though Minsk has been a fixed +3 for
  years) still resolves correctly, since the label text is never trusted.
- Ranked by **(offset difference, then geographic distance)** — the distance
  tiebreak matters because many entries share a current offset (six separate
  GMT+1 European entries alone). **Real bug found live-testing against real
  production position data before shipping:** a Greek vessel at 37.98°N
  resolved to entry 39 ("Amman") over entry 40 ("Athens, Bucharest,
  Istanbul") purely because 39 came first in the array — both currently sit
  at +3 (Jordan dropped DST in 2022, landing it on the same real offset as
  Greece's summer EEST) — but Athens is the obviously correct match. Fixed
  by adding geographic distance as an explicit tiebreak among offset ties.
- **Priority 1: always coordinates.** **Priority 2 (rare — only if the
  coordinate lookup itself throws): the vessel's resolved CURRENT place's
  country**, via a small hand-built country→IANA table. Deliberately never
  falls back to `destination` (user, asked directly: *"not destination, of
  course"*) — that's where the vessel is headed, not where it is, and would
  assign the wrong zone for anything still underway.
- Omitted from the write (left untouched) whenever `addressLine1` is, for
  the same "no current confidence, don't assert a stale one" reason.

**Flag-country (MMSI → country of registration) — considered, explicitly
NOT built.** The user asked directly, then reconsidered before any code was
written: auto-writing it into the Site's Country field would sit alongside
fields that all represent *current location* (addressLine1, Time Zone) while
flag state is a *vessel* property, not a location one — "that could get
confusing... whereas everything else in the Site does [represent current
location]." Decided to record flag state elsewhere in CW manually if wanted,
not via CAST. If revisited: AIS itself never transmits flag state as a
field — it would have to be derived from the MMSI's first 3 digits (the
ITU-allocated "MID"), a lookup CAST doesn't have.

**The AIS feed carries substantially more than CAST parses today** — worth
knowing before assuming a data gap needs a new data *source* rather than
just reading more of the one already flowing. `PositionReport`/
`StandardClassBPositionReport`/`ExtendedClassBPositionReport` also carry
`TrueHeading` (bow direction, distinct from `Cog`/course-over-ground),
`RateOfTurn`, `PositionAccuracy`/`Raim` (GPS quality flags), and the
message's own onboard `Timestamp` — all currently discarded. `ShipStaticData`
also carries `ImoNumber` (broadcast directly by the ship — feeds `INIT-0014`
reconciliation for free, for any vessel whose transponder has it
programmed), `CallSign`, `Name`, `Type` (ship-type code), `Dimension`
(A/B/C/D — computable length-overall/beam), `FixType`, and
`MaximumStaticDraught` — also all discarded today. **One real caveat:**
`ImoNumber` is a **Class A-only** field in the AIS spec — Class B's own
static-data message (`StaticDataReport`, not currently subscribed to at
all) has no IMO slot whatsoever, only name/type/dimension/call sign. Smaller
yachts commonly run Class B, so IMO-via-AIS availability depends entirely on
which class a given vessel's transponder is. Not built; captured here in
case `INIT-0014` or a future initiative wants to pull on this thread.

**Vessel Location tab is now a real preview of the write, not just a
description of it** (`components/web/src/pages/Vessel.tsx`) — restructured
into three zones per vessel: a clickable header (name, Tier badge, status
badge), an always-visible-when-collapsed "Will write: …" line plus a
Position/Destination/ETA/Last-confirmed table (both driven by the same
`GET /api/vessels/tracked` response `formatSiteUpdate()` produces), and the
expandable history below. The write-preview table could not live inside the
`Disclosure` primitive's original single `header` slot — a `<table>` isn't
valid content inside a `<button>` — so `Disclosure` gained a second,
non-clickable `subheader` zone (`components/web/src/ui/Disclosure.tsx`) for
exactly this case: always-visible content that isn't part of the toggle.

## 8. Resolved 2026-08-18 — the write allowlist, and going live

Two follow-ups the same day the confidence-tier design shipped.

**"CW Site Name set to:" replaces "Will write:"** — more literal about what
the Vessel Location subheader line actually shows. Also: the no-position-
data-at-all case previously displayed the string "No signal received yet" as
if that were the site name text; now it shows bare "Vessel" — the same text
the "expired" confidence tier already correctly returns, so "never had data"
and "had data, now too stale to trust" render identically and honestly (this
is what the CW site name actually is or would be, not a description of why).

**A controlled-rollout allowlist gates Vessel Site writes, on top of (not
instead of) `isCwWritesEnabled()`.** User, asked directly before enabling
real writes for the first time: *"Can we gate the initial push so we control
it and can test with a few at a time?"* At the time this was written,
`isCwWritesEnabled()` was a single flag shared across every CW write CAST
makes — vessel identity reconciliation (`INIT-0014`, deliberately left
"gated pending user approval" as a *separate* decision), Logistics document
posting, ticket status updates — all human-triggered by clicking something
in their own UI, not scheduled jobs, so turning the shared flag on didn't
flood those. **Superseded 2026-08-20: the gate is now
`isCwWritesEnabledForInstance(instanceId)`, per CW instance, not one shared
flag** (user: "The toggle for CW writes should be per instance, not
global" — a single global switch meant enabling writes to test against
Sandbox also silently enabled real writes to Production). Vessel tracking
is Production-only, so every `isCwWritesEnabled()` reference below means
`isCwWritesEnabledForInstance("tritontech")` today — kept as written for
historical accuracy of the decision record, not as a description of the
current call.

- `config.ts`: `vesselSiteWriteAllowlist()` / `setVesselSiteWriteAllowlist()`
  / `isVesselSiteWriteAllowed(mmsi)` — a setting holding `"all"` or an array
  of MMSIs. **Default (unset) is an empty array — writes to NOBODY**, the
  safe direction for a controlled rollout. `"all"` is an explicit graduation
  sentinel, so "no restriction" can never be an accidental unset value.
- `routes/tracking.ts`'s `writeVesselSites()` checks
  `isVesselSiteWriteAllowed(v.mmsi)` before computing `formatSiteUpdate` at
  all (skips the nearest-port/timezone work too, not just the CW call, for
  anyone not allowlisted) — a second, narrower gate layered on top of the
  existing `isCwWritesEnabled()` check inside `updateVesselSite` itself,
  never a replacement for it.
- **Pre-release security gate BLOCKED the first version of this and found a
  real, live gap**, not a theoretical one: `reconcileVesselSites()`'s
  auto-create path (`rule.autoCreateVesselSite`, runs on the SAME scheduled
  tier-refresh cycle as `writeVesselSites`) calls `cw.createVesselSite()` —
  also a real CW write — and it was gated only by `isCwWritesEnabled()`, not
  by the new allowlist at all. Confirmed live in production before writing
  the fix: `autoCreateVesselSite` is `true` today. Left unfixed, the very
  first tier-refresh cycle after enabling writes would have auto-created a
  new "Vessel" site on every rule-matched company lacking one — the exact
  "everything at once" outcome this whole feature exists to prevent, with
  the allowlist offering zero protection against it. Fixed: the auto-create
  branch now also requires `isVesselSiteWriteAllowed()` on the vessel's
  normalized MMSI before creating anything.
- The security review also flagged two UI gaps, both fixed before shipping:
  the two write-status GETs (`cwWritesEnabled`, the allowlist) silently
  swallowed fetch failures and left the page showing its default,
  safe-looking "writes are OFF" state — meaning a transient request failure
  could make a page whose whole purpose is showing the true write state
  confidently show the wrong one. Now surfaces an explicit "couldn't confirm
  write status — treat as unknown" banner (with a retry) instead. And
  switching the page-level selector straight to "All tracked vessels" fired
  immediately with no confirmation, unlike the equivalent action on the
  Integrations page — now uses the same confirm-modal pattern already
  established there (`pages/Integrations.tsx`'s "Enable ConnectWise writes?"
  dialog) rather than inventing a new one.
- New routes: `GET`/`PUT /api/tracking/vessel-site-write-allowlist`.
- **The Vessel Location tab is now also the control surface** — a
  page-level "Vessel Site writes" selector (Allowlist only / All tracked
  vessels) plus a per-vessel checkbox in each vessel's `subheader` zone
  (same non-clickable-button constraint as the write-preview table, same
  fix). Switching the page-level selector to "Allowlist only" resets the
  list to empty rather than restoring whatever was previously checked —
  a deliberate choice, not a bug: re-enabling a whole prior list silently on
  a mode switch is exactly the kind of surprise a rollout-control mechanism
  shouldn't produce. A `Badge` ("CW write: ON") in the always-visible header
  line shows at a glance, without expanding, which vessels are live. The
  status `Banner` reflects both gates together (`cwWritesEnabled` AND the
  allowlist state), since either one being off means nothing writes.
- Verified live in a browser: default state (writes off) shows a neutral
  preview-only banner and unchecked boxes; checking one vessel persists
  immediately (confirmed via a direct DB read, not just the UI reflecting
  its own optimistic state back); switching to "All tracked vessels" shows
  every checkbox checked and disabled; switching back to "Allowlist only"
  correctly resets to empty.
