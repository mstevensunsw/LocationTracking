# "Collected by" name on pickup: change record

| | |
|---|---|
| **Solution** | Job Tracking (Location Tracking) starter solution, `recipe.toml` version 2.5.2 |
| **Branch** | `feature-collected-by`, branched from `feature-offcut-pick-list` |
| **Change** | Adds an optional "Collected by" name box to the operator Transfer page, with suggestions of names used before |
| **Date** | November 2026 |
| **Status** | Built and syntax-checked; **not yet tested on a Pi** (see section 6) |

---

## 1. Why this change was made

The client scans completed jobs into a "Picked up" location when one of their customers collects them. They want to record **who** collected each job.

Several regular people collect jobs, but new people turn up too. So a fixed list (for example one sub-location per person) would need an admin every time someone new arrived. Instead:

- Staff type the name, or pick it from a list of names used before at that location.
- The name is saved as a **note** on the job using the existing Notes feature (database table and API added in migration `0009_status_and_notes`), so the dashboard shows it without any dashboard changes.

### Design requirements

- **Barcode scanning must keep working.** The name box never takes focus by itself, and Pi-attached scanners (MQTT) are untouched.
- **Only show the box where it's needed.** Locations are listed in config, and every other location keeps the original form.
- **No database change.** No new model and no migration. One new read-only API view.
- **Quick for one person collecting several jobs:** the name is entered once and kept between scans.
- **Keep the original code:** replaced lines are commented out, not deleted, and all new or changed code is commented. Search for `(collected-by)`, `PICK-LIST VERSION` and `ORIGINAL`.

---

## 2. What the operator sees

At a configured location (e.g. **Picked up**), the Transfer page gains one row **above** the Barcode box:

```
 Collected by [ John Smith                 ] [×]   ← NEW: type, or pick a suggestion
              This name stays filled in for the next scan. Clear it (×) when a different person is collecting.
 Barcode      [ scan or type here          ] [Check]   ← unchanged; still has the cursor
 Item         [ JOB-1042                    ✓ ]
 To           [ Picked up                     ]
              [           Submit              ]
```

**Workflow:** tap the name box → type or choose the name → press Enter (the cursor jumps back to Barcode) → scan each job that person is taking.

**Suggestions:** names previously recorded at this location, newest first. The list ignores upper/lower case and extra spaces, and uses the most recent spelling, so fixing a spelling once fixes the suggestion from then on.

**After Submit:**
- The confirmation toast shows `Collected by: <name>`.
- The name stays filled in for the next scan.

**When the name is cleared:**
- When staff press **×**.
- When the page moves to another location.
- After `collected_by_clear_after_minutes` of no typing and no submits (default 10).

**Auto Submit:** while the name box is **empty**, scans do **not** auto-submit, so a job isn't recorded before staff can enter the name. With a name filled in, scans auto-submit as before (if Auto Submit is on).

**Required or optional:**
- With `collected_by_required: true`, Submit stays greyed out until a name is entered, and the box is highlighted red once a job has been scanned.
- With `false`, staff can submit without a name.

**If saving the name fails:** the move is sent over MQTT and the name is saved by a separate web request, so one can succeed without the other. If the name fails, a "Name not saved" toast tells staff the job was moved but the name wasn't recorded. They can add it on the dashboard instead.

### Where to see it afterwards

1. Open the dashboard at `http://<pi>:8000`. The **Overview** table is the home page.
2. Find the **Picked up** column group. Each location has a heading with its name and item count. If it's missing, use the funnel button at the top to show it. Use the search box to find a job quickly.
3. Each job row has a small **icon square** (status icon, `+` by default), then the job name, then the time. A job with a note at that location shows a **small triangle in the top-right corner of its icon square** (existing behaviour).
4. **Click the icon square**, not the job name (the name opens the job's history page). A pop-up shows **Status** at the top and **Notes** below, including `Collected by: <name>` with the date and time and the location. Notes can be edited or deleted there, e.g. to fix a misspelling.

### Exporting a list (CSV)

**Dashboard → Reports** (sidebar) **→ Collected By**, set Start and End, then **Export CSV**. There is one row per name recorded in that period:

| Column | Notes |
|---|---|
| Collected At | When the name was saved (UTC, the same as the other reports) |
| Item ID / Type / Name | The job |
| Location ID / Name | Where it was collected from, e.g. "Picked up by Benmax" |
| Collected By | The name, without the "Collected by: " prefix |
| Quantity | For jobs tracked as collections (quantity), how many were moved in that pickup. Blank for individually tracked items, or if no matching transfer was found (see below) |

**How Quantity is found:** notes don't store a quantity. The report matches each name to the transfer of the **same job into the same location** closest in time: from 10 minutes before the note to 2 minutes after. Normally they're seconds apart, because the operator page sends both on Submit. Each transfer is matched to one name only, so two pickups of the same job a minute apart each get their own quantity. A name added by hand on the dashboard later gets a blank quantity rather than a wrong one.

---

## 3. Files changed

All paths are relative to `solution_config/source_config/`. Seven files changed; nothing was added or deleted.

### 3.1 `location_sds/django_apps/state/views.py` (backend, job database)

New read-only view `notes_at_location`:

```
GET /status/notes/at/<location_id>?prefix=Collected%20by%3A%20[&limit=200]
→ [ {"name": "John Smith", "last_used": "2026-11-30T03:05:00+00:00", "count": 4}, ... ]
```

- Reads the existing `Note` table. Only notes **at that location** whose text **starts with the prefix** are included, so ordinary dashboard notes never show up as names.
- Names are matched ignoring case and spaces; the newest spelling and time are returned, along with how many times each name was used.
- `limit` (default 200, maximum 1000) caps the list.

**Also added: the `collected_by` report type** in the existing `report` view (`GET /report?type=collected_by&start=…&end=…`), with a helper `collected_by_report_rows()` that matches each name to its transfer for the quantity (see section 2, "Exporting a list"). The State and Transfer report types are unchanged.

### 3.2 `location_sds/django_apps/state/status_urls.py`

One line added: `path("notes/at/<str:location_link>", views.notes_at_location)`. It can't clash with the existing `notes/<str:id>`, because `<str:>` never matches a `/`.

### 3.3 `user_input_ui/config/config.json`

Three keys added (with `_comment_` keys explaining them):

```json
"collected_by_locations": [],
"collected_by_required": false,
"collected_by_clear_after_minutes": 10
```

This also relies on the `db` block that the pick-list change already added.

### 3.4 `user_input_ui/src/api.jsx`

| Added | Purpose |
|---|---|
| `COLLECTED_BY_PREFIX` | `"Collected by: "`, the text every name note starts with. Sent to the backend as `?prefix=` so the two can't drift apart. |
| `useCollectorNames(location_id, enabled)` | Suggestions from the new endpoint. Refreshes every 5 min and after every save. |
| `useSaveCollectedBy()` | POSTs the note to the **existing** `POST /status/notes/<item_id>` endpoint (the one the dashboard uses). Treats HTTP errors as failures. |

### 3.5 `user_input_ui/src/pages/common.jsx`

**New `CollectedByEntry` component**:
- **Input:** a text box plus a browser `<datalist>` for suggestions, with `autoComplete="off"` so the browser's own history pop-up doesn't compete.
- **Buttons and keys:** × clears the name; Enter moves the cursor to the Barcode box.
- **Validation:** shows a red "missing" message when the name is required and empty.
- **Focus:** no `autoFocus`, so it never takes the cursor by itself.

### 3.6 `user_input_ui/src/pages/transfer.jsx`

| Change | Detail |
|---|---|
| Imports | Added `useCollectorNames`, `useSaveCollectedBy`, `CollectedByEntry`. The pick-list import lines are commented out as `PICK-LIST VERSION`. |
| New state | `collected_by` (the name) and `last_activity` (restarts the inactivity timer on Submit). |
| When shown | `show_collected_by` is true when the current destination (`to`) is in `config.collected_by_locations`. |
| Clearing | When the location changes, and after the inactivity timeout (timer restarts on typing and Submit). |
| Auto Submit | `autoSubmit && !picked_item_id` became `autoSubmit && !picked_item_id && !(show_collected_by && !name)`. The previous line is commented out. |
| Submit | After the MQTT send, if a name was entered, posts the note. A failure shows "Name not saved". The toast body now shows the name. |
| Submit button | Also disabled when `collected_by_required` and the name is empty. The previous `disabled=` is commented out. |
| Render | `<CollectedByEntry …/>` placed above `<BarcodeEntry>`, only when `show_collected_by`. |

### 3.7 `dashboard_ui/src/pages/reports.jsx`

One radio option added: **Collected By** (`mode = "collected_by"`), placed after Transfer Events. It uses the existing Start/End fields and the Export CSV button.

### Not changed

- The MQTT message format and topics, and the event handler.
- The database models and migrations.
- The barcode scanning module.
- The rest of the dashboard (it already shows notes; only the Reports page gained an option).
- The pick-list feature, which works alongside this one.
- `recipe.toml`.

---

## 4. Configuration

**From December 2026 the three settings are set on the dashboard** (section 10). `config.json` now only holds the defaults used when nothing is saved there.


Edit `solution_config/source_config/user_input_ui/config/config.json`:

```json
"collected_by_locations": ["loc@12"],
"collected_by_required": false,
"collected_by_clear_after_minutes": 10
```

- **Finding the ID:** open `http://<pi>:8002/id/list/loc`, find the "Picked up" location's `name` and use its `id`.
- **`[]`** hides the box everywhere; the page behaves as it did before this change.
- **Pick-list feature:** if this branch goes to a site that doesn't use the offcut picker, leave `pick_list_locations` as `[]` and it stays hidden.

---

## 5. Installation

The same steps as the pick-list change. Edit files in **`solution_config`**, then in the Shoestring app run **Assemble → Setup → Build → Start**.

- **Three services must be rebuilt:**
  - `location_sds` (job-db), for the suggestions endpoint and the report;
  - `user_input_ui`, for the operator page;
  - `dashboard_ui`, for the Reports option.
  Assemble + Build covers all three.
- **Optional check after Assemble:**
  ```
  grep -rl collected_by_locations ~ 2>/dev/null
  ```
  This should list your `solution_config` copy **and** an assembled copy.
- **Quick API check after Start:** `http://<pi>:8010/status/notes/at/<picked-up-loc-id>` should return `[]`, or a list of names once some have been recorded.

---

## 6. Test checklist

Built and syntax-checked off-site only, so these all need doing on the Pi:

- [ ] At **Picked up**, the "Collected by" box appears **above** Barcode. The cursor still starts in Barcode.
- [ ] Other locations show no name box.
- [ ] Type a new name, press Enter → the cursor moves to Barcode. Scan a job → it does **not** auto-submit if the box is empty; it **does** if a name is filled in and Auto Submit is on.
- [ ] Submit → the toast shows "Collected by: <name>". The name stays in the box for the next scan.
- [ ] Dashboard (port 8000) → Overview → Picked up column: the job's icon square has a small corner triangle; clicking the icon shows the note `Collected by: <name>` (section 2, "Where to see it afterwards").
- [ ] Reload the operator page → the name entered earlier appears as a suggestion as you type.
- [ ] Enter "john smith", later "John Smith" → only one suggestion shows, using the newer spelling.
- [ ] × clears the name. Leaving the page idle for the timeout clears it.
- [ ] Dashboard → Reports → **Collected By** → Export CSV: one row per name, with the job, location, name, and quantity for collection jobs.
- [ ] With `collected_by_required: true`, Submit stays disabled until a name is entered.
- [ ] Stop job-db briefly and submit with a name → "Name not saved" toast appears. (The MQTT message is queued or lost as before; this check is about the warning.)
- [ ] Check suggestions on the **actual tablet or browser** used at the counter (see section 8).
- [ ] Pick-list (if enabled) and Pi scanners still behave as before.

---

## 7. Troubleshooting

| Symptom | Likely cause |
|---|---|
| No name box | `collected_by_locations` is empty or has the wrong ID, or Assemble didn't pick up the change (section 5). |
| Box shows, but no suggestions ever appear | The `db` block is missing from `config.json`, or job-db wasn't rebuilt. Check the API URL in section 5. Some browsers show `<datalist>` suggestions only after you start typing. |
| Note saved but job not visible on the dashboard Overview | The Picked up location or the job's item type is hidden by the filter (funnel button), or the job is on another page of the table. |
| "Name not saved" every time | The browser can't reach port 8010. Check `http://<pi>:8010/status/notes/<any-job-id>` opens. |
| Scans no longer auto-submit at Picked up | Expected while the name box is empty. Enter the name first. |
| A barcode number appears in the name box | The cursor was in the name box when a job was scanned. Clear it with × and rescan. Pressing Enter after typing a name avoids this. |

---

## 8. Known limitations and possible follow-ups

- **Free text, not a register of people.** Suggestions reduce typos but can't prevent them. Misspellings can be fixed on the dashboard, but if notes are edited there they must still start with `Collected by: ` to stay in the suggestions.
- **Two separate writes.** The transfer goes over MQTT and the name goes over the web API. If the name save fails, staff are warned, but nothing retries it automatically.
- **Pi-attached scanners can't record a name**, because they bypass the web page.
- **The Quantity in the report is matched, not stored.** It's reliable for names entered on the operator page at Submit. If a transfer and its name are more than about 10 minutes apart (e.g. the browser's clock is badly wrong, or the name was added later), Quantity is blank.
- **`<datalist>` varies between browsers.** It works on desktop Chrome, Edge and Firefox, and on Chrome for Android. Mobile Safari and Firefox for Android show suggestions less reliably. If the counter device is one of those, a small custom drop-down could replace it.
- **Stale names.** The inactivity timeout is a safety net, not a guarantee. Staff still need the habit of pressing × between customers.
- **Privacy.** This records names of the client's customers' staff. Collect only the name, and make sure the client knows these records are kept and can be edited or deleted on the dashboard.

---

## 9. Reverting

**To switch the feature off without touching code,** set `"collected_by_locations": []` and reassemble. Notes already recorded stay in the database and remain visible on the dashboard.

**To remove it completely:**
1. In each file in section 3, delete the `(collected-by)` additions and uncomment the `PICK-LIST VERSION` / `ORIGINAL` lines they replaced.
2. Remove the three `collected_by_*` keys (and their comments) from `config.json`.
3. Reassemble.

You can also just stay on, or go back to, the `feature-offcut-pick-list` branch.

---

## 10. Follow-up change (December 2026): settings on the dashboard Settings page

**Why.** The Shoestring app can't edit the operator page's `config.json`:
- The `react_ui` module's `meta.toml` has `volume.user_config.ignore = true`, so the page gets no user config.
- Its Dockerfile copies `config/` into the image at Build.

So every change meant hand-editing JSON and rebuilding, and a missing comma left the page stuck on Loading. The three Collected by settings can now be changed on the dashboard instead, with no rebuild.

### Where

**Dashboard (port 8000) → Settings (gear icon) → "Operator page: Collected by"**:
- a tick list of locations, by name;
- a "Name required before Submit" switch;
- "Clear a kept name after N minutes idle" (0 = never).

**Buttons:**
- **Save** stores the values.
- **Use config.json values** removes them, so the operator page goes back to `config.json`.

**Who it applies to:** every operator page, unlike the other options on that page, which are saved in the browser only. Open operator pages pick up a change within 60 seconds, or straight away on reload.

### How it's stored

In job-db's existing `Setting` table, through the existing `/settings/` API. No model change or migration.

| Key | Value (string, max 256 chars) |
|---|---|
| `collected_by_locations` | JSON list, e.g. `["loc@12","loc@15"]` (about 20 locations fit) |
| `collected_by_required` | `"true"` / `"false"` |
| `collected_by_clear_after_minutes` | e.g. `"10"` |

**What the values mean:**
- **Empty string:** not set here, so `config.json` is used. "Use config.json values" saves empty strings.
- **A saved `[]`:** show the box **nowhere**. That's different from not set.
- **Invalid saved data:** ignored, and `config.json` is used.

**Which value wins:** each setting falls back on its own, so a value saved on the dashboard wins and anything not saved comes from `config.json`.

**If job-db can't be reached:** the operator page uses `config.json` and keeps working.

### Things to know

- **They live in the job database, not in a file.** They survive Assemble, Setup, Build, Start and code updates. They're lost if the job-db data folder is deleted or reset, on a fresh install or a new Pi, or if an older data backup is restored. In those cases the page falls back to `config.json`. Record each site's settings in your handover notes.
- **`config.json` is ignored once they're saved.** Editing `config.json` and rebuilding changes nothing until "Use config.json values" is pressed. The `config.json` comment says so.
- **No login.** Anyone who can open the dashboard can change them, the same as the rest of the dashboard.

### Files changed

| File | Change |
|---|---|
| `location_sds/django_apps/state/settings_urls.py` | Added `path("", views.settings, {"key": ""})` so `GET /settings/` returns all settings at once. The view already handled an empty key; there was no route to it. |
| `user_input_ui/src/api.jsx` | Added `COLLECTED_BY_SETTING_KEYS`, `resolveCollectedBySettings()` (dashboard value, else `config.json`) and `useCollectedBySettings()` (refreshes every 60 s). |
| `user_input_ui/src/pages/transfer.jsx` | Reads the three values from `useCollectedBySettings()` instead of `config.json`. The v1 lines are commented out as `COLLECTED-BY v1`. |
| `dashboard_ui/src/api.jsx` | Added `useServerSettings()` and `useSaveServerSettings()`. |
| `dashboard_ui/src/pages/settings.jsx` | Added the `CollectedBySettings` card. The previous import lines are commented out as `ORIGINAL`. |
| `user_input_ui/config/config.json` | Comment only: the values here are defaults. |

The pick-list settings were moved the same way; see section 11.

### Test checklist

- [ ] `http://<pi>:8010/settings/` shows all settings (at least `completed_location`).
- [ ] Dashboard → Settings shows the new card with "Nothing is set here yet…".
- [ ] Tick a Picked up location, Save. Reload the operator page: the Collected by box shows there.
- [ ] Untick it, Save. Within 60 s (or on reload) the box disappears.
- [ ] Turn on "Name required", Save: Submit stays disabled until a name is entered.
- [ ] Press "Use config.json values": the card says nothing is set, and the operator page follows `config.json` again.
- [ ] The other Settings options (Shown Locations, icons) still work.

---

## 11. Follow-up change (December 2026): pick list settings on the dashboard

The pick list's two lists work like the Collected by settings in section 10: set on the dashboard, `config.json` as the fallback.

**Where:** Dashboard → Settings → **"Operator page: Pick list"**, with two tick lists of locations by name, a **Save** button and a **Use config.json values** button.

| Setting (job-db key) | Meaning | Empty / none ticked |
|---|---|---|
| `pick_list_locations` | Shelves offered in **Take from** | Pick list off |
| `pick_list_show_at` | Locations whose Transfer page shows the dropdowns | Every location |

**Storage and fallback:** JSON lists in the existing `Setting` table (max 256 characters each), through the existing `/settings/` API. An empty string means not set, so `config.json` is used. Anything saved on the dashboard wins, each list separately. If job-db can't be reached, `config.json` is used. The same caveats as section 10 apply (survives rebuilds, lost if the job-db data is reset, `config.json` ignored once saved, no login).

**Behaviour to know:** saving with **no** shelves ticked switches the pick list off on every operator page, even if `config.json` lists shelves. Use **Use config.json values** to hand control back to `config.json`.

### Files changed

| File | Change |
|---|---|
| `user_input_ui/src/api.jsx` | Added `PICK_LIST_SETTING_KEYS`, `resolvePickListSettings()` and `usePickListSettings()` (shares the one `/settings/` request with Collected by). |
| `user_input_ui/src/pages/transfer.jsx` | The pick list reads its two lists from `usePickListSettings()`. Previous lines are commented out. |
| `dashboard_ui/src/pages/settings.jsx` | Added the `PickListSettings` card and a shared `LocationChecklist` component. File keeps its CRLF line endings. |
| `user_input_ui/config/config.json` | Comment only: values are defaults. |

No backend change; the `/settings/` route was added in section 10.

### Test checklist

- [ ] Dashboard → Settings shows the Pick list card ("Nothing is set here yet" if nothing saved).
- [ ] Tick a shelf under Take from and one location under Show at, Save. On the operator page, the dropdowns appear only at that location and list only that shelf.
- [ ] Untick everything under Show at, Save: dropdowns appear at every location.
- [ ] Untick everything under Take from, Save: no dropdowns anywhere.
- [ ] Use config.json values: the operator page follows `config.json` again.
- [ ] Collected by settings are unaffected by saving or clearing the pick list card, and vice versa.
