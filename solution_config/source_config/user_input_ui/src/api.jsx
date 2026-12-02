import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query"
import APIBackend from 'core/RestAPI'

class APIException extends Error {
    constructor(message, code = code, payload = undefined, name = "PayloadError") {
        super(message);
        this.message = message
        this.name = name;
        this.payload = payload
        this.code = code
    }
}

// Builds "host:port" for the IDENTITY service (identity-sds, port 8002 by default)
// from the "api" block of config/config.json. Unchanged.
function get_url(config) {
    return (config.api.host ? config.api.host : window.location.hostname) + (config.api.port ? ":" + config.api.port : "")
}

// ADDED - builds "host:port" for the JOB DATABASE (job-db, port 8010 by default)
// from the new "db" block of config/config.json. This is the service that knows
// which items are currently at which location. Copied from dashboard_ui/src/api.jsx.
// If "host" is empty, the hostname the page was loaded from is used (normally the Pi).
function get_db_url(config) {
    return (config.db.host ? config.db.host : window.location.hostname) + (config.db.port ? ":" + config.db.port : "")
}

export function useConfig() {
    return useQuery(
        {
            queryKey: ['config'],
            queryFn: async () => APIBackend.api_get('http://' + document.location.host + '/config/config.json'),
            select: (data) => (data.payload)
        }
    )
}

export function useLocationList() {
    let { data: config } = useConfig()
    return useQuery(
        {
            queryKey: ['location_list'],
            queryFn: async () => APIBackend.api_get('http://' + get_url(config) + '/id/list/' + config.locations.tag),
            select: (data) => (data.payload)
        }
    )
}

export function useBarcodeDetails(barcode) {
    let { data: config } = useConfig()
    let search_params = new URLSearchParams();
    search_params.append("identifier", barcode)
    search_params.append("full", "true")

    return useQuery(
        {
            queryKey: ['item_details', { barcode: barcode }],
            queryFn: async () => APIBackend.api_get('http://' + get_url(config) + '/id/get/' + config.api.type + "?" + search_params.toString()).then(
                result => {
                    if (result.status === 404) {
                        throw new APIException("Not Found",result.status,result.payload)
                    } else if (result.status >= 400) {
                        throw new APIException("API Error",result.status,result.payload)
                    } else {
                        return result
                    }
                }),
            select: (data) => (data.payload),
            retry: (failureCount, error) => {
                if (error instanceof APIException)
                    return false
                return failureCount<3
            },
            enabled: !!barcode
        }
    )
}

// ADDED - look up ONE item by its internal id (e.g. "prod_id@42") rather than by a
// barcode/identifier string. Used when the operator picks an offcut from the
// "Take from" dropdown: the dropdown already knows the exact id, so there is no
// typed text that could be misspelled.
// Returns the same shape as useBarcodeDetails (name, description, id, individual, type)
// because /id/<id> uses the same "full" serializer by default.
export function useItemById(item_id) {
    let { data: config } = useConfig()
    return useQuery(
        {
            queryKey: ['item_by_id', { id: item_id }],
            queryFn: async () => APIBackend.api_get('http://' + get_url(config) + '/id/' + encodeURIComponent(item_id)).then(
                result => {
                    // Same error handling pattern as useBarcodeDetails above.
                    if (result.status >= 400) {
                        throw new APIException("API Error", result.status, result.payload)
                    }
                    return result
                }),
            select: (data) => (data.payload),
            retry: (failureCount, error) => {
                // Don't retry a genuine "not found" / API error - only network failures.
                if (error instanceof APIException)
                    return false
                return failureCount < 3
            },
            // Only run once the config has loaded AND an item has been picked.
            enabled: !!config && !!item_id
        }
    )
}

// ADDED - list what the job database says is CURRENTLY at a location.
// Calls GET /state/at/<location_id> on job-db. Each entry looks like:
//   { record_id, item_id, location_link, start, end, quantity }
// (quantity is null for individual items such as offcuts).
// Note: entries contain item ids only, not names - see useItemsById below for names.
export function useStateAt(location_id) {
    let { data: config } = useConfig()
    return useQuery(
        {
            queryKey: ['state_at', { id: location_id }],
            queryFn: async () => APIBackend.api_get('http://' + get_db_url(config) + '/state/at/' + encodeURIComponent(location_id)),
            select: (data) => (data.payload),
            // Re-check every 15 s so offcuts moved by other people / barcode scanners
            // appear or disappear without the operator refreshing the page.
            refetchInterval: 15000,
            // Only run once config has loaded, it has a "db" block, and a location is chosen.
            enabled: !!config?.db && !!location_id
        }
    )
}

// ADDED - fetch names (and the individual flag) for a list of item ids in ONE request.
// Calls GET /id/?id=a&id=b&... on the identity service (handled by getID() in
// identity_manager/views.py), instead of one request per offcut.
// Returns an object keyed by id: { "prod_id@42": {name, id, individual, ...}, ... }
export function useItemsById(id_list) {
    let { data: config } = useConfig()
    const ids = id_list ?? []
    const search_params = new URLSearchParams()
    ids.forEach(id => search_params.append("id", id))

    return useQuery(
        {
            // Sorted copy in the key so the same set of ids in a different order
            // re-uses the cached result.
            queryKey: ['items_by_id', { ids: [...ids].sort() }],
            queryFn: async () => APIBackend.api_get('http://' + get_url(config) + '/id/?' + search_params.toString()),
            // Convert the returned array into a lookup object keyed by id.
            select: (data) => (data.payload ?? []).reduce((acc, item) => ({ ...acc, [item.id]: item }), {}),
            // Only run once config has loaded and there is at least one id to look up.
            enabled: !!config && ids.length > 0
        }
    )
}



// ===========================================================================
// ADDED - "Collected by" feature (branch feature-collected-by)
// ===========================================================================

// Text written at the start of every "Collected by" note. The suggestions list below
// only reads notes that start with this, so ordinary dashboard notes are never offered
// as names. Must match COLLECTED_BY_DEFAULT_PREFIX in location_sds .../state/views.py
// (it is also sent explicitly as ?prefix= so the two can't silently drift apart).
export const COLLECTED_BY_PREFIX = "Collected by: "

// ADDED - names previously recorded as "Collected by" at a location, most recent first.
// Calls GET /status/notes/at/<location_id>?prefix=... on job-db (port 8010).
// Returns [{ name, last_used, count }, ...] - used to fill the suggestions list.
export function useCollectorNames(location_id, enabled = true) {
    let { data: config } = useConfig()
    const search_params = new URLSearchParams()
    search_params.append("prefix", COLLECTED_BY_PREFIX)
    return useQuery(
        {
            queryKey: ['collector_names', { id: location_id }],
            queryFn: async () => APIBackend.api_get('http://' + get_db_url(config) + '/status/notes/at/' + encodeURIComponent(location_id) + '?' + search_params.toString()),
            select: (data) => (data.payload ?? []),
            // Names rarely change mid-shift; refresh every 5 min (and after each save, below).
            refetchInterval: 300000,
            enabled: enabled && !!config?.db && !!location_id
        }
    )
}

// ADDED - save a "Collected by" note against an item at a location.
// Uses the EXISTING notes endpoint (POST /status/notes/<item_id>), the same one the
// dashboard's Notes panel uses, so the note appears there with no dashboard changes.
// Usage: save.mutateAsync({ item_id, location_id, name })
export function useSaveCollectedBy() {
    let { data: config } = useConfig()
    let queryClient = useQueryClient()
    return useMutation(
        {
            mutationFn: async ({ item_id, location_id, name }) => {
                const result = await APIBackend.api_post(
                    'http://' + get_db_url(config) + '/status/notes/' + encodeURIComponent(item_id),
                    { note_id: null, location: location_id, text: COLLECTED_BY_PREFIX + name.trim() }
                )
                // Same error pattern as the lookups above: treat HTTP errors as failures.
                if (result?.status >= 400) {
                    throw new APIException("API Error", result.status, result.payload)
                }
                return result
            },
            onSuccess: (result, { item_id, location_id }) => {
                // Refresh the suggestions (a brand-new name should now be offered) and
                // the item's notes in case a dashboard on the same browser is caching them.
                queryClient.invalidateQueries({ queryKey: ['collector_names', { id: location_id }] })
                queryClient.invalidateQueries({ queryKey: ['notes', { tag_id: item_id }] })
            }
        }
    )
}


// ===========================================================================
// ADDED (collected-by, dashboard settings) - read the "Collected by" settings that
// can be set on the dashboard Settings page (stored in job-db's Setting table via
// the existing /settings/ API), falling back to config.json for anything not set.
// ===========================================================================

// Setting keys in job-db. Values are stored as strings (Setting.value, max 256 chars):
//   collected_by_locations           JSON list, e.g. '["loc@12","loc@15"]'
//   collected_by_required            "true" / "false"
//   collected_by_clear_after_minutes e.g. "10"
// An EMPTY string means "not set here" -> use config.json. (A saved '[]' means
// "show the box nowhere", which is different from not set.)
export const COLLECTED_BY_SETTING_KEYS = {
    locations: "collected_by_locations",
    required: "collected_by_required",
    clear_after_minutes: "collected_by_clear_after_minutes",
}

// Turns the raw /settings/ response plus config.json into the values the page uses.
// Each value also reports where it came from ("dashboard" or "config.json").
export function resolveCollectedBySettings(server = {}, config = {}) {
    const has = (key) => typeof server?.[key] === "string" && server[key].trim() !== ""

    let locations = config?.collected_by_locations ?? []
    let locations_source = "config.json"
    if (has(COLLECTED_BY_SETTING_KEYS.locations)) {
        try {
            const parsed = JSON.parse(server[COLLECTED_BY_SETTING_KEYS.locations])
            if (Array.isArray(parsed)) {
                locations = parsed
                locations_source = "dashboard"
            }
        } catch (err) {
            console.error("collected_by_locations setting is not valid JSON - using config.json", err)
        }
    }

    let required = !!config?.collected_by_required
    let required_source = "config.json"
    if (has(COLLECTED_BY_SETTING_KEYS.required)) {
        required = server[COLLECTED_BY_SETTING_KEYS.required].trim().toLowerCase() === "true"
        required_source = "dashboard"
    }

    let clear_after_minutes = Number(config?.collected_by_clear_after_minutes ?? 10)
    let clear_source = "config.json"
    if (has(COLLECTED_BY_SETTING_KEYS.clear_after_minutes)) {
        const n = Number(server[COLLECTED_BY_SETTING_KEYS.clear_after_minutes])
        if (Number.isFinite(n) && n >= 0) {
            clear_after_minutes = n
            clear_source = "dashboard"
        }
    }

    return {
        locations, required, clear_after_minutes,
        sources: { locations: locations_source, required: required_source, clear_after_minutes: clear_source }
    }
}

// Hook for the Transfer page. Re-checks every 60 s, so a change saved on the
// dashboard reaches open operator pages within a minute (or straight away on reload).
// If job-db can't be reached, config.json values are used and the page still works.
export function useCollectedBySettings() {
    let { data: config } = useConfig()
    let { data: server, isSuccess } = useQuery(
        {
            queryKey: ['server_settings'],
            queryFn: async () => APIBackend.api_get('http://' + get_db_url(config) + '/settings/'),
            select: (data) => (data?.payload && typeof data.payload === "object" ? data.payload : {}),
            refetchInterval: 60000,
            retry: 1,
            enabled: !!config?.db
        }
    )
    return { ...resolveCollectedBySettings(isSuccess ? server : {}, config), loaded: isSuccess }
}


// ===========================================================================
// ADDED (pick-list, dashboard settings) - the pick list's two location lists can be
// set on the dashboard Settings page (job-db Setting table, /settings/ API) and fall
// back to config.json for anything not saved there. Same pattern as Collected by.
//   pick_list_locations  JSON list of shelf ids to take FROM, e.g. '["loc@3","loc@5"]'
//   pick_list_show_at    JSON list of destinations whose Transfer page shows the
//                        dropdowns; empty list = every location
// An empty string means "not set here" -> use config.json. A saved '[]' for
// pick_list_locations means "pick list off"; for pick_list_show_at it means everywhere.
// ===========================================================================
export const PICK_LIST_SETTING_KEYS = {
    locations: "pick_list_locations",
    show_at: "pick_list_show_at",
}

export function resolvePickListSettings(server = {}, config = {}) {
    const read = (key, fallback) => {
        const raw = server?.[key]
        if (typeof raw === "string" && raw.trim() !== "") {
            try {
                const parsed = JSON.parse(raw)
                if (Array.isArray(parsed)) return { value: parsed, source: "dashboard" }
            } catch (err) {
                console.error(key + " setting is not valid JSON - using config.json", err)
            }
        }
        return { value: fallback ?? [], source: "config.json" }
    }
    const locations = read(PICK_LIST_SETTING_KEYS.locations, config?.pick_list_locations)
    const show_at = read(PICK_LIST_SETTING_KEYS.show_at, config?.pick_list_show_at)
    return {
        locations: locations.value,
        show_at: show_at.value,
        sources: { locations: locations.source, show_at: show_at.source }
    }
}

// Shares the ['server_settings'] query with useCollectedBySettings, so both are one request.
export function usePickListSettings() {
    let { data: config } = useConfig()
    let { data: server, isSuccess } = useQuery(
        {
            queryKey: ['server_settings'],
            queryFn: async () => APIBackend.api_get('http://' + get_db_url(config) + '/settings/'),
            select: (data) => (data?.payload && typeof data.payload === "object" ? data.payload : {}),
            refetchInterval: 60000,
            retry: 1,
            enabled: !!config?.db
        }
    )
    return { ...resolvePickListSettings(isSuccess ? server : {}, config), loaded: isSuccess }
}
