# Pick-list dropdown for offcut storage: change record

| | |
|---|---|
| **Solution** | Job Tracking (Location Tracking) starter solution, `recipe.toml` version 2.5.1 |
| **Change** | Adds a "Take from / Pick item" dropdown to the operator Transfer page |
| **Date** | November 2026 |
| **Status** | Installed and confirmed working on site |

---

## 1. Why this change was made

The site tracks offcuts of flat metal sheet for the laser cutter. Each offcut is an *individual* item with its own name (for example `AL3-0412`). When an operator took an offcut out of storage, they had to type its name into the Barcode box on the Transfer page. Typos either failed to match or matched the wrong offcut, and that put the records out of step with the shelves.

With this change, the operator can choose the storage shelf, then pick the offcut from a list of what the system says is on that shelf. Nothing has to be typed.

### Design requirements

- **Barcode scanning must keep working.** That covers scanners attached to the Pi (which go over MQTT and are untouched by this change) and keyboard-style scanners used with the web form.
- **Only show the dropdown where it's needed.** Two config lists: the shelves to take **from** (`pick_list_locations`), and the destinations whose Transfer page **shows** the dropdown (`pick_list_show_at`, added December 2026; see section 10). Every other location keeps the original scan-only form.
- **List only what's actually recorded on the shelf,** so offcuts that have already been used up can't be picked.
- **Keep the original code:** replaced lines are commented out, not deleted, and all new or changed code has explanatory comments (search for `ADDED`, `CHANGED` and `ORIGINAL`).

---

## 2. What the operator sees

On the Transfer page (`http://<pi>/` → choose a location → **Transfer Item(s)**), two new rows appear directly below the Barcode box:

```
 Barcode    [ scan or type here           ] [Check]   ← unchanged; still has the cursor
 Take from  [ Offcut shelf 1            ▾ ]           ← NEW: choose the shelf
 Pick item  [ AL3-0412                  ▾ ]           ← NEW: offcuts on that shelf, A–Z
 Item       [ AL3-0412                  ✓ ]           ← unchanged; appears once an item is chosen
 To         [ Laser cutter                ]           ← unchanged
            [           Submit            ]
```

**How the two new dropdowns behave:**
- **Take from** lists only the locations set in `pick_list_locations` (see section 4). The current destination is left out of this list.
- **With one storage location configured**, it's selected automatically.
- **With several**, the operator chooses one.

**Pick item:**
- Lists the items currently recorded at the chosen location, sorted by name with numbers in natural order (2 before 10).
- Product types (items counted by quantity) show their quantity, e.g. `Sheet 3mm (qty 4)`.
- Shows "Nothing recorded at this location" when the shelf is empty in the system.

**How scanning and picking interact:**
- **Only one source at a time.** Scanning or typing a barcode clears any picked item, and picking an item clears the Barcode box.
- **Auto Submit is skipped for picked items.** A mis-tap in a long list of similar names would otherwise be recorded instantly, so the operator sees the name and presses Submit to confirm. Scanned barcodes still auto-submit as before.

**Keeping the list up to date:**
- **After Submit**, the list refreshes about 1 second later (the transfer is processed over MQTT), so the moved offcut disappears. The selected shelf stays selected so several offcuts can be taken in a row.
- **Changes made elsewhere** (other operators, barcode scanners) show up because the list re-checks every 15 seconds.

---

## 3. Files changed

All paths are relative to `solution_config/source_config/`. Five files changed; nothing was added or deleted.

### 3.1 `location_sds/django_apps/state/views.py` (backend, job database)

The `atLocLink` view (`GET /state/at/<location_id>`) now excludes rows with a quantity of exactly 0.

```python
# q = Q(end__isnull=True)                       # ORIGINAL, commented out
q = Q(end__isnull=True) & ~Q(quantity=0)        # CHANGED
```

- **Individual items** (offcuts) store quantity as `NULL`. Django's `~Q(quantity=0)` keeps NULL rows, so every offcut is still returned.
- **Product types** whose stock has reached 0 no longer appear as phantom entries.
- This is the same filter the existing `/state/` endpoint (`query_all_state`) already used.
- **Side effect:** the dashboard's per-location "Current State" panel (port 8000) uses the same endpoint, so it also stops listing zero-quantity product types.

### 3.2 `user_input_ui/config/config.json` (operator page config)

Two keys added:

```json
"db": { "host": "", "port": 8010 },
"pick_list_locations": []
```

- **`db`** tells the operator page where the job database API is. The page previously only knew about the identity service (port 8002). This block is copied from `dashboard_ui/config/config.json`, and the port must match `[service_module.job-db] ports.db.api` in `recipe.toml`.
- **`pick_list_locations`** lists the shelves the operator can take **from** (see section 4). It does **not** control which pages show the dropdown; see `pick_list_show_at` in section 10.

JSON doesn't support comments, so notes are stored in `_comment...` keys, which the page ignores.

### 3.3 `user_input_ui/src/api.jsx` (data-fetching hooks)

| Added | Purpose |
|---|---|
| `get_db_url(config)` | Builds `host:port` for the job database from the `db` block. Copied from the dashboard. |
| `useItemById(id)` | Looks up one item by its internal ID (`/id/<id>` on port 8002), so a picked item is identified exactly, without text matching. Returns the same shape as the existing barcode lookup. |
| `useStateAt(location_id)` | `GET /state/at/<location_id>` on port 8010: what's currently at a location. Re-fetches every 15 s. |
| `useItemsById(ids)` | Gets names for a list of IDs in **one** request (`/id/?id=a&id=b…` on port 8002), not one request per offcut. |

The existing functions are unchanged.

### 3.4 `user_input_ui/src/pages/common.jsx` (shared form components)

- The import line now also brings in `useStateAt` and `useItemsById`. The original import is commented out.
- **New `PickFromLocation` component**, which renders the **Take from** and **Pick item** rows.
- **It deliberately has no `ref` and no `autoFocus`.** It must never take keyboard focus, so a keyboard-style scanner always types into the Barcode box.
- **It renders nothing when no pick-list locations apply**, so other locations look exactly as before.

### 3.5 `user_input_ui/src/pages/transfer.jsx` (Transfer page)

| Change | Detail |
|---|---|
| Imports | Added `useQueryClient`, `useConfig`, `useItemById`, `PickFromLocation`. Original import lines are commented out. |
| New state | `pick_from` (chosen storage location) and `picked_item_id` (chosen item). |
| Item source | `current_item` was previously the barcode lookup result. It's now `picked_item_id ? picked_item : barcode_item`. The rest of the page (item display, focus handling, Submit) uses `current_item` unchanged. |
| Pick locations | Read from `config.pick_list_locations`, excluding the current destination. Auto-selected when exactly one remains. |
| Product types | If a quantity-tracked item is picked, **From** is filled in automatically with the Take-from location. |
| Mutual clearing | `handle_pick_item` clears the barcode; `handle_barcode_submit` clears the picked item. |
| Auto Submit | `if (autoSubmit)` became `if (autoSubmit && !picked_item_id)`. The original is commented out. |
| After Submit | Also clears `picked_item_id`, and refreshes the stock list after 1 s. |
| Render | `<PickFromLocation …/>` is placed between `<BarcodeEntry>` and `<DisplayItem>`. |

### Not changed

- The MQTT message format and topics.
- The event handler, the database models and migrations.
- The barcode scanning module and the dashboard code.
- `recipe.toml`.

No database migration is needed.

---

## 4. Configuration

Edit `solution_config/source_config/user_input_ui/config/config.json`:

```json
"pick_list_locations": ["loc@3", "loc@5", "loc@7"]
```

- **Finding IDs:** open `http://<pi>:8002/id/list/loc` in a browser. Each entry has a `name` and an `id`; use the `id`.
- **One entry per storage location** (for example, one per shelf). Each shelf must exist as its own location in the identity service, and offcuts must be recorded onto the correct shelf.
- **`[]` (empty) hides the dropdown everywhere.** The page then behaves exactly as before this change.
- **Where the dropdown appears:** set `pick_list_show_at` (section 10), e.g. `["loc@2"]` for the laser cutter only. Left empty, the dropdown appears on the Transfer page of **every** location (a shelf's own page lists only the other shelves).

---

## 5. Installation

Edit files in **`solution_config`**, not in the assembled solution folder. The Shoestring app rebuilds the assembled folder from `solution_config`, so edits made only to the assembled copy are overwritten on the next assemble.

1. **Copy the five files** in section 3 into `solution_config/source_config/`, replacing the existing ones, or replace the whole `solution_config` folder with the one from this package.
2. **Set `pick_list_locations`** (section 4).
3. **In the Shoestring app, run Assemble → Setup → Build → Start.**
   - Assemble is needed because the changes are in `solution_config`; Build on its own uses the existing assembled copy.
   - Assemble may ask the configuration questions again (for example, the barcode scanner settings). Answer them the same as the original install.
4. **Optional check after Assemble, before Build:**
   ```
   grep -rl pick_list_locations ~ 2>/dev/null
   ```
   This should list your `solution_config` copy **and** an assembled copy. If only the `solution_config` path appears, the changes weren't carried across.

---

## 6. Test checklist

- [ ] The Transfer page opens with the cursor in the Barcode box.
- [ ] **Take from** and **Pick item** appear below the Barcode box at a non-storage location (e.g. Laser cutter).
- [ ] **Take from** lists the configured shelves.
- [ ] **Pick item** shows offcut **names**, not raw IDs like `prod_id@42`.
- [ ] Picking an offcut shows it in the **Item** row with a tick, and it does **not** auto-submit.
- [ ] After Submit, the offcut disappears from the list within about 1 s, and the cursor returns to the Barcode box.
- [ ] Scanning a barcode clears any picked item, and auto-submits if Auto Submit is on.
- [ ] Locations not in `pick_list_show_at` show the original form with no new rows (when `pick_list_show_at` is set; see section 10).
- [ ] Pi-attached scanners still move items as before.

---

## 7. Troubleshooting

| Symptom | Likely cause |
|---|---|
| No new dropdowns anywhere | `pick_list_locations` is empty or has wrong IDs, or the rebuild didn't pick up the changes (see section 5, step 4). |
| "Error loading items" | The browser can't reach the job database. Check that `http://<pi>:8010/state/at/<id>` opens and returns data. |
| Raw IDs instead of names | The name lookup on port 8002 failed. Check that `http://<pi>:8002/id/list/loc` opens. |
| An offcut is on the shelf but not in the list | It wasn't recorded onto that shelf (or was recorded on a different one). Record it in, then it will appear. |
| "Nothing recorded at this location" | Nothing is recorded at that location in the system. |

---

## 8. Known limitations and possible follow-ups

- **One shelf at a time:** the operator has to know which shelf an offcut is on. An "All shelves" option, with each item labelled by its shelf, could be added in `common.jsx`.
- **Accuracy depends on the records.** The list shows what has been recorded, not a physical count. Offcuts that are moved without being recorded won't appear on the right shelf.
- **Existing issue, not fixed by this change:** in `transfer.jsx`, `item_error` is never set, so a barcode that isn't found shows no error message.
- **Labelling suggestion:** marking a QR code or ID on each offcut with the laser cutter when it's cut would let operators scan instead of pick, with the dropdown kept as a backup.

---

## 9. Reverting

**To switch the feature off without touching code,** set `"pick_list_locations": []` and reassemble.

**To remove it completely:**
1. In each file in section 3, delete the `ADDED`/`CHANGED` lines and uncomment the `ORIGINAL` lines.
2. Restore the original `config.json` (the original has no `db` or `pick_list_locations` keys).
3. Reassemble: Assemble → Setup → Build → Start.

---

## 10. Correction and follow-up change (December 2026): `pick_list_show_at`

**Correction.** Earlier versions of this record said that only the locations in `pick_list_locations` show the dropdown. That was wrong. `pick_list_locations` is the list of shelves to take **from**, and the code showed the dropdown on the Transfer page of **every** location (leaving the current location out of the Take from list). The wording in sections 1, 3.2, 4 and 6 has been corrected.

**Change.** A new config key limits where the dropdown appears:

```json
"pick_list_locations": ["loc@3", "loc@5"],
"pick_list_show_at": ["loc@2"]
```

- `pick_list_show_at`: destination location IDs whose Transfer page shows **Take from / Pick item** (e.g. the laser cutter).
- **Missing or `[]`:** the dropdown shows at every location, exactly as before, so existing installs don't change until the key is set.

**Code:** `user_input_ui/src/pages/transfer.jsx`. `pick_locations` is now empty unless the current destination is in `pick_list_show_at` (or that list is empty). The previous line is commented out as `ORIGINAL pick-list version`. `config.json` gains the key plus a `_comment_` line. No other files changed.
