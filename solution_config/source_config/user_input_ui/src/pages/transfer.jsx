import 'bootstrap/dist/css/bootstrap.css';
import Button from 'react-bootstrap/Button'
import Card from 'react-bootstrap/Card'
import Col from 'react-bootstrap/Col'
import Row from 'react-bootstrap/Row'
import Form from 'react-bootstrap/Form'
import Container from 'react-bootstrap/Container'
import { useMQTTControl, useMQTTDispatch } from 'core/context/mqtt'
import React from 'react';
import { add_toast, useToastDispatch } from 'core/context/toast'
import { useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query' // ADDED - used to refresh the "Take from" list after a submit
// ORIGINAL imports (kept for reference):
// import { useBarcodeDetails, useLocationList } from 'app/api';
// import { BarcodeEntry, DisplayItem, SelectLocation, SetQuantity } from './common'
// CHANGED - added useConfig (to read pick_list_locations), useItemById (look up a
// picked item by id) and the PickFromLocation dropdown component.
import { useBarcodeDetails, useLocationList, useConfig, useItemById } from 'app/api';
import { BarcodeEntry, DisplayItem, SelectLocation, SetQuantity, PickFromLocation } from './common'

const localStorageSetWrapper = (key, local_set_func, value) => {
    local_set_func(value)
    if (value != undefined) {
        localStorage.setItem(key, JSON.stringify(value))
    } else {
        localStorage.clear(key)
    }
}

const doloadFromLocalStorage = (key, local_set_func, default_value) => {
    let raw_storage_value = localStorage.getItem(key)
    if (raw_storage_value !== null) {
        let value = JSON.parse(raw_storage_value)
        local_set_func(value)
        console.log(`${key} - loaded from storage: `, value)
    } else {
        local_set_func(default_value)
        console.log(`${key} - default used: `, default_value)
    }
}

export function TransferOperation() {
    let params = useParams();
    let { data: location_list } = useLocationList()
    const loadFromLocalStorage = React.useCallback(doloadFromLocalStorage, [])


    const current_location_id = params.location_id
    const current_location = (location_list ?? []).find(elem => elem.id === current_location_id)

    const barcodeRef = React.useRef(null);
    const toRef = React.useRef(null);
    const fromRef = React.useRef(null);
    const quantityRef = React.useRef(null);
    const submitRef = React.useRef(null);

    let [barcode_buffer, setBarcodeBuffer] = React.useState("")
    let [barcode, setBarcode] = React.useState("")
    let [item_error, setItemError] = React.useState(undefined)
    let [autoSubmit, doSetAutoSubmit] = React.useState(false)

    let [quantity, setQuantity] = React.useState("")
    let [to, setTo] = React.useState("")
    let [from, setFrom] = React.useState("")


    // ADDED - "Take from" picker state.
    //   pick_from      - id of the storage location chosen in the "Take from" dropdown
    //   picked_item_id - id of the item chosen in the "Pick item" dropdown ("" = none)
    // pick_from is deliberately NOT reset after submit (like "to"), so the operator
    // can take several offcuts from the same rack in a row.
    let [pick_from, setPickFrom] = React.useState("")
    let [picked_item_id, setPickedItemId] = React.useState("")


    let toast_dispatch = useToastDispatch()
    const { sendJsonMessage } = useMQTTControl()
    const queryClient = useQueryClient() // ADDED - lets us refresh the picker list after a submit

    const setAutoSubmit = (value) => localStorageSetWrapper('auto_submit', doSetAutoSubmit, value)

    // ORIGINAL (kept for reference) - the barcode lookup WAS the current item:
    // let { data: current_item, isLoading: barcode_loading, isError: barode_error } = useBarcodeDetails(barcode)
    // CHANGED - the item can now come from EITHER source:
    //   1. the Barcode box (typed or scanned) -> looked up by identifier, as before
    //   2. the "Pick item" dropdown            -> looked up by exact id (no typing)
    // Only one source is active at a time: scanning clears the dropdown choice and
    // picking clears the barcode (see handle_barcode_submit and handle_pick_item).
    let { data: barcode_item, isLoading: barcode_lookup_loading, isError: barode_error } = useBarcodeDetails(barcode)
    let { data: picked_item, isLoading: picked_lookup_loading } = useItemById(picked_item_id)

    // The rest of the page (DisplayItem, focus handling, Submit) uses current_item
    // and barcode_loading exactly as before, so they work the same for both sources.
    const current_item = picked_item_id ? picked_item : barcode_item
    const barcode_loading = picked_item_id ? picked_lookup_loading : barcode_lookup_loading

    // ADDED - work out which locations should offer the "Take from" dropdown.
    // Comes from "pick_list_locations" in user_input_ui/config/config.json.
    // The current destination ("to") is excluded - you can't take from where it's going.
    let { data: config } = useConfig()
    const pick_locations = (location_list ?? []).filter(loc =>
        (config?.pick_list_locations ?? []).includes(loc.id) && loc.id !== to
    )

    // ADDED - if there is exactly one pick-list location, pre-select it to save a tap.
    // If the chosen one stops being valid (e.g. it is now the destination), clear it.
    React.useEffect(() => {
        if (pick_locations.length === 1 && pick_from !== pick_locations[0].id) {
            setPickFrom(pick_locations[0].id)
            setPickedItemId("")
        } else if (pick_from && !pick_locations.some(loc => loc.id === pick_from)) {
            setPickFrom("")
            setPickedItemId("")
        }
    }, [pick_locations.map(loc => loc.id).join(","), pick_from])

    // ADDED - for product TYPES (collections) the backend needs a "From" location and a
    // quantity. If one is picked from the dropdown, fill "From" with the "Take from"
    // location automatically. Individual items (offcuts) don't use "From" at all.
    React.useEffect(() => {
        if (picked_item_id && picked_item && !picked_item.individual && from !== pick_from) {
            setFrom(pick_from)
        }
    }, [picked_item_id, picked_item, pick_from])

    // ADDED - called when an item is chosen in the "Pick item" dropdown.
    // Clears the Barcode box so the two sources can't conflict.
    const handle_pick_item = (item_id) => {
        console.log("handle_pick_item: " + item_id)
        setPickedItemId(item_id)
        setBarcodeBuffer("")
        setBarcode(undefined)
    }

    const handle_barcode_submit = () => {
        console.log("handle_barcode_submit: " + barcode_buffer)
        setPickedItemId("") // ADDED - a scan/typed barcode overrides any dropdown choice
        setBarcode(barcode_buffer);
    }

    React.useEffect(() => {
        if (current_location && to !== current_location.id) {
            setTo(current_location.id)
        }
    }, [current_location, to])

    React.useEffect(() => {
        loadFromLocalStorage('auto_submit', setAutoSubmit, false)
    }, [loadFromLocalStorage])

    React.useEffect(() => {
        if (!current_item) {
            console.log("focus barcode")
            if (barcodeRef?.current)
                barcodeRef.current.focus()
        } else if (!current_item?.individual && !from) {
            console.log("focus from")
            if (fromRef?.current)
                fromRef.current.focus()
        } else if (!to) {
            console.log("focus to")
            if (toRef?.current)
                toRef.current.focus()
        } else {
            console.log("focus submit")
            if (!current_item?.individual) {
                console.log("focus quantity")
                if (quantityRef?.current)
                    quantityRef.current.focus()
            } else {
                if (submitRef?.current)
                    submitRef.current.focus()
                // ORIGINAL (kept for reference) - auto-submitted for any item:
                // if (autoSubmit) {
                // CHANGED - only auto-submit for scanned/typed barcodes, NOT for items
                // chosen from the "Pick item" dropdown. A mis-tap in a long list of
                // similarly named offcuts would otherwise be recorded instantly; this
                // way the operator sees the item name and presses Submit to confirm.
                if (autoSubmit && !picked_item_id) {
                    submitRef.current.click()
                }
            }
        }
    }, [current_item, from, to])

    const handleSubmit = () => {
        const payload = {
            item: current_item.id,
            to_loc: to,
        }
        let topic = "transfer_operation/" + to

        if (!current_item.individual) {
            payload.quantity = Number(quantity)
            payload.from_loc = from
            topic += "/" + from
        }

        try {
            sendJsonMessage(topic, payload);
            add_toast(toast_dispatch, { header: "Sent", body: "" })

            //reset
            setQuantity("");
            // setTo(""); //don't reset to enable quick rescans
            // setFrom("");
            setBarcodeBuffer("");
            setBarcode(undefined);
            setPickedItemId(""); // ADDED - clear the dropdown choice too (pick_from is kept)

            // ADDED - refresh the "Take from" list so the item just moved disappears.
            // The transfer is sent over MQTT and processed by job-db asynchronously,
            // so wait ~1 s before re-fetching rather than asking immediately.
            setTimeout(() => queryClient.invalidateQueries({ queryKey: ['state_at'] }), 1000)

            barcodeRef.current.focus() // unchanged - cursor goes back to the Barcode box ready for the next scan
        } catch (err) {
            console.error(err)
            add_toast(toast_dispatch, { header: "Error", body: err.message })
        }
    }

    return (
        <Container fluid className="flex-grow-1 px-1 pt-2 px-sm-2">
            <Row className="m-0 mx-2 d-flex justify-content-center pt-2 pb-2">
                <Col>
                    {/* <CurrentStatus /> */}
                    <Card className='my-2'>
                        <Card.Header>
                            <div className='d-flex justify-content-between align-items-center'>
                                <h4>Transfer Items:</h4>
                                <Form.Check
                                    type="switch"
                                    label="Auto Submit"
                                    checked={autoSubmit}
                                    onChange={(e) => setAutoSubmit(e.target.checked)}
                                />
                            </div>
                        </Card.Header>
                        <Card.Body>
                            <BarcodeEntry barcode={barcode_buffer} setBarcode={setBarcodeBuffer} submit={handle_barcode_submit} barcodeRef={barcodeRef} />
                            {/* ADDED - optional "Take from" / "Pick item" dropdowns. Sits BELOW
                                the Barcode box and never takes focus, so scanning still works.
                                Renders nothing unless pick_list_locations is set in config.json. */}
                            <PickFromLocation
                                pick_locations={pick_locations}
                                pick_from={pick_from}
                                setPickFrom={setPickFrom}
                                picked_item_id={picked_item_id}
                                setPickedItemId={handle_pick_item}
                            />
                            {/* unchanged - shows the selected item's name, whichever way it was chosen */}
                            <DisplayItem item={current_item} pending={barcode_loading} error={item_error} />
                            <SelectLocation
                                show={!(current_item === undefined || current_item.individual)}
                                filtered_location={current_location}
                                location_value={from}
                                setLocation={setFrom}
                                input_field_ref={fromRef}
                                outbound={true}
                                label="From"
                            />
                            <SelectLocation
                                fixed_location={current_location}
                                location_value={to}
                                setLocation={setTo}
                                input_field_ref={toRef}
                                inbound={true}
                                label="To"
                            />
                            <SetQuantity item={current_item} quantity={quantity} setQuantity={setQuantity} quantityRef={quantityRef} submitRef={submitRef} />
                            <div className="d-grid gap-2">
                                <Button
                                    ref={submitRef}
                                    variant="success"
                                    disabled={current_item == null || (!current_item?.individual && (!quantity || !from)) || !to}
                                    onClick={handleSubmit}
                                >Submit</Button>
                            </div>
                        </Card.Body>
                    </Card>
                </Col>
            </Row>
        </Container>
    )
}