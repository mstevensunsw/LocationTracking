import Button from 'react-bootstrap/Button'
import Spinner from 'react-bootstrap/Spinner'
import { Form, InputGroup } from 'react-bootstrap';
// ORIGINAL import (kept for reference) - only the location list was needed before.
// import { useLocationList } from 'app/api';
// CHANGED - also import the new hooks used by PickFromLocation (bottom of this file):
//   useStateAt   -> what is currently at a location (job-db, port 8010)
//   useItemsById -> names for those items in one request (identity-sds, port 8002)
import { useLocationList, useStateAt, useItemsById } from 'app/api';

export function BarcodeEntry({ submit, barcode, setBarcode, barcodeRef, button_text = "Check" }) {
    return <InputGroup className="mb-3">
        <InputGroup.Text style={{ width: "7em" }}><i className='bi bi-upc-scan me-1' />Barcode</InputGroup.Text>
        <Form.Control
            ref={barcodeRef}
            placeholder="Barcode"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value.trim())}
            onKeyDown={(event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    submit(barcode);
                }
            }}
        />
        <Button variant="primary" onClick={() => submit(barcode)}>
            {button_text}
        </Button>
    </InputGroup>
}

export function DisplayItem({ item, pending = false, error, classes = "mb-3", button_text, handleButtonClick }) {


    let form_value = ""
    let form_disabled = false
    let text_value = ""
    if (error) {
        form_value = error
        form_disabled = true
        text_value = <i className='bi bi-exclamation-triangle' />
    } else if (pending) {
        text_value = <Spinner animation="border" variant="secondary" size="sm" />
    } else if (item) {
        form_value = item.name
        form_disabled = true
        text_value = <i className='bi bi-check2' />
    } else if (item === undefined) {
        return ""
    }

    let end_segement = <InputGroup.Text>{text_value}</InputGroup.Text>
    if (form_disabled && button_text) {
        let variant = error ? "danger" : "outline-secondary"
        end_segement = <Button variant={variant} onClick={handleButtonClick}>{button_text}</Button>
    }

    return <InputGroup className={classes}>
        <InputGroup.Text style={{ width: "7em" }}><i className={'bi me-1 ' + (item?.individual ? "bi-tag" : "bi-box")} />Item</InputGroup.Text>
        <Form.Control value={form_value} readOnly disabled={form_disabled} />
        {end_segement}
    </InputGroup>
}

export function SelectLocation({
    show = true,
    fixed_location,
    filtered_location,
    location_value,
    setLocation,
    input_field_ref,
    label = "Location",
    inbound = false,
    outbound = false,
    default_label = "Select ...",
    default_selectable = false,
    classes = "mb-3" }) {
    let { data: location_list, isLoading } = useLocationList()

    if (!show || isLoading) {
        return ""
    }

    let content = ""

    let icon = ""
    if (inbound)
        icon = "bi-box-arrow-in-down-right"
    if (outbound)
        icon = "bi-box-arrow-up-right"

    if (fixed_location) {
        content = <Form.Control value={fixed_location.name} disabled />
    } else {
        content = <Form.Select ref={input_field_ref} value={location_value} onChange={(event) => setLocation(event.target.value)}>
            <option disabled={!default_selectable} value="">{default_label}</option>
            {location_list.map(loc => (
                loc.id !== filtered_location?.id ? <option key={loc.id} value={loc.id}>{loc.name}</option> : ""
            ))}
        </Form.Select>
    }
    return <InputGroup className={classes}>
        <InputGroup.Text style={{ width: "7em" }}><i className={('bi me-1 ' + icon)} />{label}</InputGroup.Text>
        {content}
    </InputGroup>
}

export function SetQuantity({ item, quantity, setQuantity, quantityRef, submitRef, classes = "mb-3" }) {
    if (item === undefined || item.individual) {
        return ""
    }
    return <InputGroup className={classes}>
        <InputGroup.Text style={{ width: "7em" }}><i className='bi bi-box me-1' />Quantity</InputGroup.Text>
        <Form.Control
            ref={quantityRef}
            type="text"
            value={quantity}
            onChange={(event) => (setQuantity(event.target.value.replace(/\D/, '')))}
            onKeyDown={(event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    submitRef.current.focus()
                }
            }}
        />
    </InputGroup>
}


// ADDED - "Take from" picker.
// Lets the operator choose an item (e.g. a named offcut) from a list of what the
// system says is CURRENTLY at a storage location, instead of typing its name.
//
// It is an ALTERNATIVE to the Barcode box, not a replacement:
//   * It never grabs keyboard focus (no ref, no autoFocus), so the Transfer page
//     keeps the cursor in the Barcode box and a keyboard-style barcode scanner
//     keeps working exactly as before.
//   * It only renders when config.json lists at least one "pick_list_locations"
//     entry that is not the current destination (see transfer.jsx).
//
// Props:
//   pick_locations   - array of location objects {id, name} the operator may take from
//   pick_from        - currently chosen source location id ("" = none)
//   setPickFrom      - setter for pick_from
//   picked_item_id   - currently chosen item id ("" = none)
//   setPickedItemId  - setter for picked_item_id
export function PickFromLocation({
    pick_locations,
    pick_from,
    setPickFrom,
    picked_item_id,
    setPickedItemId,
    classes = "mb-3" }) {

    // Items currently at the chosen source location (only fetched once one is chosen).
    let { data: stock, isLoading: stock_loading, isError: stock_error } = useStateAt(pick_from)
    // Names for those items, fetched in a single request.
    let { data: names, isLoading: names_loading } = useItemsById((stock ?? []).map(entry => entry.item_id))

    // Nothing to offer -> render nothing, page looks exactly as it did before.
    if (!pick_locations || pick_locations.length === 0) {
        return ""
    }

    // Build the option list: one entry per item at the location, labelled with its
    // name (falls back to the raw id while names are loading or if a name is missing).
    // Collections (product types) also show their quantity so they can be told apart.
    let options = (stock ?? []).map(entry => {
        let name = names?.[entry.item_id]?.name ?? entry.item_id
        let label = entry.quantity !== null && entry.quantity !== undefined ? `${name} (qty ${entry.quantity})` : name
        return { id: entry.item_id, label: label }
    })
    // Sort alphabetically with "numeric" so "Offcut 2" comes before "Offcut 10".
    options.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))

    // Text shown as the first (placeholder) option of the item dropdown.
    let item_placeholder = "Select item …"
    if (!pick_from) item_placeholder = "Choose a location first"
    else if (stock_loading || names_loading) item_placeholder = "Loading …"
    else if (stock_error) item_placeholder = "Error loading items"
    else if (options.length === 0) item_placeholder = "Nothing recorded at this location"

    return <>
        {/* Source location - which storage area the item is being taken from.
            For individual items this is only a FILTER for the list below; it is not
            sent to the backend (the backend already knows where each individual item is). */}
        <InputGroup className={classes}>
            <InputGroup.Text style={{ width: "7em" }}><i className='bi bi-box-arrow-up-right me-1' />Take from</InputGroup.Text>
            <Form.Select
                value={pick_from}
                onChange={(event) => {
                    setPickFrom(event.target.value)
                    // Changing location clears any previously PICKED item (it belongs to the
                    // old location). Only done if one was picked, so a barcode that was just
                    // scanned is not wiped by touching this dropdown.
                    if (picked_item_id)
                        setPickedItemId("")
                }}
            >
                <option value="">Select location …</option>
                {pick_locations.map(loc => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
            </Form.Select>
        </InputGroup>

        {/* Item - choosing one here sets the current item on the Transfer page,
            just as scanning/typing a barcode would. */}
        <InputGroup className={classes}>
            <InputGroup.Text style={{ width: "7em" }}><i className='bi bi-list-ul me-1' />Pick item</InputGroup.Text>
            <Form.Select
                value={picked_item_id}
                disabled={!pick_from || options.length === 0}
                onChange={(event) => setPickedItemId(event.target.value)}
            >
                <option value="">{item_placeholder}</option>
                {options.map(opt => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
            </Form.Select>
        </InputGroup>
    </>
}


// ADDED - "Collected by" box (branch feature-collected-by).
// Lets staff record WHO picked a job up, at the locations listed in
// "collected_by_locations" in user_input_ui/config/config.json (e.g. "Picked up").
//
// * Free text, so a brand-new person can be entered on the spot - no admin needed.
// * Suggests names used before at this location (browser <datalist>), so returning
//   collectors are picked rather than retyped, which keeps spellings consistent.
// * Never grabs focus by itself (no autoFocus); staff tap into it. Pressing Enter
//   jumps back to the Barcode box so the next scan goes to the right place.
// * The name is KEPT after Submit so one person collecting several jobs only needs
//   it entered once. The × button (or the inactivity timeout in transfer.jsx) clears it.
//
// Props:
//   name, setName  - the current text and its setter
//   suggestions    - [{ name, count, last_used }] from useCollectorNames
//   required       - true = Submit is blocked until a name is entered
//   show_missing   - true = highlight the box as missing (item chosen, no name yet)
//   barcodeRef     - ref of the Barcode box, focused when Enter is pressed here
export function CollectedByEntry({
    name,
    setName,
    suggestions = [],
    required = false,
    show_missing = false,
    barcodeRef,
    classes = "mb-3" }) {

    // id for linking the input to its <datalist>. Only one box is ever on the page.
    const list_id = "collected-by-suggestions"

    return <div className={classes}>
        <InputGroup hasValidation>
            <InputGroup.Text style={{ width: "7em" }}><i className='bi bi-person-check me-1' />Collected by</InputGroup.Text>
            <Form.Control
                type="text"
                list={list_id}
                // "off" stops the browser's own form-history popup competing with our list.
                autoComplete="off"
                placeholder={required ? "Name of person collecting (required)" : "Name of person collecting"}
                value={name}
                maxLength={120}
                isInvalid={show_missing}
                // Keep inner spaces ("John Smith"); trimming happens when the note is saved.
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        barcodeRef?.current?.focus()
                    }
                }}
            />
            {name ?
                <Button variant="outline-secondary" title="Clear name (next customer)" onClick={() => { setName(""); barcodeRef?.current?.focus() }}>
                    <i className='bi bi-x-lg' />
                </Button> : ""}
            <Form.Control.Feedback type="invalid">
                Enter who is collecting before submitting.
            </Form.Control.Feedback>
        </InputGroup>
        <datalist id={list_id}>
            {suggestions.map(entry => <option key={entry.name} value={entry.name} />)}
        </datalist>
        {name ?
            <Form.Text muted>
                This name stays filled in for the next scan. Clear it (×) when a different person is collecting.
            </Form.Text> : ""}
    </div>
}
