import React, { useState, useMemo } from "react";
import DOMPurify from "dompurify";
import qrcode from "./vendor/qrcode.mjs";
import { ACCENT_THEMES, DARK_BASES, LIGHT_BASES, baseVariantFor, buildTheme } from "./lib/theme.js";
import { addMonthsClamped, dayStart, decodeEntities, escHtml, fmtAnyDate, fmtDate, fmtPhone, fmtTime12, humanBytes, isStdPhone, looksLikeEmail, money, parseYMD, phoneNormalizable, sameDayD, toISODate, todayISO, ymd } from "./lib/format.js";
import { VOL_DAYS, VOL_FREQ, VOL_ROLES, VOL_SKILLS, VOL_STATUS, addrCity, addrLine1, addrLine2, addrState, addrZip, bgCheckState, byLastName, committeeName, contactIssues, dedupeHouseholds, displayName, donationBelongsTo, findHouseholds, formalName, fullName, greetName, hasMailingAddress, householdName, householdSalutation, linkDonationsToContacts, migrateVolunteers, orgLinksOf, spouseOf, teamMemberName } from "./lib/contacts.js";
import { DENOMS, DONATION_FUNDS, DONATION_METHODS, INCOME_CATS, INKIND_CONDITIONS, INV_CATS, PLANNED_STATUSES, PLANNED_TYPES, TENDER_TYPES, backfillReceiptNumbers, hasDuesOverride, incomeRows, isCashOrCheck, isInkind, levelLabel, nextReceiptNo, seedGivingTiers, seedLevels, tierFor, visitorTotal, withReceipt } from "./lib/giving.js";
import { DEFAULT_ENV_SETTINGS, DEFAULT_LABEL_SETTINGS, DEFAULT_LETTER_TEMPLATES, DEFAULT_ORG_INFO, DOC_CATEGORIES, ENVELOPE_SIZES, LABEL_TEMPLATES, LETTER_BODY_CSS, LETTER_PAGE_CSS, LH_CSS, PRINT_CSS, barcodeSVG, buildDoc, code128, csvCell, defaultLetterheads, docIcon, downloadText, extractFloatingImgs, floatingImgsHTML, labelAlignFor, letterBodyHTML, letterBodyPlainText, migrateFloatingImgs, orgAddressLine, printNow, renderLetterhead, stripFieldSpans, toCSV } from "./lib/print.js";
import { DEFAULT_GRANT_CONFIG, GRANT_DEADLINES, TONE_MAP, blankGrantFrom, grantBudgetSpent, grantBudgetTotal, grantChecklistStats, grantPrintHTML, grantStructure, grantToICS, stageTone } from "./lib/grants.js";
import { CAL_COLORS, CAL_REPEAT, DOW, PRIORITIES, buildCalItems, expandEvent, fmtReminder, nextOccurrence, priTone } from "./lib/calendar.js";
import { buildDemoData } from "./lib/demo.js";
import { guessField, parseCSV } from "./lib/csvimport.js";
import { HELP, NAV_GROUPS, RESEARCH_STATUSES } from "./lib/help.js";
import { KV, PRow, btn, lbl, lblS, linkBtn, muted2, statRow, tiny, two, useViewport } from "./ui/style.jsx";
import { GET_SNAPSHOT, LEVELS, ORG_INFO, ORG_NAME, _printPreviewHandler, appAlert, appConfirm, setAppAlert, setAppConfirm, setGET_SNAPSHOT, setLEVELS, setORG_INFO, setORG_NAME, setPrintPreviewHandler } from "./lib/runtime.js";
import { duesForContact, fiscalStartMonth, fiscalYearOf, fiscalYearRange, levelDues } from "./lib/dues.js";
import { LETTER_FIELDS, letterDocHTML, mergeLetter } from "./lib/letters.js";
import { printHTML, printInkindReceipt, printMemberCards, printTicketReceipt } from "./lib/receipts.js";
import { AlertModal, Badge, Barcode, ConfirmModal, ErrorBoundary, Field, HestiaCtx, MemberSearch, Page, Panel, PasswordInput, PrintPreview, Select, Stat, Td, Th, Tip } from "./ui/primitives.jsx";
import { AboutModal, AboutPanel, DataLocationProblem, HelpOverview, LockScreen, ReadOnlyBanner, TopNav } from "./ui/shell.jsx";
import { Dashboard } from "./screens/dashboard.jsx";
import { DonationEntryModal, GivingPage, Membership, PledgeModal, RecordDonation, RecordMembership, RenewModal, TxnEditModal } from "./screens/giving.jsx";
import { Calendar } from "./screens/calendar.jsx";
import { Grants } from "./screens/grants.jsx";
import { Events, PostcardPrinter } from "./screens/events.jsx";
import { BatchEmail, LetterTemplates, LetterheadManager, Letters } from "./screens/letters.jsx";
import { Envelopes, Mailings } from "./screens/mailings.jsx";
import { PasswordVault } from "./screens/vault.jsx";
import { Documents } from "./screens/documents.jsx";
import { CatalogImport, CatalogManager, EndOfDay, POS, POSSettings, SalesRecords } from "./screens/pos.jsx";
import { Inventory } from "./screens/inventory.jsx";
import { VolHoursReport, Volunteers } from "./screens/volunteers.jsx";
import { Committees, Tasks } from "./screens/tasks.jsx";
import { ResearchRequests, VisitorLog } from "./screens/museum.jsx";
import { GivingTiersEditor, ReportsCenter } from "./screens/reports.jsx";
import { Contacts } from "./screens/contacts.jsx";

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
  const [settingsTab, setSettingsTab] = useState(null); // when set, Settings opens to this tab
  const [labelTarget, setLabelTarget] = useState(null); // a single contact sent to the Labels page from their detail
  const [labelGroup, setLabelGroup] = useState(null); // { ids: [...], label: "From letters: ..." } — letter recipients sent to Labels/Envelopes
  const [lettersIntent, setLettersIntent] = useState(null); // {group} — pre-select a recipient group when arriving at Letters
  const [batchEmailIntent, setBatchEmailIntent] = useState(null); // {ids, label, subject?, body?} — pre-load specific recipients when arriving at Batch Email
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
  // Auto-accordion: whenever the page changes, open the section that contains it
  // (and thereby collapse the others). Standalone items (no label) don't change it.
  React.useEffect(() => {
    const g = NAV_GROUPS.find((grp) => grp.label && grp.items.some((it) => it.id === page));
    if (g) setOpenGroup(g.id);
  }, [page]);
  const [navCollapsed, setNavCollapsed] = useState(false); // whole sidebar collapsed to an icon rail
  const [navMode, setNavMode] = useState("side"); // "side" | "top" — layout of the main navigation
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
  const noteRecent = (id) => { if (!id) return; setRecentContacts((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 6)); };
  const [donations, setDonations] = useState([]);
  const [payments, setPayments] = useState([]);
  // Central date normalization: every payment/donation stores ISO, no matter
  // which screen wrote it (POS sale/refund were still passing yearless "Aug 14").
  const addPayment = (p) => setPayments((prev) => [{ id: "pay" + Date.now() + Math.random().toString(36).slice(2, 5), ...p, date: toISODate(p.date) || todayISO() }, ...prev]);
  const addDonation = (d) => setDonations((prev) => [{ id: "don" + Date.now() + Math.random().toString(36).slice(2, 5), receiptNo: nextReceiptNo(d.date, prev), ...d, date: toISODate(d.date) || todayISO() }, ...prev]);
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
  // ── Ponos: task & committee management (merged in) ──
  const [tasks, setTasks] = useState([]);            // tasks with priority, due, reminder, recurrence, assignment, notes
  const [committees, setCommittees] = useState([]);  // committees with members (contacts) + meetings
  const [mainTeamUser, setMainTeamUser] = useState(""); // optional default assignee (contact id) for new tasks
  const [envSettings, setEnvSettings] = useState(DEFAULT_ENV_SETTINGS); // envelope alignment offsets per printer
  const [labelSettings, setLabelSettings] = useState(DEFAULT_LABEL_SETTINGS); // per-template label alignment (whole-sheet nudge + per-column offsets/on)
  const [documents, setDocuments] = useState([]); // Document Center: metadata only; files live on disk in userData/documents
  const [activityLog, setActivityLog] = useState([]); // append-only event log
  // ── 0.9.89 collections ──
  const [deletedBin, setDeletedBin] = useState([]);       // recently deleted contacts/gifts/payments, restorable
  const [appeals, setAppeals] = useState([]);             // fundraising appeals/campaigns gifts can be credited to
  const [visitorLog, setVisitorLog] = useState([]);       // daily museum visitor counts
  const [researchRequests, setResearchRequests] = useState([]); // research / genealogy requests
  const [deposits, setDeposits] = useState([]);           // bank deposits (which payments/gifts went in each)
  const [customFields, setCustomFields] = useState([]); // user-defined contact fields [{id, label, type:"text"|"date"|"number"|"select", options:[]}]
  const addActivity = React.useCallback((entry) => {
    setActivityLog((prev) => [{ id: "act" + Date.now() + Math.random().toString(36).slice(2,5), ts: new Date().toISOString(), ...entry }, ...prev]);
  }, []);
  const [docCategories, setDocCategories] = useState(DOC_CATEGORIES); // legacy; migrated into folders
  const [docFolders, setDocFolders] = useState([]); // [{id, name, parent}] tree; files carry folderId
  const [loaded, setLoaded] = useState(false);
  // Shared-folder + single-writer state (desktop): another computer may own the
  // data file, or the configured shared folder may be unreachable.
  const [readOnlyInfo, setReadOnlyInfo] = useState(null);   // lock owner when read-only
  const [locationProblem, setLocationProblem] = useState(null); // unreachable shared folder path
  // Optional app password: null = still checking, true = show lock screen.
  const [appLocked, setAppLocked] = useState(() => (typeof window !== "undefined" && window.hestia && window.hestia.appLockStatus) ? null : false);
  const [appLockOn, setAppLockOn] = useState(false);
  React.useEffect(() => {
    if (!(typeof window !== "undefined" && window.hestia && window.hestia.appLockStatus)) return;
    window.hestia.appLockStatus().then((r) => { const on = !!(r && r.enabled); setAppLockOn(on); setAppLocked(on); }).catch(() => setAppLocked(false));
  }, []);
  React.useEffect(() => {
    if (!(typeof window !== "undefined" && window.hestia && window.hestia.onLockLost)) return;
    return window.hestia.onLockLost((owner) => setReadOnlyInfo(owner || { host: "another computer" }));
  }, []);
  setLEVELS(levels); // keep the module reference in sync for all components
  const [confirmReq, setConfirmReq] = useState(null);
  // One-time: make sure the two requested thank-you templates exist in saved data
  React.useEffect(() => {
    if (!loaded) return;
    setLetterTemplates((prev) => {
      const missing = DEFAULT_LETTER_TEMPLATES.filter((d) => (d.id === "lt-thankdonate" || d.id === "lt-thankrenew") && !prev.some((t) => t.id === d.id));
      return missing.length ? [...prev, ...missing] : prev;
    });
  }, [loaded]);
  setAppConfirm((message) => new Promise((resolve) => {
    setConfirmReq({ message, resolve: (ok) => { setConfirmReq(null); resolve(ok); } });
  }));
  const [alertReq, setAlertReq] = useState(null);
  setAppAlert((message) => new Promise((resolve) => {
    setAlertReq({ message, resolve: () => { setAlertReq(null); resolve(); } });
  }));
  setORG_NAME((orgInfo && orgInfo.name) || ""); // keep org name available to non-React merge-field helpers
  setORG_INFO(orgInfo || null);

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
            if (d.posSettings) setPosSettings(d.posSettings);
            if (d.discounts) setDiscounts(d.discounts);
            if (d.tasks) setTasks(d.tasks);
            if (d.committees) setCommittees(d.committees);
            if (d.mainTeamUser) setMainTeamUser(d.mainTeamUser);
            if (d.envSettings) setEnvSettings({ ...DEFAULT_ENV_SETTINGS, ...d.envSettings });
            if (d.labelSettings) setLabelSettings(d.labelSettings);
            if (d.documents) setDocuments(d.documents);
            if (d.activityLog) setActivityLog(d.activityLog);
            if (d.customFields) setCustomFields(d.customFields);
            if (Array.isArray(d.deletedBin)) setDeletedBin(d.deletedBin);
            if (Array.isArray(d.appeals)) setAppeals(d.appeals);
            if (Array.isArray(d.visitorLog)) setVisitorLog(d.visitorLog);
            if (Array.isArray(d.researchRequests)) setResearchRequests(d.researchRequests);
            if (Array.isArray(d.deposits)) setDeposits(d.deposits);
            if (d.docCategories) setDocCategories(d.docCategories);
            if (d.docFolders) setDocFolders(d.docFolders);
            if (d.settings) {
              if (typeof d.settings.dark === "boolean") setDark(d.settings.dark);
              if (typeof d.settings.accentTheme === "string") setAccentTheme(d.settings.accentTheme);
              if (d.settings.backupCfg) setBackupCfg(d.settings.backupCfg);
              if (d.settings.openGroup !== undefined) setOpenGroup(d.settings.openGroup);
              if (typeof d.settings.navCollapsed === "boolean") setNavCollapsed(d.settings.navCollapsed);
              if (d.settings.navMode) setNavMode(d.settings.navMode);
            }
          }
        } catch (e) { console.error(e); loadFailed = true; }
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
  const buildSnapshot = () => ({ app: "Hestia", version: 1, saved: new Date().toISOString(), data: { contacts, catalog: stock, inventory, levels, givingTiers, donations, payments, drawerHistory, letterTemplates, contactTags, letterLogo, orgInfo, letterheads, volunteers, shifts, volHours, salesHistory, events, grants, grantBoiler, grantConfig, calEvents, posSettings, discounts, tasks, committees, mainTeamUser, envSettings, labelSettings, documents, docCategories, docFolders, activityLog, customFields, deletedBin, appeals, visitorLog, researchRequests, deposits, settings: { dark, accentTheme, backupCfg, openGroup, navCollapsed, navMode } } });
  // keep the latest snapshot in a ref so a flush-on-close always has current data
  const snapshotRef = React.useRef(buildSnapshot);
  snapshotRef.current = buildSnapshot;
  setGET_SNAPSHOT(() => snapshotRef.current());
  const pendingRef = React.useRef(false);

  React.useEffect(() => {
    if (!loaded || readOnlyInfo) return; // read-only: another computer owns the data file
    if (!(typeof window !== "undefined" && window.hestia && window.hestia.save)) return;
    pendingRef.current = true;
    const handle = setTimeout(() => {
      window.hestia.save(snapshotRef.current());
      pendingRef.current = false;
    }, 800);
    return () => clearTimeout(handle);
  }, [contacts, stock, inventory, levels, givingTiers, donations, payments, drawerHistory, letterTemplates, contactTags, letterLogo, orgInfo, letterheads, volunteers, shifts, volHours, salesHistory, events, grants, grantBoiler, grantConfig, calEvents, posSettings, discounts, tasks, committees, mainTeamUser, envSettings, labelSettings, documents, docCategories, docFolders, activityLog, customFields, deletedBin, appeals, visitorLog, researchRequests, deposits, dark, accentTheme, backupCfg, openGroup, navCollapsed, navMode, loaded, readOnlyInfo]);

  // If the window closes while a save is still pending, write immediately so nothing is lost.
  React.useEffect(() => {
    const flush = () => {
      if (pendingRef.current && typeof window !== "undefined" && window.hestia && window.hestia.save) {
        // prefer the synchronous save on close so the write can't be cut off
        (window.hestia.saveSync || window.hestia.save)(snapshotRef.current());
        pendingRef.current = false;
      }
    };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);

  // ── Push a lightweight snapshot to main so its background notification check
  // has data to compare against. Debounced so it doesn't fire on every keystroke.
  // Only the fields the check reads: id/name/level/status/renews for contacts,
  // reportDue+checklist for grants, expiry for documents, due/done for tasks,
  // ack for donations. Everything else stays in the renderer.
  React.useEffect(() => {
    if (!loaded || typeof window === "undefined" || !window.hestia || !window.hestia.notifSetSnapshot) return;
    const handle = setTimeout(() => {
      const snap = {
        contacts: (contacts || []).map((c) => ({ id: c.id, first: c.first, last: c.last, email: c.email, level: c.level, status: c.status, renews: c.renews })),
        grants: (grants || []).map((g) => ({ id: g.id, funder: g.funder, reportDue: g.reportDue, checklist: g.checklist })),
        documents: (documents || []).map((d) => ({ id: d.id, name: d.name, expiry: d.expiry })),
        tasks: (tasks || []).map((t) => ({ id: t.id, title: t.title || t.label, done: t.done, due: t.due, assignedTo: t.assignedTo, assignedToCommittee: t.assignedToCommittee })),
        donations: (donations || []).map((d) => ({ ack: d.ack })),
        committees: (committees || []).map((c) => ({ id: c.id, name: c.name, memberIds: c.memberIds, reminders: c.reminders })),
      };
      window.hestia.notifSetSnapshot(snap);
    }, 1200);
    return () => clearTimeout(handle);
  }, [loaded, contacts, grants, documents, tasks, donations, committees]);

  // When a notification (toast or notification center) is clicked, jump to the right page.
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.hestia || !window.hestia.onNotifJump) return;
    return window.hestia.onNotifJump(({ page, refId }) => {
      if (refId) setSel(refId);
      if (page) setPage(page);
    });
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
      return isExisting ? prev.map((x) => x.id === c.id ? c : x) : [...prev, c];
    });
  };

  // ── Restore a full backup losslessly: every key the save writes is restored here. ──
  // Passed down to Settings/BackupRestore so a restore can never silently drop data types.
  const applyFullRestore = (wrapper) => {
    const d = wrapper && wrapper.data ? wrapper.data : wrapper;
    if (!d) return;
    if (d.contacts) setContacts(d.contacts);
    if (d.catalog) setStock(d.catalog);
    if (d.inventory) setInventory(d.inventory);
    if (d.levels) setLevels(d.levels);
    if (d.givingTiers) setGivingTiers(d.givingTiers);
    if (d.donations) setDonations(backfillReceiptNumbers(linkDonationsToContacts(d.donations, d.contacts || []).donations));
    if (d.payments) setPayments(d.payments);
    if (d.drawerHistory) setDrawerHistory(d.drawerHistory);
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
    if (d.posSettings) setPosSettings(d.posSettings);
    if (d.discounts) setDiscounts(d.discounts);
    if (d.tasks) setTasks(d.tasks);
    if (d.committees) setCommittees(d.committees);
    if (d.mainTeamUser) setMainTeamUser(d.mainTeamUser);
    if (d.envSettings) setEnvSettings({ ...DEFAULT_ENV_SETTINGS, ...d.envSettings });
    if (d.labelSettings) setLabelSettings(d.labelSettings);
    if (d.documents) setDocuments(d.documents);
    if (d.docCategories) setDocCategories(d.docCategories);
    if (d.docFolders) setDocFolders(d.docFolders);
    if (d.activityLog) setActivityLog(d.activityLog);
    if (d.customFields) setCustomFields(d.customFields);
    // A restore REPLACES these (an older backup without them means "none").
    setDeletedBin(Array.isArray(d.deletedBin) ? d.deletedBin : []);
    setAppeals(Array.isArray(d.appeals) ? d.appeals : []);
    setVisitorLog(Array.isArray(d.visitorLog) ? d.visitorLog : []);
    setResearchRequests(Array.isArray(d.researchRequests) ? d.researchRequests : []);
    setDeposits(Array.isArray(d.deposits) ? d.deposits : []);
    if (d.settings) {
      if (typeof d.settings.dark === "boolean") setDark(d.settings.dark);
      if (typeof d.settings.accentTheme === "string") setAccentTheme(d.settings.accentTheme);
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
        return next;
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
    }
    setDeletedBin((prev) => prev.filter((x) => x.id !== entryId));
    addActivity({ kind: "restored", who: e.label || "", desc: `Restored ${e.kind} from Recently deleted: ${e.label || ""}` });
    return { ok: true };
  };
  const binPurge = (entryId) => setDeletedBin((prev) => prev.filter((x) => x.id !== entryId));
  const binEmpty = () => setDeletedBin([]);
  const ctxValue = {
    deletedBin, binPut, binRestore, binPurge, binEmpty,
    appeals, setAppeals, visitorLog, setVisitorLog, researchRequests, setResearchRequests, deposits, setDeposits,
    contacts, setContacts, donations, setDonations, payments, setPayments, inventory, setInventory, events, volHours, orgInfo, levels, addActivity, contactTags, setContactTags,
    openContact: (id) => { setSel(id); setPage("contacts"); }, setPage,
  };

  if (locationProblem) return <><DataLocationProblem T={T} dir={locationProblem} /><ConfirmModal T={T} req={confirmReq} /><AlertModal T={T} req={alertReq} /></>;
  if (appLocked === null) return <div style={{ minHeight: "100vh", background: T.bg }} />;
  if (appLocked) return <LockScreen T={T} orgName={orgInfo && orgInfo.name} onUnlock={() => setAppLocked(false)} />;
  const topNav = navMode === "top" && !isMobile;
  return (
    <HestiaCtx.Provider value={ctxValue}>
    <div style={{ display: "flex", flexDirection: topNav ? "column" : "row", fontFamily: T.fontBody, background: T.bg, color: T.text, minHeight: "100vh" }}>
      {topNav && <TopNav T={T} groups={NAV_GROUPS} page={page} setPage={setPage} orgInfo={orgInfo} badges={{ unreadMail: 0, volProspects: (volunteers || []).filter((v) => (v.vol?.status || v.status) === "Prospective").length }} search={{ contacts, grants, documents, events, stock }} onJump={(pg, id) => { if (id) setSel(id); setPage(pg); }} dark={dark} setDark={setDark} />}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800&family=Inter:wght@400;500;600;700&display=swap');
        * { box-sizing: border-box; }
        button { font-family: inherit; cursor: pointer; }
        button:disabled { cursor: default; opacity: .5; }
        input::placeholder { color: ${T.textDim}; }
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; }
        ::-webkit-scrollbar { width: 10px; height: 10px; }
        ::-webkit-scrollbar-thumb { background: ${T.borderMid}; border-radius: 10px; }
        ::-webkit-scrollbar-track { background: transparent; }
        .hrow:hover { background: ${T.surfaceAlt} !important; }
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
            : <div style={{ width: 30, height: 30, borderRadius: T.radiusSm, background: T.accent, color: "#fff", fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 16, display: "grid", placeItems: "center" }}>H</div>}
          <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800 }}>Hestia</div>
        </div>
      )}
      {/* overlay behind the mobile drawer */}
      {isMobile && drawerOpen && <div onClick={() => setDrawerOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 44 }} />}

      {!topNav && <nav style={isMobile
        ? { width: 250, background: T.surface, borderRight: `1px solid ${T.border}`, display: "flex", flexDirection: "column", position: "fixed", top: 0, left: 0, height: "100vh", zIndex: 45, transform: drawerOpen ? "translateX(0)" : "translateX(-100%)", transition: "transform .2s ease", boxShadow: drawerOpen ? T.shadowMd : "none", pointerEvents: drawerOpen ? "auto" : "none", visibility: drawerOpen ? "visible" : "hidden" }
        : { width: navCollapsed ? 60 : 232, background: T.surface, borderRight: `1px solid ${T.border}`, display: "flex", flexDirection: "column", position: "sticky", top: 0, height: "100vh", transition: "width .16s ease" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, padding: navCollapsed && !isMobile ? "18px 0" : "18px 16px", justifyContent: navCollapsed && !isMobile ? "center" : "flex-start", borderBottom: `1px solid ${T.border}` }}>
          {appIconURL
            ? <img src={appIconURL} alt="" width={36} height={36} style={{ display: "block", flexShrink: 0 }} />
            : <div style={{ width: 36, height: 36, flexShrink: 0, borderRadius: T.radiusMd, background: T.accent, color: "#fff", fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 20, display: "grid", placeItems: "center" }}>H</div>}
          {(!navCollapsed || isMobile) && (
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, letterSpacing: 0.3 }}>Hestia</div>
              {orgInfo && orgInfo.name ? <div style={{ fontSize: 11, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{orgInfo.name}</div> : null}
              {buildInfo && (
                <button onClick={() => setAboutOpen(true)} title="About Hestia"
                  style={{ marginTop: 3, background: "transparent", border: "none", color: T.textDim, fontSize: 10.5, padding: 0, cursor: "pointer", fontWeight: 600 }}>
                  v{buildInfo.version}
                </button>
              )}
            </div>
          )}
          {isMobile && <button onClick={() => setDrawerOpen(false)} style={{ background: "none", border: "none", fontSize: 20, color: T.textMuted, padding: 4 }}>✕</button>}
        </div>

        {/* collapse / expand toggle — desktop only */}
        {!isMobile && <button onClick={() => setNavCollapsed(!navCollapsed)} title={navCollapsed ? "Expand menu" : "Collapse menu"}
          style={{ display: "flex", alignItems: "center", justifyContent: navCollapsed ? "center" : "flex-end", gap: 6, padding: navCollapsed ? "8px 0" : "8px 14px", border: "none", borderBottom: `1px solid ${T.border}`, background: "transparent", color: T.textDim, fontSize: 12, fontWeight: 600, cursor: "pointer", width: "100%" }}>
          <span style={{ fontSize: 14, display: "inline-block" }}>{navCollapsed ? "»" : "«"}</span>
          {!navCollapsed && <span>Collapse</span>}
        </button>}

        <div style={{ flex: 1, padding: navCollapsed && !isMobile ? "9px 6px" : 9, display: "flex", flexDirection: "column", gap: 2, overflowY: "auto", overflowX: "hidden" }}>
          {(() => {
            const badges = {
              membersDue: (contacts || []).filter((c) => c.level && !c.deceased && c.status === "due").length,
              ackNeeded: (donations || []).filter((d) => !d.ack).length,
              volProspects: (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && c.vol && c.vol.status === "Prospective").length,
            };
            const renderItem = (n) => {
              const on = page === n.id;
              const count = n.badge ? badges[n.badge] : 0;
              if (navCollapsed && !isMobile) {
                return (
                  <button key={n.id} onClick={() => { setPage(n.id); setSel(null); }} title={n.label + (count > 0 ? ` (${count})` : "")}
                    style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", padding: "10px 0", borderRadius: T.radiusMd, border: "none", background: on ? T.accentSoft : "transparent", color: on ? T.accent : T.textMuted, width: "100%", cursor: "pointer" }}>
                    <span style={{ fontSize: 17 }}>{n.icon}</span>
                    {count > 0 && <span style={{ position: "absolute", top: 5, right: 8, minWidth: 7, height: 7, borderRadius: 5, background: T.orange }} />}
                  </button>
                );
              }
              return (
                <button key={n.id} onClick={() => { setPage(n.id); setSel(null); setDrawerOpen(false); }}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: isMobile ? "12px 11px" : "9px 11px", paddingLeft: n.sub ? (isMobile ? 34 : 30) : (isMobile ? 11 : 11), borderRadius: T.radiusMd, border: "none", background: on ? T.accentSoft : "transparent", color: on ? T.accent : T.textMuted, fontSize: isMobile ? 15 : 13.5, fontWeight: on ? 700 : 500, textAlign: "left", width: "100%", cursor: "pointer" }}>
                  <span style={{ fontSize: n.sub ? 12 : 14, width: 18, textAlign: "center" }}>{n.icon}</span>
                  <span style={{ flex: 1 }}>{n.label}</span>
                  {count > 0 && <span style={{ minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, background: on ? T.accent : T.orange, color: "#fff", fontSize: 10.5, fontWeight: 800, display: "grid", placeItems: "center" }}>{count}</span>}
                </button>
              );
            };
            // When collapsed, drop the group headings — just show the icons in order,
            // with a thin divider between groups so the grouping is still legible.
            if (navCollapsed && !isMobile) {
              return NAV_GROUPS.map((g, gi) => (
                <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  {gi > 0 && <div style={{ height: 1, background: T.border, margin: "6px 8px" }} />}
                  {g.items.map(renderItem)}
                </div>
              ));
            }
            return NAV_GROUPS.map((g) => {
              if (!g.label) return <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}>{g.items.map(renderItem)}</div>;
              const folded = openGroup !== g.id;
              const groupCount = g.items.reduce((a, n) => a + (n.badge ? (badges[n.badge] || 0) : 0), 0);
              return (
                <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 12 }}>
                  <button onClick={() => setOpenGroup(folded ? g.id : null)}
                    style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 11px", border: "none", borderRadius: T.radiusSm, background: folded ? "transparent" : T.surfaceAlt, color: T.text, fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", textAlign: "left", width: "100%", cursor: "pointer" }}>
                    <span style={{ fontSize: 10, color: T.accent, transition: "transform .15s", transform: folded ? "rotate(-90deg)" : "none", display: "inline-block" }}>▾</span>
                    <span style={{ flex: 1 }}>{g.label}</span>
                    {folded && groupCount > 0 && <span style={{ minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8, background: T.orange, color: "#fff", fontSize: 9.5, fontWeight: 800, display: "grid", placeItems: "center" }}>{groupCount}</span>}
                  </button>
                  {!folded && g.items.map(renderItem)}
                </div>
              );
            });
          })()}
        </div>
        <div style={{ padding: navCollapsed && !isMobile ? "12px 6px" : "12px 16px", borderTop: `1px solid ${T.border}`, display: "flex", flexDirection: "column", gap: 10, alignItems: navCollapsed && !isMobile ? "center" : "stretch" }}>
          {(!navCollapsed || isMobile) && orgInfo && orgInfo.name && (
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11, color: T.textMuted }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: T.green }} />{orgInfo.name}
            </div>
          )}
          <button onClick={() => setDark(!dark)} title={dark ? "Light theme" : "Dark theme"}
            style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.textMuted, padding: navCollapsed && !isMobile ? "8px 0" : "6px 10px", borderRadius: T.radiusSm, fontSize: navCollapsed && !isMobile ? 15 : 11.5, fontWeight: 600, cursor: "pointer", width: "100%" }}>
            {navCollapsed && !isMobile ? (dark ? "☀" : "🌙") : (dark ? "☀ Light theme" : "🌙 Dark theme")}
          </button>
          {appLockOn && <button onClick={() => setAppLocked(true)} title="Lock Hestia (asks for the password)"
            style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.textMuted, padding: navCollapsed && !isMobile ? "8px 0" : "6px 10px", borderRadius: T.radiusSm, fontSize: 12.5, width: "100%" }}>
            {navCollapsed && !isMobile ? "🔒" : "🔒 Lock"}
          </button>}
        </div>
      </nav>}
      {readOnlyInfo && <ReadOnlyBanner T={T} owner={readOnlyInfo} />}

      <ConfirmModal T={T} req={confirmReq} />
      <AlertModal T={T} req={alertReq} />
      <main style={{ flex: 1, minWidth: 0, overflow: "auto", height: topNav ? "calc(100vh - 52px)" : "100vh", paddingTop: isMobile ? 54 : 0, position: "relative", zIndex: 0 }}>
        {page === "dash" && <Dashboard T={T} payments={payments} go={setPage} contacts={contacts} donations={donations} stock={stock} grants={grants} tasks={tasks} documents={documents} startRenewals={() => { setLettersIntent({ group: "lapsing" }); setPage("letters"); }} startNoAddressEmail={(ids, label) => { setBatchEmailIntent({ ids, label }); setPage("batchemail"); }} />}
        {page === "calendar" && <Calendar T={T} calEvents={calEvents} setCalEvents={setCalEvents} events={events} grants={grants} contacts={contacts} grantConfig={grantConfig} tasks={tasks} setTasks={setTasks} committees={committees} go={(p, id) => { if (id) setSel(id); setPage(p); }} />}
        {page === "contacts" && <Contacts goLetter={(c) => { setLettersIntent({ contactId: c.id }); setPage("letters"); }} T={T} contacts={contacts} saveContact={saveContact} setContacts={setContacts} letterTemplates={letterTemplates} donations={donations} setDonations={setDonations} payments={payments} setPayments={setPayments} addActivity={addActivity} contactTags={contactTags} setContactTags={setContactTags} letterLogo={letterLogo} orgInfo={orgInfo} levels={levels} letterheads={letterheads} sel={sel} setSel={(id) => { setSel(id); noteRecent(id); }} recentContacts={recentContacts} go={setPage} sendToLabels={(c) => { setLabelTarget(c); setPage("mailings"); }} volHours={volHours} setVolHours={setVolHours} shifts={shifts} setShifts={setShifts} events={events} setEvents={setEvents} activityLog={activityLog} customFields={customFields} />}
        {page === "volunteers" && <Volunteers T={T} contacts={contacts} setContacts={setContacts} shifts={shifts} setShifts={setShifts} volHours={volHours} setVolHours={setVolHours} tasks={tasks} go={(p, id) => { if (id) setSel(id); setPage(p); }} />}
        {page === "membership" && <Membership T={T} contacts={contacts} setContacts={setContacts} saveContact={saveContact} addPayment={addPayment} addDonation={addDonation} payments={payments} levels={levels} setPage={setPage} setSel={setSel} addActivity={addActivity} orgInfo={orgInfo} startRenewals={() => { setLettersIntent({ group: "lapsing" }); setPage("letters"); }} />}
        {page === "events" && <Events T={T} events={events} setEvents={setEvents} contacts={contacts} setContacts={setContacts} contactTags={contactTags} setContactTags={setContactTags} committees={committees} addPayment={addPayment} />}
        {page === "grants" && <Grants T={T} grants={grants} setGrants={setGrants} boiler={grantBoiler} setBoiler={setGrantBoiler} cfg={grantConfig} setCfg={setGrantConfig} addPayment={addPayment} />}
        {page === "tasks" && <Tasks T={T} tasks={tasks} setTasks={setTasks} contacts={contacts} committees={committees} mainTeamUser={mainTeamUser} goReports={() => setPage("reports")} />}
        {page === "committees" && <Committees T={T} committees={committees} setCommittees={setCommittees} contacts={contacts} setContacts={setContacts} contactTags={contactTags} setContactTags={setContactTags} tasks={tasks} setTasks={setTasks} calEvents={calEvents} setCalEvents={setCalEvents} mainTeamUser={mainTeamUser} letterheads={letterheads} orgInfo={orgInfo} letterLogo={letterLogo} go={(p, id) => { if (id) setSel(id); setPage(p); }} />}
        {page === "pos" && <POS T={T} stock={stock} setStock={setStock} addPayment={addPayment} addDonation={addDonation} saveContact={saveContact} recordSale={(s) => setSalesHistory((h) => [s, ...h])} salesHistory={salesHistory} till={till} setTill={setTill} sales={posSales} setSales={setPosSales} goEndOfDay={() => setPage("endofday")} contacts={contacts} discounts={discounts} posSettings={posSettings} />}
        {page === "catalog" && <CatalogManager T={T} stock={stock} setStock={setStock} />}
        {(page === "reports" || page.startsWith("reports-") || page === "recordsreports" || page === "financialreports" || page === "contactreports") && <ReportsCenter T={T} salesHistory={salesHistory} setSalesHistory={setSalesHistory} addPayment={addPayment} stock={stock} setStock={setStock} contacts={contacts} saveContact={saveContact} donations={donations} payments={payments} levels={levels} givingTiers={givingTiers} inventory={inventory} drawerHistory={drawerHistory} contactTags={contactTags} tasks={tasks} committees={committees} volHours={volHours} grants={grants} grantConfig={grantConfig} events={events} orgInfo={orgInfo} startBatchEmail={(ids, label) => { setBatchEmailIntent({ ids, label }); setPage("batchemail"); }} initialCat={page.startsWith("reports-") ? page.slice(8) : page === "financialreports" ? "financial" : page === "recordsreports" ? "pos" : page === "contactreports" ? "contact" : "contact"} />}
        {page === "giving" && <GivingPage T={T} contacts={contacts} donations={donations} setDonations={setDonations} addActivity={addActivity} payments={payments} />}
        {page === "endofday" && <EndOfDay T={T} till={till} setTill={setTill} sales={posSales} setSales={setPosSales} recordDrawerClose={recordDrawerClose} />}
        {page === "inventory" && <Inventory T={T} inventory={inventory} setInventory={setInventory} />}
        {page === "visitors" && <VisitorLog T={T} />}
        {page === "research" && <ResearchRequests T={T} />}
        {page === "postcards" && <PostcardPrinter T={T} contacts={contacts} orgInfo={orgInfo} />}
        {page === "mailings" && <Mailings T={T} contacts={contacts} labelTarget={labelTarget} clearLabelTarget={() => setLabelTarget(null)} labelGroup={labelGroup} clearLabelGroup={() => setLabelGroup(null)} labelSettings={labelSettings} setLabelSettings={setLabelSettings} />}
        {page === "envelopes" && <Envelopes T={T} contacts={contacts} orgInfo={orgInfo} letterLogo={letterLogo} labelTarget={labelTarget} clearLabelTarget={() => setLabelTarget(null)} labelGroup={labelGroup} clearLabelGroup={() => setLabelGroup(null)} envSettings={envSettings} setEnvSettings={setEnvSettings} />}
        {page === "batchemail" && <BatchEmail T={T} contacts={contacts} orgInfo={orgInfo} intent={batchEmailIntent} clearIntent={() => setBatchEmailIntent(null)} onBack={() => setPage("letters")} />}
        {page === "letters" && <Letters T={T} contacts={contacts} donations={donations} templates={letterTemplates} setTemplates={setLetterTemplates} logo={letterLogo} setLogo={setLetterLogo} orgInfo={orgInfo} levels={levels} letterheads={letterheads} setLetterheads={setLetterheads} intent={lettersIntent} clearIntent={() => setLettersIntent(null)} goLabels={(ids, label) => { setLabelGroup(ids && ids.length ? { ids, label } : null); setPage("mailings"); }} goEnvelopes={(ids, label) => { setLabelGroup(ids && ids.length ? { ids, label } : null); setPage("envelopes"); }} goBatchEmail={(ids, label) => { if (ids && ids.length) setBatchEmailIntent({ ids, label }); setPage("batchemail"); }} />}
        {page === "documents" && <Documents T={T} documents={documents} setDocuments={setDocuments} categories={docCategories} setCategories={setDocCategories} folders={docFolders} setFolders={setDocFolders} grants={grants} contacts={contacts} events={events} activityLog={activityLog} />}
        {page === "vault" && <PasswordVault T={T} />}
        {page === "settings" && <Settings T={T} customFields={customFields} setCustomFields={setCustomFields} contacts={contacts} setContacts={setContacts} stock={stock} setStock={setStock} inventory={inventory} setInventory={setInventory} levels={levels} setLevels={setLevels} givingTiers={givingTiers} setGivingTiers={setGivingTiers} donations={donations} setDonations={setDonations} payments={payments} setPayments={setPayments} backupCfg={backupCfg} setBackupCfg={setBackupCfg} letterTemplates={letterTemplates} setLetterTemplates={setLetterTemplates} letterheads={letterheads} setLetterheads={setLetterheads} letterLogo={letterLogo} setLetterLogo={setLetterLogo} posSettings={posSettings} setPosSettings={setPosSettings} discounts={discounts} setDiscounts={setDiscounts} orgInfo={orgInfo} setOrgInfo={setOrgInfo} contactTags={contactTags} setContactTags={setContactTags} applyFullRestore={applyFullRestore} addActivity={addActivity} initialTab={settingsTab} onTabConsumed={() => setSettingsTab(null)} navMode={navMode} setNavMode={setNavMode} dark={dark} setDark={setDark} accentTheme={accentTheme} setAccentTheme={setAccentTheme} appIconURL={appIconURL} buildInfo={buildInfo} />}
        {page === "help" && <Page T={T} title="Help" sub="How Hestia works, page by page. Every page also has its own “?” button in the header."><HelpOverview T={T} /></Page>}
      </main>
      {printJob && <PrintPreview T={T} job={printJob} onClose={() => setPrintJob(null)} />}
      {aboutOpen && <AboutModal T={T} iconURL={appIconURL} buildInfo={buildInfo} onClose={() => setAboutOpen(false)} />}
    </div>
    </HestiaCtx.Provider>
  );
}





















function CSVImport({ T, mode = "members", contacts, contactTags, setContactTags, saveContact, done }) {
  const isContacts = mode === "contacts";
  const [step, setStep] = useState(1);
  const [headers, setHeaders] = useState([]);     // raw CSV header names
  const [rawRows, setRawRows] = useState([]);      // arrays of cell values
  const [mapping, setMapping] = useState({});      // csv column index -> hestia field
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [decisions, setDecisions] = useState({});
  const [importStatus, setImportStatus] = useState("active"); // membership import: 'active' | 'due' | 'lapsed'

  // Full contact field set is available in both modes so every field can be mapped for linking.
  const FIELDS = ["ignore", "prefix", "first", "preferred", "last", "suffix", "org", "type", "email", "altEmail", "cell", "work", "landline", "addr1", "addr2", "city", "state", "zip", "addressBad", "deceased", "tags", "level", "status", "joined", "renews", "commPref", "emailOptOut", "notes", "duesOverride", "plannedStatus", "legacySociety"];
  const FIELD_LABEL = { duesOverride: "Custom dues amount", plannedStatus: "Planned gift status", legacySociety: "Legacy society (yes/no)", ignore: "— skip —", prefix: "Title (Dr., Rev.)", first: "First name", preferred: "Goes by / nickname", suffix: "Suffix (Jr., III)", deceased: "Deceased", last: "Last name", org: "Organization", type: "Type (Individual/Organization)", email: "Email", altEmail: "Alternate email", cell: "Cell phone", work: "Work phone", landline: "Landline", addr1: "Address 1", addr2: "Address 2", city: "City", state: "State", zip: "ZIP", addressBad: "Address is bad / undeliverable", tags: "Tags / lists", level: "Membership level", status: "Status", joined: "Member since", renews: "Renews on", commPref: "Contact preference", emailOptOut: "Exclude from email sends", notes: "Notes" };

  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name); setError("");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCSV(String(reader.result));
        if (rows.length < 2) { setError("That file has no data rows. A header row plus at least one record is needed."); return; }
        const hdr = rows[0].map((h) => h.trim());
        const body = rows.slice(1);
        const initMap = {};
        hdr.forEach((h, i) => { initMap[i] = guessField(h); });
        setHeaders(hdr); setRawRows(body); setMapping(initMap); setStep(2);
      } catch (err) { setError("Could not read that file as CSV. " + String(err)); }
    };
    reader.onerror = () => setError("Could not read the file.");
    reader.readAsText(f);
  };

  // build record objects from rows using the current mapping
  const toRecord = (cells) => {
    const rec = {};
    Object.entries(mapping).forEach(([idx, field]) => {
      if (field && field !== "ignore") rec[field] = (cells[idx] || "").trim();
    });
    return rec;
  };
  const records = rawRows.map(toRecord);
  const recName = (r) => r.org || `${r.first || ""} ${r.last || ""}`.trim();
  const isDup = (r) => contacts.some((c) => (r.email && c.email && c.email.toLowerCase() === r.email.toLowerCase()) || (recName(r) && fullName(c).toLowerCase() === recName(r).toLowerCase()));
  const dups = records.filter(isDup);
  const fresh = records.filter((r) => !isDup(r));

  // parse a CSV cell that may hold a list ("Member; Donor" or "Member, Donor") into an array
  const parseList = (v) => String(v || "").split(/[;,]/).map((s) => s.trim()).filter(Boolean);
  const parseBool = (v) => { const s = String(v == null ? "" : v).trim().toLowerCase(); return s === "true" || s === "yes" || s === "y" || s === "1"; };

  const mkContact = (r) => {
    // tags: use the mapped column if present, else the mode's default
    const importedTags = "tags" in r ? parseList(r.tags) : null;
    const tags = importedTags && importedTags.length ? importedTags
      : (isContacts ? [] : ["Member"]);
    // status: a bulk override (due/lapsed) wins; otherwise use the row's exported status; else active
    const rowStatus = String(r.status || "").trim().toLowerCase();
    const status = importStatus !== "active" ? importStatus
      : (["active", "due", "lapsed", "lifetime"].includes(rowStatus) ? rowStatus : "active");
    return {
      id: "c" + Date.now() + "-" + Math.random().toString(36).slice(2, 10),
      first: r.first || "", last: r.last || "", org: r.org || "",
      // honor an exported Type; otherwise infer from whether there's an org name
      type: (r.type === "Organization" || r.type === "Individual") ? r.type : (r.org ? "Organization" : "Individual"),
      email: r.email || "", altEmail: r.altEmail || "", cell: fmtPhone(r.cell || ""), work: fmtPhone(r.work || ""), landline: fmtPhone(r.landline || ""),
      family: [], addr1: r.addr1 || "", addr2: r.addr2 || "", city: r.city || "", state: r.state || "TX", zip: r.zip || "",
      addressBad: "addressBad" in r ? parseBool(r.addressBad) : false,
      deceased: "deceased" in r ? parseBool(r.deceased) : false,
      prefix: r.prefix || "", preferred: r.preferred || "", suffix: r.suffix || "",
      tags, level: r.level || "",
      // Normalize imported dates to ISO. A CSV commonly carries "8/12/2026" or
      // "Aug 12, 2026"; stored raw, dayStart() can't parse them and the contact
      // silently behaves as if they had no renewal date at all — no reminders,
      // missing from Members Due, skipped by the status review.
      status, joined: toISODate(r.joined) || (r.joined ? r.joined : todayISO()),
      renews: toISODate(r.renews) || r.renews || "",
      commPref: r.commPref || "Email",
      emailOptOut: "emailOptOut" in r ? parseBool(r.emailOptOut) : false,
      notes: r.notes || "",
      ...(String(r.duesOverride || "").trim() !== "" && !isNaN(Number(String(r.duesOverride).replace(/[$,]/g, ""))) ? { duesOverride: String(Number(String(r.duesOverride).replace(/[$,]/g, ""))) } : {}),
      ...((r.plannedStatus || "").trim() ? { planned: { status: r.plannedStatus.trim(), legacySociety: "legacySociety" in r ? parseBool(r.legacySociety) : false, since: todayISO() } } : {}),
    };
  };
  const doImport = () => {
    const toAdd = [...fresh, ...dups.filter((_, i) => decisions[i] === "new")];
    const contactsToSave = toAdd.map(mkContact);
    // Unify tags: register any tag that came in on an imported contact into the master list,
    // so imported tags behave exactly like tags created in the app (filtering, lists, etc.).
    if (setContactTags) {
      const existing = contactTags || [];
      const lower = new Set(existing.map((t) => t.toLowerCase()));
      const fresh2 = [];
      contactsToSave.forEach((c) => (c.tags || []).forEach((t) => {
        const k = t.toLowerCase();
        if (!lower.has(k) && !fresh2.some((x) => x.toLowerCase() === k)) fresh2.push(t);
      }));
      if (fresh2.length) setContactTags([...existing, ...fresh2]);
    }
    contactsToSave.forEach((c) => saveContact(c));
    setStep(4);
  };
  const addedCount = fresh.length + Object.values(decisions).filter((d) => d === "new").length;
  const hasName = records.some((r) => recName(r));

  return (
    <Page T={T} title={isContacts ? "Import contacts from CSV" : "Import memberships from CSV"} sub="Choose your CSV, match the columns, review matches, then import. Hestia flags possible duplicates and never merges automatically." back={done}>
      <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
        {["Choose file", "Match columns", "Review", "Done"].map((s, i) => (
          <div key={s} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 600, color: step >= i + 1 ? T.accent : T.textDim }}>
            <span style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", background: step >= i + 1 ? T.accentSoft : T.surfaceAlt, fontSize: 11 }}>{i + 1}</span>{s}
            {i < 3 && <span style={{ color: T.textDim, marginLeft: 2 }}>→</span>}
          </div>
        ))}
      </div>

      {step === 1 && (
        <Panel T={T}>
          <label style={{ display: "block", border: `2px dashed ${T.borderMid}`, borderRadius: T.radiusLg, padding: "40px 20px", textAlign: "center", cursor: "pointer" }}>
            <div style={{ fontSize: 30, marginBottom: 8 }}>📄</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Choose a CSV file</div>
            <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 16 }}>One record per row, with a header row naming the columns.</div>
            <span style={btn(T)}>Browse for a file</span>
            <input type="file" accept=".csv,text/csv" onChange={onFile} style={{ display: "none" }} />
          </label>
          {error && <p style={{ fontSize: 13, color: T.red, marginTop: 12 }}>{error}</p>}
          <p style={tiny(T)}>Accepted: a .csv exported from a spreadsheet, PastPerfect, or another membership system. Common column names are matched automatically; you can fix any that are off in the next step.</p>
        </Panel>
      )}

      {step === 2 && (
        <Panel T={T} title="Match columns" head={<Badge T={T}>{rawRows.length} rows in {fileName}</Badge>}>
          <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px" }}>For each column in your file, choose which Hestia field it is. Columns set to "skip" are ignored.</p>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Your column", "First value", "→ Hestia field"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {headers.map((h, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{h || <span style={{ color: T.textDim }}>(unnamed)</span>}</Td>
                  <Td T={T}>{(rawRows[0] && rawRows[0][i]) || <span style={{ color: T.textDim }}>—</span>}</Td>
                  <td style={{ padding: "8px 10px", width: 200 }}>
                    <select value={mapping[i] || "ignore"} onChange={(e) => setMapping({ ...mapping, [i]: e.target.value })}
                      style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13, color: T.text }}>
                      {FIELDS.map((f) => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!hasName && <p style={{ fontSize: 12.5, color: T.orange, marginTop: 12 }}>Map at least a name or organization column so records can be identified.</p>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
            <button onClick={() => setStep(1)} style={btn(T, "secondary")}>Back</button>
            <button onClick={() => setStep(3)} disabled={!hasName} style={{ ...btn(T), opacity: hasName ? 1 : 0.5 }}>Review matches</button>
          </div>
        </Panel>
      )}

      {step === 3 && (<>
        <div className="stat-row" style={statRow}>
          <Stat T={T} n={fresh.length} l="New, ready to import" tone={T.green} />
          <Stat T={T} n={dups.length} l="Possible duplicates" tone={dups.length ? T.orange : undefined} />
          <Stat T={T} n={records.length} l="Rows total" />
        </div>
        <Panel T={T} title={isContacts ? "Set status for imported contacts" : "Set status for imported members"} pad={14}>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px" }}>By default, imported {isContacts ? "contacts" : "members"} come in as active. Optionally set them all to one of these instead:</p>
            <label style={{ display: "flex", alignItems: "center", gap: 11, cursor: "pointer", padding: "8px 0" }}>
              <input type="checkbox" checked={importStatus === "due"} onChange={(e) => setImportStatus(e.target.checked ? "due" : "active")} style={{ width: 17, height: 17, accentColor: T.accent }} />
              <span>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: T.text }}>Mark all as due</span>
                <span style={{ display: "block", fontSize: 12, color: T.textMuted, marginTop: 2 }}>Current members who owe their dues payment. Shows under the "Due" count with a "Mark paid" action.</span>
              </span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 11, cursor: "pointer", padding: "8px 0", borderTop: `1px solid ${T.border}` }}>
              <input type="checkbox" checked={importStatus === "lapsed"} onChange={(e) => setImportStatus(e.target.checked ? "lapsed" : "active")} style={{ width: 17, height: 17, accentColor: T.accent }} />
              <span>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: T.text }}>Mark all as lapsed</span>
                <span style={{ display: "block", fontSize: 12, color: T.textMuted, marginTop: 2 }}>Memberships that have expired and need renewing. Shows under "Lapsed" with a "Renew now" action.</span>
              </span>
            </label>
            <p style={tiny(T)}>These two are exclusive, choosing one clears the other. Leave both unchecked to import as active.</p>
          </Panel>
        {dups.length > 0 && (
          <Panel T={T} title="Possible duplicates" head={<Badge T={T} tone={T.orange}>Needs your decision</Badge>}>
            <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 12px" }}>These rows match a contact you already have. Nothing is merged automatically. Choose what to do with each.</p>
            {dups.map((r, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderBottom: `1px solid ${T.border}` }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{recName(r) || "(no name)"}</div>
                  <div style={muted2(T)}>{r.email || "no email"} · matches an existing contact</div>
                </div>
                <button onClick={() => setDecisions({ ...decisions, [i]: "skip" })} style={{ ...btn(T, decisions[i] === "skip" || decisions[i] === undefined ? "primary" : "secondary", "sm") }}>Skip</button>
                <button onClick={() => setDecisions({ ...decisions, [i]: "new" })} style={{ ...btn(T, decisions[i] === "new" ? "primary" : "secondary", "sm") }}>Add as new</button>
              </div>
            ))}
          </Panel>
        )}
        <Panel T={T} title="New records" head={<Badge T={T} tone={T.green}>{fresh.length} will be added</Badge>}>
          {fresh.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No new records. Everything in the file matches existing contacts.</p> : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr>{["Name", "Email", isContacts ? "City" : "Level"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>
                {fresh.slice(0, 50).map((r, i) => (
                  <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <Td T={T} name>{recName(r)}</Td><Td T={T}>{r.email || "—"}</Td><Td T={T}>{isContacts ? (r.city || "—") : (r.level || "—")}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {fresh.length > 50 && <p style={tiny(T)}>Showing first 50 of {fresh.length}. All will be imported.</p>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
            <button onClick={() => setStep(2)} style={btn(T, "secondary")}>Back</button>
            <button onClick={doImport} disabled={addedCount === 0} style={{ ...btn(T), opacity: addedCount ? 1 : 0.5 }}>Import {addedCount} record{addedCount === 1 ? "" : "s"}</button>
          </div>
        </Panel>
      </>)}

      {step === 4 && (
        <Panel T={T}>
          <div style={{ textAlign: "center", padding: "30px 20px" }}>
            <div style={{ width: 50, height: 50, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 26, margin: "0 auto 12px" }}>✓</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Import complete</div>
            <div style={{ fontSize: 13, color: T.textMuted, marginTop: 4 }}>{addedCount} record{addedCount === 1 ? "" : "s"} added. {Object.values(decisions).filter((d) => d === "skip").length + (dups.length - Object.values(decisions).filter((d) => d === "new").length >= 0 ? dups.length - Object.values(decisions).filter((d) => d === "new").length : 0)} duplicate{dups.length === 1 ? "" : "s"} skipped.</div>
            <button onClick={done} style={{ ...btn(T), marginTop: 18 }}>Back</button>
          </div>
        </Panel>
      )}
    </Page>
  );
}


















































































// ════ 0.9.89: deposits, accounting export, appeals, retention, year-over-year, planned giving,
//      background checks, visitor log, research requests ════



















// ── organization info: contact, address, social — feeds letterheads ──
function OrgInfoEditor({ T, orgInfo, setOrgInfo }) {
  const o = orgInfo || DEFAULT_ORG_INFO;
  const set = (k, v) => setOrgInfo({ ...o, [k]: v });
  return (
    <>
      <Panel T={T} title="Organization">
        <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.55 }}>Your organization's details. These auto-fill your letterheads and appear on printed letters, invoices, and giving statements.</p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <Field T={T} label="Organization name" value={o.name} onChange={(v) => set("name", v)} placeholder="Enter organization name here" w={2} />
          <Field T={T} label="EIN / Tax ID" value={o.ein || ""} onChange={(v) => set("ein", v)} w={1} />
          <Select T={T} label="Fiscal year starts" value={String(o.fiscalStartMonth || 1)} onChange={(v) => set("fiscalStartMonth", Number(v))} options={["January","February","March","April","May","June","July","August","September","October","November","December"].map((m, i) => ({ value: String(i + 1), label: m }))} w={1} />
        </div>
        <div style={{ marginBottom: 12 }}><Field T={T} label="Tagline (optional)" value={o.tagline || ""} onChange={(v) => set("tagline", v)} placeholder="e.g. Preserving our community's history since 1971" /></div>
      </Panel>
      <Panel T={T} title="Address">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <Field T={T} label="Address line 1" value={o.addr1 || ""} onChange={(v) => set("addr1", v)} w={2} />
          <Field T={T} label="Address line 2" value={o.addr2 || ""} onChange={(v) => set("addr2", v)} w={1} />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field T={T} label="City" value={o.city || ""} onChange={(v) => set("city", v)} w={2} />
          <Field T={T} label="State" value={o.state || ""} onChange={(v) => set("state", v)} w={0.6} />
          <Field T={T} label="ZIP" value={o.zip || ""} onChange={(v) => set("zip", v)} w={1} />
        </div>
      </Panel>
      <Panel T={T} title="Contact">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field T={T} label="Phone" value={o.phone || ""} onChange={(v) => set("phone", v)} onBlur={() => set("phone", fmtPhone(o.phone))} w={1} />
          <Field T={T} label="Email" value={o.email || ""} onChange={(v) => set("email", v)} w={1.4} />
          <Field T={T} label="Website" value={o.website || ""} onChange={(v) => set("website", v)} w={1.4} />
        </div>
      </Panel>
      <Panel T={T} title="Social media">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field T={T} label="Facebook" value={o.facebook || ""} onChange={(v) => set("facebook", v)} w={1} />
          <Field T={T} label="Instagram" value={o.instagram || ""} onChange={(v) => set("instagram", v)} w={1} />
          <Field T={T} label="Other" value={o.other || ""} onChange={(v) => set("other", v)} w={1} />
        </div>
        <p style={tiny(T)}>Saved automatically as you type. Use Letters → Headers to choose which of these lines appear on each letterhead.</p>
      </Panel>
    </>
  );
}

// ── One-time fix-up: normalize legacy payment/donation date formats to ISO. ──
// Old code stored "Aug 12" (membership join flow — no year) and "Aug 12, 2026"
// (donation modals). Reports and giving statements filter on ISO strings, so
// those records silently fell out of every date range. Preview first — nothing
// changes until Apply; each converted record keeps its original text in
// dateOriginal so the change is reversible.
function DateFixups({ T, payments, setPayments, donations, setDonations, addActivity }) {
  const [preview, setPreview] = React.useState(null);
  const scan = () => {
    const check = (list) => { let fixable = 0, yearless = 0, ok = 0, none = 0; for (const r of (list || [])) { const raw = r.date; if (!raw) { none++; continue; } const iso = toISODate(raw); if (iso === raw) ok++; else if (iso) fixable++; else yearless++; } return { fixable, yearless, ok, none }; };
    setPreview({ pay: check(payments), don: check(donations) });
  };
  const apply = () => {
    const fix = (list) => (list || []).map((r) => { const iso = toISODate(r.date); return iso && iso !== r.date ? { ...r, date: iso, dateOriginal: r.date } : r; });
    setPayments && setPayments((prev) => fix(prev));
    setDonations && setDonations((prev) => fix(prev));
    addActivity && addActivity({ kind: "data_fixup", who: "System", desc: "Normalized payment/donation dates to ISO (each converted record keeps its original text as dateOriginal)." });
    setPreview(null);
  };
  const line = (label, s) => (
    <div style={{ fontSize: 13, color: T.text, display: "flex", gap: 14, flexWrap: "wrap" }}>
      <strong style={{ minWidth: 90 }}>{label}</strong>
      <span style={{ color: T.green }}>{s.ok} already standard</span>
      <span style={{ color: s.fixable ? T.orange : T.textMuted }}>{s.fixable} will be converted</span>
      <span style={{ color: s.yearless ? T.red : T.textMuted }}>{s.yearless} missing a year (left as-is)</span>
      {s.none > 0 && <span style={{ color: T.textMuted }}>{s.none} with no date</span>}
    </div>
  );
  const total = preview ? preview.pay.fixable + preview.don.fixable : 0;
  const yearless = preview ? preview.pay.yearless + preview.don.yearless : 0;
  return (
    <Panel T={T} title="Fix payment & donation dates">
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, marginTop: 0 }}>Earlier versions saved some payment and donation dates as text like “Aug 12” or “Aug 12, 2026”, which kept those records out of date-filtered reports and year-end giving statements. This converts every date it can to the standard format. Records dated without a year can't be converted automatically — open them and re-enter the date by hand.</p>
      {!preview && <button onClick={scan} style={btn(T, "secondary")}>Preview what would change</button>}
      {preview && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {line("Payments", preview.pay)}
          {line("Donations", preview.don)}
          <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
            <button onClick={() => setPreview(null)} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={apply} disabled={total === 0} style={{ ...btn(T), opacity: total === 0 ? 0.5 : 1 }}>{total === 0 ? "Nothing to convert" : `Convert ${total} date${total === 1 ? "" : "s"}`}</button>
          </div>
          {yearless > 0 && <div style={{ fontSize: 12, color: T.textMuted }}>The {yearless} record{yearless === 1 ? "" : "s"} missing a year stay exactly as they are — nothing is guessed.</div>}
        </div>
      )}
    </Panel>
  );
}

// ── Custom Fields editor (Settings) ──
function CustomFieldsEditor({ T, fields, setFields }) {
  const [editing, setEditing] = useState(null); // {id,label,type,options} or null
  const types = [{ value: "text", label: "Text" }, { value: "date", label: "Date" }, { value: "number", label: "Number" }, { value: "select", label: "Dropdown" }];
  const blank = () => ({ id: "cf" + Date.now(), label: "", type: "text", options: [] });
  const save = () => {
    if (!editing || !editing.label.trim()) return;
    const f = { ...editing, label: editing.label.trim() };
    setFields((prev) => prev.some((x) => x.id === f.id) ? prev.map((x) => x.id === f.id ? f : x) : [...prev, f]);
    setEditing(null);
  };
  const remove = (id) => setFields((prev) => prev.filter((x) => x.id !== id));
  return (
    <Panel T={T} title="Custom Fields" head={<button onClick={() => setEditing(blank())} style={linkBtn(T)}>+ New field</button>}>
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 14px" }}>Define extra fields that appear on every contact. Changes apply immediately to the contact edit form.</p>
      {editing && (
        <div style={{ padding: 14, background: T.surfaceAlt, borderRadius: T.radiusMd, marginBottom: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <Field T={T} label="Field label" value={editing.label} onChange={(v) => setEditing({ ...editing, label: v })} w={2} />
            <Select T={T} label="Type" value={editing.type} onChange={(v) => setEditing({ ...editing, type: v })} options={types} w={1} />
          </div>
          {editing.type === "select" && (
            <div>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Options (one per line)</label>
              <textarea value={(editing.options || []).join("\n")} onChange={(e) => setEditing({ ...editing, options: e.target.value.split("\n") })} rows={3} style={{ width: "100%", border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surface, padding: "8px 10px", fontSize: 13, color: T.text, resize: "vertical", boxSizing: "border-box" }} />
            </div>
          )}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button onClick={() => setEditing(null)} style={btn(T, "secondary", "sm")}>Cancel</button>
            <button onClick={save} disabled={!editing.label.trim()} style={{ ...btn(T, "primary", "sm"), opacity: editing.label.trim() ? 1 : 0.5 }}>Save field</button>
          </div>
        </div>
      )}
      {(fields || []).length === 0 && !editing && <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No custom fields defined yet.</p>}
      {(fields || []).map((f) => (
        <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 0", borderBottom: "1px solid " + T.border }}>
          <div><span style={{ fontWeight: 600, fontSize: 13.5 }}>{f.label}</span><span style={{ fontSize: 12, color: T.textMuted, marginLeft: 8 }}>{f.type}{f.type === "select" ? " (" + (f.options || []).filter(Boolean).length + " options)" : ""}</span></div>
          <div style={{ display: "flex", gap: 8 }}><button onClick={() => setEditing({ ...f })} style={linkBtn(T)}>Edit</button><button onClick={() => remove(f.id)} style={{ ...linkBtn(T), color: T.red }}>Delete</button></div>
        </div>
      ))}
    </Panel>
  );
}


function Settings({ T, contacts, setContacts, stock, setStock, inventory, setInventory, levels, setLevels, givingTiers, setGivingTiers, donations, setDonations, payments, setPayments, backupCfg, setBackupCfg, letterTemplates, setLetterTemplates, letterheads, setLetterheads, letterLogo, setLetterLogo, posSettings, setPosSettings, discounts, setDiscounts, orgInfo, setOrgInfo, contactTags, setContactTags, applyFullRestore, initialTab, onTabConsumed, navMode, setNavMode, dark, setDark, accentTheme, setAccentTheme, appIconURL, buildInfo, addActivity, customFields, setCustomFields }) {
  const [tab, setTab] = useState("org");
  React.useEffect(() => { if (initialTab) { setTab(initialTab); onTabConsumed && onTabConsumed(); } }, [initialTab]);
    const tabs = [["org", "Organization"], ["data", "Import & Export"], ["levels", "Membership Levels"], ["pos", "Point of Sale"], ["letters", "Letter Templates"], ["letterheads", "Letterheads"], ["notifications", "Notifications"], ["deleted", "Recently deleted"], ["backup", "Backup & Restore"], ["about", "About"], ["fields", "Custom Fields"], ["help", "Help"]];
  // Apply a restored backup across all of Hestia's state (lossless — handled at the top level).
  const applyRestore = (wrapper) => { if (applyFullRestore) applyFullRestore(wrapper); };
  return (
    <Page T={T} title="Settings" help={HELP.settings} sub="Move data in and out, manage membership levels and letter templates, and protect data with backups.">
      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {tabs.map(([id, label]) => <button key={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary")}>{label}</button>)}
      </div>
      {tab === "org" && <>
        <Panel T={T} title="Appearance">
          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 6, fontWeight: 600 }}>Color theme</div>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginBottom: 6, maxWidth: 380 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <select
                value={`${dark ? "dark" : "light"}:${accentTheme || ACCENT_THEMES[0].id}`}
                onChange={(e) => {
                  const [mode, id] = e.target.value.split(":");
                  setDark && setDark(mode === "dark");
                  setAccentTheme && setAccentTheme(id);
                }}
                style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none" }}>
                <optgroup label={`Dark themes (${ACCENT_THEMES.length})`}>
                  {ACCENT_THEMES.map((th, i) => <option key={"dark:" + th.id} value={"dark:" + th.id}>{th.label} {"\u2014"} {DARK_BASES[i % 5].label}</option>)}
                </optgroup>
                <optgroup label={`Light themes (${ACCENT_THEMES.length})`}>
                  {ACCENT_THEMES.map((th, i) => <option key={"light:" + th.id} value={"light:" + th.id}>{th.label} {"\u2014"} {LIGHT_BASES[i % 5].label}</option>)}
                </optgroup>
              </select>
            </div>
            <span aria-hidden="true" title="Preview: background + accent" style={{ width: 44, height: 34, borderRadius: T.radiusSm, flexShrink: 0, marginBottom: 1, background: baseVariantFor(dark, accentTheme).bg, border: `1px solid ${baseVariantFor(dark, accentTheme).border}`, display: "flex", alignItems: "flex-end", padding: 4, boxSizing: "border-box" }}>
              <span style={{ width: 12, height: 12, borderRadius: "50%", background: (ACCENT_THEMES.find((th) => th.id === accentTheme) || ACCENT_THEMES[0])[dark ? "swatchDark" : "swatchLight"] }} />
            </span>
          </div>
          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 14 }}>{ACCENT_THEMES.length * 2} themes total {"\u2014"} {ACCENT_THEMES.length} dark, {ACCENT_THEMES.length} light, each paired with one of 5 background styles per mode (from a dim, low-glare look to true black; from warm cream to bright daylight) so there's real variety beyond just color {"\u2014"} useful if a theme looks too dark or too bright depending on your monitor or room lighting.</div>
          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 6, fontWeight: 600 }}>Menu layout</div>
          <div style={{ display: "flex", gap: 8, marginBottom: 6 }}>
            <button onClick={() => setNavMode && setNavMode("side")} style={btn(T, navMode === "side" ? "primary" : "secondary", "sm")}>◧ Side menu</button>
            <button onClick={() => setNavMode && setNavMode("top")} style={btn(T, navMode === "top" ? "primary" : "secondary", "sm")}>▤ Top menu</button>
          </div>
          <div style={{ fontSize: 12, color: T.textMuted }}>Choose whether the main navigation runs down the left side or across the top. (On narrow screens the menu is always a slide-out drawer.)</div>
        </Panel>
        <OrgInfoEditor T={T} orgInfo={orgInfo} setOrgInfo={setOrgInfo} />
      </>}
      {tab === "data" && <>
        <DataIO T={T} contacts={contacts} setContacts={setContacts} stock={stock} setStock={setStock} inventory={inventory} contactTags={contactTags} setContactTags={setContactTags} />
        <DateFixups T={T} payments={payments} setPayments={setPayments} donations={donations} setDonations={setDonations} addActivity={addActivity} />
      </>}
      {tab === "levels" && <><LevelsEditor T={T} levels={levels} setLevels={setLevels} /><GivingTiersEditor T={T} tiers={givingTiers} setTiers={setGivingTiers} /></>}
      {tab === "pos" && <POSSettings T={T} posSettings={posSettings} setPosSettings={setPosSettings} discounts={discounts} setDiscounts={setDiscounts} />}
      {tab === "letters" && <LetterTemplates T={T} templates={letterTemplates} setTemplates={setLetterTemplates} />}
      {tab === "letterheads" && (
        <>
          <Panel T={T} title="Letterheads">
            <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>The header block printed at the top of letters, invoices, and giving statements. Details come from Settings → Organization; each letterhead chooses which of them to show. The same editor is also on the Letters page under “Headers”.</p>
          </Panel>
          <LetterheadManager T={T} heads={letterheads || []} setLetterheads={setLetterheads} orgInfo={orgInfo} logo={letterLogo} setLogo={setLetterLogo} />
        </>
      )}
      {tab === "notifications" && <NotificationsSettings T={T} />}
      {tab === "backup" && <BackupRestore T={T} contacts={contacts} setContacts={setContacts} stock={stock} setStock={setStock} inventory={inventory} setInventory={setInventory} levels={levels} setLevels={setLevels} donations={donations} setDonations={setDonations} payments={payments} setPayments={setPayments} applyFullRestore={applyFullRestore} cfg={backupCfg} setCfg={setBackupCfg} />}
      {tab === "deleted" && <RecentlyDeleted T={T} />}
      {tab === "fields" && <CustomFieldsEditor T={T} fields={customFields || []} setFields={setCustomFields} />}
      {tab === "about" && <AboutPanel T={T} iconURL={appIconURL} buildInfo={buildInfo} />}
      {tab === "help" && <HelpOverview T={T} />}
    </Page>
  );
}

// ── Settings → Recently deleted: put back contacts, gifts, and payments ──
function RecentlyDeleted({ T }) {
  const ctx = React.useContext(HestiaCtx);
  const bin = ctx.deletedBin || [];
  const [kind, setKind] = useState("all");
  const shown = bin.filter((e) => kind === "all" || e.kind === kind);
  const icon = { contact: "👤", donation: "🎁", payment: "🎟️" };
  const restore = async (e) => {
    const r = ctx.binRestore(e.id);
    if (!r.ok) appAlert(r.msg);
  };
  const forever = async (e) => {
    if (await appConfirm(`Permanently delete ${e.label}? This one can’t be brought back.`)) ctx.binPurge(e.id);
  };
  const emptyAll = async () => {
    if (await appConfirm(`Permanently delete all ${bin.length} item(s) in Recently deleted? They can’t be brought back afterward (except from an older backup).`)) ctx.binEmpty();
  };
  return (
    <Panel T={T} title="Recently deleted" head={bin.length > 0 ? <button onClick={emptyAll} style={{ ...linkBtn(T), color: T.red }}>Empty</button> : null}>
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Deleted contacts, gifts, and dues payments wait here until you restore them or empty this list. Nothing is cleared automatically. Restoring a contact also puts back their volunteer hours, shift sign-ups, event registrations, and spouse/family/organization links.</p>
      <div style={{ display: "flex", gap: 7, marginBottom: 12, flexWrap: "wrap" }}>
        {[["all", "All"], ["contact", "Contacts"], ["donation", "Gifts"], ["payment", "Payments"]].map(([k, l]) => (
          <button key={k} onClick={() => setKind(k)} style={btn(T, kind === k ? "primary" : "secondary", "sm")}>{l} ({k === "all" ? bin.length : bin.filter((e) => e.kind === k).length})</button>
        ))}
      </div>
      {shown.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Nothing here.</p> : shown.map((e) => (
        <div key={e.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>{icon[e.kind] || ""} {e.label}</div>
            <div style={{ fontSize: 12, color: T.textMuted }}>Deleted {new Date(e.deletedAt).toLocaleString()}{e.kind === "contact" && e.related && (e.related.volHours || []).length ? ` · ${(e.related.volHours || []).length} volunteer-hour entries held` : ""}</div>
          </div>
          <div style={{ display: "flex", gap: 10, flexShrink: 0 }}>
            <button onClick={() => restore(e)} style={btn(T, "secondary", "sm")}>Restore</button>
            <button onClick={() => forever(e)} style={{ ...linkBtn(T), color: T.red }}>Delete forever</button>
          </div>
        </div>
      ))}
    </Panel>
  );
}

// ── Settings → Help: a plain-language overview of the whole app (reuses the per-page HELP content) ──
// Full settings panel for notifications: master switches (enable, background,
// auto-start) plus per-category toggles with lead-time days.
function NotificationsSettings({ T }) {
  const [settings, setSettings] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const hasBridge = typeof window !== "undefined" && window.hestia && window.hestia.notifGetSettings;
  React.useEffect(() => { if (!hasBridge) return; window.hestia.notifGetSettings().then((s) => setSettings(s)); }, [hasBridge]);
  const save = async (patch) => {
    if (!hasBridge) return;
    const next = { ...settings, ...patch };
    setSettings(next); // optimistic
    setBusy(true);
    try { const applied = await window.hestia.notifSaveSettings(next); setSettings(applied); }
    finally { setBusy(false); }
  };
  const runNow = async () => {
    if (!hasBridge) return;
    setMsg("");
    const r = await window.hestia.notifRunNow();
    setMsg(r && r.new ? `Found ${r.new} new alert${r.new === 1 ? "" : "s"}.` : "Checked — nothing new.");
  };
  if (!hasBridge) return <Panel T={T} title="Notifications"><p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Notifications and background running are available in the installed desktop app.</p></Panel>;
  if (!settings) return <Panel T={T} title="Notifications"><p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Loading…</p></Panel>;
  const cat = (id, label, sub, hasLead) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
      <input type="checkbox" checked={!!settings[id]?.on} onChange={(e) => save({ [id]: { ...settings[id], on: e.target.checked } })} style={{ width: 16, height: 16, accentColor: T.accent }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, color: T.text, fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 11.5, color: T.textMuted }}>{sub}</div>
      </div>
      {hasLead && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.textMuted }}>
          <input type="number" min="0" max="365" value={settings[id]?.days ?? ""} onChange={(e) => save({ [id]: { ...settings[id], days: e.target.value === "" ? 0 : Number(e.target.value) } })} style={{ width: 56, background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.text, borderRadius: 4, padding: "4px 6px", fontSize: 12 }} disabled={!settings[id]?.on} />
          <span>day{(settings[id]?.days || 0) === 1 ? "" : "s"} ahead</span>
        </label>
      )}
    </div>
  );
  return (
    <>
      <Panel T={T} title="Notifications">
        <div style={{ padding: "6px 0" }}>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={!!settings.enabled} onChange={(e) => save({ enabled: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 13.5, color: T.text, fontWeight: 700 }}>Turn on notifications</div>
              <div style={{ fontSize: 12, color: T.textMuted }}>Hestia will check every 4 hours and pop up a desktop toast when things need your attention.</div>
            </div>
          </label>
        </div>
        <div style={{ padding: "6px 0" }}>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={!!settings.runInBackground} onChange={(e) => save({ runInBackground: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 13.5, color: T.text, fontWeight: 700 }}>Keep Hestia running in the background when you close the window</div>
              <div style={{ fontSize: 12, color: T.textMuted }}>Closing the window hides it to the system tray. To fully quit, right-click the tray icon and choose Quit.</div>
            </div>
          </label>
        </div>
        <div style={{ padding: "6px 0" }}>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={!!settings.autoStart} onChange={(e) => save({ autoStart: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 13.5, color: T.text, fontWeight: 700 }}>Launch Hestia when Windows starts</div>
              <div style={{ fontSize: 12, color: T.textMuted }}>Hestia opens minimized to the tray so notifications work without you having to remember to launch it.</div>
            </div>
          </label>
        </div>
        {busy && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>Saving…</div>}
      </Panel>

      <Panel T={T} title="What to notify about">
        {cat("renewalsSoon", "Membership renewals coming up", "Alerts for members whose renewal date is approaching.", true)}
        {cat("renewalsOverdue", "Memberships past their renewal date", "Alerts for lapsed members whose renewal date has passed.", false)}
        {cat("grantDeadlines", "Grant deadlines and report dates", "Report-due dates and any checklist item with a due date.", true)}
        {cat("documentsExpiring", "Documents at or near their expiry / review date", "From the Document Center's expiry field.", true)}
        {cat("tasksDue", "Tasks due soon", "Any open task with a due date approaching.", true)}
        {cat("donationsAckNeeded", "Donations awaiting a thank-you letter", "One reminder while there are unacknowledged donations.", false)}
        {cat("committeeReminders", "Committee meeting reminders", "Desktop alerts and email reminders configured on each committee.", false)}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
          <button onClick={runNow} style={btn(T, "secondary", "sm")}>Check now</button>
          {msg && <span style={{ fontSize: 12, color: T.textMuted }}>{msg}</span>}
        </div>
      </Panel>

      <Panel T={T} title="How this works">
        <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.65, margin: "0 0 8px" }}>Hestia checks for these once shortly after startup and then every 4 hours. Each alert appears as a Windows desktop notification and in the bell menu at the top of the app.</p>
        <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.65, margin: "0 0 8px" }}>The bell menu lets you snooze an alert for a day or a week (it comes back after the snooze), or dismiss it (it stays dismissed for this particular item — the same date/task won't nag again, but a new one will).</p>
        <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.65, margin: 0 }}>Nothing is sent anywhere — all the tracking happens on this computer.</p>
      </Panel>
    </>
  );
}



// ── edit membership levels and dues ──
function LevelsEditor({ T, levels, setLevels }) {
  const edit = (i, patch) => setLevels(levels.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  const add = () => setLevels([...levels, { name: "New level", dues: 0, term: "1 year" }]);
  const remove = (i) => setLevels(levels.filter((_, idx) => idx !== i));
  return (
    <>
      <Panel T={T} title="Membership levels" head={<button onClick={add} style={btn(T, "primary", "sm")}>+ Add level</button>}>
        <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.55 }}>Set the levels your society offers and the dues for each. Changes apply the next time you record or renew a membership.</p>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead><tr>{["Level name", "Dues", "Term", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>
            {levels.map((l, i) => (
              <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={{ padding: "8px 10px" }}><input value={l.name} onChange={(e) => edit(i, { name: e.target.value })} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text, outline: "none" }} /></td>
                <td style={{ padding: "8px 10px", width: 130 }}><span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><span style={{ color: T.textDim }}>$</span><input type="number" value={l.dues} onChange={(e) => edit(i, { dues: Number(e.target.value) })} style={{ width: 90, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text, outline: "none" }} /></span></td>
                <td style={{ padding: "8px 10px", width: 150 }}>
                  <select value={l.term} onChange={(e) => edit(i, { term: e.target.value })} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text }}>
                    <option value="1 year">1 year</option><option value="2 years">2 years</option><option value="lifetime">lifetime</option>
                  </select>
                </td>
                <td style={{ padding: "8px 10px", width: 80 }}><button onClick={() => remove(i)} style={{ ...linkBtn(T), color: T.red }}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <p style={tiny(T)}>Removing a level does not change members already on it; they keep their current level until you renew them onto a different one.</p>
    </>
  );
}


function DataIO({ T, contacts, setContacts, saveContact, stock, setStock, inventory, contactTags, setContactTags }) {
  const [importer, setImporter] = useState(null); // 'members' | 'contacts' | 'catalog'
  const [kindId, setKindId] = useState("contacts");
  const members = contacts.filter((c) => c.level);

  // planned gift / volunteer check fields flattened into columns for export
  const flat = (c) => ({ ...c, plannedStatus: c.planned && c.planned.status || "", plannedType: c.planned && c.planned.type || "", legacySociety: c.planned && c.planned.legacySociety ? "yes" : "", giftMembershipFrom: c.giftedBy && c.giftedBy.name || "", bgCheckDate: c.vol && c.vol.bgCheckDate || "", bgCheckExpires: c.vol && c.vol.bgCheckExpires || "" });
  const exportContacts = () => downloadText("hestia-contacts.csv", toCSV(contacts.map(flat), ["prefix", "first", "preferred", "last", "suffix", "org", "type", "email", "altEmail", "cell", "work", "landline", "addr1", "addr2", "city", "state", "zip", "addressBad", "deceased", "tags", "level", "status", "joined", "renews", "commPref", "emailOptOut", "notes", "duesOverride", "plannedStatus", "plannedType", "legacySociety", "giftMembershipFrom", "bgCheckDate", "bgCheckExpires"]));
  const exportMembers = () => downloadText("hestia-memberships.csv", toCSV(members.map(flat), ["prefix", "first", "preferred", "last", "suffix", "org", "type", "email", "altEmail", "cell", "work", "landline", "level", "status", "joined", "renews", "addr1", "addr2", "city", "state", "zip", "addressBad", "deceased", "tags", "commPref", "emailOptOut", "notes", "duesOverride", "giftMembershipFrom"]));
  const exportCatalog = () => downloadText("hestia-catalog.csv", toCSV(stock, ["code", "name", "cat", "price", "stock"]));
  const exportInventory = () => downloadText("hestia-inventory.csv", toCSV(inventory || [], ["name", "cat", "location", "qty", "value", "acquired", "source", "vendor", "receipt", "notes"]));

  if (importer === "catalog") return <CatalogImport T={T} stock={stock} setStock={setStock} done={() => setImporter(null)} />;
  if (importer === "members" || importer === "contacts")
    return <CSVImport T={T} mode={importer} contacts={contacts} contactTags={contactTags} setContactTags={setContactTags} saveContact={(c) => setContacts((prev) => prev.some((x) => x.id === c.id) ? prev.map((x) => x.id === c.id ? c : x) : [...prev, c])} done={() => setImporter(null)} />;

  const kinds = [
    { id: "contacts", icon: "🗂️", title: "Contacts", desc: "Bring your full contact list in from a spreadsheet or another system, or export everyone for backup or a mail house.", canImport: true, onImport: () => setImporter("contacts"), onExport: exportContacts, note: "Import flags possible duplicates for your review and never merges automatically." },
    { id: "members", icon: "🎟️", title: "Memberships", desc: "Import members with their level and join date, or export the current membership list.", canImport: true, onImport: () => setImporter("members"), onExport: exportMembers, note: "Imported people are tagged as members. Duplicates are flagged, never merged." },
    { id: "catalog", icon: "🧾", title: "Shop catalog", desc: "Import products and stock counts, or export your catalog with current inventory.", canImport: true, onImport: () => setImporter("catalog"), onExport: exportCatalog, note: "Columns: code, name, category, price, stock. The same shape imports cleanly." },
    { id: "inventory", icon: "📦", title: "Supplies and Equipment", desc: "Export the society's owned-asset inventory for insurance, audits, or grant reporting. Add items with photos under Supplies and Equipment.", canImport: false, onExport: exportInventory, note: "Photos and receipts stay in Hestia; the CSV holds the item details and quantities." },
  ];
  const k = kinds.find((x) => x.id === kindId) || kinds[0];

  return (
    <>
      <div style={{ display: "flex", gap: 12, marginBottom: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div style={{ width: 260 }}>
          <Select T={T} label="What to import or export" value={k.title} onChange={(title) => { const found = kinds.find((x) => x.title === title); if (found) setKindId(found.id); }} options={kinds.map((x) => x.title)} />
        </div>
      </div>
      <Panel T={T} title={<span style={{ display: "flex", alignItems: "center", gap: 9 }}><span style={{ fontSize: 20 }}>{k.icon}</span>{k.title}</span>}>
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>{k.desc}</p>
        <div style={{ display: "flex", gap: 9 }}>
          {k.canImport && <button onClick={k.onImport} style={{ ...btn(T, "secondary"), flex: 1 }}>Import CSV</button>}
          <button onClick={k.onExport} style={{ ...btn(T), flex: k.canImport ? 1 : "0 0 auto" }}>Export CSV</button>
        </div>
        <p style={tiny(T)}>{k.note}</p>
      </Panel>
      <Panel T={T} title="About these files">
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>Exports here are plain CSV you can open in any spreadsheet: contacts, memberships, catalog, and inventory. Donations, payments, and everything else Hestia holds aren't part of a CSV export — use Settings → Backup & Restore for a complete copy of everything, including those.</p>
      </Panel>
    </>
  );
}



// ── where the data file lives (this computer, or a shared folder) ──
function DataLocationPanel({ T }) {
  const [loc, setLoc] = useState(null);
  const refresh = React.useCallback(async () => { try { setLoc(await window.hestia.getDataLocation()); } catch {} }, []);
  React.useEffect(() => { refresh(); }, [refresh]);
  const switchTo = async () => {
    const r = await window.hestia.chooseDataFolder();
    if (!r || !r.ok) return;
    let mode;
    if (r.existing) {
      const ok = await appConfirm(`That folder already has Hestia data${r.existing.contacts != null ? ` (${r.existing.contacts} contacts, last saved ${new Date(r.existing.modified).toLocaleString()})` : ""}.\n\nSwitch THIS computer to use that data? What’s on this computer now is left untouched as a fallback, but Hestia will stop showing it.`);
      if (!ok) return; mode = "use";
    } else {
      const ok = await appConfirm(`Copy this computer’s Hestia data into:\n${r.dir}\n\nand use it from there from now on? Other computers can then point at the same folder.\n\nOnly one computer can make changes at a time — if Hestia is already open somewhere else, the next one opens read-only until the first is closed.`);
      if (!ok) return; mode = "copy";
    }
    if (GET_SNAPSHOT && window.hestia.saveSync) await window.hestia.saveSync(GET_SNAPSHOT()); // flush first
    const res = await window.hestia.setDataFolder(r.dir, mode);
    if (!res || !res.ok) { appAlert("Couldn’t switch: " + ((res && res.error) || "unknown error")); return; }
    window.location.reload();
  };
  const backHome = async () => {
    const ok = await appConfirm("Stop using the shared folder and go back to the data stored on this computer?\n\nThe shared data is not deleted. Changes made in the shared folder since you switched will NOT be on this computer’s copy — make a backup first if you need them.");
    if (!ok) return;
    if (GET_SNAPSHOT && window.hestia.saveSync) await window.hestia.saveSync(GET_SNAPSHOT());
    const res = await window.hestia.setDataFolder(null, "use");
    if (res && res.ok) window.location.reload(); else appAlert("Couldn’t switch back: " + ((res && res.error) || "unknown error"));
  };
  if (!loc) return null;
  return (
    <Panel T={T} title="Where your data lives" head={<span style={{ fontSize: 22 }}>🗂️</span>}>
      <div style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55 }}>
        {loc.shared ? <>This computer uses a <strong style={{ color: T.text }}>shared data folder</strong>:</> : <>Data is stored on <strong style={{ color: T.text }}>this computer</strong>:</>}
        <div style={{ fontFamily: "monospace", fontSize: 12, color: T.text, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, padding: "6px 9px", margin: "6px 0 10px", wordBreak: "break-all" }}>{loc.dir}</div>
      </div>
      <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.55, margin: "0 0 10px" }}>To use Hestia on two computers (front desk and office), put the data in a folder both can reach — a network share works best. Only one computer can make changes at a time; the other opens read-only and says who has it open. Documents are stored separately: set a shared folder for them too in Document Center.</p>
      <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
        <button onClick={switchTo} style={btn(T, "secondary")}>{loc.shared ? "Use a different folder…" : "Move data to a shared folder…"}</button>
        {loc.shared && <button onClick={backHome} style={btn(T, "secondary")}>Go back to this computer’s copy</button>}
      </div>
      <p style={tiny(T)}>With OneDrive or Google Drive, close Hestia on one computer and let the folder finish syncing before opening it on the other — those services can’t lock files across computers the way a network share can.</p>
    </Panel>
  );
}

// ── optional password to open Hestia ──
function AppLockPanel({ T }) {
  const [enabled, setEnabled] = useState(false);
  const [cur, setCur] = useState(""); const [nw, setNw] = useState(""); const [nw2, setNw2] = useState("");
  const [msg, setMsg] = useState("");
  const refresh = React.useCallback(async () => { try { const r = await window.hestia.appLockStatus(); setEnabled(!!(r && r.enabled)); } catch {} }, []);
  React.useEffect(() => { refresh(); }, [refresh]);
  const save = async (turnOff) => {
    setMsg("");
    if (!turnOff) {
      if (nw.length < 6) { setMsg("Use at least 6 characters."); return; }
      if (nw !== nw2) { setMsg("The two new passwords don’t match."); return; }
    }
    const r = await window.hestia.appLockSet(cur, turnOff ? "" : nw);
    if (!r || !r.ok) { setMsg((r && r.error) || "Couldn’t save."); return; }
    setCur(""); setNw(""); setNw2(""); await refresh();
    setMsg(turnOff ? "Password removed. Hestia opens without one." : "Saved. Hestia will ask for this password every time it opens, and when you click Lock.");
  };
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none" };
  return (
    <Panel T={T} title="Password to open Hestia" head={<Badge T={T} tone={enabled ? T.green : T.textMuted}>{enabled ? "On" : "Off"}</Badge>}>
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Asks for a password when Hestia starts, so someone at a shared front-desk computer can’t browse donors and giving. Separate from the Password Vault’s own password.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 640 }}>
        {enabled && <div style={{ flex: "1 1 180px" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Current password</label><input type="password" value={cur} onChange={(e) => setCur(e.target.value)} style={fs} /></div>}
        <div style={{ flex: "1 1 180px" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{enabled ? "New password" : "Password"}</label><input type="password" value={nw} onChange={(e) => setNw(e.target.value)} style={fs} /></div>
        <div style={{ flex: "1 1 180px" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Type it again</label><input type="password" value={nw2} onChange={(e) => setNw2(e.target.value)} style={fs} /></div>
      </div>
      <div style={{ display: "flex", gap: 9, marginTop: 12, flexWrap: "wrap" }}>
        <button onClick={() => save(false)} style={btn(T)}>{enabled ? "Change password" : "Turn on"}</button>
        {enabled && <button onClick={() => save(true)} style={btn(T, "secondary")}>Turn off (needs current password)</button>}
      </div>
      {msg && <p style={{ fontSize: 12.5, color: T.textMuted, marginTop: 10 }}>{msg}</p>}
      <p style={tiny(T)}>Forgotten password: it can’t be recovered from inside Hestia. Delete the file app-lock.json from Hestia’s folder in AppData\Roaming (Settings → Backup shows the folder) to remove it — your data is not affected. This screens the app; it doesn’t encrypt the data file, which Windows protects through your user account.</p>
    </Panel>
  );
}

function BackupRestore({ T, contacts, setContacts, stock, setStock, inventory, setInventory, levels, setLevels, donations, setDonations, payments, setPayments, applyFullRestore, cfg, setCfg }) {
  const [preview, setPreview] = useState(null); // parsed backup awaiting confirmation
  const fileRef = React.useRef(null);
  const desktop = typeof window !== "undefined" && window.hestia && window.hestia.isDesktop;

  // Scheduled-backup config (merged in from the old Scheduled Backups tab).
  const c = cfg || { enabled: true, frequency: "daily", keep: 30, lastRun: null };
  const set = (patch) => setCfg && setCfg({ ...c, ...patch });
  const on = c.enabled;

  // Real automatic backups on disk (no fake seed list anymore).
  const [autoBackups, setAutoBackups] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const refresh = React.useCallback(async () => {
    if (desktop && window.hestia.listBackups) { try { setAutoBackups(await window.hestia.listBackups()); } catch {} }
  }, [desktop]);
  React.useEffect(() => { refresh(); }, [refresh]);

  // A manual backup is the SAME object autosave writes — every collection and
  // setting. (Before 0.9.89 it held only contacts, catalog, inventory, levels,
  // donations and payments, so events, grants, volunteer hours, tasks, letters,
  // the activity log and settings were missing from manual backup files.)
  const buildPayload = () => {
    const snap = GET_SNAPSHOT ? GET_SNAPSHOT() : { app: "Hestia", version: 1, data: { contacts, catalog: stock, inventory, levels, donations, payments } };
    return JSON.stringify({ ...snap, created: new Date().toISOString(), note: "Full Hestia backup." });
  };
  const [bstatus, setBstatus] = useState(null);
  const refreshStatus = React.useCallback(async () => { if (desktop && window.hestia.backupStatus) { try { setBstatus(await window.hestia.backupStatus()); } catch {} } }, [desktop]);
  React.useEffect(() => { refreshStatus(); }, [refreshStatus]);
  const chooseOffsite = async () => {
    if (!desktop || !window.hestia.chooseBackupFolder) return;
    const r = await window.hestia.chooseBackupFolder();
    if (r && r.error) { appAlert(r.error); return; }
    if (r && r.ok) { set({ offsiteDir: r.dir }); setMsg("Second backup location set. The next automatic backup will be copied there too."); }
  };

  const makeBackup = async () => {
    const json = buildPayload();
    if (desktop && window.hestia.backup) { const res = await window.hestia.backup(json); if (res && res.ok) setMsg("Backup file saved."); }
    else downloadText(`hestia-backup-${todayISO()}.json`, json, "application/json");
  };
  // On the desktop the save dialog lets you pick a USB drive or cloud folder,
  // and the file is a full .zip (documents + vault included).
  const offsiteCopy = () => {
    if (desktop && window.hestia.backup) { makeBackup(); return; }
    const json = buildPayload();
    downloadText(`hestia-offsite-${todayISO()}.json`, json, "application/json");
  };
  const backupNow = async () => {
    if (!desktop) { setMsg("Automatic backups run in the installed desktop app."); return; }
    setBusy(true); setMsg("");
    try {
      const res = await window.hestia.autoBackupNow(Number(c.keep) || 30, c.offsiteDir || null);
      if (res.ok) {
        set({ lastRun: new Date(res.time).toISOString() });
        setMsg(res.offsite ? (res.offsite.ok ? "Backup saved here and copied to your second location." : "Backup saved on this computer, but the copy to your second location failed: " + res.offsite.error) : "Backup saved.");
        await refresh(); await refreshStatus();
      }
      else setMsg("Could not back up: " + (res.error || "unknown error"));
    } finally { setBusy(false); }
  };
  const restoreOne = async (name) => {
    if (!desktop || !await appConfirm("Restore from this backup? It replaces everything currently in Hestia.")) return;
    const res = await window.hestia.restoreAutoBackup(name);
    if (res.ok && res.data && applyFullRestore) { applyFullRestore(res.data); setMsg(res.vaultRestored ? "Restored, including the password vault." : "Restored."); }
    else setMsg("Could not restore that backup.");
  };
  const clearAll = async () => {
    if (!desktop) { setMsg("Backups live in the installed desktop app."); return; }
    if (!await appConfirm(`Delete all ${autoBackups.length} automatic backup file(s)? This can't be undone. Your current data is not affected.`)) return;
    setBusy(true); setMsg("");
    try {
      if (window.hestia.clearBackups) { const res = await window.hestia.clearBackups(); if (res && res.ok) setMsg(`Removed ${res.removed != null ? res.removed : ""} backup(s).`); }
      else { for (const b of autoBackups) { if (window.hestia.deleteBackup) await window.hestia.deleteBackup(b.name); } setMsg("Backups cleared."); }
      await refresh();
    } finally { setBusy(false); }
  };
  const fmtWhen = (ms) => new Date(ms).toLocaleString();

  const countsOf = (d) => {
    const n = (k) => (Array.isArray(d[k]) ? d[k].length : 0);
    const out = {
      contacts: n("contacts"), donations: n("donations"), payments: n("payments"), levels: n("levels"),
      events: n("events"), grants: n("grants"), tasks: n("tasks"), "volunteer hours": n("volHours"),
      "shop items": n("catalog"), "supplies & equipment": n("inventory"), "letter templates": n("letterTemplates"),
      "visitor log days": n("visitorLog"), "research requests": n("researchRequests"), deposits: n("deposits"), appeals: n("appeals"),
      "recently deleted": n("deletedBin"),
    };
    // older/partial backups simply show 0 for what they don't contain
    return out;
  };
  const onFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { const parsed = JSON.parse(String(reader.result)); const d = parsed.data || parsed; setPreview({ created: parsed.created, counts: countsOf(d), data: d }); }
      catch { appAlert("That file isn't a valid Hestia backup."); }
    };
    reader.readAsText(f); e.target.value = "";
  };
  // On desktop, use the main-process restore dialog, which handles both .zip
  // bundles (hestia-data.json inside) and legacy .json backups.
  const chooseBackup = async () => {
    if (desktop && window.hestia.restore) {
      const res = await window.hestia.restore();
      if (res && res.error) { appAlert("Couldn't read that backup: " + res.error); return; }
      if (!res || !res.ok) return;
      // The password vault (and document files, if this is a .zip) restore to
      // disk as soon as the file is opened — same as documents have always
      // worked here. Only contacts/donations/etc. wait for the confirm step
      // below, since those replace what's currently on screen live.
      if (res.vaultRestored) {
        appAlert("Password vault restored from this backup.");
      }
      if (res.data) {
        const parsed = res.data; const d = parsed.data || parsed;
        setPreview({ created: parsed.created, counts: countsOf(d), data: d });
      } else if (!res.vaultRestored) {
        appAlert("That backup didn't contain any restorable data.");
      }
      return;
    }
    fileRef.current && fileRef.current.click();
  };
  const applyPreview = () => { const d = preview.data; if (applyFullRestore) applyFullRestore(d); setPreview(null); };

  const toggle = (
    <button onClick={() => set({ enabled: !on })} style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", cursor: "pointer" }}>
      <span style={{ width: 40, height: 22, borderRadius: 99, background: on ? T.green : T.surfaceAlt, border: `1px solid ${T.border}`, position: "relative", transition: "all .15s" }}>
        <span style={{ position: "absolute", top: 2, left: on ? 20 : 2, width: 16, height: 16, borderRadius: "50%", background: "#fff", transition: "all .15s" }} />
      </span>
      <span style={{ fontSize: 13, fontWeight: 700, color: on ? T.green : T.textMuted }}>{on ? "On" : "Off"}</span>
    </button>
  );

  return (
    <>
      <div className="two-col" style={two}>
        <Panel T={T} title="Back up now" head={<span style={{ fontSize: 22 }}>💾</span>}>
          <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Save everything Hestia holds — contacts, memberships, donations, payments, catalog, inventory, documents, and your password vault — to a single file.</p>
          <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
            <button onClick={makeBackup} style={btn(T)}>Create backup file</button>
            <button onClick={offsiteCopy} style={btn(T, "secondary")}>Save off-site copy</button>
          </div>
          <p style={tiny(T)}>An off-site copy downloads a file you can move to a USB drive, an external disk, or a cloud folder (Google Drive, Dropbox). Keeping a copy off this computer protects you if the hard drive fails.</p>
        </Panel>
        <Panel T={T} title="Restore from backup" head={<span style={{ fontSize: 22 }}>↩️</span>}>
          <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Load a backup file. Hestia shows you what's inside before changing anything, so you can confirm it's the right file.</p>
          <button onClick={chooseBackup} style={btn(T, "secondary")}>Choose backup file…</button>
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} style={{ display: "none" }} />
          <p style={tiny(T)}>Nothing is replaced until you review the preview and confirm.</p>
        </Panel>
      </div>

      <Panel T={T} title="Automatic backups" head={toggle}>
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 16px" }}>Hestia saves a backup automatically on the schedule you set, so a current copy always exists without anyone remembering to make one. Backups are kept in Hestia's own folder on this computer.</p>
        <div style={{ display: "flex", gap: 12, marginBottom: 12, opacity: on ? 1 : 0.5, pointerEvents: on ? "auto" : "none" }}>
          <Select T={T} label="How often" value={c.frequency === "weekly" ? "Weekly" : "Daily"} onChange={(v) => set({ frequency: v === "Weekly" ? "weekly" : "daily" })} options={["Daily", "Weekly"]} />
          <Field T={T} label="Keep last (backups)" value={String(c.keep)} onChange={(v) => set({ keep: Number(v) || 1 })} type="number" />
        </div>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <button onClick={backupNow} disabled={busy} style={btn(T)}>{busy ? "Backing up…" : "Back up now"}</button>
          {desktop && window.hestia.openBackupFolder && <button onClick={() => window.hestia.openBackupFolder()} style={btn(T, "secondary")}>Open backup folder</button>}
          {desktop && autoBackups.length > 0 && <button onClick={clearAll} disabled={busy} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red }}>Clear all backups</button>}
        </div>
        <div style={{ marginTop: 14, padding: "12px 14px", background: T.surfaceAlt, border: `1px solid ${c.offsiteDir ? (bstatus && bstatus.lastOffsite && !bstatus.lastOffsite.ok ? T.orange : T.green) : T.orange}`, borderRadius: T.radiusMd }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 4 }}>Second copy, off this hard drive</div>
          {c.offsiteDir ? (
            <>
              <div style={{ fontSize: 12.5, color: T.textMuted, wordBreak: "break-all" }}>Each automatic backup is also copied to <strong style={{ color: T.text }}>{c.offsiteDir}</strong></div>
              {bstatus && bstatus.lastOffsite && !bstatus.lastOffsite.ok && <div style={{ fontSize: 12.5, color: T.orange, marginTop: 4 }}>Last copy failed ({fmtWhen(bstatus.lastOffsite.time)}): {bstatus.lastOffsite.error}</div>}
              {bstatus && bstatus.lastOffsiteOk && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>Last successful copy: {fmtWhen(new Date(bstatus.lastOffsiteOk).getTime())}</div>}
              <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                <button onClick={chooseOffsite} style={linkBtn(T)}>Change folder</button>
                <button onClick={() => set({ offsiteDir: "" })} style={{ ...linkBtn(T), color: T.textMuted }}>Stop copying</button>
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>Right now every automatic backup sits on the same hard drive as your data. If that drive fails or the computer is lost, the backups go with it. Pick a USB drive, external disk, OneDrive/Google Drive folder, or network folder and Hestia will copy each backup there too.</div>
              {desktop && <button onClick={chooseOffsite} style={{ ...btn(T, "secondary", "sm"), marginTop: 8 }}>Choose a second backup folder…</button>}
            </>
          )}
        </div>
        {msg && <p style={{ fontSize: 12.5, color: T.textMuted, marginTop: 10 }}>{msg}</p>}
        <p style={tiny(T)}>Older backups beyond the number you keep are removed automatically. The schedule runs while Hestia is open; it checks hourly and on launch, and catches up if a backup was missed.</p>
      </Panel>

      {desktop && <DataLocationPanel T={T} />}
      {desktop && <AppLockPanel T={T} />}

      <Panel T={T} title="Recent automatic backups">
        {!desktop ? (
          <div style={{ fontSize: 13.5, color: T.textMuted }}>Automatic backups run in the installed desktop app.</div>
        ) : autoBackups.length === 0 ? (
          <div style={{ fontSize: 13.5, color: T.textMuted }}>No automatic backups yet. They'll appear here once the schedule runs, or use "Back up now."</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["When", "File", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {autoBackups.map((b) => (
                <tr key={b.name} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{fmtWhen(b.time)}</Td><Td T={T}>{b.name}</Td>
                  <Td T={T}><button onClick={() => restoreOne(b.name)} style={linkBtn(T)}>Restore</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {on && c.lastRun && <p style={tiny(T)}>Last automatic backup: {fmtWhen(new Date(c.lastRun).getTime())}.</p>}
      </Panel>

      {preview && (
        <div onClick={() => setPreview(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px", overflow: "auto" }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>Review this backup</div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px" }}>{preview.created ? `Created ${new Date(preview.created).toLocaleString()}` : "Backup file"}</p>
            <div style={{ background: T.surfaceAlt, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 16 }}>
              {Object.entries(preview.counts).map(([k, v]) => (
                <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13 }}>
                  <span style={{ color: T.textMuted, textTransform: "capitalize" }}>{k}</span><strong style={{ color: T.text }}>{v}</strong>
                </div>
              ))}
            </div>
            <p style={{ fontSize: 13, color: T.red, lineHeight: 1.55, margin: "0 0 18px", fontWeight: 500 }}>Restoring replaces everything currently in Hestia with the contents above. This cannot be undone.</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setPreview(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={applyPreview} style={{ ...btn(T), background: T.red, border: `1px solid ${T.red}` }}>Replace and restore</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ════════════════════════════════════════════════════════════════════
// Team & Task management (merged from Ponos), rebuilt in Hestia's idiom
// ════════════════════════════════════════════════════════════════════







