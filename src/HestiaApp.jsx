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




// ════ CONTACTS (list / detail / edit / CSV import) ════
// per-contact letter: pick a saved template (or write a one-off), preview merged, print
function ContactLetter({ T, contact, contacts, templates, logoHTML, orgInfo, levels, onClose }) {
  const [templateId, setTemplateId] = React.useState(templates[0]?.id || "custom");
  const picked = templates.find((t) => t.id === templateId);
  const [body, setBody] = React.useState(picked ? picked.body : "");
  React.useEffect(() => { const p = templates.find((t) => t.id === templateId); setBody(p ? p.body : body); /* eslint-disable-next-line */ }, [templateId]);
  const merged = mergeLetter(body, contact, { orgInfo, levels: (levels && levels.length ? levels : LEVELS), contacts });
  const printLetter = () => printHTML(`Letter, ${fullName(contact)}`, `
    ${logoHTML || ""}
    ${letterBodyHTML(merged)}
    <p style="font-size:12px;color:#64748b;margin-top:18px">${fullName(contact)}${contact.addr1 ? ` · ${contact.addr1}${contact.addr2 ? ", " + contact.addr2 : ""}, ${contact.city}, ${contact.state} ${contact.zip}` : ""}</p>`);
  return (
    <Page T={T} title={`Letter to ${fullName(contact)}`} sub="Pick a template or write a one-off. Fields fill in for this contact. Then print." back={onClose}>
      <Panel T={T}>
        <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Template</label>
        <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "11px 13px", fontSize: 13.5, color: T.text, marginBottom: 14 }}>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          <option value="custom">Write a one-off letter…</option>
        </select>
        <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Letter body</label>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} placeholder="Dear {first_name}, ..."
          style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
        <p style={tiny(T)}>Editing here only affects this one letter. To change a saved template, use Settings → Letter Templates.</p>
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, marginBottom: 6 }}>Preview for {fullName(contact)}:</div>
          <div style={{ background: "#fff", color: "#1e293b", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "16px 18px", fontSize: 13.5, lineHeight: 1.7, minHeight: 60 }}
            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(merged ? letterBodyHTML(merged) : '<span style="color:#94a3b8">Your letter will appear here.</span>') }} />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={printLetter} disabled={!body.trim()} style={{ ...btn(T), opacity: body.trim() ? 1 : 0.5 }}>Print letter</button>
        </div>
      </Panel>
    </Page>
  );
}


// ── manage the user's contact lists/tags: add, rename (updates all contacts), remove (strips from contacts) ──
function ManageContactLists({ T, contactTags, setContactTags, contacts, setContacts, onBack }) {
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState(null); // { i, draft }
  const tags = contactTags || [];
  const countFor = (t) => (contacts || []).filter((c) => (c.tags || []).includes(t)).length;
  const add = () => {
    const n = newName.trim();
    if (!n) return;
    if (tags.some((t) => t.toLowerCase() === n.toLowerCase())) { appAlert(`"${n}" already exists.`); return; }
    setContactTags([...tags, n]); setNewName("");
  };
  const rename = (i) => setRenaming({ i, draft: tags[i] });
  const commitRename = () => {
    if (!renaming) return;
    const { i } = renaming;
    const old = tags[i];
    const n = (renaming.draft || "").trim();
    if (!n || n === old) { setRenaming(null); return; }
    if (tags.some((t, k) => k !== i && t.toLowerCase() === n.toLowerCase())) { appAlert(`"${n}" already exists.`); return; }
    setContactTags(tags.map((t, k) => k === i ? n : t));
    // update the tag on every contact that has it
    setContacts((prev) => prev.map((c) => (c.tags || []).includes(old) ? { ...c, tags: c.tags.map((x) => x === old ? n : x) } : c));
    setRenaming(null);
  };
  const remove = (i) => {
    const t = tags[i]; const n = countFor(t);
    appConfirm(`Remove the "${t}" list?${n ? ` It will be removed from ${n} contact${n === 1 ? "" : "s"}.` : ""} This doesn't delete any contacts.`).then((ok) => {
      if (!ok) return;
      setContactTags(tags.filter((_, k) => k !== i));
      setContacts((prev) => prev.map((c) => (c.tags || []).includes(t) ? { ...c, tags: c.tags.filter((x) => x !== t) } : c));
    });
  };
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "9px 11px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  return (
    <Page T={T} help={HELP.contactlists} title="Manage contact lists" sub="Lists are tags you can assign to contacts — Members, Donors, a newsletter list, a board, a holiday-card list, anything. A contact can be on several. Filter the Contacts page by any of them." back={onBack}>
      <Panel T={T} title="Add a list">
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="e.g. Newsletter, Board, Holiday cards" style={{ ...inp, flex: 1, minWidth: 200 }} />
          <button onClick={add} style={btn(T)}>+ Add list</button>
        </div>
      </Panel>
      <Panel T={T} title="Your lists">
        {tags.length === 0 ? (
          <div style={{ textAlign: "center", padding: "24px", color: T.textMuted }}><div style={{ fontSize: 13.5 }}>No lists yet. Add one above.</div></div>
        ) : tags.map((t, i) => (
          <div key={t} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{t}</div>
              <div style={muted2(T)}>{countFor(t)} contact{countFor(t) === 1 ? "" : "s"}</div>
            </div>
            <button onClick={() => rename(i)} style={btn(T, "secondary", "sm")}>Rename</button>
            <button onClick={() => remove(i)} style={{ ...btn(T, "secondary", "sm"), color: T.red }}>Remove</button>
          </div>
        ))}
      </Panel>
      <p style={tiny(T)}>Looking to fix phone formatting or merge duplicates? Use “Clean up contacts” on the Contacts page.</p>
      {renaming && (
        <div onClick={() => setRenaming(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "80px 20px", overflow: "auto" }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 14 }}>Rename list</div>
            <label style={lblS(T)}>New name for “{tags[renaming.i]}”</label>
            <input value={renaming.draft} autoFocus onChange={(e) => setRenaming({ ...renaming, draft: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") setRenaming(null); }} style={{ ...inp, width: "100%" }} />
            <p style={{ ...tiny(T), marginTop: 8 }}>This updates the list on every contact that has it.</p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
              <button onClick={() => setRenaming(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={commitRename} style={btn(T)}>Rename</button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}

// ── side-by-side duplicate resolver: pick a master, choose each field, or delete the duplicate ──
function DuplicateCompare({ T, pair, onCommit, onDelete, onCancel }) {
  // fields we let the user resolve, in display order
  const FIELDS = [
    { k: "first", label: "First name" }, { k: "last", label: "Last name" }, { k: "org", label: "Organization" },
    { k: "type", label: "Type" }, { k: "email", label: "Email" }, { k: "altEmail", label: "Alternate email" }, { k: "cell", label: "Cell phone" },
    { k: "work", label: "Work phone" }, { k: "landline", label: "Landline" },
    { k: "addr1", label: "Address 1" }, { k: "addr2", label: "Address 2" }, { k: "city", label: "City" },
    { k: "state", label: "State" }, { k: "zip", label: "ZIP" }, { k: "level", label: "Membership level" },
    { k: "status", label: "Status" }, { k: "joined", label: "Member since" }, { k: "renews", label: "Renews on" },
    { k: "commPref", label: "Contact preference" }, { k: "notes", label: "Notes" },
  ];
  const [masterId, setMasterId] = useState(pair.a.id); // which record is the master
  const master = masterId === pair.a.id ? pair.a : pair.b;
  const other = masterId === pair.a.id ? pair.b : pair.a;
  // chosen value per field; default to master's value, falling back to other's if master is blank
  const initVals = () => { const v = {}; FIELDS.forEach((f) => { v[f.k] = (master[f.k] || other[f.k] || ""); }); return v; };
  const [vals, setVals] = useState(initVals);
  // when master switches, re-seed defaults
  React.useEffect(() => { setVals(initVals()); /* eslint-disable-next-line */ }, [masterId]);

  const set = (k, val) => setVals((p) => ({ ...p, [k]: val }));
  const cell = (c, f) => {
    const val = c[f.k]; const empty = val === undefined || val === null || val === "";
    const chosen = vals[f.k] === val && !empty;
    return (
      <button onClick={() => !empty && set(f.k, val)} disabled={empty} title={empty ? "" : "Use this value"}
        style={{ flex: 1, minWidth: 0, textAlign: "left", border: `1px solid ${chosen ? T.accent : T.border}`, background: chosen ? T.accentSoft : T.surfaceAlt, color: empty ? T.textDim : T.text, borderRadius: T.radiusSm, padding: "7px 9px", fontSize: 12.5, cursor: empty ? "default" : "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {empty ? "—" : String(val)}
      </button>
    );
  };

  // build the resolved record: master as base, overwrite with chosen field values, union the list fields
  const doMerge = () => {
    const resolved = { ...master };
    FIELDS.forEach((f) => { resolved[f.k] = vals[f.k]; });
    ["cell", "work", "landline"].forEach((k) => { resolved[k] = fmtPhone(resolved[k]); });
    resolved.tags = Array.from(new Set([...(master.tags || []), ...(other.tags || [])]));
    resolved.attachments = [...(master.attachments || []), ...(other.attachments || [])];
    resolved.family = Array.from(new Set([...(master.family || []), ...(other.family || [])])).filter((fid) => fid !== other.id && fid !== master.id);
    // Flags and name extras aren't in the pick-a-value list above; a flag set on
    // EITHER record must survive (deceased/bad address/opt-out are never
    // accidentally cleared by a merge), and title/nickname/suffix fall back to
    // the duplicate's when the master has none.
    ["deceased", "addressBad", "emailOptOut"].forEach((k) => { resolved[k] = !!(master[k] || other[k]); });
    ["prefix", "preferred", "suffix"].forEach((k) => { if (!(resolved[k] || "").trim() && (other[k] || "").trim()) resolved[k] = other[k]; });
    if (!resolved.vol && other.vol) resolved.vol = other.vol;
    // 0.9.89 fields: keep whichever record has them (master wins when both do)
    if (!hasDuesOverride(resolved) && hasDuesOverride(other)) resolved.duesOverride = other.duesOverride;
    if (!(resolved.planned && resolved.planned.status) && other.planned && other.planned.status) resolved.planned = other.planned;
    if (!resolved.giftedBy && other.giftedBy) resolved.giftedBy = other.giftedBy;
    if (!resolved.spouseId && other.spouseId && other.spouseId !== master.id) resolved.spouseId = other.spouseId;
    // the person's own organization links: union, never drop the duplicate's
    { const seen = new Set(); resolved.orgLinks = [...(master.orgLinks || []), ...(other.orgLinks || [])].filter((l) => l && l.contactId && l.contactId !== master.id && l.contactId !== other.id && !seen.has(l.contactId) && seen.add(l.contactId)); if (!resolved.orgLinks.length) delete resolved.orgLinks; }
    // Preserve per-contact histories/links from BOTH records (master wins on conflicts)
    if (master.commLog || other.commLog) resolved.commLog = [...(master.commLog || []), ...(other.commLog || [])];
    if (!resolved.orgLink && other.orgLink) resolved.orgLink = other.orgLink;
    if (master.customData || other.customData) resolved.customData = { ...(other.customData || {}), ...(master.customData || {}) };
    resolved.id = master.id;
    onCommit(resolved, master.id, other.id);
  };
  const askDelete = () => { appConfirm(`Delete "${fullName(other)}" and keep "${fullName(master)}" as-is? This does not merge any information.`).then((ok) => { if (ok) onDelete(other.id); }); };

  const colHead = (c, isMaster) => (
    <div style={{ flex: 1, minWidth: 0 }}>
      <button onClick={() => setMasterId(c.id)} style={{ width: "100%", textAlign: "left", border: `1px solid ${isMaster ? T.accent : T.border}`, background: isMaster ? T.accentSoft : T.surface, borderRadius: T.radiusMd, padding: "10px 12px", cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 2 }}>
          <span style={{ width: 14, height: 14, borderRadius: "50%", border: `2px solid ${isMaster ? T.accent : T.borderMid}`, background: isMaster ? T.accent : "transparent", flexShrink: 0 }} />
          <span style={{ fontWeight: 800, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(c) || "Unnamed"}</span>
          {isMaster && <Badge T={T} tone={T.accent}>master</Badge>}
        </div>
        <div style={{ ...muted2(T), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.email || "no email"}{c.tags?.length ? " · " + c.tags.join(", ") : ""}</div>
      </button>
    </div>
  );

  return (
    <Page T={T} help={HELP.cleanup} title="Compare & merge" sub="Two records look like the same person. Pick which one to keep (the master), then for each field choose the master's value, the duplicate's value, or type your own. The Result column is what gets saved." back={onCancel}
      action={<><button onClick={askDelete} style={{ ...btn(T, "secondary"), color: T.red }}>Delete duplicate</button><button onClick={doMerge} style={btn(T)}>Save merged</button></>}>
      <Panel T={T} title="Master record">
        <p style={tiny(T)}>Choose which record is the <strong>master</strong> — it's the one that's kept (its ID, history, and donations stay with it). The other is the <strong>duplicate</strong> and is removed after merging. Click a card to make it the master.</p>
        <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
          {colHead(pair.a, masterId === pair.a.id)}
          {colHead(pair.b, masterId === pair.b.id)}
        </div>
      </Panel>

      <Panel T={T} title="Resolve each field">
        <p style={tiny(T)}>For each field, click the <strong>Master</strong> or <strong>Duplicate</strong> value to use it — or type your own in the <strong>Result</strong> box. The <strong>Result</strong> column is exactly what gets saved to {fullName(master) || "the master"}.</p>
        {/* column legend so the three boxes are never ambiguous */}
        <div style={{ display: "flex", gap: 8, alignItems: "stretch", padding: "8px 0", borderBottom: `2px solid ${T.border}`, position: "sticky", top: 0, background: T.surface, zIndex: 1 }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: 800, color: T.accent, textTransform: "uppercase", letterSpacing: 0.4 }}>
            Master<div style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: T.textMuted, fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(master) || "—"} (kept)</div>
          </div>
          <div style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.4 }}>
            Duplicate<div style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: T.textMuted, fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(other) || "—"} (removed)</div>
          </div>
          <div style={{ flex: 1.4, minWidth: 120, fontSize: 11, fontWeight: 800, color: T.green, textTransform: "uppercase", letterSpacing: 0.4 }}>
            ✓ Result<div style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: T.textMuted, fontSize: 11.5 }}>what gets saved</div>
          </div>
        </div>
        {FIELDS.map((f) => {
          const differs = (master[f.k] || "") !== (other[f.k] || "");
          return (
            <div key={f.k} style={{ padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ fontSize: 11.5, color: differs ? T.orange : T.textMuted, fontWeight: 600, marginBottom: 5 }}>{f.label}{differs ? " · differs" : ""}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "stretch", flexWrap: "wrap" }}>
                {cell(master, f)}
                {cell(other, f)}
                <input value={vals[f.k]} onChange={(e) => set(f.k, e.target.value)} placeholder="result"
                  style={{ flex: 1.4, minWidth: 120, border: `2px solid ${T.green}`, borderRadius: T.radiusSm, background: T.greenSoft || T.surface, padding: "7px 9px", fontSize: 12.5, fontWeight: 600, color: T.text, outline: "none", boxSizing: "border-box" }} />
              </div>
            </div>
          );
        })}
        <div style={{ marginTop: 12, fontSize: 12, color: T.textMuted }}>
          Tags, attachments, and family links from both records are combined automatically into the master.
        </div>
      </Panel>
    </Page>
  );
}

// ── Contact cleanup hub: flag non-standard fields, normalize, and find duplicates ──
function ContactCleanup({ T, contacts, setContacts, dupePairs, tab, setTab, onCompare, onEdit, onBack }) {
  const cs = contacts || [];
  // contacts with at least one issue
  const flagged = cs.map((c) => ({ c, issues: contactIssues(c) })).filter((x) => x.issues.length > 0);
  const fixablePhones = cs.filter((c) => ["cell", "work", "landline"].some((k) => phoneNormalizable(c[k]))).length;

  const normalizeAll = () => {
    let changed = 0;
    const next = cs.map((c) => {
      const cell = fmtPhone(c.cell || ""), work = fmtPhone(c.work || ""), landline = fmtPhone(c.landline || "");
      if (cell !== (c.cell || "") || work !== (c.work || "") || landline !== (c.landline || "")) changed++;
      return { ...c, cell, work, landline };
    });
    if (changed === 0) { appAlert("All phone numbers are already in the standard format."); return; }
    setContacts(next);
    appAlert(`Reformatted phone numbers on ${changed} contact${changed === 1 ? "" : "s"}.`);
  };
  // normalize phones on a single contact
  const fixPhones = (c) => setContacts((prev) => prev.map((x) => x.id === c.id ? { ...x, cell: fmtPhone(x.cell || ""), work: fmtPhone(x.work || ""), landline: fmtPhone(x.landline || "") } : x));

  const kindColor = (k) => k === "phone-fixable" ? T.orange : k === "missing" ? T.textMuted : T.red;
  const kindLabel = (iss) => iss.kind === "phone-fixable" ? "non-standard format" : iss.kind === "phone-bad" ? "unrecognized number" : iss.kind === "email-bad" ? "doesn't look valid" : iss.kind === "zip-bad" ? "invalid ZIP" : "missing";

  return (
    <Page T={T} help={HELP.cleanup} title="Contact cleanup" sub="Tidy up your contact data: fix phone formatting, catch fields that look wrong or are missing, and merge duplicates." back={onBack}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <button onClick={() => setTab("flagged")} style={btn(T, tab === "flagged" ? "primary" : "secondary")}>Flagged fields ({flagged.length})</button>
        <button onClick={() => setTab("dupes")} style={btn(T, tab === "dupes" ? "primary" : "secondary")}>Duplicates ({dupePairs.length})</button>
      </div>

      {tab === "flagged" && (
        <>
          <Panel T={T} title="Phone numbers">
            <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Reformat every contact's phone to the standard <strong>(409) 555-0142</strong> style in one click. {fixablePhones > 0 ? `${fixablePhones} contact${fixablePhones === 1 ? " has a number" : "s have numbers"} that can be reformatted.` : "All numbers already look standard."} Numbers that aren't a standard 10-digit US number are left as-is.</p>
            <button onClick={normalizeAll} style={btn(T)}>Normalize all phone numbers</button>
          </Panel>
          <Panel T={T} title={`Flagged contacts (${flagged.length})`}>
            {flagged.length === 0 ? (
              <div style={{ textAlign: "center", padding: "28px", color: T.textMuted }}><div style={{ fontSize: 26, marginBottom: 6, opacity: 0.5 }}>✓</div><div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>Everything looks clean</div><div style={{ fontSize: 13, marginTop: 3 }}>No formatting or missing-field issues found.</div></div>
            ) : flagged.map(({ c, issues }) => {
              const canFix = issues.some((i) => i.kind === "phone-fixable");
              return (
                <div key={c.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "11px 0", borderBottom: `1px solid ${T.border}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{fullName(c) || "Unnamed contact"}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 5 }}>
                      {issues.map((iss, k) => (
                        <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 600, color: kindColor(iss.kind), background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 99, padding: "3px 9px" }}>
                          {iss.label}: {kindLabel(iss)}{iss.value ? ` (${iss.value})` : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                  {canFix && <button onClick={() => fixPhones(c)} style={btn(T, "secondary", "sm")} title="Reformat this contact's phone numbers">Fix phone</button>}
                  <button onClick={() => onEdit(c)} style={btn(T, "secondary", "sm")}>Edit</button>
                </div>
              );
            })}
          </Panel>
        </>
      )}

      {tab === "dupes" && (
        <Panel T={T} title={`Likely duplicates (${dupePairs.length})`}>
          <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 8px" }}>Matched by the same name or the same email. Compare a pair to pick a master and merge field by field.</p>
          {dupePairs.length === 0 ? (
            <div style={{ textAlign: "center", padding: "28px", color: T.textMuted }}><div style={{ fontSize: 26, marginBottom: 6, opacity: 0.5 }}>✓</div><div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No likely duplicates found</div></div>
          ) : dupePairs.map(({ a, b, reason }, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, padding: "11px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(a)}</div><div style={{ ...muted2(T), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.email || "no email"} · {a.city || "—"}</div></div>
              <Badge T={T} tone={T.orange}>{reason}</Badge>
              <div style={{ flex: 1, minWidth: 0, textAlign: "right" }}><div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(b)}</div><div style={{ ...muted2(T), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.email || "no email"} · {b.city || "—"}</div></div>
              <button onClick={() => onCompare({ a, b })} style={btn(T)}>Compare</button>
            </div>
          ))}
        </Panel>
      )}
    </Page>
  );
}



function Contacts({ T, goLetter, contacts, saveContact, setContacts, letterTemplates, donations, setDonations, payments, setPayments, addActivity, contactTags, setContactTags, letterLogo, orgInfo, levels, letterheads, sel, setSel, recentContacts, go, sendToLabels, volHours, setVolHours, shifts, setShifts, events, setEvents, activityLog, customFields }) {
  const ctx = React.useContext(HestiaCtx);
  const [q, setQ] = useState(""); const [tag, setTag] = useState("All");
  const [manageLists, setManageLists] = useState(false);
  const [renewDialog, setRenewDialog] = useState(null); // { contact }
  const [txnEdit, setTxnEdit] = useState(null); // { kind:'donation'|'payment', rec } being edited
  const [giftEdit, setGiftEdit] = useState(null); // in-kind gift being edited in the full gift form
  const LV = (levels && levels.length ? levels : LEVELS);
  const duesOf = (name) => { const l = LV.find((x) => x.name === name); return l ? Number(l.dues) || 0 : 0; };
  const termOf = (name) => { const l = LV.find((x) => x.name === name); return l ? (l.term || "annual") : "annual"; };
  // Compute the new renews date: one term from today
  // Print a wallet-sized membership card (CR80, 3.375in x 2.125in) — the size
  // most societies use for member admission and discounts.
  const printMembershipCard = (c) => {
    const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const org = (orgInfo && orgInfo.name) || "";
    const expires = c.status === "lifetime" || c.level === "Life" ? "Lifetime member" : (c.renews ? `Valid through ${fmtDate(c.renews)}` : "");
    printHTML(`${fullName(c)} — membership card`, `
      <style>
        @page { margin: 0.5in; }
        .card { width: 3.375in; height: 2.125in; border: 1px solid #999; border-radius: 12px; padding: 0.22in 0.26in; box-sizing: border-box; font-family: Georgia, serif; display: flex; flex-direction: column; justify-content: space-between; }
        .org { font-size: 11pt; font-weight: bold; letter-spacing: .2px; }
        .lbl { font-size: 6.5pt; text-transform: uppercase; letter-spacing: 1px; color: #666; margin-bottom: 1px; }
        .nm { font-size: 13pt; font-weight: bold; }
        .lv { font-size: 9pt; }
        .exp { font-size: 7.5pt; color: #444; }
        .cut { font-size: 8pt; color: #888; margin-top: 10px; }
      </style>
      <div class="card">
        <div><div class="org">${esc(org)}</div><div class="lbl" style="margin-top:2px">Member</div></div>
        <div>
          <div class="nm">${esc(fullName(c))}</div>
          <div class="lv">${esc(c.level || "")}${c.joined ? ` &middot; Member since ${esc(fmtDate(c.joined))}` : ""}</div>
        </div>
        <div class="exp">${esc(expires)}</div>
      </div>
      <div class="cut">Cut along the border. Standard wallet size (3.375&Prime; &times; 2.125&Prime;) &mdash; fits a card sleeve or laminating pouch.</div>
    `);
  };
  const nextRenewDate = (levelName) => {
    const term = termOf(levelName);
    const d = new Date(); d.setHours(0,0,0,0);
    if (term === "monthly") d.setMonth(d.getMonth() + 1);
    else if (term === "lifetime") return null;
    else d.setFullYear(d.getFullYear() + 1); // annual or anything else
    return todayISO(d);
  };
  // Prorated dues for someone joining partway through a shared renewal cycle
  // (societies that renew everyone on one date). Charges only the remaining
  // whole months, never less than one month's worth, and is always offered —
  // never applied silently.
  const proratedDues = (levelName, throughISO, fullOverride) => {
    const full = fullOverride !== undefined && fullOverride !== null ? Number(fullOverride) || 0 : duesOf(levelName);
    const end = dayStart(throughISO);
    if (!full || !end) return null;
    const now = dayStart(todayISO());
    const months = Math.max(1, Math.round((end - now) / 864e5 / 30.44));
    if (months >= 12) return null; // a full term or more — no proration needed
    return { months, amount: Math.round((full / 12) * months * 100) / 100, full };
  };
  const allTags = contactTags || ["Member", "Donor", "Volunteer", "Vendor"];
  const [editing, setEditing] = useState(null); // contact object being edited (or blank new)
  const [letterFor, setLetterFor] = useState(null); // contact we're writing a letter to
  const [donateFor, setDonateFor] = useState(null); // contact to record a donation for — from a search-result row's $ Donation button, or the detail Giving panel
  const [pledgeFor, setPledgeFor] = useState(null); // contact whose pledge we're setting
  const [cleanup, setCleanup] = useState(false);
  const [cleanupTab, setCleanupTab] = useState("flagged"); // remembered across contact edits
  const [sortBy, setSortBy] = useState("name"); // column to sort the contacts list by
  const [sortDir, setSortDir] = useState("asc"); // asc | desc
  const [comparePair, setComparePair] = useState(null); // {a, b} being resolved
  const [page, setPage] = useState(0); // contacts list pagination (keeps each render cheap for big rosters)
  const PER_PAGE = 50;
  const tags = ["All", ...allTags];
  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    return contacts.filter((c) => (tag === "All" || (c.tags || []).includes(tag)) && (`${fullName(c)} ${c.preferred || ""} ${c.org || ""} ${c.email || ""} ${c.altEmail || ""} ${c.cell || ""} ${c.work || ""}`.toLowerCase().includes(ql)));
  }, [contacts, tag, q]);
  // sort the filtered list by the chosen column/direction
  const sortVal = (c) => {
    if (sortBy === "type") return (c.type || "").toLowerCase();
    if (sortBy === "city") return (c.city || "").toLowerCase();
    if (sortBy === "tags") return ((c.tags || [])[0] || "").toLowerCase();
    return fullName(c).toLowerCase(); // name (default)
  };
  const rows = useMemo(() => {
    return [...filtered].sort((a, b) => { const av = sortVal(a), bv = sortVal(b); const cmp = av < bv ? -1 : av > bv ? 1 : 0; return sortDir === "asc" ? cmp : -cmp; });
  }, [filtered, sortBy, sortDir]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const pagedRows = useMemo(() => rows.slice(safePage * PER_PAGE, safePage * PER_PAGE + PER_PAGE), [rows, safePage]);
  React.useEffect(() => { setPage(0); }, [q, tag, sortBy, sortDir]);
  const toggleSort = (col) => { if (sortBy === col) { setSortDir((d) => d === "asc" ? "desc" : "asc"); } else { setSortBy(col); setSortDir("asc"); } };

  // Find likely duplicate pairs: same normalized name, or same non-empty email.
  // Hash-bucket grouping is O(n) — the old nested-loop version was O(n^2) and
  // cost ~185ms per run at 700 contacts, which froze the page on every mount.
  const dupePairs = useMemo(() => {
    const norm = (c) => fullName(c).toLowerCase().replace(/\s+/g, " ").trim();
    const nameGroups = new Map(); const emailGroups = new Map();
    for (const c of contacts) {
      const n = norm(c); if (n) { let g = nameGroups.get(n); if (!g) { g = []; nameGroups.set(n, g); } g.push(c); }
      const e = (c.email || "").toLowerCase(); if (e) { let g = emailGroups.get(e); if (!g) { g = []; emailGroups.set(e, g); } g.push(c); }
    }
    const pairs = []; const seen = new Set();
    const addPairs = (group, reason) => {
      for (const arr of group.values()) {
        if (arr.length < 2) continue;
        for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
          const a = arr[i], b = arr[j]; const key = a.id < b.id ? a.id + "|" + b.id : b.id + "|" + a.id;
          if (!seen.has(key)) { seen.add(key); pairs.push({ a, b, reason }); }
        }
      }
    };
    addPairs(emailGroups, "same email");
    addPairs(nameGroups, "same name");
    return pairs;
  }, [contacts]);
  const flaggedCount = useMemo(() => contacts.filter((c) => contactIssues(c).length > 0).length, [contacts]);
  // commit a resolved merge: `keep` is the final record (keepId = which original to overwrite), drop the other
  const commitMerge = (resolved, keepId, dropId) => {
    const dropC = contacts.find((c) => c.id === dropId);
    // Re-point the dropped record's donations at the kept contact. Donations
    // carry contactId now, but older ones may only have the name — both cases
    // are handled below. Runs even when the names match, so a same-name merge
    // still moves id-linked gifts off the record that's about to disappear.
    if (setDonations && dropC) {
      const fromName = fullName(dropC), toName = fullName(resolved);
      setDonations((prev) => prev.map((d) => (d.contactId === dropId || (!d.contactId && fromName && d.contact === fromName)) ? { ...d, contact: toName || d.contact, contactId: keepId } : d));
    }
    // Everything else linked to the dropped record by id moves to the kept one too
    // (before 0.9.89 only gifts did; dues payments, volunteer hours, shift
    // sign-ups and event registrations stayed pointed at a record that no longer existed).
    if (setPayments) setPayments((prev) => prev.map((p) => (p.contact === dropId || p.forContact === dropId) ? { ...p, contact: p.contact === dropId ? keepId : p.contact, forContact: p.forContact === dropId ? keepId : p.forContact } : p));
    if (setVolHours) setVolHours((prev) => (prev || []).map((h) => h.volId === dropId ? { ...h, volId: keepId } : h));
    if (setShifts) setShifts((prev) => (prev || []).map((sh) => (sh.signups || []).includes(dropId) ? { ...sh, signups: Array.from(new Set(sh.signups.map((x) => x === dropId ? keepId : x))) } : sh));
    if (setEvents) setEvents((prev) => (prev || []).map((ev) => (ev.regs || []).some((r) => r.contactId === dropId) || (ev.waitlist || []).some((w) => w.contactId === dropId) ? { ...ev, regs: (ev.regs || []).map((r) => r.contactId === dropId ? { ...r, contactId: keepId } : r), waitlist: (ev.waitlist || []).map((w) => w.contactId === dropId ? { ...w, contactId: keepId } : w) } : ev));
    if (ctx.setResearchRequests) ctx.setResearchRequests((prev) => (prev || []).map((r) => r.contactId === dropId ? { ...r, contactId: keepId } : r));
    setContacts((prev) => prev.map((c) => c.id === keepId ? resolved : c).filter((c) => c.id !== dropId)
      .map((c) => c.giftedBy && c.giftedBy.contactId === dropId ? { ...c, giftedBy: { ...c.giftedBy, contactId: keepId } } : c)
      // Re-point any org affiliations that referenced the dropped record
      .map((c) => c.spouseId === dropId ? { ...c, spouseId: keepId } : c)
      .map((c) => {
        const hasOld = c.orgLink && c.orgLink.contactId === dropId;
        const hasNew = (c.orgLinks || []).some((l) => l.contactId === dropId);
        if (!hasOld && !hasNew) return c;
        return { ...c, orgLink: hasOld ? { ...c.orgLink, contactId: keepId } : c.orgLink, orgLinks: (c.orgLinks || []).map((l) => l.contactId === dropId ? { ...l, contactId: keepId } : l) };
      })
      // Re-point any family-membership links that referenced the dropped record
      .map((c) => (c.family || []).includes(dropId) ? { ...c, family: Array.from(new Set(c.family.map((fid) => fid === dropId ? keepId : fid).filter((fid) => fid !== c.id))) } : c));
    setComparePair(null);
  };
  // delete the duplicate outright (no merge); keep the master untouched
  const deleteDuplicate = (dropId) => {
    const rec = (contacts || []).find((c) => c.id === dropId);
    if (rec && ctx.binPut) ctx.binPut({ kind: "contact", label: fullName(rec), record: rec, related: {} });
    setContacts((prev) => prev.filter((c) => c.id !== dropId)); setComparePair(null);
  };

  if (editing) return <ContactEdit T={T} init={editing} contactTags={allTags} contacts={contacts} onSave={(c) => { saveContact(c); setEditing(null); if (cleanup) { /* stay in cleanup, keep the same tab */ } else { setSel(c.id); } }} onCancel={() => setEditing(null)} onCreateOrg={(o) => { saveContact(o); return o.id; }} onSaveOther={saveContact} customFields={customFields} />;
  if (donateFor) {
    return <DonationEntryModal T={T} contacts={contacts} initial={{ contact: fullName(donateFor), contactId: donateFor.id }} onSave={(d) => {
      setDonations((prev) => [withReceipt(d, prev), ...prev]);
      if (addActivity) addActivity({ kind: "donation_added", who: d.contact, desc: `Recorded donation ${money(d.amount)} to ${d.fund} fund on ${d.date}${d.anonymous ? " (anonymous)" : ""}` });
      setDonateFor(null);
    }} onClose={() => setDonateFor(null)} />;
  }
  if (letterFor) { const _dh = (letterheads || []).find((h) => h.isDefault) || (letterheads || [])[0] || null; return <ContactLetter T={T} contact={letterFor} contacts={contacts} templates={letterTemplates || []} orgInfo={orgInfo} levels={levels} logoHTML={renderLetterhead(_dh, orgInfo, letterLogo)} onClose={() => setLetterFor(null)} />; }
  if (comparePair) return <DuplicateCompare T={T} pair={comparePair} onCommit={commitMerge} onDelete={deleteDuplicate} onCancel={() => setComparePair(null)} />;
  if (manageLists) return <ManageContactLists T={T} contactTags={allTags} setContactTags={setContactTags} contacts={contacts} setContacts={setContacts} onBack={() => setManageLists(false)} />;
  if (cleanup) return <ContactCleanup T={T} contacts={contacts} setContacts={setContacts} dupePairs={dupePairs} tab={cleanupTab} setTab={setCleanupTab} onCompare={(p) => setComparePair(p)} onEdit={(c) => setEditing(c)} onBack={() => setCleanup(false)} />;

  // Renew and TxnEdit overlays rendered below as proper components (RenewModal / TxnEditModal)

  if (sel) {
    const c = contacts.find((x) => x.id === sel); if (!c) { queueMicrotask(() => setSel(null)); return null; }
    const printContact = () => { const e = escHtml; return printHTML(`Contact, ${fullName(c)}`, `
      <h1>${e(displayName(c))}</h1><div class="sub">${e(c.type)} · ${e((c.tags || []).join(", "))}</div>
      ${(() => { const links = orgLinksOf(c).map((l) => { const org = contacts.find((x) => x.id === l.contactId); return org ? `${e(fullName(org))}${l.title ? " — " + e(l.title) : ""}` : null; }).filter(Boolean); return links.length ? `<div class="row"><span class="k">Organization${links.length > 1 ? "s" : ""}</span><span>${links.join("<br>")}</span></div>` : ""; })()}
      <div class="row"><span class="k">Email</span><span>${e(c.email)}</span></div>
      ${c.altEmail ? `<div class="row"><span class="k">Alternate email</span><span>${e(c.altEmail)}</span></div>` : ""}
      ${c.cell ? `<div class="row"><span class="k">Cell</span><span>${e(c.cell)}</span></div>` : ""}
      ${c.work ? `<div class="row"><span class="k">Work</span><span>${e(c.work)}</span></div>` : ""}
      ${c.landline ? `<div class="row"><span class="k">Landline</span><span>${e(c.landline)}</span></div>` : ""}
      <div class="row"><span class="k">Address</span><span>${e(c.addr1)}${c.addr2 ? ", " + e(c.addr2) : ""}, ${e(c.city)}, ${e(c.state)} ${e(c.zip)}</span></div>
      <div class="row"><span class="k">Member since</span><span>${fmtDate(c.joined)}</span></div>
      <div class="row"><span class="k">Level</span><span>${e(c.level) || "—"}</span></div>
      <div class="row"><span class="k">Status</span><span>${e(c.status)}</span></div>
      <div class="row"><span class="k">Renews</span><span>${fmtDate(c.renews) || "—"}</span></div>
      <div class="row"><span class="k">Contact preference</span><span>${e(c.commPref)}</span></div>
      ${c.notes ? `<div class="row"><span class="k">Notes</span><span>${e(c.notes)}</span></div>` : ""}
    `); };
    return (
      <ErrorBoundary>
      <>
      <Page T={T} title={displayName(c)} sub={`${c.type}${(() => { const links = orgLinksOf(c).map((l) => { const org = contacts.find((x) => x.id === l.contactId); return org ? (l.title ? l.title + " at " + fullName(org) : fullName(org)) : null; }).filter(Boolean); return links.length ? ", " + links.join("; ") : ""; })()}, member since ${fmtDate(c.joined)}`} back={() => setSel(null)}
        action={<><button onClick={() => {
              // Spell out exactly what else is attached before deleting. Money
              // records (payments/donations) carry the person's NAME, so giving
              // totals and financial reports stay correct after the contact is
              // gone — but volunteer hours, shift signups, and event
              // registrations are linked by id and would be silently orphaned,
              // so those are listed and cleaned up rather than left dangling.
              const nm = fullName(c);
              const myPays = (payments || []).filter((p) => p.contact === c.id || p.who === nm).length;
              const myGifts = (donations || []).filter((d) => donationBelongsTo(d, c)).length;
              const myHours = (volHours || []).filter((h) => h.volId === c.id);
              const hourTotal = myHours.reduce((a, h) => a + (Number(h.hours) || 0), 0);
              const myRegs = (events || []).reduce((a, ev) => a + (ev.regs || []).filter((r) => r.contactId === c.id).length, 0);
              const lines = [];
              if (myPays || myGifts) lines.push(`\u2022 ${myPays + myGifts} payment/donation record${myPays + myGifts === 1 ? "" : "s"} will be KEPT (they stay in your financial reports under this name).`);
              if (myHours.length) lines.push(`• ${hourTotal.toFixed(1)} logged volunteer hour${hourTotal === 1 ? "" : "s"} will be removed from volunteer reports (and put back if you restore the contact).`);
              if (myRegs) lines.push(`\u2022 ${myRegs} event registration${myRegs === 1 ? "" : "s"} will be removed.`);
              lines.push("\u2022 Any family or organization links to them will be cleared.");
              const msg = `Delete ${nm}?\n\n${lines.join("\n")}\n\nThey go to Settings → Recently deleted, where you can restore them. If you only want to stop mailing them, use the Deceased flag or “No contact” preference instead.`;
              appConfirm(msg).then((ok) => { if (ok) {
                // Keep everything needed to put this person back exactly as they were.
                if (ctx.binPut) ctx.binPut({ kind: "contact", label: nm, record: c, related: {
                  volHours: myHours,
                  shiftIds: (shifts || []).filter((sh) => (sh.signups || []).includes(c.id)).map((sh) => sh.id),
                  eventRegs: (events || []).flatMap((ev) => (ev.regs || []).filter((r) => r.contactId === c.id).map((reg) => ({ eventId: ev.id, reg }))),
                  spouseOf: c.spouseId || ((contacts || []).find((x) => x.spouseId === c.id) || {}).id || null,
                  familyOf: (contacts || []).filter((x) => (x.family || []).includes(c.id)).map((x) => x.id),
                  orgLinkOf: (contacts || []).flatMap((x) => (x.orgLinks || []).filter((l) => l.contactId === c.id).map((link) => ({ personId: x.id, link }))),
                } });
                setContacts(contacts.filter((x) => x.id !== c.id)
                  .map((x) => x.spouseId === c.id ? (() => { const y = { ...x }; delete y.spouseId; return y; })() : x)
                  .map((x) => (x.orgLink && x.orgLink.contactId === c.id) || (x.orgLinks || []).some((l) => l.contactId === c.id) ? { ...x, orgLink: x.orgLink && x.orgLink.contactId === c.id ? undefined : x.orgLink, orgLinks: (x.orgLinks || []).filter((l) => l.contactId !== c.id) } : x)
                  .map((x) => (x.family || []).includes(c.id) ? { ...x, family: x.family.filter((fid) => fid !== c.id) } : x));
                if (setVolHours) setVolHours((prev) => (prev || []).filter((h) => h.volId !== c.id));
                if (setShifts) setShifts((prev) => (prev || []).map((sh) => (sh.signups || []).includes(c.id) ? { ...sh, signups: sh.signups.filter((id) => id !== c.id) } : sh));
                if (setEvents) setEvents((prev) => (prev || []).map((ev) => (ev.regs || []).some((r) => r.contactId === c.id) ? { ...ev, regs: ev.regs.filter((r) => r.contactId !== c.id) } : ev));
                if (addActivity) addActivity({ kind: "contact", who: nm, desc: `Deleted contact ${nm}.` });
                setSel(null); } });
            }} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red + "55" }}>Delete</button>{c.email && <button onClick={() => { window.location.href = `mailto:${c.email}`; }} style={btn(T, "secondary")}>Email</button>}{c.addr1 && <button onClick={() => sendToLabels && sendToLabels(c)} style={btn(T, "secondary")}>Label</button>}<button onClick={() => (goLetter ? goLetter(c) : setLetterFor(c))} style={btn(T, "secondary")}>Letter</button>{c.level && !c.deceased && <button onClick={() => printMembershipCard(c)} style={btn(T, "secondary")}>Card</button>}<button onClick={() => setEditing(c)} style={btn(T, "secondary")}>Edit</button><button onClick={printContact} style={btn(T)}>Print</button></>}>
        {c.deceased && (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.borderMid}`, borderRadius: T.radiusMd, padding: "10px 14px", fontSize: 12.5, color: T.textMuted, marginBottom: 12, lineHeight: 1.5 }}>
            <b style={{ color: T.text }}>Deceased.</b> This record is kept for history. They are excluded from every mailing, label, envelope, postcard, batch email, and dues reminder, and they don't count toward membership totals.
          </div>
        )}
        {c.level && (levels || []).length > 0 && !(levels || []).some((l) => l.name === c.level) && (
          <div style={{ background: (T.orange || "#c2410c") + "1a", border: `1px solid ${(T.orange || "#c2410c")}55`, borderRadius: T.radiusMd, padding: "10px 14px", fontSize: 12.5, color: T.text, marginBottom: 12, lineHeight: 1.5 }}>
            This contact's membership level is <b>\u201c{c.level}\u201d</b>, which isn't one of your configured levels. Their dues will show as $0 everywhere and they'll be missed by level-filtered reports. Edit them to pick a real level, or add \u201c{c.level}\u201d under Settings \u2192 Membership Levels.
          </div>
        )}
        <div className="two-col" style={two}>
          <Panel T={T} title="Contact detail">
            <KV T={T} k="Email" v={c.email} />
            {c.altEmail && <KV T={T} k="Alternate email" v={c.altEmail} />}
            {c.cell && <KV T={T} k="Cell" v={c.cell} />}
            {c.work && <KV T={T} k="Work" v={c.work} />}
            {c.landline && <KV T={T} k="Landline" v={c.landline} />}
            <KV T={T} k="Mailing address" v={<span style={{ textAlign: "right" }}>{c.addr1}{c.addr2 ? `, ${c.addr2}` : ""}<br />{c.city}, {c.state} {c.zip}</span>} />
            <KV T={T} k="Member since" v={fmtDate(c.joined)} />
            {c.giftedBy && c.giftedBy.name && <KV T={T} k="Gift membership" v={`from ${c.giftedBy.name}${c.giftedBy.date ? " · " + fmtDate(c.giftedBy.date) : ""}`} />}
            {c.planned && c.planned.status && <KV T={T} k="Planned gift" v={<span><Badge T={T} tone={T.accent}>{c.planned.status}</Badge>{c.planned.type ? <span style={{ fontSize: 12, color: T.textMuted }}> {c.planned.type}</span> : null}{c.planned.legacySociety ? <span style={{ fontSize: 12, color: T.textMuted }}> · legacy society</span> : null}</span>} />}
            <KV T={T} k="Contact preference" v={c.commPref} />
            {c.emailOptOut && <KV T={T} k="Batch email" v="Excluded from email sends" />}
            <KV T={T} k="Status" v={<Badge T={T} tone={c.status === "active" || c.status === "lifetime" ? T.green : c.status === "due" ? T.orange : c.status === "lapsed" ? T.red : T.orange}>{c.status}</Badge>} />
            <KV T={T} k="Tags" v={<span style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>{(c.tags || []).map((t) => <Badge key={t} T={T}>{t}</Badge>)}</span>} />
            {c.notes && <KV T={T} k="Notes" v={c.notes} />}
            {c.type === "Individual" && <OrgLinksPanel T={T} person={c} contacts={contacts} onChange={saveContact} createOrg={(o) => { saveContact(o); return o.id; }} openContact={setSel} />}
          </Panel>
          <div>
            {c.level && (
              <Panel T={T} title="Membership">
                <KV T={T} k="Level" v={c.level ? <span>{c.level} <span style={{ color: hasDuesOverride(c) ? T.orange : T.textMuted }}>{"—"} {money(duesForContact(c, LV))}{hasDuesOverride(c) ? " (custom rate)" : ""}</span></span> : c.level} />
                <KV T={T} k="Status" v={<Badge T={T} tone={c.status === "active" || c.status === "lifetime" ? T.green : c.status === "due" ? T.orange : c.status === "lapsed" ? T.red : T.orange}>{c.status}</Badge>} />
                <KV T={T} k="Member since" v={fmtDate(c.joined)} />
                <KV T={T} k="Renews" v={c.level === "Life" || c.status === "lifetime" ? "—" : (fmtDate(c.renews) || "—")} />
                {(c.status === "due" || c.status === "lapsed") && (
                  <div style={{ marginTop: 10 }}>
                    <button onClick={() => setRenewDialog({ contact: c })} style={btn(T)}>{c.status === "due" ? "Mark dues paid" : "Renew now"}</button>
                  </div>
                )}
              </Panel>
            )}
            {c.type === "Organization" && <OrgPeoplePanel T={T} org={c} contacts={contacts} saveContact={saveContact} openContact={setSel} />}
            {(() => {
              const gifts = (donations || []).filter((d) => donationBelongsTo(d, c));
              const total = gifts.reduce((a, g) => a + (Number(g.amount) || 0), 0);
              const ackLetter = (g) => { const e = escHtml; if (isInkind(g)) { printInkindReceipt(g, c); if (setDonations) setDonations((prev) => prev.map((x) => x.id === g.id ? { ...x, ack: true } : x)); return; } printHTML(`Acknowledgment, ${g.contact}`, `
                <h1>Thank you for your gift</h1><div class="sub">${new Date().toLocaleDateString()}</div>
                <p style="font-size:14px;line-height:1.7">Dear ${e(greetName(c) || g.contact)},</p>
                <p style="font-size:14px;line-height:1.7">Thank you for your generous gift of <strong>${money(g.amount)}</strong> to the ${e(g.fund)} fund, received ${fmtAnyDate(g.date)}.${g.receiptNo ? ` Receipt #${e(g.receiptNo)}.` : ""} Your support helps ${ORG_NAME || "our organization"} preserve and share our community's history.</p>
                <p style="font-size:14px;line-height:1.7">No goods or services were provided in exchange for this contribution. ${ORG_NAME || "The organization"} is a 501(c)(3) organization; please retain this letter for your tax records.</p>
                <p style="font-size:14px;line-height:1.7;margin-top:24px">With gratitude,<br>${e(ORG_NAME || "")}</p>`);
                if (setDonations) setDonations((prev) => prev.map((x) => x.id === g.id ? { ...x, ack: true } : x)); };
              const delDonation = (g) => {
                appConfirm(`Delete this ${money(g.amount)} gift to ${g.fund || "the general fund"} from ${fmtAnyDate(g.date)}?\n\nIt will be removed from giving totals and reports. You can restore it from Settings → Recently deleted.`).then((ok) => {
                  if (!ok) return;
                  if (ctx.binPut) ctx.binPut({ kind: "donation", label: `${money(g.amount)} gift from ${g.contact || fullName(c)} (${fmtAnyDate(g.date)})`, record: g });
                  if (setDonations) { setDonations((prev) => prev.filter((x) => x.id !== g.id)); }
                  if (addActivity) addActivity({ kind: "donation_deleted", who: fullName(c), desc: `Deleted donation ${money(g.amount)} on ${g.date} (${g.fund})` });
                });
              };
              return (
                <Panel T={T} title="Giving" head={<span style={{ display: "flex", gap: 10, alignItems: "center" }}>{gifts.length > 0 && <Badge T={T} tone={T.accent}>{money(total)} total</Badge>}<button onClick={() => setDonateFor(c)} style={linkBtn(T)}>Record donation</button></span>}>
                  {gifts.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No gifts recorded for this contact.</p> : gifts.map((g) => {
                    const tributeNotice = () => { const e = escHtml; return printHTML(`Tribute notice — ${g.honoree}`, `
                      <h1>A gift has been made ${g.tribute === "memory" ? "in memory" : "in honor"} of ${e(g.honoree)}</h1><div class="sub">${new Date().toLocaleDateString()}</div>
                      <p style="font-size:14px;line-height:1.7">${g.notify ? "Dear " + e(g.notify) + "," : "To the family,"}</p>
                      <p style="font-size:14px;line-height:1.7">A generous gift has been made to ${ORG_NAME || "our organization"} ${g.tribute === "memory" ? "in loving memory" : "in honor"} of <strong>${g.honoree}</strong> by ${g.contact}. We are grateful for this thoughtful tribute, which supports our work preserving our community's history.</p>
                      <p style="font-size:13px;line-height:1.7;color:#475569">In keeping with the donor's wishes, the gift amount is not disclosed.</p>
                      <p style="font-size:14px;line-height:1.7;margin-top:20px">With sympathy and gratitude,<br>${e(ORG_NAME || "")}</p>`); };
                    return (
                    <div key={g.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
                      <div>
                        <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800 }}>{isInkind(g) && !(Number(g.amount) > 0) ? "In-kind gift" : money(g.amount)}</div>
                        <div style={muted2(T)}>{fmtAnyDate(g.date)} · {g.fund}{g.method ? " · " + g.method : ""}</div>
                        {isInkind(g) && g.desc && <div style={{ fontSize: 12, color: T.text, marginTop: 2 }}>{g.desc}{g.condition ? ` · ${g.condition}` : ""}</div>}
                        {g.tribute && <div style={{ fontSize: 11.5, color: T.accent, marginTop: 2 }}>{g.tribute === "memory" ? "In memory of" : "In honor of"} {g.honoree}{g.notify ? ` · notify ${g.notify}` : ""}</div>}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                        {g.ack ? <Badge T={T} tone={T.green}>acknowledged</Badge> : <button onClick={() => ackLetter(g)} style={linkBtn(T)}>{isInkind(g) ? "Print receipt" : "Send letter"}</button>}
                        {isInkind(g) && g.ack && <button onClick={() => printInkindReceipt(g, c)} style={linkBtn(T)}>Reprint receipt</button>}
                        {g.tribute && <button onClick={tributeNotice} style={linkBtn(T)}>Tribute notice</button>}
                        <div style={{ display: "flex", gap: 6 }}>
                          <button onClick={() => isInkind(g) ? setGiftEdit({ ...g }) : setTxnEdit({ kind: "donation", rec: { ...g } })} style={linkBtn(T)}>Edit</button>
                          <button onClick={() => delDonation(g)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </Panel>
              );
            })()}
            {c.level && (() => {
              const dues = (payments || []).filter((p) => p.src === "dues" && (p.who === fullName(c) || p.contact === c.id || p.forContact === c.id));
              const delDues = (p) => {
                appConfirm(`Delete this ${money(p.amt)} dues payment from ${fmtAnyDate(p.date)}?\n\nIt will be removed from financial reports. You can restore it from Settings → Recently deleted.`).then((ok) => {
                  if (!ok) return;
                  if (ctx.binPut) ctx.binPut({ kind: "payment", label: `${money(p.amt)} dues payment from ${p.who || fullName(c)} (${fmtAnyDate(p.date)})`, record: p });
                  if (setPayments) setPayments((prev) => prev.filter((x) => x.id !== p.id));
                  if (addActivity) addActivity({ kind: "dues_deleted", who: fullName(c), desc: `Deleted dues payment ${money(p.amt)} on ${p.date}` });
                });
              };
              return (
                <Panel T={T} title="Dues history" head={dues.length > 0 ? <Badge T={T} tone={T.green}>{money(dues.reduce((a,p)=>a+(Number(p.amt)||0),0))} total</Badge> : null}>
                  {dues.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No dues payments recorded.</p> : dues.map((p) => (
                    <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                      <div>
                        <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700 }}>{money(p.amt)}</div>
                        <div style={muted2(T)}>{fmtAnyDate(p.date)}{p.type ? " · " + p.type : ""}{p.what ? " · " + p.what : ""}</div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={() => setTxnEdit({ kind: "payment", rec: { ...p } })} style={linkBtn(T)}>Edit</button>
                        <button onClick={() => delDues(p)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
                      </div>
                    </div>
                  ))}
                </Panel>
              );
            })()}
            {(() => {
              const gifts = (donations || []).filter((d) => donationBelongsTo(d, c));
              const p = c.pledge;
              // dayStart() parses YYYY-MM-DD as LOCAL midnight; new Date(iso) is UTC and
              // would drop a gift made on the pledge start date itself.
              const pStart = p ? dayStart(p.start) : null;
              const paidToward = p ? gifts.filter((g) => { if (!pStart) return true; const gd = dayStart(toISODate(g.date) || g.date); return gd ? gd >= pStart : false; }).reduce((a, g) => a + (Number(g.amount) || 0), 0) : 0;
              const pct = p && p.total > 0 ? Math.min(100, Math.round((paidToward / p.total) * 100)) : 0;
              return (
                <Panel T={T} title="Pledge" head={<button onClick={() => setPledgeFor(c)} style={linkBtn(T)}>{p ? "Edit" : "Set pledge"}</button>}>
                  {!p ? (
                    <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No recurring pledge. Set one to track a recurring or campaign commitment.</p>
                  ) : (
                    <>
                      <KV T={T} k="Pledged" v={`${money(p.amount)} ${p.frequency}`} />
                      {p.total > 0 && <KV T={T} k="Campaign total" v={money(p.total)} />}
                      {p.total > 0 && (
                        <div style={{ margin: "10px 0 4px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.textMuted, marginBottom: 5 }}><span>{money(paidToward)} received</span><span>{pct}%</span></div>
                          <div style={{ height: 8, background: T.surfaceAlt, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: T.accent }} /></div>
                        </div>
                      )}
                      <p style={tiny(T)}>Progress counts gifts recorded since the pledge start ({fmtDate(p.start)}). Record each payment as a normal donation.</p>
                    </>
                  )}
                </Panel>
              );
            })()}
            {(c.tags || []).includes("Volunteer") && (() => {
              const v = c.vol || {};
              return (
                <Panel T={T} title="Volunteer" head={<Badge T={T} tone={v.status === "Active" ? T.green : v.status === "Prospective" ? T.orange : T.textMuted}>{v.status || "Active"}</Badge>}>
                  <KV T={T} k="Roles" v={<span style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>{(v.roles || []).length ? v.roles.map((r) => <Badge key={r} T={T}>{r}</Badge>) : "—"}</span>} />
                  <KV T={T} k="Skills" v={(v.skills || []).join(", ") || "—"} />
                  <KV T={T} k="Availability" v={`${(v.days || []).join(", ") || "—"}${v.freq ? " · " + v.freq : ""}`} />
                  {v.startDate && <KV T={T} k="Volunteer since" v={fmtDate(v.startDate)} />}
                  {v.bgCheck && (() => { const bs = bgCheckState(v); return <KV T={T} k="Background check" v={<span>{bs.state === "expired" ? <Badge T={T} tone={T.red}>expired</Badge> : bs.state === "soon" ? <Badge T={T} tone={T.orange}>renew in {bs.days}d</Badge> : <Badge T={T} tone={T.green}>on file</Badge>}{v.bgCheckDate ? <span style={{ fontSize: 12, color: T.textMuted }}> {fmtDate(v.bgCheckDate)}{v.bgCheckExpires ? " → " + fmtDate(v.bgCheckExpires) : ""}</span> : null}</span>} />; })()}
                  {v.emergencyName && <KV T={T} k="Emergency contact" v={`${v.emergencyName}${v.emergencyPhone ? " · " + v.emergencyPhone : ""}`} />}
                  {v.causes && <KV T={T} k="Causes they care about" v={v.causes} />}
                  {v.joy && <KV T={T} k="How they want to help" v={v.joy} />}
                  {v.buddy && <KV T={T} k="Team preference" v={v.buddy} />}
                  {v.notes && <KV T={T} k="Volunteer notes" v={v.notes} />}
                  <div style={{ marginTop: 10 }}><button onClick={() => setEditing(c)} style={btn(T, "secondary", "sm")}>Edit volunteer details</button></div>
                </Panel>
              );
            })()}
            {c.type === "Individual" && <SpousePanel T={T} contact={c} contacts={contacts} onChange={saveContact} saveOther={saveContact} onOpen={setSel} />}
            {(/family/i.test(c.level || "") || (c.family || []).length > 0) && <FamilyPanel T={T} contact={c} contacts={contacts} onChange={saveContact} onOpen={setSel} />}
            {(() => {
              const hh = findHouseholds(contacts).find((g) => g.some((m) => m.id === c.id));
              if (!hh || hh.length < 2) return null;
              const others = hh.filter((m) => m.id !== c.id);
              return (
                <Panel T={T} title="Household" head={<Badge T={T}>{hh.length} at this address</Badge>}>
                  <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 8px" }}>Other contacts sharing this mailing address:</p>
                  {others.map((m) => (
                    <div key={m.id} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
                      <span style={{ fontWeight: 600 }}>{fullName(m)}</span>
                      <button onClick={() => setSel(m.id)} style={linkBtn(T)}>View</button>
                    </div>
                  ))}
                </Panel>
              );
            })()}
            <ContactAttachments T={T} contact={c} saveContact={saveContact} />
            <CommLogPanel T={T} contact={c} saveContact={saveContact} />
            <ContactTimeline T={T} contact={c} donations={donations} payments={payments} volHours={volHours} events={events} activityLog={activityLog} />
          </div>
        </div>
      </Page>
      {pledgeFor && pledgeFor.id === c.id && <PledgeModal T={T} contact={c} onSave={(pl) => { saveContact({ ...c, pledge: pl }); setPledgeFor(null); }} onClose={() => setPledgeFor(null)} />}
      {renewDialog && <RenewModal T={T} contact={renewDialog.contact} duesOf={duesOf} nextRenewDate={nextRenewDate} proratedDues={proratedDues} saveContact={saveContact} setPayments={setPayments} addActivity={addActivity} onClose={() => setRenewDialog(null)} />}
      {txnEdit && <TxnEditModal T={T} kind={txnEdit.kind} rec={txnEdit.rec} setDonations={setDonations} setPayments={setPayments} addActivity={addActivity} onClose={() => setTxnEdit(null)} />}
      {giftEdit && <DonationEntryModal T={T} contacts={contacts} initial={giftEdit} onSave={(d) => { setDonations((prev) => prev.map((x) => x.id === d.id ? d : x)); if (addActivity) addActivity({ kind: "donation_edited", who: d.contact, desc: `Edited in-kind gift on ${d.date}` }); setGiftEdit(null); }} onClose={() => setGiftEdit(null)} />}
      </>
      </ErrorBoundary>
    );
  }

  const blank = { id: "c" + Date.now(), first: "", last: "", org: "", type: "Individual", email: "", altEmail: "", cell: "", work: "", landline: "", family: [], addr1: "", addr2: "", city: "", state: "TX", zip: "", tags: [], level: "", status: "active", joined: todayISO(), renews: "", commPref: "Email", emailOptOut: false, notes: "" };
  return (
    <Page T={T} title="Contacts" help={HELP.contacts} sub="Everyone the society deals with: members, donors, volunteers, vendors, and any custom lists you create."
      action={<><button onClick={() => {
        const e = escHtml;
        const list = rows || filtered || [];
        const label = tag !== "All" ? `${tag} list` : "All contacts";
        printHTML(`Contact list \u2014 ${label}`, `
          <h1>${e(label)}</h1><div class="sub">${list.length} contact${list.length === 1 ? "" : "s"}${q ? ` matching \u201c${e(q)}\u201d` : ""} \u00b7 ${fmtDate(todayISO())}</div>
          <table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Level</th><th>City</th></tr></thead><tbody>
          ${list.map((c) => `<tr><td>${e(displayName(c))}${c.deceased ? " <em style=\"color:#64748b\">(deceased)</em>" : ""}</td><td>${e(c.cell || c.work || c.landline || "")}</td><td>${e(c.email || "")}</td><td>${e(c.level || "")}</td><td>${e([c.city, c.state].filter(Boolean).join(", "))}</td></tr>`).join("")}
          </tbody></table>`);
      }} style={btn(T, "secondary")} title="Print the list exactly as filtered and sorted right now — a call sheet or sign-in list">Print list</button><button onClick={() => setManageLists(true)} style={btn(T, "secondary")}>Manage lists</button><button onClick={() => setCleanup(true)} style={btn(T, "secondary")}>Clean up contacts{dupePairs.length || flaggedCount ? ` (${dupePairs.length + flaggedCount})` : ""}</button><button onClick={() => setEditing(blank)} style={btn(T)}>+ New contact</button></>}>
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "flex-end", position: "relative", zIndex: 2 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, nickname, email, or phone" style={{ flex: 1, minWidth: 220, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 14px", fontSize: 14, color: T.text, outline: "none", boxSizing: "border-box" }} />
        <div style={{ width: 200 }}>
          <Select T={T} label="List" value={tag} onChange={setTag} options={tags} />
        </div>
      </div>
      {(recentContacts || []).length > 0 && !q && (
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
          <span style={{ fontSize: 11.5, color: T.textDim, marginRight: 4 }}>Recent:</span>
          {recentContacts.map((id) => contacts.find((x) => x.id === id)).filter(Boolean).map((rc) => (
            <button key={rc.id} onClick={() => setSel(rc.id)} style={{ border: `1px solid ${T.border}`, background: T.surface, color: T.text, borderRadius: 99, padding: "3px 10px", fontSize: 12, cursor: "pointer" }}>{displayName(rc)}</button>
          ))}
        </div>
      )}
      <Panel T={T} pad={6}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead><tr>
            {[["name", "Name"], ["type", "Type"], ["city", "City"], ["tags", "Tags"]].map(([col, label]) => (
              <Th key={col} T={T}>
                <button onClick={() => toggleSort(col)} style={{ background: "none", border: "none", padding: 0, font: "inherit", color: sortBy === col ? T.accent : T.textMuted, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, textTransform: "uppercase", letterSpacing: ".5px", fontSize: 11 }}>
                  {label}<span style={{ fontSize: 9, opacity: sortBy === col ? 1 : 0.35 }}>{sortBy === col ? (sortDir === "asc" ? "▲" : "▼") : "▲"}</span>
                </button>
              </Th>
            ))}
            <Th T={T}>Actions</Th>
            <Th T={T}>{""}</Th>
          </tr></thead>
          <tbody>
            {pagedRows.map((c) => (
              <tr key={c.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setSel(c.id)}>
                <Td T={T} name>{displayName(c)}{c.deceased && <span style={{ fontSize: 11, color: T.textDim, fontWeight: 400 }}> · deceased</span>}</Td><Td T={T}>{c.type}</Td><Td T={T}>{[c.city, c.state].filter(Boolean).join(", ")}</Td>
                <Td T={T}><span style={{ display: "flex", gap: 5 }}>{(c.tags || []).map((t) => <Badge key={t} T={T}>{t}</Badge>)}</span></Td>
                <Td T={T}>
                  <span style={{ display: "flex", gap: 6 }}>
                    <button
                      onClick={(e) => { e.stopPropagation(); setDonateFor(c); }}
                      title={`Record a donation from ${fullName(c)}`}
                      style={{ border: `1px solid ${T.accent}55`, background: "transparent", color: T.accent, borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                      $ Donation
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); saveContact({ ...c, addressBad: !c.addressBad }); }}
                      title={c.addressBad ? "Address flagged bad — click to clear" : "Mark this address as bad (removes from mailing lists until fixed)"}
                      style={{ border: `1px solid ${c.addressBad ? (T.red || "#dc2626") : T.border}`, background: c.addressBad ? (T.red || "#dc2626") : "transparent", color: c.addressBad ? "#fff" : T.textMuted, borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                      {c.addressBad ? "✉ Bad address" : "✉"}
                    </button>
                  </span>
                </Td>
                <Td T={T}><span style={{ color: T.textDim, fontSize: 18 }}>›</span></Td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div style={{ padding: "22px 10px", textAlign: "center", color: T.textMuted, fontSize: 13 }}>No contacts match.</div>}
        {rows.length > PER_PAGE && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 10px 4px", borderTop: `1px solid ${T.border}`, marginTop: 6 }}>
            <span style={{ fontSize: 12, color: T.textMuted }}>Showing {safePage * PER_PAGE + 1}–{Math.min(safePage * PER_PAGE + PER_PAGE, rows.length)} of {rows.length}</span>
            <span style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setPage(Math.max(0, safePage - 1))} disabled={safePage === 0} style={{ ...btn(T, "secondary", "sm"), opacity: safePage === 0 ? 0.4 : 1 }}>‹ Prev</button>
              <span style={{ fontSize: 12, color: T.textMuted, alignSelf: "center" }}>Page {safePage + 1} of {pageCount}</span>
              <button onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))} disabled={safePage >= pageCount - 1} style={{ ...btn(T, "secondary", "sm"), opacity: safePage >= pageCount - 1 ? 0.4 : 1 }}>Next ›</button>
            </span>
          </div>
        )}
      </Panel>
    </Page>
  );
}

// ── attachments on a contact: signed forms, correspondence, photos (stored inline) ──
// ── Contact Timeline: chronological history of every interaction ──
function ContactTimeline({ T, contact, donations, payments, volHours, events, activityLog }) {
  const [expanded, setExpanded] = useState(false);
  const c = contact;
  const name = fullName(c);
  const items = useMemo(() => {
    const list = [];
    // Dues payments
    (payments || []).filter((p) => p.who === name || p.contact === c.id).forEach((p) => {
      list.push({ date: p.date, icon: "🎫", label: "Dues payment", detail: `${money(p.amt)} by ${p.type || "unknown"}`, id: "p" + p.id });
    });
    // Donations
    (donations || []).filter((d) => donationBelongsTo(d, c)).forEach((d) => {
      list.push({ date: d.date, icon: "🎁", label: "Donation", detail: `${money(d.amount)} to ${d.fund || "general"}${d.ack ? " (acknowledged)" : ""}`, id: "d" + d.id });
    });
    // Volunteer hours
    (volHours || []).filter((h) => h.volId === c.id).forEach((h) => {
      list.push({ date: h.date, icon: "🙋", label: "Volunteer hours", detail: `${h.hours}h${h.role ? " — " + h.role : ""}${h.notes ? " · " + h.notes : ""}`, id: "vh" + h.id });
    });
    // Event attendance
    (events || []).forEach((ev) => {
      (ev.regs || []).filter((r) => r.contactId === c.id).forEach((r) => {
        list.push({ date: ev.date, icon: "📅", label: r.attended ? "Attended event" : "Registered for event", detail: ev.name || ev.title || "", id: "ev" + ev.id + r.id });
      });
    });
    // Activity log entries mentioning this contact
    (activityLog || []).filter((a) => a.who === name).forEach((a) => {
      list.push({ date: (a.ts || "").slice(0, 10), icon: "📋", label: a.kind || "Activity", detail: a.desc, id: "al" + a.id });
    });
    // Communication log
    (c.commLog || []).forEach((entry, i) => {
      list.push({ date: entry.date, icon: entry.type === "call" ? "📞" : entry.type === "email" ? "✉" : entry.type === "meeting" ? "🤝" : "💬", label: (entry.type || "Note").charAt(0).toUpperCase() + (entry.type || "note").slice(1), detail: entry.note, id: "cl" + i });
    });
    // Sort on the NORMALIZED date. Payment/donation records can still carry
    // legacy "Aug 12, 2026" strings, and comparing those against ISO dates as
    // plain text shuffles the timeline into the wrong order.
    list.sort((a, b) => (toISODate(b.date) || b.date || "").localeCompare(toISODate(a.date) || a.date || ""));
    return list;
  }, [c, donations, payments, volHours, events, activityLog]);
  const shown = expanded ? items : items.slice(0, 8);
  if (items.length === 0) return null;
  return (
    <Panel T={T} title="Timeline" head={<Badge T={T}>{items.length}</Badge>}>
      {shown.map((it) => (
        <div key={it.id} style={{ display: "flex", gap: 10, padding: "7px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
          <span style={{ flexShrink: 0, fontSize: 15 }}>{it.icon}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: T.text }}>{it.label}</div>
            <div style={{ color: T.textMuted, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.detail}</div>
          </div>
          <span style={{ flexShrink: 0, fontSize: 11, color: T.textDim, whiteSpace: "nowrap" }}>{fmtAnyDate(it.date)}</span>
        </div>
      ))}
      {items.length > 8 && !expanded && <button onClick={() => setExpanded(true)} style={linkBtn(T)}>Show all {items.length} entries</button>}
    </Panel>
  );
}

// ── Communication Log: record calls, emails, meetings, notes per contact ──
function CommLogPanel({ T, contact, saveContact }) {
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState("call");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayISO());
  const log = contact.commLog || [];
  const add = () => {
    if (!note.trim()) return;
    const entry = { date, type, note: note.trim() };
    saveContact({ ...contact, commLog: [entry, ...log] });
    setNote(""); setAdding(false);
  };
  const remove = (i) => { appConfirm("Remove this logged interaction?").then((ok) => { if (ok) saveContact({ ...contact, commLog: log.filter((_, j) => j !== i) }); }); };
  return (
    <Panel T={T} title="Communication log" head={<button onClick={() => setAdding(!adding)} style={linkBtn(T)}>{adding ? "Cancel" : "+ Log"}</button>}>
      {adding && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12, padding: 10, background: T.surfaceAlt, borderRadius: T.radiusMd }}>
          <div style={{ display: "flex", gap: 8 }}>
            <select value={type} onChange={(e) => setType(e.target.value)} style={{ border: "1px solid " + T.border, borderRadius: T.radiusSm, background: T.surface, padding: "6px 8px", fontSize: 13, color: T.text }}>
              <option value="call">Phone call</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="note">Note</option>
            </select>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ border: "1px solid " + T.border, borderRadius: T.radiusSm, background: T.surface, padding: "6px 8px", fontSize: 13, color: T.text }} />
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="What was discussed?" style={{ border: "1px solid " + T.border, borderRadius: T.radiusSm, background: T.surface, padding: "8px 10px", fontSize: 13, color: T.text, resize: "vertical" }} />
          <button onClick={add} disabled={!note.trim()} style={{ ...btn(T, "primary", "sm"), alignSelf: "flex-end", opacity: note.trim() ? 1 : 0.5 }}>Save</button>
        </div>
      )}
      {log.length === 0 && !adding && <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No logged interactions yet.</p>}
      {log.map((entry, i) => (
        <div key={i} style={{ display: "flex", gap: 10, padding: "7px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
          <span style={{ flexShrink: 0, fontSize: 14 }}>{entry.type === "call" ? "📞" : entry.type === "email" ? "✉" : entry.type === "meeting" ? "🤝" : "💬"}</span>
          <div style={{ flex: 1 }}>
            <div style={{ color: T.text }}>{entry.note}</div>
            <div style={{ fontSize: 11, color: T.textDim }}>{fmtAnyDate(entry.date)} · {entry.type}</div>
          </div>
          <button onClick={() => remove(i)} style={{ ...linkBtn(T), color: T.red, fontSize: 11, flexShrink: 0 }}>Remove</button>
        </div>
      ))}
    </Panel>
  );
}

// ── Organizations a person is connected to ─────────────────────────────────
// Used in TWO places with the same UI so there's only one way to do this:
//   \u2022 the contact's page  \u2014 onChange={saveContact}, saves immediately
//   \u2022 the contact's edit form \u2014 onChange={setC}, stages until Save
// The search is NEVER disabled. It used to switch off when no contact had
// Type = "Organization" \u2014 which is the normal state after a CSV import,
// since every imported row comes in as an Individual. The box simply would
// not accept a click and said nothing useful, so the whole feature looked
// broken. Now you can always type, and if the organization isn't a contact
// yet you can create it from right here.
function OrgLinksPanel({ T, person, contacts, onChange, createOrg, openContact }) {
  const links = orgLinksOf(person);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  // Search EVERY contact, not just ones already typed as "Organization".
  // Deciding for the user which of their records "count" as an organization
  // was wrong: depending on how a record was entered or imported it might be
  // typed Individual, carry a person's name alongside the business name, or
  // have no type at all \u2014 and it would silently never appear, leaving only
  // "Create", which would make a duplicate of something they already had.
  // Now everything is findable; organizations sort first, and connecting a
  // record that isn't typed as one marks it as an organization.
  const pool = (contacts || []).filter((x) => x.id !== person.id && !links.some((l) => l.contactId === x.id));
  const isOrg = (x) => x.type === "Organization";
  const hasOrgName = (x) => !!(x.org || "").trim();
  const ql = q.trim().toLowerCase();
  const hay = (o) => `${fullName(o)} ${o.org || ""} ${o.first || ""} ${o.last || ""} ${o.city || ""} ${o.email || ""}`.toLowerCase();
  const rank = (x) => isOrg(x) ? 0 : hasOrgName(x) ? 1 : 2;
  const pick = (ql ? pool.filter((o) => hay(o).includes(ql)) : pool.filter((o) => isOrg(o) || hasOrgName(o)))
    .sort((a, b) => rank(a) - rank(b) || fullName(a).localeCompare(fullName(b)))
    .slice(0, 10);
  const exact = pool.some((o) => fullName(o).trim().toLowerCase() === ql || (o.org || "").trim().toLowerCase() === ql);
  const canCreate = !!ql && !exact && !!createOrg;
  // Label an entry by its organization name where it has one, so a record
  // stored as "Tom Whitaker / Whitaker & Sons Hardware" reads as the business.
  const orgLabel = (x) => (x.org || "").trim() || fullName(x);
  const subLabel = (x) => {
    const bits = [];
    if (!isOrg(x) && (x.first || x.last)) bits.push(`${(x.first || "").trim()} ${(x.last || "").trim()}`.trim());
    if (x.city) bits.push(x.city);
    if (!isOrg(x)) bits.push("mark as an organization");
    return bits.join(" \u00b7 ");
  };

  const connect = (orgId) => { onChange({ ...person, orgLinks: [...links, { contactId: orgId, title: "" }] }); setQ(""); setOpen(false); };
  // Connecting a record that isn't typed as an Organization marks it as one,
  // so it behaves like an organization everywhere else from then on.
  const connectAny = (o) => { if (!isOrg(o) && createOrg) createOrg({ ...o, type: "Organization" }); connect(o.id); };
  const createAndConnect = () => { const id = createOrg({ id: "c" + Date.now() + "-" + Math.random().toString(36).slice(2, 10), type: "Organization", org: q.trim(), first: "", last: "", email: "", cell: "", work: "", landline: "", addr1: "", addr2: "", city: "", state: "TX", zip: "", tags: [], family: [], level: "", status: "active", joined: todayISO(), renews: "", commPref: "Email", emailOptOut: false, notes: "" }); if (id) connect(id); };
  const remove = (orgId) => {
    const org = (contacts || []).find((x) => x.id === orgId);
    appConfirm(`Disconnect ${fullName(person) || "this contact"} from ${org ? fullName(org) : "this organization"}?\n\nNeither record is deleted \u2014 only the connection.`).then((ok) => {
      if (!ok) return;
      const next = { ...person, orgLinks: links.filter((l) => l.contactId !== orgId) };
      if (next.orgLink && next.orgLink.contactId === orgId) delete next.orgLink;
      onChange(next);
    });
  };
  const setTitleFor = (orgId, t) => {
    const next = { ...person, orgLinks: links.map((l) => l.contactId === orgId ? { ...l, title: t } : l) };
    if (next.orgLink && next.orgLink.contactId === orgId) next.orgLink = { ...next.orgLink, title: t };
    onChange(next);
  };
  const rowStyle = { display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: `1px solid ${T.border}`, padding: "9px 12px", fontSize: 13.5, color: T.text, cursor: "pointer" };
  return (
    <Panel T={T} title="Organizations" head={links.length > 0 ? <Badge T={T}>{links.length}</Badge> : null}>
      <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>Connect this person to any organization — a museum, business, agency, or group. The connection shows on both records, and you can add as many as you need. If the organization isn’t in your contacts yet, type its name and create it here.</p>
      <div style={{ position: "relative", marginBottom: links.length ? 14 : 0 }}>
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          placeholder="Search organizations, or type a new name…"
          style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
        {open && (pick.length > 0 || canCreate) && (
          <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 60, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadow, marginTop: 4, maxHeight: 280, overflowY: "auto" }}>
            {pick.map((o) => (
              <button key={o.id} onMouseDown={(e) => { e.preventDefault(); connectAny(o); }} style={rowStyle}>
                {"\uD83C\uDFDB\uFE0F "}{orgLabel(o)}
                {subLabel(o) ? <span style={{ color: T.textMuted, fontSize: 11.5 }}>{" \u00b7 " + subLabel(o)}</span> : null}
              </button>
            ))}
            {canCreate && (
              <button onMouseDown={(e) => { e.preventDefault(); createAndConnect(); }} style={{ ...rowStyle, borderBottom: "none", color: T.accent, fontWeight: 600 }}>
                {"+ Create \u201c" + q.trim() + "\u201d as a new organization"}
              </button>
            )}
          </div>
        )}
        {open && !pick.length && !canCreate && <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 60, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadow, marginTop: 4, padding: "10px 12px", fontSize: 12.5, color: T.textMuted }}>No contacts yet — add the organization as a contact first.</div>}
      </div>
      {links.map((l) => {
        const org = (contacts || []).find((x) => x.id === l.contactId);
        if (!org) return null;
        return (
          <div key={l.contactId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              {openContact
                ? <button onClick={() => openContact(org.id)} style={{ ...linkBtn(T), fontWeight: 600, fontSize: 13.5 }}>{fullName(org)}</button>
                : <div style={{ fontWeight: 600, fontSize: 13.5, color: T.text }}>{fullName(org)}</div>}
              <input value={l.title || ""} onChange={(e) => setTitleFor(l.contactId, e.target.value)} placeholder="Role at this organization (optional)" style={{ border: "none", background: "transparent", fontSize: 12, color: T.textMuted, outline: "none", padding: "2px 0", width: "100%" }} />
            </div>
            <button onClick={() => remove(l.contactId)} style={{ ...linkBtn(T), color: T.red, fontSize: 12, flexShrink: 0 }}>Disconnect</button>
          </div>
        );
      })}
    </Panel>
  );
}

// ── People connected to an organization (shown on the organization's page) ──
// The link itself is stored on each person; this panel edits it from the
// other side so a connection can be made from whichever record you're on.
function OrgPeoplePanel({ T, org, contacts, saveContact, openContact }) {
  const people = (contacts || []).filter((x) => x.type !== "Organization" && orgLinksOf(x).some((l) => l.contactId === org.id)).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const [adding, setAdding] = useState(false);
  const [pickId, setPickId] = useState("");
  const [title, setTitle] = useState("");
  const candidates = (contacts || []).filter((x) => x.type !== "Organization" && x.id !== org.id && !orgLinksOf(x).some((l) => l.contactId === org.id));
  const add = () => {
    const person = candidates.find((x) => x.id === pickId);
    if (!person) return;
    saveContact({ ...person, orgLinks: [...orgLinksOf(person), { contactId: org.id, title: title.trim() }] });
    setAdding(false); setPickId(""); setTitle("");
  };
  const remove = (person) => {
    appConfirm(`Disconnect ${fullName(person)} from ${fullName(org)}?\n\nNeither record is deleted \u2014 only the connection.`).then((ok) => {
      if (!ok) return;
      const next = { ...person, orgLinks: orgLinksOf(person).filter((l) => l.contactId !== org.id) };
      if (next.orgLink && next.orgLink.contactId === org.id) delete next.orgLink;
      saveContact(next);
    });
  };
  const fs = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 13, color: T.text, outline: "none" };
  return (
    <Panel T={T} title="People" head={<span style={{ display: "flex", gap: 8, alignItems: "center" }}>{people.length > 0 && <Badge T={T}>{people.length}</Badge>}<button onClick={() => setAdding((v) => !v)} style={linkBtn(T)}>{adding ? "Cancel" : "+ Connect a person"}</button></span>}>
      {adding && (
        <div style={{ marginBottom: 12, padding: 10, background: T.surfaceAlt, borderRadius: T.radiusMd }}>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Person</label>
          <MemberSearch T={T} contacts={candidates} value={pickId} onPick={setPickId} />
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", marginTop: 8, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 160px" }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Role (optional)</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Board member, Director…" style={{ ...fs, width: "100%", boxSizing: "border-box" }} />
            </div>
            <button onClick={add} disabled={!pickId} style={{ ...btn(T, "primary", "sm"), opacity: pickId ? 1 : 0.5 }}>Connect</button>
          </div>
        </div>
      )}
      {people.length === 0 && !adding && <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No one connected yet. Use “+ Connect a person” to link a contact who works here, sits on the board, or represents this organization.</p>}
      {people.map((p) => {
        const link = orgLinksOf(p).find((l) => l.contactId === org.id) || {};
        return (
          <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ minWidth: 0 }}>
              <button onClick={() => openContact(p.id)} style={{ ...linkBtn(T), fontWeight: 600, fontSize: 13.5 }}>{displayName(p)}</button>
              {link.title && <div style={{ fontSize: 12, color: T.textMuted }}>{link.title}</div>}
              {p.email && <div style={{ fontSize: 12, color: T.textDim }}>{p.email}</div>}
            </div>
            <button onClick={() => remove(p)} style={{ ...linkBtn(T), color: T.red, fontSize: 12, flexShrink: 0 }}>Disconnect</button>
          </div>
        );
      })}
    </Panel>
  );
}

function ContactAttachments({ T, contact, saveContact }) {
  const fileRef = React.useRef(null);
  const [viewing, setViewing] = useState(null); // attachment shown in the in-app viewer
  const files = contact.attachments || [];
  const onFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 5 * 1024 * 1024) { appAlert("That file is larger than 5 MB. Please attach a smaller file."); e.target.value = ""; return; }
    const reader = new FileReader();
    reader.onload = () => {
      const att = { id: "att" + Date.now(), name: f.name, type: f.type, size: f.size, data: String(reader.result), added: todayISO() };
      saveContact({ ...contact, attachments: [att, ...files] });
    };
    reader.readAsDataURL(f);
    e.target.value = "";
  };
  const remove = (id) => { appConfirm("Remove this attachment?").then((ok) => { if (ok) saveContact({ ...contact, attachments: files.filter((a) => a.id !== id) }); }); };
  const open = (a) => setViewing(a);
  const kb = (n) => n > 1024 * 1024 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  return (
    <Panel T={T} title="Attachments" head={<button onClick={() => fileRef.current && fileRef.current.click()} style={linkBtn(T)}>+ Add file</button>}>
      <input ref={fileRef} type="file" accept="image/*,application/pdf,.doc,.docx,.txt" onChange={onFile} style={{ display: "none" }} />
      {files.length === 0 ? (
        <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No files attached. Add signed forms, correspondence, or photos.</p>
      ) : files.map((a) => (
        <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
          <span style={{ fontSize: 18 }}>{(a.type || "").startsWith("image") ? "🖼️" : (a.type || "").includes("pdf") ? "📄" : "📎"}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.name}</div>
            <div style={muted2(T)}>{kb(a.size)} · {fmtDate(a.added)}</div>
          </div>
          <button onClick={() => open(a)} style={linkBtn(T)}>Open</button>
          <button onClick={() => remove(a.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
        </div>
      ))}
      <p style={tiny(T)}>Files are stored inside Hestia and included in backups. Keep them small; large files grow your data file.</p>
      {viewing && (
        <div onClick={() => setViewing(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.78)", zIndex: 70, display: "flex", flexDirection: "column", padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10, color: "#fff" }} onClick={(e) => e.stopPropagation()}>
            <span style={{ fontSize: 14, fontWeight: 700, flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{viewing.name}</span>
            <a href={viewing.data} download={viewing.name} style={{ ...btn(T, "secondary", "sm"), textDecoration: "none" }}>Download</a>
            <button onClick={() => setViewing(null)} style={btn(T, "secondary", "sm")}>Close</button>
          </div>
          <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, minHeight: 0, background: "#fff", borderRadius: T.radiusMd, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
            {(viewing.type || "").startsWith("image")
              ? <img src={viewing.data} alt={viewing.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
              : (viewing.type || "").includes("pdf")
                ? <iframe title={viewing.name} sandbox="allow-same-origin" src={viewing.data} style={{ border: 0, width: "100%", height: "100%" }} />
                : <div style={{ padding: 30, textAlign: "center", color: "#333" }}><div style={{ fontSize: 32, marginBottom: 10 }}>📎</div><div style={{ fontSize: 14, marginBottom: 12 }}>{viewing.name}</div><a href={viewing.data} download={viewing.name} style={{ ...btn(T), textDecoration: "none" }}>Download to open</a></div>}
          </div>
        </div>
      )}
    </Panel>
  );
}

// ── Spouse / partner (mutual link, shown on both records) ──────────────────
// onChange  \u2014 update THIS contact (saveContact on the contact page, setC in the edit form)
// saveOther \u2014 write the PARTNER's record. Always immediate: it's a separate
//             record, so it can't ride along with this form's Save/Cancel.
function SpousePanel({ T, contact, contacts, onChange, saveOther, onOpen }) {
  const sp = spouseOf(contact, contacts);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const ql = q.trim().toLowerCase();
  const pool = (contacts || []).filter((x) => x.id !== contact.id && x.type !== "Organization" && !x.spouseId);
  const matches = (ql ? pool.filter((x) => `${fullName(x)} ${x.preferred || ""} ${x.email || ""} ${x.city || ""}`.toLowerCase().includes(ql)) : pool).slice(0, 8);
  // Write BOTH records so the link exists from either side.
  const link = (other) => {
    onChange({ ...contact, spouseId: other.id });
    if (saveOther) saveOther({ ...other, spouseId: contact.id });
    setQ(""); setOpen(false);
  };
  const unlink = () => {
    appConfirm(`Remove the spouse/partner link between ${fullName(contact)} and ${fullName(sp)}?\n\nNeither contact is deleted \u2014 only the link.`).then((ok) => {
      if (!ok) return;
      const a = { ...contact }; delete a.spouseId; onChange(a);
      if (sp && saveOther) { const b = { ...sp }; delete b.spouseId; saveOther(b); }
    });
  };
  const rowStyle = { display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: `1px solid ${T.border}`, padding: "9px 12px", fontSize: 13.5, color: T.text, cursor: "pointer" };
  return (
    <Panel T={T} title="Spouse / partner">
      {sp ? (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "4px 0" }}>
            <div style={{ minWidth: 0 }}>
              <button onClick={() => onOpen && onOpen(sp.id)} style={{ ...linkBtn(T), fontWeight: 600, fontSize: 14 }}>{displayName(sp)}</button>
              {sp.email && <div style={{ fontSize: 12, color: T.textMuted }}>{sp.email}</div>}
            </div>
            <button onClick={unlink} style={{ ...linkBtn(T), color: T.red, fontSize: 12, flexShrink: 0 }}>Remove link</button>
          </div>
          <div style={{ marginTop: 10, padding: "9px 12px", background: T.surfaceAlt, borderRadius: T.radiusSm, fontSize: 12, color: T.textMuted, lineHeight: 1.55 }}>
            Letters can address them together with <b style={{ color: T.text }}>{"{household_name}"}</b> ({householdName(contact, contacts)}) or <b style={{ color: T.text }}>{"{household_salutation}"}</b> ({householdSalutation(contact, contacts)}). When generating a group mailing, tick <b style={{ color: T.text }}>One letter per household</b> so they get a single copy.
          </div>
        </>
      ) : (
        <>
          <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>Link a spouse or partner so letters can address them together and a group mailing can send one letter to the household instead of two.</p>
          <div style={{ position: "relative" }}>
            <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 180)}
              placeholder="Search contacts…"
              style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
            {open && matches.length > 0 && (
              <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 60, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadow, marginTop: 4, maxHeight: 260, overflowY: "auto" }}>
                {matches.map((x) => (
                  <button key={x.id} onMouseDown={(e) => { e.preventDefault(); link(x); }} style={rowStyle}>
                    {displayName(x)}{x.city ? <span style={{ color: T.textMuted, fontSize: 12 }}>{" \u00b7 " + x.city}</span> : null}
                  </button>
                ))}
              </div>
            )}
            {open && ql && matches.length === 0 && <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 60, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadow, marginTop: 4, padding: "10px 12px", fontSize: 12.5, color: T.textMuted }}>No match. Contacts already linked to someone else aren’t listed.</div>}
          </div>
        </>
      )}
    </Panel>
  );
}

function FamilyPanel({ T, contact, contacts, onChange, onOpen }) {
  const [adding, setAdding] = useState(false);
  const fam = (contact.family || []).map((id) => contacts.find((c) => c.id === id)).filter(Boolean);
  const candidates = contacts.filter((c) => c.id !== contact.id && !(contact.family || []).includes(c.id));
  const addMember = (id) => { onChange({ ...contact, family: [...(contact.family || []), id] }); setAdding(false); };
  const removeMember = (id) => {
    const m = contacts.find((x) => x.id === id);
    appConfirm(`Remove ${m ? fullName(m) : "this person"} from ${fullName(contact)}\u2019s family membership?\n\nTheir own contact record is not deleted.`).then((ok) => {
      if (ok) onChange({ ...contact, family: (contact.family || []).filter((x) => x !== id) });
    });
  };
  return (
    <Panel T={T} title="Family membership" head={<Badge T={T} tone={T.accent}>{fam.length + 1} on this membership</Badge>}>
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.5 }}>{fullName(contact)} is the primary member. Add the other people this family membership covers.</p>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
        <div><span style={{ fontSize: 13.5, fontWeight: 700 }}>{fullName(contact)}</span></div>
        <Badge T={T}>Primary</Badge>
      </div>
      {fam.map((m) => (
        <div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
          <button onClick={() => onOpen(m.id)} style={{ ...linkBtn(T), fontSize: 13.5, fontWeight: 600 }}>{fullName(m)}</button>
          <button onClick={() => removeMember(m.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
        </div>
      ))}
      {adding ? (
        <div style={{ marginTop: 12 }}>
          <MemberSearch T={T} contacts={candidates} value="" onPick={addMember} />
          <button onClick={() => setAdding(false)} style={{ ...linkBtn(T), marginTop: 8 }}>Cancel</button>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} style={{ ...btn(T, "secondary", "sm"), marginTop: 12 }}>+ Add family member</button>
      )}
    </Panel>
  );
}

// ── Contact create/edit form ──
function ContactEdit({ T, init, contactTags, contacts, onSave, onCancel, onCreateOrg, onSaveOther, customFields }) {
  const [c, setC] = useState(init);
  const allTags = contactTags || ["Member", "Donor", "Volunteer", "Vendor", "Board"];
  const set = (k, v) => setC({ ...c, [k]: v });
  const toggleTag = (t) => set("tags", (c.tags || []).includes(t) ? c.tags.filter((x) => x !== t) : [...(c.tags || []), t]);
  const isNew = init.email === "" && !init.first && !init.last && !init.org;
  // Organization affiliation — for Individuals, link to an Organization contact
  // Tabbed layout: extra sections (business affiliation, volunteer, custom fields)
  // live on their own tabs; Cancel/Save sit in the header so they're always visible.
  const [edTab, setEdTab] = useState("basics");
  const showBusiness = c.type === "Individual";
  const showVolunteer = (c.tags || []).includes("Volunteer");
  const showCustom = (customFields || []).length > 0;
  // Light-touch validation: block only a genuinely empty record (nothing to
  // identify the person by), and warn — not block — on a malformed email or
  // ZIP, since real data has odd cases and a hard block would trap people.
  // A spouse link touches the PARTNER's record too. Stage that change here and
  // apply it only when this form is saved, so Cancel can't leave a one-sided
  // link (partner pointing at someone who doesn't point back).
  const [pendingOthers, setPendingOthers] = useState([]);
  const stageOther = (other) => setPendingOthers((prev) => [...prev.filter((x) => x.id !== other.id), other]);
  const nameMissing = c.type === "Organization" ? !(c.org || "").trim() : !((c.first || "").trim() || (c.last || "").trim() || (c.org || "").trim());
  const emailBad = !!(c.email || "").trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((c.email || "").trim());
  const altEmailBad = !!(c.altEmail || "").trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((c.altEmail || "").trim());
  const zipBad = !!(c.zip || "").trim() && !/^\d{5}(-\d{4})?$/.test((c.zip || "").trim());
  const doSave = async () => {
    if (nameMissing) { appAlert(c.type === "Organization" ? "Give the organization a name before saving." : "Enter a first name, last name, or organization before saving."); return; }
    // Duplicate guard on NEW contacts only: catch the obvious repeat before it
    // becomes a cleanup job later. Matches on same email, or same last name +
    // same street address. Warns rather than blocks \u2014 households legitimately
    // share an address, and two people really can share a name.
    if (isNew) {
      const em = (c.email || "").trim().toLowerCase();
      const a1 = addrLine1(c).trim().toLowerCase();
      const ln = (c.last || "").trim().toLowerCase();
      const dupes = (contacts || []).filter((x) => x.id !== c.id && (
        (em && (x.email || "").trim().toLowerCase() === em) ||
        (ln && a1 && (x.last || "").trim().toLowerCase() === ln && addrLine1(x).trim().toLowerCase() === a1)
      )).slice(0, 5);
      if (dupes.length) {
        const who = dupes.map((x) => `\u2022 ${fullName(x)}${x.email ? " \u2014 " + x.email : ""}`).join("\n");
        const ok = await appConfirm(`This looks like it may already be in your contacts:\n\n${who}\n\nAdd ${fullName(c) || "this contact"} as a separate record anyway?`);
        if (!ok) return;
      }
    }
    const warns = [];
    if (emailBad) warns.push(`\u201c${c.email}\u201d doesn\u2019t look like a valid email address.`);
    if (altEmailBad) warns.push(`\u201c${c.altEmail}\u201d doesn\u2019t look like a valid alternate email address.`);
    if (zipBad) warns.push(`\u201c${c.zip}\u201d isn\u2019t a 5-digit (or ZIP+4) postal code.`);
    if (warns.length && !(await appConfirm(warns.join("\n") + "\n\nSave anyway?"))) return;
    // commit any staged partner records first, then this contact
    if (onSaveOther) pendingOthers.forEach((o) => onSaveOther(o));
    onSave({ ...c, cell: fmtPhone(c.cell), work: fmtPhone(c.work), landline: fmtPhone(c.landline) });
  };
  const tabBtn = (id, label) => (
    <button key={id} onClick={() => setEdTab(id)} style={{ border: "none", borderBottom: edTab === id ? `2px solid ${T.accent}` : "2px solid transparent", background: "none", color: edTab === id ? T.accent : T.textMuted, padding: "8px 4px", marginRight: 18, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{label}</button>
  );
  return (
    <Page T={T} title={isNew ? "New contact" : `Edit ${fullName(c) || "contact"}`} sub="Name, contact details, mailing address, and membership." back={onCancel}
      action={<><button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button><button onClick={doSave} style={btn(T)}>Save contact</button></>}>
      <div style={{ borderBottom: `1px solid ${T.border}`, marginBottom: 16 }}>
        {tabBtn("basics", "Basics")}
        {showBusiness && tabBtn("family", "Spouses & Family")}
        {showBusiness && tabBtn("business", "Organizations")}
        {showVolunteer && tabBtn("volunteer", "Volunteer")}
        {showCustom && tabBtn("custom", "Custom fields")}
      </div>
      {edTab === "basics" && <>
      <Panel T={T} title="Identity">
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <Select T={T} label="Type" value={c.type} onChange={(v) => set("type", v)} options={["Individual", "Organization"]} w={1} />
          {c.type === "Individual" ? (<>
            <Field T={T} label="Title" value={c.prefix || ""} onChange={(v) => set("prefix", v)} w={0.7} placeholder="Dr." />
            <Field T={T} label="First name" value={c.first} onChange={(v) => set("first", v)} w={1.5} />
            <Field T={T} label="Goes by" value={c.preferred || ""} onChange={(v) => set("preferred", v)} w={1} placeholder="Bob" />
            <Field T={T} label="Last name" value={c.last} onChange={(v) => set("last", v)} w={1.5} />
            <Field T={T} label="Suffix" value={c.suffix || ""} onChange={(v) => set("suffix", v)} w={0.7} placeholder="Jr." />
          </>) : (
            <Field T={T} label="Organization name" value={c.org} onChange={(v) => set("org", v)} w={3} />
          )}
        </div>
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <Field T={T} label="Email" value={c.email} onChange={(v) => set("email", v)} w={1.5} />
          <Field T={T} label="Alternate email" value={c.altEmail || ""} onChange={(v) => set("altEmail", v)} w={1.5} />
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Field T={T} label="Cell phone" value={c.cell} onChange={(v) => set("cell", v)} onBlur={() => set("cell", fmtPhone(c.cell))} w={1} />
          <Field T={T} label="Work phone" value={c.work} onChange={(v) => set("work", v)} onBlur={() => set("work", fmtPhone(c.work))} w={1} />
          <Field T={T} label="Landline" value={c.landline} onChange={(v) => set("landline", v)} onBlur={() => set("landline", fmtPhone(c.landline))} w={1} />
        </div>
      </Panel>
      <Panel T={T} title="Mailing address">
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <Field T={T} label="Address line 1" value={c.addr1} onChange={(v) => set("addr1", v)} w={2} />
          <Field T={T} label="Address line 2" value={c.addr2} onChange={(v) => set("addr2", v)} w={1} />
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Field T={T} label="City" value={c.city} onChange={(v) => set("city", v)} w={2} />
          <Field T={T} label="State" value={c.state} onChange={(v) => set("state", v)} w={0.6} />
          <Field T={T} label="ZIP" value={c.zip} onChange={(v) => set("zip", v)} w={1} />
        </div>
        <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 12, padding: "9px 11px", background: c.addressBad ? (T.redBg || "#fef2f2") : T.surfaceAlt, border: `1px solid ${c.addressBad ? (T.red || "#dc2626") : T.border}`, borderRadius: T.radiusSm, cursor: "pointer" }}>
          <input type="checkbox" checked={!!c.addressBad} onChange={(e) => set("addressBad", e.target.checked)} style={{ marginTop: 2, width: 15, height: 15, accentColor: T.red || "#dc2626", flexShrink: 0 }} />
          <span style={{ fontSize: 12.5, color: c.addressBad ? (T.red || "#dc2626") : T.textMuted, lineHeight: 1.5 }}>
            <b>Address is bad / undeliverable.</b> Checking this removes {fullName(c) || "this contact"} from letters, labels, envelopes, and postcards until it's unchecked — the address on file stays here so you can fix it without retyping.
          </span>
        </label>
      </Panel>
      <Panel T={T} title="Membership & preferences">
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          {/* Keep an unrecognized saved level in the list. Without this the
              select falls back to the first option, so opening and saving a
              contact whose level isn't configured (e.g. an imported "Senior
              Citizen") would silently rewrite it to something else. */}
          <Select T={T} label="Level" value={c.level || "None"} onChange={(v) => set("level", v === "None" ? "" : v)} options={["None", ...LEVELS.map((l) => ({ value: l.name, label: levelLabel(l) })), ...((c.level && !LEVELS.some((l) => l.name === c.level)) ? [{ value: c.level, label: `${c.level} (not a configured level)` }] : [])]} w={1.4} />
          <Select T={T} label="Status" value={c.status || "active"} onChange={(v) => set("status", v)} options={Array.from(new Set(["active", "due", "lapsed", "pending", "lifetime", ...(c.status ? [c.status] : [])]))} w={1} />
          <Field T={T} label="Member since" value={c.joined} onChange={(v) => set("joined", v)} type="date" w={1} />
          <Field T={T} label="Renews on" value={c.renews} onChange={(v) => set("renews", v)} type="date" w={1} />
        </div>
        {c.level && (() => {
          const lvl = LEVELS.find((l) => l.name === c.level);
          const base = lvl ? Number(lvl.dues) || 0 : 0;
          const on = hasDuesOverride(c);
          return (
            <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 12, flexWrap: "wrap" }}>
              <div style={{ flex: "0 0 200px" }}>
                <Field T={T} label="Custom dues amount (optional)" value={c.duesOverride ?? ""} onChange={(v) => set("duesOverride", v.replace(/[^0-9.]/g, ""))} placeholder={lvl ? `Level price ${money(base)}` : "0.00"} />
              </div>
              <div style={{ flex: "1 1 300px", fontSize: 12, color: on ? T.orange : T.textMuted, lineHeight: 1.5, paddingBottom: 8 }}>
                {on
                  ? <>This member is billed <strong>{money(Number(c.duesOverride))}</strong> instead of the {c.level} price{lvl ? <> ({money(base)})</> : null} — on invoices, renewals, and {"{amount_due}"}. <button onClick={() => set("duesOverride", "")} style={{ ...linkBtn(T), fontSize: 12 }}>Use level price</button></>
                  : <>Leave blank to bill the {c.level} price{lvl ? <> ({money(base)})</> : null}. Fill in to give this member a different standing rate.</>}
              </div>
            </div>
          );
        })()}
        {c.type !== "Organization" && (
          <div style={{ marginBottom: 12, padding: "11px 13px", background: T.surfaceAlt, border: `1px solid ${(c.tags || []).includes("Volunteer") ? T.accent : T.border}`, borderRadius: T.radiusMd }}>
            <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: T.text, cursor: "pointer", fontWeight: 600 }}>
              <input type="checkbox" checked={(c.tags || []).includes("Volunteer")} onChange={(e) => {
                const tags = (c.tags || []).filter((t) => t !== "Volunteer");
                setC(e.target.checked
                  ? { ...c, tags: [...tags, "Volunteer"], vol: { ...(c.vol || {}), status: (c.vol && c.vol.status) || "Active" } }
                  : { ...c, tags });
              }} style={{ width: 16, height: 16, accentColor: T.accent }} />
              <span>Volunteer</span>
            </label>
            <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0 25px", lineHeight: 1.5 }}>
              {(c.tags || []).includes("Volunteer")
                ? "On the Volunteers roster. Roles, skills, availability, and emergency contact are on the Volunteer tab above."
                : "Check to add this person to the Volunteers roster. Unchecking later takes them off the roster but keeps any hours already logged."}
            </p>
          </div>
        )}
        {(() => {
          const p = c.planned || {};
          const on = !!p.status;
          const setP = (patch) => setC({ ...c, planned: { ...p, ...patch } });
          return (
            <div style={{ marginBottom: 12, padding: "11px 13px", background: T.surfaceAlt, border: `1px solid ${on ? T.accent : T.border}`, borderRadius: T.radiusMd }}>
              <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: T.text, cursor: "pointer", fontWeight: 600 }}>
                <input type="checkbox" checked={on} onChange={(e) => setC(e.target.checked ? { ...c, planned: { type: "", amount: "", legacySociety: false, notes: "", since: todayISO(), ...(c.planned || {}), status: (c.planned && c.planned.status) || "Interested" } } : { ...c, planned: undefined })} style={{ width: 16, height: 16, accentColor: T.accent }} />
                <span>Planned gift (bequest or estate plan)</span>
              </label>
              {on && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <Select T={T} label="Status" value={p.status} onChange={(v) => setP({ status: v })} options={Array.from(new Set([...PLANNED_STATUSES, p.status]))} />
                    <Select T={T} label="Type" value={p.type || ""} onChange={(v) => setP({ type: v })} options={["", ...PLANNED_TYPES, ...(p.type && !PLANNED_TYPES.includes(p.type) ? [p.type] : [])]} />
                    <Field T={T} label="Estimated amount (if shared)" value={String(p.amount || "")} onChange={(v) => setP({ amount: v.replace(/[^0-9.]/g, "") })} placeholder="optional" />
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginTop: 10, cursor: "pointer" }}><input type="checkbox" checked={!!p.legacySociety} onChange={(e) => setP({ legacySociety: e.target.checked })} style={{ width: 15, height: 15, accentColor: T.accent }} />Recognize in the legacy society</label>
                  <div style={{ marginTop: 10 }}><Field T={T} label="Notes" value={p.notes || ""} onChange={(v) => setP({ notes: v })} placeholder="e.g. told the director at the spring social; attorney is ..." /></div>
                </div>
              )}
            </div>
          );
        })()}
        <div style={{ display: "flex", gap: 12, marginBottom: 14 }}>
          <Select T={T} label="Contact preference" value={c.commPref || "Email"} onChange={(v) => set("commPref", v)} options={Array.from(new Set(["Email", "Print", "Print only", "No contact", ...(c.commPref ? [c.commPref] : [])]))} w={1} />
          <div style={{ flex: 2 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Lists / tags</label>
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {allTags.length === 0 ? <span style={{ fontSize: 12.5, color: T.textDim }}>No lists yet — add some under Contacts → Manage lists.</span> : allTags.map((t) => (
                <button key={t} onClick={() => toggleTag(t)} style={{ border: `1px solid ${(c.tags || []).includes(t) ? T.accent : T.border}`, background: (c.tags || []).includes(t) ? T.accentSoft : T.surfaceAlt, color: (c.tags || []).includes(t) ? T.accent : T.textMuted, padding: "7px 13px", borderRadius: 99, fontSize: 12.5, fontWeight: 600 }}>{t}</button>
              ))}
            </div>
          </div>
        </div>
        <div style={{ marginBottom: 14, padding: "11px 13px", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd }}>
          <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: T.text, cursor: "pointer" }}>
            <input type="checkbox" checked={!!c.emailOptOut} onChange={(e) => set("emailOptOut", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
            <span>Exclude from email sends (Email in batches / Batch Email)</span>
          </label>
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0 25px", lineHeight: 1.5 }}>When checked, Hestia leaves this contact out of every batch email run, including emailed invoices. They can still receive printed mail.</p>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", marginTop: 12 }}>
            <input type="checkbox" checked={!!c.deceased} onChange={(e) => set("deceased", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 2 }} />
            <span>Deceased</span>
          </label>
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0 25px", lineHeight: 1.5 }}>Keeps the record and their full giving history, but removes them from every mailing, label, envelope, postcard, and batch email — so no letter goes out to someone who has died. Their past gifts still count in reports.</p>
        </div>
        <div>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Notes</label>
          <textarea value={c.notes} onChange={(e) => set("notes", e.target.value)} rows={2} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical" }} />
        </div>
      </Panel>
      </>}
      {edTab === "family" && showBusiness && (<>
        <SpousePanel T={T} contact={c} contacts={contacts} onChange={(next) => setC(next)} saveOther={stageOther} />
        <div style={{ height: 14 }} />
        <FamilyPanel T={T} contact={c} contacts={contacts} onChange={(next) => setC(next)} />
      </>)}
      {edTab === "business" && showBusiness && (
        <OrgLinksPanel T={T} person={c} contacts={contacts} onChange={(next) => setC(next)} createOrg={onCreateOrg} />
      )}
      {edTab === "volunteer" && (c.tags || []).includes("Volunteer") && (() => {
        const v = c.vol || {};
        const setVol = (k, val) => set("vol", { ...v, [k]: val });
        const toggleVol = (k, item) => setVol(k, (v[k] || []).includes(item) ? v[k].filter((x) => x !== item) : [...(v[k] || []), item]);
        const chip = (on) => ({ border: `1px solid ${on ? T.accent : T.border}`, background: on ? T.accentSoft : T.surface, color: on ? T.accent : T.textMuted, padding: "7px 13px", borderRadius: 99, fontSize: 12.5, fontWeight: 600, cursor: "pointer" });
        return (
          <Panel T={T} title="Volunteer details">
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
              <Select T={T} label="Volunteer status" value={v.status || "Active"} onChange={(x) => setVol("status", x)} options={VOL_STATUS} />
              <Field T={T} label="Volunteer since" value={v.startDate || ""} onChange={(x) => setVol("startDate", x)} type="date" />
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, marginBottom: 7 }}>Roles they'll take on</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 14 }}>
              {VOL_ROLES.map((r) => <button key={r} onClick={() => toggleVol("roles", r)} style={chip((v.roles || []).includes(r))}>{r}</button>)}
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, marginBottom: 7 }}>Skills</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 14 }}>
              {VOL_SKILLS.map((s) => <button key={s} onClick={() => toggleVol("skills", s)} style={chip((v.skills || []).includes(s))}>{s}</button>)}
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, marginBottom: 7 }}>Availability</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 12 }}>
              {VOL_DAYS.map((d) => <button key={d} onClick={() => toggleVol("days", d)} style={chip((v.days || []).includes(d))}>{d}</button>)}
            </div>
            <div style={{ maxWidth: 280, marginBottom: 14 }}><Select T={T} label="How often" value={v.freq || ""} onChange={(x) => setVol("freq", x)} options={["", ...VOL_FREQ]} /></div>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", marginBottom: 14 }}>
              <input type="checkbox" checked={!!v.bgCheck} onChange={(e) => setVol("bgCheck", e.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
              <span style={{ fontSize: 13.5, fontWeight: 600 }}>Background check / minimum qualifications on file</span>
            </label>
            {v.bgCheck && (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "-4px 0 14px 27px" }}>
                <div style={{ flex: "0 0 180px" }}><Field T={T} label="Checked on" value={v.bgCheckDate || ""} onChange={(x) => setVol("bgCheckDate", toISODate(x) || x)} type="date" /></div>
                <div style={{ flex: "0 0 180px" }}><Field T={T} label="Renew by (optional)" value={v.bgCheckExpires || ""} onChange={(x) => setVol("bgCheckExpires", toISODate(x) || x)} type="date" /></div>
                <div style={{ flex: "1 1 200px", fontSize: 11.5, color: T.textMuted, alignSelf: "flex-end", paddingBottom: 9 }}>With a renew-by date, the Dashboard warns 30 days ahead.</div>
              </div>
            )}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
              <Field T={T} label="Emergency contact name" value={v.emergencyName || ""} onChange={(x) => setVol("emergencyName", x)} />
              <Field T={T} label="Emergency contact phone" value={v.emergencyPhone || ""} onChange={(x) => setVol("emergencyPhone", x)} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Causes they feel strongly about</label>
              <textarea value={v.causes || ""} onChange={(e) => setVol("causes", e.target.value)} rows={2} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical", boxSizing: "border-box" }} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>How they want to help</label>
              <textarea value={v.joy || ""} onChange={(e) => setVol("joy", e.target.value)} rows={2} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical", boxSizing: "border-box" }} />
            </div>
            <Field T={T} label="Buddy / team preference" value={v.buddy || ""} onChange={(x) => setVol("buddy", x)} />
            <div style={{ marginTop: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Volunteer notes</label>
              <textarea value={v.notes || ""} onChange={(e) => setVol("notes", e.target.value)} rows={2} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical", boxSizing: "border-box" }} />
            </div>
          </Panel>
        );
      })()}
      {edTab === "custom" && (customFields || []).length > 0 && (
        <Panel T={T} title="Custom fields">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {(customFields || []).map((f) => {
              const val = (c.customData || {})[f.id] || "";
              const setVal = (v) => setC({ ...c, customData: { ...(c.customData || {}), [f.id]: v } });
              if (f.type === "select") return <Select key={f.id} T={T} label={f.label} value={val} onChange={setVal} options={["", ...(f.options || []).filter(Boolean)]} w={1} />;
              if (f.type === "date") return <div key={f.id} style={{ flex: 1, minWidth: 140 }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{f.label}</label><input type="date" value={val} onChange={(e) => setVal(e.target.value)} style={{ width: "100%", border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, boxSizing: "border-box" }} /></div>;
              if (f.type === "number") return <Field key={f.id} T={T} label={f.label} value={val} onChange={setVal} type="number" w={1} />;
              return <Field key={f.id} T={T} label={f.label} value={val} onChange={setVal} w={1} />;
            })}
          </div>
        </Panel>
      )}
    </Page>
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







