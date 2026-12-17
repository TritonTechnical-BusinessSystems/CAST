---
status: active
read-when: "Building or changing Logistics document generation (INIT-0026 Phase 3): the Commercial Invoice price-source picker, the modified-field pattern, the PDF render pipeline, the subtle business rules and the fix-or-replicate summary."
related: [logistics-packing-shipping-behavior-spec.md, connectwise-api-integration.md]
updated: 2026-08-14
---

# Logistics rebuild — Shipping (Documents) behavior spec

Sections 6 to 10 of the spec read from LogisticsCoordinator; sections 0 to 5 (the Assembly workspace) are in `logistics-packing-shipping-behavior-spec.md`.

## 6. CI price-source picker — the five options

`getEffectivePrice(item)` (identical logic duplicated in
`CommercialInvoice.jsx` frontend and implicitly relied upon by whatever
consumes the aggregated `line_items` for the PDF, since the PDF is the
*same React component* rendered via Playwright):

```js
function getEffectivePrice(item) {
  if (item.price_source === 'manual')        return item.manual_price
  if (item.price_source === 'catalog_msrp')  return item.msrp
  if (item.price_source === 'catalog_price') return item.catalog_price
  if (item.price_source === 'avg_sold')      return item.avg_unit_price
  return item.max_unit_price ?? item.unit_price   // default = 'max_sold'
}
```

Backend aggregation (`_build_ci_context` in `documents.py`) computes these
fields **once per distinct `cw_product_id`**, aggregating across every
physical `container_items` row for that product across the whole shipment
(i.e. across all boxes/pallets it's split into):

- `max_unit_price` — running `max()` of each row's `unit_price` (the price
  captured at pack time from the CW product's client price).
- `avg_unit_price` — `sum(unit_price of every row with non-null price) /
  count`, rounded to 4 decimals.
- `catalog_price` — looked up from `catalog_item_cache` (keyed by
  `catalog_item_id`), populated by the background
  `POST /documents/{id}/cache-products` call (see §8) which itself gets
  `catalog_price` from the CW product's `_catalog_price`.
- `msrp` — taken **only from the first-seen row** for that product id (not
  max/avg'd like `unit_price`) — if different packed instances of the same
  product somehow carry different `msrp` values, only the first one packed
  determines "CW Catalog MSRP" for the whole aggregated line.
- `manual_price` — user override (see below).
- `price_source` — defaults to `item.get("price_source") or "client_price"`
  at read time (legacy fallback string; see §9 for why this is now
  dead/dangerous code).

**Setting a source via the Unit Value cell's right-click menu**
(`setPriceSource`):

```js
const payload = { price_source: newSource, manual_price: newSource==='manual' ? (getEffectivePrice(item) ?? null) : null }
```

Switching **to** `manual` seeds `manual_price` with whatever the
*currently displayed* effective value was (i.e. it "locks in" the current
computed number as a starting point for editing) rather than opening a
blank field. Switching to any other source always clears `manual_price` to
`null`.

**Typing directly into the Unit Value cell**
(`saveItemField(...,'unit_price')`):

```js
const num = val === '' ? null : parseFloat(val)
const price_source = num != null && !isNaN(num) ? 'manual' : 'max_sold'
const manual_price = price_source === 'manual' ? num : null
```

Any numeric keystroke commit switches to `manual` with that value.
**Clearing the field entirely** resets `price_source` all the way back to
`'max_sold'` — it does *not* restore whatever source was active before
manual was chosen (so choosing `catalog_msrp`, then typing a number, then
clearing the field, lands on `max_sold`, not back on `catalog_msrp`).

**PATCH scope**: `documents.updateLineItem(shipmentId, cwProductId, data)`
→ `PATCH /documents/{shipment_id}/line-item/{cw_product_id}` updates
**every `container_items` row in the shipment sharing that
`cw_product_id`** (`WHERE c.shipment_id=? AND ci.cw_product_id=?`), not
just the specific packed instance the user clicked. This applies
identically to `description_override`, `hs_code_override`,
`country_of_origin_override`, `price_source`, `manual_price` — **an
override is per (shipment, product), not per physical box/pallet
placement**, even though the aggregation UI shows one row per product
regardless of how many boxes it's split across.

**"Re-syncing product data later" interaction**:
`POST /documents/{id}/cache-products` (`cache_products` in
`documents.py`) only ever writes `description`, `part_number`,
`catalog_item_id`, `unit_price`, `msrp`, `unit_of_measure`,
`source_ticket_id`, `manufacturer` into rows **where `description IS
NULL`** (i.e., only first-time enrichment of freshly-packed items), plus
two narrower backfill passes for `unit_price`/`msrp` and `manufacturer` on
rows that have a description but are missing those specific fields. It
**never touches** `description_override`, `hs_code_override`,
`country_of_origin_override`, `price_source`, or `manual_price` — so a
manual price override, once set, survives every subsequent "Refresh from
CW" / re-sync indefinitely; the only way to clear it is the explicit
"Reset" (per-field right-click, or the CI toolbar's full-reset button).

---

## 7. Modified-field / reset-to-original pattern

- Every overridable field has a nullable `*_override` column (or, for
  price, the `price_source !== default` check). `null`/default = "derived
  value", non-null/non-default = "user-modified".
- `EditInput`/`DescriptionCell` accept a `modified` boolean prop that
  switches text color to `#7c3aed` (purple, `MODIFIED_COLOR`) and, while
  focused, tints the background/underline purple instead of the default
  blue-on-focus.
- **Only `price_source === 'manual'`** is treated as "modified" for
  styling purposes (`priceModified = item.price_source === 'manual'`) —
  choosing `catalog_price`/`catalog_msrp`/`avg_sold` (all deviations from
  the `max_sold` default) render with **no** purple indicator, only
  `manual` does.
- **Right-click reset**: every editable cell wires
  `onContextMenu={e => openResetMenu(e, resetItemField(cwProductId,
  field))}` (or `resetShipmentField(field)` for header-card fields), which
  opens a tiny one-item context menu ("Reset Field") that sets the
  underlying value to `null` via the same PATCH endpoints used for saves.
  This is a per-field, per-click affordance — there is no "which fields
  are dirty" summary view.
- **Global reset** (`DocumentPanel`'s "Reset" toolbar button, CI-only):
  `docsApi.resetCIOverrides(shipmentId)` →
  `POST /documents/{id}/reset-ci-overrides` — a single non-scoped SQL sweep
  that nulls **all** override columns on **every** `container_items` row
  for the shipment (`description_override`, `hs_code_override`,
  `country_of_origin_override`) **and** resets `price_source` to the
  string `'client_price'` (see §9 — this is broken), **and** wipes an
  entire block of shipment-level CI fields to `NULL`/defaults:
  `consignee_name`, `consignee_address`, `ship_to_same_as_consignee →
  1(true)`, `ship_to_name`, `ship_to_address`, `export_statement`,
  `ci_date`, `shipper_tax_field`, `consignee_tax_field`,
  `consignee_ein/vat/eori`, `incoterm`, `carrier`, `currency`,
  `awb_number`, `weight`. This is genuinely a full nuke of the whole CI
  configuration for the shipment, not just "line-item overrides" as the
  confirm-dialog copy states.

---

## 8. PDF render pipeline — "Generate"/"Export PDF"/"Post to CW"

### 8.1 Frontend trigger (`DocumentPanel.jsx`)

- **Export PDF** (`exportPdf`): calls `docsApi.generatePL`/`generateCI` →
  `POST /documents/{id}/packing-list` or `/commercial-invoice` → returns a
  `DocumentOut` row (id, filename, generated_at, ...). Then constructs a
  `<a download>` pointing at `docsApi.downloadUrl(doc.id)` =
  `GET /documents/download/{document_id}` and programmatically clicks it.
  **Filename is computed client-side purely for the download attribute**
  (`{shipment.id}{_pdfCode}_{CI|PL}.pdf`, using underscores) — this is
  *independent* of the server's own filename (see 8.4, which uses hyphens)
  and is **not** what actually gets saved to the `documents` table.
- **Post to CW** (`postToCW`): same generate call, then
  `docsApi.postToCW(doc.id)` → `POST /documents/{doc_id}/post-to-cw`. On
  success stamps `lastPosted[docType] = now` locally (purely optimistic UI
  — the real `posted_at` is fetched fresh only on next `DocumentPanel`
  mount via the `useEffect` that calls `docsApi.list(shipment.id)`).

### 8.2 Backend generate endpoint (`generate_packing_list`/`generate_commercial_invoice` in `documents.py`)

1. Builds the context (`_build_ci_context`, shared by both CI and PL
   despite the name — PL just discards most fields) purely to derive
   display strings needed for the **PDF footer** (`co_name`, `doc_ref`) —
   it does **not** feed this context into the actual page render.
2. Calls `pdf_service.render_commercial_invoice_via_react` /
   `render_packing_list_via_react` in a thread (`asyncio.to_thread`, since
   Playwright's sync API blocks).
3. Inserts a new row into `documents` (`doc_type`, `pdf_filename`,
   `generated_at`) — **note: the PDF bytes themselves are never persisted
   to disk or DB.** Every subsequent download or "Post to CW" call
   **regenerates the PDF from scratch** by re-running the whole Playwright
   pipeline again (`download_document` and `post_to_connectwise` both call
   `_build_ci_pdf`/`_build_pl_pdf` fresh rather than reading back stored
   bytes). This means the "generated_at" timestamp on a `documents` row
   can go stale relative to the actual bytes a user later downloads if
   shipment data changed in between — there is no snapshot/versioning,
   only a ledger of "a generate action happened at time T."

### 8.3 Playwright navigate-and-wait-for-`PRINT_READY` mechanism (exact)

```python
def render_commercial_invoice_via_react(shipment_id, footer_template):
    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--no-sandbox', '--disable-dev-shm-usage'])
        page = browser.new_page()
        page.goto(f'http://nginx:8080/print/ci/{shipment_id}', wait_until='networkidle', timeout=30000)
        page.wait_for_function('() => window.PRINT_READY === true', timeout=15000)
        pdf = page.pdf(format='Letter', landscape=True, print_background=True,
                        margin={'top':'0.35in','right':'0.35in','bottom':'0.35in','left':'0.35in'},
                        display_header_footer=True, header_template='<span></span>', footer_template=footer_template)
        browser.close()
    return pdf
```

- Navigates to the **live React app itself** through the internal
  `nginx:8080` container hostname (not localhost — this only works inside
  the Docker network), to the routes `/print/ci/:id` / `/print/pl/:id`
  (`PrintCIPage.jsx`/`PrintPLPage.jsx`).
- Those pages independently fetch `/api/documents/{id}/invoice-data` (or
  `packing-list-data`) + `/api/cw/ticket/{id}` via plain `fetch`, then set
  `window.PRINT_READY = true` in a `useEffect` once `ctx !== null || error
  !== null` (i.e. ready on either success **or** failure — an error state
  also flips the flag so Playwright never hangs indefinitely on a bad
  shipment id; it instead captures whatever the error `<div>` renders as
  the "PDF").
- `page.wait_for_function('() => window.PRINT_READY === true', timeout=15000)`
  — polls for that global; 15s hard timeout (separate from the 30s
  `networkidle` navigation timeout).
- Both CI and PL PDFs render **landscape**, Letter size, `0.35in` margins
  on every side, with an **empty header** (`<span></span>`) and a
  **custom HTML footer** built server-side per-request containing company
  name, doc type, doc ref, and Playwright page-number placeholders
  `<span class="pageNumber">`/`<span class="totalPages">`.
- `print/ci` and `print/pl` render the *exact same* `CommercialInvoice`/
  `PackingList` React components used in the interactive `DocumentPanel`,
  just with `printMode={true}` (which swaps every `EditInput`/
  `SelectInput` to plain read-only `<span>`s reading `displayValue`/
  `value`, and swaps the page-background wrapper to plain white/no-
  shadow/no-zoom) and empty `companies`/`incoterms`/`carriers`/
  `currencies`/`presets` arrays (they're not needed in print mode since
  nothing is editable). **This is the critical architectural point for the
  rebuild**: the PDF is not a separate template — it is the live editable
  component itself, rendered headlessly and screenshotted-to-PDF by
  Playwright, so any visual change made to `CommercialInvoice.jsx`/
  `PackingList.jsx` automatically applies to the PDF with zero extra work,
  at the cost of PDF generation requiring a full browser + your whole
  frontend build to be network-reachable from the backend container.
- There is a **legacy/unused Jinja2 path** still present
  (`render_packing_list`/`render_commercial_invoice` in `pdf_service.py`,
  and `_build_shipment_context`/`preview_packing_list`/
  `preview_commercial_invoice` in `documents.py`, plus `_get_jinja_env`/
  `documents.css`/`packing_list.html`/`commercial_invoice.html` templates)
  that produces portrait-vs-different-margin PDFs from server-rendered
  Jinja HTML — these `/preview` endpoints and template-based renderers are
  **not called anywhere in the current frontend flow** (only `*_via_react`
  is used by the generate/download/post-to-cw endpoints). Worth explicitly
  deciding in the rebuild whether to carry this dead code forward or drop
  it (recommend: drop — no live caller).

### 8.4 Filename / document-ledger bookkeeping

- `pdf_service.make_filename(shipment_id, doc_type, pdf_code)` →
  `"{shipment_id}[-{pdf_code}]-{PL|CI}.pdf"` (hyphens) — this is what's
  stored in `documents.pdf_filename` and used as the `Content-Disposition`
  attachment filename on download. It is **different** from the
  client-side `exportPdf` download filename
  (`{id}{_pdfCode}_{CI|PL}.pdf`, underscore-joined) — cosmetic
  inconsistency, not a functional bug, but worth normalizing in the
  rebuild.
- `documents` table is purely a ledger of generate/post events (id,
  doc_type, filename-at-time-of-generation, generated_at, cw_document_id,
  posted_at) — **no blob storage**. `DocumentPanel`'s "Last posted to CW
  {date}" chip is sourced from `docsApi.list(shipment.id)`, taking the max
  `posted_at` per `doc_type` across all historical rows (`docs.reduce`
  finding latest `posted_at` per type) — every prior post attempt remains
  in the ledger; nothing is ever deleted or superseded explicitly, "latest
  wins" is computed at read time.
- `post_to_connectwise`: re-derives `cw_ticket_id` from the shipment row,
  falling back to `int(shipment_id)` if unset; calls
  `cw_client.upload_document(ticket_id, pdf_bytes, filename,
  title=Path(filename).stem, cfg)`; on success updates that specific
  `documents` row's `cw_document_id`/`posted_at` (the row created by the
  *generate* call in the same user action — `postToCW` in
  `DocumentPanel.jsx` always calls generate immediately before post, so
  every "Post to CW" click creates a brand-new `documents` row even if an
  identical one already exists from a prior generate).

---

## 9. Subtle business rules / non-obvious findings — and two live bugs

1. **Cross-client contamination warning** (`ProductPool.jsx`): a small
   orange triangle flag icon appears per pool row when `mainCompany &&
   product._company_name && product._company_name !== mainCompany`.
   `mainCompany` = `ticketData.company.name` for the *shipment's own
   ticket* (passed down as `ticketCompany` prop from `ShipmentPage`);
   `product._company_name` = the CW company on that specific product
   line item's own source ticket/project (set server-side in `cw.py`:
   `p["_company_name"] = (p.get("company") or {}).get("name","")`).
   Tooltip: `"This item is for a different client ({company}) than the
   Shipping Request is assigned to."` — purely a display warning; it does
   not block packing or gate any action.

2. **Removed-from-CW product detection**: `removedProductIds` (memo in
   `AssemblyWorkspace.jsx`) = the set of `cw_product_id`s that exist in
   **packed containers** but are absent from the **current** `products`
   fetch (`currentProductIds`, derived from the latest `cw.getProducts`
   call). `ContainerItem` renders a distinct "removed" visual (warning
   icon, "No longer on this shipment in ConnectWise", red "Remove" button
   that just calls the normal `removeItem`/undo path) instead of the
   normal draggable chip — and that item becomes **non-draggable**
   (`useDraggable({ disabled: isRemoved })`). This only re-syncs on the
   next `Refresh from CW` click (`cw.getProducts` refetch) — it is not
   live/websocket-driven.

3. **Two undo-less write paths** (already detailed in §3.5):
   `handleEmptySpaceDropAll` ("One box for ALL" from an empty-space drop)
   and the `'each'` branch of `handlePalletDrop` ("One box for EACH" on a
   pallet drop) contain **zero `pushUndo` calls** — any use of these two
   specific menu options is permanently non-undoable, unlike every
   structurally similar sibling option. This looks like an oversight
   (asymmetric with `handleEmptySpaceDropConfirm`'s "EACH" branch, which
   does have full undo+redo) rather than an intentional design choice —
   **recommend fixing in the rebuild, not replicating**, since nothing
   about the surrounding UI signals to a user that these two specific
   options are permanently irreversible while their visually-identical
   siblings aren't.

4. **Pallet-drop "each" never checks serialization**: unlike literally
   every other pack path, `handlePalletDrop`'s `'each'` branch has no
   `isSerializedProduct`/`assertAllPicked`/`SerialPickerModal` branch at
   all — it always calls `containersApi.addItem({...itemBase,
   quantity: 1})` with no `serial_numbers` field, even for a
   fully-serialized product. Packing a serialized item via "Pallet → One
   box for EACH" silently drops serial number tracking for that batch.
   **Recommend fixing in the rebuild** — this is a data-integrity gap, not
   an intentional simplification.

5. **LIVE BUG — "Reset Field" on the CI Unit Value cell sends an invalid
   enum value.** `CommercialInvoice.jsx` (~L1106-1120): the top "Reset
   Field" row of the value context menu calls
   `setPriceSource(cellMenu.cwProductId, 'max')` — but `'max'` is **not**
   one of the five valid `price_source` literals
   (`max_sold|avg_sold|catalog_price|catalog_msrp|manual`, enforced both
   by the Pydantic `LineItemOverrideUpdate` schema and the SQLite `CHECK`
   constraint). Clicking this specific menu item sends an invalid enum
   value in the PATCH body, which FastAPI/Pydantic rejects with a 422
   before it ever reaches the DB — the reset silently fails (the `fetch`
   wrapper swallows the error with `.catch(()=>{})`), so the user sees no
   error and the field appears unchanged. Every other "Reset Field" menu
   item on other cells works correctly. **Do not replicate — fix in the
   rebuild** (correct target value is `'max_sold'`, matching the column's
   own `DEFAULT`).

6. **LIVE BUG — the CI toolbar's "Reset" button throws a SQLite
   `IntegrityError` on any shipment with packed items.**
   `reset_ci_overrides` in `documents.py` runs `UPDATE container_items SET
   ... price_source = 'client_price' ...`. The **current**
   `container_items` schema constrains `price_source` to `CHECK
   (price_source IN ('max_sold','avg_sold','catalog_price',
   'catalog_msrp','manual'))` — `'client_price'` is a **legacy** value
   from an older schema generation that LC's own startup migration
   explicitly converts *away from* (`CASE price_source WHEN
   'client_price' THEN 'max_sold' ...`) precisely because it's no longer
   valid. **This means clicking "Reset" in the CI toolbar on any shipment
   that has at least one packed item currently raises a live,
   reproducible `IntegrityError`**, failing the whole reset request —
   visible to the user only as a generic `toast.error('Reset failed')`.
   **Do not replicate — fix in the rebuild** (target value `'max_sold'`).
   The stray `item.get("price_source") or "client_price"` fallback in
   `_build_ci_context`'s aggregation is dead/defensive code from the same
   legacy era; simplify to `or "max_sold"` or remove.

7. **Overrides are scoped to `(shipment, cw_product_id)`, not to
   individual packed instances** (detailed in §6) — critical for the
   rebuild's data model: if a product is split across 3 boxes, editing
   its description/HS code/country/price on *any one* row in the CI table
   updates *all three* underlying `container_items` rows identically via
   the shared PATCH endpoint. The aggregated CI "line item" the user
   edits is a read-time merge of potentially-many DB rows, but a write
   always fans out to all of them — so there is never actually a
   divergence in practice (unless a partial-failure mid-fan-out leaves
   rows inconsistent, in which case the read-side aggregation in
   `_build_ci_context` only ever consults the **first-seen row**'s
   override columns for `description_override`/`hs_code_override`/
   `country_of_origin_override`, silently ignoring any others).

8. **`msrp` and box-assignment labels are per-row, not merged
   consistently**: `box_assignments` on each aggregated CI line item is a
   list of `{label, qty}` per physical container placement,
   **range-collapsed** by `_collapse_box_ranges` (e.g. consecutive box
   numbers within the same pallet get merged into `P:1 | B:1-25` style
   ranges, with quantities summed) — this collapsing only triggers for
   `P:N | B:M` and `B:M` shaped labels (regex-matched); bare `P:N`
   (unboxed-on-pallet placement) labels pass through unmerged, just
   summed by exact label match.

9. **Auto-company-assignment on load**: `ShipmentPage.jsx` has a
   `useEffect` that, whenever a loaded shipment has `company_id == null`
   and the companies list has loaded, silently auto-PATCHes the shipment
   to the org's `is_default` company — this happens with no user action
   and no toast, purely as a side effect of viewing a fresh/never-
   configured shipment. Worth replicating exactly since it affects which
   "Shipper" branding appears by default on both documents.

10. **Batch pack from ProductPool checkboxes skips serialized lines
    entirely** (`handleBatchPack`): if any checked rows are serialized,
    they're filtered out of the batch (`nonSerialized`) with a toast
    noting how many were skipped ("serialized skipped)"); if **all**
    checked rows are serialized, the whole batch pack is refused outright
    with `toast.error('Selected items are serialized — pack them
    individually via drag or right-click.')` and no modal opens at all.

11. **Shift-click range-select in `ProductPool`** operates purely on the
    currently sorted+filtered `sorted[]` array positions
    (`lastCheckedIndexRef`), and its "direction" (check vs uncheck the
    whole range) is derived from the *clicked* row's new post-toggle state
    (`willCheck = !prev.has(productId)`), not from the anchor row's state
    — i.e. shift-clicking an already-checked row unchecks the whole
    range, shift-clicking an unchecked row checks the whole range.

12. **`_serialized` flag source**: a product is treated as serialized for
    all packing-UI purposes if the **catalog item's `serializedFlag`** is
    true (`_serialized`) **or** it already has `serialNumberIds`
    populated on the raw CW product payload — checked with
    `isSerializedProduct = p => p?._serialized || (p?.serialNumberIds?.length > 0)`.
    This means a product whose catalog item is *not* flagged serialized
    but which already happens to carry assigned serial IDs (e.g. data
    inconsistency, or catalog flag changed after serials were assigned)
    is still routed through the full serial-picker flow.

13. **Weight fields exist on `containers` and `container_items` (`weight`,
    `item_weight`) and on `shipments` (`weight`, `show_weight_per_item`)**
    but are **never read or written anywhere in the Packing (Assembly) or
    Documents UI code that was read** — `ShipmentDetails.jsx` (not
    currently wired into `ShipmentPage`'s tabs) is the only place
    `weight`/`show_weight_per_item` are edited, via a form that doesn't
    appear reachable from the current tab bar. The CI/PL documents
    display `shipment.weight` as a single manually-typed total, not
    computed from per-container/per-item weights — those columns appear
    to be vestigial/future-use, not currently exercised by any live code
    path in these two feature areas.

14. **`sort_order` on both `containers` and `container_items`** defaults
    to `0` everywhere and is never explicitly set by any Assembly code
    path read (`containersApi.create`/`addItem` calls never pass a
    `sort_order`) — the backend's `ORDER BY sort_order, id` clauses are
    therefore effectively just `ORDER BY id` (creation order) in current
    practice, since every row ties on `sort_order=0`.

---

## 10. Summary — fix vs. faithfully replicate

Per the rebuild plan's principle ("port faithfully first, prove parity,
improve only after"): the two **undo-less paths** (§9.3, §9.4's missing
serial gate) and the two **live bugs** (§9.5, §9.6) are unintended defects,
not business rules — recommend building the CAST-native version *without*
them from the start, rather than replicating known-broken behavior for the
sake of pixel-parity. Everything else in this document — every modal's
exact trigger/validation/button behavior, the collision detector, the
undo/redo ID-replay mechanism, the three numbering scopes, the serial
dedup logic, the price-source picker's five options, the PDF pipeline's
`PRINT_READY` handshake — is real, intentional business logic and should
be replicated exactly.
