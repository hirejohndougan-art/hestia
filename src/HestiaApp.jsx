import { Glyph } from "./ui/glyph.jsx";
import React, { useState, useMemo } from "react";
import DOMPurify from "dompurify";
import qrcode from "./vendor/qrcode.mjs";
import { ACCENT_THEMES, DARK_BASES, LIGHT_BASES, baseVariantFor, buildTheme, themeFromSettings, LOOK } from "./lib/theme.js";
import { addMonthsClamped, dayStart, decodeEntities, escHtml, fmtAnyDate, fmtDate, fmtPhone, fmtTime12, humanBytes, isStdPhone, looksLikeEmail, money, parseYMD, phoneNormalizable, sameDayD, toISODate, todayISO, ymd } from "./lib/format.js";
import { syncFamilyMembers } from "./lib/contacts.js";
import { VOL_DAYS, VOL_FREQ, VOL_ROLES, VOL_SKILLS, VOL_STATUS, addrCity, addrLine1, addrLine2, addrState, addrZip, bgCheckState, byLastName, committeeName, contactIssues, dedupeHouseholds, displayName, donationBelongsTo, findHouseholds, formalName, fullName, greetName, hasMailingAddress, householdName, householdSalutation, linkDonationsToContacts, migrateVolunteers, orgLinksOf, spouseOf, teamMemberName } from "./lib/contacts.js";
import { DENOMS, DONATION_FUNDS, DONATION_METHODS, INCOME_CATS, INKIND_CONDITIONS, INV_CATS, PLANNED_STATUSES, PLANNED_TYPES, TENDER_TYPES, backfillReceiptNumbers, hasDuesOverride, incomeRows, isCashOrCheck, isInkind, levelLabel, nextReceiptNo, seedGivingTiers, seedLevels, tierFor, visitorTotal, withReceipt, withDuesReceipt } from "./lib/giving.js";
import { DEFAULT_ENV_SETTINGS, DEFAULT_LABEL_SETTINGS, DEFAULT_LETTER_TEMPLATES, DEFAULT_ORG_INFO, DOC_CATEGORIES, ENVELOPE_SIZES, LABEL_TEMPLATES, LETTER_BODY_CSS, LETTER_PAGE_CSS, LH_CSS, PRINT_CSS, barcodeSVG, buildDoc, code128, csvCell, defaultLetterheads, docIcon, downloadText, extractFloatingImgs, floatingImgsHTML, labelAlignFor, letterBodyHTML, letterBodyPlainText, migrateFloatingImgs, orgAddressLine, printNow, renderLetterhead, stripFieldSpans, toCSV } from "./lib/print.js";
import { DEFAULT_GRANT_CONFIG, GRANT_DEADLINES, TONE_MAP, blankGrantFrom, grantBudgetSpent, grantBudgetTotal, grantChecklistStats, grantPrintHTML, grantStructure, grantToICS, stageTone } from "./lib/grants.js";
import { CAL_COLORS, CAL_REPEAT, DOW, PRIORITIES, buildCalItems, expandEvent, fmtReminder, nextOccurrence, priTone } from "./lib/calendar.js";
import { buildDemoData } from "./lib/demo.js";
import { guessField, parseCSV } from "./lib/csvimport.js";
import { HELP, NAV_GROUPS, RESEARCH_STATUSES } from "./lib/help.js";
import { KV, PRow, btn, lbl, lblS, linkBtn, muted2, statRow, tiny, two, useViewport } from "./ui/style.jsx";
import { GET_SNAPSHOT, LEVELS, ORG_INFO, ORG_NAME, _printPreviewHandler, appAlert, appConfirm, setAppAlert, setAppConfirm, setGET_SNAPSHOT, setLEVELS, setNAME_KEYS, setCONTACT_IDS, setOPEN_RECORD, setORG_INFO, setORG_NAME, setPrintPreviewHandler } from "./lib/runtime.js";
import { nameKeyIndex, contactIdIndex } from "./lib/tablesort.js";
import { attachmentRefs, applyAttachmentPatches, migrateInlineAttachments } from "./lib/attachments.js";
import { duesForContact, fiscalStartMonth, fiscalYearOf, fiscalYearRange, isLifetime, levelDues } from "./lib/dues.js";
import { LETTER_FIELDS, letterDocHTML, mergeLetter } from "./lib/letters.js";
import { printHTML, printInkindReceipt, printMemberCards, printTicketReceipt } from "./lib/receipts.js";
import { nextDeadline as nextOppDeadline } from "./lib/grantlib.js";
import { Connections } from "./screens/connections.jsx";
import { AlertModal, Badge, Barcode, ConfirmModal, ErrorBoundary, Field, HestiaCtx, MemberSearch, Page, Panel, PasswordInput, PrintPreview, Select, Stat, Td, Th, Tip, Tabs } from "./ui/primitives.jsx";
import { useUndoHistory, UndoNote, UndoButtons } from "./ui/undo.jsx";
import { ChangeHistory, ActivityLog } from "./screens/changelog.jsx";
import { runClaudeTool } from "./lib/claudetools.js";
import { makeEntry, makeOutsideEntry, addEntry, canUndo, planUndo } from "./lib/changelog.js";
import { AboutModal, AboutPanel, DataLocationProblem, DataReadProblem, HelpOverview, LockScreen, ReadOnlyBanner, SaveFailedBanner, TopNav, GlobalSearch } from "./ui/shell.jsx";
import { NavIcon } from "./ui/icons.jsx";
import { Dashboard } from "./screens/dashboard.jsx";
import { DonationEntryModal, GivingPage, Membership, PledgeModal, RecordDonation, RecordMembership, RenewModal, TxnEditModal } from "./screens/giving.jsx";
import { Calendar } from "./screens/calendar.jsx";
import { Grants } from "./screens/grants.jsx";
import { Events } from "./screens/events.jsx";
import { LetterTemplates, LetterheadManager, Letters } from "./screens/letters.jsx";
import { NewMailing, PAGE_KIND } from "./screens/mailing.jsx";
import { PastMailings } from "./screens/pastmailings.jsx";
import { PasswordVault } from "./screens/vault.jsx";
import { Documents } from "./screens/documents.jsx";
import { CatalogImport, CatalogManager, EndOfDay, POS, POSSettings, SalesRecords } from "./screens/pos.jsx";
import { Inventory } from "./screens/inventory.jsx";
import { VolHoursReport, Volunteers } from "./screens/volunteers.jsx";
import { Committees, Tasks } from "./screens/tasks.jsx";
import { ObjectDonations, ResearchRequests, VisitorLog } from "./screens/museum.jsx";
import { GivingTiersEditor, ReportsCenter } from "./screens/reports.jsx";
import { Contacts } from "./screens/contacts.jsx";
import { ListsScreen } from "./screens/selections.jsx";
import { Settings } from "./screens/settings.jsx";
import { NotificationsPage, useNotifications } from "./screens/notifications.jsx";
import { WordingRewriter } from "./ui/wording.jsx";
import { setSupporterMode } from "./lib/wording.js";
import { packAllAcks, pruneAckImages } from "./lib/ackcopy.js";
// the activity log keeps the newest entries only (0.9.114): it grew by one line per action, forever
const ACTIVITY_CAP = 2000;

// ════════════════════════════════════════════════════════════════
// HESTIA — standalone nonprofit CRM for a small historical society.
// Token-driven (T), dark-default + light pairing, Nunito + Inter,
// slate-and-blue, dense and calm. Standalone membership and fundraising app.
// Includes: Contacts (full edit + expanded fields), CSV membership
// import, Memberships, Donors, Payments, POS (catalog + custom
// amounts + tender type + opening till + cash-out report), Mailings
// + label templates (Avery/Office Depot/custom) with visual preview,
// Reports, Catalog Connection, and print views for every record.
// ════════════════════════════════════════════════════════════════

// ════ APP SHELL ════
export default function HestiaApp() {
  const [dark, setDark] = useState(true);
  const [accentTheme, setAccentTheme] = useState(ACCENT_THEMES[0].id);
  const T = buildTheme(dark, accentTheme);
  const [page, setPage] = useState("dash");
  // A jump that carries a filter (0.9.115): the Dashboard opens Membership on "Lapsed",
  // Giving on "Needs a thank-you", and so on. Read once by the screen it names; dropped
  // as soon as the page changes so a later visit opens unfiltered.
  const [navIntent, setNavIntent] = useState(null);
  const goWith = (p, intent) => { setNavIntent(intent ? { ...intent, page: p, at: Date.now() } : null); setPage(p); };
  React.useEffect(() => { setNavIntent((x) => (x && x.page !== page ? null : x)); }, [page]);
  const [histTab, setHistTab] = useState("changes"); // Change history: the undo list, or the activity log
  const [settingsTab, setSettingsTab] = useState(null); // when set, Settings opens to this tab
  const [lettersIntent, setLettersIntent] = useState(null); // {group} — pre-select a recipient group when arriving at Letters
  // App icon + build info — loaded from main and displayed in the sidebar
  // header and About panel so the running build is always visible in-app.
  const [appIconURL, setAppIconURL] = useState(null);
  const [buildInfo, setBuildInfo] = useState(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.hestia) return;
    if (window.hestia.getIconDataURL) window.hestia.getIconDataURL().then((u) => u && setAppIconURL(u)).catch(() => {});
    if (window.hestia.getBuildInfo) window.hestia.getBuildInfo().then((b) => b && setBuildInfo(b)).catch(() => {});
  }, []);
  const [printJob, setPrintJob] = useState(null); // {title, bodyHTML, headerHTML} pending preview
  // route all printHTML() calls through the in-app preview overlay
  React.useEffect(() => { setPrintPreviewHandler((job) => setPrintJob(job)); return () => setPrintPreviewHandler(null); }, []);
  const [openGroup, setOpenGroup] = useState(null); // accordion: id of the one expanded sidebar section
  // (The sidebar accordion went with the menu rebuild, build list 54: every group stays open. openGroup
  // is still read from and saved with older settings files so nothing else changes.)
  const [navCollapsed, setNavCollapsed] = useState(false); // whole sidebar collapsed to an icon rail
  const [navMode, setNavMode] = useState("side"); // "side" | "top" — layout of the main navigation
  // Ctrl+K while the sidebar is collapsed to icons: open it and put the cursor in Search (0.9.115)
  const [searchFocusReq, setSearchFocusReq] = useState(0);
  React.useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === "k" && navCollapsed && navMode !== "top" && !document.querySelector("[data-lockscreen]")) { e.preventDefault(); setNavCollapsed(false); setSearchFocusReq(Date.now()); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navCollapsed, navMode]);
  const [thankYousSeeded, setThankYousSeeded] = useState(false); // the two default thank-you templates were added once (0.9.114)
  const { isMobile } = useViewport();
  const [drawerOpen, setDrawerOpen] = useState(false); // mobile slide-in nav
  const [sel, setSel] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [stock, setStock] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [levels, setLevels] = useState(seedLevels);
  const [givingTiers, setGivingTiers] = useState(seedGivingTiers);
  // Last few contacts opened this session — a quick way back without searching.
  // Session-only on purpose: it's a convenience, not data.
  const [recentContacts, setRecentContacts] = useState([]);
  // ── open a person from a report, and come back (0.9.104) ──
  // A click on a name in any report opens that contact. Back on their page (or saving an edit)
  // returns to the report, which remembers its own choices (ui/remember.js); the scroll position is
  // put back here. Going anywhere else from the person forgets the way back.
  const mainRef = React.useRef(null);
  const [returnTo, setReturnTo] = useState(null); // { page, scroll, label }
  const pageRef = React.useRef(page); pageRef.current = page;
  setOPEN_RECORD(({ kind, id }) => {
    if (kind !== "contact" || !id) return;
    const from = pageRef.current;
    const g = NAV_GROUPS.flatMap((x) => x.items).find((it) => it.id === from);
    setReturnTo({ page: from, scroll: mainRef.current ? mainRef.current.scrollTop : 0, label: g ? g.label : "the report" });
    setSel(id); noteRecent(id); setPage("contacts");
    if (mainRef.current) mainRef.current.scrollTop = 0;
  });
  React.useEffect(() => {
    if (!returnTo) return;
    if (page === "contacts" && !sel) { // finished with the person: back to the report
      const back = returnTo; setReturnTo(null); setPage(back.page);
      setTimeout(() => { if (mainRef.current) mainRef.current.scrollTop = back.scroll || 0; }, 60);
    } else if (page !== "contacts") setReturnTo(null); // went somewhere else instead
  }, [page, sel, returnTo]);
  const noteRecent = (id) => { if (!id) return; setRecentContacts((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 6)); };
  const [donations, setDonations] = useState([]);
  const [payments, setPayments] = useState([]);
  // Central date normalization: every payment/donation stores ISO, no matter
  // which screen wrote it (POS sale/refund were still passing yearless "Aug 14").
  const addPayment = (p) => setPayments((prev) => [withDuesReceipt({ id: "pay" + Date.now() + Math.random().toString(36).slice(2, 5), ...p, date: toISODate(p.date) || todayISO() }, prev, deletedBin), ...prev]);
  const addDonation = (d) => setDonations((prev) => [{ id: "don" + Date.now() + Math.random().toString(36).slice(2, 5), receiptNo: nextReceiptNo(d.date, prev, deletedBin), ...d, date: toISODate(d.date) || todayISO() }, ...prev]);
  const [backupCfg, setBackupCfg] = useState({ enabled: true, frequency: "daily", keep: 30, lastRun: null });
  const [posSettings, setPosSettings] = useState({ taxRate: 8.25, taxDefaultOn: true });
  const [discounts, setDiscounts] = useState([
    { id: "d-member", name: "Member", kind: "percent", amount: 10 },
    { id: "d-senior", name: "Senior", kind: "percent", amount: 15 },
    { id: "d-staff", name: "Staff", kind: "percent", amount: 20 },
  ]);
  const [drawerHistory, setDrawerHistory] = useState([]);
  const recordDrawerClose = (rec) => setDrawerHistory((prev) => [{ id: "dc" + Date.now(), ...rec }, ...prev]);
  const [letterTemplates, setLetterTemplates] = useState(DEFAULT_LETTER_TEMPLATES);
  const [contactTags, setContactTags] = useState(["Member", "Donor", "Volunteer", "Vendor", "Board"]); // user-managed contact lists/tags
  const [letterLogo, setLetterLogo] = useState(""); // data-URL logo shown atop printed letters/invoices
  const [orgInfo, setOrgInfo] = useState(DEFAULT_ORG_INFO); // organization details for letterheads
  const [letterheads, setLetterheads] = useState(defaultLetterheads()); // composable letterhead headers
  const [volunteers, setVolunteers] = useState([]); // volunteer profiles
  const [shifts, setShifts] = useState([]);          // scheduled shifts with signups
  const [volHours, setVolHours] = useState([]);      // logged hours
  // POS drawer state lives at the shell so it persists across navigation
  const [till, setTill] = useState(null);            // opening till amount; null = drawer closed
  const [posSales, setPosSales] = useState([]);      // sales rung up this drawer session
  const [drawerRefunds, setDrawerRefunds] = useState([]); // cash refunds given while this drawer is open
  const [salesHistory, setSalesHistory] = useState([]); // all completed sales, kept for Records
  const [events, setEvents] = useState([]);          // events with registrations/attendance
  const [grants, setGrants] = useState([]);          // grant applications: tracking + narrative + checklist
  const [calEvents, setCalEvents] = useState([]);    // user-created calendar events (recurring supported)
  const [grantBoiler, setGrantBoiler] = useState([   // reusable org boilerplate for applications
    { id: "gb-mission", label: "Mission statement", text: "" },
    { id: "gb-ein", label: "EIN / Tax ID", text: "" },
    { id: "gb-history", label: "Organization history", text: "" },
    { id: "gb-budget", label: "Annual budget", text: "" },
    { id: "gb-board", label: "Board / leadership", text: "" },
  ]);
  const [grantConfig, setGrantConfig] = useState(DEFAULT_GRANT_CONFIG); // customizable grant framework
  const [grantOpps, setGrantOpps] = useState([]);    // grant library: opportunities learned about (0.9.106)
  const [funders, setFunders] = useState([]);        // saved funder records (0.9.106)
  // ── Ponos: task & committee management (merged in) ──
  const [tasks, setTasks] = useState([]);            // tasks with priority, due, reminder, recurrence, assignment, notes
  const [committees, setCommittees] = useState([]);  // committees with members (contacts) + meetings
  const [mainTeamUser, setMainTeamUser] = useState(""); // optional default assignee (contact id) for new tasks
  const [envSettings, setEnvSettings] = useState(DEFAULT_ENV_SETTINGS); // envelope alignment offsets per printer
  const [labelSettings, setLabelSettings] = useState(DEFAULT_LABEL_SETTINGS); // per-template label alignment (whole-sheet nudge + per-column offsets/on)
  const [documents, setDocuments] = useState([]); // Document Center: metadata only; files live on disk in userData/documents
  const [activityLog, setActivityLog] = useState([]); // event log, newest first, capped at ACTIVITY_CAP
  const [ackImages, setAckImages] = useState({}); // pictures in stored thank-you letters, kept once (lib/ackcopy.js)
  // ── 0.9.89 collections ──
  const [deletedBin, setDeletedBin] = useState([]);       // recently deleted contacts/gifts/payments, restorable
  const [appeals, setAppeals] = useState([]);             // fundraising appeals/campaigns gifts can be credited to
  const [visitorLog, setVisitorLog] = useState([]);       // daily museum visitor counts
  const [researchRequests, setResearchRequests] = useState([]); // research / genealogy requests
  const [deposits, setDeposits] = useState([]);           // bank deposits (which payments/gifts went in each)
  const [selections, setSelections] = useState([]);       // saved selections: named, re-runnable mailing filters (lib/groups.js)
  const [mailLog, setMailLog] = useState([]);             // mailings marked as sent: { id, date, name, kind, template, stage, ids: [contactIds] }
  const [customFields, setCustomFields] = useState([]); // user-defined contact fields [{id, label, type:"text"|"date"|"number"|"select", options:[]}]
  const addActivity = React.useCallback((entry) => {
    setActivityLog((prev) => [{ id: "act" + Date.now() + Math.random().toString(36).slice(2,5), ts: new Date().toISOString(), ...entry }, ...prev].slice(0, ACTIVITY_CAP));
  }, []);
  const [docCategories, setDocCategories] = useState(DOC_CATEGORIES); // legacy; migrated into folders
  const [docFolders, setDocFolders] = useState([]); // [{id, name, parent}] tree; files carry folderId
  const [docViews, setDocViews] = useState([]); // saved Document Center views [{id, name, filters}] (0.9.110)
  const [docRules, setDocRules] = useState([]); // matching rules: words → filing suggestions (0.9.111)
  const [docFields, setDocFields] = useState([]); // custom fields for documents [{id, name, type, options}] (0.9.111)
  const [changeLog, setChangeLog] = useState([]); // every change, by you or Claude, with before/after, undoable one by one (0.9.112)
  const [loaded, setLoaded] = useState(false);
  // Shared-folder + single-writer state (desktop): another computer may own the
  // data file, or the configured shared folder may be unreachable.
  const [readOnlyInfo, setReadOnlyInfo] = useState(null);   // lock owner when read-only
  const [locationProblem, setLocationProblem] = useState(null); // unreachable shared folder path
  const [readProblem, setReadProblem] = useState(null);   // data file exists but couldn't be read
  const [loadError, setLoadError] = useState(null);       // loading threw partway; autosave stays off
  const saveFailedRef = React.useRef(false);              // the same, for the save on close
  const [saveFailed, setSaveFailed] = useState(null);     // last autosave didn't reach the disk
  React.useEffect(() => {
    if (!(typeof window !== "undefined" && window.hestia && window.hestia.onSaveStatus)) return;
    return window.hestia.onSaveStatus((st) => {
      const bad = !!st && st.ok === false; saveFailedRef.current = bad;
      setSaveFailed((was) => (!bad ? null : was && was.error === st.error ? was : st)); // the same failure again: keep the retry timer going
    });
  }, []);
  // Optional app password: null = still checking, true = show lock screen.
  const [appLocked, setAppLocked] = useState(() => (typeof window !== "undefined" && window.hestia && window.hestia.appLockStatus) ? null : false);
  const [appLockOn, setAppLockOn] = useState(false);
  // With an app password set, Hestia locks itself when closed to the tray, and after 30 minutes
  // with no one using it (0.9.114). Before, it locked only when it started.
  const lockNow = React.useCallback(() => { if (window.api && window.api.vaultLock) window.api.vaultLock().catch(() => {}); if (mainRef.current && mainRef.current.scrollTop) lockScroll.current = mainRef.current.scrollTop; else lockScroll.current = 0; setAppLocked(true); }, []);
  const openedOnce = React.useRef(false); // the app has been shown since it started
  const lockScroll = React.useRef(0);
  React.useEffect(() => {
    if (!appLockOn) return undefined;
    const off = window.hestia && window.hestia.onLockNow ? window.hestia.onLockNow(lockNow) : null;
    const IDLE_MS = 30 * 60 * 1000; let t = null;
    const poke = () => { clearTimeout(t); t = setTimeout(lockNow, IDLE_MS); };
    const evs = ["mousedown", "keydown", "wheel", "touchstart"];
    evs.forEach((ev) => window.addEventListener(ev, poke, { passive: true })); poke();
    return () => { clearTimeout(t); evs.forEach((ev) => window.removeEventListener(ev, poke)); if (off) off(); };
  }, [appLockOn, lockNow]);
  React.useEffect(() => {
    if (!(typeof window !== "undefined" && window.hestia && window.hestia.appLockStatus)) return;
    window.hestia.appLockStatus().then((r) => { const on = !!(r && r.enabled); setAppLockOn(on); setAppLocked(on); }).catch(() => setAppLocked(false));
  }, []);
  React.useEffect(() => {
    if (!(typeof window !== "undefined" && window.hestia && window.hestia.onLockLost)) return;
    return window.hestia.onLockLost((owner) => setReadOnlyInfo(owner || { host: "another computer" }));
  }, []);
  setLEVELS(levels); // keep the module reference in sync for all components
  React.useMemo(() => setNAME_KEYS(nameKeyIndex(contacts)), [contacts]); // report sorting files people by their real last name
  React.useMemo(() => setCONTACT_IDS(contactIdIndex(contacts)), [contacts]); // clicking a name in a report opens that person
  const [confirmReq, setConfirmReq] = useState(null);
  // One-time: make sure the two requested thank-you templates exist in saved data. Only once
  // (0.9.114): before, it ran on every start, so deleting either template never stuck.
  React.useEffect(() => {
    if (!loaded || thankYousSeeded) return;
    setLetterTemplates((prev) => {
      const missing = DEFAULT_LETTER_TEMPLATES.filter((d) => (d.id === "lt-thankdonate" || d.id === "lt-thankrenew") && !prev.some((t) => t.id === d.id));
      return missing.length ? [...prev, ...missing] : prev;
    });
    setThankYousSeeded(true);
  }, [loaded, thankYousSeeded]);
  setAppConfirm((message) => new Promise((resolve) => {
    setConfirmReq({ message, resolve: (ok) => { setConfirmReq(null); resolve(ok); } });
  }));
  const [alertReq, setAlertReq] = useState(null);
  setAppAlert((message) => new Promise((resolve) => {
    setAlertReq({ message, resolve: () => { setAlertReq(null); resolve(); } });
  }));
  setORG_NAME((orgInfo && orgInfo.name) || ""); // keep org name available to non-React merge-field helpers
  setORG_INFO(orgInfo || null);
  const supporterWord = !!orgInfo && orgInfo.memberWord === "supporter"; // Settings → Organization (0.9.105)
  setSupporterMode(supporterWord); // printed documents read this (receipts.js printHTML)

  // ── Load saved data on startup (desktop only) ──
  React.useEffect(() => {
    let cancelled = false;
    let loadFailed = false;
    async function load() {
      if (!(typeof window !== "undefined" && window.hestia && window.hestia.load)) {
        // Browser preview: no desktop backend. Seed realistic demo data so the
        // mockup shows how things look. Never runs in the packaged app.
        try {
          const demo = buildDemoData();
          setContacts(demo.contacts);
          setDonations(backfillReceiptNumbers(linkDonationsToContacts(demo.donations, demo.contacts || []).donations));
          setPayments(demo.payments);
          setTasks(demo.tasks);
          setVolHours(demo.volHours);
          setShifts(demo.shifts);
          setEvents(demo.events);
          setStock(demo.stock);
          setInventory(demo.inventory);
          setCommittees(demo.committees);
          setGrants(demo.grants);
          setActivityLog(demo.activityLog);
          setAppeals(demo.appeals || []);
          setVisitorLog(demo.visitorLog || []);
          setResearchRequests(demo.researchRequests || []);
          setOrgInfo(demo.orgInfo);
        } catch (e) { console.error("demo seed failed", e); }
      }
      if (typeof window !== "undefined" && window.hestia && window.hestia.load) {
        try {
          const saved = await window.hestia.load();
          if (saved && saved.readError) {
            // The file is there but damaged — never open empty and autosave over it.
            if (!cancelled) setReadProblem(saved.readError);
            loadFailed = true;
            return;
          }
          if (saved && saved.locationUnavailable) {
            // Never fall back to an older local copy silently — stop and ask.
            if (!cancelled) setLocationProblem(saved.locationUnavailable);
            loadFailed = true;
            return;
          }
          if (!cancelled && saved && saved._meta && saved._meta.readOnly) setReadOnlyInfo(saved._meta.lockedBy || { host: "another computer" });
          if (!cancelled && saved && saved.data) {
            const d = saved.data;
            if (d.contacts) setContacts(d.contacts);
            if (d.catalog) setStock(d.catalog);
            if (d.inventory) setInventory(d.inventory);
            if (d.levels) setLevels(d.levels);
            if (d.givingTiers) setGivingTiers(d.givingTiers);
            if (d.donations) setDonations(backfillReceiptNumbers(linkDonationsToContacts(d.donations, d.contacts || []).donations));
            if (d.payments) setPayments(d.payments);
            if (d.drawerHistory) setDrawerHistory(d.drawerHistory);
            // an open cash drawer (0.9.114): its opening till, the sales rung up and cash refunds
            // given since, so closing Hestia mid-day doesn't lose the session before end of day
            if (d.drawer && typeof d.drawer.till === "number") { setTill(d.drawer.till); setPosSales(Array.isArray(d.drawer.sales) ? d.drawer.sales : []); setDrawerRefunds(Array.isArray(d.drawer.refunds) ? d.drawer.refunds : []); }
            if (d.letterTemplates) setLetterTemplates(d.letterTemplates);
            if (d.contactTags) setContactTags(d.contactTags);
            if (d.letterLogo) setLetterLogo(d.letterLogo);
            if (d.orgInfo) setOrgInfo(d.orgInfo);
            if (d.letterheads && d.letterheads.length) setLetterheads(d.letterheads);
            // ── Volunteer merge migration (one-time, idempotent) ──
            // Fold the old separate volunteer profiles into contacts. After this,
            // contacts (tagged "Volunteer", with a .vol detail object) are the
            // single source of truth; the volunteers[] array is retired.
            {
              const mig = migrateVolunteers(d.contacts, d.volunteers, d.volHours, d.shifts);
              if (mig.migrated) {
                setContacts(mig.contacts);
                setVolHours(mig.volHours);
                setShifts(mig.shifts);
                setVolunteers([]); // retired; data now lives on contacts
              } else {
                if (d.volunteers) setVolunteers(d.volunteers);
                if (d.shifts) setShifts(d.shifts);
                if (d.volHours) setVolHours(d.volHours);
              }
            }
            if (d.salesHistory) setSalesHistory(d.salesHistory);
            if (d.events) setEvents(d.events);
            if (d.grants) setGrants(d.grants);
            if (d.calEvents) setCalEvents(d.calEvents);
            if (d.grantBoiler) setGrantBoiler(d.grantBoiler);
            if (d.grantConfig) setGrantConfig(d.grantConfig);
            if (Array.isArray(d.grantOpps)) setGrantOpps(d.grantOpps);
            if (Array.isArray(d.funders)) setFunders(d.funders);
            if (d.posSettings) setPosSettings(d.posSettings);
            if (d.discounts) setDiscounts(d.discounts);
            if (d.tasks) setTasks(d.tasks);
            if (d.committees) setCommittees(d.committees);
            if (d.mainTeamUser) setMainTeamUser(d.mainTeamUser);
            if (d.envSettings) setEnvSettings({ ...DEFAULT_ENV_SETTINGS, ...d.envSettings });
            if (d.labelSettings) setLabelSettings(d.labelSettings);
            if (d.documents) setDocuments(d.documents);
            if (d.activityLog) setActivityLog(Array.isArray(d.activityLog) ? d.activityLog.slice(0, ACTIVITY_CAP) : []);
            {
              // Thank-you letters: pictures kept once instead of inside every gift (0.9.114).
              // Older files carry them in each ackCopy; pack those once, then drop unused pictures.
              let imgs = d.ackImages && typeof d.ackImages === "object" ? d.ackImages : {};
              const packed = packAllAcks(d.donations, imgs);
              if (packed) { setDonations((cur) => { const byId = new Map(packed.donations.map((x) => [x.id, x.ackCopy])); return cur.map((x) => byId.has(x.id) && byId.get(x.id) !== x.ackCopy ? { ...x, ackCopy: byId.get(x.id) } : x); }); imgs = packed.images; }
              setAckImages(pruneAckImages([packed ? packed.donations : d.donations, d.deletedBin, d.changeLog], imgs));
            }
            if (d.customFields) setCustomFields(d.customFields);
            if (Array.isArray(d.deletedBin)) setDeletedBin(d.deletedBin);
            if (Array.isArray(d.appeals)) setAppeals(d.appeals);
            if (Array.isArray(d.visitorLog)) setVisitorLog(d.visitorLog);
            if (Array.isArray(d.researchRequests)) setResearchRequests(d.researchRequests);
            if (Array.isArray(d.deposits)) setDeposits(d.deposits);
            if (Array.isArray(d.mailLog)) setMailLog(d.mailLog);
            if (Array.isArray(d.selections)) setSelections(d.selections);
            if (d.docCategories) setDocCategories(d.docCategories);
            if (d.docFolders) setDocFolders(d.docFolders);
            if (Array.isArray(d.docViews)) setDocViews(d.docViews);
            if (Array.isArray(d.docRules)) setDocRules(d.docRules);
            if (Array.isArray(d.docFields)) setDocFields(d.docFields);
            if (Array.isArray(d.changeLog)) setChangeLog(d.changeLog);
            if (d.settings) {
              if (typeof d.settings.dark === "boolean") setDark(d.settings.dark);
              if (typeof d.settings.accentTheme === "string") setAccentTheme(themeFromSettings(d.settings));
              if (d.settings.backupCfg) setBackupCfg(d.settings.backupCfg);
              if (d.settings.openGroup !== undefined) setOpenGroup(d.settings.openGroup);
              if (typeof d.settings.navCollapsed === "boolean") setNavCollapsed(d.settings.navCollapsed);
              if (d.settings.navMode) setNavMode(d.settings.navMode);
              if (d.settings.thankYousSeeded === true) setThankYousSeeded(true);
            }
          }
        } catch (e) { console.error(e); loadFailed = true; if (!cancelled) setLoadError(String(e && e.message || e)); }
      }
      // Only enable autosave if load did NOT error. If load threw partway, state
      // may be incomplete; writing it back would overwrite the good saved file.
      if (!cancelled && !loadFailed) setLoaded(true);
    }
    load();
    return () => { cancelled = true; };
  }, []);

  // ── Save whenever data changes (desktop only), after first load ──
  // Autosave, debounced: collect rapid changes and write once after a short pause,
  // instead of serializing-and-writing the whole dataset on every keystroke (which caused input lag).
  const buildSnapshot = () => ({ app: "Hestia", version: 1, saved: new Date().toISOString(), data: { contacts, catalog: stock, inventory, levels, givingTiers, donations, payments, drawerHistory, letterTemplates, contactTags, letterLogo, orgInfo, letterheads, volunteers, shifts, volHours, salesHistory, events, grants, grantBoiler, grantConfig, grantOpps, funders, calEvents, posSettings, discounts, tasks, committees, mainTeamUser, envSettings, labelSettings, documents, docCategories, docFolders, docViews, docRules, docFields, changeLog, activityLog, ackImages, customFields, deletedBin, appeals, visitorLog, researchRequests, deposits, mailLog, selections, drawer: till === null ? null : { till, sales: posSales, refunds: drawerRefunds }, settings: { dark, accentTheme, look: LOOK, backupCfg, openGroup, navCollapsed, navMode, thankYousSeeded } } });
  // keep the latest snapshot in a ref so a flush-on-close always has current data
  const snapshotRef = React.useRef(buildSnapshot);
  snapshotRef.current = buildSnapshot;
  setGET_SNAPSHOT(() => snapshotRef.current());
  const pendingRef = React.useRef(false);
  const uiPendingRef = React.useRef(false); // only display choices changed since the last save
  const logPendingRef = React.useRef(false); // only Change history changed since the last save (a Password Vault change)
  const closingLog = React.useRef(null);     // history entries made while closing (see onCommit)
  const undoFlushRef = React.useRef(null);   // set below, once the undo history exists

  React.useEffect(() => {
    if (!loaded || readOnlyInfo) return; // read-only: another computer owns the data file
    if (!(typeof window !== "undefined" && window.hestia && window.hestia.save)) return;
    pendingRef.current = true;
    const handle = setTimeout(() => {
      window.hestia.save(snapshotRef.current());
      pendingRef.current = false; uiPendingRef.current = false; logPendingRef.current = false;
    }, 800);
    return () => clearTimeout(handle);
  }, [contacts, stock, inventory, levels, givingTiers, donations, payments, drawerHistory, letterTemplates, contactTags, letterLogo, orgInfo, letterheads, volunteers, shifts, volHours, salesHistory, events, grants, grantBoiler, grantConfig, grantOpps, funders, calEvents, posSettings, discounts, tasks, committees, mainTeamUser, envSettings, labelSettings, documents, docCategories, docFolders, docViews, docRules, docFields, activityLog, ackImages, customFields, deletedBin, appeals, visitorLog, researchRequests, deposits, mailLog, selections, till, posSales, drawerRefunds, thankYousSeeded, backupCfg, loaded, readOnlyInfo]);
  // Display choices (theme, which menu group is open, the menu's layout) ride along with the next
  // save, or the save on close, instead of each writing the whole data file (0.9.114): opening a
  // menu group used to rewrite all of Hestia's data.
  // Only a change made after loading counts: the values loaded from the file aren't news, and
  // marking them would make every close write the data file (over a restore, say).
  const uiSeen = React.useRef(false);
  React.useEffect(() => {
    if (!loaded || readOnlyInfo) return;
    if (!uiSeen.current) { uiSeen.current = true; return; }
    uiPendingRef.current = true;
  }, [dark, accentTheme, openGroup, navCollapsed, navMode, loaded, readOnlyInfo]);

  // A save that didn't reach the disk (a shared folder away for a moment, the file held by an
  // antivirus scan) is tried again every 10 seconds, and counts as unsaved until it does, so closing
  // Hestia saves it too. Before, it waited for the next edit; with none, the change was lost.
  React.useEffect(() => {
    if (!saveFailed || !loaded || readOnlyInfo) return undefined;
    const handle = setInterval(() => { window.hestia.save(snapshotRef.current()); }, 10000);
    return () => clearInterval(handle);
  }, [saveFailed, loaded, readOnlyInfo]);

  // The change log rides along with each save above (it's updated just before it). On its own
  // (a Password Vault change, an undo marker) it's saved after a short pause.
  React.useEffect(() => {
    if (!loaded || readOnlyInfo || !(typeof window !== "undefined" && window.hestia && window.hestia.save)) return undefined;
    logPendingRef.current = true;
    const handle = setTimeout(() => { if (!pendingRef.current && logPendingRef.current) { window.hestia.save(snapshotRef.current()); logPendingRef.current = false; } }, 2500);
    return () => clearTimeout(handle);
  }, [changeLog]);

  // If the window closes while a save is still pending, write immediately so nothing is lost.
  React.useEffect(() => {
    const flush = () => {
      // the last change may still be in its quiet period, not in Change history yet: put it there
      closingLog.current = []; try { if (undoFlushRef.current) undoFlushRef.current(); } catch (e) { console.error(e); }
      const late = closingLog.current; closingLog.current = null;
      if ((pendingRef.current || uiPendingRef.current || logPendingRef.current || saveFailedRef.current || late.length) && typeof window !== "undefined" && window.hestia && window.hestia.save) {
        // prefer the synchronous save on close so the write can't be cut off
        const snap = snapshotRef.current();
        if (late.length) snap.data.changeLog = late.reduce((log, e) => addEntry(log, e), snap.data.changeLog);
        (window.hestia.saveOnClose || window.hestia.saveSync || window.hestia.save)(snap);
        pendingRef.current = false; uiPendingRef.current = false; logPendingRef.current = false;
      }
    };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);

  // ── Attachments: once per start, move any photos/receipts still stored inside the data
  // file out into the attachments folder, then remove attachment files nothing uses.
  const attTidied = React.useRef(false);
  const undoRebaseRef = React.useRef(null); // set below, once the undo history exists
  React.useEffect(() => {
    if (!loaded || readOnlyInfo || attTidied.current || !(typeof window !== "undefined" && window.hestia && window.hestia.saveAttachment)) return;
    attTidied.current = true;
    (async () => {
      try {
        const m = await migrateInlineAttachments(inventory, stock);
        if (m) { undoRebaseRef.current && undoRebaseRef.current(); setInventory((prev) => applyAttachmentPatches(prev, m.inventory)); setStock((prev) => applyAttachmentPatches(prev, m.stock)); }
        const refs = attachmentRefs(applyAttachmentPatches(inventory, m && m.inventory), applyAttachmentPatches(stock, m && m.stock));
        if (window.hestia.cleanAttachments) await window.hestia.cleanAttachments(refs);
      } catch (e) { console.error("attachment tidy failed", e); }
    })();
  }, [loaded, readOnlyInfo]); // runs once after load

  // ── Push a lightweight snapshot to main so its background notification check
  // has data to compare against. Debounced so it doesn't fire on every keystroke.
  // Only the fields the check reads: id/name/level/status/renews for contacts,
  // reportDue+checklist for grants, expiry for documents, due/done for tasks,
  // ack for donations. Everything else stays in the renderer.
  React.useEffect(() => {
    if (!loaded || typeof window === "undefined" || !window.hestia || !window.hestia.notifSetSnapshot) return;
    const handle = setTimeout(() => {
      const snap = {
        contacts: (contacts || []).map((c) => ({ id: c.id, first: c.first, last: c.last, org: c.org || "", lifetime: isLifetime(c, levels), email: c.email, level: c.level, status: c.status, renews: c.renews, deceased: !!c.deceased, familyOf: c.familyOf || "" })),
        grants: (grants || []).map((g) => ({ id: g.id, funder: g.funder, program: g.program, reportDue: g.reportDue || (g.deadlines && g.deadlines.reportDue) || "", checklist: g.checklist,
          reports: (g.reports || []).map((r) => ({ id: r.id, kind: r.kind, due: r.due, submitted: r.submitted })), deliverables: (g.deliverables || []).map((d) => ({ id: d.id, text: d.text, due: d.due, done: d.done })) })),
        grantOpps: (grantOpps || []).filter((o) => o.status === "Watching" || o.status === "Planning to apply").map((o) => ({ id: o.id, funder: o.funder, program: o.program, status: o.status, due: nextOppDeadline(o), loi: o.loiDeadline || "" })), // yearly entries already rolled forward
        documents: (documents || []).map((d) => ({ id: d.id, name: d.name, expiry: d.expiry })),
        tasks: (tasks || []).map((t) => ({ id: t.id, title: t.title || t.label, done: t.done, due: t.due, assignedTo: t.assignedTo, assignedToCommittee: t.assignedToCommittee })),
        donations: (donations || []).filter((d) => !d.anonymous && d.contact !== "Anonymous").map((d) => ({ ack: d.ack })), // nobody to thank for an anonymous gift, as on the Dashboard
        committees: (committees || []).map((c) => ({ id: c.id, name: c.name, memberIds: c.memberIds, reminders: c.reminders })),
        wording: supporterWord ? "supporter" : "member", // Windows pop-ups use the same word (0.9.105)
      };
      window.hestia.notifSetSnapshot(snap);
    }, 1200);
    return () => clearTimeout(handle);
  }, [loaded, contacts, levels, grants, grantOpps, documents, tasks, donations, committees, supporterWord]);

  // Open the page a notification (or search result) points at. For Settings the
  // reference is the tab to open (e.g. "backup"); elsewhere it selects a record.
  const jumpTo = (pg, id) => {
    if (!pg) return;
    if (pg === "settings") setSettingsTab(id || null); else if (id) setSel(id);
    setPage(pg);
  };
  const jumpRef = React.useRef(jumpTo); jumpRef.current = jumpTo;
  // Unread count for the sidebar's Notifications item (the top menu's bell keeps its own).
  const notifCenter = useNotifications();
  // When a notification (toast or notification center) is clicked, jump to the right page.
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.hestia || !window.hestia.onNotifJump) return;
    return window.hestia.onNotifJump(({ page, refId }) => jumpRef.current(page, refId));
  }, []);

  const saveContact = (c) => {
    setContacts((prev) => {
      const isExisting = prev.some((x) => x.id === c.id);
      const before = isExisting ? prev.find((x) => x.id === c.id) : null;
      // Donations carry a contactId link, but also a snapshotted name string for
      // display (and for legacy records with no id). A plain rename \u2014 unlike a
      // merge, which already handles this \u2014 never used to touch that stored
      // text, so a renamed donor's gifts kept showing their OLD name everywhere
      // (the Giving list, receipts, reports) even though the id link was fine.
      // Keep the display text current whenever the name actually changes.
      if (before && fullName(before) !== fullName(c) && setDonations) {
        const newName = fullName(c);
        setDonations((prevD) => prevD.map((d) => d.contactId === c.id ? { ...d, contact: newName } : d));
      }
      const next = isExisting ? prev.map((x) => x.id === c.id ? c : x) : [...prev, c];
      // Family membership: everyone on the primary's family list carries the primary's
      // level, status and renewal date (and loses it when taken off the list). Runs on every
      // save of a primary, so renewing or editing the primary updates the whole family.
      if ((c.family || []).length || (before && (before.family || []).length) || prev.some((x) => x.familyOf === c.id)) return syncFamilyMembers(next, c);
      return next;
    });
  };

  // ── Restore a full backup losslessly: every key the save writes is restored here. ──
  // Passed down to Settings/BackupRestore so a restore can never silently drop data types.
  const applyFullRestore = (wrapper) => {
    let d = wrapper && wrapper.data ? wrapper.data : wrapper;
    if (!d) return;
    // an older backup keeps the pictures inside each thank-you letter: pack them first (lib/ackcopy.js)
    let restoredAckImages = d.ackImages && typeof d.ackImages === "object" ? d.ackImages : {};
    { const packed = packAllAcks(d.donations, restoredAckImages); if (packed) { d = { ...d, donations: packed.donations }; restoredAckImages = packed.images; } }
    // Record lists are REPLACED (0.9.114): a backup without one (made before that part of Hestia
    // existed, or when it was empty) means "none", not "keep today's". Before, only seven lists
    // worked that way, so restoring an older backup left today's events, grants, tasks… mixed in.
    // Settings (organization, register, envelopes…) still keep today's when the backup has none.
    const list = (x) => (Array.isArray(x) ? x : []);
    if (d.contacts) setContacts(d.contacts);
    setStock(list(d.catalog));
    setInventory(list(d.inventory));
    if (d.levels) setLevels(d.levels);
    if (d.givingTiers) setGivingTiers(d.givingTiers);
    setDonations(backfillReceiptNumbers(linkDonationsToContacts(list(d.donations), d.contacts || []).donations));
    setPayments(list(d.payments));
    setDrawerHistory(list(d.drawerHistory));
    if (d.letterTemplates) setLetterTemplates(d.letterTemplates);
    if (d.contactTags) setContactTags(d.contactTags);
    if (d.letterLogo) setLetterLogo(d.letterLogo);
    if (d.orgInfo) setOrgInfo(d.orgInfo);
    if (d.letterheads && d.letterheads.length) setLetterheads(d.letterheads);
    {
      const mig = migrateVolunteers(d.contacts, d.volunteers, d.volHours, d.shifts);
      if (mig.migrated) {
        setContacts(mig.contacts);
        setVolHours(mig.volHours);
        setShifts(mig.shifts);
        setVolunteers([]);
      } else {
        // replaced like the lists above: a backup without them means none
        setVolunteers(list(d.volunteers));
        setShifts(list(d.shifts));
        setVolHours(list(d.volHours));
      }
    }
    setSalesHistory(list(d.salesHistory));
    // the cash drawer as it was: open with its sales, or closed. Backups from before the drawer was
    // saved (0.9.114) say nothing about it, so today's is left alone.
    if ("drawer" in d) {
      const open = d.drawer && typeof d.drawer.till === "number" ? d.drawer : null;
      setTill(open ? open.till : null); setPosSales(open ? list(open.sales) : []); setDrawerRefunds(open ? list(open.refunds) : []);
    }
    setEvents(list(d.events));
    setGrants(list(d.grants));
    setCalEvents(list(d.calEvents));
    if (Array.isArray(d.grantBoiler)) setGrantBoiler(d.grantBoiler); // reusable text, like a setting: kept when the backup has none
    if (d.grantConfig) setGrantConfig(d.grantConfig);
    setGrantOpps(list(d.grantOpps));
    setFunders(list(d.funders));
    if (d.posSettings) setPosSettings(d.posSettings);
    if (d.discounts) setDiscounts(d.discounts);
    setTasks(list(d.tasks));
    setCommittees(list(d.committees));
    setMainTeamUser(d.mainTeamUser || "");
    if (d.envSettings) setEnvSettings({ ...DEFAULT_ENV_SETTINGS, ...d.envSettings });
    if (d.labelSettings) setLabelSettings(d.labelSettings);
    setDocuments(list(d.documents));
    if (d.docCategories) setDocCategories(d.docCategories);
    setDocFolders(list(d.docFolders));
    setDocViews(list(d.docViews));
    setDocRules(list(d.docRules));
    setDocFields(list(d.docFields));
    setChangeLog(list(d.changeLog));
    setActivityLog(list(d.activityLog).slice(0, ACTIVITY_CAP));
    setAckImages(restoredAckImages);
    setCustomFields(list(d.customFields));
    // A restore REPLACES these (an older backup without them means "none").
    setDeletedBin(Array.isArray(d.deletedBin) ? d.deletedBin : []);
    setAppeals(Array.isArray(d.appeals) ? d.appeals : []);
    setVisitorLog(Array.isArray(d.visitorLog) ? d.visitorLog : []);
    setResearchRequests(Array.isArray(d.researchRequests) ? d.researchRequests : []);
    setDeposits(Array.isArray(d.deposits) ? d.deposits : []);
    setMailLog(Array.isArray(d.mailLog) ? d.mailLog : []);
    setSelections(Array.isArray(d.selections) ? d.selections : []);
    if (d.settings) {
      if (typeof d.settings.dark === "boolean") setDark(d.settings.dark);
      if (typeof d.settings.accentTheme === "string") setAccentTheme(themeFromSettings(d.settings));
      if (d.settings.backupCfg) setBackupCfg(d.settings.backupCfg);
      if (d.settings.openGroup !== undefined) setOpenGroup(d.settings.openGroup);
      if (typeof d.settings.navCollapsed === "boolean") setNavCollapsed(d.settings.navCollapsed);
      if (d.settings.navMode) setNavMode(d.settings.navMode);
    }
  };

  // ── recently-deleted bin ──
  const binPut = (entry) => setDeletedBin((prev) => [{ id: "bin" + Date.now() + Math.random().toString(36).slice(2, 6), deletedAt: new Date().toISOString(), ...entry }, ...prev]);
  const binRestore = (entryId) => {
    const e = (deletedBin || []).find((x) => x.id === entryId); if (!e) return { ok: false, msg: "Not found." };
    if (e.kind === "document" && e.record && purgedFiles.current.has(e.record.storedName)) return { ok: false, msg: "That document's file was deleted for good when Recently deleted was emptied, so it can't be put back." };
    const r = e.record;
    if (e.kind === "contact") {
      if ((contacts || []).some((c) => c.id === r.id)) return { ok: false, msg: "A contact with this record ID already exists — it may have been restored already." };
      const rel = e.related || {};
      setContacts((prev) => {
        let next = [...prev, r];
        // put back links other records had to this person, where still possible
        if (rel.spouseOf) next = next.map((x) => x.id === rel.spouseOf && !x.spouseId ? { ...x, spouseId: r.id } : x);
        (rel.familyOf || []).forEach((fid) => { next = next.map((x) => x.id === fid ? { ...x, family: Array.from(new Set([...(x.family || []), r.id])) } : x); });
        (rel.orgLinkOf || []).forEach((ol) => { next = next.map((x) => x.id === ol.personId && !(x.orgLinks || []).some((l) => l.contactId === r.id) ? { ...x, orgLinks: [...(x.orgLinks || []), ol.link] } : x); });
        // a restored family primary covers their family again
        return syncFamilyMembers(next, r);
      });
      if ((rel.volHours || []).length) setVolHours((prev) => [...(prev || []), ...rel.volHours.filter((h) => !(prev || []).some((p) => p.id === h.id))]);
      if ((rel.shiftIds || []).length) setShifts((prev) => (prev || []).map((sh) => rel.shiftIds.includes(sh.id) && !(sh.signups || []).includes(r.id) ? { ...sh, signups: [...(sh.signups || []), r.id] } : sh));
      if ((rel.eventRegs || []).length) setEvents((prev) => (prev || []).map((ev) => { const mine = rel.eventRegs.filter((x) => x.eventId === ev.id).map((x) => x.reg).filter((reg) => !(ev.regs || []).some((q) => q.id === reg.id)); return mine.length ? { ...ev, regs: [...(ev.regs || []), ...mine] } : ev; }));
    } else if (e.kind === "donation") {
      if ((donations || []).some((d) => d.id === r.id)) return { ok: false, msg: "That gift is already back in Giving." };
      setDonations((prev) => [r, ...prev]);
    } else if (e.kind === "payment") {
      if ((payments || []).some((p) => p.id === r.id)) return { ok: false, msg: "That payment is already back." };
      setPayments((prev) => [r, ...prev]);
    } else if (e.kind === "event") {
      if ((events || []).some((x) => x.id === r.id)) return { ok: false, msg: "That event is already back in Events." };
      setEvents((prev) => [r, ...(prev || [])]);
    } else if (e.kind === "document") {
      if ((documents || []).some((x) => x.id === r.id)) return { ok: false, msg: "That document is already back in the Document Center." };
      setDocuments((prev) => [r, ...(prev || [])]);
    }
    setDeletedBin((prev) => prev.filter((x) => x.id !== entryId));
    addActivity({ kind: "restored", who: e.label || "", desc: `Restored ${e.kind} from Recently deleted: ${e.label || ""}` });
    return { ok: true };
  };
  // A document waits in the bin with its file; deleting it for good removes the file too.
  // Files deleted for good this session. Undo can bring back a Recently deleted list that still
  // names them, so restoring one of those is refused instead of making an entry with no file (0.9.114).
  const purgedFiles = React.useRef(new Set());
  const purgeDocFiles = (entries) => {
    const names = entries.filter((e) => e.kind === "document" && e.record).flatMap((e) => [e.record.storedName, ...((e.record.history || []).map((h) => h.storedName))]).filter(Boolean);
    const inUse = new Set((documents || []).flatMap((d) => [d.storedName, ...((d.history || []).map((h) => h.storedName))]));
    const gone = names.filter((n) => !inUse.has(n)); // never a file a live document still uses
    gone.forEach((n) => purgedFiles.current.add(n));
    if (gone.length && typeof window !== "undefined" && window.hestia && window.hestia.deleteDocument) {
      window.hestia.deleteDocument(gone).catch((e) => ({ ok: false, error: String(e) })).then((r) => {
        if (r && r.ok === false) appAlert(`A document's file couldn't be deleted from this computer (${r.error || "unknown error"}). It may be open in another program — open the Document Center's folder (📂 Open folder) to delete it yourself.`);
      });
    }
  };
  const binPurge = (entryId) => { purgeDocFiles((deletedBin || []).filter((x) => x.id === entryId)); setDeletedBin((prev) => prev.filter((x) => x.id !== entryId)); };
  const binEmpty = () => { purgeDocFiles(deletedBin || []); setDeletedBin([]); };
  // ── Undo / redo ── everything the person edits; not the activity log (a record of what
  // happened), display settings, or Document Center entries (their files are on disk).
  const undoData = { contacts, stock, inventory, levels, givingTiers, donations, payments, drawerHistory, letterTemplates, contactTags, letterLogo, orgInfo, letterheads, volunteers, shifts, volHours, salesHistory, events, grants, grantBoiler, grantConfig, grantOpps, funders, calEvents, posSettings, discounts, tasks, committees, mainTeamUser, envSettings, labelSettings, customFields, deletedBin, appeals, visitorLog, researchRequests, deposits, mailLog, selections, till, posSales, drawerRefunds, documents, docFolders, docViews, docRules, docFields, backupCfg };
  const undoSetters = { contacts: setContacts, stock: setStock, inventory: setInventory, levels: setLevels, givingTiers: setGivingTiers, donations: setDonations, payments: setPayments, drawerHistory: setDrawerHistory, letterTemplates: setLetterTemplates, contactTags: setContactTags, letterLogo: setLetterLogo, orgInfo: setOrgInfo, letterheads: setLetterheads, volunteers: setVolunteers, shifts: setShifts, volHours: setVolHours, salesHistory: setSalesHistory, events: setEvents, grants: setGrants, grantBoiler: setGrantBoiler, grantConfig: setGrantConfig, grantOpps: setGrantOpps, funders: setFunders, calEvents: setCalEvents, posSettings: setPosSettings, discounts: setDiscounts, tasks: setTasks, committees: setCommittees, mainTeamUser: setMainTeamUser, envSettings: setEnvSettings, labelSettings: setLabelSettings, customFields: setCustomFields, deletedBin: setDeletedBin, appeals: setAppeals, visitorLog: setVisitorLog, researchRequests: setResearchRequests, deposits: setDeposits, mailLog: setMailLog, selections: setSelections, till: setTill, posSales: setPosSales, drawerRefunds: setDrawerRefunds, documents: setDocuments, docFolders: setDocFolders, docViews: setDocViews, docRules: setDocRules, docFields: setDocFields, backupCfg: setBackupCfg };
  // The change log: each undo step (yours or Claude's) is kept with what changed, so it can be undone later.
  const onCommit = React.useCallback((before, after, meta) => {
    const entry = makeEntry(before, after, meta);
    if (!entry) return;
    if (closingLog.current) closingLog.current.push(entry); // closing: this state won't be drawn again
    setChangeLog((prev) => {
      let next = addEntry(prev, entry);
      if (meta.reverts) next = next.map((e) => (e.id === meta.reverts ? { ...e, undone: entry.id } : e));
      return next;
    });
  }, []);
  const undo = useUndoHistory({ loaded, enabled: !readOnlyInfo && !appLocked, data: undoData, onCommit,
    apply: (d) => { for (const k of Object.keys(undoSetters)) if (k in d) undoSetters[k](() => d[k]); } });
  // a change outside the saved data (Password Vault) goes in the log too
  const logOutside = React.useCallback((info) => setChangeLog((prev) => addEntry(prev, makeOutsideEntry(info))), []);
  // wait until React has drawn the latest state, so the undo history sees it
  const settle = () => new Promise((res) => { const start = undo.current(); let n = 0; const tick = () => { if (undo.current() !== start || ++n > 20) res(); else setTimeout(tick, 15); }; setTimeout(tick, 0); });
  // Undo one change from the change log. Returns { ok, conflicts } — with conflicts and no force, nothing is changed.
  const undoFromLog = async (entryId, { force = false, by, vaultPassword } = {}) => {
    const entry = changeLog.find((e) => e.id === entryId);
    if (!entry) return { ok: false, conflicts: ["That change isn't in the log any more."] };
    if (!canUndo(entry)) return { ok: false, conflicts: [entry.undone ? "That change was already undone." : "This change can't be undone from the log."] };
    const plan = planUndo(entry, undo.current(), { force });
    if (plan.conflicts.length && !force) return { ok: false, conflicts: plan.conflicts };
    for (const c of plan.outside) {
      if (c.key === "vault" && c.revert && window.api && window.api.vaultRevert) {
        const r = await window.api.vaultRevert({ changeId: c.revert, ...(vaultPassword ? { password: vaultPassword } : {}) }).catch((e) => ({ ok: false, error: String(e) }));
        if (r && r.ok === false && !by && /vault is locked|vault password isn.t right/i.test(r.error || "")) return { ok: false, vaultLocked: true, wrong: !!vaultPassword, conflicts: [r.error] }; // Change history asks for the password
        if (!r || r.ok === false) return { ok: false, conflicts: [`The Password Vault change couldn't be undone: ${(r && r.error) || "unknown error"}`] };
        setChangeLog((prev) => addEntry(prev.map((e) => (e.id === entry.id ? { ...e, undone: true } : e)), makeOutsideEntry({ by, label: "Undo: " + entry.label, key: "vault", id: c.id, name: c.name, kind: "undo" })));
      }
    }
    const keys = Object.keys(plan.patch);
    if (keys.length) {
      undo.flush(); // anything still pending is its own step
      for (const k of keys) undoSetters[k](() => plan.patch[k]);
      await settle();
      undo.flush({ label: "Undo from the change log: " + entry.label, reverts: entry.id, ...(by ? { by } : {}) });
    }
    return { ok: true, conflicts: plan.conflicts };
  };
  undoRebaseRef.current = undo.rebase; undoFlushRef.current = loaded && !readOnlyInfo ? undo.flush : null;
  // ── Claude connector: run tools Claude desktop sends (src/lib/claudetools.js) ──
  const claudeRef = React.useRef(null);
  claudeRef.current = {
    ...undoData, changeLog, activityLog, version: buildInfo && buildInfo.version,
    S: undoSetters, saveContact, addDonation, addPayment, binPut, binRestore, addActivity, undoFromLog,
    readOnly: !!readOnlyInfo, locked: appLocked !== false, loaded, stuck: !!(readProblem || locationProblem || loadError),
    flush: (meta) => undo.flush(meta), settle,
    show: (pg, id) => jumpTo(pg, id),
  };
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.hestia || !window.hestia.onClaudeCall) return undefined;
    let queue = Promise.resolve(); // one call at a time, in order, so each change is its own step
    return window.hestia.onClaudeCall(({ callId, tool, args }) => {
      queue = queue.then(async () => {
        // Claude can open Hestia itself, and its first call then arrives while the data is still being
        // read: it saw no records, and a change it made was lost when the data came in. Wait for it.
        for (let i = 0; i < 600 && !claudeRef.current.loaded && !claudeRef.current.stuck; i++) await new Promise((r) => setTimeout(r, 100));
        try {
          if (!claudeRef.current.loaded) throw new Error("Hestia hasn't opened its data yet. Look at the Hestia window on the computer, then try again.");
          window.hestia.claudeReply(callId, { result: await runClaudeTool(tool, args, claudeRef.current) }); }
        catch (err) { window.hestia.claudeReply(callId, { error: (err && err.message) || String(err) }); }
      });
    });
  }, []);
  const ctxValue = {
    ackImages, setAckImages, // pictures in stored thank-you letters (lib/ackcopy.js)
    saveContact, // the one contact save: keeps gift names and covered family members in step (0.9.114)
    nameChange: (label) => undo && undo.flush && (undo.flush(), undo.mark && undo.mark({ label })), // the next change is called this in Change history
    goWith, // open a page with a filter already set (0.9.115; People → Lists uses it, 0.9.116)
    setCommittees, setDocuments, setMainTeamUser, // a contact merge re-points these too (0.9.114)
    changeLog, undoFromLog, logOutside,
    setAppLockOn, // Settings turns the app password on or off: the Lock button, idle and tray locking follow at once
    deletedBin, binPut, binRestore, binPurge, binEmpty,
    appeals, setAppeals, visitorLog, setVisitorLog, researchRequests, setResearchRequests, deposits, setDeposits, mailLog, setMailLog, selections, setSelections,
    contacts, setContacts, donations, setDonations, payments, setPayments, inventory, setInventory, events, calEvents, committees, volHours, orgInfo, levels, addActivity, contactTags, setContactTags, letterTemplates, setOrgInfo, tasks, customFields,
    grants, setGrants, grantOpps, setGrantOpps, funders, setFunders, documents, setTasks, addPayment,
    openContact: (id) => { setSel(id); setPage("contacts"); }, setPage,
    openGrant: (id) => { setSel(id); setPage("grants"); },
  };

  if (readProblem) return <><DataReadProblem T={T} info={readProblem} /><ConfirmModal T={T} req={confirmReq} /><AlertModal T={T} req={alertReq} /></>;
  if (locationProblem) return <><DataLocationProblem T={T} dir={locationProblem} /><ConfirmModal T={T} req={confirmReq} /><AlertModal T={T} req={alertReq} /></>;
  if (appLocked === null) return <div style={{ minHeight: "100vh", background: T.bg }} />;
  // Locked at start: nothing else is drawn. Locked later (30 minutes idle, the tray, the Lock button): the
  // page stays underneath, not shown, so a half-typed form is still there after unlocking.
  const lockScreen = appLocked ? <LockScreen T={T} orgName={orgInfo && orgInfo.name} onUnlock={() => { setAppLocked(false); setTimeout(() => { if (mainRef.current) mainRef.current.scrollTop = lockScroll.current; }, 0); }} /> : null;
  if (appLocked && !openedOnce.current) return lockScreen;
  openedOnce.current = true;
  const topNav = navMode === "top" && !isMobile;
  return (
    <HestiaCtx.Provider value={ctxValue}>
    {lockScreen}
    <div style={{ display: appLocked ? "none" : "flex", flexDirection: topNav ? "column" : "row", fontFamily: T.fontBody, background: T.bg, color: T.text, minHeight: "100vh" }}>
      {topNav && <TopNav T={T} groups={NAV_GROUPS} page={page} setPage={(p) => { setPage(p); setSel(null); }} orgInfo={orgInfo} badges={{ unreadMail: 0, volProspects: (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && c.vol && c.vol.status === "Prospective").length /* as in the side menu; the old volunteers list is always empty */ }} search={{ contacts, grants, documents, events, stock }} onJump={jumpTo} undo={undo} onLock={appLockOn ? lockNow : null} />}
      <style>{`
        /* Inter and Nunito come with the app now (src/fonts.css), not from Google (0.9.114) */
        * { box-sizing: border-box; }
        button { font-family: inherit; color: inherit; cursor: pointer; } /* without this a button is black, also in the dark look (0.9.123) */
        button:disabled { cursor: default; opacity: .5; }
        input::placeholder, textarea::placeholder { color: ${T.textDim}; }
        /* boxes to type in are darker than the panel and have a clear edge (0.9.122) */
        main input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=range]):not([type=file]):not([data-plain]), main select, main textarea { background-color: ${T.bg} !important; border-color: ${T.borderMid} !important; color: ${T.text}; min-height: 38px; }
        main input[type=checkbox], main input[type=radio] { width: 18px; height: 18px; accent-color: ${T.accentFill}; }
        button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, [role=tab]:focus-visible { outline: 3px solid ${T.accent} !important; outline-offset: 2px; }
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; }
        ::-webkit-scrollbar { width: 10px; height: 10px; }
        ::-webkit-scrollbar-thumb { background: ${T.borderMid}; border-radius: 10px; }
        ::-webkit-scrollbar-track { background: transparent; }
        .hrow:hover { background: ${T.surfaceAlt} !important; }
        /* sortable report headings (0.9.102): arrow after the heading text, faint until used */
        [data-sortdir]::after { content: " \\21C5"; opacity: .3; font-size: .85em; }
        [data-sortdir="asc"]::after { content: " \\25B2"; opacity: 1; }
        [data-sortdir="desc"]::after { content: " \\25BC"; opacity: 1; }
        /* report rows that open a person (0.9.104) */
        tr[data-open] { cursor: pointer; }
        tr[data-open]:hover > td { background: ${T.accentSoft}; }
        .tile:hover:not(:disabled) { transform: translateY(-2px); box-shadow: ${T.shadowMd}; }
        /* ── responsive: phones & small windows ── */
        @media (max-width: 760px) {
          .two-col { grid-template-columns: 1fr !important; }
          .page-pad { padding: 16px 14px !important; }
          .page-head { flex-direction: column !important; align-items: flex-start !important; gap: 10px !important; }
          .page-head .page-actions { width: 100%; flex-wrap: wrap; }
          table { display: block; overflow-x: auto; white-space: nowrap; -webkit-overflow-scrolling: touch; }
          .modal-card { max-width: 100% !important; width: 100% !important; border-radius: 14px 14px 0 0 !important; }
          .modal-wrap { padding: 0 !important; align-items: flex-end !important; }
          .stat-row { gap: 8px !important; }
          .grid-auto { grid-template-columns: 1fr !important; }
          .nav-drawer { box-shadow: 0 0 0 100vmax rgba(0,0,0,.5); }
          /* text-overflow safety: long words break, preventing overlap */
          h1 { font-size: 22px !important; word-break: break-word; }
          .page-pad p { word-break: break-word; overflow-wrap: anywhere; }
          .page-pad input, .page-pad select, .page-pad textarea { max-width: 100%; }
        }
        @media (max-width: 1024px) {
          .hide-tablet { display: none !important; }
        }
      `}</style>

      {/* mobile top bar */}
      {isMobile && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, height: 54, zIndex: 40, background: T.surface, borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 12, padding: "0 14px" }}>
          <button onClick={() => setDrawerOpen(true)} aria-label="Menu" style={{ background: "none", border: "none", fontSize: 22, color: T.text, padding: 4, lineHeight: 1 }}>☰</button>
          {appIconURL
            ? <img src={appIconURL} alt="" width={30} height={30} style={{ display: "block", flexShrink: 0 }} />
            : <div style={{ width: 30, height: 30, borderRadius: T.radiusSm, background: T.accentFill, color: "#fff", fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 16, display: "grid", placeItems: "center" }}>H</div>}
          <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800 }}>Hestia</div>
        </div>
      )}
      {/* overlay behind the mobile drawer */}
      {isMobile && drawerOpen && <div onClick={() => setDrawerOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 44 }} />}

      {!topNav && <nav style={isMobile
        ? { width: 250, background: T.surface, borderRight: `1px solid ${T.border}`, display: "flex", flexDirection: "column", position: "fixed", top: 0, left: 0, height: "100vh", zIndex: 45, transform: drawerOpen ? "translateX(0)" : "translateX(-100%)", transition: "transform .2s ease", boxShadow: drawerOpen ? T.shadowMd : "none", pointerEvents: drawerOpen ? "auto" : "none", visibility: drawerOpen ? "visible" : "hidden" }
        : { width: navCollapsed ? 60 : 232, background: T.surface, borderRight: `1px solid ${T.border}`, display: "flex", flexDirection: "column", position: "sticky", top: 0, height: "100vh", transition: "width .16s ease", zIndex: 20 /* search results float over the page */ }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, padding: navCollapsed && !isMobile ? "18px 0" : "18px 16px", justifyContent: navCollapsed && !isMobile ? "center" : "flex-start", borderBottom: `1px solid ${T.border}` }}>
          {appIconURL
            ? <img src={appIconURL} alt="" width={36} height={36} style={{ display: "block", flexShrink: 0 }} />
            : <div style={{ width: 36, height: 36, flexShrink: 0, borderRadius: T.radiusMd, background: T.accentFill, color: "#fff", fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 20, display: "grid", placeItems: "center" }}>H</div>}
          {(!navCollapsed || isMobile) && (
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, letterSpacing: 0.3 }}>Hestia</div>
              {orgInfo && orgInfo.name ? <div style={{ fontSize: 14, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{orgInfo.name}</div> : null}
              {buildInfo && (
                <button onClick={() => setAboutOpen(true)} title="About Hestia"
                  style={{ marginTop: 3, background: "transparent", border: "none", color: T.textDim, fontSize: 12.5, padding: 0, cursor: "pointer", fontWeight: 600 }}>
                  v{buildInfo.version}
                </button>
              )}
            </div>
          )}
          {isMobile && <button onClick={() => setDrawerOpen(false)} style={{ background: "none", border: "none", fontSize: 20, color: T.textMuted, padding: 4 }}>✕</button>}
        </div>

        {/* Search everything, also in the sidebar layout (0.9.115). Hidden when the menu is collapsed to icons; Ctrl+K expands it. */}
        {(!navCollapsed || isMobile) && <div style={{ padding: "10px 12px 6px" }}><GlobalSearch T={T} full focusReq={searchFocusReq} search={{ contacts, grants, documents, events, stock }} onJump={(p, id) => { jumpTo(p, id); if (isMobile) setDrawerOpen(false); }} setPage={setPage} /></div>}
        {/* collapse / expand toggle — desktop only */}
        {!isMobile && <button onClick={() => setNavCollapsed(!navCollapsed)} title={navCollapsed ? "Expand menu" : "Collapse menu"}
          style={{ display: "flex", alignItems: "center", justifyContent: navCollapsed ? "center" : "flex-end", gap: 6, padding: navCollapsed ? "8px 0" : "8px 14px", border: "none", borderBottom: `1px solid ${T.border}`, background: "transparent", color: T.textDim, fontSize: 14, fontWeight: 600, cursor: "pointer", width: "100%" }}>
          <span style={{ fontSize: 15, display: "inline-block" }}>{navCollapsed ? "»" : "«"}</span>
          {!navCollapsed && <span>Collapse</span>}
        </button>}

        <div style={{ flex: 1, padding: navCollapsed && !isMobile ? "9px 6px" : 9, display: "flex", flexDirection: "column", gap: 2, overflowY: "auto", overflowX: "hidden" }}>
          {(() => {
            const badges = {
              membersDue: (contacts || []).filter((c) => c.level && !c.deceased && !c.familyOf && c.status === "due").length, // covered family members renew with their primary
              ackNeeded: (donations || []).filter((d) => !d.ack).length,
              notifs: notifCenter.unread,
              volProspects: (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && c.vol && c.vol.status === "Prospective").length,
            };
            const renderItem = (n) => {
              const on = page === n.id || (n.prefix && page.startsWith(n.prefix)) || (n.id === "mailing" && !!PAGE_KIND[page]);
              const count = n.badge ? badges[n.badge] : 0;
              if (navCollapsed && !isMobile) {
                return (
                  <button key={n.id} onClick={() => { setPage(n.id); setSel(null); }} title={n.label + (count > 0 ? ` (${count})` : "")}
                    style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", padding: "10px 0", borderRadius: T.radiusMd, border: "none", background: on ? T.accentSoft : "transparent", color: on ? T.accent : T.textMuted, width: "100%", cursor: "pointer" }}>
                    <NavIcon id={n.id} emoji={n.icon} size={18} />
                    {count > 0 && <span style={{ position: "absolute", top: 5, right: 8, minWidth: 7, height: 7, borderRadius: 5, background: T.orange }} />}
                  </button>
                );
              }
              return (
                <button key={n.id} onClick={() => { setPage(n.id); setSel(null); setDrawerOpen(false); }}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: isMobile ? "12px 11px" : "9px 11px", paddingLeft: n.sub ? (isMobile ? 34 : 30) : (isMobile ? 11 : 11), borderRadius: T.radiusMd, border: "none", background: on ? T.accentSoft : "transparent", color: on ? T.accent : T.textMuted, fontSize: isMobile ? 15 : 14.5, fontWeight: on ? 700 : 500, textAlign: "left", width: "100%", cursor: "pointer" }}>
                  <span style={{ fontSize: n.sub ? 14 : 15, width: 18, display: "flex", justifyContent: "center", opacity: on ? 1 : 0.85 }}><NavIcon id={n.id} emoji={n.icon} size={n.sub ? 14 : 17} /></span>
                  <span style={{ flex: 1 }}>{n.label}</span>
                  {count > 0 && <span style={{ minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, background: on ? T.accentFill : T.orange, color: "#fff", fontSize: 12.5, fontWeight: 800, display: "grid", placeItems: "center" }}>{count}</span>}
                </button>
              );
            };
            // When collapsed, drop the group headings — just show the icons in order,
            // with a thin divider between groups so the grouping is still legible.
            if (navCollapsed && !isMobile) {
              return NAV_GROUPS.map((g, gi) => (
                <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  {gi > 0 && <div style={{ height: 1, background: T.border, margin: "6px 8px" }} />}
                  {g.items.filter((it) => !it.hide).map(renderItem)}
                </div>
              ));
            }
            // every group stays open (build list 54): a heading, then its items; no accordion to hunt through
            return NAV_GROUPS.map((g, gi) => {
              if (!g.label) return <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: gi > 0 ? (g.utility ? 14 : 8) : 0, ...(g.utility ? { paddingTop: 10, borderTop: `1px solid ${T.border}` } : {}) }}>{g.items.filter((it) => !it.hide).map(renderItem)}</div>;
              return (
                <div key={g.id} role="group" aria-label={g.label} style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: gi > 0 ? 12 : 0 }}>
                  <div style={{ padding: "2px 11px 4px", color: T.textDim, fontSize: 12.5, fontWeight: 800, letterSpacing: 0.7, textTransform: "uppercase" }}>{g.label}</div>
                  {g.items.filter((it) => !it.hide).map(renderItem)}
                </div>
              );
            });
          })()}
        </div>
        <div style={{ padding: navCollapsed && !isMobile ? "12px 6px" : "12px 16px", borderTop: `1px solid ${T.border}`, display: "flex", flexDirection: "column", gap: 10, alignItems: navCollapsed && !isMobile ? "center" : "stretch" }}>
          {(!navCollapsed || isMobile) && orgInfo && orgInfo.name && (
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 14, color: T.textMuted }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: T.green }} />{orgInfo.name}
            </div>
          )}
          <UndoButtons T={T} u={undo} compact={navCollapsed && !isMobile} onHistory={() => setPage("history")} />
          <button onClick={() => setDark(!dark)} title={dark ? "Light theme" : "Dark theme"}
            style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.textMuted, padding: navCollapsed && !isMobile ? "8px 0" : "6px 10px", borderRadius: T.radiusSm, fontSize: navCollapsed && !isMobile ? 15 : 14, fontWeight: 600, cursor: "pointer", width: "100%" }}>
            {navCollapsed && !isMobile ? (dark ? "☀" : "🌙") : (dark ? "☀ Light theme" : "🌙 Dark theme")}
          </button>
          {appLockOn && <button onClick={lockNow} title="Lock Hestia (asks for the password)"
            style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.textMuted, padding: navCollapsed && !isMobile ? "8px 0" : "6px 10px", borderRadius: T.radiusSm, fontSize: 14, width: "100%" }}>
            <Glyph e="🔒" size={15} />{navCollapsed && !isMobile ? "" : " Lock"}
          </button>}
        </div>
      </nav>}
      {readOnlyInfo && <ReadOnlyBanner T={T} owner={readOnlyInfo} />}
      {saveFailed && !readOnlyInfo && <SaveFailedBanner T={T} info={saveFailed} />}
      {loadError && <SaveFailedBanner T={T} info={{ error: "loading stopped partway: " + loadError + ". To protect the saved file, nothing is saved until Hestia is restarted" }} />}

      <WordingRewriter on={supporterWord} />
      <ConfirmModal T={T} req={confirmReq} />
      <AlertModal T={T} req={alertReq} />
      <main ref={mainRef} style={{ flex: 1, minWidth: 0, overflow: "auto", height: topNav ? "calc(100vh - 60px)" : "100vh", paddingTop: isMobile ? 54 : 0, position: "relative", zIndex: 0 }}>
        {/* a page that hits an error shows it here; the menu, the other pages and saving go on (before, the whole window went blank) */}
        <ErrorBoundary key={page.startsWith("reports") ? "reports" : page}>
        {page === "dash" && <Dashboard T={T} payments={payments} go={goWith} contacts={contacts} donations={donations} stock={stock} grants={grants} tasks={tasks} documents={documents} startRenewals={() => { setLettersIntent({ view: "renewals" }); setPage("letters"); }} startNoAddressEmail={(ids, label) => goWith("mailing", { kind: "email", ids, label })} />}
        {page === "calendar" && <Calendar T={T} calEvents={calEvents} setCalEvents={setCalEvents} events={events} grants={grants} grantOpps={grantOpps} contacts={contacts} grantConfig={grantConfig} tasks={tasks} setTasks={setTasks} committees={committees} go={(p, id) => { if (id) setSel(id); setPage(p); }} />}
        {page === "contacts" && returnTo && (
          <div data-return-bar style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "8px 26px", background: T.accentSoft, borderBottom: `1px solid ${T.accentBorder || T.border}`, fontSize: 14, color: T.text }}>
            <button onClick={() => setSel(null)} style={{ background: T.accentFill, color: "#fff", border: "none", borderRadius: T.radiusSm, padding: "5px 12px", fontSize: 14, fontWeight: 700 }}>{"\u2190"} Back to {returnTo.label} report</button>
            <span style={{ color: T.textMuted }}>Opened from a report. Back, or saving an edit, takes you straight back to it.</span>
          </div>
        )}
        {page === "lists" && <ListsScreen T={T} contacts={contacts} levels={levels} contactTags={contactTags} setContactTags={setContactTags} setContacts={setContacts} />}
        {page === "contacts" && <Contacts intent={navIntent && navIntent.page === "contacts" ? navIntent : null} fromReport={!!returnTo} goLetter={(c) => goWith("mailing", { kind: "letter", ids: [c.id], label: fullName(c) })} T={T} contacts={contacts} saveContact={saveContact} setContacts={setContacts} letterTemplates={letterTemplates} donations={donations} setDonations={setDonations} payments={payments} setPayments={setPayments} addActivity={addActivity} contactTags={contactTags} setContactTags={setContactTags} letterLogo={letterLogo} orgInfo={orgInfo} levels={levels} letterheads={letterheads} sel={sel} setSel={(id) => { setSel(id); noteRecent(id); }} recentContacts={recentContacts} go={setPage} sendToLabels={(c) => goWith("mailing", { kind: "labels", ids: [c.id], label: fullName(c) })} volHours={volHours} setVolHours={setVolHours} shifts={shifts} setShifts={setShifts} events={events} setEvents={setEvents} activityLog={activityLog} customFields={customFields} />}
        {page === "volunteers" && <Volunteers T={T} contacts={contacts} setContacts={setContacts} shifts={shifts} setShifts={setShifts} volHours={volHours} setVolHours={setVolHours} tasks={tasks} go={(p, id) => { if (id) setSel(id); setPage(p); }} />}
        {page === "membership" && <Membership T={T} intent={navIntent && navIntent.page === "membership" ? navIntent : null} contacts={contacts} setContacts={setContacts} saveContact={saveContact} addPayment={addPayment} addDonation={addDonation} payments={payments} levels={levels} setPage={setPage} setSel={setSel} addActivity={addActivity} orgInfo={orgInfo} startRenewals={() => { setLettersIntent({ view: "renewals" }); setPage("letters"); }} />}
        {page === "events" && <Events T={T} openId={sel} onOpened={() => setSel(null)} events={events} setEvents={setEvents} contacts={contacts} setContacts={setContacts} contactTags={contactTags} setContactTags={setContactTags} committees={committees} addPayment={addPayment} />}
        {page === "grants" && <Grants T={T} grants={grants} setGrants={setGrants} boiler={grantBoiler} setBoiler={setGrantBoiler} cfg={grantConfig} setCfg={setGrantConfig} addPayment={addPayment} openId={sel} onOpened={() => setSel(null)} />}
        {page === "tasks" && <Tasks T={T} tasks={tasks} setTasks={setTasks} contacts={contacts} committees={committees} mainTeamUser={mainTeamUser} goReports={() => setPage("reports")} />}
        {page === "connections" && <Connections T={T} />}
        {page === "committees" && <div data-noterm>{/* committee members are not dues-paying members */}<Committees T={T} committees={committees} setCommittees={setCommittees} contacts={contacts} setContacts={setContacts} contactTags={contactTags} setContactTags={setContactTags} tasks={tasks} setTasks={setTasks} calEvents={calEvents} setCalEvents={setCalEvents} mainTeamUser={mainTeamUser} letterheads={letterheads} orgInfo={orgInfo} letterLogo={letterLogo} go={(p, id) => { if (id) setSel(id); setPage(p); }} /></div>}
        {page === "pos" && <POS T={T} stock={stock} setStock={setStock} addPayment={addPayment} addDonation={addDonation} saveContact={saveContact} recordSale={(s) => setSalesHistory((h) => [s, ...h])} salesHistory={salesHistory} till={till} setTill={setTill} sales={posSales} setSales={setPosSales} drawerRefunds={drawerRefunds} goEndOfDay={() => setPage("endofday")} contacts={contacts} discounts={discounts} posSettings={posSettings} />}
        {page === "catalog" && <CatalogManager T={T} openId={sel} onOpened={() => setSel(null)} stock={stock} setStock={setStock} />}
        {(page === "reports" || page.startsWith("reports-") || page === "recordsreports" || page === "financialreports" || page === "contactreports") && <ReportsCenter T={T} salesHistory={salesHistory} setSalesHistory={setSalesHistory} addPayment={addPayment} onCashRefund={till !== null ? (r) => setDrawerRefunds((prev) => [...prev, r]) : null} stock={stock} setStock={setStock} contacts={contacts} saveContact={saveContact} donations={donations} payments={payments} levels={levels} givingTiers={givingTiers} inventory={inventory} drawerHistory={drawerHistory} contactTags={contactTags} tasks={tasks} committees={committees} volHours={volHours} grants={grants} grantConfig={grantConfig} events={events} orgInfo={orgInfo} startBatchEmail={(ids, label) => goWith("mailing", { kind: "email", ids, label })} initialCat={page.startsWith("reports-") ? page.slice(8) : page === "financialreports" ? "financial" : page === "recordsreports" ? "pos" : page === "contactreports" ? "contact" : null} intent={navIntent && navIntent.page === page ? navIntent : null} />}
        {page === "giving" && <GivingPage T={T} intent={navIntent && navIntent.page === "giving" ? navIntent : null} contacts={contacts} donations={donations} setDonations={setDonations} addActivity={addActivity} payments={payments} />}
        {page === "endofday" && <EndOfDay T={T} till={till} setTill={setTill} sales={posSales} setSales={setPosSales} recordDrawerClose={recordDrawerClose} drawerRefunds={drawerRefunds} setDrawerRefunds={setDrawerRefunds} />}
        {page === "inventory" && <Inventory T={T} inventory={inventory} setInventory={setInventory} />}
        {page === "visitors" && <VisitorLog T={T} />}
        {page === "research" && <ResearchRequests T={T} />}
        {page === "objects" && <ObjectDonations T={T} />}
        {/* one page for every mailing (0.9.122); the old pages' ids open it on their kind */}
        {(page === "mailing" || PAGE_KIND[page]) && <NewMailing T={T} contacts={contacts} donations={donations} templates={letterTemplates} orgInfo={orgInfo} levels={levels} letterheads={letterheads} logo={letterLogo} page={page} setPage={setPage} intent={navIntent && navIntent.page === page ? navIntent : null} labelSettings={labelSettings} setLabelSettings={setLabelSettings} envSettings={envSettings} setEnvSettings={setEnvSettings} openLetters={(it) => { setLettersIntent(it); setPage("letters"); }} />}
        {page === "pastmailings" && <PastMailings T={T} onBack={() => setPage("mailing")} />}
        {page === "letters" && <Letters T={T} contacts={contacts} donations={donations} templates={letterTemplates} setTemplates={setLetterTemplates} logo={letterLogo} setLogo={setLetterLogo} orgInfo={orgInfo} levels={levels} letterheads={letterheads} setLetterheads={setLetterheads} intent={lettersIntent} clearIntent={() => setLettersIntent(null)} goLabels={(ids, label) => goWith("mailing", { kind: "labels", ...(ids && ids.length ? { ids, label } : {}) })} goEnvelopes={(ids, label) => goWith("mailing", { kind: "envelopes", ...(ids && ids.length ? { ids, label } : {}) })} goBatchEmail={(ids, label) => goWith("mailing", { kind: "email", ...(ids && ids.length ? { ids, label } : {}) })} onBack={() => setPage("mailing")} />}
        {page === "documents" && <Documents T={T} openId={sel} onOpened={() => setSel(null)} documents={documents} setDocuments={setDocuments} categories={docCategories} setCategories={setDocCategories} folders={docFolders} setFolders={setDocFolders} views={docViews} setViews={setDocViews} rules={docRules} setRules={setDocRules} fields={docFields} setFields={setDocFields} grants={grants} contacts={contacts} events={events} activityLog={activityLog} />}
        {page === "vault" && !appLocked /* never kept behind the lock: a password may be showing */ && <PasswordVault T={T} />}
        {page === "settings" && <Settings T={T} customFields={customFields} setCustomFields={setCustomFields} contacts={contacts} setContacts={setContacts} stock={stock} setStock={setStock} inventory={inventory} setInventory={setInventory} levels={levels} setLevels={setLevels} givingTiers={givingTiers} setGivingTiers={setGivingTiers} donations={donations} setDonations={setDonations} payments={payments} setPayments={setPayments} backupCfg={backupCfg} setBackupCfg={setBackupCfg} letterTemplates={letterTemplates} setLetterTemplates={setLetterTemplates} letterheads={letterheads} setLetterheads={setLetterheads} letterLogo={letterLogo} setLetterLogo={setLetterLogo} posSettings={posSettings} setPosSettings={setPosSettings} discounts={discounts} setDiscounts={setDiscounts} orgInfo={orgInfo} setOrgInfo={setOrgInfo} contactTags={contactTags} setContactTags={setContactTags} applyFullRestore={applyFullRestore} addActivity={addActivity} initialTab={settingsTab} onTabConsumed={() => setSettingsTab(null)} navMode={navMode} setNavMode={setNavMode} dark={dark} setDark={setDark} accentTheme={accentTheme} setAccentTheme={setAccentTheme} appIconURL={appIconURL} buildInfo={buildInfo} />}
        {page === "history" && <Page T={T} title="Change history" help={HELP.history}><Tabs T={T} label="Change history" value={histTab} onChange={setHistTab} tabs={[{ id: "changes", label: "Changes you can undo" }, { id: "activity", label: "Activity" }]} />{histTab === "activity" ? <ActivityLog T={T} log={activityLog} /> : <ChangeHistory T={T} />}</Page>}
        {page === "notifications" && <NotificationsPage T={T} onJump={jumpTo} goSettings={() => jumpTo("settings", "notifications")} />}
        {page === "help" && <Page T={T} title="Help" sub="Every page also has its own ? beside its title."><HelpOverview T={T} goTo={(p) => { setPage(p); setSel(null); }} /></Page>}
        </ErrorBoundary>
      </main>
      <UndoNote T={T} u={undo} />
      {printJob && <PrintPreview T={T} job={printJob} onClose={() => setPrintJob(null)} />}
      {aboutOpen && <AboutModal T={T} iconURL={appIconURL} buildInfo={buildInfo} onClose={() => setAboutOpen(false)} />}
    </div>
    </HestiaCtx.Provider>
  );
}
