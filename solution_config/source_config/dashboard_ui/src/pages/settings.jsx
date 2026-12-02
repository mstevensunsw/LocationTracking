import React from "react";
import OverlayTrigger from 'react-bootstrap/OverlayTrigger'
import Tooltip from 'react-bootstrap/Tooltip'
import Form from 'react-bootstrap/Form'
// ORIGINAL (kept for reference):
// import { Button, ButtonGroup, Card, Col, Container, ListGroup, Row } from "react-bootstrap";
// CHANGED (collected-by, dashboard settings) - added Alert and InputGroup.
import { Alert, Button, ButtonGroup, Card, Col, Container, InputGroup, ListGroup, Row } from "react-bootstrap";
import { useQueryClient } from '@tanstack/react-query'
// ORIGINAL (kept for reference):
// import { useIdListForTypes } from "app/api";
// CHANGED (collected-by, dashboard settings) - added the shared-settings hooks.
import { useIdListForTypes, useServerSettings, useSaveServerSettings } from "app/api";
import { useSettings } from "app/SettingsContext";


export function SettingsPage() {
  return (
    <Container fluid className="p-0 d-flex flex-column">
      <Container fluid className="flex-grow-1 px-1 pt-2 px-sm-2">
        <Row className="m-0 mx-2 d-flex justify-content-center pt-2 pb-2">
          <Col sm={10} md={8}>
            <Card className='my-2'>
              <Card.Header><h4>Settings</h4></Card.Header>
              <Card.Body>
                <LocationManager />
                <ClearCache />
                <ShowIcons />
              </Card.Body>
            </Card>
            {/* ADDED (collected-by, dashboard settings) - shared operator-page settings */}
            <CollectedBySettings />
            {/* ADDED (pick-list, dashboard settings) */}
            <PickListSettings />
          </Col>
        </Row>
      </Container>
    </Container>
  )
}

function LocationManager() {
  let [available, setAvailable] = React.useState([])
  let [new_shown, setNewShown] = React.useState([])
  let [selected, setSelected] = React.useState(null)
  let [select_type, setSelectType] = React.useState(null)
  let [changed, setChanged] = React.useState(false)

  let { location_types, location_filter, setLocationFilter } = useSettings()
  let { data: all_locations } = useIdListForTypes(location_types)

  React.useEffect(() => {
    if (all_locations) {
      let tmp_shown = location_filter
        ? location_filter.reduce((acc, elem) => {
          let res = all_locations.find(item => item.id === elem)
          if (res)
            acc.push(res)
          return acc
        }, [])
        : []
      setNewShown(tmp_shown)
      setAvailable(all_locations.filter(elem => tmp_shown.indexOf(elem) === -1))
    }
  }, [location_filter, all_locations])

  const doSave = () => {
    setLocationFilter(new_shown.map(elem => elem.id))
    setChanged(false)
  }

  return <>
    <Row>
      <h4>Shown Locations
        <Button className="ms-1 float-end" variant="warning" onClick={() => {
          setLocationFilter(undefined)
        }}>Reset</Button>
        <Button className="float-end" disabled={!changed} onClick={doSave}>Save</Button></h4>
    </Row>
    {/* <Row>
      <LocationSelector config={config} state={location_filter} setState={(filter) => {setChanged(true);saveLocationFilter(filter)}} />
    </Row> */}
    <Row>
      <Col>
        <h4>Available Locations</h4>
      </Col>
      <Col xs={1}></Col>
      <Col>
        <h4>Shown Locations</h4>
      </Col>
    </Row>
    <Row>
      <Col>
        <ListGroup>
          {available.map(elem => (
            <ListGroup.Item
              key={elem.id}
              onClick={() => { setSelected(elem.id); setSelectType("available") }}
              variant={selected === elem.id ? "primary" : ""}
            >{elem.name}</ListGroup.Item>
          ))}
        </ListGroup>
      </Col>
      <Col xs={1} className="d-flex justify-content-center">
        <ButtonGroup vertical>
          <Button
            disabled={select_type !== "available"}
            onClick={() => {
              setChanged(true)
              setAvailable(prev => {
                let tmp = [...prev]
                let index = prev.findIndex(elem => elem.id === selected)
                if (index !== -1)
                  tmp.splice(index, 1);
                return tmp
              })
              setNewShown(prev => {
                let entry = all_locations.find(elem => elem.id === selected)
                return [entry, ...prev]
              })
              setSelectType("shown")
            }}
          >
            Show
          </Button>
          <Button
            disabled={select_type !== "shown"}
            onClick={() => {
              setChanged(true)
              setNewShown(prev => {
                let tmp = [...prev]
                let index = prev.findIndex(elem => elem.id === selected)
                let entry = prev[index]
                tmp.splice(index, 1);
                tmp.splice(index - 1, 0, entry);
                return tmp
              })
            }
            }
          >
            Move up
          </Button>
          <Button
            disabled={select_type !== "shown"}
            onClick={() => {
              setChanged(true)
              setNewShown(prev => {
                let tmp = [...prev]
                let index = prev.findIndex(elem => elem.id === selected)
                let entry = prev[index]
                tmp.splice(index, 1);
                tmp.splice(index + 1, 0, entry);
                return tmp
              })
            }}
          >
            Move down
          </Button>
          <Button
            disabled={select_type !== "shown"}
            onClick={() => {
              setChanged(true)
              setNewShown(prev => {
                let tmp = [...prev]
                let index = prev.findIndex(elem => elem.id === selected)
                if (index !== -1)
                  tmp.splice(index, 1);
                return tmp
              })
              setAvailable(prev => {
                let entry = all_locations.find(elem => elem.id === selected)
                return [entry, ...prev]
              })
              setSelectType("available")
            }}
          >
            Hide
          </Button>
        </ButtonGroup>
      </Col>
      <Col>
        <ListGroup>
          {new_shown.map(elem => (
            <ListGroup.Item
              key={elem.id}
              onClick={() => { setSelected(elem.id); setSelectType("shown") }}
              variant={selected === elem.id ? "primary" : ""}
            >{elem.name}</ListGroup.Item>
          ))}
        </ListGroup>
      </Col>
    </Row>
  </>
}

function ClearCache() {
  let [done, setDone] = React.useState(false)
  let queryClient = useQueryClient()

  return <Row className="py-2">
    <h4>Item Name Cache {done ? " (Empty)" : ""}  <Button className="float-end" variant="warning" disabled={done} onClick={() => { queryClient.clear(); setDone(true) }}>Clear</Button></h4>
  </Row>
}

function ShowIcons() {
  let { show_icons, setShowIcons } = useSettings()

  return <Row className="py-2">
    <h4 className="d-flex justify-content-between align-items-center">
      <span>Show Item Icons</span>
      <Form.Check // prettier-ignore
        type="switch" checked={show_icons} onChange={(event) => { setShowIcons(event.target.checked) }} /></h4>
  </Row>
}


// ===========================================================================
// ADDED (collected-by, dashboard settings) - "Collected by" options for the operator
// Transfer page, saved in job-db (Setting table) so they apply to EVERY operator page,
// not just this browser. Anything not saved here falls back to the operator page's
// config.json (user_input_ui/config/config.json).
//
// Stored keys (strings; an empty string = "not set here, use config.json"):
//   collected_by_locations           JSON list of location ids, e.g. ["loc@12"]
//   collected_by_required            "true" / "false"
//   collected_by_clear_after_minutes e.g. "10"  (0 = never clear automatically)
// ===========================================================================
const CB_KEYS = {
  locations: "collected_by_locations",
  required: "collected_by_required",
  clear_after_minutes: "collected_by_clear_after_minutes",
}
const SETTING_MAX_LENGTH = 256 // Setting.value max_length in location_sds models.py

function parseLocations(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return null
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch (err) {
    return null
  }
}

function CollectedBySettings() {
  let { location_types } = useSettings()
  let { data: all_locations } = useIdListForTypes(location_types)
  let { data: server, isLoading, isError } = useServerSettings()
  let save = useSaveServerSettings()
  const saving = !!(save.isPending ?? save.isLoading) // react-query v5 / v4

  // What is saved now (null = not set here)
  const saved_locations = parseLocations(server?.[CB_KEYS.locations])
  const saved_required = (server?.[CB_KEYS.required] ?? "").trim() || null
  const saved_minutes = (server?.[CB_KEYS.clear_after_minutes] ?? "").trim() || null
  const anything_saved = saved_locations !== null || saved_required !== null || saved_minutes !== null

  // Form state, reset whenever the saved values change
  let [locations, setLocations] = React.useState([])
  let [required, setRequired] = React.useState(false)
  let [minutes, setMinutes] = React.useState("10")
  let [message, setMessage] = React.useState(null) // {variant, text}

  React.useEffect(() => {
    setLocations(saved_locations ?? [])
    setRequired(saved_required === "true")
    setMinutes(saved_minutes ?? "10")
  }, [server])

  const toggleLocation = (id) => {
    setMessage(null)
    setLocations(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const minutes_valid = /^\d+$/.test(String(minutes).trim())
  const locations_json = JSON.stringify(locations)
  const too_long = locations_json.length > SETTING_MAX_LENGTH

  const doSave = () => {
    save.mutate(
      {
        [CB_KEYS.locations]: locations_json,
        [CB_KEYS.required]: required ? "true" : "false",
        [CB_KEYS.clear_after_minutes]: String(Number(minutes)),
      },
      {
        onSuccess: () => setMessage({ variant: "success", text: "Saved. Open operator pages pick this up within a minute (or straight away on reload)." }),
        onError: () => setMessage({ variant: "danger", text: "Not saved: couldn't reach the job database (port 8010)." }),
      }
    )
  }

  const doClear = () => {
    save.mutate(
      { [CB_KEYS.locations]: "", [CB_KEYS.required]: "", [CB_KEYS.clear_after_minutes]: "" },
      {
        onSuccess: () => setMessage({ variant: "success", text: "Cleared. The operator page now uses its config.json values." }),
        onError: () => setMessage({ variant: "danger", text: "Not cleared: couldn't reach the job database (port 8010)." }),
      }
    )
  }

  const nameFor = (id) => all_locations?.find(loc => loc.id === id)?.name ?? id

  return <Card className='my-2'>
    <Card.Header>
      <h4 className="mb-0">Operator page: Collected by</h4>
    </Card.Header>
    <Card.Body>
      <p className="text-muted mb-2">
        These settings apply to <b>every</b> operator page, not just this browser.
        {isLoading ? " Loading..." : isError ? "" : anything_saved
          ? " They are currently set here, so the operator page's config.json values for them are not used."
          : " Nothing is set here yet, so the operator page is using its config.json values."}
      </p>
      {isError ? <Alert variant="danger">Couldn't load settings from the job database (port 8010).</Alert> : ""}

      <h5 className="mt-3">Show the "Collected by" box at</h5>
      <p className="text-muted small mb-1">Tick the location(s) where collected jobs are scanned in, e.g. "Picked up".</p>
      <ListGroup style={{ maxHeight: "16em", overflowY: "auto" }}>
        {(all_locations ?? []).map(loc => (
          <ListGroup.Item key={loc.id}>
            {/* Clicking the box or its label toggles it (label is linked by id). */}
            <Form.Check
              type="checkbox"
              id={"cb-loc-" + loc.id}
              label={loc.name}
              checked={locations.includes(loc.id)}
              onChange={() => toggleLocation(loc.id)}
            />
          </ListGroup.Item>
        ))}
      </ListGroup>
      {locations.filter(id => !(all_locations ?? []).some(loc => loc.id === id)).length > 0 ?
        <Form.Text className="text-warning">
          Also selected but no longer in the location list: {locations.filter(id => !(all_locations ?? []).some(loc => loc.id === id)).join(", ")}
        </Form.Text> : ""}
      {locations.length > 0 ?
        <Form.Text muted>Selected: {locations.map(nameFor).join(", ")}</Form.Text> : ""}
      {too_long ? <Alert variant="danger" className="mt-2 mb-0">Too many locations selected to save (limit {SETTING_MAX_LENGTH} characters).</Alert> : ""}

      <h5 className="mt-3 d-flex justify-content-between align-items-center">
        <span>Name required before Submit</span>
        <Form.Check type="switch" checked={required} onChange={(event) => { setMessage(null); setRequired(event.target.checked) }} />
      </h5>

      <h5 className="mt-3">Clear a kept name after</h5>
      <InputGroup style={{ maxWidth: "16em" }}>
        <Form.Control
          type="number" min={0} step={1} value={minutes} isInvalid={!minutes_valid}
          onChange={(event) => { setMessage(null); setMinutes(event.target.value) }}
        />
        <InputGroup.Text>minutes idle</InputGroup.Text>
        <Form.Control.Feedback type="invalid">Whole minutes, 0 or more.</Form.Control.Feedback>
      </InputGroup>
      <Form.Text muted>0 = never clear automatically.</Form.Text>

      {message ? <Alert variant={message.variant} className="mt-3 mb-0">{message.text}</Alert> : ""}

      <div className="mt-3 d-flex gap-2 justify-content-end">
        <Button variant="warning" disabled={!anything_saved || saving} onClick={doClear}
          title="Remove these settings so the operator page uses its config.json values">
          Use config.json values
        </Button>
        <Button disabled={isLoading || isError || too_long || !minutes_valid || saving} onClick={doSave}>
          Save
        </Button>
      </div>
    </Card.Body>
  </Card>
}


// ===========================================================================
// ADDED (pick-list, dashboard settings) - the offcut pick list's two location lists,
// saved in job-db (Setting table) like the Collected by card above, so they apply to
// every operator page. Anything not saved here falls back to config.json.
//   pick_list_locations  JSON list: shelves the operator can take FROM
//   pick_list_show_at    JSON list: locations whose Transfer page shows the dropdowns
//                        (empty = every location)
// Empty string = "not set here, use config.json".
// ===========================================================================
const PL_KEYS = { locations: "pick_list_locations", show_at: "pick_list_show_at" }

function PickListSettings() {
  let { location_types } = useSettings()
  let { data: all_locations } = useIdListForTypes(location_types)
  let { data: server, isLoading, isError } = useServerSettings()
  let save = useSaveServerSettings()
  const saving = !!(save.isPending ?? save.isLoading)

  const saved_locations = parseLocations(server?.[PL_KEYS.locations])
  const saved_show_at = parseLocations(server?.[PL_KEYS.show_at])
  const anything_saved = saved_locations !== null || saved_show_at !== null

  let [locations, setLocations] = React.useState([])
  let [show_at, setShowAt] = React.useState([])
  let [message, setMessage] = React.useState(null)

  React.useEffect(() => {
    setLocations(saved_locations ?? [])
    setShowAt(saved_show_at ?? [])
  }, [server])

  const toggle = (setter) => (id) => {
    setMessage(null)
    setter(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const locations_json = JSON.stringify(locations)
  const show_at_json = JSON.stringify(show_at)
  const too_long = locations_json.length > SETTING_MAX_LENGTH || show_at_json.length > SETTING_MAX_LENGTH

  const doSave = () => {
    save.mutate(
      { [PL_KEYS.locations]: locations_json, [PL_KEYS.show_at]: show_at_json },
      {
        onSuccess: () => setMessage({ variant: "success", text: "Saved. Open operator pages pick this up within a minute (or straight away on reload)." }),
        onError: () => setMessage({ variant: "danger", text: "Not saved: couldn't reach the job database (port 8010)." }),
      }
    )
  }

  const doClear = () => {
    save.mutate(
      { [PL_KEYS.locations]: "", [PL_KEYS.show_at]: "" },
      {
        onSuccess: () => setMessage({ variant: "success", text: "Cleared. The operator page now uses its config.json values." }),
        onError: () => setMessage({ variant: "danger", text: "Not cleared: couldn't reach the job database (port 8010)." }),
      }
    )
  }

  return <Card className='my-2'>
    <Card.Header>
      <h4 className="mb-0">Operator page: Pick list</h4>
    </Card.Header>
    <Card.Body>
      <p className="text-muted mb-2">
        The "Take from / Pick item" dropdowns on the Transfer page. These settings apply to <b>every</b> operator page, not just this browser.
        {isLoading ? " Loading..." : isError ? "" : anything_saved
          ? " They are currently set here, so the operator page's config.json values for them are not used."
          : " Nothing is set here yet, so the operator page is using its config.json values."}
      </p>
      {isError ? <Alert variant="danger">Couldn't load settings from the job database (port 8010).</Alert> : ""}

      <h5 className="mt-3">Take from (shelves)</h5>
      <p className="text-muted small mb-1">Locations offered in the "Take from" dropdown. Tick none to switch the pick list off.</p>
      <LocationChecklist all_locations={all_locations} selected={locations} onToggle={toggle(setLocations)} id_prefix="pl-from-" />

      <h5 className="mt-3">Show the dropdowns at</h5>
      <p className="text-muted small mb-1">Locations whose Transfer page shows the dropdowns, e.g. the laser cutter. Tick none to show them at every location.</p>
      <LocationChecklist all_locations={all_locations} selected={show_at} onToggle={toggle(setShowAt)} id_prefix="pl-at-" />

      {too_long ? <Alert variant="danger" className="mt-2 mb-0">Too many locations selected to save (limit {SETTING_MAX_LENGTH} characters per list).</Alert> : ""}
      {message ? <Alert variant={message.variant} className="mt-3 mb-0">{message.text}</Alert> : ""}

      <div className="mt-3 d-flex gap-2 justify-content-end">
        <Button variant="warning" disabled={!anything_saved || saving} onClick={doClear}
          title="Remove these settings so the operator page uses its config.json values">
          Use config.json values
        </Button>
        <Button disabled={isLoading || isError || too_long || saving} onClick={doSave}>
          Save
        </Button>
      </div>
    </Card.Body>
  </Card>
}

// Scrollable tick list of locations by name. Ids that are selected but no longer exist
// are listed underneath so they aren't silently kept or lost.
function LocationChecklist({ all_locations, selected, onToggle, id_prefix }) {
  const known = (all_locations ?? []).map(loc => loc.id)
  const missing = selected.filter(id => !known.includes(id))
  return <>
    <ListGroup style={{ maxHeight: "14em", overflowY: "auto" }}>
      {(all_locations ?? []).map(loc => (
        <ListGroup.Item key={loc.id}>
          <Form.Check
            type="checkbox"
            id={id_prefix + loc.id}
            label={loc.name}
            checked={selected.includes(loc.id)}
            onChange={() => onToggle(loc.id)}
          />
        </ListGroup.Item>
      ))}
    </ListGroup>
    {missing.length > 0 ?
      <Form.Text className="text-warning">Also selected but no longer in the location list: {missing.join(", ")}</Form.Text> : ""}
  </>
}
