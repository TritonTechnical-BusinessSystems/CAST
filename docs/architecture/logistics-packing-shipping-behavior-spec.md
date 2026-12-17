---
status: active
read-when: "Building or changing the Logistics Assembly (packing) workspace (INIT-0026 Phase 4): the data model, every modal, drag-and-drop, undo/redo, container numbering and serial bookkeeping, as LogisticsCoordinator behaves."
related: [logistics-documents-behavior-spec.md, connectwise-api-integration.md]
updated: 2026-08-14
---

# Logistics rebuild — Packing (Assembly) & Shipping (Documents) behavior spec

Per-interaction behavior specification for LC's Assembly workspace (drag-and-drop
pallet/box packing) and Document generation (Commercial Invoice / Packing List),
read directly from LC's actual source — not the earlier high-level feature
catalog — per direct instruction: "Understand what ALL the code does and why so
it can be replicated and validated exactly." This is the spec `INIT-0026`'s
Phase 3 (Document generation) and Phase 4 (Assembly workspace) get built
against, and the reference for the Playwright parity tests to validate against.

Source read in full: `AssemblyWorkspace.jsx` (2022 lines), `ProductPool.jsx`,
`PalletBlock.jsx`, `BoxBlock.jsx`, `ContainerItem.jsx`, `PackQtyModal.jsx`,
`SplitModal.jsx`, `SerialPickerModal.jsx`, `PackTargetModal.jsx`,
`ConfirmModal.jsx`, `ui/Modal.jsx`, `ShipmentPage.jsx`, `ShipmentDetails.jsx`,
`DocumentPanel.jsx`, `CommercialInvoice.jsx` (1156 lines), `PackingList.jsx`
(896 lines), `PrintCIPage.jsx`, `PrintPLPage.jsx`, `api/client.js`, backend
`documents.py`, `containers.py`, `shipments.py`, `pdf_service.py`, `cw.py`,
relevant slices of `cw_client.py`, `schemas.py`, `database.py`.

`PickingRequiredModal`, `PalletDropModal`, `EmptySpaceDropModal` are **not
separate files** — they are function components defined inline at the bottom
of `AssemblyWorkspace.jsx` (lines 1812–1956). `useDockColumns.jsx` is only
used by `components/receiving/`, not by assembly.

---

## 0. Data model (containers/items) — ground truth

```sql
containers(id, shipment_id, type CHECK(box|pallet), number, parent_pallet_id REFERENCES containers(id) ON DELETE CASCADE, weight, notes, sort_order)
container_items(id, container_id REFERENCES containers(id) ON DELETE CASCADE, cw_product_id, cw_ticket_id, cw_ticket_type,
  quantity REAL, item_weight, price_source CHECK(max_sold|avg_sold|catalog_price|catalog_msrp|manual) DEFAULT 'max_sold',
  manual_price, description_override, serial_numbers (JSON string array), sort_order,
  description, part_number, catalog_item_id, unit_price, msrp, unit_of_measure, source_ticket_id,
  hs_code_override, country_of_origin_override, manufacturer)
documents(id, shipment_id, doc_type CHECK(packing_list|commercial_invoice), pdf_filename, generated_at, cw_document_id, posted_at)
```

`parent_pallet_id` has `ON DELETE CASCADE` — deleting a pallet row in the DB
automatically deletes its boxes at the DB layer (the frontend also does this
explicitly item-by-item before issuing the DELETE, which is partly redundant
but necessary because it needs to know what to snapshot for undo).

---

## 1. Every Assembly modal

### 1.1 `PackQtyModal` (`assembly/PackQtyModal.jsx`)

- **Trigger**: Space-held ("partial pack modifier") drop of a pool item onto a
  box/pallet-item-zone, or an empty-space drop, when `remaining > 1`. Set via
  `setPendingDrop({ product, targetContainerId, remaining[, dropType] })` in
  `handleDragEnd`/`handleDragMove` paths.
- **Fields**: single numeric `<input type=number min=1 max=remaining>` seeded
  to `String(remaining)`.
- **Validation**: `parsed = parseInt(raw,10)`; valid iff
  `1 <= parsed <= remaining`; typed input restricted to digits via regex
  `/^\d+$/` in `handleChange`.
- **Buttons**:
  - `Pack {n}` — disabled unless valid; calls `onConfirm(parsed)`.
  - `Pack All {remaining}` — always enabled; calls `onConfirm(remaining)`.
  - `Cancel` — `onClose()`.
  - Enter key in the input also commits if valid.
- **On confirm** → `handlePackConfirm(qty)` in the parent:
  - if `pendingDrop.dropType === 'empty-space'` → re-opens
    `EmptySpaceDropModal` with the chosen qty (i.e. Space-drop-to-canvas asks
    qty first, then still asks "one box for all / each").
  - if `dropType === 'new-pallet-box'` → creates a **new box on the target
    pallet**, then either opens `SerialPickerModal` (serialized) or calls
    `packOrMerge` (non-serialized) with the chosen qty.
  - otherwise (plain box/pallet-item-zone target) → serialized →
    `SerialPickerModal`; else `packOrMerge`.
- **On cancel**: `setPendingDrop(null)`, no API calls, nothing undone
  (nothing was ever created).

### 1.2 `EmptySpaceDropModal` (inline in `AssemblyWorkspace.jsx`, ~L1812)

- **Trigger**: pool item dropped in the Packing Floor canvas but not over any
  container (`!over && dragData.type==='pool-item'`), and not using the Space
  modifier (or after the modifier's qty was chosen). Also reached from the
  Space-modifier path via `PackQtyModal`.
- **Fields**: none — pure choice buttons.
- **Buttons**:
  - `One box for ALL` (only shown if `qty > 1`) → `handleEmptySpaceDropAll()`.
  - `One box for EACH` (label becomes `Create Box` if `qty === 1`) →
    `handleEmptySpaceDropConfirm()`; `autoFocus`.
  - `Cancel` (footer) → `onClose`.
- **On "EACH"** (`handleEmptySpaceDropConfirm`):
  - Serialized product → `assertAllPicked` gate, then `SerialPickerModal`
    with `targetContainerId: null` (→ one box **per selected serial**).
  - Non-serialized → loop `qty` times creating one new standalone box
    (`number = nextBoxNumber()+i`) each with a single item of `quantity:1`.
    **Has full undo+redo** (`pushUndo` with both fns; redo recomputes a fresh
    `startNum` in case the numbering context changed since undo).
- **On "ALL"** (`handleEmptySpaceDropAll`):
  - Serialized → creates **one** box first, then opens `SerialPickerModal`
    targeting that box (all picked serials land in the single box).
  - Non-serialized → creates one box, one item with `quantity: qty`.
  - **⚠ No `pushUndo` call at all in this function** — this branch is
    silently non-undoable, asymmetric with the "EACH" branch above which
    does support undo/redo. (See §9.)

### 1.3 `PalletDropModal` (inline in `AssemblyWorkspace.jsx`, ~L1844)

- **Trigger**: pool item dropped directly on a `pallet-target`-type droppable
  (the whole pallet card, `containerType==='pallet'`) without the Space
  modifier.
- **Fields**: none.
- **Buttons**:
  - `Unboxed on pallet` → `onConfirm('unboxed')`.
  - `One box for ALL` → `onConfirm('all')`.
  - `One box for EACH` (only if `remaining > 1`) → `onConfirm('each')`.
  - `Cancel` → `onClose`.
- **On confirm** → `handlePalletDrop(mode)`:
  - `'unboxed'`: serialized → serial picker targeting the **pallet id
    itself** (item placed directly on pallet, no box); non-serialized →
    `packOrMerge` directly into the pallet container.
  - `'all'`: creates one new box on the pallet (`nextBoxNumberInPallet`),
    then serial picker or `packOrMerge` into that box.
  - `'each'`: loops creating one box + one 1-qty item per unit on the
    pallet. **⚠ No `pushUndo` call** — this is the second undo-less path in
    the app (see §9). It also does **not** branch for serialized products at
    all — serialized items dropped this way are packed with no
    serial-picker step, silently omitting serial capture (worth flagging).

### 1.4 `PickingRequiredModal` (inline, ~L1880)

- **Trigger**: `assertAllPicked(product, targetContainerId, qty)` returns
  false whenever a **serialized** product's
  `_serial_numbers.length < quantity` (i.e., not all units picked in CW
  yet). This gate runs before every path that would otherwise open
  `SerialPickerModal`.
- **Message**: `"{None of the|Only N of M} \"{desc}\" unit(s) have been
  picked in CW. Please pick all products first."`
- **Fields**: a single checkbox "Show picked inventory for all clients" —
  only rendered if `product.catalogItem?.id` exists (`hasCatalogItem`).
  - Checking it triggers `cwApi.getCatalogPickedSerials(catalogItem.id)`
    (lazy, only fetched once — cached in `allSerials` state) and shows a
    count message: `"{n} of this item available in inventory picked for
    other clients..."` or `"No available picked inventory found..."`.
- **Buttons**:
  - `View All Picked Inventory` (only if checkbox checked and
    `availableCount>0`) → `onProceed(allSerials)`, which re-opens
    `SerialPickerModal` with `preloadedAllSerials` pre-populated (skips its
    own fetch) and `showAll` pre-checked.
  - `OK`/`Cancel` (label depends on whether the "View" button is showing) →
    `onClose()`, aborting the whole pack attempt.
- **On close without proceeding**: nothing happens; the original drag/pack
  action is fully abandoned (no container/item was ever created for this
  path since the gate runs *before* creation).

### 1.5 `SerialPickerModal` (`assembly/SerialPickerModal.jsx`)

- **Trigger**: any pack path for a serialized product, after
  `assertAllPicked` passes (or after `PickingRequiredModal`'s "View All"
  override).
- **Props of note**: `assignedSerials` (Set of serials this product already
  has claimed **for this specific product** across all containers, from
  `assignedSerialsByProduct` memo), `allPackedSerials` (Set across **the
  whole shipment, all products** — `allShipmentPackedSerials` memo),
  `preloadedAllSerials`.
- **List logic**:
  - Default (own list): `ownSet = new Set(product._serial_numbers)`
    filtered to remove any serial already in `assignedSerials`.
  - "Show all" toggle: fetches (or reuses `preloadedAllSerials`)
    `{serial, company, source}[]` via
    `cwApi.getCatalogPickedSerials(catalogItem.id)`; filtered by
    `packedFilter = allPackedSerials ?? assignedSerials` (i.e., in normal
    flow, filtered against **every serial packed anywhere in the
    shipment**, not just this product — prevents double-assigning a serial
    that's already packed under a *different* product line by mistake). In
    split mode (see below) `allPackedSerials` is forced `null` so it falls
    back to per-product `assignedSerials` (which is itself an empty Set —
    see next bullet).
  - Split mode (`splitSourceItem` present): `assignedSerials` is forced to
    `new Set()` by the caller — because the serials being split are already
    "assigned" to the source item and must remain selectable.
- **Selection rule**: `toggleSerial` only allows adding while
  `selected.size < qty`; "Check All"/"Uncheck All" toggles between empty and
  `effectiveSerials.slice(0, qty)`.
- **Buttons**: `Cancel` → `onClose`; `Assign N Serials` (or `Select N` if
  not fully selected) — **disabled unless `selected.size === qty` exactly**
  (`canConfirm`).
- **On confirm** → `onConfirm([...selected])` → `handleSerialPickConfirm`:
  - **Split mode**: removes the selected serials from `splitSourceItem`
    (PATCH `quantity -= splitQty`, `serial_numbers` = remaining JSON), then
    `addItem` a new item on the target with the selected serials.
    Undo-only (no redo).
  - **`targetContainerId === null`** (empty-space per-serial mode): creates
    **one standalone box per serial** (`nextBoxNumber()+i`), each a 1-qty
    item with `serial_numbers: JSON.stringify([serials[i]])`. Undo+redo.
  - Otherwise: `packOrMerge({product, targetContainerId, qty: serials.length, serials})`
    — merges into an existing item for that product in that container
    (appending serials) or creates a new item.

### 1.6 `PackTargetModal` (`assembly/PackTargetModal.jsx`)

- **Trigger**: right-click a pool-row product → "Pack this Item…"
  (`handlePoolPack`), or the batch "Pack N items…" button from a
  multi-select in `ProductPool`. This is the **only** modal that lets you
  pick an *arbitrary existing container* AND choose ALL/EACH in one screen
  (as opposed to drag-and-drop's separate modals per drop-target-type).
- **Fields**:
  - Radio group of target options: `no-container` ("Ship solely in
    manufacturer's packaging" = always one-box-per-unit, forces
    `mode='each'` downstream regardless of the mode state — see
    `effectiveMode` in the handler), `new-box`, `new-pallet-box`, then
    per-existing-pallet: its boxes + a "New box" row, then standalone boxes.
  - `new-box` and `new-pallet-box` and each pallet's implicit "new box" row
    render **ALL/EACH toggle buttons** that appear on hover/selection
    (`buttonRow` helper) — clicking them sets both `selected` and `mode`
    simultaneously via `selectWithMode`.
  - Qty stepper (only when `remaining>0`): `<input type=number min=1
    max=remaining>`, clamped in `onChange`.
- **Buttons**: `Cancel`, `Pack` →
  `onConfirm({ target: selected, mode, qty: clamp(qty,1,remaining) })`.
- **On confirm** → `handlePackTargetConfirm`:
  - `effectiveMode = targetSpec==='no-container' ? 'each' : mode`.
  - **`each` + new-container spec** (`isNewBoxSpec`): batch mode loops one
    box per **line item** (not per unit!) when `batchProducts` is set
    (i.e. multi-select batch pack creates one box per selected product
    line, not one box per unit — a distinct semantic from drag-and-drop's
    "each" which is per-unit); single-item mode loops one box per **unit**.
    Both branches: undo-only (no redo), single `pushUndo` call wrapping the
    whole created-boxes+items batch.
  - **`all` (default)**: resolves/creates the single target container
    first (new box / new pallet+box / new box in existing pallet / an
    existing container id), then either batch-packs each product line into
    it (merge-or-create per line, one combined `pushUndo` with full
    snapshot-based undo+redo) or single-item packs with `packQty =
    modalQty` clamped to `maxRemaining`.
- **On cancel**: `onClose`, no side effects.

### 1.7 `SplitModal` (`assembly/SplitModal.jsx`)

- **Trigger**: context-menu "Split Quantity…" on a packed `ContainerItem`.
- **2-step wizard** (internal `step` state, not two modals):
  - Step 1: qty-to-split-off numeric input, `1 <= qty <= item.quantity-1`
    (Next disabled otherwise). Hint text shows resulting split:
    `"{item.quantity-qty} will remain; {qty} will move..."`.
  - Step 2: radio destination list — same shape as `PackTargetModal`'s
    target list minus the `no-container` option and minus ALL/EACH toggles
    (split is always "move this exact qty as one unit" into one
    destination) — `new-box`, `new-pallet-box`, existing pallet boxes +
    "(New box)" per pallet, standalone boxes. `containers` prop passed in
    already excludes the *source* container (`containers.filter(c =>
    c.id !== splitModal.container.id)` in the parent) so you can't "split
    into the same container."
- **Buttons**: step1 `Cancel`/`Next` (disabled if qty invalid); step2
  `Back`/`Split`.
- **On confirm** → `handleSplitConfirm(item, qty, targetSpec)`:
  resolves/creates target container, then:
  - If the source item has serials → opens `SerialPickerModal` in **split
    mode** (`splitSourceItem: item`) to let the user choose *which* serials
    move.
  - Else → PATCH source item `quantity -= qty`, then `addItem` a new item
    with `quantity: qty` on the target. Full undo+redo.

### 1.8 `ConfirmModal` (`assembly/ConfirmModal.jsx`) — generic yes/no

- Used for: "Clear All" (clearAssembly), pallet/box deletion
  (`requestConfirm` passed down into `BoxBlock`), and (in Documents) the CI
  "Reset overrides" confirmation.
- Single message + `Cancel`/`{confirmLabel}` (danger-styled) button.
  `onConfirm()` then `onClose()` are both invoked on confirm click (in that
  order).

### 1.9 `PalletDeleteModal` (inline in `PalletBlock.jsx`)

- **Trigger**: clicking the trash icon in a pallet header.
- Not a shared `Modal.jsx`-close-on-Escape flow difference — it *is* built
  on `Modal`. Shows counts: `"Pallet N contains X boxes and Y items placed
  directly on the pallet."`
- **Buttons**:
  - `Cancel`.
  - `Retain Boxes as Standalone` (only rendered if `boxCount>0`) →
    `handleDetachBoxes`: deletes pallet-direct items (no undo for those
    specific item deletions — they're gone for good except as part of the
    composite pallet-delete undo below), detaches each box
    (`parent_pallet_id: null`), deletes the pallet row, renumbers remaining
    pallets. Composite undo (one `pushUndo`, undo-only) recreates the
    pallet, reattaches the boxes, and re-adds the direct items.
  - `Delete Pallet [+ All Boxes]` → `handleDeleteAll`: deletes pallet +
    every child box row + their items (relies on cascade at DB layer for
    items, but the frontend also explicitly issues
    `mutations.removeContainer` per box for local state), renumbers
    remaining pallets. Composite undo-only `pushUndo` fully reconstructs
    pallet → boxes → items from a deep snapshot taken before deletion.

---

## 2. Drag-and-drop system

### 2.1 Collision detector precedence (`buildCollisionDetector`, top of `AssemblyWorkspace.jsx`)

```js
function buildCollisionDetector(args) {
  const dragType = args.active?.data?.current?.type
  if (dragType === 'pallet-box') {
    const candidates = args.droppableContainers.filter(c => c.data.current?.type === 'pallet-target')
    return candidates.length ? pointerWithin({ ...args, droppableContainers: candidates }) : []
  }
  const containers = args.droppableContainers.filter(c => c.data.current?.type === 'container')
  const boxHits = pointerWithin({ ...args, droppableContainers: containers.filter(c => c.data.current?.containerType === 'box') })
  if (boxHits.length) return boxHits
  const palletCandidates = containers.filter(c => c.data.current?.containerType === 'pallet')
  return palletCandidates.length ? pointerWithin({ ...args, droppableContainers: palletCandidates }) : []
}
```

- **Dragging a box between pallets** (`dragType === 'pallet-box'`): only
  considers `pallet-target`-typed droppables (the whole pallet card
  outline, id `pallet-target-{palletId}`), using `pointerWithin`. Nothing
  else can catch a box drag — you cannot drop a box "into" another box or
  onto a specific item.
- **Dragging a pool item** (product row): candidates are all
  `type==='container'` droppables. **Boxes always win over pallets** when
  the pointer is physically over a box that lives inside a pallet —
  `boxHits` is checked first and returned immediately if non-empty; the
  pallet's own droppable (which visually spans the whole card, underneath
  its child boxes) is only considered if there is no box hit. This is
  precisely why dropping onto a box nested in a pallet packs into the box,
  not "unboxed on the pallet."
- Both box-droppable (`containerType:'box'`, id = the box's own container
  id) and pallet-body droppable (`containerType:'pallet'`, id = pallet id,
  registered on the pallet's `pallet-direct-zone`/body) use `pointerWithin`
  (pointer position, not full-rect overlap) — a pool item must have its
  pointer literally inside the box/pallet outline.
- **No `over` at all** (pointer outside every droppable but still inside
  the canvas) → treated as an **empty-space drop** (see 2.3).

### 2.2 `handleDragEnd` precedence walk

1. Compute `isInPackingPane` (pointer bounding-box test against
   `packingPaneRef`) **before** any early return, so `DragOverlay`'s
   `dropAnimation` (`null` = snap instantly, `undefined` = animate back to
   source) is set correctly in the same batch dnd-kit clears drag state.
2. Snapshot `snapMod = altRef.current` (the Space-modifier flag) then
   immediately reset it — done *before* branching so a stuck modifier can't
   leak into the next drag (comment explains: an autofocused modal input
   can swallow the Space keyup).
3. **`dragData.type === 'pallet-box'`**: if not dropped in the packing pane
   → no-op (box snaps back). Else: compute `targetPalletId` from
   `over.data.current.palletId` (or `null` = became standalone). No-op if
   same as `origParentPalletId`. New number =
   `max(existing boxes in target scope)+1`. All boxes in the **source**
   scope with a higher original number get decremented by 1 (a direct
   shift, not the shared `computeRenumberOps`). Undo-only.
4. **`!over && dragData.type==='pool-item'`**: if not in packing pane →
   no-op. `remaining = product.quantity - alreadyPlacedQty`; if `<=0` →
   silently returns (no toast). If Space held and `remaining>1` →
   `PackQtyModal` first. Else → `EmptySpaceDropModal`.
5. **`!over` and not a pool-item** (or anything else falling through):
   plain `return` — no-op.
6. **`over` present, `targetContainerId` resolved** from
   `overData.containerId ?? (overData.type==='pallet-box-target' ?
   overData.palletId : null)`:
   - **`dragData.type === 'pool-item'`**: re-checks `isInPackingPane`
     (defensive, dnd-kit can report a stale `over` even if the pointer
     moved outside). `remaining<=0` → toast error "already fully packed",
     abort. If target is a pallet (`containerType==='pallet'`):
     Space+remaining>1 → skip `PalletDropModal`, go straight to
     `PackQtyModal` with `dropType:'new-pallet-box'`; else →
     `PalletDropModal`. If target is a box: Space+remaining>1 →
     `PackQtyModal`; serialized → `assertAllPicked` gate then
     `SerialPickerModal`; else → `packOrMerge` directly (no modal at all —
     plain non-serialized drop into a box is a single silent operation).
   - **`dragData.type === 'container-item'`** and `containerId !==
     targetContainerId`: a re-pack move via `PATCH` on the same item id (no
     delete+recreate) — `updateItem(id, {container_id: targetContainerId})`.
     Undo+redo.

### 2.3 Space "partial-pack" modifier — exact mechanism

```js
useEffect(() => {
  const onKey = (e) => {
    if (tag is INPUT/TEXTAREA/contentEditable) return
    if (e.key === ' ') {
      if (document.body.classList.contains('is-dragging')) e.preventDefault()
      altRef.current = e.type === 'keydown'
      setModActive(e.type === 'keydown')
    }
  }
  window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey)
}, [])
```

- Tracked via a **ref** (`altRef`) for synchronous read inside
  `handleDragEnd` (state would lag one render), mirrored into `modActive`
  state purely for the `DragOverlay` visual (amber border + "Packing
  partial" vs "Packing all" pill).
- `document.body.classList.add('is-dragging')` is toggled by
  `lockScroll()/unlockScroll()` on `onDragStart`/`onDragEnd`/`onDragCancel`
  — `preventDefault()` on the spacebar is **only** applied while a drag is
  active, so Space still works normally (buttons, checkboxes) when idle.
- Consumed exactly once per drop via `const snapMod = altRef.current`
  immediately followed by resetting `altRef.current = false;
  setModActive(false)` — this reset happens **before** any of the
  branching logic, specifically to prevent the flag bleeding into the
  *next* drag if a modal steals focus and eats the keyup.
- Effect: wherever `snapMod && remaining > 1` is true, the code detours to
  `PackQtyModal` (or, for pallet-target drops, straight to it bypassing
  `PalletDropModal`) to ask the user for an exact partial quantity before
  proceeding to the normal target-resolution / serial-picker logic. If
  `remaining === 1`, the modifier has no effect (nothing to partially
  pack).

### 2.4 Drag preview (`DragOverlay`)

- Positioned via a custom modifier `snapTopCenterToCursor` that pins the
  overlay's top-center 8px below the cursor using the *actual rendered*
  overlay size (`overlayNodeRect`), not the dragged row's size —
  explicitly to avoid a "wide table row" offset bug.
- For `pallet-box` drags: renders a mini box-card labeled with
  `dragging.label` ("Moving…").
- For `pool-item`/`container-item` drags: renders description text +
  (pool-item only) a bottom pill reading "Packing partial" (amber, when
  `modActive`) or "Packing all" (blue).

---

## 3. Undo/redo system

### 3.1 Stack entry shape

```js
{ label: string, undo: async () => void | Promise<undoFn|void>, redo: async () => Promise<undoFn> | null }
```

- `pushUndo(label, undoFn, redoFn = null)` prepends
  `{label, undo: undoFn, redo: redoFn}` to `undoStackRef.current`, slices
  to `MAX_UNDO = 20`, mirrors into React state for render, and **clears the
  redo stack** (any new action invalidates future-redo history — standard
  behavior).
- **ID replay across cycles**: because every undo/redo performs real API
  calls that mint *new* database IDs, each closure captures a small
  **mutable capture object** (commonly named `s`) that both the undo and
  redo closures close over, e.g. `const s = { itemId: newItem.id }; const
  undoPack = async () => { ...delete s.itemId... }; const redoPack = async
  () => { const i = await addItem(...); s.itemId = i.id; return undoPack
  }`. `redo()` always **returns a fresh `undo` function** (or in a couple
  of cases `undoPack` itself, since it closes over the same live `s`), and
  `handleRedo` replaces the stack entry's `undo` with whatever `redo()`
  returned (`newUndoFn ?? top.undo`) — this is how the stack stays correct
  across arbitrarily many undo→redo→undo cycles even though every cycle
  deletes and recreates rows with new IDs.
- Some undo closures defensively re-resolve the live item id if the
  captured id doesn't exist in current state (`handleRemoveItem`'s
  `redoRemove`, `packOrMerge`'s `undoPack`) — they search
  `containersRef.current` for an item matching the same `cw_product_id` in
  the same container as a fallback, because the "restore" step (via
  `addItem`) doesn't necessarily reuse the deleted id.

### 3.2 `MAX_UNDO = 20`

Eviction: `[entry, ...stack].slice(0, MAX_UNDO)` — oldest entries silently
fall off the end (no warning to the user).

### 3.3 Failure handling

`handleUndo`/`handleRedo` catch: on error, **both stacks are wiped
entirely** (`undoStackRef.current=[]`, `redoStackRef.current=[]`) and
`mutations.refresh()` (a full container re-fetch) is triggered — the app
gives up on maintaining consistent history after any failed undo/redo step
rather than trying to partially recover.

### 3.4 Keyboard shortcuts

`Ctrl/Cmd+Z` = undo, `Ctrl/Cmd+Y` or `Ctrl/Cmd+Shift+Z` = redo — ignored
while focus is in an `INPUT`/`TEXTAREA`/`contentEditable`.

### 3.5 Coverage matrix (what has undo, what has undo+redo, what has **neither**)

| Action | Undo | Redo |
| --- | --- | --- |
| Add Box / Add Pallet | ✅ | ✅ |
| Move item between containers (drag) | ✅ | ✅ |
| Move box between pallets/standalone (drag) | ✅ | ❌ |
| Empty-space drop → EACH (per-unit boxes) | ✅ | ✅ |
| **Empty-space drop → ALL (one box)** | ❌ | ❌ (no `pushUndo` at all) |
| Pallet drop → unboxed / one-box-ALL | ✅ (via packOrMerge) | ✅ |
| **Pallet drop → one-box-EACH** | ❌ | ❌ (no `pushUndo` at all) |
| Serial pick → per-serial boxes (empty space) | ✅ | ✅ |
| Serial pick → normal container (merge/create) | ✅ | ✅ |
| Serial pick → split mode | ✅ | ❌ |
| Split (non-serial) | ✅ | ✅ |
| `packOrMerge` (merge into existing item / new item) | ✅ | ✅ |
| Remove item from container (context menu & ContainerItem's own ✕) | ✅ | ✅ |
| Remove Unused containers | ✅ | ❌ |
| Batch unpack (from pool selection) | ✅ | ❌ |
| Unpack all of one product (pool context menu) | ✅ | ❌ |
| PackTargetModal → "each" mode (single or batch) | ✅ | ❌ |
| PackTargetModal → "all" mode (single or batch) | ✅ | ✅ |
| Add box to pallet (pallet header +) | ✅ | ✅ |
| Delete box | ✅ | ❌ |
| Delete pallet (either delete-all or detach-boxes) | ✅ | ❌ |
| Clear All (`clearAssembly`) | **irreversible** — calls `clearUndoStack()`, no entry pushed | — |

---

## 4. Container/box numbering — renumber algorithm

Shared helper (used only by "Remove Unused"):

```js
function computeRenumberOps(containers) {
  const ops = []
  const seq = (list) => list.sort((a,b)=>a.number-b.number)
    .forEach((c,i) => { const n=i+1; if (c.number!==n) ops.push({id:c.id, oldNum:c.number, newNum:n}) })
  seq(containers.filter(c=>c.type==='pallet'))
  seq(containers.filter(c=>c.type==='box' && !c.parent_pallet_id))
  const palletIds = [...new Set(containers.filter(c=>c.type==='box'&&c.parent_pallet_id).map(c=>c.parent_pallet_id))]
  palletIds.forEach(pid => seq(containers.filter(c=>c.type==='box'&&c.parent_pallet_id===pid)))
  return ops
}
```

**Three independent numbering scopes**, each renumbered 1..N gap-free,
sorted by current number:

1. Pallets — one global sequence for the whole shipment.
2. Standalone boxes (`parent_pallet_id == null`) — one global sequence.
3. Boxes *within* each individual pallet — a separate sequence **per
   `parent_pallet_id`**.

`BoxBlock.deleteBox` and `PalletBlock.handleDeleteAll/handleDetachBoxes`
each **re-implement this same algorithm inline** (not via the shared
helper) scoped to just their own affected group — e.g. box deletion only
recomputes `toRenumber` for boxes sharing the same `parent_pallet_id` (or
same "standalone" group) as the deleted box; pallet deletion only
recomputes the global pallet sequence. This duplication should be
consolidated in the rebuild but must produce identical results.

**Box move between scopes** (drag a box to a different pallet or to
standalone) does **not** use a full resequence — it computes the new
number as `max(target-scope numbers)+1` and decrements-by-1 every box in
the *source* scope whose number was greater than the moved box's original
number (equivalent net effect to a full resequence of the source scope,
computed directly instead of via sort+reindex).

**Numbering on create** (never through `computeRenumberOps`):

- `nextBoxNumber()` = `max(existing standalone box numbers)+1` (0 → 1 if
  none).
- `nextBoxNumberInPallet(palletId)` = `max(existing box numbers in that
  pallet)+1`.
- `addPallet()`: `num = pallets.length + 1` (count-based, not max-based —
  relies on the invariant that pallet numbers are always
  gap-free/sequential, which the delete-path renumbering guarantees).
- New-pallet-via-a-single-item flows (`new-pallet-box` target in
  `PackTargetModal`/`SplitModal`/pallet-drop modifier) hardcode the new
  pallet's first box as `number: 1` since it's brand new.

**Edge case**: mixing count-based (`pallets.length+1`) and max-based
(`Math.max(...)+1`) numbering assumes the "always renumber to stay
gap-free" invariant holds everywhere; if any future code path ever deletes
a pallet without renumbering, `addPallet` could produce a duplicate
number.

---

## 5. Serial number bookkeeping

### 5.1 "Already assigned" tracking — two different Sets, computed as `useMemo` over `containers`

```js
// per-product: productId → Set(serial strings already placed anywhere in this shipment for that product)
assignedSerialsByProduct = { [cw_product_id]: Set<serial> }   // parses container_items.serial_numbers JSON per item

// shipment-wide: every serial packed for ANY product in this shipment
allShipmentPackedSerials = Set<serial>
```

Both are pure derivations over the live `containers` prop (no separate DB
query) — recomputed on every containers change. Deduplication is simply
"have we seen this serial string in any `container_items.serial_numbers`
JSON array yet" — there's no cross-shipment dedupe on the frontend at all
(that's a backend/CW concern, see 5.3).

`SerialPickerModal` uses `assignedSerials` to hide serials already claimed
for **this product** (own-list mode), and `allPackedSerials`
(shipment-wide) to filter the "show all" cross-client list so a serial
packed under a *different* product line in this same shipment can't be
double-selected.

### 5.2 Blocking condition for `PickingRequiredModal`

```js
const assertAllPicked = (product, targetContainerId, qty) => {
  const pickedQty = (product._serial_numbers || []).length
  const totalQty  = product.quantity || 1
  if (pickedQty >= totalQty) return true
  setPickAlert({ message: ..., product, targetContainerId, qty })
  return false
}
```

`_serial_numbers` is populated **server-side**
(`GET /cw/shipment/{id}/products`) by fetching `pickingShippingDetails` for
every product flagged serialized or already carrying `serialNumberIds`,
then flattening each record's `serialNumber` (comma-joined string) into a
flat list. `assertAllPicked` is called at the very top of *every* code
path that would otherwise open `SerialPickerModal` (drag-to-box,
drag-to-pallet-unboxed/all, empty-space-drop-each/all, PackTargetModal,
PackQtyModal confirm) **except** the pallet-drop "each" mode, which has no
serialized branch at all (see §9).

### 5.3 CW-picked-serials fetch (cross-client "show all")

`GET /cw/catalog/{catalog_id}/picked-serials` →
`cw_client.get_picked_serials_for_catalog`:

- Queries `/procurement/products?conditions=catalogItem/id={id}` (all
  product line items across all tickets/clients for that catalog item),
  then per product fetches `pickingShippingDetails`, keeping only records
  where **`pickedQuantity > 0` AND `shippedQuantity == 0`** (picked but
  not yet shipped = available), splitting the comma-joined `serialNumber`
  field.
- Deduplicated **by serial string only**, first-seen order wins
  (`seen: set[str]`) — if the same physical serial somehow appears under
  two different product/company records, only the first is kept and its
  company/source is what's shown.
- Each result: `{serial, company, source}` where `source` = project name
  if the line is on a Project, else the ticket's `summary`.
