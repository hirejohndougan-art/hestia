import { seedLevels } from "./giving.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/globals-move.py). Code below is unchanged. ──
// LEVELS is kept in sync with app state so non-React helpers (merge fields) can read it.
let LEVELS = seedLevels.slice();

// ORG_NAME is likewise kept in sync so merge fields can fill in the organization name (blank until set in Settings).
let ORG_NAME = "";
let ORG_INFO = null; // full org details (address, EIN) for receipts; synced from root state

// NAME_KEYS: displayed name (lower case) -> alphabetical key ("last first", or the org name), built from
// contacts so printed reports file "Whitaker & Sons Hardware" under W and "Ann Van Dyke" under V.
let NAME_KEYS = new Map();

// CONTACT_IDS: how a report prints a name (lower case) -> that contact's id, so clicking a name in a
// report opens the person (0.9.104). A name two contacts share maps to null (can't tell which).
let CONTACT_IDS = new Map();
// OPEN_RECORD: set by HestiaApp; opens a record from a report and remembers the way back.
let OPEN_RECORD = null;

let GET_SNAPSHOT = null; // root sets this: () => the exact object autosave writes (every collection)

// In-app confirm bridge. Native window.confirm() is a Chromium modal; after it
// closes, Electron windows often can't focus input fields for many seconds (a
// long-standing Electron bug — this froze the contact search after deletes).
// appConfirm(message) resolves true/false from an in-app modal instead.
// Wired to real state inside HestiaApp; the fallback keeps non-mounted contexts working.
let appConfirm = (message) => Promise.resolve(typeof window !== "undefined" ? window.confirm(message) : false);
let appAlert = (message) => { if (typeof window !== "undefined") window.alert(message); return Promise.resolve(); };

// A single app-level handler can intercept print requests to show an in-app preview first.
// If none is registered, we fall back to printing immediately.
let _printPreviewHandler = null;
function setPrintPreviewHandler(fn) { _printPreviewHandler = fn; }

// ── added by the restructure: an imported binding can't be assigned from another module, ──
// ── so HestiaApp calls these setters where it used to write `X = value`.               ──
function setLEVELS(v) { LEVELS = v; }
function setORG_NAME(v) { ORG_NAME = v; }
function setORG_INFO(v) { ORG_INFO = v; }
function setGET_SNAPSHOT(v) { GET_SNAPSHOT = v; }
function setNAME_KEYS(v) { NAME_KEYS = v; }
function setCONTACT_IDS(v) { CONTACT_IDS = v; }
function setOPEN_RECORD(v) { OPEN_RECORD = v; }
function setAppConfirm(v) { appConfirm = v; }
function setAppAlert(v) { appAlert = v; }

// ── exports ──
export { CONTACT_IDS, setCONTACT_IDS, OPEN_RECORD, setOPEN_RECORD, LEVELS, ORG_NAME, ORG_INFO, GET_SNAPSHOT, NAME_KEYS, setNAME_KEYS, appConfirm, appAlert, _printPreviewHandler, setPrintPreviewHandler, setLEVELS, setORG_NAME, setORG_INFO, setGET_SNAPSHOT, setAppConfirm, setAppAlert };
