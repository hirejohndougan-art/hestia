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


// ════ DASHBOARD ════
// ── Giving Trends: 12-month bar chart of donations + dues ──
function GivingTrends({ T, donations, payments }) {
  const months = useMemo(() => {
    const now = new Date(); const out = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
      const gifts = (donations || []).filter((g) => (g.date || "").startsWith(key)).reduce((a, g) => a + (Number(g.amount) || 0), 0);
      const dues = (payments || []).filter((p) => p.src === "dues" && (p.date || "").startsWith(key)).reduce((a, p) => a + (Number(p.amt) || 0), 0);
      out.push({ label, gifts, dues, total: gifts + dues });
    }
    return out;
  }, [donations, payments]);
  const max = Math.max(1, ...months.map((m) => m.total));
  return (
    <Panel T={T} title="Giving trends (12 months)">
      <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 120 }}>
        {months.map((m) => (
          <div key={m.label} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
            <div style={{ width: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", height: 100 }}>
              {m.dues > 0 && <div title={"Dues: " + money(m.dues)} style={{ height: Math.max(2, (m.dues / max) * 100), background: T.accent, borderRadius: "3px 3px 0 0", minWidth: 6 }} />}
              {m.gifts > 0 && <div title={"Donations: " + money(m.gifts)} style={{ height: Math.max(2, (m.gifts / max) * 100), background: T.green, borderRadius: m.dues > 0 ? "0" : "3px 3px 0 0", minWidth: 6 }} />}
            </div>
            <span style={{ fontSize: 8, color: T.textDim, whiteSpace: "nowrap" }}>{m.label}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 8, fontSize: 11, color: T.textMuted }}>
        <span><span style={{ display: "inline-block", width: 10, height: 10, background: T.accent, borderRadius: 2, marginRight: 4 }} />Dues</span>
        <span><span style={{ display: "inline-block", width: 10, height: 10, background: T.green, borderRadius: 2, marginRight: 4 }} />Donations</span>
      </div>
    </Panel>
  );
}

function Dashboard({ T, go, contacts, donations, payments, stock, grants, tasks, documents, startRenewals, startNoAddressEmail }) {
  const ctx = React.useContext(HestiaCtx);
  const cs = contacts || []; const ds = donations || []; const st = stock || [];
  const members = cs.filter((c) => c.level && !c.deceased);
  const activeMembers = members.filter((c) => c.status === "active" || c.status === "lifetime").length;
  const due = members.filter((c) => c.status === "due").length;
  const lapsed = members.filter((c) => c.status === "lapsed").length;
  const lifetime = members.filter((c) => c.level === "Life" || c.status === "lifetime").length;
  // Members a mailing can't reach (no address, or one flagged bad) but who DO have
  // an email on file — the exact group to follow up with by email instead of paper.
  const noAddrHasEmail = members.filter((c) => !hasMailingAddress(c) && !!(c.email || "").trim());
  // "This year" means the current calendar year — the label on the stat says so.
  const thisYear = String(new Date().getFullYear());
  const giving = ds.filter((d) => (d.date || "").startsWith(thisYear)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const soon = (() => { const t0 = new Date(); t0.setHours(0, 0, 0, 0); const in30 = new Date(t0.getTime() + 30 * 864e5); return members.filter((c) => { const r = dayStart(c.renews); return r && r >= t0 && r <= in30; }).length; })();

  // ── "Needs attention": pull every time-sensitive item into one actionable list ──
  const attention = (() => {
    const now = new Date(); now.setHours(0, 0, 0, 0);
    // dayStart() parses YYYY-MM-DD as LOCAL midnight; new Date(iso) would be UTC and drift by a day in the evening.
    const days = (d) => { const x = dayStart(d) || new Date(d); return Math.round((x - now) / 864e5); };
    const items = [];
    // renewals due / overdue
    const lapsing = members.filter((c) => c.renews && !isNaN(new Date(c.renews)) && days(c.renews) <= 30);
    if (lapsing.length) items.push({ key: "renew", tone: lapsing.some((c) => days(c.renews) < 0) ? T.red : T.orange, icon: "🎟️", label: `${lapsing.length} membership${lapsing.length === 1 ? "" : "s"} due for renewal within 30 days`, action: () => startRenewals ? startRenewals() : go("membership") });
    // lapsed members
    if (lapsed) items.push({ key: "lapsed", tone: T.red, icon: "⚠", label: `${lapsed} lapsed member${lapsed === 1 ? "" : "s"} to win back`, action: () => go("membership") });
    // reachable-by-email-only members — the ones a mailing alone would miss
    // statuses that disagree with renewal dates (same rule as the review report, 30-day grace)
    const statusDrift = members.filter((c) => c.status !== "lifetime" && c.level !== "Life").filter((c) => {
      const r = dayStart(c.renews); if (!r) return false;
      const dd = Math.round((r - (() => { const x = new Date(); x.setHours(0,0,0,0); return x; })()) / 864e5);
      const should = dd < -30 ? "lapsed" : dd <= 0 ? "due" : "active";
      if (should === c.status) return false;
      if (should === "active" && c.status !== "due" && c.status !== "lapsed") return false;
      return true;
    }).length;
    if (statusDrift) items.push({ key: "statusdrift", tone: T.orange, icon: "🔁", label: `${statusDrift} member${statusDrift === 1 ? "'s status doesn't" : "s' statuses don't"} match ${statusDrift === 1 ? "their" : "their"} renewal date${statusDrift === 1 ? "" : "s"} — review`, action: () => go("reports-contact") });
    if (noAddrHasEmail.length) items.push({ key: "noaddr", tone: T.accent, icon: "✉", label: `${noAddrHasEmail.length} member${noAddrHasEmail.length === 1 ? "" : "s"} can't get mail (no address on file) but ${noAddrHasEmail.length === 1 ? "has" : "have"} email — send them something?`, action: () => startNoAddressEmail && startNoAddressEmail(noAddrHasEmail.map((c) => c.id), `No mailing address (${noAddrHasEmail.length})`) });
    // grant deadlines + report-due dates + incomplete checklist items
    const gr = grants || [];
    const grantAlerts = [];
    for (const g of gr) {
      const cl = g.checklist || {};
      for (const arr of Object.values(cl)) for (const it of (arr || [])) if (!it.done && it.due && days(it.due) <= 30) grantAlerts.push(days(it.due));
      if (g.reportDue && days(g.reportDue) <= 30) grantAlerts.push(days(g.reportDue));
    }
    if (grantAlerts.length) items.push({ key: "grants", tone: grantAlerts.some((d) => d < 0) ? T.red : T.orange, icon: "📜", label: `${grantAlerts.length} grant deadline${grantAlerts.length === 1 ? "" : "s"} within 30 days`, action: () => go("grants") });
    // documents expiring
    const docs = documents || [];
    const expiring = docs.filter((d) => d.expiry && days(d.expiry) <= 30).length;
    if (expiring) items.push({ key: "docs", tone: docs.some((d) => d.expiry && days(d.expiry) < 0) ? T.red : T.orange, icon: "📄", label: `${expiring} document${expiring === 1 ? "" : "s"} expiring or past review`, action: () => go("documents") });
    // open tasks due
    const tk = tasks || [];
    const tasksDue = tk.filter((t) => !t.done && t.due && days(t.due) <= 7).length;
    if (tasksDue) items.push({ key: "tasks", tone: tk.some((t) => !t.done && t.due && days(t.due) < 0) ? T.red : T.orange, icon: "☑️", label: `${tasksDue} task${tasksDue === 1 ? "" : "s"} due this week`, action: () => go("tasks") });
    // donations needing acknowledgment
    const ackNeeded = ds.filter((d) => !d.ack && !d.anonymous && d.contact !== "Anonymous").length;
    if (ackNeeded) items.push({ key: "ack", tone: T.accent, icon: "✉", label: `${ackNeeded} donation${ackNeeded === 1 ? "" : "s"} need a thank-you`, action: () => go("contacts") });
    // volunteer background checks expired or due within 30 days
    const bg = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && (!c.vol || c.vol.status !== "Inactive")).map((c) => bgCheckState(c.vol)).filter((x) => x.state === "expired" || x.state === "soon");
    if (bg.length) items.push({ key: "bgcheck", tone: bg.some((x) => x.state === "expired") ? T.red : T.orange, icon: "🛡️", label: `${bg.length} volunteer background check${bg.length === 1 ? "" : "s"} expired or due within 30 days`, action: () => go("reports-contact") });
    // cash and checks not yet deposited (only once deposits are being tracked)
    if ((ctx.deposits || []).length) {
      const done = new Set((ctx.deposits || []).flatMap((d) => (d.items || []).map((i) => i.kind + ":" + i.id)));
      const undep = incomeRows(payments, donations).filter((r) => !r.noncash && isCashOrCheck(r.method) && r.amount !== 0 && !done.has(r.kind + ":" + r.id));
      if (undep.length) items.push({ key: "deposit", tone: T.accent, icon: "🏦", label: `${money(undep.reduce((a, r) => a + r.amount, 0))} in cash and checks not yet deposited (${undep.length} item${undep.length === 1 ? "" : "s"})`, action: () => go("reports-financial") });
    }
    // open research requests older than two weeks
    const staleRR = (ctx.researchRequests || []).filter((r) => !["Answered", "Closed"].includes(r.status) && days(r.received) < -14).length;
    if (staleRR) items.push({ key: "research", tone: T.orange, icon: "🔎", label: `${staleRR} research request${staleRR === 1 ? "" : "s"} open more than two weeks`, action: () => go("research") });
    return items;
  })();
  const ackNeeded = ds.filter((d) => !d.ack && !d.anonymous && d.contact !== "Anonymous").length;
  const lowStock = st.filter((p) => p.stock <= 3);
  const fmtK = (n) => n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : money(n);
  return (
    <Page T={T} title="Dashboard" help={HELP.dash} sub="The state of the society at a glance.">
      {attention.length > 0 && (
        <Panel T={T} title="Needs attention">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {attention.map((a) => (
              <button key={a.key} onClick={a.action} style={{ display: "flex", alignItems: "center", gap: 11, width: "100%", textAlign: "left", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderLeft: `3px solid ${a.tone}`, borderRadius: T.radiusMd, padding: "10px 13px", cursor: "pointer" }}>
                <span style={{ fontSize: 16, flexShrink: 0 }}>{a.icon}</span>
                <span style={{ flex: 1, fontSize: 13.5, color: T.text }}>{a.label}</span>
                <span style={{ fontSize: 12, color: a.tone, fontWeight: 700, flexShrink: 0 }}>Review →</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={cs.length} l="Contacts" onClick={() => go("contacts")} />
        <Stat T={T} n={activeMembers} l="Active members" onClick={() => go("contacts")} />
        <Stat T={T} n={fmtK(giving)} l="Giving this year" onClick={() => go("recordsreports")} />
        <Stat T={T} n={soon} l="Lapsing soon" tone={soon ? T.orange : undefined} onClick={() => go("letters")} />
      </div>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={due} l="Dues due" tone={due ? T.orange : undefined} sm onClick={() => go("contacts")} />
        <Stat T={T} n={lapsed} l="Lapsed" sm onClick={() => go("contacts")} />
        <Stat T={T} n={lifetime} l="Lifetime" sm onClick={() => go("contacts")} />
        <Stat T={T} n={ds.length} l="Donations recorded" sm onClick={() => go("recordsreports")} />
        <Stat T={T} n={ackNeeded} l="Acks needed" tone={ackNeeded ? T.red : undefined} sm onClick={() => go("contacts")} />
      </div>
      <div className="two-col" style={two}>
        <GivingTrends T={T} donations={donations} payments={payments} />
        <Panel T={T} title="Society at a glance">
          <KV T={T} k="Contacts" v={cs.length} />
          <KV T={T} k="Members" v={members.length} />
          <KV T={T} k="Active members" v={activeMembers} />
          <KV T={T} k="Donations recorded" v={ds.length} />
          <KV T={T} k="Giving this year" v={money(giving)} />
          <KV T={T} k="Total giving (all time)" v={money(ds.reduce((a, d) => a + (Number(d.amount) || 0), 0))} />
          <KV T={T} k="Shop items" v={st.length} />
        </Panel>
      </div>
    </Page>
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

// ── set/edit a recurring or campaign pledge for a contact (in-app modal; window.prompt doesn't work in Electron) ──
function PledgeModal({ T, contact, onSave, onClose }) {
  const p = contact.pledge || null;
  const [amount, setAmount] = useState(p ? String(p.amount || "") : "");
  const [frequency, setFrequency] = useState(p ? (p.frequency || "monthly") : "monthly");
  const [total, setTotal] = useState(p && p.total ? String(p.total) : "");
  const [start, setStart] = useState(p && p.start ? p.start : todayISO());
  const input = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const save = () => {
    const amt = Number(amount) || 0;
    if (amt <= 0) { appAlert("Enter a pledge amount greater than zero, or use Remove to clear the pledge."); return; }
    onSave({ amount: amt, frequency: (frequency || "monthly").toLowerCase(), total: Number(total) || 0, start: start || todayISO() });
  };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{p ? "Edit pledge" : "Set pledge"}</div>
        <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 16 }}>{fullName(contact)}</div>

        <label style={lblS(T)}>Amount per payment</label>
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="e.g. 25" autoFocus style={input} />

        <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>How often</label>
            <select value={frequency} onChange={(e) => setFrequency(e.target.value)} style={input}>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Start date</label>
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} style={input} />
          </div>
        </div>

        <label style={{ ...lblS(T), marginTop: 12 }}>Campaign / yearly total <span style={{ fontWeight: 400, color: T.textDim }}>(optional)</span></label>
        <input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" placeholder="e.g. 300 — leave blank if open-ended" style={input} />
        <p style={tiny(T)}>Progress counts gifts recorded on or after the start date. Record each payment as a normal donation.</p>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 18 }}>
          <div>{p && <button onClick={() => onSave(null)} style={{ ...btn(T, "secondary"), color: T.red }}>Remove pledge</button>}</div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={save} style={btn(T)}>{p ? "Save changes" : "Set pledge"}</button>
          </div>
        </div>
      </div>
    </div>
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

// ── Renew membership modal — proper top-level component so hooks are always called ──
function RenewModal({ T, contact: rc, duesOf, nextRenewDate, proratedDues, saveContact, setPayments, addActivity, onClose }) {
  const levelDues = hasDuesOverride(rc) ? Number(rc.duesOverride) : duesOf(rc.level);
  const today = todayISO();
  const newRenews = nextRenewDate(rc.level);
  // Editable, prefilled from the level. If the level doesn't match a configured
  // level this comes up $0 — the person must type the real amount rather than
  // have a $0 "payment" quietly recorded.
  const [rdAmt, setRdAmt] = React.useState(levelDues ? String(levelDues) : "");
  const amt = Number(rdAmt) || 0;
  const [rdDate, setRdDate] = React.useState(today);
  const [rdNewRenews, setRdNewRenews] = React.useState(newRenews || "");
  const [rdMethod, setRdMethod] = React.useState("Cash");
  const [rdCheckNum, setRdCheckNum] = React.useState("");
  const [rdNote, setRdNote] = React.useState("");
  const commit = () => {
    if (amt <= 0) { appAlert(levelDues ? "Enter the dues amount paid." : `\u201c${rc.level}\u201d isn\u2019t one of your configured membership levels, so no dues amount is on file. Enter the amount paid, or fix the level under Settings \u2192 Membership Levels first.`); return; }
    saveContact({ ...rc, status: "active", renews: rdNewRenews || rc.renews });
    if (setPayments) setPayments((prev) => [{
      id: "pay" + Date.now() + Math.random().toString(36).slice(2,5),
      who: fullName(rc), contact: rc.id, what: `${rc.level} membership dues`,
      amt, type: rdMethod, date: rdDate, src: "dues", checkNumber: rdCheckNum.trim() || undefined, note: rdNote || undefined
    }, ...prev]);
    if (addActivity) addActivity({ kind: "renewal", who: fullName(rc), desc: `Renewed ${rc.level} membership. Dues ${money(amt)} paid by ${rdMethod} on ${rdDate}. Renews: ${rdNewRenews || "—"}.` });
    onClose();
  };
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{text}</label>;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 28, width: 380, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 2 }}>Renew membership</div>
        <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 18 }}>{fullName(rc)} · {rc.level}{levelDues ? ` — ${money(levelDues)}` : ""}{hasDuesOverride(rc) ? " (custom rate)" : ""}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          <div>{lbl("Payment date")}<input type="date" value={rdDate} onChange={(e) => setRdDate(e.target.value)} style={fs} /></div>
          <div>{lbl("Dues amount")}<input value={rdAmt} onChange={(e) => setRdAmt(e.target.value)} inputMode="decimal" placeholder="0.00" style={{ ...fs, fontSize: 15, fontWeight: 700 }} />
            {!levelDues && <div style={{ fontSize: 11.5, color: T.orange, marginTop: 4 }}>No dues on file for level \u201c{rc.level}\u201d \u2014 enter the amount paid.</div>}
            {!!levelDues && amt > 0 && amt !== levelDues && <div style={{ fontSize: 11.5, color: T.orange, marginTop: 4 }}>Different from their usual {money(levelDues)} — this payment only. <button type="button" onClick={() => setRdAmt(String(levelDues))} style={{ ...linkBtn(T), fontSize: 11.5 }}>Reset</button></div>}
            {!!levelDues && (amt === levelDues || !amt) && <div style={{ fontSize: 11, color: T.textMuted, marginTop: 3 }}>Type a different amount to override it for this payment only.</div>}
          </div>
          <div>{lbl("Payment method")}
            <select value={rdMethod} onChange={(e) => setRdMethod(e.target.value)} style={fs}>
              {["Cash","Check","Credit card","Online","In-kind","Other"].map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>{lbl("New renewal date")}
            <input type="date" value={rdNewRenews} onChange={(e) => setRdNewRenews(e.target.value)} style={fs} />
            <div style={{ fontSize: 11, color: T.textMuted, marginTop: 3 }}>Defaults to one term from today. Edit if needed.</div>
            {(() => {
              // Proration is offered, never applied silently: if the renewal date
              // is set short of a full term (a mid-cycle join on a shared renewal
              // date), show the pro-rated figure and let the person take it.
              const pr = proratedDues && rdNewRenews ? proratedDues(rc.level, rdNewRenews, levelDues) : null;
              if (!pr || pr.amount === amt) return null;
              return (
                <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11.5, color: T.textMuted }}>
                  <span>Short of a full term \u2014 pro-rated for {pr.months} month{pr.months === 1 ? "" : "s"}: <b style={{ color: T.text }}>{money(pr.amount)}</b> (full: {money(pr.full)})</span>
                  <button type="button" onClick={() => setRdAmt(String(pr.amount))} style={{ ...linkBtn(T), fontSize: 11.5 }}>Use pro-rated amount</button>
                </div>
              );
            })()}
          </div>
          <div>{lbl("Check number")}<input value={rdCheckNum} onChange={(e) => setRdCheckNum(e.target.value)} placeholder="e.g. 1042" style={fs} />
            <div style={{ fontSize: 11, color: T.textMuted, marginTop: 3 }}>Always here, no matter which payment method is picked above — so a check number entered by mistake under "Cash" is never lost.</div>
          </div>
          <div>{lbl("Note (optional)")}<input value={rdNote} onChange={(e) => setRdNote(e.target.value)} placeholder="Any other remarks…" style={fs} /></div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 22, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={commit} style={btn(T)}>Confirm renewal</button>
        </div>
      </div>
    </div>
  );
}

// ── Transaction edit modal ──
function TxnEditModal({ T, kind, rec, setDonations, setPayments, addActivity, onClose }) {
  const isDonation = kind === "donation";
  const [draft, setDraft] = React.useState({ ...rec });
  const patch = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const save = () => {
    if (isDonation) {
      if (setDonations) setDonations((prev) => prev.map((x) => x.id === draft.id ? { ...x, ...draft } : x));
      if (addActivity) addActivity({ kind: "donation_edited", who: draft.contact || "", desc: `Edited donation — ${money(Number(draft.amount))} on ${draft.date} (${draft.fund || "—"})` });
    } else {
      // Reports read checkNumber || ref || note. The Note box above edits `note`
      // but may have been showing a legacy `ref`; clear ref on save so the
      // edited text is what shows, not the stale original.
      if (setPayments) setPayments((prev) => prev.map((x) => x.id === draft.id ? { ...x, ...draft, ref: undefined } : x));
      if (addActivity) addActivity({ kind: "dues_edited", who: draft.who || "", desc: `Edited dues payment — ${money(Number(draft.amt))} on ${draft.date} via ${draft.type || "—"}` });
    }
    onClose();
  };
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{text}</label>;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 28, width: 380, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 18 }}>Edit {isDonation ? "donation" : "dues payment"}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          <div>{lbl("Date")}<input type="date" value={draft.date || ""} onChange={(e) => patch("date", e.target.value)} style={fs} /></div>
          <div>{lbl("Amount")}<input type="number" step="0.01" min="0" value={isDonation ? (draft.amount ?? "") : (draft.amt ?? "")} onChange={(e) => patch(isDonation ? "amount" : "amt", parseFloat(e.target.value) || 0)} style={fs} /></div>
          {isDonation && <div>{lbl("Fund")}<input value={draft.fund || ""} onChange={(e) => patch("fund", e.target.value)} style={fs} /></div>}
          <div>{lbl("Payment method")}
            <select value={isDonation ? (draft.method || "Cash") : (draft.type || "Cash")} onChange={(e) => patch(isDonation ? "method" : "type", e.target.value)} style={fs}>
              {["Cash","Check","Credit card","Online","In-kind","Other"].map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          {!isDonation && <div>{lbl("Check number")}<input value={draft.checkNumber || ""} onChange={(e) => patch("checkNumber", e.target.value)} placeholder="e.g. 1042" style={fs} />
            <div style={{ fontSize: 11, color: T.textMuted, marginTop: 3 }}>Always available here regardless of the payment method selected above.</div>
          </div>}
          <div>{lbl("Note")}<input value={draft.note || draft.ref || ""} onChange={(e) => patch("note", e.target.value)} placeholder={isDonation ? "Memo…" : "Any other remarks…"} style={fs} /></div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 22, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} style={btn(T)}>Save changes</button>
        </div>
      </div>
    </div>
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

// ── Record / renew a membership ──
// NOTE: reads the module-level LEVELS variable rather than a levels prop. That
// stays correct in practice ONLY because the root component reassigns
// LEVELS = levels on every render, and React always finishes a parent's
// render before descendants render, so by the time this mounts LEVELS already
// reflects the current state. It is a fragile pattern (an implicit global
// dependency with no compile-time link to the real data) rather than a
// confirmed bug — flagged for a future refactor to pass levels as a prop
// instead, not fixed here since it could not be cleanly reproduced as broken.
function RecordMembership({ T, contacts, saveContact, addPayment, addDonation, onAddToSale, onClose }) {
  const registerMode = !!onAddToSale; // opened from the register: add dues as a sale line, no separate payment
  const [mode, setMode] = useState("existing"); // existing | new
  const [contactId, setContactId] = useState("");
  const [newName, setNewName] = useState("");
  // Start on the first configured level — a level named "Individual" may not exist,
  // and the form used to crash (lvl undefined) when it didn't.
  const [level, setLevel] = useState(() => (LEVELS.find((l) => l.name === "Individual") || LEVELS[0] || { name: "" }).name);
  const lvl = LEVELS.find((l) => l.name === level) || { name: level, dues: 0, term: "1 year" };
  // Dues for THIS membership: the member's standing custom rate when they're
  // staying on the same level, otherwise the level price — and the person
  // recording can type a one-time amount over either.
  const pickedC = mode === "existing" && contactId ? (contacts || []).find((x) => x.id === contactId) : null;
  const usesCustomRate = !!pickedC && pickedC.level === level && hasDuesOverride(pickedC);
  const rate = usesCustomRate ? Number(pickedC.duesOverride) : (Number(lvl.dues) || 0); // (0.9.88 read `dues` here before it existed and crashed)
  const [amtStr, setAmtStr] = useState(null); // null = use rate
  React.useEffect(() => { setAmtStr(null); }, [contactId, level, mode]);
  const dues = amtStr === null ? rate : (Number(amtStr) || 0);
  const oneTime = amtStr !== null && dues !== rate;
  const today = todayISO();
  const yearOut = (() => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return todayISO(d); })();
  const [tender, setTender] = useState("Cash");
  // Gift membership: someone else pays for this person's membership.
  const [isGift, setIsGift] = useState(false);
  const [giverId, setGiverId] = useState("");
  const giver = isGift && giverId ? (contacts || []).find((x) => x.id === giverId) : null;
  // non-cash extras
  const [compReason, setCompReason] = useState("");
  const [checkNo, setCheckNo] = useState("");
  const [inkindDesc, setInkindDesc] = useState("");
  const [inkindValue, setInkindValue] = useState("");
  // duration applies to the non-cash types: how long the comp/in-kind/free status lasts
  const [duration, setDuration] = useState("1 year"); // "1 year" | "Set end date" | "Permanent"
  const [endDate, setEndDate] = useState(yearOut);
  const [done, setDone] = useState(false);

  const isCash = tender === "Cash" || tender === "Credit card" || tender === "Check";
  const isNonCash = !isCash;
  // Permanent non-cash membership behaves like lifetime: active, no renewal, never comes due.
  const isPermanent = isNonCash && duration === "Permanent";
  // The effective renewal date:
  //  - lifetime level or permanent comp/in-kind/free → none
  //  - non-cash with a set end date → that date
  //  - non-cash "1 year" → a year out
  //  - cash → a year out
  const renew = (lvl.term === "lifetime" || isPermanent) ? ""
    : isNonCash ? (duration === "Set end date" ? endDate : yearOut)
    : yearOut;
  const memberStatus = (lvl.term === "lifetime" || isPermanent) ? "lifetime" : "active";
  const shortDate = today; // ISO — was a yearless "Aug 12" label, which broke report date filters and giving statements
  const durationLabel = isPermanent ? "permanent" : duration === "Set end date" ? `through ${fmtDate(endDate)}` : "for one year";

  const save = () => {
    let who = newName.trim(); let whoId = "";
    // note appended to the contact so staff can see how dues were met and for how long
    let memberNote = "";
    const span = isPermanent ? " (permanent)" : duration === "Set end date" ? ` through ${fmtDate(endDate)}` : " for one year";
    if (tender === "Comp") memberNote = `Complimentary membership${compReason ? " — " + compReason : ""}${span}.`;
    else if (tender === "In-kind") memberNote = `Dues met in-kind${inkindDesc ? " — " + inkindDesc : ""}${inkindValue ? ` (est. ${money(Number(inkindValue))})` : ""}${span}.`;
    else if (tender === "Free period") memberNote = `Complimentary${span}.`;

    if (mode === "existing" && contactId) {
      const c = contacts.find((x) => x.id === contactId);
      who = fullName(c); whoId = c.id;
      saveContact({ ...c, ...(giver ? { giftedBy: { contactId: giver.id, name: fullName(giver), date: today } } : {}), level, status: memberStatus, joined: c.joined || today, renews: renew, tags: (c.tags || []).includes("Member") ? c.tags : [...(c.tags || []), "Member"], notes: memberNote ? (c.notes ? c.notes + " " + memberNote : memberNote) : c.notes });
    } else if (mode === "new" && newName.trim()) {
      const [first, ...rest] = newName.trim().split(" ");
      const nid = "c" + Date.now(); whoId = nid;
      saveContact({ id: nid, first, last: rest.join(" "), org: "", type: "Individual", email: "", cell: "", work: "", landline: "", family: [], addr1: "", addr2: "", city: "", state: "TX", zip: "", tags: ["Member"], level, status: memberStatus, joined: today, renews: renew, commPref: "Email", notes: memberNote });
    }

    // Record the dues event according to how they were met:
    if (who) {
      if (registerMode && dues > 0) {
        // Ring it up on the register: do the member bookkeeping (done above) but
        // don't record a separate payment — add a line and let the sale collect it.
        onAddToSale({ name: `${level} membership dues — ${who}`, price: dues });
        onClose();
        return;
      } else if (isCash && dues > 0) {
        const ck = tender === "Check" && checkNo.trim() ? { checkNumber: checkNo.trim() } : {};
        if (giver) addPayment && addPayment({ who: fullName(giver), contact: giver.id, forContact: whoId || undefined, what: `${level} gift membership for ${who}`, amt: dues, type: tender, ref: "", date: shortDate, src: "dues", ...ck });
        else addPayment && addPayment({ who, contact: whoId || undefined, what: `${level} membership dues`, amt: dues, type: tender, ref: "", date: shortDate, src: "dues", ...ck });
      } else if (tender === "In-kind") {
        const val = Number(inkindValue) || 0;
        if (val > 0) {
          addPayment && addPayment({ who, contact: whoId || undefined, what: `${level} dues (in-kind${inkindDesc ? ": " + inkindDesc : ""})`, amt: val, type: "In-kind", ref: "", date: shortDate, noncash: true, src: "dues" });
          addDonation && addDonation({ contact: who, contactId: whoId || undefined, amount: val, fund: "General", method: "In-kind", date: shortDate, ack: false, inkind: true, duesInkind: true, desc: inkindDesc });
        }
      }
      // Comp and Free period: no payment recorded at all ($0 received).
    }
    setDone(true);
  };
  const canSave = ((mode === "existing" && contactId) || (mode === "new" && newName.trim())) && (tender !== "In-kind" || Number(inkindValue) > 0);

  const summary = tender === "Comp" ? `Complimentary, ${durationLabel}`
    : tender === "Free period" ? `Free ${durationLabel}`
    : tender === "In-kind" ? `In-kind${inkindValue ? `, ${money(Number(inkindValue))} value (non-cash)` : ""}, ${durationLabel}`
    : `${money(dues)} via ${tender}`;

  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        {done ? (
          <div style={{ textAlign: "center", padding: "20px 10px" }}>
            <div style={{ width: 46, height: 46, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 23, margin: "0 auto 12px" }}>✓</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Membership recorded</div>
            <div style={{ fontSize: 13, color: T.textMuted, marginTop: 4 }}>{level} membership, {summary}.{renew && ` Renews ${fmtDate(renew)}.`}</div>
            <button onClick={onClose} style={{ ...btn(T), marginTop: 18 }}>Done</button>
          </div>
        ) : (<>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{registerMode ? "Add membership to sale" : "Record membership"}</div>
          <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 16 }}>{registerMode ? "The membership activates now; dues are added to the current sale and paid at the register." : "Add or renew a membership and record the dues payment."}</div>

          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            <button onClick={() => setMode("existing")} style={{ ...btn(T, mode === "existing" ? "primary" : "secondary", "sm"), flex: 1 }}>Existing contact</button>
            <button onClick={() => setMode("new")} style={{ ...btn(T, mode === "new" ? "primary" : "secondary", "sm"), flex: 1 }}>New person</button>
          </div>

          {mode === "existing" ? (
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Search for a member</label>
              <MemberSearch T={T} contacts={contacts} value={contactId} onPick={setContactId} />
            </div>
          ) : (
            <div style={{ marginBottom: 12 }}>
              <Field T={T} label="Name" value={newName} onChange={setNewName} placeholder="First Last" />
            </div>
          )}

          <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
            <Select T={T} label="Level" value={level} onChange={setLevel} options={LEVELS.map((l) => ({ value: l.name, label: levelLabel(l) }))} w={1.6} />
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Dues</label>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}><span style={{ color: T.textDim, fontWeight: 700 }}>$</span>
                <input value={amtStr === null ? String(rate) : amtStr} onChange={(e) => setAmtStr(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" aria-label="Dues amount"
                  style={{ width: "100%", border: `1px solid ${oneTime ? T.orange : T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "7px 10px", fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, color: T.text, outline: "none" }} />
              </div>
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: oneTime ? T.orange : T.textMuted, margin: "-4px 0 12px", lineHeight: 1.5 }}>
            {oneTime
              ? <>One-time amount — usual {usesCustomRate ? "custom rate" : `${level} price`} is {money(rate)}. <button type="button" onClick={() => setAmtStr(null)} style={{ ...linkBtn(T), fontSize: 11.5 }}>Reset</button></>
              : usesCustomRate
                ? <>{fullName(pickedC)} has a custom rate of {money(rate)} (the {level} price is {money(lvl ? lvl.dues : 0)}). Type over it to change this payment only.</>
                : <>Type a different amount to override it for this payment only. A standing custom rate is set on the contact’s Edit page.</>}
          </div>

          {!registerMode && (
            <div style={{ marginBottom: 12, padding: "10px 12px", background: T.surfaceAlt, border: `1px solid ${isGift ? T.accent : T.border}`, borderRadius: T.radiusMd }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                <input type="checkbox" checked={isGift} onChange={(e) => { setIsGift(e.target.checked); if (!e.target.checked) setGiverId(""); }} style={{ width: 15, height: 15, accentColor: T.accent }} />
                Gift membership — someone else is paying
              </label>
              {isGift && <div style={{ marginTop: 8 }}>
                <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Paid for by</label>
                <MemberSearch T={T} contacts={contacts} value={giverId} onPick={setGiverId} />
                <p style={{ ...tiny(T), marginTop: 6 }}>The payment is recorded under the giver (it shows in both people’s dues history); the member’s record notes who gave it.</p>
              </div>}
            </div>
          )}
          {!registerMode && (
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Dues paid by</label>
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {["Cash", "Credit card", "Check", "Comp", "In-kind", "Free period"].map((t) => (
                <button key={t} onClick={() => setTender(t)} style={{ ...btn(T, tender === t ? "primary" : "secondary", "sm"), flex: "1 0 28%" }}>{t}</button>
              ))}
            </div>
            {tender === "Check" && (
              <div style={{ marginTop: 10, maxWidth: 220 }}><Field T={T} label="Check number" value={checkNo} onChange={setCheckNo} placeholder="e.g. 1042" /></div>
            )}
            {tender === "Comp" && (
              <div style={{ marginTop: 10 }}>
                <Field T={T} label="Reason (optional)" value={compReason} onChange={setCompReason} placeholder="e.g. board member, honorary, press" />
              </div>
            )}
            {tender === "In-kind" && (
              <div style={{ marginTop: 10 }}>
                <Field T={T} label="What was given" value={inkindDesc} onChange={setInkindDesc} placeholder="e.g. printed the spring newsletter" />
                <Field T={T} label="Estimated value" value={inkindValue} onChange={setInkindValue} type="number" placeholder="0.00" />
              </div>
            )}
            {isNonCash && (
              <div style={{ marginTop: 12 }}>
                <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>For how long</label>
                <div style={{ display: "flex", gap: 7 }}>
                  {["1 year", "Set end date", "Permanent"].map((d) => (
                    <button key={d} onClick={() => setDuration(d)} style={{ ...btn(T, duration === d ? "primary" : "secondary", "sm"), flex: 1 }}>{d}</button>
                  ))}
                </div>
                {duration === "Set end date" && <div style={{ marginTop: 10 }}><Field T={T} label="Ends on" value={endDate} onChange={setEndDate} type="date" /></div>}
                <p style={tiny(T)}>
                  {tender === "In-kind"
                    ? "Counts as dues met; the value is recorded in giving history and flagged non-cash, never in cash totals. "
                    : "Membership is active with full benefits; no dues are recorded, so it never affects cash totals. "}
                  {isPermanent ? "Permanent: no renewal date, it will never come due." : duration === "Set end date" ? "Comes due on the end date you set." : "Comes due in one year unless renewed as comp again."}
                </p>
              </div>
            )}
          </div>
          )}

          {registerMode && (
            <div style={{ background: T.accentSoft, border: `1px solid ${T.accent}33`, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 16, fontSize: 13, color: T.text }}>
              Adds <strong>{money(dues)}</strong> to the current sale for {level} dues. Payment is taken with the rest of the sale at the register.
            </div>
          )}

          <div style={{ fontSize: 12, color: T.textDim, marginBottom: 16 }}>
            {(lvl.term === "lifetime" || isPermanent) ? "No renewal date." : renew ? `Renews ${fmtDate(renew)}.` : "No renewal date."}
          </div>

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={save} disabled={!canSave || (registerMode && dues <= 0)} style={{ ...btn(T), opacity: (canSave && !(registerMode && dues <= 0)) ? 1 : 0.5 }}>{registerMode ? `Add ${money(dues)} to sale` : isCash ? `Record ${money(dues)}` : tender === "In-kind" ? "Record in-kind" : "Record membership"}</button>
          </div>
        </>)}
      </div>
    </div>
  );
}







function GivingPage({ T, contacts, donations, setDonations, addActivity, payments }) {
  const ctx = React.useContext(HestiaCtx);
  const [showEntry, setShowEntry] = useState(false);
  const [editRec, setEditRec] = useState(null);
  const [q, setQ] = useState("");
  const [fundFilter, setFundFilter] = useState("All");

  const addDonation = (d) => {
    setDonations((prev) => [withReceipt(d, prev), ...prev]);
    if (addActivity) addActivity({ kind: "donation_added", who: d.contact, desc: `Recorded donation ${money(d.amount)} to ${d.fund} fund on ${d.date}${d.anonymous ? " (anonymous)" : ""}` });
    setShowEntry(false);
  };
  const updateDonation = (d) => {
    setDonations((prev) => prev.map((x) => x.id === d.id ? d : x));
    if (addActivity) addActivity({ kind: "donation_edited", who: d.contact, desc: `Edited donation ${money(d.amount)} on ${d.date}` });
    setEditRec(null);
  };
  const deleteDonation = (d) => {
    appConfirm(`Delete this ${money(d.amount)} gift to ${d.fund || "the general fund"} from ${fmtAnyDate(d.date)}?\n\nIt will be removed from giving totals and reports. You can restore it from Settings → Recently deleted.`).then((ok) => {
      if (!ok) return;
      if (ctx.binPut) ctx.binPut({ kind: "donation", label: `${money(d.amount)} gift from ${d.contact || "Anonymous"} (${fmtAnyDate(d.date)})`, record: d });
      setDonations((prev) => prev.filter((x) => x.id !== d.id));
      if (addActivity) addActivity({ kind: "donation_deleted", who: d.contact, desc: `Deleted donation ${money(d.amount)} on ${d.date}` });
    });
  };
  // "Send ack" here previously just flipped the ack flag with nothing ever
  // printed \u2014 the donor would be marked thanked without actually being
  // thanked. Now prints the same acknowledgment letter the contact's own
  // Giving panel produces, then marks it acknowledged.
  const ackDonation = (d) => {
    const e = escHtml;
    if (isInkind(d)) {
      printInkindReceipt(d, d.contactId ? (contacts || []).find((c) => c.id === d.contactId) : (contacts || []).find((c) => fullName(c) === d.contact));
      setDonations((prev) => prev.map((x) => x.id === d.id ? { ...x, ack: true } : x));
      return;
    }
    printHTML(`Acknowledgment, ${d.contact}`, `
      <h1>Thank you for your gift</h1><div class="sub">${new Date().toLocaleDateString()}</div>
      <p style="font-size:14px;line-height:1.7">Dear ${e(d.contact)},</p>
      <p style="font-size:14px;line-height:1.7">Thank you for your generous gift of <strong>${money(d.amount)}</strong> to the ${e(d.fund)} fund, received ${fmtAnyDate(d.date)}.${d.receiptNo ? ` <span style="color:#475569">Receipt #${e(d.receiptNo)}.</span>` : ""}</p>
      <p style="font-size:14px;line-height:1.7">No goods or services were provided in exchange for this contribution. ${e(ORG_NAME || "The organization")} is a 501(c)(3) nonprofit; this letter may serve as your tax receipt.</p>
      <p style="font-size:14px;line-height:1.7;margin-top:24px">With gratitude,<br>${e(ORG_NAME || "")}</p>`);
    setDonations((prev) => prev.map((x) => x.id === d.id ? { ...x, ack: true } : x));
  };

  const ds = donations || [];
  const filtered = ds.filter((d) => {
    if (fundFilter !== "All" && d.fund !== fundFilter) return false;
    if (!q) return true;
    const sq = q.toLowerCase();
    return (d.contact || "").toLowerCase().includes(sq) || (d.fund || "").toLowerCase().includes(sq) || (d.date || "").includes(sq);
  });

  const total = filtered.reduce((a, d) => a + (Number(d.amount) || 0), 0);
  // Funds actually used in the data, not just the built-in list — otherwise
  // gifts in a fund like "In-kind" (from older in-kind dues) can’t be filtered.
  const fundList = Array.from(new Set([...DONATION_FUNDS, ...ds.map((d) => d.fund).filter(Boolean)]));
  // Cash and donated items are reported separately: the TV someone gave is
  // not money in the bank, and its value is the donor’s own estimate.
  const cashGifts = ds.filter((d) => !isInkind(d));
  const inkindGifts = ds.filter((d) => isInkind(d));
  const cashTotal = cashGifts.reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const inkindTotal = inkindGifts.reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const byFund = fundList.map((f) => ({ fund: f, total: cashGifts.filter((d) => d.fund === f).reduce((a, d) => a + (Number(d.amount) || 0), 0) })).filter((f) => f.total > 0);
  const unacked = ds.filter((d) => !d.ack && !d.anonymous && d.contact !== "Anonymous").length;

  const selStyle = { border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "7px 10px", fontSize: 13, outline: "none" };

  return (
    <Page T={T} help={HELP.giving} title="Giving" sub="Record donations, track funds, send acknowledgments."
      action={<button onClick={() => setShowEntry(true)} style={btn(T)}>+ Record donation</button>}>

      {/* Stats row */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "14px 20px", flex: "1 1 140px" }}>
          <div style={{ fontSize: 22, fontWeight: 800, fontFamily: T.fontDisplay, color: T.text }}>{money(cashTotal)}</div>
          <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>Cash giving ({cashGifts.length} gift{cashGifts.length === 1 ? "" : "s"})</div>
        </div>
        {inkindGifts.length > 0 && (
          <div title="Donated goods. Values are the donors’ own estimates and are not money received." style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "14px 20px", flex: "1 1 140px" }}>
            <div style={{ fontSize: 22, fontWeight: 800, fontFamily: T.fontDisplay, color: T.textMuted }}>{money(inkindTotal)}</div>
            <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>In-kind, donor-estimated ({inkindGifts.length} gift{inkindGifts.length === 1 ? "" : "s"})</div>
          </div>
        )}
        {byFund.slice(0, 4).map(({ fund, total: t }) => (
          <div key={fund} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "14px 20px", flex: "1 1 120px" }}>
            <div style={{ fontSize: 20, fontWeight: 800, fontFamily: T.fontDisplay, color: T.text }}>{money(t)}</div>
            <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>{fund}</div>
          </div>
        ))}
        {unacked > 0 && (
          <div style={{ background: T.surface, border: `1px solid ${T.orange || "#f59e0b"}`, borderRadius: T.radiusMd, padding: "14px 20px", flex: "1 1 120px" }}>
            <div style={{ fontSize: 20, fontWeight: 800, fontFamily: T.fontDisplay, color: T.orange || "#f59e0b" }}>{unacked}</div>
            <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>Awaiting acknowledgment</div>
          </div>
        )}
      </div>

      <AppealsPanel T={T} donations={ds} />

      {/* Recurring donors */}
      {(() => {
        const recDonors = ds.filter((d) => d.recurring);
        if (!recDonors.length) return null;
        const byDonor = new Map();
        recDonors.forEach((d) => {
          const key = d.contact || "Anonymous";
          if (!byDonor.has(key)) byDonor.set(key, { name: key, freq: d.recurFreq || "monthly", amount: d.amount, lastDate: d.date, count: 0 });
          const r = byDonor.get(key);
          r.count++;
          if ((d.date || "") > (r.lastDate || "")) { r.lastDate = d.date; r.amount = d.amount; }
        });
        return (
          <Panel T={T} title="Recurring donors" head={<Badge T={T} tone={T.accent}>{byDonor.size}</Badge>}>
            {[...byDonor.values()].map((r) => (
              <div key={r.name} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
                <span style={{ fontWeight: 600 }}>{r.name}</span>
                <span style={{ color: T.textMuted }}>{money(r.amount)} {r.freq} · last {fmtAnyDate(r.lastDate)} · {r.count} gift{r.count === 1 ? "" : "s"}</span>
              </div>
            ))}
          </Panel>
        );
      })()}

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search donor, fund, date…"
          style={{ ...selStyle, flex: "1 1 200px", minWidth: 160 }} />
        <select value={fundFilter} onChange={(e) => setFundFilter(e.target.value)} style={selStyle}>
          <option>All</option>
          {fundList.map((f) => <option key={f}>{f}</option>)}
        </select>
        {(q || fundFilter !== "All") && (
          <span style={{ fontSize: 12, color: T.textMuted }}>{filtered.length} of {ds.length} · {money(total)}</span>
        )}
      </div>

      {/* Donation list */}
      <Panel T={T} title={`Donations${fundFilter !== "All" ? ` — ${fundFilter}` : ""}`}>
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "32px 0", color: T.textMuted }}>
            <div style={{ fontSize: 32, marginBottom: 10 }}>🎁</div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>No donations recorded yet</div>
            <div style={{ fontSize: 12.5, marginTop: 6, marginBottom: 16 }}>Record your first donation using the button above.</div>
            <button onClick={() => setShowEntry(true)} style={btn(T)}>+ Record donation</button>
          </div>
        ) : filtered.map((d) => (
          <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "12px 0", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800 }}>{isInkind(d) && !(Number(d.amount) > 0) ? "In-kind gift" : money(Number(d.amount) || 0)}</span>
                {isInkind(d) && <span title="Donated goods or services (non-cash)" style={{ fontSize: 11, background: T.accentSoft, color: T.accent, borderRadius: 4, padding: "1px 7px", fontWeight: 700 }}>In-kind{Number(d.amount) > 0 ? " · donor's value" : ""}</span>}
                {d.receiptNo && <span title="Receipt number" style={{ fontSize: 11, fontFamily: "monospace", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 4, padding: "1px 7px", color: T.textMuted }}>#{d.receiptNo}</span>}
                {d.softCredit && <span title="Soft credit — recognized for bringing in this gift; not counted twice" style={{ fontSize: 11, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 4, padding: "1px 7px", color: T.textMuted }}>credit: {d.softCredit}</span>}
                <span style={{ fontSize: 12, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 4, padding: "1px 7px", color: T.textMuted }}>{d.fund || "General"}</span>
                {d.anonymous && <span style={{ fontSize: 11, background: "#fef9c3", color: "#92400e", borderRadius: 4, padding: "1px 7px" }}>Anonymous</span>}
                {d.tribute && <span style={{ fontSize: 11, background: T.accentSoft || "#dbeafe", color: T.accent || "#1d4ed8", borderRadius: 4, padding: "1px 7px" }}>{d.tribute === "memory" ? "In memory of" : "In honor of"} {d.honoree}</span>}
              </div>
              <div style={{ fontSize: 13, color: T.textMuted, marginTop: 3 }}>
                {d.anonymous ? <span style={{ fontStyle: "italic" }}>Anonymous donor</span> : <span style={{ fontWeight: 600, color: T.text }}>{d.contact}</span>}
                <span style={{ margin: "0 6px" }}>·</span>{fmtAnyDate(d.date)}
                {d.method && <><span style={{ margin: "0 6px" }}>·</span>{d.method}</>}
                {(d.note || d.ref) && <><span style={{ margin: "0 6px" }}>·</span><span style={{ color: T.textMuted }}>{d.note || d.ref}</span></>}
              </div>
              {isInkind(d) && d.desc && <div style={{ fontSize: 12.5, color: T.text, marginTop: 3 }}>{d.desc}{d.condition ? <span style={{ color: T.textMuted }}> · {d.condition}</span> : null}</div>}
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, marginLeft: 12, flexShrink: 0 }}>
              {d.ack ? (
                <span style={{ fontSize: 11, color: T.green || "#16a34a", fontWeight: 600 }}>✓ Acknowledged</span>
              ) : (
                <button onClick={() => ackDonation(d)} style={{ ...btn(T, "secondary"), padding: "3px 10px", fontSize: 11 }}>{isInkind(d) ? "Print receipt" : "Send ack"}</button>
              )}
              {isInkind(d) && d.ack && <button onClick={() => printInkindReceipt(d, d.contactId ? (contacts || []).find((c) => c.id === d.contactId) : null)} style={{ background: "none", border: "none", color: T.accent, fontSize: 12, cursor: "pointer", padding: 0 }}>Reprint receipt</button>}
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={() => setEditRec({ ...d })} style={{ background: "none", border: "none", color: T.accent, fontSize: 12, cursor: "pointer", padding: 0 }}>Edit</button>
                <button onClick={() => deleteDonation(d)} style={{ background: "none", border: "none", color: T.red || "#ef4444", fontSize: 12, cursor: "pointer", padding: 0 }}>Delete</button>
              </div>
            </div>
          </div>
        ))}
      </Panel>

      {/* Entry modal */}
      {showEntry && <DonationEntryModal T={T} contacts={contacts} onSave={addDonation} onClose={() => setShowEntry(false)} />}
      {editRec && <DonationEntryModal T={T} contacts={contacts} initial={editRec} onSave={updateDonation} onClose={() => setEditRec(null)} />}
    </Page>
  );
}

// ── Appeals (letters, events, campaigns) that gifts can be credited to ──
function AppealsPanel({ T, donations }) {
  const ctx = React.useContext(HestiaCtx);
  const appeals = ctx.appeals || [];
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", date: todayISO(), cost: "" });
  const raised = (id) => (donations || []).filter((d) => d.appealId === id && !isInkind(d)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const count = (id) => (donations || []).filter((d) => d.appealId === id).length;
  const add = () => { if (!draft.name.trim()) return; ctx.setAppeals((prev) => [...(prev || []), { id: "ap" + Date.now(), name: draft.name.trim(), date: draft.date, cost: draft.cost }]); setDraft({ name: "", date: todayISO(), cost: "" }); };
  const edit = (id, patch) => ctx.setAppeals((prev) => prev.map((a) => a.id === id ? { ...a, ...patch } : a));
  const remove = async (a) => {
    const n = count(a.id);
    if (!await appConfirm(n ? `Delete the appeal “${a.name}”? ${n} gift(s) are credited to it; they stay in Giving but will show “no appeal”.` : `Delete the appeal “${a.name}”?`)) return;
    ctx.setAppeals((prev) => prev.filter((x) => x.id !== a.id));
  };
  return (
    <Panel T={T} title="Appeals" head={<button onClick={() => setOpen(!open)} style={linkBtn(T)}>{open ? "Hide" : `Manage (${appeals.length})`}</button>}>
      {!open ? <p style={{ fontSize: 12.5, color: T.textMuted, margin: 0 }}>Letters, events, and campaigns you credit gifts to. {appeals.length ? appeals.slice(-3).map((a) => `${a.name}: ${money(raised(a.id))}`).join(" · ") : "None yet."}</p> : (
        <>
          {appeals.map((a) => (
            <div key={a.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
              <input value={a.name} onChange={(e) => edit(a.id, { name: e.target.value })} style={{ flex: "2 1 180px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "6px 8px", fontSize: 13 }} />
              <input type="date" value={a.date || ""} onChange={(e) => edit(a.id, { date: e.target.value })} style={{ flex: "0 0 150px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "6px 8px", fontSize: 13 }} />
              <input value={a.cost || ""} onChange={(e) => edit(a.id, { cost: e.target.value.replace(/[^0-9.]/g, "") })} placeholder="cost $" style={{ flex: "0 0 90px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "6px 8px", fontSize: 13 }} />
              <span style={{ fontSize: 12.5, color: T.textMuted, flex: "1 1 120px" }}>{count(a.id)} gifts · {money(raised(a.id))}</span>
              <button onClick={() => remove(a)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. 2026 year-end letter" style={{ flex: "2 1 180px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "7px 9px", fontSize: 13 }} />
            <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} style={{ flex: "0 0 150px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "7px 9px", fontSize: 13 }} />
            <input value={draft.cost} onChange={(e) => setDraft({ ...draft, cost: e.target.value.replace(/[^0-9.]/g, "") })} placeholder="cost $ (optional)" style={{ flex: "0 0 120px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "7px 9px", fontSize: 13 }} />
            <button onClick={add} disabled={!draft.name.trim()} style={btn(T, "secondary", "sm")}>Add appeal</button>
          </div>
        </>
      )}
    </Panel>
  );
}

// ── Donation entry / edit modal ──
function DonationEntryModal({ T, contacts, initial, onSave, onClose }) {
  const ctx = React.useContext(HestiaCtx);
  const editing = !!(initial && initial.id); // a prefill (contact only, no id) is a NEW donation
  const [anonymous, setAnonymous] = useState(initial?.anonymous || false);
  // Prefer contactId (how donations link now) over re-matching the stored
  // name \u2014 if the donor was renamed since this gift was recorded, matching
  // by name would fail and the edit form would open with no contact selected,
  // even though the record is correctly linked.
  const initialLinked = initial && initial.contactId ? (contacts || []).find((c) => c.id === initial.contactId) : null;
  const [mode, setMode] = useState(initial ? (initial.anonymous ? "anonymous" : ((initialLinked || contacts.find((c) => fullName(c) === initial.contact)) ? "existing" : "name")) : "existing");
  const [contactId, setContactId] = useState(() => {
    if (!initial || initial.anonymous) return "";
    if (initialLinked) return initialLinked.id;
    const c = (contacts || []).find((c) => fullName(c) === initial.contact);
    return c ? c.id : "";
  });
  const [donorName, setDonorName] = useState(initial?.anonymous ? "" : (initial?.contact || ""));
  const [amount, setAmount] = useState(initial ? String(initial.amount || "") : "");
  const [fund, setFund] = useState(initial?.fund || "General");
  const [method, setMethod] = useState(initial?.method || "Cash");
  const [date, setDate] = useState(initial?.date || todayISO());
  const [tribute, setTribute] = useState(initial?.tribute || "none");
  const [honoree, setHonoree] = useState(initial?.honoree || "");
  const [notify, setNotify] = useState(initial?.notify || "");
  const [note, setNote] = useState(initial?.note || "");
  // Soft credit: the gift's money belongs to the donor above, but a second
  // person gets recognition for it — the member who asked their employer to
  // give, or the board member who secured a company cheque. Reporting can
  // then thank the right people without double-counting the money.
  const [softCredit, setSoftCredit] = useState(initial?.softCredit || "");
  const [recurring, setRecurring] = useState(initial?.recurring || false);
  const [recurFreq, setRecurFreq] = useState(initial?.recurFreq || "monthly");
  // Gift of money vs donated goods (in-kind). In-kind gifts get a description
  // and a non-cash receipt; any value is the donor's own estimate.
  const [kind, setKind] = useState(isInkind(initial) ? "inkind" : "money");
  const [desc, setDesc] = useState(initial?.desc || "");
  const [condition, setCondition] = useState(initial?.condition || "");
  const [quidDesc, setQuidDesc] = useState(initial?.quidDesc || "");
  const [quidValue, setQuidValue] = useState(initial?.quidValue ? String(initial.quidValue) : "");
  const inkind = kind === "inkind";
  const [appealId, setAppealId] = useState(initial?.appealId || "");
  const [newAppeal, setNewAppeal] = useState("");
  const [addToSupplies, setAddToSupplies] = useState(false);

  const isAnon = mode === "anonymous";
  const donor = isAnon ? "Anonymous" : mode === "existing" ? (contactId ? fullName((contacts || []).find((c) => c.id === contactId)) || "" : "") : donorName.trim();
  const canSave = (isAnon || donor) && (inkind ? !!desc.trim() && !(Number(amount) < 0) : Number(amount) > 0) && (tribute === "none" || honoree.trim());

  const save = () => {
    const dateStr = toISODate(date) || date; // store ISO; screens format via fmtAnyDate
    // Opt-in: put donated equipment on the Supplies and Equipment list too.
    if (inkind && addToSupplies && !editing && ctx.setInventory) {
      const first = desc.trim().split(/\n/)[0].slice(0, 80);
      ctx.setInventory((prev) => [{ id: "inv" + Date.now(), name: first || "Donated item", cat: "Donated", location: "", qty: 1, value: Number(amount) || 0, acquired: dateStr, source: "Donated", vendor: isAnon ? "Anonymous" : donor, notes: `Donated in-kind${condition ? " · condition: " + condition : ""}. ${desc.trim()}`.trim() }, ...(prev || [])]);
    }
    onSave({
      id: initial?.id || ("d" + Date.now() + Math.random().toString(36).slice(2, 5)),
      contact: isAnon ? "Anonymous" : donor,
      contactId: (!isAnon && mode === "existing" && contactId) ? contactId : (initial?.contactId || undefined),
      anonymous: isAnon,
      amount: Number(amount) || 0,
      fund, method: inkind ? "In-kind" : (method === "In-kind" ? "Other" : method), date: dateStr, note: note.trim() || undefined, ack: initial?.ack || false,
      ...(initial?.receiptNo ? { receiptNo: initial.receiptNo } : {}),
      ...(softCredit.trim() ? { softCredit: softCredit.trim() } : {}),
      ...(tribute !== "none" ? { tribute, honoree: honoree.trim(), notify: notify.trim() } : {}),
      ...(recurring && !inkind ? { recurring: true, recurFreq } : {}),
      appealId: appealId || undefined,
      ...(inkind ? { inkind: true, desc: desc.trim(), condition: condition || undefined, quidDesc: quidDesc.trim() || undefined, quidValue: Number(quidValue) > 0 ? Number(quidValue) : undefined } : { inkind: undefined, desc: undefined, condition: undefined, quidDesc: undefined, quidValue: undefined }),
    });
  };

  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{text}</label>;

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 500, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 32px rgba(0,0,0,.35)", padding: 26, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{editing ? (inkind ? "Edit in-kind gift" : "Edit donation") : "Record donation"}</div>
        <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 16 }}>Connect to a contact, enter a name, or record as anonymous.</div>

        {/* Gift type */}
        <div style={{ display: "flex", gap: 6, marginBottom: 14, padding: 4, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd }}>
          {[["money", "Money"], ["inkind", "Donated items (in-kind)"]].map(([v, label]) => (
            <button key={v} type="button" onClick={() => setKind(v)} style={{ ...btn(T, kind === v ? "primary" : "secondary", "sm"), flex: 1, fontSize: 12.5, border: "none" }}>{label}</button>
          ))}
        </div>

        {/* Donor type tabs */}
        <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
          {[["existing", "Existing contact"], ["name", "Enter name"], ["anonymous", "Anonymous"]].map(([v, label]) => (
            <button key={v} type="button" onClick={() => setMode(v)}
              style={{ ...btn(T, mode === v ? "primary" : "secondary", "sm"), flex: 1, fontSize: 12 }}>
              {label}
            </button>
          ))}
        </div>

        {/* Donor picker */}
        {mode === "existing" && (
          <div style={{ marginBottom: 14 }}>
            {lbl("Donor")}
            <MemberSearch T={T} contacts={contacts} value={contactId} onPick={setContactId} />
          </div>
        )}
        {mode === "name" && (
          <div style={{ marginBottom: 14 }}>
            {lbl("Donor name")}
            <input value={donorName} onChange={(e) => setDonorName(e.target.value)} placeholder="First Last or organization name" style={fs} />
          </div>
        )}
        {mode === "anonymous" && (
          <div style={{ marginBottom: 14, padding: "10px 14px", background: "#fef9c3", borderRadius: T.radiusMd, fontSize: 13, color: "#78350f" }}>
            This donation will be recorded as anonymous — no donor name will be associated with it.
          </div>
        )}

        {inkind && (
          <div style={{ marginBottom: 14 }}>
            {lbl("What was donated")}
            <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} placeholder={"e.g. Two glass display cases, 48\" x 24\"; one oak filing cabinet"} style={{ ...fs, resize: "vertical", fontFamily: T.fontBody }} />
            <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
              <div style={{ flex: 1 }}>
                {lbl("Condition (optional)")}
                <select value={condition} onChange={(e) => setCondition(e.target.value)} style={fs}>
                  {INKIND_CONDITIONS.map((x) => <option key={x} value={x}>{x || "—"}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }} />
            </div>
          </div>
        )}

        {/* Amount + Date */}
        <div style={{ display: "flex", gap: 10, marginBottom: inkind ? 6 : 14 }}>
          <div style={{ flex: 1 }}>
            {lbl(inkind ? "Donor’s estimated value ($, optional)" : "Amount ($)")}
            <input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" style={fs} />
          </div>
          <div style={{ flex: 1 }}>
            {lbl("Date")}
            <input type="date" value={date.includes("/") ? "" : date} onChange={(e) => setDate(e.target.value)} style={fs} />
          </div>
        </div>

        {inkind && <p style={{ fontSize: 11.5, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.5 }}>The receipt shows this as the donor’s own estimate. The society describes what it received but doesn’t appraise it. Leave blank if the donor hasn’t given a figure.</p>}

        {/* Fund + Method */}
        <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            {lbl("Fund")}
            <select value={fund} onChange={(e) => setFund(e.target.value)} style={fs}>
              {Array.from(new Set([...DONATION_FUNDS, ...(fund ? [fund] : [])])).map((f) => <option key={f}>{f}</option>)}
            </select>
          </div>
          {!inkind && <div style={{ flex: 1 }}>
            {lbl("Payment method")}
            <select value={method} onChange={(e) => setMethod(e.target.value)} style={fs}>
              {DONATION_METHODS.filter((m) => m !== "In-kind").map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>}
        </div>

        {/* Appeal / source */}
        <div style={{ marginBottom: 14 }}>
          {lbl("Appeal / source (optional)")}
          <div style={{ display: "flex", gap: 8 }}>
            <select value={appealId} onChange={(e) => setAppealId(e.target.value)} style={{ ...fs, flex: 1 }}>
              <option value="">— none —</option>
              {(ctx.appeals || []).map((ap) => <option key={ap.id} value={ap.id}>{ap.name}</option>)}
              {appealId && !(ctx.appeals || []).some((ap) => ap.id === appealId) && <option value={appealId}>(deleted appeal)</option>}
            </select>
            <input value={newAppeal} onChange={(e) => setNewAppeal(e.target.value)} placeholder="or new appeal name" style={{ ...fs, flex: 1 }} />
            <button type="button" disabled={!newAppeal.trim()} onClick={() => { const ap = { id: "ap" + Date.now(), name: newAppeal.trim(), date: todayISO(), cost: "" }; ctx.setAppeals((prev) => [...(prev || []), ap]); setAppealId(ap.id); setNewAppeal(""); }} style={btn(T, "secondary", "sm")}>Add</button>
          </div>
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: "5px 0 0" }}>Which letter, event, or campaign brought this gift in — see Reports → Giving by appeal.</p>
        </div>

        {/* Soft credit */}
        <div style={{ marginBottom: 14 }}>
          {lbl("Credit to (optional)")}
          <input value={softCredit} onChange={(e) => setSoftCredit(e.target.value)} placeholder="e.g. the member who secured this gift" style={fs} />
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: "5px 0 0", lineHeight: 1.5 }}>The money still counts to the donor above — this just records who should also be recognized for bringing it in (a matching-gift employee, or the board member who asked). It never double-counts the amount.</p>
        </div>

        {/* Note */}
        <div style={{ marginBottom: 14 }}>
          {lbl("Note / check number (optional)")}
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Check #1234, receipt reference, etc." style={fs} />
        </div>

        {inkind && !editing && (
          <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, marginBottom: 14, cursor: "pointer" }}>
            <input type="checkbox" checked={addToSupplies} onChange={(e) => setAddToSupplies(e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent, marginTop: 2 }} />
            <span>Also add it to <strong>Supplies and Equipment</strong> <span style={{ color: T.textMuted }}>— for things the society will keep and use, like a TV or display cases</span></span>
          </label>
        )}
        {inkind && (
          <div style={{ marginBottom: 14 }}>
            {lbl("Anything given in return? (optional)")}
            <div style={{ display: "flex", gap: 10 }}>
              <input value={quidDesc} onChange={(e) => setQuidDesc(e.target.value)} placeholder="Leave blank if nothing — e.g. event tickets" style={{ ...fs, flex: 2 }} />
              <input value={quidValue} onChange={(e) => setQuidValue(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Value $" style={{ ...fs, flex: 1 }} />
            </div>
            <p style={{ fontSize: 11.5, color: T.textMuted, margin: "5px 0 0", lineHeight: 1.5 }}>If blank, the receipt states that no goods or services were provided in exchange.</p>
          </div>
        )}

        {/* Recurring */}
        {!inkind && <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent }} />
            <span style={{ color: T.text }}>Recurring donation</span>
          </label>
          {recurring && (
            <select value={recurFreq} onChange={(e) => setRecurFreq(e.target.value)} style={{ ...fs, width: "auto", flex: "0 0 auto" }}>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
            </select>
          )}
        </div>}

        {/* Tribute */}
        <div style={{ marginBottom: tribute !== "none" ? 10 : 16 }}>
          {lbl("Tribute gift")}
          <select value={tribute} onChange={(e) => setTribute(e.target.value)} style={fs}>
            <option value="none">Not a tribute gift</option>
            <option value="honor">In honor of…</option>
            <option value="memory">In memory of…</option>
          </select>
        </div>
        {tribute !== "none" && (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 14, marginBottom: 16 }}>
            <div style={{ marginBottom: 10 }}>
              {lbl(tribute === "memory" ? "In memory of" : "In honor of")}
              <input value={honoree} onChange={(e) => setHonoree(e.target.value)} placeholder="Name of the person honored" style={fs} />
            </div>
            <div>
              {lbl("Notify (family/recipient — optional)")}
              <input value={notify} onChange={(e) => setNotify(e.target.value)} placeholder="Who to send a tribute notice to" style={fs} />
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} disabled={!canSave} style={{ ...btn(T), opacity: canSave ? 1 : 0.5 }}>
            {editing ? "Save changes" : inkind ? "Record in-kind gift" : `Record ${amount ? money(Number(amount)) : "donation"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function RecordDonation({ T, contacts, onSave, onAddToSale, onClose }) {
  const registerMode = !!onAddToSale;
  const [mode, setMode] = useState("existing");
  const [contactId, setContactId] = useState("");
  const [newName, setNewName] = useState("");
  const [amount, setAmount] = useState("");
  const [fund, setFund] = useState("General");
  const [method, setMethod] = useState("Cash");
  const [date, setDate] = useState(todayISO());
  const [tribute, setTribute] = useState("none"); // none | honor | memory
  const [honoree, setHonoree] = useState("");
  const [notify, setNotify] = useState(""); // family/notify name
  const donor = mode === "existing" ? (contactId ? fullName(contacts.find((c) => c.id === contactId)) : "") : newName.trim();
  const canSave = donor && Number(amount) > 0 && (tribute === "none" || honoree.trim());
  const tributeFields = tribute === "none" ? {} : { tribute, honoree: honoree.trim(), notify: notify.trim() };
  const save = () => {
    const dateLabel = toISODate(date) || date; // store ISO; screens format via fmtAnyDate
    if (registerMode) {
      // record the gift to giving history (paid via the register), and add a sale line
      onSave({ id: "d" + Date.now(), contact: donor, contactId: (mode === "existing" && contactId) ? contactId : undefined, amount: Number(amount), date: dateLabel, fund, method: "Register", ack: false, standalone: true, ...tributeFields });
      onAddToSale({ name: `${fund} fund donation — ${donor}`, price: Number(amount) });
      onClose();
      return;
    }
    // (This branch is currently unreachable — the one call site always passes
    // onAddToSale, so registerMode is always true — but kept correct in case a
    // second, non-register call site is ever added.)
    onSave({ id: "d" + Date.now(), contact: donor, contactId: (mode === "existing" && contactId) ? contactId : undefined, amount: Number(amount), date: dateLabel, fund, method, ack: false, standalone: true, ...tributeFields });
  };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{registerMode ? "Add donation to sale" : "Record donation"}</div>
        <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 16 }}>{registerMode ? "A one-time gift, added to the current sale and paid at the register." : "A one-time gift, separate from membership dues."}</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <button onClick={() => setMode("existing")} style={{ ...btn(T, mode === "existing" ? "primary" : "secondary", "sm"), flex: 1 }}>Existing contact</button>
          <button onClick={() => setMode("new")} style={{ ...btn(T, mode === "new" ? "primary" : "secondary", "sm"), flex: 1 }}>New donor</button>
        </div>
        {mode === "existing" ? (
          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Search for a donor</label>
            <MemberSearch T={T} contacts={contacts} value={contactId} onPick={setContactId} />
          </div>
        ) : (
          <div style={{ marginBottom: 12 }}><Field T={T} label="Donor name" value={newName} onChange={setNewName} placeholder="First Last or organization" /></div>
        )}
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <Field T={T} label="Amount ($)" value={amount} onChange={setAmount} type="number" placeholder="0.00" />
          <Field T={T} label="Date" value={date} onChange={setDate} type="date" />
        </div>
        <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
          <Select T={T} label="Fund" value={fund} onChange={setFund} options={["General", "Building", "Acquisitions", "Education", "Endowment"]} />
          {!registerMode && <Select T={T} label="Paid by" value={method} onChange={setMethod} options={["Cash", "Credit card", "Check", "Stripe", "PayPal"]} />}
        </div>
        <div style={{ marginBottom: tribute === "none" ? 16 : 12 }}>
          <Select T={T} label="Tribute gift" value={tribute} onChange={setTribute} options={[{ value: "none", label: "Not a tribute gift" }, { value: "honor", label: "In honor of…" }, { value: "memory", label: "In memory of…" }]} />
        </div>
        {tribute !== "none" && (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 14, marginBottom: 16 }}>
            <Field T={T} label={tribute === "memory" ? "In memory of" : "In honor of"} value={honoree} onChange={setHonoree} placeholder="Name of the person honored" />
            <div style={{ marginTop: 10 }}><Field T={T} label="Notify (family/recipient, optional)" value={notify} onChange={setNotify} placeholder="Who to send a tribute notice to" /></div>
            <p style={tiny(T)}>The tribute is saved with the gift. If you named someone to notify, you can print a tribute notice from the donor's Giving panel.</p>
          </div>
        )}
        {registerMode && Number(amount) > 0 && (
          <div style={{ background: T.accentSoft, border: `1px solid ${T.accent}33`, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 16, fontSize: 13, color: T.text }}>
            Adds <strong>{money(Number(amount))}</strong> to the current sale for a {fund} fund gift. Paid with the rest of the sale at the register.
          </div>
        )}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} disabled={!canSave} style={{ ...btn(T), opacity: canSave ? 1 : 0.5 }}>{registerMode ? `Add ${amount ? money(Number(amount)) : "gift"} to sale` : `Record ${amount ? money(Number(amount)) : "donation"}`}</button>
        </div>
      </div>
    </div>
  );
}

// ════ END OF DAY (open the drawer in the morning, close & count at night) ════
function EndOfDay({ T, till, setTill, sales, setSales, recordDrawerClose }) {
  const [tillInput, setTillInput] = useState("100.00");
  const [closing, setClosing] = useState(false);

  const cashSales = sales.filter((s) => s.tenderId === "cash");
  const cashTaken = cashSales.reduce((a, s) => a + s.total, 0);
  const expectedDrawer = (till || 0) + cashTaken;
  const cardTotal = sales.filter((s) => s.tenderId === "credit").reduce((a, s) => a + s.total, 0);
  const checkTotal = sales.filter((s) => s.tenderId === "check").reduce((a, s) => a + s.total, 0);
  const salesTotal = sales.reduce((a, s) => a + s.total, 0);

  // closing the drawer reuses the CashOut counting screen
  if (closing && till !== null) {
    return <CashOut T={T} till={till} expectedDrawer={expectedDrawer} cashTaken={cashTaken} cardTotal={cardTotal} checkTotal={checkTotal} sales={sales}
      recordDrawerClose={recordDrawerClose} back={() => setClosing(false)}
      onClosed={() => { setTill(null); setSales([]); setClosing(false); }} />;
  }

  // ── drawer closed: open it ──
  if (till === null) {
    return (
      <Page T={T} title="Start & End Day" help={HELP.endofday} sub="Open the cash drawer to start selling, and close it out to count cash at the end of the day.">
        <Panel T={T} title="Open the drawer">
          <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px", maxWidth: 520 }}>Enter the starting cash in the till. Hestia uses this to tell you how much should be in the drawer when you close out.</p>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", maxWidth: 360 }}>
            <Field T={T} label="Opening till amount" value={tillInput} onChange={setTillInput} type="number" />
            <button onClick={() => setTill(Number(tillInput) || 0)} style={btn(T)}>Open drawer</button>
          </div>
          <p style={tiny(T)}>A common starting till is $100 to $150 in small bills and coins for making change. Once open, ring up sales on the Point of Sale page.</p>
        </Panel>
      </Page>
    );
  }

  // ── drawer open: show the day so far + close button ──
  return (
    <Page T={T} title="Start & End Day" help={HELP.endofday} sub="The drawer is open. Ring up sales on Point of Sale; come back here to close out and count."
      action={<Badge T={T} tone={T.green}>Drawer open · {money(expectedDrawer)}</Badge>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={money(till)} l="Opening till" />
        <Stat T={T} n={sales.length} l="Sales today" />
        <Stat T={T} n={money(salesTotal)} l="Total sales" />
        <Stat T={T} n={money(expectedDrawer)} l="Expected in drawer" />
      </div>
      <div className="two-col" style={two}>
        <Panel T={T} title="Today so far">
          <KV T={T} k="Opening till" v={money(till)} />
          <KV T={T} k="Cash sales" v={money(cashTaken)} />
          <KV T={T} k="Card sales" v={money(cardTotal)} />
          <KV T={T} k="Check sales" v={money(checkTotal)} />
          <KV T={T} k="Expected in drawer (cash)" v={money(expectedDrawer)} />
          <p style={tiny(T)}>Expected drawer is the opening till plus cash sales. Card and check totals don't sit in the drawer; they're shown so your close-out report is complete.</p>
        </Panel>
        <Panel T={T} title="Close the drawer">
          <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 14px" }}>At the end of the day, count the cash in the drawer and record it. Hestia compares your count against what's expected and saves an over/short record to the cash drawer history.</p>
          {sales.length === 0 && <p style={{ fontSize: 12.5, color: T.textDim, margin: "0 0 12px" }}>No sales recorded yet today, but you can still close out.</p>}
          <button onClick={() => setClosing(true)} style={btn(T)}>Count & close drawer</button>
        </Panel>
      </div>
    </Page>
  );
}

// ════ POINT OF SALE ════
function POS({ T, stock, setStock, addPayment, addDonation, saveContact, recordSale, salesHistory, till, setTill, sales, setSales, goEndOfDay, contacts, discounts, posSettings }) {
  const [cart, setCart] = useState({});
  const [custom, setCustom] = useState({ name: "", amt: "" });
  const [shopQ, setShopQ] = useState("");      // register item search
  const [shopPage, setShopPage] = useState(0); // register item pagination
  const [stage, setStage] = useState("sale");
  const [tender, setTender] = useState("cash");
  const [tendered, setTendered] = useState("");
  const [ref, setRef] = useState("");
  const [done, setDone] = useState(null);
  const [openCount, setOpenCount] = useState({}); // denomination counts for opening the drawer
  const [openManual, setOpenManual] = useState(""); // manual opening amount (alternative to counting)
  const [memberId, setMemberId] = useState("");     // optional member attached to the sale
  const [discountId, setDiscountId] = useState(""); // optional applied discount
  const [taxOn, setTaxOn] = useState(posSettings?.taxDefaultOn ?? true); // per-sale tax toggle
  const [regModal, setRegModal] = useState(null); // "membership" | "donation" | null — tab-launched windows
  const [cashier, setCashier] = useState(""); // who is ringing up sales this session

  const taxRate = (posSettings?.taxRate ?? 8.25) / 100;
  const lines = Object.entries(cart).map(([id, l]) => ({ ...l, id, ext: l.price * l.qty }));
  const itemCount = lines.reduce((a, l) => a + l.qty, 0); // running count of items being purchased
  const subtotal = lines.reduce((a, l) => a + l.ext, 0);
  const disc = (discounts || []).find((d) => d.id === discountId) || null;
  const discountAmt = !disc ? 0 : disc.kind === "fixed" ? Math.min(disc.amount, subtotal) : subtotal * (disc.amount / 100);
  const taxable = Math.max(0, subtotal - discountAmt);
  // tax-exempt items: only the non-exempt portion of the (discounted) subtotal is taxed
  const exemptSub = lines.filter((l) => l.taxExempt).reduce((a, l) => a + l.ext, 0);
  const taxableSub = subtotal - exemptSub;
  const taxableShare = subtotal > 0 ? taxableSub / subtotal : 0; // discount spread proportionally
  const taxBase = Math.max(0, taxable * taxableShare);
  const tax = taxOn ? Math.round(taxBase * taxRate * 100) / 100 : 0;
  const total = Math.round((taxable + tax) * 100) / 100;
  const member = (contacts || []).find((c) => c.id === memberId) || null;
  const tt = TENDER_TYPES.find((x) => x.id === tender);
  // compare in whole cents so exact change isn't seen as a penny short (float rounding)
  const tenderedCents = Math.round((Number(tendered) || 0) * 100);
  const totalCents = Math.round(total * 100);
  const change = tt?.builtin && tendered !== "" ? (tenderedCents - totalCents) / 100 : 0;
  const needsRef = !tt.builtin;

  // Never sell more than are on hand (items with no stock count are untracked).
  const onHand = (pid) => { const p = (stock || []).find((x) => x.id === pid); return p && typeof p.stock === "number" ? p.stock : Infinity; };
  const addProduct = (p) => {
    const have = (cart[p.id]?.qty || 0);
    if (have + 1 > onHand(p.id)) { setScanMsg({ ok: false, text: `Only ${onHand(p.id)} of ${p.name} in stock` }); return; }
    setCart((c) => ({ ...c, [p.id]: { name: p.name, price: p.price, qty: (c[p.id]?.qty || 0) + 1, taxExempt: !!p.taxExempt, productId: p.id } }));
  };
  // add an arbitrary priced line (used by the Membership/Donation tabs)
  const addLine = ({ name, price }) => { const id = "ln" + Date.now() + Math.random().toString(36).slice(2, 5); setCart((c) => ({ ...c, [id]: { name, price: Number(price) || 0, qty: 1, taxExempt: true, kind: "nonsale" } })); }; // dues/donations: never sales-taxed

  // ── barcode scanner support ──
  // A USB scanner types the code fast and presses Enter. We buffer rapid
  // keystrokes and, on Enter, match the buffer to an item code and add one.
  // Slow typing (a human in the search box) is ignored, so it never interferes.
  const [scanMsg, setScanMsg] = useState(null); // { ok, text } feedback flash
  const scanBuf = React.useRef({ str: "", last: 0 });
  React.useEffect(() => {
    if (till === null || stage !== "sale") return; // only listen while the register is ready to sell
    const onKey = (e) => {
      // ignore typing in real inputs (search, custom amount, etc.)
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const now = Date.now();
      const b = scanBuf.current;
      if (now - b.last > 120) b.str = ""; // gap too long → new entry (not part of a scan burst)
      b.last = now;
      if (e.key === "Enter") {
        const code = b.str.trim();
        b.str = "";
        if (!code) return;
        const p = stock.find((x) => (x.code || "").toLowerCase() === code.toLowerCase());
        if (p && p.stock !== 0) {
          addProduct(p);
          setScanMsg({ ok: true, text: `Added ${p.name}` });
        } else if (p && p.stock === 0) {
          setScanMsg({ ok: false, text: `${p.name} is out of stock` });
        } else {
          setScanMsg({ ok: false, text: `No item with code ${code}` });
        }
        e.preventDefault();
      } else if (e.key.length === 1) {
        b.str += e.key; // build up the scanned code
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [till, stage, stock]);
  // auto-dismiss the scan flash
  React.useEffect(() => {
    if (!scanMsg) return;
    const t = setTimeout(() => setScanMsg(null), 2200);
    return () => clearTimeout(t);
  }, [scanMsg]);
  const addCustom = () => {
    if (!(Number(custom.amt) > 0)) { setScanMsg({ ok: false, text: "Enter an amount greater than $0" }); return; }
    const id = "custom" + Date.now();
    setCart((c) => ({ ...c, [id]: { name: custom.name || "Custom amount", price: Number(custom.amt), qty: 1 } }));
    setCustom({ name: "", amt: "" });
  };
  const dec = (id) => { const q = (cart[id]?.qty || 0) - 1; const n = { ...cart }; q <= 0 ? delete n[id] : (n[id] = { ...n[id], qty: q }); setCart(n); };
  const canTender = lines.length > 0 && (tt.builtin ? tenderedCents >= totalCents : !needsRef || ref.trim());

  const complete = () => {
    const now = new Date();
    // Number from ALL past sales, not just this drawer session — sessions used to
    // restart at S0043, giving many sales the same number (and refunding one
    // marked them all refunded).
    const nextSaleNum = [...(sales || []), ...(salesHistory || [])].reduce((max, s) => { const n = parseInt(String(s.id || "").replace(/\D/g, ""), 10); return Number.isFinite(n) && n > max ? n : max; }, 42) + 1;
    const sale = { id: "S" + String(nextSaleNum).padStart(4, "0"), lines: [...lines], subtotal, discountName: disc ? disc.name : "", discountAmt, taxed: taxOn, member: member ? fullName(member) : "", memberId: memberId || "", cashier: cashier || "", tax, total, tender: tt.label, tenderId: tender, ref: needsRef ? ref : "", cash: tt.builtin ? Number(tendered) : 0, change: tt.builtin ? change : 0, time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), iso: now.toISOString(), dateStr: now.toLocaleDateString() };
    setSales([sale, ...sales]); setDone(sale); setStage("done");
    if (recordSale) recordSale(sale); // persist to historical Records
    // Take sold items out of stock (sales never reduced stock before 0.9.90; refunds added it back).
    if (setStock) setStock((st) => st.map((p) => { const sold = lines.filter((l) => (l.productId || l.id) === p.id).reduce((a, l) => a + l.qty, 0); return sold && typeof p.stock === "number" ? { ...p, stock: Math.max(0, p.stock - sold) } : p; }));
    if (addPayment) addPayment({ who: member ? fullName(member) : "Walk-in", what: `Shop sale ${sale.id}`, amt: total, type: tt.label, ref: needsRef ? ref : "", date: now.toLocaleDateString("en-US", { month: "short", day: "numeric" }), src: "sale" });
  };
  const reset = () => { setCart({}); setTendered(""); setRef(""); setTender("cash"); setStage("sale"); setDone(null); setMemberId(""); setDiscountId(""); setTaxOn(posSettings?.taxDefaultOn ?? true); };

  const printReceipt = (s) => printHTML(`Receipt ${s.id}`, `
    <h1>Receipt</h1><div class="sub">${s.id} · ${s.dateStr || new Date().toLocaleDateString()} ${s.time}</div>
    <table><tbody>${(s.lines || []).map(l => `<tr><td>${l.qty}× ${escHtml(l.name)}</td><td style="text-align:right">${money(l.ext)}</td></tr>`).join("")}</tbody></table>
    <div class="row"><span class="k">Subtotal</span><span>${money(s.subtotal)}</span></div>
    ${s.discountAmt ? `<div class="row"><span class="k">Discount${s.discountName ? " (" + s.discountName + ")" : ""}</span><span>−${money(s.discountAmt)}</span></div>` : ""}
    ${s.taxed ? `<div class="row"><span class="k">Tax</span><span>${money(s.tax)}</span></div>` : `<div class="row"><span class="k">Tax</span><span>Exempt</span></div>`}
    <div class="row tot"><span>Total</span><span>${money(s.total)}</span></div>
    ${s.member ? `<div class="row"><span class="k">Member</span><span>${escHtml(s.member)}</span></div>` : ""}
    <div class="row"><span class="k">Paid by</span><span>${escHtml(s.tender)}${s.ref ? " · ref " + escHtml(s.ref) : ""}</span></div>
    ${s.tenderId === "cash" ? `<div class="row"><span class="k">Tendered</span><span>${money(s.cash)}</span></div><div class="row"><span class="k">Change</span><span>${money(s.change)}</span></div>` : ""}
    <p style="text-align:center;color:#64748b;margin-top:24px">Thank you for supporting ${escHtml(ORG_NAME || "us")}.</p>`);

  // ── cash-out math ──
  const cashSales = sales.filter((s) => s.tenderId === "cash");
  const cashTaken = cashSales.reduce((a, s) => a + s.total, 0);
  const expectedDrawer = (till || 0) + cashTaken; // change is already netted in total vs tendered; expected = opening + cash sales

  // ── DRAWER NOT OPEN: count the cash and open the drawer right here ──
  if (till === null) {
    const countTotal = DENOMS.reduce((a, d) => a + d.v * (Number(openCount[d.id]) || 0), 0);
    const usingCount = Object.values(openCount).some((n) => Number(n) > 0);
    const openingAmount = usingCount ? countTotal : (Number(openManual) || 0);
    const open = () => { setTill(Math.round(openingAmount * 100) / 100); setOpenCount({}); setOpenManual(""); };
    return (
      <Page T={T} title="Register" help={HELP.pos} sub="Open the cash drawer to start ringing up sales.">
        <div className="two-col" style={two}>
          <Panel T={T} title="Count the drawer">
            <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Count what's in the till and enter how many of each. Hestia adds it up for you. Or skip this and type the total on the right.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {DENOMS.map((d) => (
                <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 48, fontSize: 13, fontWeight: 700, color: T.text }}>{d.label}</span>
                  <span style={{ color: T.textDim, fontSize: 13 }}>×</span>
                  <input type="number" min="0" value={openCount[d.id] || ""} onChange={(e) => setOpenCount({ ...openCount, [d.id]: e.target.value })} placeholder="0"
                    style={{ width: 70, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 13.5, color: T.text, outline: "none" }} />
                  <span style={{ marginLeft: "auto", fontSize: 13, color: T.textMuted, fontFamily: T.fontDisplay, fontWeight: 700 }}>{money(d.v * (Number(openCount[d.id]) || 0))}</span>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", borderTop: `1px solid ${T.border}`, marginTop: 12, paddingTop: 12 }}>
              <span style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700 }}>Counted total</span>
              <span style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>{money(countTotal)}</span>
            </div>
          </Panel>
          <Panel T={T} title="Open the drawer">
            <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Starting amount in the drawer</label>
            <div style={{ display: "flex", alignItems: "center", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "0 13px", marginBottom: 6 }}>
              <span style={{ fontFamily: T.fontDisplay, fontSize: 20, color: T.textMuted }}>$</span>
              <input type="number" value={usingCount ? countTotal.toFixed(2) : openManual} onChange={(e) => { setOpenManual(e.target.value); setOpenCount({}); }} placeholder="0.00"
                style={{ flex: 1, border: "none", background: "none", padding: "12px 7px", fontSize: 20, fontFamily: T.fontDisplay, fontWeight: 800, color: T.text, outline: "none", width: "100%" }} />
            </div>
            <p style={tiny(T)}>{usingCount ? "Using your counted total from the left. Edit a count to change it, or clear the counts to type an amount instead." : "Type the starting cash, or count it bill-by-bill on the left and it fills in here."}</p>
            <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "11px 13px", margin: "8px 0 14px", fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>A common starting till is $100 to $150 in small bills and coins for making change. Hestia uses this opening amount to tell you how much should be in the drawer at close.</div>
            <button onClick={open} disabled={openingAmount <= 0} style={{ ...btn(T), width: "100%", opacity: openingAmount > 0 ? 1 : 0.5 }}>Open drawer with {money(openingAmount)}</button>
          </Panel>
        </div>
      </Page>
    );
  }

  // ── REGISTER ──
  return (
    <Page T={T} title="Register" help={HELP.pos} sub="Gift-shop register. Cash math built in, card and check recorded by reference."
      action={<>
        <Badge T={T} tone={T.green}>Drawer open · {money(expectedDrawer)}</Badge>
        <button onClick={goEndOfDay} style={{ ...btn(T, "secondary"), whiteSpace: "nowrap" }}>Start &amp; End Day</button>
      </>}>
      {regModal === "membership" && <RecordMembership T={T} contacts={contacts} saveContact={saveContact} addDonation={addDonation} onAddToSale={addLine} onClose={() => setRegModal(null)} />}
      {regModal === "donation" && <RecordDonation T={T} contacts={contacts} onSave={(d) => addDonation && addDonation(d)} onAddToSale={addLine} onClose={() => setRegModal(null)} />}
      <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 16 }}>
        <div>
          {(() => {
            const PER = 12;
            const filtered = stock.filter((p) => !shopQ || p.name.toLowerCase().includes(shopQ.toLowerCase()) || (p.code || "").toLowerCase().includes(shopQ.toLowerCase()) || (p.cat || "").toLowerCase().includes(shopQ.toLowerCase()));
            const pageCount = Math.max(1, Math.ceil(filtered.length / PER));
            const page = Math.min(shopPage, pageCount - 1);
            const shown = filtered.slice(page * PER, page * PER + PER);
            return (
              <Panel T={T} title="Shop items" pad={14} head={<span style={{ fontSize: 12, color: T.textMuted }}>{filtered.length} item{filtered.length === 1 ? "" : "s"}</span>}>
                <div style={{ display: "flex", gap: 6, marginBottom: 12, borderBottom: `1px solid ${T.border}`, paddingBottom: 12 }}>
                  <button style={{ ...btn(T, "primary", "sm"), flex: 1 }}>Catalog</button>
                  <button onClick={() => setRegModal("membership")} style={{ ...btn(T, "secondary", "sm"), flex: 1 }}>🎟️ Membership</button>
                  <button onClick={() => setRegModal("donation")} style={{ ...btn(T, "secondary", "sm"), flex: 1 }}>🎁 Donation</button>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <input value={shopQ} onChange={(e) => { setShopQ(e.target.value); setShopPage(0); }} placeholder="Search items by name, code, or category…"
                    style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 13px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: T.textDim, marginTop: 7 }}><span style={{ fontSize: 13 }}>📷</span>Scanner ready — scan a barcode to add the item automatically.</div>
                </div>
                {filtered.length === 0 ? (
                  <div style={{ color: T.textDim, fontSize: 13, textAlign: "center", padding: "30px 0" }}>{stock.length === 0 ? "No items in the catalog yet. Add them under Shop Catalog." : "No items match your search."}</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {shown.map((p) => {
                      const low = p.stock <= 3;
                      return (
                        <button key={p.id} disabled={p.stock === 0} onClick={() => addProduct(p)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", opacity: p.stock === 0 ? 0.5 : 1, cursor: p.stock === 0 ? "not-allowed" : "pointer", width: "100%" }}>
                          {p.photo ? <img src={p.photo} alt="" style={{ width: 40, height: 40, borderRadius: T.radiusSm, objectFit: "cover", flexShrink: 0 }} />
                            : <div style={{ width: 40, height: 40, borderRadius: T.radiusSm, background: T.surfaceAlt, display: "grid", placeItems: "center", fontSize: 16, flexShrink: 0, color: T.textDim }}>🏷️</div>}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
                            <div style={{ fontSize: 11, color: T.textDim }}>{p.code}{low && p.stock > 0 ? ` · ${p.stock} left` : ""}{p.stock === 0 ? " · out of stock" : ""}</div>
                          </div>
                          <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 800 }}>{money(p.price)}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
                {pageCount > 1 && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 14 }}>
                    <button onClick={() => setShopPage(Math.max(0, page - 1))} disabled={page === 0} style={{ ...btn(T, "secondary", "sm"), opacity: page === 0 ? 0.4 : 1 }}>‹ Prev</button>
                    <span style={{ fontSize: 12.5, color: T.textMuted }}>Page {page + 1} of {pageCount}</span>
                    <button onClick={() => setShopPage(Math.min(pageCount - 1, page + 1))} disabled={page >= pageCount - 1} style={{ ...btn(T, "secondary", "sm"), opacity: page >= pageCount - 1 ? 0.4 : 1 }}>Next ›</button>
                  </div>
                )}
              </Panel>
            );
          })()}
        </div>

        <div style={{ height: "fit-content", position: "sticky", top: 20 }}>
          {stage === "sale" && (
            <Panel T={T} title="Custom amount" pad={14}>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                <Field T={T} label="Description (optional)" value={custom.name} onChange={(v) => setCustom({ ...custom, name: v })} placeholder="Special item, not in catalog…" w={2} />
                <Field T={T} label="Amount" value={custom.amt} onChange={(v) => setCustom({ ...custom, amt: v })} placeholder="0.00" type="number" w={1} />
                <button onClick={addCustom} style={btn(T)}>Add</button>
              </div>
              <p style={tiny(T)}>For a shop item that isn't in the catalog. Membership dues go under Memberships and donations under Donors & Giving, so they're tracked properly.</p>
            </Panel>
          )}
          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 18, boxShadow: T.shadow }}>
          {stage === "sale" && (<>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <span style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 700 }}>Current sale {itemCount > 0 && <span style={{ fontSize: 12.5, color: T.textMuted, fontWeight: 600 }}>· {itemCount} item{itemCount === 1 ? "" : "s"}</span>}</span>
              {lines.length > 0 && <button onClick={() => setCart({})} style={linkBtn(T)}>clear</button>}
            </div>
            {scanMsg && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, background: scanMsg.ok ? T.green + "1a" : T.red + "1a", border: `1px solid ${scanMsg.ok ? T.green : T.red}55`, color: scanMsg.ok ? T.green : T.red, borderRadius: T.radiusMd, padding: "8px 11px", fontSize: 12.5, fontWeight: 600, marginBottom: 10 }}>
                <span style={{ fontSize: 14 }}>{scanMsg.ok ? "✓" : "⚠"}</span>{scanMsg.text}
              </div>
            )}
            <div style={{ maxHeight: 320, overflowY: "auto", marginBottom: 8, marginRight: -4, paddingRight: 4 }}>
              {lines.length === 0 && <div style={{ color: T.textDim, fontSize: 13, textAlign: "center", padding: "30px 0" }}>Tap a product or add a custom amount.</div>}
              {lines.map((l) => (
                <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.name}</div><div style={muted2(T)}>{money(l.price)} × {l.qty}</div></div>
                  <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                    <button onClick={() => dec(l.id)} style={{ width: 22, height: 22, borderRadius: T.radiusSm, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.text, fontSize: 14, lineHeight: 1 }}>–</button>
                    <span style={{ width: 16, textAlign: "center", fontSize: 12.5, fontWeight: 700 }}>{l.qty}</span>
                    <button onClick={() => { if (l.productId && l.qty + 1 > onHand(l.productId)) { setScanMsg({ ok: false, text: `Only ${onHand(l.productId)} of ${l.name} in stock` }); return; } setCart((c) => ({ ...c, [l.id]: { ...c[l.id], qty: c[l.id].qty + 1 } })); }} style={{ width: 22, height: 22, borderRadius: T.radiusSm, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.text, fontSize: 14, lineHeight: 1 }}>+</button>
                  </div>
                  <div style={{ fontFamily: T.fontDisplay, fontSize: 14, fontWeight: 800, width: 56, textAlign: "right" }}>{money(l.ext)}</div>
                </div>
              ))}
            </div>
            {/* member, discount, and tax controls */}
            <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
              <div>
                <label style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Cashier (optional)</label>
                <input value={cashier} onChange={(e) => setCashier(e.target.value)} placeholder="Who's ringing up?" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13, color: T.text, outline: "none", boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Member (optional)</label>
                <select value={memberId} onChange={(e) => setMemberId(e.target.value)} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13, color: T.text, outline: "none" }}>
                  <option value="">Walk-in (no member)</option>
                  {(contacts || []).filter((c) => c.tags && c.tags.includes("Member") && !c.deceased).sort((a, b) => fullName(a).localeCompare(fullName(b))).map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Discount</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <select value={discountId} onChange={(e) => setDiscountId(e.target.value)} style={{ flex: 1, border: `1px solid ${disc ? T.accent : T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13, color: T.text, outline: "none" }}>
                    <option value="">No discount</option>
                    {(discounts || []).map((d) => <option key={d.id} value={d.id}>{d.name} ({d.kind === "fixed" ? money(d.amount) : d.amount + "%"})</option>)}
                  </select>
                  {disc && <button onClick={() => setDiscountId("")} title="Remove discount" style={{ border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.red, borderRadius: T.radiusSm, padding: "0 11px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Remove</button>}
                </div>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12.5, color: T.text }}>
                <input type="checkbox" checked={taxOn} onChange={(e) => setTaxOn(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                Apply sales tax ({(taxRate * 100).toFixed(2).replace(/\.?0+$/, "")}%){!taxOn && <span style={{ color: T.orange, fontWeight: 600 }}>· tax off</span>}
              </label>
            </div>
            <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10, marginTop: 8 }}>
              <PRow T={T} l="Subtotal" v={money(subtotal)} />
              {disc && <PRow T={T} l={`Discount (${disc.name})`} v={`−${money(discountAmt)}`} />}
              <PRow T={T} l={taxOn ? `Tax (${(taxRate * 100).toFixed(2).replace(/\.?0+$/, "")}%)` : "Tax (off)"} v={taxOn ? money(tax) : "—"} />
              <PRow T={T} l="Total" v={money(total)} big />
            </div>
            <button disabled={!lines.length} onClick={() => setStage("tender")} style={{ marginTop: 12, width: "100%", background: lines.length ? T.accent : T.surfaceAlt, color: lines.length ? "#fff" : T.textDim, border: "none", padding: "13px", borderRadius: T.radiusMd, fontSize: 14, fontWeight: 700 }}>Take payment · {money(total)}</button>
          </>)}
          {stage === "tender" && (<>
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Payment<button onClick={() => setStage("sale")} style={linkBtn(T)}>back</button></div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 32, fontWeight: 800, textAlign: "center", margin: "4px 0 14px" }}>{money(total)}</div>
            <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 500, display: "block", marginBottom: 6 }}>How did they pay?</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 7, marginBottom: 14 }}>
              {TENDER_TYPES.map((x) => <button key={x.id} onClick={() => { setTender(x.id); setTendered(""); setRef(""); }} style={{ border: `1px solid ${tender === x.id ? T.accent : T.border}`, background: tender === x.id ? T.accentSoft : T.surfaceAlt, color: tender === x.id ? T.accent : T.text, padding: "10px 6px", borderRadius: T.radiusMd, fontSize: 12.5, fontWeight: 600 }}>{x.label}</button>)}
            </div>
            {tt.builtin ? (<>
              <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 500, display: "block", marginBottom: 6 }}>Cash tendered</label>
              <div style={{ display: "flex", alignItems: "center", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "0 13px" }}>
                <span style={{ fontFamily: T.fontDisplay, fontSize: 20, color: T.textMuted }}>$</span>
                <input autoFocus type="number" value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder="0.00" style={{ flex: 1, border: "none", background: "none", padding: "12px 7px", fontSize: 20, fontFamily: T.fontDisplay, fontWeight: 800, color: T.text, outline: "none", width: "100%" }} />
              </div>
              {tendered !== "" && <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, textAlign: "center", marginTop: 12, color: change < 0 ? T.red : T.green }}>{change < 0 ? `${money(Math.abs(change))} short` : `Change due ${money(change)}`}</div>}
            </>) : (<>
              <div style={{ fontSize: 12, color: T.textMuted, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "10px 12px", lineHeight: 1.45, marginBottom: 12 }}>Run the {tt.label.toLowerCase()} on your own device, then record it here. Hestia logs the sale, it does not process the payment.</div>
              <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 500, display: "block", marginBottom: 6 }}>{tender === "check" ? "Check number" : "Reference number (optional)"}</label>
              <input autoFocus value={ref} onChange={(e) => setRef(e.target.value)} placeholder={tender === "check" ? "Check no." : "Last 4, auth code…"} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 13px", fontSize: 14, color: T.text, outline: "none" }} />
            </>)}
            <button disabled={!canTender} onClick={complete} style={{ marginTop: 12, width: "100%", background: canTender ? T.accent : T.surfaceAlt, color: canTender ? "#fff" : T.textDim, border: "none", padding: "13px", borderRadius: T.radiusMd, fontSize: 14, fontWeight: 700 }}>Record sale</button>
          </>)}
          {stage === "done" && done && (
            <div style={{ textAlign: "center", paddingTop: 6 }}>
              <div style={{ width: 46, height: 46, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 23, margin: "0 auto 10px" }}>✓</div>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Sale recorded</div><div style={muted2(T)}>{done.id}</div>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 30, fontWeight: 800, margin: "14px 0 4px" }}>{money(done.total)}</div>
              <div style={muted2(T)}>{done.tender}{done.ref && ` · ref ${done.ref}`}</div>
              {done.tenderId === "cash" && <div style={{ color: T.green, fontSize: 13, marginTop: 4 }}>Change given {money(done.change)}</div>}
              <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
                <button onClick={() => printReceipt(done)} style={{ ...btn(T, "secondary"), flex: 1 }}>Print receipt</button>
                <button onClick={reset} style={{ ...btn(T), flex: 1 }}>New sale</button>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    </Page>
  );
}
// ════ SALES RECORDS (historical completed sales, searchable, reprintable) ════
// ════ RECORDS & REPORTS (POS sales records + printable reports, tabbed) ════
function RecordsReports({ T, salesHistory, setSalesHistory, addPayment, stock, setStock, contacts, donations, payments, levels, inventory, drawerHistory, contactTags, initialTab, focused }) {
  const [tab, setTab] = useState(initialTab || "posreports");
  // When opened as a focused report (Financial under Fundraising, Contact under
  // People), show only that report and hide the tab switcher — the nav is the
  // switcher now. The full "Records & Reports" page (Office) keeps all tabs.
  const tabBar = focused ? null : (
    <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
      <button onClick={() => setTab("posreports")} style={btn(T, tab === "posreports" ? "primary" : "secondary")}>POS Reports</button>
      <button onClick={() => setTab("financial")} style={btn(T, tab === "financial" ? "primary" : "secondary")}>Financial reports</button>
      <button onClick={() => setTab("contact")} style={btn(T, tab === "contact" ? "primary" : "secondary")}>Contact reports</button>
    </div>
  );
  // refund a sale: mark it refunded, add a reversing (negative) payment, restock items
  const refundSale = (s, reason) => {
    if (!s || s.refunded) return;
    setSalesHistory((h) => h.map((x) => x.id === s.id && (x.iso || "") === (s.iso || "") ? { ...x, refunded: true, refundReason: reason || "", refundedAt: new Date().toISOString() } : x)); // id alone isn't unique in older data
    if (addPayment) addPayment({ who: s.member || "Walk-in", what: `Refund — sale ${s.id}${reason ? " (" + reason + ")" : ""}`, amt: -(s.total || 0), type: s.tender || "Cash", ref: "", date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }), src: "sale", refund: true });
    // restock any catalog items from the sale
    if (setStock) setStock((st) => st.map((p) => { const back = (s.lines || []).filter((l) => l.kind !== "nonsale" && ((l.productId || l.id) === p.id || (!l.productId && l.name === p.name))).reduce((a, l) => a + (Number(l.qty) || 0), 0); return back && typeof p.stock === "number" ? { ...p, stock: p.stock + back } : p; }));
  };
  if (tab === "posreports") return <SalesRecords T={T} salesHistory={salesHistory} onRefund={refundSale} tabs={tabBar} />;
  return <Reports T={T} contacts={contacts} donations={donations} stock={stock} payments={payments} levels={levels} inventory={inventory} drawerHistory={drawerHistory} salesHistory={salesHistory} contactTags={contactTags} category={tab} tabs={tabBar} />;
}

function SalesRecords({ T, salesHistory, onRefund, tabs }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(null);
  const [refunding, setRefunding] = useState(null); // sale being refunded (modal)
  const [showAdv, setShowAdv] = useState(false);
  const [fFrom, setFFrom] = useState("");       // date from (yyyy-mm-dd)
  const [fTo, setFTo] = useState("");           // date to
  const [fTender, setFTender] = useState("");   // payment type
  const [fMin, setFMin] = useState("");         // min total
  const [fMax, setFMax] = useState("");         // max total
  const [fItem, setFItem] = useState("");       // item name contains
  const [fMember, setFMember] = useState("");   // member name contains
  const hist = salesHistory || [];
  const clearAdv = () => { setFFrom(""); setFTo(""); setFTender(""); setFMin(""); setFMax(""); setFItem(""); setFMember(""); };
  const advActive = fFrom || fTo || fTender || fMin || fMax || fItem || fMember;

  const reprint = (s) => printHTML(`Receipt ${s.id}`, `
    <h1>Receipt</h1><div class="sub">${s.id} · ${s.dateStr || ""} ${s.time || ""}</div>
    <table><tbody>${(s.lines || []).map(l => `<tr><td>${l.qty}× ${escHtml(l.name)}</td><td style="text-align:right">${money(l.ext)}</td></tr>`).join("")}</tbody></table>
    <div class="row"><span class="k">Subtotal</span><span>${money(s.subtotal)}</span></div>
    ${s.discountAmt ? `<div class="row"><span class="k">Discount${s.discountName ? " (" + escHtml(s.discountName) + ")" : ""}</span><span>−${money(s.discountAmt)}</span></div>` : ""}
    <div class="row"><span class="k">Tax</span><span>${s.taxed === false ? "Exempt" : money(s.tax)}</span></div>
    <div class="row tot"><span>Total</span><span>${money(s.total)}</span></div>
    <div class="row"><span class="k">Paid by</span><span>${escHtml(s.tender)}${s.ref ? " · ref " + escHtml(s.ref) : ""}</span></div>
    ${s.refunded ? `<p style="text-align:center;color:#dc2626;font-weight:700">REFUNDED${s.refundReason ? " — " + escHtml(s.refundReason) : ""}</p>` : ""}
    ${s.tenderId === "cash" ? `<div class="row"><span class="k">Tendered</span><span>${money(s.cash)}</span></div><div class="row"><span class="k">Change</span><span>${money(s.change)}</span></div>` : ""}
    <p style="text-align:center;color:#64748b;margin-top:24px">Thank you for supporting ${escHtml(ORG_NAME || "us")}.</p>`);

  const matches = (s) => {
    // quick search box
    if (q) {
      const query = q.toLowerCase().trim();
      const idNorm = (s.id || "").toLowerCase().replace(/^s0*/, "");
      const qNorm = query.replace(/^s0*/, "").replace(/^0+/, "");
      const hay = `${s.id} ${s.dateStr || ""} ${s.tender || ""} ${s.ref || ""} ${s.member || ""} ${(s.lines || []).map((l) => l.name).join(" ")}`.toLowerCase();
      if (!(qNorm && idNorm === qNorm) && !hay.includes(query)) return false;
    }
    // advanced filters (use the sale's ISO timestamp for reliable date compare)
    const d = s.iso ? new Date(s.iso) : (s.dateStr ? new Date(s.dateStr) : null);
    if (fFrom && d && d < new Date(fFrom + "T00:00:00")) return false;
    if (fTo && d && d > new Date(fTo + "T23:59:59")) return false;
    if (fTender && (s.tender || "") !== fTender) return false;
    if (fMin !== "" && (s.total || 0) < Number(fMin)) return false;
    if (fMax !== "" && (s.total || 0) > Number(fMax)) return false;
    if (fItem && !(s.lines || []).some((l) => (l.name || "").toLowerCase().includes(fItem.toLowerCase()))) return false;
    if (fMember && !(s.member || "").toLowerCase().includes(fMember.toLowerCase())) return false;
    return true;
  };
  const rows = hist.filter(matches);
  const saleKey = (s) => (s.id || "") + "|" + (s.iso || ""); // sale ids repeated before 0.9.90
  const totalAll = hist.filter((s) => !s.refunded).reduce((a, s) => a + (s.total || 0), 0); // net of refunds
  const itemsSold = hist.reduce((a, s) => a + (s.lines || []).reduce((b, l) => b + l.qty, 0), 0);

  const printList = () => printHTML("Sales records", `
    <h1>Sales records</h1><div class="sub">${rows.length} sale${rows.length === 1 ? "" : "s"}${q ? ` matching “${q}”` : ""}</div>
    <table><thead><tr><th>Sale</th><th>Date</th><th>Items</th><th>Paid by</th><th>Total</th></tr></thead><tbody>
    ${rows.map(s => `<tr><td>${s.id}${s.refunded ? " (refunded)" : ""}</td><td>${s.dateStr || ""} ${s.time || ""}</td><td>${(s.lines || []).reduce((b, l) => b + l.qty, 0)}</td><td>${s.tender}${s.ref ? " · " + s.ref : ""}</td><td>${money(s.total)}</td></tr>`).join("")}
    </tbody></table>
    <div class="row tot"><span>Total</span><span>${money(rows.reduce((a, s) => a + (s.total || 0), 0))}</span></div>`);

  // detail view of a single sale
  if (sel) {
    const s = hist.find((x) => saleKey(x) === saleKey(sel)) || sel;
    const doRefund = () => {
      if (s.refunded || !onRefund) return;
      setRefunding({ sale: s, reason: "" });
    };
    return (
      <Page T={T} title={`Sale ${s.id}`} sub={`${s.dateStr || ""} ${s.time || ""}`} back={() => setSel(null)}
        action={<>
          {!s.refunded && onRefund && <button onClick={doRefund} style={{ ...btn(T, "secondary"), color: T.red }}>Refund / void</button>}
          <button onClick={() => reprint(s)} style={btn(T)}>Reprint receipt</button>
        </>}>
        {s.refunded && (
          <div style={{ background: T.red + "1a", border: `1px solid ${T.red}55`, color: T.red, borderRadius: T.radiusMd, padding: "11px 14px", fontSize: 13, fontWeight: 600, marginBottom: 14 }}>
            ⚠ This sale was refunded{s.refundReason ? ` — ${s.refundReason}` : ""}. The payment was reversed and items restocked.
          </div>
        )}
        <div className="two-col" style={two}>
          <Panel T={T} title="Items">
            {(s.lines || []).map((l, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13.5 }}>
                <span>{l.qty}× {l.name}</span><strong style={{ color: T.text }}>{money(l.ext)}</strong>
              </div>
            ))}
            <div style={{ marginTop: 10, paddingTop: 8 }}>
              <PRow T={T} l="Subtotal" v={money(s.subtotal)} />{s.discountAmt ? <PRow T={T} l={`Discount${s.discountName ? " (" + s.discountName + ")" : ""}`} v={`−${money(s.discountAmt)}`} /> : null}<PRow T={T} l="Tax" v={s.taxed === false ? "Exempt" : money(s.tax)} /><PRow T={T} l="Total" v={money(s.total)} big />
            </div>
          </Panel>
          <Panel T={T} title="Payment">
            <KV T={T} k="Paid by" v={s.tender} />
            {s.ref && <KV T={T} k="Reference" v={s.ref} />}
            {s.tenderId === "cash" && <><KV T={T} k="Tendered" v={money(s.cash)} /><KV T={T} k="Change given" v={money(s.change)} /></>}
            <KV T={T} k="Date" v={`${s.dateStr || ""} ${s.time || ""}`} />
            {s.cashier && <KV T={T} k="Cashier" v={s.cashier} />}
            {s.member && <KV T={T} k="Member" v={s.member} />}
            {s.refunded && <KV T={T} k="Status" v={<Badge T={T} tone={T.red}>Refunded</Badge>} />}
          </Panel>
        </div>
        {refunding && (
          <div onClick={() => setRefunding(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px", overflow: "auto" }}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Refund sale {refunding.sale.id}?</div>
              <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>This reverses the {money(refunding.sale.total)} payment and restocks the items. You can note an optional reason.</p>
              <label style={lblS(T)}>Reason (optional)</label>
              <textarea value={refunding.reason} autoFocus onChange={(e) => setRefunding({ ...refunding, reason: e.target.value })} rows={2} placeholder="e.g. customer returned item" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", resize: "vertical", boxSizing: "border-box", fontFamily: "inherit" }} />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
                <button onClick={() => setRefunding(null)} style={btn(T, "secondary")}>Cancel</button>
                <button onClick={() => { onRefund(refunding.sale, refunding.reason); setRefunding(null); }} style={{ ...btn(T), background: T.red }}>Refund {money(refunding.sale.total)}</button>
              </div>
            </div>
          </div>
        )}
      </Page>
    );
  }

  return (
    <Page T={T} title="POS Records" help={HELP.recordsreports} sub="Every completed shop sale, kept for your records. Look up a receipt by number, item, or date and reprint it."
      action={<button onClick={printList} style={btn(T, "secondary")} disabled={!rows.length}>Print list</button>}>
      {tabs}
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={hist.length} l="Sales recorded" />
        <Stat T={T} n={money(totalAll)} l="Total sales (net of refunds)" />
        <Stat T={T} n={itemsSold} l="Items sold" />
        {(q || advActive) && <Stat T={T} n={money(rows.reduce((a, s) => a + (s.total || 0), 0))} l={`Matching (${rows.length})`} tone={T.accent} />}
      </div>
      <div style={{ marginBottom: 14, maxWidth: 560 }}>
        <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Look up a receipt</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Receipt number (e.g. 43 or S0043), item, date, member, or payment…"
            style={{ flex: 1, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surface, padding: "11px 13px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
          <button onClick={() => setShowAdv((v) => !v)} style={{ ...btn(T, advActive ? "primary" : "secondary"), whiteSpace: "nowrap" }}>{showAdv ? "Hide filters" : "Advanced"}{advActive ? " •" : ""}</button>
        </div>
      </div>
      {showAdv && (
        <Panel T={T} title="Advanced search" head={advActive ? <button onClick={clearAdv} style={linkBtn(T)}>Clear filters</button> : null}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
            <Field T={T} label="Date from" value={fFrom} onChange={setFFrom} type="date" />
            <Field T={T} label="Date to" value={fTo} onChange={setFTo} type="date" />
            <Select T={T} label="Paid by" value={fTender} onChange={setFTender} options={Array.from(new Set(["", "Cash", "Credit card", "Check", ...hist.map((s) => s.tender).filter(Boolean)]))} />
            <Field T={T} label="Min total ($)" value={fMin} onChange={setFMin} type="number" placeholder="0.00" />
            <Field T={T} label="Max total ($)" value={fMax} onChange={setFMax} type="number" placeholder="0.00" />
            <Field T={T} label="Item contains" value={fItem} onChange={setFItem} placeholder="e.g. mug" />
            <Field T={T} label="Member contains" value={fMember} onChange={setFMember} placeholder="e.g. Smith" />
          </div>
          <p style={tiny(T)}>Filters combine: a sale must match every field you fill in. Leave a field blank to ignore it. The quick box above still applies on top of these.</p>
        </Panel>
      )}
      <Panel T={T} pad={6}>
        {hist.length === 0 ? (
          <div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}>
            <div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}>🧮</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No sales recorded yet</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>Completed sales on the Register are saved here automatically.</div>
          </div>
        ) : rows.length === 0 ? (
          <div style={{ textAlign: "center", padding: "30px", color: T.textMuted, fontSize: 13.5 }}>No sales match your search.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Sale", "Date", "Items", "Paid by", "Total", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={saleKey(s)} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setSel(s)}>
                  <Td T={T} name>{s.id} {s.refunded && <Badge T={T} tone={T.red}>refunded</Badge>}</Td>
                  <Td T={T}>{s.dateStr || ""} <span style={{ color: T.textDim }}>{s.time || ""}</span></Td>
                  <Td T={T}>{(s.lines || []).reduce((b, l) => b + l.qty, 0)}</Td>
                  <Td T={T}><Badge T={T}>{s.tender}</Badge></Td>
                  <Td T={T}><strong style={{ color: s.refunded ? T.textDim : T.text, textDecoration: s.refunded ? "line-through" : "none" }}>{money(s.total)}</strong></Td>
                  <Td T={T}><button onClick={(e) => { e.stopPropagation(); reprint(s); }} style={linkBtn(T)}>Reprint</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <p style={tiny(T)}>Sales records are kept even after the drawer is closed, so you always have a history. Click a sale to see its full detail, or reprint its receipt.</p>
    </Page>
  );
}


// ── Catalog manager: edit price/stock, adjust inventory, barcodes ──
function CatalogManager({ T, stock, setStock, back }) {
  const [adjust, setAdjust] = useState(null);   // product being stock-adjusted
  const [editItem, setEditItem] = useState(null); // product being edited (full editor)
  const [showBarcodes, setShowBarcodes] = useState(false);
  const [picked, setPicked] = useState({});     // id -> qty of barcodes to print
  const [q, setQ] = useState("");

  const edit = (id, patch) => setStock(stock.map((p) => p.id === id ? { ...p, ...patch } : p));
  const saveItem = (item) => { setStock((s) => s.some((p) => p.id === item.id) ? s.map((p) => p.id === item.id ? item : p) : [...s, item]); setEditItem(null); };
  const newItem = () => setEditItem({ id: "p" + Date.now(), name: "", code: "SKU-" + Math.floor(1000 + Math.random() * 9000), price: 0, stock: 0, cat: "Misc", photo: "" });
  const rows = stock.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.code || "").toLowerCase().includes(q.toLowerCase()) || (p.cat || "").toLowerCase().includes(q.toLowerCase()));

  const togglePick = (id) => setPicked((p) => { const n = { ...p }; n[id] ? delete n[id] : (n[id] = stock.find((s) => s.id === id).stock || 1); return n; });
  const totalLabels = Object.values(picked).reduce((a, q) => a + Number(q), 0);

  const printBarcodes = () => {
    const items = stock.filter((p) => picked[p.id]);
    // Build rows for 3-column Avery 5160-style barcode labels using table layout
    const bCells = [];
    items.forEach((p) => { for (let i = 0; i < Number(picked[p.id]); i++) bCells.push(`<td class="lbl"><div class="nm">${escHtml(p.name)}</div><div class="pr">${money(p.price)}</div>${barcodeSVG(p.code, 36, 1.1)}</td>`); });
    while (bCells.length % 3 !== 0) bCells.push(`<td class="lbl"></td>`);
    const bRows = [];
    for (let r = 0; r < bCells.length / 3; r++) bRows.push(`<tr>${bCells.slice(r*3, r*3+3).join("")}</tr>`);
    printHTML("Barcode labels", `<style>
      @page{size:8.5in 11in;margin:0.5in 0.19in;}
      body{margin:0;padding:0;font-family:Arial,sans-serif;}
      .label-table{border-collapse:collapse;border-spacing:0;table-layout:fixed;width:100%;}
      .lbl{width:2.625in;height:1in;box-sizing:border-box;padding:0.06in 0.1in;overflow:hidden;vertical-align:middle;text-align:center;}
      .nm{font-size:8px;font-weight:600;line-height:1.1;} .pr{font-size:9px;font-weight:700;}
    </style><table class="label-table"><tbody>${bRows.join("")}</tbody></table>`);
  };

  if (showBarcodes) {
    return (
      <Page T={T} title="Print barcodes" sub="Pick items and how many labels of each. Barcodes encode the item code in Code 128, the format retail scanners read." back={() => setShowBarcodes(false)}
        action={<button disabled={!totalLabels} onClick={printBarcodes} style={{ ...btn(T), opacity: totalLabels ? 1 : 0.5 }}>Print {totalLabels || ""} labels</button>}>
        <Panel T={T} pad={6}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Print", "Item", "Code", "Barcode", "Qty"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {stock.map((p) => (
                <tr key={p.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}><input type="checkbox" checked={!!picked[p.id]} onChange={() => togglePick(p.id)} style={{ width: 16, height: 16, accentColor: T.accent }} /></Td>
                  <Td T={T} name>{p.name}</Td><Td T={T}>{p.code}</Td>
                  <Td T={T}><div style={{ background: "#fff", padding: "4px 6px", borderRadius: 4, display: "inline-block" }}><Barcode value={p.code} height={32} scale={1.0} /></div></Td>
                  <Td T={T}>{picked[p.id] ? (
                    <input type="number" value={picked[p.id]} min={1} onChange={(e) => setPicked({ ...picked, [p.id]: e.target.value })} style={{ width: 56, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "5px 8px", fontSize: 13, color: T.text }} />
                  ) : <span style={{ color: T.textDim }}>—</span>}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <p style={tiny(T)}>Labels print on Avery 5160 (3 × 10). The barcode shown is real and scannable. On the Register, scanning a label adds that item to the sale.</p>
      </Page>
    );
  }

  if (editItem) return <CatalogItemEdit T={T} item={editItem} onSave={saveItem} onCancel={() => setEditItem(null)} />;

  return (
    <Page T={T} title="Shop catalog" help={HELP.catalog} sub="The items you sell. Edit details, add a photo, and manage stock here; ring them up on the register." back={back}
      action={<><button onClick={() => setShowBarcodes(true)} style={btn(T, "secondary")} disabled={!stock.length}>Print barcodes</button><button onClick={newItem} style={btn(T)}>+ Add item</button></>}>
      {adjust && <StockAdjust T={T} product={adjust} onSave={(newStock, reason) => { edit(adjust.id, { stock: newStock, stockLog: [...(adjust.stockLog || []), { date: todayISO(), from: Number(adjust.stock) || 0, to: newStock, reason }].slice(-200) }); setAdjust(null); }} onClose={() => setAdjust(null)} />}
      <div style={{ marginBottom: 14, maxWidth: 380 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the catalog…"
          style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surface, padding: "10px 13px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
      </div>
      <Panel T={T} pad={6}>
        {stock.length === 0 ? (
          <div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}>
            <div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}>🏷️</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No items yet</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>Add your first shop item to start selling on the register.</div>
          </div>
        ) : rows.length === 0 ? (
          <div style={{ textAlign: "center", padding: "30px", color: T.textMuted, fontSize: 13.5 }}>No items match your search.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["", "Item", "Code", "Category", "Price", "In stock", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}>{p.photo ? <img src={p.photo} alt="" style={{ width: 38, height: 38, borderRadius: T.radiusSm, objectFit: "cover" }} /> : <div style={{ width: 38, height: 38, borderRadius: T.radiusSm, background: T.surfaceAlt, display: "grid", placeItems: "center", fontSize: 15, color: T.textDim }}>🏷️</div>}</Td>
                  <Td T={T} name>{p.name}</Td>
                  <Td T={T}>{p.code}</Td>
                  <Td T={T}>{p.cat}</Td>
                  <Td T={T}>{money(p.price)}</Td>
                  <Td T={T}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      {p.stock <= 3 ? <Badge T={T} tone={T.orange}>{p.stock}</Badge> : <span style={{ fontWeight: 700, color: T.text }}>{p.stock}</span>}
                      <button onClick={() => setAdjust(p)} style={linkBtn(T)}>Adjust</button>
                    </span>
                  </Td>
                  <Td T={T}>
                    <button onClick={() => setEditItem(p)} style={linkBtn(T)}>Edit</button>
                    <button onClick={() => { appConfirm(`Remove ${p.name}?`).then((ok) => { if (ok) setStock(stock.filter((x) => x.id !== p.id)); }); }} style={{ ...linkBtn(T), color: T.red, marginLeft: 12 }}>Remove</button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <p style={tiny(T)}>Use Edit to change an item's name, price, category, and photo. Use Adjust to change stock with a reason (restock, correction, shrinkage) so the count stays auditable. Low stock is flagged, never auto-reordered.</p>
    </Page>
  );
}

// ── full catalog item editor with photo ──
function CatalogItemEdit({ T, item, onSave, onCancel }) {
  const [p, setP] = useState(item);
  const set = (k, v) => setP({ ...p, [k]: v });
  const fileRef = React.useRef(null);
  const onPhoto = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => set("photo", String(reader.result));
    reader.readAsDataURL(f);
  };
  const isNew = !item.name;
  return (
    <Page T={T} title={isNew ? "New shop item" : `Edit ${p.name || "item"}`} sub="Name, price, category, stock, and a photo for the register and shelf." back={onCancel}>
      <div className="two-col" style={two}>
        <Panel T={T} title="Details">
          <Field T={T} label="Item name" value={p.name} onChange={(v) => set("name", v)} placeholder="e.g. Galveston 1900 photo book" />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <Field T={T} label="Item code / SKU" value={p.code} onChange={(v) => set("code", v)} />
            <Select T={T} label="Category" value={p.cat || "Misc"} onChange={(v) => set("cat", v)} options={Array.from(new Set(["Books", "Cards", "Merch", "Prints", "Apparel", "Misc", ...(p.cat ? [p.cat] : [])]))} />
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <Field T={T} label="Price" value={String(p.price)} onChange={(v) => set("price", Math.max(0, Number(v) || 0))} type="number" />
            <Field T={T} label="In stock" value={String(p.stock)} onChange={(v) => set("stock", parseInt(v, 10) || 0)} type="number" />
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 14, cursor: "pointer" }}>
            <input type="checkbox" checked={!!p.taxExempt} onChange={(e) => set("taxExempt", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Tax-exempt item</span>
          </label>
          {(p.stockLog || []).length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 4 }}>Stock adjustments</div>
              {(p.stockLog || []).slice(-8).reverse().map((h, i) => <div key={i} style={{ fontSize: 12, color: T.textMuted, padding: "3px 0", borderBottom: `1px solid ${T.border}` }}>{fmtDate(h.date)} · {h.from} → {h.to} · {h.reason}</div>)}
            </div>
          )}
          <p style={tiny(T)}>Check this for items that shouldn't be taxed (some publications are exempt in Texas). Exempt items are never taxed at the register, even when tax is on for the sale.</p>
        </Panel>
        <Panel T={T} title="Photo">
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            {p.photo ? (
              <img src={p.photo} alt="" style={{ width: "100%", maxWidth: 220, height: 180, objectFit: "cover", borderRadius: T.radiusMd, border: `1px solid ${T.border}` }} />
            ) : (
              <div style={{ width: "100%", maxWidth: 220, height: 180, borderRadius: T.radiusMd, background: T.surfaceAlt, border: `2px dashed ${T.borderMid}`, display: "grid", placeItems: "center", color: T.textDim, fontSize: 32 }}>🏷️</div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => fileRef.current && fileRef.current.click()} style={btn(T, "secondary", "sm")}>{p.photo ? "Replace photo" : "Add photo"}</button>
              {p.photo && <button onClick={() => set("photo", "")} style={{ ...btn(T, "secondary", "sm"), color: T.red }}>Remove</button>}
            </div>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onPhoto} style={{ display: "none" }} />
            <p style={tiny(T)}>Use a photo from this device or take one with the camera. It shows on the register tile and the shelf label.</p>
          </div>
        </Panel>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
        <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
        <button onClick={() => onSave(p)} disabled={!p.name.trim()} style={{ ...btn(T), opacity: p.name.trim() ? 1 : 0.5 }}>Save item</button>
      </div>
    </Page>
  );
}

// ── Stock adjustment with reason (auditable, never silent) ──
function StockAdjust({ T, product, onSave, onClose }) {
  const [val, setVal] = useState(String(product.stock));
  const [reason, setReason] = useState("Restock");
  const n = Number(val);
  const valid = val !== "" && Number.isInteger(n) && n >= 0;
  const delta = valid ? n - (Number(product.stock) || 0) : 0;
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 2 }}>Adjust inventory</div>
        <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 16 }}>{product.name}</div>
        <div style={{ display: "flex", gap: 12, marginBottom: 14, alignItems: "flex-end" }}>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>New count</label>
            <input type="number" value={val} onChange={(e) => setVal(e.target.value)} autoFocus style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 16, fontWeight: 700, color: T.text, outline: "none" }} />
          </div>
          <div style={{ paddingBottom: 10, fontSize: 13, color: delta === 0 ? T.textDim : delta > 0 ? T.green : T.orange, fontWeight: 700 }}>
            {delta === 0 ? "no change" : `${delta > 0 ? "+" : ""}${delta}`}
          </div>
        </div>
        <Select T={T} label="Reason" value={reason} onChange={setReason} options={["Restock", "Correction", "Shrinkage", "Damage", "Returned"]} />
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 18 }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => valid && delta !== 0 && onSave(n, reason)} disabled={!valid || delta === 0} style={{ ...btn(T), opacity: valid && delta !== 0 ? 1 : 0.5 }}>Save adjustment</button>
        </div>
        <p style={tiny(T)}>{valid ? "The change and its reason are recorded on the item (see Edit) so inventory stays auditable." : "Enter a whole number, 0 or more."}</p>
      </div>
    </div>
  );
}

// ── end-of-day cash-out ──
function CashOut({ T, till, expectedDrawer, cashTaken, cardTotal, checkTotal, sales, recordDrawerClose, back, onClosed }) {
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState("");
  const countedOk = counted !== "" && Number.isFinite(Number(counted)) && Number(counted) >= 0;
  const variance = countedOk ? Math.round((Number(counted) - expectedDrawer) * 100) / 100 : null;
  // Payment types added in Settings (e.g. Square) weren't in the totals before.
  const otherTotal = (sales || []).filter((s) => !["cash", "credit", "check"].includes(s.tenderId)).reduce((a, s) => a + (s.total || 0), 0);
  const salesTotal = cashTaken + cardTotal + checkTotal + otherTotal;
  const closeDrawer = () => {
    // A close-out without a count used to be saved as "counted $0, over/short $0" — looked balanced.
    if (!countedOk) { appAlert("Count the cash in the drawer and enter the total before closing."); return; }
    if (recordDrawerClose) recordDrawerClose({
      date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      till: till || 0, cashSales: cashTaken, cardTotal, checkTotal, otherTotal, iso: new Date().toISOString(),
      expected: expectedDrawer, counted: Number(counted) || 0,
      variance: variance === null ? 0 : variance, salesCount: sales.length, note: reason,
    });
    printReport();
    onClosed();
  };
  const printReport = () => printHTML("Cash-out report", `
    <h1>End-of-day cash-out</h1><div class="sub">${new Date().toLocaleDateString()} · ${sales.length} sales</div>
    <div class="row"><span class="k">Opening till</span><span>${money(till)}</span></div>
    <div class="row"><span class="k">Cash sales</span><span>${money(cashTaken)}</span></div>
    <div class="row tot"><span>Expected in drawer</span><span>${money(expectedDrawer)}</span></div>
    <div class="row"><span class="k">Counted</span><span>${money(Number(counted) || 0)}</span></div>
    <div class="row" style="font-weight:700;color:${variance < 0 ? "#dc2626" : "#16a34a"}"><span>Over / short</span><span>${variance === null ? "—" : (variance >= 0 ? "+" : "") + money(variance)}</span></div>
    ${reason ? `<div class="row"><span class="k">Note</span><span>${escHtml(reason)}</span></div>` : ""}
    <h1 style="font-size:16px;margin-top:24px">By payment type</h1>
    <div class="row"><span class="k">Cash</span><span>${money(cashTaken)}</span></div>
    <div class="row"><span class="k">Credit card</span><span>${money(cardTotal)}</span></div>
    <div class="row"><span class="k">Check</span><span>${money(checkTotal)}</span></div>
    ${otherTotal ? `<div class="row"><span class="k">Other payment types</span><span>${money(otherTotal)}</span></div>` : ""}
    <div class="row tot"><span>Total sales</span><span>${money(salesTotal)}</span></div>`);
  return (
    <Page T={T} title="Close drawer" sub="Count the cash in the till. Hestia compares it to what should be there and records any difference." back={back}>
      <div className="two-col" style={two}>
        <Panel T={T} title="Cash reconciliation">
          <KV T={T} k="Opening till" v={money(till)} />
          <KV T={T} k="Cash sales today" v={money(cashTaken)} />
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: `1px solid ${T.border}`, fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800 }}>
            <span>Expected in drawer</span><span>{money(expectedDrawer)}</span>
          </div>
          <div style={{ marginTop: 16 }}>
            <Field T={T} label="Counted cash in drawer" value={counted} onChange={setCounted} placeholder="0.00" type="number" />
          </div>
          {variance !== null && (
            <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: T.radiusMd, background: variance === 0 ? T.greenSoft : T.orangeSoft, border: `1px solid ${(variance === 0 ? T.green : T.orange)}55` }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 16, color: variance === 0 ? T.green : (variance < 0 ? T.red : T.orange) }}>
                <span>{variance === 0 ? "Balanced" : variance < 0 ? "Short" : "Over"}</span>
                <span>{variance >= 0 ? "+" : ""}{money(variance)}</span>
              </div>
              {variance !== 0 && <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional note (miscount, wrong change…)" style={{ width: "100%", marginTop: 10, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surface, padding: "8px 11px", fontSize: 13, color: T.text, outline: "none" }} />}
            </div>
          )}
          <p style={tiny(T)}>A difference does not stop you from closing out. The over or short is recorded on the report so the numbers stay honest.</p>
        </Panel>
        <Panel T={T} title="Day summary">
          <KV T={T} k="Sales recorded" v={sales.length} />
          <KV T={T} k="Cash" v={money(cashTaken)} />
          <KV T={T} k="Credit card" v={money(cardTotal)} />
          <KV T={T} k="Check" v={money(checkTotal)} />
          {otherTotal ? <KV T={T} k="Other payment types" v={money(otherTotal)} /> : null}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800 }}>
            <span>Total sales</span><span>{money(salesTotal)}</span>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button onClick={printReport} style={{ ...btn(T, "secondary"), flex: 1 }}>Print report</button>
            <button onClick={closeDrawer} disabled={!countedOk} title={countedOk ? "" : "Enter the counted cash first"} style={{ ...btn(T), flex: 1, opacity: countedOk ? 1 : 0.5 }}>Close drawer</button>
          </div>
        </Panel>
      </div>
    </Page>
  );
}



function Calendar({ T, calEvents, setCalEvents, events, grants, contacts, grantConfig, tasks, setTasks, committees, go }) {
  const { isMobile } = useViewport();
  const [view, setView] = useState(isMobile ? "agenda" : "month");
  const [cursor, setCursor] = useState(new Date());
  const [modal, setModal] = useState(null);   // user event being created/edited
  const [taskModal, setTaskModal] = useState(null); // task being created from the calendar
  const [detail, setDetail] = useState(null); // item being viewed
  const [showExport, setShowExport] = useState(false);

  // wide window covering any current view
  const winFrom = useMemo(() => { const d = new Date(cursor); d.setMonth(d.getMonth() - 1); d.setDate(1); return d; }, [cursor]);
  const winTo = useMemo(() => { const d = new Date(cursor); d.setMonth(d.getMonth() + 2); d.setDate(0); return d; }, [cursor]);
  const items = useMemo(() => buildCalItems(winFrom, winTo, { calEvents, events, grants, contacts, grantDeadlines: (grantConfig || DEFAULT_GRANT_CONFIG).deadlines, tasks }), [winFrom, winTo, calEvents, events, grants, contacts, grantConfig, tasks]);
  const itemsOn = (d) => items.filter((i) => i.date === ymd(d));
  const today = new Date();

  const saveEvent = (ev) => { setCalEvents((xs) => xs.some((x) => x.id === ev.id) ? xs.map((x) => x.id === ev.id ? ev : x) : [ev, ...xs]); setModal(null); };
  const deleteEvent = async (id) => {
    const ev = (calEvents || []).find((x) => x.id === id);
    const series = ev && ev.repeat && ev.repeat !== "none";
    if (!await appConfirm(series ? `Delete “${ev.title || "this event"}”? It repeats — every date in the series will be removed.` : `Delete “${(ev && ev.title) || "this event"}”?`)) return;
    setCalEvents((xs) => xs.filter((x) => x.id !== id)); setDetail(null); setModal(null);
  };
  const openItem = (it) => setDetail(it);
  const newOn = (d) => setModal({ id: "ce" + Date.now(), title: "", type: "Meeting", date: ymd(d), allDay: true, start: "", end: "", repeat: "none", repeatUntil: "", notes: "" });
  // create a task with its due date set to the clicked/cursor day
  const newTaskOn = (d) => setTaskModal({ id: "t" + Date.now(), title: "", description: "", contact: "", priority: "Medium", due: ymd(d), reminder: "", done: false, file: "", assignedTo: "", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "" });
  const saveTask = (t) => { if (setTasks) setTasks((prev) => prev.some((x) => x.id === t.id) ? prev.map((x) => x.id === t.id ? t : x) : [t, ...prev]); setTaskModal(null); };

  // .ics export of everything in the current window
  const exportICS = () => {
    const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    let out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hestia//Calendar//EN", "CALSCALE:GREGORIAN"];
    items.forEach((i) => {
      const d = i.date.replace(/-/g, "");
      out.push("BEGIN:VEVENT", `UID:${i.id}-${d}@hestia`, `DTSTAMP:${stamp}`); // per-date UID: one shared UID made calendar apps import a repeating event once
      if (i.allDay || !i.time) { const next = ymd(new Date(parseYMD(i.date).getTime() + 864e5)).replace(/-/g, ""); out.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next}`); }
      else { const t = i.time.replace(":", "") + "00"; out.push(`DTSTART:${d}T${t}`); if (i.end && i.end > i.time) out.push(`DTEND:${d}T${i.end.replace(":", "")}00`); }
      out.push(`SUMMARY:${esc(i.title)}`, i.notes ? `DESCRIPTION:${esc(i.notes)}` : "DESCRIPTION:", "END:VEVENT");
    });
    out.push("END:VCALENDAR");
    downloadText("hestia-calendar.ics", out.join("\r\n"), "text/calendar");
    setShowExport(false);
  };

  const move = (n) => { const d = new Date(cursor); if (view === "month") d.setMonth(d.getMonth() + n); else if (view === "week") d.setDate(d.getDate() + 7 * n); else if (view === "day") d.setDate(d.getDate() + n); setCursor(d); };
  const title = view === "month" ? cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : view === "week" ? `Week of ${cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
    : view === "day" ? cursor.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
    : "Agenda — next 30 days";

  const chip = (it) => (
    <div key={it.id} onClick={(e) => { e.stopPropagation(); openItem(it); }} title={it.title} style={{ display: "flex", alignItems: "center", gap: 4, background: it.color + "22", borderLeft: `3px solid ${it.color}`, borderRadius: 4, padding: "2px 5px", fontSize: 11, color: T.text, cursor: "pointer", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginBottom: 2 }}>
      {it.repeat && it.repeat !== "none" ? "↻ " : ""}{!it.allDay && it.time ? fmtTime12(it.time) + " " : ""}{it.title}
    </div>
  );

  // ── MONTH ──
  const monthGrid = () => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const lead = first.getDay();
    const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    for (let d = 1; d <= days; d++) cells.push(new Date(cursor.getFullYear(), cursor.getMonth(), d));
    return (
      <div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", background: T.accent, borderTopLeftRadius: T.radiusMd, borderTopRightRadius: T.radiusMd, overflow: "hidden" }}>
          {DOW.map((d) => <div key={d} style={{ padding: "7px 0", textAlign: "center", color: "#fff", fontSize: 11, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase" }}>{d}</div>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 1, background: T.border }}>
          {cells.map((d, i) => {
            if (!d) return <div key={i} style={{ minHeight: 104, background: T.surfaceAlt }} />;
            const dayItems = itemsOn(d); const isToday = sameDayD(d, today);
            return (
              <div key={i} onClick={() => newOn(d)} style={{ minHeight: 104, background: T.surface, padding: 6, cursor: "pointer", overflow: "hidden" }}>
                <div style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700, marginBottom: 4, background: isToday ? T.accent : "transparent", color: isToday ? "#fff" : T.text }}>{d.getDate()}</div>
                {dayItems.slice(0, 3).map(chip)}
                {dayItems.length > 3 && <div style={{ fontSize: 10.5, color: T.textMuted, fontWeight: 600 }}>+{dayItems.length - 3} more</div>}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // ── WEEK / DAY (hour grid) ──
  const HOURS = Array.from({ length: 24 }, (_, h) => h);
  const hourLabel = (h) => { const ap = h < 12 ? "am" : "pm"; return `${h % 12 || 12}${ap}`; };
  const weekDays = () => { const s = new Date(cursor); s.setDate(s.getDate() - s.getDay()); return Array.from({ length: 7 }, (_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return d; }); };
  const hourGrid = (cols) => (
    <div style={{ maxHeight: 540, overflow: "auto", border: `1px solid ${T.border}`, borderRadius: T.radiusMd }}>
      {/* all-day row */}
      <div style={{ display: "grid", gridTemplateColumns: `56px repeat(${cols.length},1fr)`, borderBottom: `1px solid ${T.border}`, background: T.surfaceAlt }}>
        <div style={{ padding: "6px 4px", fontSize: 10, color: T.textDim, textAlign: "right" }}>all day</div>
        {cols.map((d, i) => <div key={i} style={{ padding: 4, borderLeft: `1px solid ${T.border}`, background: sameDayD(d, today) ? T.accentSoft : "transparent" }}>{itemsOn(d).filter((it) => it.allDay || !it.time).map(chip)}</div>)}
      </div>
      {HOURS.map((h) => (
        <div key={h} style={{ display: "grid", gridTemplateColumns: `56px repeat(${cols.length},1fr)`, borderBottom: `1px solid ${T.border}`, minHeight: 40 }}>
          <div style={{ padding: "4px 6px", fontSize: 10.5, color: T.textDim, textAlign: "right" }}>{hourLabel(h)}</div>
          {cols.map((d, i) => (
            <div key={i} onClick={() => { const ev = { id: "ce" + Date.now(), title: "", type: "Meeting", date: ymd(d), allDay: false, start: `${String(h).padStart(2, "0")}:00`, end: "", repeat: "none", repeatUntil: "", notes: "" }; setModal(ev); }} style={{ borderLeft: `1px solid ${T.border}`, padding: 2, cursor: "pointer", background: sameDayD(d, today) ? T.accentSoft + "55" : "transparent" }}>
              {itemsOn(d).filter((it) => !it.allDay && it.time && parseInt(it.time, 10) === h).map(chip)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );

  // ── AGENDA ──
  const agenda = () => {
    const from = new Date(today); from.setHours(0, 0, 0, 0);
    const to = new Date(from.getTime() + 30 * 864e5);
    const within = items.filter((i) => { const d = parseYMD(i.date); return d >= from && d <= to; });
    const byDay = {};
    within.forEach((i) => { (byDay[i.date] = byDay[i.date] || []).push(i); });
    const days = Object.keys(byDay).sort();
    if (days.length === 0) return <Panel T={T}><div style={{ textAlign: "center", padding: "30px", color: T.textMuted }}>Nothing scheduled in the next 30 days.</div></Panel>;
    return days.map((d) => (
      <Panel T={T} key={d} title={parseYMD(d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}>
        {byDay[d].map((it) => (
          <div key={it.id} onClick={() => openItem(it)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: it.color, flexShrink: 0 }} />
            <span style={{ flex: 1, fontSize: 13.5 }}>{it.title}</span>
            <span style={{ fontSize: 12, color: T.textMuted }}>{it.allDay || !it.time ? "All day" : fmtTime12(it.time)}</span>
          </div>
        ))}
      </Panel>
    ));
  };

  return (
    <Page T={T} title="Calendar" help={HELP.calendar} sub="Deadlines, events, and renewals in one place — plus your own events. Click a day to add one."
      action={<>
        {["month", "week", "day", "agenda"].map((v) => <button key={v} onClick={() => { setView(v); if (v === "agenda") setCursor(new Date()); }} style={btn(T, view === v ? "primary" : "secondary", "sm")}>{v[0].toUpperCase() + v.slice(1)}</button>)}
        <button onClick={() => setShowExport(true)} style={btn(T, "secondary")}>Export</button>
        <button onClick={() => newTaskOn(cursor)} style={btn(T, "secondary")}>+ Task</button>
        <button onClick={() => newOn(cursor)} style={btn(T)}>+ Event</button>
      </>}>
      {view !== "agenda" && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, marginBottom: 14 }}>
          <button onClick={() => move(-1)} style={btn(T, "secondary", "sm")}>‹ Prev</button>
          <span style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, minWidth: 200, textAlign: "center" }}>{title}</span>
          <button onClick={() => move(1)} style={btn(T, "secondary", "sm")}>Next ›</button>
          <button onClick={() => setCursor(new Date())} style={btn(T, "secondary", "sm")}>Today</button>
        </div>
      )}
      {/* legend */}
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14, fontSize: 11.5, color: T.textMuted }}>
        {[["user", "My events"], ["task", "Tasks"], ["event", "Society events"], ["grant", "Grant deadlines"], ["report", "Grant reports"], ["renewal", "Renewals"]].map(([k, l]) => (
          <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: CAL_COLORS[k] }} />{l}</span>
        ))}
      </div>
      {view === "month" && monthGrid()}
      {view === "week" && hourGrid(weekDays())}
      {view === "day" && hourGrid([cursor])}
      {view === "agenda" && agenda()}

      {modal && <CalEventModal T={T} init={modal} onSave={saveEvent} onClose={() => setModal(null)} onDelete={deleteEvent} />}
      {taskModal && <CalTaskModal T={T} init={taskModal} contacts={contacts} committees={committees} onSave={saveTask} onClose={() => setTaskModal(null)} />}
      {detail && <CalDetail T={T} it={detail} T2={T} go={go} onClose={() => setDetail(null)} onEdit={() => { const orig = (calEvents || []).find((x) => x.id === detail.id); if (orig) { setModal(orig); setDetail(null); } }} onDelete={() => deleteEvent(detail.id)} />}
      {showExport && (
        <div onClick={() => setShowExport(false)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "80px 20px" }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Export calendar</div>
            <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 18px" }}>Download an .ics file of everything currently shown ({items.length} item{items.length === 1 ? "" : "s"}). Import it into Outlook, Google Calendar, or Apple Calendar.</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setShowExport(false)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={exportICS} style={btn(T)}>Download .ics</button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}

function CalEventModal({ T, init, onSave, onClose, onDelete }) {
  const [e, setE] = useState(init);
  const set = (k, v) => setE({ ...e, [k]: v });
  const inp = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 11px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(ev) => ev.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 16 }}>{init.title ? "Edit event" : "New event"}</div>
        <label style={lblS(T)}>Title</label>
        <input value={e.title} onChange={(ev) => set("title", ev.target.value)} placeholder="Event title" style={{ ...inp, marginBottom: 12 }} />
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <div style={{ flex: 1 }}><label style={lblS(T)}>Date</label><input type="date" value={e.date} onChange={(ev) => set("date", ev.target.value)} style={inp} /></div>
          <div style={{ flex: 1 }}><label style={lblS(T)}>Repeat</label><select value={e.repeat} onChange={(ev) => set("repeat", ev.target.value)} style={inp}>{CAL_REPEAT.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 12, cursor: "pointer" }}>
          <input type="checkbox" checked={e.allDay} onChange={(ev) => set("allDay", ev.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} /> All day
        </label>
        {!e.allDay && (
          <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
            <div style={{ flex: 1 }}><label style={lblS(T)}>Start</label><input type="time" value={e.start} onChange={(ev) => set("start", ev.target.value)} style={inp} /></div>
            <div style={{ flex: 1 }}><label style={lblS(T)}>End</label><input type="time" value={e.end} onChange={(ev) => set("end", ev.target.value)} style={inp} /></div>
          </div>
        )}
        {e.repeat !== "none" && (
          <div style={{ marginBottom: 12 }}><label style={lblS(T)}>Repeat until (optional)</label><input type="date" value={e.repeatUntil} onChange={(ev) => set("repeatUntil", ev.target.value)} style={inp} /></div>
        )}
        <label style={lblS(T)}>Notes</label>
        <textarea value={e.notes} onChange={(ev) => set("notes", ev.target.value)} rows={3} style={{ ...inp, marginBottom: 16, fontFamily: "inherit", resize: "vertical" }} />
        <div style={{ display: "flex", gap: 10, justifyContent: "space-between" }}>
          <div>{init.title && <button onClick={() => onDelete(e.id)} style={{ ...btn(T, "secondary"), color: T.red }}>Delete</button>}</div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={() => {
              if (!e.title.trim()) return;
              if (!e.allDay && e.start && e.end && e.end < e.start) { appAlert("The end time is before the start time."); return; }
              if (e.repeat !== "none" && e.repeatUntil && e.repeatUntil < e.date) { appAlert("“Repeat until” is before the first date."); return; }
              onSave(e);
            }} disabled={!e.title.trim()} style={{ ...btn(T), opacity: e.title.trim() ? 1 : 0.5 }}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── create a task straight from the Calendar (writes into the shared tasks list) ──
function CalTaskModal({ T, init, contacts, committees, onSave, onClose }) {
  const [t, setT] = useState(init);
  const set = (k, v) => setT({ ...t, [k]: v });
  const assignable = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer")).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const input = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const save = () => { if (!t.title.trim()) { appAlert("Give the task a title."); return; } onSave(t); };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 16 }}>New task</div>

        <label style={lblS(T)}>Title</label>
        <input value={t.title} onChange={(e) => set("title", e.target.value)} placeholder="What needs doing?" autoFocus style={input} />

        <label style={{ ...lblS(T), marginTop: 12 }}>Description</label>
        <textarea value={t.description} onChange={(e) => set("description", e.target.value)} rows={2} style={{ ...input, resize: "vertical", fontFamily: T.fontBody }} />

        <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Priority</label>
            <select value={t.priority} onChange={(e) => set("priority", e.target.value)} style={input}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select>
          </div>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Due date</label>
            <input type="date" value={t.due} onChange={(e) => set("due", e.target.value)} style={input} />
          </div>
        </div>

        <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Assign to person</label>
            <select value={t.assignedTo} onChange={(e) => set("assignedTo", e.target.value)} style={input}>
              <option value="">— none —</option>
              {assignable.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
            </select>
          </div>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Assign to committee</label>
            <select value={t.assignedToCommittee} onChange={(e) => set("assignedToCommittee", e.target.value)} style={input}>
              <option value="">— none —</option>
              {(committees || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} style={btn(T)}>Add task</button>
        </div>
      </div>
    </div>
  );
}

function CalDetail({ T, it, go, onClose, onEdit, onDelete }) {
  const srcHint = { event: "From Events", grant: "From Grants", report: "From Grants (report)", renewal: "Membership renewal", task: "From Tasks", user: "" }[it.source];
  const goTo = () => { if (it.source === "event") go("events", it.refId); else if (it.source === "grant" || it.source === "report") go("grants", it.refId); else if (it.source === "renewal") go("contacts", it.refId); else if (it.source === "task") go("tasks"); };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <span style={{ width: 11, height: 11, borderRadius: 3, background: it.color }} />
          {it.repeat && it.repeat !== "none" && <Badge T={T} tone={it.color}>↻ Recurring</Badge>}
          {srcHint && <span style={{ fontSize: 12, color: T.textMuted }}>{srcHint}</span>}
        </div>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 19, fontWeight: 800, marginBottom: 6 }}>{it.title}</div>
        <div style={{ fontSize: 13.5, color: T.textMuted, marginBottom: 14 }}>{parseYMD(it.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}{it.allDay || !it.time ? " · All day" : ` · ${fmtTime12(it.time)}${it.end ? "–" + fmtTime12(it.end) : ""}`}</div>
        {it.notes && <p style={{ fontSize: 13.5, color: T.text, lineHeight: 1.6, margin: "0 0 14px" }}>{it.notes}</p>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          {it.source && it.source !== "user" && <button onClick={goTo} style={btn(T, "secondary")}>Open record</button>}
          {it.source === "user" && <><button onClick={onDelete} style={{ ...btn(T, "secondary"), color: T.red }}>Delete</button><button onClick={onEdit} style={btn(T, "secondary")}>Edit</button></>}
          <button onClick={onClose} style={btn(T)}>Close</button>
        </div>
      </div>
    </div>
  );
}



function Grants({ T, grants, setGrants, boiler, setBoiler, cfg, setCfg, addPayment }) {
  const [sel, setSel] = useState(null);
  const [editing, setEditing] = useState(null);
  const [showBoiler, setShowBoiler] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [view, setView] = useState("list"); // "list" | "budget"
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const gs = grants || [];
  const saveGrant = (g) => { setGrants((xs) => xs.some((x) => x.id === g.id) ? xs.map((x) => x.id === g.id ? g : x) : [g, ...xs]); setEditing(null); setSel(g.id); };
  const blank = () => blankGrantFrom(C);

  if (editing) return <GrantEdit T={T} init={editing} cfg={C} onSave={saveGrant} onCancel={() => setEditing(null)} />;
  if (showBoiler) return <GrantBoilerplate T={T} boiler={boiler} setBoiler={setBoiler} onBack={() => setShowBoiler(false)} />;
  if (showSettings) return <GrantSettings T={T} cfg={C} setCfg={setCfg} onBack={() => setShowSettings(false)} />;

  if (sel) {
    const g = gs.find((x) => x.id === sel);
    if (!g) { queueMicrotask(() => setSel(null)); return null; }
    const update = (patch) => setGrants((xs) => xs.map((x) => x.id === g.id ? { ...x, ...patch } : x));
    return <GrantDetail T={T} grant={g} update={update} boiler={boiler} cfg={C} addPayment={addPayment} onEdit={() => setEditing(g)} onBack={() => setSel(null)}
      onDelete={() => { appConfirm(`Delete the ${g.funder} grant? This cannot be undone.`).then((ok) => { if (ok) { setGrants((xs) => xs.filter((x) => x.id !== g.id)); setSel(null); } }); }} />;
  }

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const sOf = (g) => grantStructure(g, C); // this grant's structure
  // soonest future deadline across the grant's own deadline keys
  const nextDeadline = (g) => {
    const ds = (sOf(g).deadlines || []).map((d) => ({ label: d.label, val: g.deadlines && g.deadlines[d.key] })).filter((d) => d.val && new Date(d.val) >= today).sort((a, b) => new Date(a.val) - new Date(b.val));
    return ds[0] || null;
  };
  const daysUntil = (val) => Math.round((new Date(val) - today) / 864e5);
  const isClosed = (g) => (sOf(g).closedStages || []).includes(g.stage);
  const isAwarded = (g) => (sOf(g).awardedStages || []).includes(g.stage);
  const active = gs.filter((g) => !isClosed(g));
  const closed = gs.filter((g) => isClosed(g));
  const awarded = gs.filter(isAwarded).reduce((a, g) => a + (g.amountAwarded || g.amount || 0), 0);
  const pending = gs.filter((g) => g.stage === "Submitted").reduce((a, g) => a + (g.amount || 0), 0);

  const row = (g) => {
    const nd = nextDeadline(g);
    const dleft = nd ? daysUntil(nd.val) : null;
    const tone = dleft == null ? undefined : dleft <= 7 ? T.red : dleft <= 30 ? T.orange : undefined;
    const cl = g.checklist || {}; const allItems = Object.values(cl).flat(); const doneN = allItems.filter((i) => i.done).length; const pct = allItems.length ? Math.round((doneN / allItems.length) * 100) : 0;
    return (
      <div key={g.id} onClick={() => setSel(g.id)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 8, cursor: "pointer", background: T.surface }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{g.funder}{g.program ? ` — ${g.program}` : ""}</div>
          <div style={muted2(T)}>{isAwarded(g) && g.amountAwarded > 0 ? `${money(g.amountAwarded)} awarded` : g.amount > 0 ? `${money(g.amount)} requested` : "Amount TBD"}{nd ? ` · ${nd.label} in ${dleft}d` : ""}</div>
          <div style={{ height: 5, background: T.surfaceAlt, borderRadius: 3, overflow: "hidden", marginTop: 6 }}><div style={{ width: `${pct}%`, height: "100%", background: pct === 100 ? T.green : T.accent }} /></div>
        </div>
        {tone && <Badge T={T} tone={tone}>{nd.label} soon</Badge>}
        <Badge T={T} tone={stageTone(T, sOf(g), g.stage)}>{g.stage}</Badge>
      </div>
    );
  };

  // --- Due Next: incomplete checklist items across active grants, soonest first ---
  const dueNext = (() => {
    const out = [];
    for (const g of active) {
      const cl = g.checklist || {};
      for (const [section, arr] of Object.entries(cl)) {
        for (const item of (arr || [])) {
          if (!item.done && item.due) out.push({ grant: g, label: item.label || item.text || "Task", due: item.due, dleft: daysUntil(item.due) });
        }
      }
    }
    return out.sort((a, b) => new Date(a.due) - new Date(b.due)).slice(0, 5);
  })();
  const dotColor = (d) => d < 0 ? T.red : d <= 7 ? T.orange : T.green;

  // --- cross-grant budget roll-up ---
  const budgetRows = active.map((g) => {
    const approved = grantBudgetTotal(g), spent = grantBudgetSpent(g);
    return { g, approved, spent, remaining: approved - spent, pct: approved > 0 ? Math.round((spent / approved) * 100) : 0, over: spent > approved && approved > 0 };
  }).filter((r) => r.approved > 0 || r.spent > 0);
  const totApproved = budgetRows.reduce((a, r) => a + r.approved, 0);
  const totSpent = budgetRows.reduce((a, r) => a + r.spent, 0);
  const flaggedCount = budgetRows.filter((r) => r.over).length;
  const barColor = (pct) => pct > 100 ? T.red : pct >= 85 ? T.orange : T.green;

  return (
    <Page T={T} title="Grants" help={HELP.grants} sub="Track grant applications through the pipeline, draft narratives, manage checklists, and keep reusable boilerplate."
      action={<><button onClick={() => setShowSettings(true)} style={btn(T, "secondary")}>Default template</button><button onClick={() => setShowBoiler(true)} style={btn(T, "secondary")}>Boilerplate</button><button onClick={() => setEditing(blank())} style={btn(T)}>+ New grant</button></>}>
      {gs.length === 0 ? (
        <Panel T={T}><div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}><div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}>📜</div><div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No grants yet</div><div style={{ fontSize: 13, marginTop: 4 }}>Add a grant to start tracking it through the pipeline.</div></div></Panel>
      ) : (
        <>
          {/* Due Next strip */}
          {dueNext.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              {dueNext.map((t, i) => (
                <button key={i} onClick={() => setSel(t.grant.id)} style={{ flex: "1 1 200px", textAlign: "left", display: "flex", alignItems: "center", gap: 9, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "8px 11px", cursor: "pointer" }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: dotColor(t.dleft), flexShrink: 0 }} />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.label}</span>
                    <span style={{ display: "block", fontSize: 11, color: T.textMuted }}>{t.grant.funder} · {t.dleft < 0 ? `${-t.dleft}d overdue` : t.dleft === 0 ? "due today" : `in ${t.dleft}d`}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* view toggle */}
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <button onClick={() => setView("list")} style={btn(T, view === "list" ? "primary" : "secondary", "sm")}>Grants</button>
            <button onClick={() => setView("budget")} style={btn(T, view === "budget" ? "primary" : "secondary", "sm")}>Budget overview</button>
          </div>

          {view === "list" ? (
            <>
              <div className="stat-row" style={statRow}>
                <Stat T={T} n={active.length} l="Active grants" />
                <Stat T={T} n={money(pending)} l="Pending (submitted)" tone={pending ? T.accent : undefined} />
                <Stat T={T} n={money(awarded)} l="Awarded" tone={awarded ? T.green : undefined} />
              </div>
              <Panel T={T} title={`Active (${active.length})`}>{active.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No active grants.</p> : active.map(row)}</Panel>
              {closed.length > 0 && <Panel T={T} title={`Closed & declined (${closed.length})`}>{closed.map(row)}</Panel>}
            </>
          ) : (
            <>
              <div className="stat-row" style={statRow}>
                <Stat T={T} n={money(totApproved)} l="Total approved" />
                <Stat T={T} n={money(totSpent)} l="Total spent" tone={totSpent ? T.accent : undefined} />
                <Stat T={T} n={money(totApproved - totSpent)} l="Remaining" tone={(totApproved - totSpent) < 0 ? T.red : undefined} />
                <Stat T={T} n={flaggedCount} l="Over budget" tone={flaggedCount > 0 ? T.red : undefined} />
              </div>
              <Panel T={T} title="Spending by grant">
                {budgetRows.length === 0 ? (
                  <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No grants with a budget yet. Add approved and spent amounts in a grant's Budget tab.</p>
                ) : budgetRows.map((r) => (
                  <div key={r.g.id} onClick={() => setSel(r.g.id)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 14, padding: "11px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 8, cursor: "pointer", background: T.surface }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700 }}>{r.g.funder}{r.g.program ? ` — ${r.g.program}` : ""}</div>
                      <div style={{ height: 6, background: T.surfaceAlt, borderRadius: 3, overflow: "hidden", marginTop: 6 }}><div style={{ width: `${Math.min(100, r.pct)}%`, height: "100%", background: barColor(r.pct) }} /></div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0, fontSize: 12.5 }}>
                      <div style={{ fontFamily: "ui-monospace,monospace", color: r.over ? T.red : T.text }}>{money(r.spent)} / {money(r.approved)}</div>
                      <div style={{ fontSize: 11, color: r.over ? T.red : T.textMuted }}>{r.pct}%{r.over ? " · over" : ""}</div>
                    </div>
                  </div>
                ))}
              </Panel>
            </>
          )}
        </>
      )}
    </Page>
  );
}


function GrantDetail({ T, grant: g, update, boiler, cfg, addPayment, onEdit, onBack, onDelete }) {
  const C = grantStructure(g, cfg);
  const DL = C.deadlines || []; const NAR = C.narrative || []; const STAGES = (C.stages || []).map((s) => s.name); const awardedStages = C.awardedStages || [];
  const [tab, setTab] = useState("overview");
  const [wizard, setWizard] = useState(false);
  const [structEdit, setStructEdit] = useState(false);
  const cstats = grantChecklistStats(g);
  const setStage = (stage) => {
    const triggersIncome = stage === "Awarded" || (awardedStages.length && stage === awardedStages[0]);
    if (triggersIncome && (g.amountAwarded > 0 || g.amount > 0) && addPayment && !g.recorded) {
      const amt = g.amountAwarded > 0 ? g.amountAwarded : g.amount;
      appConfirm(`Record the ${money(amt)} award from ${g.funder} as income?`).then((ok) => {
        if (ok) {
          addPayment({ who: g.funder, what: `Grant: ${g.program || g.funder}`, amt, type: "Check", ref: "", date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }), src: "grant" });
          update({ stage, recorded: true, amountAwarded: amt });
        } else {
          update({ stage });
        }
      });
      return;
    }
    update({ stage });
  };
  const exportICS = () => {
    const has = DL.some((d) => g.deadlines && g.deadlines[d.key]);
    if (!has) { appAlert("No deadlines set yet. Add deadlines on the Overview tab first."); return; }
    downloadText(`grant-${(g.funder || "deadlines").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.ics`, grantToICS(g, DL), "text/calendar");
  };
  const printSummary = () => printHTML(`Grant — ${g.funder}`, grantPrintHTML(g, C));

  if (wizard) return <GrantWizard T={T} grant={g} update={update} boiler={boiler} cfg={C} onExit={() => setWizard(false)} onFinish={() => { setWizard(false); setTab("overview"); }} />;
  if (structEdit) return <GrantStructureEdit T={T} grant={g} update={update} onBack={() => setStructEdit(false)} />;

  const tabs = [["overview", "Overview"], ["narrative", "Narrative"], ["budget", "Budget"], ["checklist", "Checklist"], ["notes", "Notes"]];
  return (
    <Page T={T} title={g.funder || "Grant"} sub={g.program || "Grant application"} back={onBack}
      action={<>
        <button onClick={onDelete} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red + "55" }}>Delete</button>
        <button onClick={exportICS} style={btn(T, "secondary")}>Add to calendar</button>
        <button onClick={() => setWizard(true)} style={btn(T, "secondary")}>🧙 Wizard</button>
        <button onClick={() => setStructEdit(true)} style={btn(T, "secondary")}>Customize</button>
        <button onClick={printSummary} style={btn(T, "secondary")}>Print</button>
        <button onClick={onEdit} style={btn(T, "secondary")}>Edit details</button>
      </>}>
      <Panel T={T} title="Status">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {STAGES.map((s) => (
            <button key={s} onClick={() => setStage(s)} style={{ ...btn(T, g.stage === s ? "primary" : "secondary", "sm"), ...(g.stage === s ? { background: stageTone(T, C, s), borderColor: stageTone(T, C, s) } : {}) }}>{s}</button>
          ))}
        </div>
        <div style={{ marginTop: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.textMuted, marginBottom: 5 }}><span>Checklist progress</span><span>{cstats.done} / {cstats.total} · {cstats.pct}%</span></div>
          <div style={{ height: 7, background: T.surfaceAlt, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${cstats.pct}%`, height: "100%", background: cstats.pct === 100 ? T.green : T.accent }} /></div>
        </div>
      </Panel>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {tabs.map(([id, label]) => <button key={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary", "sm")}>{label}</button>)}
      </div>

      {tab === "overview" && (
        <div className="two-col" style={two}>
          <Panel T={T} title="Funder information">
            <KV T={T} k="Funder" v={g.funder} />
            <KV T={T} k="Type" v={g.funderType || "—"} />
            {g.program && <KV T={T} k="Program" v={g.program} />}
            {g.contact && <KV T={T} k="Program officer" v={g.contact} />}
            {g.website && <KV T={T} k="Website" v={g.website} />}
            {g.appLink && <KV T={T} k="Application link" v={g.appLink} />}
          </Panel>
          <Panel T={T} title="Grant details">
            <KV T={T} k="Amount requested" v={g.amount > 0 ? money(g.amount) : "TBD"} />
            <KV T={T} k="Amount awarded" v={g.amountAwarded > 0 ? money(g.amountAwarded) : "—"} />
            <KV T={T} k="Stage" v={<Badge T={T} tone={stageTone(T, C, g.stage)}>{g.stage}</Badge>} />
            {g.recorded && <KV T={T} k="Award" v={<Badge T={T} tone={T.green}>recorded as income</Badge>} />}
          </Panel>
          <div style={{ gridColumn: "1 / -1" }}>
            <Panel T={T} title="Deadlines" head={<button onClick={exportICS} style={linkBtn(T)}>Add to calendar (.ics)</button>}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
                {DL.map((d) => (
                  <Field key={d.key} T={T} label={d.label} value={(g.deadlines || {})[d.key] || ""} onChange={(v) => update({ deadlines: { ...(g.deadlines || {}), [d.key]: v } })} type="date" />
                ))}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === "narrative" && (
        <>
          {NAR.map((n) => (
            <Panel T={T} key={n.key} title={n.label}>
              <p style={{ fontSize: 12, color: T.textDim, margin: "0 0 8px" }}>{n.hint}</p>
              <textarea value={(g.narrative || {})[n.key] || ""} onChange={(e) => update({ narrative: { ...(g.narrative || {}), [n.key]: e.target.value } })} rows={6} style={{ width: "100%", minHeight: 140, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
              {boiler && boiler.filter((b) => b.text).length > 0 && (
                <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600 }}>Insert:</span>
                  {boiler.filter((b) => b.text).map((b) => <button key={b.id} onClick={() => update({ narrative: { ...(g.narrative || {}), [n.key]: ((g.narrative || {})[n.key] || "") + ((g.narrative || {})[n.key] ? "\n\n" : "") + b.text } })} style={btn(T, "secondary", "sm")}>+ {b.label}</button>)}
                </div>
              )}
            </Panel>
          ))}
        </>
      )}

      {tab === "budget" && <GrantBudget T={T} g={g} update={update} />}

      {tab === "checklist" && <GrantChecklist T={T} g={g} update={update} />}

      {tab === "notes" && (
        <Panel T={T} title="Notes">
          <textarea value={g.notes || ""} onChange={(e) => update({ notes: e.target.value })} rows={8} style={{ width: "100%", minHeight: 180, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
        </Panel>
      )}
    </Page>
  );
}

// reusable budget editor — tracks approved vs. spent vs. remaining per category.
// The existing `amount` field is treated as the approved amount (backward
// compatible); `spent` is new and defaults to 0.
function GrantBudget({ T, g, update }) {
  const items = g.budget?.lineItems || [];
  const setItems = (lineItems) => update({ budget: { ...(g.budget || {}), lineItems } });
  const setBudget = (k, v) => update({ budget: { ...(g.budget || {}), [k]: v } });
  const addItem = () => setItems([...items, { id: "li" + Date.now(), category: "", desc: "", amount: 0, spent: 0, note: "" }]);
  const editItem = (id, patch) => setItems(items.map((l) => l.id === id ? { ...l, ...patch } : l));
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 8px", fontSize: 13, color: T.text, outline: "none", width: "100%", boxSizing: "border-box" };
  const numInp = { ...inp, textAlign: "right", fontFamily: "ui-monospace,monospace" };
  const totApproved = items.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const totSpent = items.reduce((a, l) => a + (Number(l.spent) || 0), 0);
  const totRemaining = totApproved - totSpent;
  const overBudget = totSpent > totApproved && totApproved > 0;
  const remColor = (r) => r < 0 ? T.red : T.text;
  return (
    <>
      {overBudget && (
        <div style={{ background: T.redSoft, border: `1px solid ${T.red}`, color: T.red, borderRadius: T.radiusMd, padding: "9px 13px", fontSize: 13, marginBottom: 12, fontWeight: 600 }}>
          ⚠ Over budget by {money(totSpent - totApproved)} — spent {money(totSpent)} of {money(totApproved)} approved.
        </div>
      )}
      <Panel T={T} title="Budget line items" head={<button onClick={addItem} style={btn(T, "secondary", "sm")}>+ Add line</button>}>
        {items.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No line items yet. Add the costs this grant would cover.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Category", "Description", "Approved", "Spent", "Remaining", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {items.map((l) => {
                const rem = (Number(l.amount) || 0) - (Number(l.spent) || 0);
                return (
                  <tr key={l.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <Td T={T}><input value={l.category} onChange={(e) => editItem(l.id, { category: e.target.value })} style={inp} /></Td>
                    <Td T={T}><input value={l.desc} onChange={(e) => editItem(l.id, { desc: e.target.value })} style={inp} /></Td>
                    <Td T={T}><input type="number" value={l.amount} onChange={(e) => editItem(l.id, { amount: Number(e.target.value) || 0 })} style={numInp} /></Td>
                    <Td T={T}><input type="number" value={l.spent || 0} onChange={(e) => editItem(l.id, { spent: Number(e.target.value) || 0 })} style={numInp} /></Td>
                    <Td T={T}><span style={{ fontFamily: "ui-monospace,monospace", color: remColor(rem) }}>{money(rem)}</span></Td>
                    <Td T={T}><button onClick={() => setItems(items.filter((x) => x.id !== l.id))} style={{ ...linkBtn(T), color: T.red }}>✕</button></Td>
                  </tr>
                );
              })}
              <tr>
                <Td T={T}><strong style={{ color: T.text }}>Total</strong></Td>
                <Td T={T}></Td>
                <Td T={T}><strong style={{ color: T.text, fontFamily: "ui-monospace,monospace" }}>{money(totApproved)}</strong></Td>
                <Td T={T}><strong style={{ color: T.text, fontFamily: "ui-monospace,monospace" }}>{money(totSpent)}</strong></Td>
                <Td T={T}><strong style={{ color: remColor(totRemaining), fontFamily: "ui-monospace,monospace" }}>{money(totRemaining)}</strong></Td>
                <Td T={T}></Td>
              </tr>
            </tbody>
          </table>
        )}
      </Panel>
      <div className="two-col" style={two}>
        <Panel T={T} title="Other funding sources">
          <textarea value={g.budget?.otherFunding || ""} onChange={(e) => setBudget("otherFunding", e.target.value)} rows={4} placeholder="Committed and pending funds from other sources…" style={{ width: "100%", minHeight: 100, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} />
        </Panel>
        <Panel T={T} title="Sustainability plan">
          <textarea value={g.budget?.sustainability || ""} onChange={(e) => setBudget("sustainability", e.target.value)} rows={4} placeholder="How the work continues after the grant ends…" style={{ width: "100%", minHeight: 100, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} />
        </Panel>
      </div>
    </>
  );
}

// reusable sectioned checklist editor (also used inside the wizard, optionally filtered to one section)
function GrantChecklist({ T, g, update, onlySection }) {
  const cl = g.checklist || {};
  const [adds, setAdds] = useState({});
  const sections = onlySection ? [onlySection] : Object.keys(cl);
  const toggle = (sec, idx) => update({ checklist: { ...cl, [sec]: cl[sec].map((it, i) => i === idx ? { ...it, done: !it.done } : it) } });
  const addItem = (sec) => { const v = (adds[sec] || "").trim(); if (!v) return; update({ checklist: { ...cl, [sec]: [...cl[sec], { label: v, done: false, custom: true }] } }); setAdds({ ...adds, [sec]: "" }); };
  const removeItem = (sec, idx) => update({ checklist: { ...cl, [sec]: cl[sec].filter((_, i) => i !== idx) } });
  return (
    <>
      {sections.map((sec) => {
        const items = cl[sec] || []; const done = items.filter((i) => i.done).length;
        return (
          <Panel T={T} key={sec} title={sec} head={<span style={{ fontSize: 12, color: T.textMuted }}>{done} / {items.length}</span>}>
            {items.map((it, idx) => (
              <div key={idx} className="hrow" style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
                <input type="checkbox" checked={it.done} onChange={() => toggle(sec, idx)} style={{ width: 16, height: 16, accentColor: T.green }} />
                <span style={{ flex: 1, fontSize: 13.5, color: it.done ? T.textDim : T.text, textDecoration: it.done ? "line-through" : "none" }}>{it.label}</span>
                {it.custom && <button onClick={() => removeItem(sec, idx)} style={{ ...linkBtn(T), color: T.red }}>✕</button>}
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <input value={adds[sec] || ""} onChange={(e) => setAdds({ ...adds, [sec]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && addItem(sec)} placeholder="+ Add custom item" style={{ flex: 1, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13, color: T.text, outline: "none" }} />
              <button onClick={() => addItem(sec)} style={btn(T, "secondary", "sm")}>Add</button>
            </div>
          </Panel>
        );
      })}
    </>
  );
}


// guided wizard over the same grant data — steps built from config
function GrantWizard({ T, grant: g, update, boiler, cfg, onExit, onFinish }) {
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const NAR = C.narrative || []; const DL = C.deadlines || []; const STAGES = (C.stages || []).map((s) => s.name);
  const sectionSteps = (C.checklist || []).map((s) => s.section);
  const steps = ["Basics", ...sectionSteps, "Budget", "Review"];
  const [step, setStep] = useState(0);
  const label = steps[step];
  const last = step === steps.length - 1;
  const set = (k, v) => update({ [k]: v });
  const narForSection = (sec) => NAR.find((n) => n.label.toLowerCase().includes(sec.toLowerCase().split(" ")[0]) || sec.toLowerCase().includes(n.label.toLowerCase().split(" ")[0]));
  const narBox = (n) => {
    return (
      <Panel T={T} title={n.label}>
        <p style={{ fontSize: 12, color: T.textDim, margin: "0 0 8px" }}>{n.hint}</p>
        <textarea value={(g.narrative || {})[n.key] || ""} onChange={(e) => update({ narrative: { ...(g.narrative || {}), [n.key]: e.target.value } })} rows={6} style={{ width: "100%", minHeight: 130, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
        {boiler && boiler.filter((b) => b.text).length > 0 && (
          <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600 }}>Insert:</span>
            {boiler.filter((b) => b.text).map((b) => <button key={b.id} onClick={() => update({ narrative: { ...(g.narrative || {}), [n.key]: ((g.narrative || {})[n.key] || "") + ((g.narrative || {})[n.key] ? "\n\n" : "") + b.text } })} style={btn(T, "secondary", "sm")}>+ {b.label}</button>)}
          </div>
        )}
      </Panel>
    );
  };
  const cstats = grantChecklistStats(g);
  let body;
  if (label === "Basics") body = (
    <Panel T={T} title="Basics">
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Field T={T} label="Funder / foundation" value={g.funder} onChange={(v) => set("funder", v)} w={2} />
        <Field T={T} label="Program / project" value={g.program} onChange={(v) => set("program", v)} w={2} />
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
        <Select T={T} label="Funder type" value={g.funderType} onChange={(v) => set("funderType", v)} options={C.funderTypes || []} />
        <Select T={T} label="Stage" value={g.stage} onChange={(v) => set("stage", v)} options={STAGES} />
        <Field T={T} label="Amount requested ($)" value={String(g.amount)} onChange={(v) => set("amount", Number(v) || 0)} type="number" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginTop: 12 }}>
        {DL.map((d) => <Field key={d.key} T={T} label={d.label} value={(g.deadlines || {})[d.key] || ""} onChange={(v) => update({ deadlines: { ...(g.deadlines || {}), [d.key]: v } })} type="date" />)}
      </div>
    </Panel>
  );
  else if (label === "Budget") body = <GrantBudget T={T} g={g} update={update} />;
  else if (label === "Review") body = (
    <Panel T={T} title="Review">
      <KV T={T} k="Funder" v={g.funder || "—"} />
      <KV T={T} k="Amount requested" v={g.amount > 0 ? money(g.amount) : "TBD"} />
      {DL.filter((d) => (g.deadlines || {})[d.key]).map((d) => <KV key={d.key} T={T} k={d.label} v={fmtDate(g.deadlines[d.key])} />)}
      <KV T={T} k="Budget total" v={money(grantBudgetTotal(g))} />
      <KV T={T} k="Checklist" v={`${cstats.done} / ${cstats.total} (${cstats.pct}%)`} />
      {NAR.map((n) => <KV key={n.key} T={T} k={n.label} v={(g.narrative || {})[n.key] ? "✓ drafted" : "— empty"} />)}
      <p style={tiny(T)}>Everything's saved as you go. Finish to return to the full editor.</p>
    </Panel>
  );
  else {
    const n = narForSection(label);
    body = (
      <>
        {n && narBox(n)}
        {/eval/i.test(label) && <Panel T={T} title="Success metrics"><textarea value={g.metrics || ""} onChange={(e) => set("metrics", e.target.value)} rows={4} placeholder="What numbers/outcomes will you track and report?" style={{ width: "100%", minHeight: 90, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} /></Panel>}
        {/attach/i.test(label) && <Panel T={T} title="Documents"><p style={{ fontSize: 13, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>Attach supporting documents (501(c)(3) letter, board list, financials) to the relevant contact under Contacts → Attachments, or keep them with your application files. Check off the items below as you gather them.</p></Panel>}
        <GrantChecklist T={T} g={g} update={update} onlySection={label} />
      </>
    );
  }
  return (
    <Page T={T} title={`Wizard: ${g.funder || "New grant"}`} sub={`Step ${step + 1} of ${steps.length} — ${label}`} back={onExit}
      action={<button onClick={onExit} style={btn(T, "secondary")}>Exit wizard</button>}>
      <Panel T={T}>
        <div style={{ height: 7, background: T.surfaceAlt, borderRadius: 4, overflow: "hidden", marginBottom: 12 }}><div style={{ width: `${Math.round(((step + 1) / steps.length) * 100)}%`, height: "100%", background: T.accent }} /></div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {steps.map((s, i) => (
            <button key={s} onClick={() => setStep(i)} style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: 12, fontWeight: i === step ? 800 : 600, color: i === step ? T.accent : i < step ? T.green : T.textDim }}>{s}{i < steps.length - 1 ? " ›" : ""}</button>
          ))}
        </div>
      </Panel>
      {body}
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 4 }}>
        <button onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0} style={{ ...btn(T, "secondary"), opacity: step === 0 ? 0.4 : 1 }}>← Previous</button>
        {last ? <button onClick={onFinish} style={btn(T)}>Finish &amp; save</button> : <button onClick={() => setStep(step + 1)} style={btn(T)}>Next →</button>}
      </div>
    </Page>
  );
}

function GrantEdit({ T, init, cfg, onSave, onCancel }) {
  const C = grantStructure(init, cfg);
  const [g, setG] = useState(init);
  const set = (k, v) => setG({ ...g, [k]: v });
  return (
    <Page T={T} title={init.funder ? `Edit ${init.funder}` : "New grant"} sub="Funder, amount, stage, and contact details." back={onCancel}>
      <Panel T={T} title="Funder & details">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field T={T} label="Funder / foundation" value={g.funder} onChange={(v) => set("funder", v)} placeholder="e.g. Moody Foundation" w={2} />
          <Field T={T} label="Program / project" value={g.program} onChange={(v) => set("program", v)} placeholder="e.g. Archive digitization" w={2} />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Select T={T} label="Funder type" value={g.funderType} onChange={(v) => set("funderType", v)} options={C.funderTypes || []} />
          <Select T={T} label="Stage" value={g.stage} onChange={(v) => set("stage", v)} options={(C.stages || []).map((s) => s.name)} />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Amount requested ($)" value={String(g.amount)} onChange={(v) => set("amount", Number(v) || 0)} type="number" />
          <Field T={T} label="Amount awarded ($)" value={String(g.amountAwarded || 0)} onChange={(v) => set("amountAwarded", Number(v) || 0)} type="number" />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Funder website" value={g.website} onChange={(v) => set("website", v)} placeholder="https://" w={2} />
          <Field T={T} label="Application link" value={g.appLink} onChange={(v) => set("appLink", v)} placeholder="https://" w={2} />
        </div>
        <div style={{ marginTop: 12 }}><Field T={T} label="Program officer (name / email)" value={g.contact} onChange={(v) => set("contact", v)} /></div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => onSave(g)} disabled={!g.funder.trim()} style={{ ...btn(T), opacity: g.funder.trim() ? 1 : 0.5 }}>Save grant</button>
        </div>
      </Panel>
    </Page>
  );
}

function GrantBoilerplate({ T, boiler, setBoiler, onBack }) {
  const edit = (id, patch) => setBoiler(boiler.map((b) => b.id === id ? { ...b, ...patch } : b));
  const add = () => setBoiler([...boiler, { id: "gb" + Date.now(), label: "New section", text: "" }]);
  const remove = (id) => { appConfirm("Remove this boilerplate section?").then((ok) => { if (ok) setBoiler(boiler.filter((b) => b.id !== id)); }); };
  return (
    <Page T={T} help={HELP.boilerplate} title="Grant boilerplate" sub="Reusable organization text that grant applications commonly need. Fill these in once and insert them into any grant narrative." back={onBack}
      action={<button onClick={add} style={btn(T)}>+ Add section</button>}>
      {boiler.map((b) => (
        <Panel T={T} key={b.id} title={null} head={null}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
            <input value={b.label} onChange={(e) => edit(b.id, { label: e.target.value })} style={{ flex: 1, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, fontWeight: 700, color: T.text, outline: "none" }} />
            <button onClick={() => remove(b.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
          </div>
          <textarea value={b.text} onChange={(e) => edit(b.id, { text: e.target.value })} rows={3} placeholder={`Your ${b.label.toLowerCase()}…`} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", lineHeight: 1.6, boxSizing: "border-box" }} />
        </Panel>
      ))}
      <p style={tiny(T)}>These appear as insert buttons under a grant's narrative. Common sections: mission, EIN, organization history, annual budget, and board list.</p>
    </Page>
  );
}

// ── Grant framework customization: stages, deadlines, narrative, checklist, funder types ──
function GrantSettings({ T, cfg, setCfg, onBack }) {
  const [tab, setTab] = useState("stages");
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const update = (patch) => setCfg({ ...C, ...patch });
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const TONES = ["orange", "green", "red", "accent", "purple", "muted"];
  const toneColor = (t) => TONE_MAP(T)[t] || T.orange;

  // ── stages ──
  const stages = C.stages || [];
  const moveStage = (i, dir) => { const a = [...stages]; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; update({ stages: a }); };
  const editStage = (i, patch) => update({ stages: stages.map((s, k) => k === i ? { ...s, ...patch } : s) });
  const addStage = () => update({ stages: [...stages, { name: "New stage", tone: "orange" }] });
  const removeStage = (i) => { if (stages.length <= 1) { appAlert("Keep at least one stage."); return; } update({ stages: stages.filter((_, k) => k !== i) }); };

  // ── deadlines (key stays stable; label editable) ──
  const deadlines = C.deadlines || [];
  const addDeadline = () => update({ deadlines: [...deadlines, { key: "dl" + Date.now(), label: "New deadline" }] });
  const editDeadline = (i, label) => update({ deadlines: deadlines.map((d, k) => k === i ? { ...d, label } : d) });
  const removeDeadline = (i) => { appConfirm("Remove this deadline type? Dates already entered on grants under this type stay stored but won't show.").then((ok) => { if (ok) update({ deadlines: deadlines.filter((_, k) => k !== i) }); }); };

  // ── narrative sections ──
  const narrative = C.narrative || [];
  const addNarrative = () => update({ narrative: [...narrative, { key: "nar" + Date.now(), label: "New section", hint: "" }] });
  const editNar = (i, patch) => update({ narrative: narrative.map((n, k) => k === i ? { ...n, ...patch } : n) });
  const removeNar = (i) => { appConfirm("Remove this narrative section?").then((ok) => { if (ok) update({ narrative: narrative.filter((_, k) => k !== i) }); }); };

  // ── checklist template ──
  const checklist = C.checklist || [];
  const addSection = () => update({ checklist: [...checklist, { section: "New section", items: [] }] });
  const editSection = (i, section) => update({ checklist: checklist.map((s, k) => k === i ? { ...s, section } : s) });
  const removeSection = (i) => { appConfirm("Remove this checklist section and its items?").then((ok) => { if (ok) update({ checklist: checklist.filter((_, k) => k !== i) }); }); };
  const addItem = (si) => update({ checklist: checklist.map((s, k) => k === si ? { ...s, items: [...s.items, "New item"] } : s) });
  const editItem = (si, ii, val) => update({ checklist: checklist.map((s, k) => k === si ? { ...s, items: s.items.map((it, j) => j === ii ? val : it) } : s) });
  const removeItem = (si, ii) => update({ checklist: checklist.map((s, k) => k === si ? { ...s, items: s.items.filter((_, j) => j !== ii) } : s) });

  // ── funder types ──
  const funderTypes = C.funderTypes || [];
  const addFunder = () => update({ funderTypes: [...funderTypes, "New type"] });
  const editFunder = (i, val) => update({ funderTypes: funderTypes.map((f, k) => k === i ? val : f) });
  const removeFunder = (i) => update({ funderTypes: funderTypes.filter((_, k) => k !== i) });

  const resetAll = () => { appConfirm("Reset the grant framework to defaults? Your existing grants keep their data; only the templates for new grants and the labels/stages change back.").then((ok) => { if (ok) setCfg(JSON.parse(JSON.stringify(DEFAULT_GRANT_CONFIG))); }); };

  const tabs = [["stages", "Pipeline"], ["deadlines", "Deadlines"], ["narrative", "Narrative"], ["checklist", "Checklist"], ["funders", "Funder types"]];
  return (
    <Page T={T} title="Default grant template" sub="The starting structure for new grants — pipeline stages, deadline types, narrative sections, checklist, and funder types. Each grant gets its own copy when created and can be customized independently afterward." back={onBack}
      action={<button onClick={resetAll} style={{ ...btn(T, "secondary"), color: T.red }}>Reset to defaults</button>}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {tabs.map(([id, label]) => <button key={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary", "sm")}>{label}</button>)}
      </div>

      {tab === "stages" && (
        <Panel T={T} title="Pipeline stages" head={<button onClick={addStage} style={btn(T, "secondary", "sm")}>+ Add stage</button>}>
          <p style={tiny(T)}>The stages a grant moves through. Reorder with the arrows; pick a color for each. The first stage is where new grants start; a stage colored green and named the first "won" stage records income when reached.</p>
          {stages.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <button onClick={() => moveStage(i, -1)} disabled={i === 0} style={{ ...linkBtn(T), opacity: i === 0 ? 0.3 : 1, padding: 0, lineHeight: 1 }}>▲</button>
                <button onClick={() => moveStage(i, 1)} disabled={i === stages.length - 1} style={{ ...linkBtn(T), opacity: i === stages.length - 1 ? 0.3 : 1, padding: 0, lineHeight: 1 }}>▼</button>
              </div>
              <input value={s.name} onChange={(e) => editStage(i, { name: e.target.value })} style={{ ...inp, flex: 1 }} />
              <select value={s.tone} onChange={(e) => editStage(i, { tone: e.target.value })} style={{ ...inp, width: 110 }}>
                {TONES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: toneColor(s.tone), flexShrink: 0 }} />
              <button onClick={() => removeStage(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
          <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
            <div>
              <label style={lblS(T)}>"Awarded" stages (count toward awarded $)</label>
              <input value={(C.awardedStages || []).join(", ")} onChange={(e) => update({ awardedStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} />
            </div>
            <div>
              <label style={lblS(T)}>"Closed/declined" stages (move to closed list)</label>
              <input value={(C.closedStages || []).join(", ")} onChange={(e) => update({ closedStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} />
            </div>
          </div>
        </Panel>
      )}

      {tab === "deadlines" && (
        <Panel T={T} title="Deadline types" head={<button onClick={addDeadline} style={btn(T, "secondary", "sm")}>+ Add deadline</button>}>
          <p style={tiny(T)}>The kinds of deadlines each grant tracks. These appear on the Overview tab and feed the calendar and .ics export.</p>
          {deadlines.map((d, i) => (
            <div key={d.key} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <input value={d.label} onChange={(e) => editDeadline(i, e.target.value)} style={{ ...inp, flex: 1 }} />
              <button onClick={() => removeDeadline(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
        </Panel>
      )}

      {tab === "narrative" && (
        <Panel T={T} title="Narrative sections" head={<button onClick={addNarrative} style={btn(T, "secondary", "sm")}>+ Add section</button>}>
          <p style={tiny(T)}>The sections of the grant narrative, each with a guiding hint shown under its heading.</p>
          {narrative.map((n, i) => (
            <div key={n.key} style={{ padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <input value={n.label} onChange={(e) => editNar(i, { label: e.target.value })} placeholder="Section title" style={{ ...inp, flex: 1, fontWeight: 700 }} />
                <button onClick={() => removeNar(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
              </div>
              <input value={n.hint} onChange={(e) => editNar(i, { hint: e.target.value })} placeholder="Guiding hint (optional)" style={{ ...inp, width: "100%" }} />
            </div>
          ))}
        </Panel>
      )}

      {tab === "checklist" && (
        <>
          <p style={tiny(T)}>The default checklist every new grant starts with, grouped into sections. Each section also becomes a wizard step. Changing this doesn't alter checklists on existing grants.</p>
          {checklist.map((s, si) => (
            <Panel T={T} key={si} title={null} head={null}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                <input value={s.section} onChange={(e) => editSection(si, e.target.value)} style={{ ...inp, flex: 1, fontWeight: 700 }} />
                <button onClick={() => removeSection(si)} style={{ ...linkBtn(T), color: T.red }}>Remove section</button>
              </div>
              {s.items.map((it, ii) => (
                <div key={ii} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                  <span style={{ color: T.textDim, fontSize: 12 }}>•</span>
                  <input value={it} onChange={(e) => editItem(si, ii, e.target.value)} style={{ ...inp, flex: 1 }} />
                  <button onClick={() => removeItem(si, ii)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
                </div>
              ))}
              <button onClick={() => addItem(si)} style={btn(T, "secondary", "sm")}>+ Add item</button>
            </Panel>
          ))}
          <button onClick={addSection} style={btn(T)}>+ Add section</button>
        </>
      )}

      {tab === "funders" && (
        <Panel T={T} title="Funder types" head={<button onClick={addFunder} style={btn(T, "secondary", "sm")}>+ Add type</button>}>
          <p style={tiny(T)}>The funder categories available when adding a grant.</p>
          {funderTypes.map((f, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
              <input value={f} onChange={(e) => editFunder(i, e.target.value)} style={{ ...inp, flex: 1 }} />
              <button onClick={() => removeFunder(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
        </Panel>
      )}
    </Page>
  );
}

// ── per-grant structure editor: edits THIS grant's structure + reconciles its data ──
function GrantStructureEdit({ T, grant: g, update, onBack }) {
  const [tab, setTab] = useState("stages");
  const S = grantStructure(g, DEFAULT_GRANT_CONFIG);
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const TONES = ["orange", "green", "red", "accent", "purple", "muted"];
  const toneColor = (t) => TONE_MAP(T)[t] || T.orange;
  // write a new structure; optionally reconcile grant data alongside
  const setStruct = (patch, dataPatch = {}) => update({ structure: { ...S, ...patch }, ...dataPatch });

  // ── stages ──
  const stages = S.stages || [];
  const moveStage = (i, dir) => { const a = [...stages]; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setStruct({ stages: a }); };
  const editStage = (i, p) => setStruct({ stages: stages.map((s, k) => k === i ? { ...s, ...p } : s) });
  const addStage = () => setStruct({ stages: [...stages, { name: "New stage", tone: "orange" }] });
  const removeStage = (i) => { if (stages.length <= 1) { appAlert("Keep at least one stage."); return; } setStruct({ stages: stages.filter((_, k) => k !== i) }); };

  // ── deadlines (reconcile g.deadlines) ──
  const deadlines = S.deadlines || [];
  const addDeadline = () => { const key = "dl" + Date.now(); setStruct({ deadlines: [...deadlines, { key, label: "New deadline" }] }, { deadlines: { ...(g.deadlines || {}), [key]: "" } }); };
  const editDeadline = (i, label) => setStruct({ deadlines: deadlines.map((d, k) => k === i ? { ...d, label } : d) });
  const removeDeadline = (i) => { appConfirm("Remove this deadline type from this grant? Any date entered stays stored but won't show.").then((ok) => { if (ok) setStruct({ deadlines: deadlines.filter((_, k) => k !== i) }); }); };

  // ── narrative (reconcile g.narrative) ──
  const narrative = S.narrative || [];
  const addNar = () => { const key = "nar" + Date.now(); setStruct({ narrative: [...narrative, { key, label: "New section", hint: "" }] }, { narrative: { ...(g.narrative || {}), [key]: "" } }); };
  const editNar = (i, p) => setStruct({ narrative: narrative.map((n, k) => k === i ? { ...n, ...p } : n) });
  const removeNar = (i) => { appConfirm("Remove this narrative section from this grant?").then((ok) => { if (ok) setStruct({ narrative: narrative.filter((_, k) => k !== i) }); }); };

  // ── checklist (reconcile g.checklist) ──
  const checklist = S.checklist || [];
  const cl = g.checklist || {};
  const addSection = () => { const name = "New section"; setStruct({ checklist: [...checklist, { section: name, items: [] }] }, { checklist: { ...cl, [name]: [] } }); };
  const renameSection = (i, name) => {
    const old = checklist[i].section;
    const newCl = { ...cl }; if (old in newCl) { newCl[name] = newCl[old]; delete newCl[old]; }
    setStruct({ checklist: checklist.map((s, k) => k === i ? { ...s, section: name } : s) }, { checklist: newCl });
  };
  const removeSection = (i) => { appConfirm("Remove this checklist section from this grant?").then((ok) => { if (!ok) return; const old = checklist[i].section; const newCl = { ...cl }; delete newCl[old]; setStruct({ checklist: checklist.filter((_, k) => k !== i) }, { checklist: newCl }); }); };
  const addItem = (si) => { const sec = checklist[si].section; const newCl = { ...cl, [sec]: [...(cl[sec] || []), { label: "New item", done: false, custom: true }] }; setStruct({ checklist: checklist.map((s, k) => k === si ? { ...s, items: [...s.items, "New item"] } : s) }, { checklist: newCl }); };
  const editItem = (si, ii, val) => { const sec = checklist[si].section; const items = [...(cl[sec] || [])]; if (items[ii]) items[ii] = { ...items[ii], label: val }; setStruct({ checklist: checklist.map((s, k) => k === si ? { ...s, items: s.items.map((it, j) => j === ii ? val : it) } : s) }, { checklist: { ...cl, [sec]: items } }); };
  const removeItem = (si, ii) => { const sec = checklist[si].section; const items = (cl[sec] || []).filter((_, j) => j !== ii); setStruct({ checklist: checklist.map((s, k) => k === si ? { ...s, items: s.items.filter((_, j) => j !== ii) } : s) }, { checklist: { ...cl, [sec]: items } }); };

  // ── funder types ──
  const funderTypes = S.funderTypes || [];
  const addFunder = () => setStruct({ funderTypes: [...funderTypes, "New type"] });
  const editFunder = (i, val) => setStruct({ funderTypes: funderTypes.map((f, k) => k === i ? val : f) });
  const removeFunder = (i) => setStruct({ funderTypes: funderTypes.filter((_, k) => k !== i) });

  const tabs = [["stages", "Pipeline"], ["deadlines", "Deadlines"], ["narrative", "Narrative"], ["checklist", "Checklist"], ["funders", "Funder types"]];
  return (
    <Page T={T} title={`Customize: ${g.funder || "grant"}`} sub="This grant's own structure. Changes here affect only this grant, not the default template or other grants." back={onBack}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {tabs.map(([id, label]) => <button key={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary", "sm")}>{label}</button>)}
      </div>

      {tab === "stages" && (
        <Panel T={T} title="Pipeline stages" head={<button onClick={addStage} style={btn(T, "secondary", "sm")}>+ Add stage</button>}>
          <p style={tiny(T)}>This grant's pipeline. Reorder with arrows; pick a color each.</p>
          {stages.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <button onClick={() => moveStage(i, -1)} disabled={i === 0} style={{ ...linkBtn(T), opacity: i === 0 ? 0.3 : 1, padding: 0, lineHeight: 1 }}>▲</button>
                <button onClick={() => moveStage(i, 1)} disabled={i === stages.length - 1} style={{ ...linkBtn(T), opacity: i === stages.length - 1 ? 0.3 : 1, padding: 0, lineHeight: 1 }}>▼</button>
              </div>
              <input value={s.name} onChange={(e) => editStage(i, { name: e.target.value })} style={{ ...inp, flex: 1 }} />
              <select value={s.tone} onChange={(e) => editStage(i, { tone: e.target.value })} style={{ ...inp, width: 110 }}>{TONES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: toneColor(s.tone), flexShrink: 0 }} />
              <button onClick={() => removeStage(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
          <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
            <div><label style={lblS(T)}>"Awarded" stages</label><input value={(S.awardedStages || []).join(", ")} onChange={(e) => setStruct({ awardedStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} /></div>
            <div><label style={lblS(T)}>"Closed/declined" stages</label><input value={(S.closedStages || []).join(", ")} onChange={(e) => setStruct({ closedStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} /></div>
          </div>
        </Panel>
      )}

      {tab === "deadlines" && (
        <Panel T={T} title="Deadline types" head={<button onClick={addDeadline} style={btn(T, "secondary", "sm")}>+ Add deadline</button>}>
          <p style={tiny(T)}>The deadlines this grant tracks. They feed its Overview tab, the calendar, and .ics export.</p>
          {deadlines.map((d, i) => (
            <div key={d.key} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <input value={d.label} onChange={(e) => editDeadline(i, e.target.value)} style={{ ...inp, flex: 1 }} />
              <button onClick={() => removeDeadline(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
        </Panel>
      )}

      {tab === "narrative" && (
        <Panel T={T} title="Narrative sections" head={<button onClick={addNar} style={btn(T, "secondary", "sm")}>+ Add section</button>}>
          <p style={tiny(T)}>The narrative sections for this grant, each with a guiding hint.</p>
          {narrative.map((n, i) => (
            <div key={n.key} style={{ padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <input value={n.label} onChange={(e) => editNar(i, { label: e.target.value })} placeholder="Section title" style={{ ...inp, flex: 1, fontWeight: 700 }} />
                <button onClick={() => removeNar(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
              </div>
              <input value={n.hint} onChange={(e) => editNar(i, { hint: e.target.value })} placeholder="Guiding hint (optional)" style={{ ...inp, width: "100%" }} />
            </div>
          ))}
        </Panel>
      )}

      {tab === "checklist" && (
        <>
          <p style={tiny(T)}>This grant's checklist sections and items. Each section is also a wizard step.</p>
          {checklist.map((s, si) => (
            <Panel T={T} key={si} title={null} head={null}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                <input value={s.section} onChange={(e) => renameSection(si, e.target.value)} style={{ ...inp, flex: 1, fontWeight: 700 }} />
                <button onClick={() => removeSection(si)} style={{ ...linkBtn(T), color: T.red }}>Remove section</button>
              </div>
              {s.items.map((it, ii) => (
                <div key={ii} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                  <span style={{ color: T.textDim, fontSize: 12 }}>•</span>
                  <input value={it} onChange={(e) => editItem(si, ii, e.target.value)} style={{ ...inp, flex: 1 }} />
                  <button onClick={() => removeItem(si, ii)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
                </div>
              ))}
              <button onClick={() => addItem(si)} style={btn(T, "secondary", "sm")}>+ Add item</button>
            </Panel>
          ))}
          <button onClick={addSection} style={btn(T)}>+ Add section</button>
        </>
      )}

      {tab === "funders" && (
        <Panel T={T} title="Funder types" head={<button onClick={addFunder} style={btn(T, "secondary", "sm")}>+ Add type</button>}>
          {funderTypes.map((f, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
              <input value={f} onChange={(e) => editFunder(i, e.target.value)} style={{ ...inp, flex: 1 }} />
              <button onClick={() => removeFunder(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
        </Panel>
      )}
    </Page>
  );
}

// ════ EVENT CHECK-IN (tablet-friendly tap screen) ════
function EventCheckIn({ T, event, contacts, onToggle, onBack }) {
  const [q, setQ] = useState("");
  const regs = event.regs || [];
  const ql = q.toLowerCase();
  const filtered = regs.filter((r) => {
    const c = contacts.find((x) => x.id === r.contactId);
    return c ? fullName(c).toLowerCase().includes(ql) : (r.name || "").toLowerCase().includes(ql);
  });
  const checked = regs.filter((r) => r.attended).length;
  return (
    <Page T={T} title={"Check-in: " + (event.name || event.title || "")} sub={fmtAnyDate(event.date) + " — " + checked + " of " + regs.length + " checked in"} back={onBack}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name…" style={{ width: "100%", maxWidth: 400, border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "14px 16px", fontSize: 16, color: T.text, marginBottom: 16, boxSizing: "border-box" }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {filtered.map((r) => {
          const c = contacts.find((x) => x.id === r.contactId);
          const name = c ? fullName(c) : (r.name || "Guest");
          return (
            <button key={r.id} onClick={() => onToggle(r.id)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 18px", background: r.attended ? T.accentSoft : T.surfaceAlt, border: "1px solid " + (r.attended ? T.accent : T.border), borderRadius: T.radiusMd, cursor: "pointer", width: "100%", textAlign: "left" }}>
              <span style={{ fontSize: 22, flexShrink: 0 }}>{r.attended ? "✅" : "⬜"}</span>
              <span style={{ flex: 1, fontSize: 16, fontWeight: 600, color: T.text }}>{name}</span>
              {r.attended && <span style={{ fontSize: 12, color: T.accent, fontWeight: 600 }}>Checked in</span>}
            </button>
          );
        })}
        {filtered.length === 0 && <p style={{ fontSize: 14, color: T.textMuted }}>No registrations{q ? " matching “" + q + "”" : ""}.</p>}
      </div>
    </Page>
  );
}

// ════ EVENTS (lectures, tours, fundraisers: registration + attendance) ════
// ── assign committees and volunteers (contacts) to an event ──
function EventAssignments({ T, ev, update, contacts, setContacts, contactTags, setContactTags, committees }) {
  const [volQuery, setVolQuery] = useState("");
  const committeeIds = ev.committeeIds || [];
  const volunteerIds = ev.volunteerIds || [];

  const ensureVolunteerTag = (id) => {
    if (setContactTags && !(contactTags || []).includes("Volunteer")) setContactTags([...(contactTags || []), "Volunteer"]);
    if (setContacts) setContacts((prev) => prev.map((c) => c.id === id && !(c.tags || []).includes("Volunteer") ? { ...c, tags: [...(c.tags || []), "Volunteer"] } : c));
  };

  const toggleCommittee = (id) => update({ committeeIds: committeeIds.includes(id) ? committeeIds.filter((x) => x !== id) : [...committeeIds, id] });
  const addVolunteer = (id) => { ensureVolunteerTag(id); if (!volunteerIds.includes(id)) update({ volunteerIds: [...volunteerIds, id] }); setVolQuery(""); };
  const removeVolunteer = (id) => update({ volunteerIds: volunteerIds.filter((x) => x !== id) });

  const chosenVols = volunteerIds.map((id) => (contacts || []).find((c) => c.id === id)).filter(Boolean);
  const q = volQuery.trim().toLowerCase();
  const volMatches = q ? (contacts || []).filter((c) => !volunteerIds.includes(c.id) && fullName(c).toLowerCase().includes(q)).slice(0, 8) : [];
  const inputBase = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };

  return (
    <Panel T={T} title="Assigned to this event" head={<span style={tiny(T)}>Who's running it</span>}>
      <div className="two-col" style={two}>
        <div>
          <label style={lblS(T)}>Committees</label>
          {(committees || []).length === 0 ? <p style={tiny(T)}>No committees yet. Create them under People → Committees.</p> : (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {committees.map((c) => {
                const on = committeeIds.includes(c.id);
                return <button key={c.id} onClick={() => toggleCommittee(c.id)} style={{ padding: "6px 12px", borderRadius: 20, border: `1.5px solid ${on ? T.accent : T.border}`, background: on ? T.accentSoft : T.surfaceAlt, color: on ? T.accent : T.textMuted, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>{c.name}</button>;
              })}
            </div>
          )}
        </div>
        <div>
          <label style={lblS(T)}>Volunteers</label>
          <p style={{ ...tiny(T), marginTop: 0, marginBottom: 8 }}>Add people from your contacts. Anyone added here is automatically tagged as a Volunteer.</p>
          {chosenVols.length > 0 && (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 10 }}>
              {chosenVols.map((p) => (
                <span key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 8px 5px 12px", borderRadius: 20, border: `1.5px solid ${T.accent}`, background: T.accentSoft, color: T.accent, fontSize: 12.5, fontWeight: 600 }}>
                  {fullName(p)}<button onClick={() => removeVolunteer(p.id)} style={{ border: "none", background: "none", color: T.accent, cursor: "pointer", fontSize: 15, lineHeight: 1, padding: 0 }}>×</button>
                </span>
              ))}
            </div>
          )}
          <input value={volQuery} onChange={(e) => setVolQuery(e.target.value)} placeholder="Search contacts to add…" style={inputBase} />
          {volMatches.length > 0 && (
            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginTop: 6, overflow: "hidden" }}>
              {volMatches.map((p) => (
                <button key={p.id} onClick={() => addVolunteer(p.id)} style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 12px", border: "none", borderBottom: `1px solid ${T.border}`, background: T.surface, color: T.text, fontSize: 13, cursor: "pointer" }}>
                  {fullName(p)}{(p.tags || []).includes("Volunteer") ? "" : <span style={{ color: T.textDim, fontSize: 11.5 }}>  · will be tagged Volunteer</span>}
                </button>
              ))}
            </div>
          )}
          {q && volMatches.length === 0 && <p style={{ ...tiny(T), marginTop: 6 }}>No matching contacts.</p>}
        </div>
      </div>
    </Panel>
  );
}


// ── Postcard printing: 4x6 or 5x7, front + back ──
function PostcardPrinter({ T, contacts, orgInfo }) {
  const [size, setSize] = useState("4x6");
  const [msg, setMsg] = useState("You are invited to our upcoming event!");
  const [heading, setHeading] = useState((orgInfo || {}).name || "");
  const mailable = contacts.filter(hasMailingAddress).slice().sort(byLastName);
  const printCards = () => {
    const w = size === "4x6" ? "6in" : "7in";
    const h = size === "4x6" ? "4in" : "5in";
    const cards = mailable.map((c) => {
      const front = '<div class="pc-front"><div class="pc-heading">' + (heading || "") + '</div><div class="pc-msg">' + (msg || "").replace(/\n/g, "<br>") + '</div></div>';
      const back = '<div class="pc-back"><div class="pc-addr"><div>' + fullName(c) + '</div><div>' + (addrLine1(c) || "") + '</div><div>' + (addrCity(c) || "") + (c.state ? ", " + c.state : "") + " " + (addrZip(c) || "") + '</div></div></div>';
      return front + back;
    });
    const css = '<style>' +
      '@page{size:' + w + ' ' + h + ';margin:0}html,body{margin:0;padding:0}' +
      '.pc-front,.pc-back{width:' + w + ';height:calc(' + h + ' - 0.04in);box-sizing:border-box;break-after:page;page-break-after:always;break-inside:avoid;font-family:Inter,system-ui,sans-serif;}' +
      '.pc-front{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0.5in;text-align:center;}' +
      '.pc-heading{font-size:18px;font-weight:800;margin-bottom:12px;color:#0f172a;}' +
      '.pc-msg{font-size:14px;line-height:1.6;color:#334155;}' +
      '.pc-back{display:flex;justify-content:flex-end;align-items:flex-end;padding:0.4in;}' +
      '.pc-addr{text-align:right;font-size:13px;line-height:1.5;color:#0f172a;}' +
      '</style>';
    printHTML("Postcards (" + mailable.length + ")", css + cards.join(""));
  };
  return (
    <Page T={T} title="Postcards" help={HELP.postcards} sub="Print a postcard for each contact with a mailing address — your message on the front, their address on the back.">
    <Panel T={T} title="Print postcards">
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 12px" }}>Each side prints on a separate page, so you can print double-sided or run the fronts and then the backs.</p>
      <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
        <Select T={T} label="Size" value={size} onChange={setSize} options={[{ value: "4x6", label: '4×6"' }, { value: "5x7", label: '5×7"' }]} w={1} />
        <Field T={T} label="Heading" value={heading} onChange={setHeading} w={2} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Message</label>
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} style={{ width: "100%", border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, resize: "vertical", boxSizing: "border-box" }} />
      </div>
      <button onClick={printCards} disabled={!mailable.length} style={{ ...btn(T), opacity: mailable.length ? 1 : 0.5 }}>Print {mailable.length} postcard{mailable.length === 1 ? "" : "s"}</button>
      {contacts.length > mailable.length && <p style={{ ...tiny(T) }}>{contacts.length - mailable.length} contact{contacts.length - mailable.length === 1 ? " is" : "s are"} skipped — no mailing address on file, or the address is flagged bad.</p>}
    </Panel>
    </Page>
  );
}

function Membership({ T, contacts, setContacts, saveContact, addPayment, addDonation, payments, levels, setPage, setSel, startRenewals, addActivity, orgInfo }) {
  const [recording, setRecording] = useState(false);
  const LV = (levels && levels.length ? levels : LEVELS);
  const members = (contacts || []).filter((c) => c.level);
  const duesOf = (name) => { const l = LV.find((x) => x.name === name); return l ? Number(l.dues) || 0 : 0; };

  // --- member search + filters (members only — contacts without a level are excluded) ---
  const [q, setQ] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("All");
  const [levelFilter, setLevelFilter] = React.useState("All");
  const [renewFilter, setRenewFilter] = React.useState("All"); // All | 30 | 60 | 90 | overdue
  const found = React.useMemo(() => {
    const ql = q.trim().toLowerCase();
    const now0 = new Date(); const day = 864e5;
    return members.filter((c) => {
      if (ql && !(fullName(c).toLowerCase().includes(ql) || (c.email || "").toLowerCase().includes(ql) || (c.level || "").toLowerCase().includes(ql))) return false;
      if (statusFilter !== "All") {
        if (statusFilter === "Current" && !(c.status === "active" || c.status === "lifetime")) return false;
        if (statusFilter === "Renewal due" && c.status !== "due") return false;
        if (statusFilter === "Lapsed" && c.status !== "lapsed") return false;
        if (statusFilter === "Lifetime" && !(c.status === "lifetime" || c.level === "Life")) return false;
      }
      if (levelFilter !== "All" && c.level !== levelFilter) return false;
      if (renewFilter !== "All") {
        const r0 = dayStart(c.renews);
        if (!r0) return false;
        const days = (r0 - now0) / day;
        if (renewFilter === "overdue" && days >= 0) return false;
        if (renewFilter !== "overdue" && !(days >= 0 && days <= Number(renewFilter))) return false;
      }
      return true;
    }).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  }, [members, q, statusFilter, levelFilter, renewFilter]);
  const filtersActive = q.trim() !== "" || statusFilter !== "All" || levelFilter !== "All" || renewFilter !== "All";
  const clearFilters = () => { setQ(""); setStatusFilter("All"); setLevelFilter("All"); setRenewFilter("All"); };

  const current = members.filter((c) => c.status === "active").length;
  const lifetime = members.filter((c) => c.status === "lifetime" || c.level === "Life").length;
  const due = members.filter((c) => c.status === "due").length;
  const lapsed = members.filter((c) => c.status === "lapsed").length;

  const now = new Date();
  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const in30 = new Date(today0.getTime() + 30 * 864e5);
  const renewingSoon = members
    .filter((c) => { const r = dayStart(c.renews); return r && r >= today0 && r <= in30; })
    .sort((a, b) => (dayStart(a.renews) || 0) - (dayStart(b.renews) || 0));

  // ── Flagged for review: active members whose renewal date has passed. ──
  // House rule: nothing flips a status automatically — staff confirm each change.
  const overdueActive = members
    .filter((c) => c.status === "active" && c.level !== "Life" && dayStart(c.renews) && dayStart(c.renews) < today0)
    .sort((a, b) => (dayStart(a.renews) || 0) - (dayStart(b.renews) || 0));
  const markDue = (c) => {
    setContacts && setContacts((prev) => prev.map((x) => x.id === c.id ? { ...x, status: "due" } : x));
    addActivity && addActivity({ kind: "status_change", who: fullName(c), desc: `Marked "renewal due" — renewal date ${fmtDate(c.renews)} passed.` });
  };
  const markAllDue = () => {
    if (!overdueActive.length) return;
    appConfirm(`Mark all ${overdueActive.length} member${overdueActive.length === 1 ? "" : "s"} as "renewal due"? Their renewal dates have passed. This only changes status — no letters or emails are sent.`).then((ok) => {
      if (!ok) return;
      const ids = new Set(overdueActive.map((c) => c.id));
      setContacts && setContacts((prev) => prev.map((x) => ids.has(x.id) ? { ...x, status: "due" } : x));
      overdueActive.forEach((c) => addActivity && addActivity({ kind: "status_change", who: fullName(c), desc: `Marked "renewal due" — renewal date ${fmtDate(c.renews)} passed.` }));
    });
  };

  const yr = now.getFullYear();
  const duesPayments = (payments || []).filter((p) => p.src === "dues");
  const ytdDues = duesPayments.reduce((s, p) => s + (Number(p.amt) || 0), 0);

  const outstanding = members
    .filter((c) => !c.deceased && (c.status === "due" || c.status === "lapsed"))
    .reduce((s, c) => s + duesForContact(c, LV), 0);

  const annualPotential = members
    .filter((c) => duesForContact(c, LV) > 0 && (LV.find((x) => x.name === c.level) || {}).term !== "lifetime")
    .reduce((s, c) => s + duesForContact(c, LV), 0);

  const byLevel = LV.map((l) => {
    const inLevel = members.filter((c) => c.level === l.name);
    const paid = inLevel.filter((c) => c.status === "active" || c.status === "lifetime").length;
    return { name: l.name, dues: Number(l.dues) || 0, term: l.term, count: inLevel.length, paid, potential: inLevel.reduce((a, c) => a + duesForContact(c, LV), 0) };
  }).filter((r) => r.count > 0).sort((a, b) => b.potential - a.potential);

  const stat = (label, value, tone, sub) => (
    <div style={{ flex: "1 1 130px", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px" }}>
      <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, marginBottom: 2 }}>{label}</div>
      <div style={{ fontFamily: T.fontDisplay, fontSize: 19, fontWeight: 800, color: tone || T.text, lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: T.textMuted, marginTop: 1 }}>{sub}</div>}
    </div>
  );
  const openMember = (c) => { if (setSel) setSel(c.id); setPage("contacts"); };

  return (
    <Page T={T} help={HELP.membership} title="Membership" sub="How your membership program is doing — dues revenue, who's current, and renewals coming due. Member records live under People."
      action={<><button onClick={() => printMemberCards(members, (orgInfo || {}).name)} disabled={!members.length} style={{ ...btn(T, "secondary"), opacity: members.length ? 1 : 0.5 }}>Print cards</button>{saveContact && <button onClick={() => setRecording(true)} style={btn(T)}>+ Record membership</button>}</>}>
      {recording && <RecordMembership T={T} contacts={contacts} saveContact={saveContact} addPayment={addPayment} addDonation={addDonation} onClose={() => setRecording(false)} />}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        {stat("Dues revenue (" + yr + ")", money(ytdDues), T.green, duesPayments.length + " payment" + (duesPayments.length === 1 ? "" : "s"))}
        {stat("Outstanding", money(outstanding), outstanding > 0 ? T.orange : T.text, (due + lapsed) + " member" + (due + lapsed === 1 ? "" : "s") + " owe dues")}
        {stat("Annual potential", money(annualPotential), T.accent, "full roster, one term")}
        {stat("Members", String(members.length), T.text, lifetime + " lifetime")}
      </div>

      {overdueActive.length > 0 && (
        <Panel T={T} title={`Renewals past due — needs review (${overdueActive.length})`} head={<button onClick={markAllDue} style={btn(T, "secondary", "sm")}>Mark all as due</button>}>
          <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px" }}>These members are still marked <strong>active</strong> but their renewal date has passed. Hestia never changes a status on its own — confirm each one (or all at once) and they'll show as “Renewal due” everywhere.</p>
          {overdueActive.slice(0, 12).map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ flex: 1, minWidth: 0 }}><span style={{ fontSize: 13.5, fontWeight: 600, cursor: "pointer" }} onClick={() => { setSel(c.id); setPage("contacts"); }}>{fullName(c)}</span><span style={{ fontSize: 12, color: T.textMuted }}> · {c.level} · renewal was {fmtDate(c.renews)}</span></div>
              <button onClick={() => markDue(c)} style={btn(T, "secondary", "sm")}>Mark due</button>
            </div>
          ))}
          {overdueActive.length > 12 && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>…and {overdueActive.length - 12} more — use “Mark all as due”, or filter below with “Renews within → Overdue”.</div>}
        </Panel>
      )}

      <Panel T={T} title="Membership status">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[["Current", current, T.green], ["Renewal due", due, T.orange], ["Lapsed", lapsed, T.red], ["Lifetime", lifetime, T.purple]].map(([label, n, tone]) => (
            <div key={label} style={{ flex: "1 1 100px", display: "flex", alignItems: "baseline", gap: 8, padding: "8px 12px", background: T.surfaceAlt, borderRadius: T.radiusMd }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 20, fontWeight: 800, color: tone }}>{n}</div>
              <div style={{ fontSize: 12, color: T.textMuted }}>{label}</div>
            </div>
          ))}
        </div>
        {(due > 0 || lapsed > 0) && (
          <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 14 }}>
            <button onClick={() => startRenewals ? startRenewals() : setPage("letters")} style={btn(T)}>Send renewal letters</button>
            <button onClick={() => setPage("contacts")} style={btn(T, "secondary")}>View member list</button>
          </div>
        )}
      </Panel>

      <Panel T={T} title="Find members" head={filtersActive ? <button onClick={clearFilters} style={linkBtn(T)}>Clear filters</button> : null}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 14 }}>
          <div style={{ flex: "2 1 240px", minWidth: 0 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Search members</label>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email, or level" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
          </div>
          <Select T={T} label="Status" value={statusFilter} onChange={setStatusFilter} options={["All", "Current", "Renewal due", "Lapsed", "Lifetime"]} w="1 1 130px" />
          <Select T={T} label="Level" value={levelFilter} onChange={setLevelFilter} options={["All", ...LV.map((l) => l.name)]} w="1 1 130px" />
          <Select T={T} label="Renews within" value={renewFilter} onChange={setRenewFilter} options={[{ value: "All", label: "Any time" }, { value: "30", label: "30 days" }, { value: "60", label: "60 days" }, { value: "90", label: "90 days" }, { value: "overdue", label: "Overdue" }]} w="1 1 130px" />
        </div>
        <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 10 }}>{found.length} of {members.length} member{members.length === 1 ? "" : "s"}{filtersActive ? " match" : ""}.</div>
        {found.length === 0 ? (
          <div style={{ fontSize: 13.5, color: T.textMuted, padding: "10px 0" }}>No members match those filters.</div>
        ) : (
          <div style={{ maxHeight: 360, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr>{["Member", "Level", "Status", "Renews", "Dues", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>
                {found.map((c) => {
                  const isLife = c.status === "lifetime" || c.level === "Life";
                  const tone = isLife ? T.purple : c.status === "active" ? T.green : c.status === "due" ? T.orange : c.status === "lapsed" ? T.red : T.textMuted;
                  const label = isLife ? "Lifetime" : c.status === "active" ? "Current" : c.status === "due" ? "Renewal due" : c.status === "lapsed" ? "Lapsed" : (c.status || "—");
                  return (
                    <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                      <Td T={T} name>{fullName(c)}{c.email && <span style={{ display: "block", fontSize: 11, color: T.textMuted }}>{c.email}</span>}</Td>
                      <Td T={T}>{c.level}</Td>
                      <Td T={T}><Badge T={T} tone={tone}>{label}</Badge></Td>
                      <Td T={T}>{c.renews ? fmtDate(c.renews) : "—"}</Td>
                      <Td T={T}>{money(duesForContact(c, LV))}{hasDuesOverride(c) && <span title="Custom rate" style={{ color: T.orange }}> *</span>}</Td>
                      <Td T={T}><button onClick={() => { if (setSel) setSel(c.id); setPage("contacts"); }} style={linkBtn(T)}>Open</button></Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="two-col" style={two}>
        <Panel T={T} title={`Renewals — next 30 days (${renewingSoon.length})`}>
          {renewingSoon.length === 0 ? (
            <div style={{ fontSize: 13.5, color: T.textMuted, padding: "6px 0" }}>No renewals due in the next 30 days.</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr>{["Member", "Level", "Renews", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>
                {renewingSoon.slice(0, 12).map((c) => (
                  <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <Td T={T} name>{fullName(c)}</Td>
                    <Td T={T}>{c.level}</Td>
                    <Td T={T}>{fmtDate(c.renews)}</Td>
                    <Td T={T}><button onClick={() => openMember(c)} style={linkBtn(T)}>Open</button></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {renewingSoon.length > 12 && <p style={tiny(T)}>Showing first 12 of {renewingSoon.length}. The full list is on the People page, sortable by renewal date.</p>}
        </Panel>

        <Panel T={T} title="By level">
          {byLevel.length === 0 ? (
            <div style={{ fontSize: 13.5, color: T.textMuted, padding: "6px 0" }}>No members with an assigned level yet.</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr>{["Level", "Dues", "Members", "Potential"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>
                {byLevel.map((r) => (
                  <tr key={r.name} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <Td T={T} name>{r.name}{r.term === "lifetime" && <span style={{ fontSize: 11, color: T.textMuted, marginLeft: 6 }}>lifetime</span>}</Td>
                    <Td T={T}>{money(r.dues)}</Td>
                    <Td T={T}>{r.count}</Td>
                    <Td T={T}>{money(r.potential)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p style={tiny(T)}>"Potential" is every member at that level paying once. Lifetime levels are one-time, not annual.</p>
        </Panel>
      </div>
    </Page>
  );
}

function Events({ T, events, setEvents, contacts, setContacts, contactTags, setContactTags, committees, addPayment }) {
  const [sel, setSel] = useState(null);
  const [editing, setEditing] = useState(null);
  const [checkInId, setCheckInId] = useState(null);
  const [newExp, setNewExp] = useState({ desc: "", amount: "" });
  const evs = events || [];
  const saveEvent = (ev) => { setEvents((es) => es.some((x) => x.id === ev.id) ? es.map((x) => x.id === ev.id ? ev : x) : [ev, ...es]); setEditing(null); setSel(ev.id); };
  const blank = () => ({ id: "ev" + Date.now(), name: "", date: todayISO(), time: "", location: "", capacity: 0, ticket: 0, notes: "", regs: [], waitlist: [], committeeIds: [], volunteerIds: [] });

  if (editing) return <EventEdit T={T} init={editing} onSave={saveEvent} onCancel={() => setEditing(null)} />;

  if (checkInId) {
    const cev = evs.find((e) => e.id === checkInId);
    if (!cev) { queueMicrotask(() => setCheckInId(null)); return null; }
    const toggleCheckIn = (regId) => setEvents((es) => es.map((e) => e.id !== cev.id ? e : { ...e, regs: (e.regs || []).map((r) => r.id === regId ? { ...r, attended: !r.attended } : r) }));
    return <EventCheckIn T={T} event={cev} contacts={contacts} onToggle={toggleCheckIn} onBack={() => setCheckInId(null)} />;
  }

  if (sel) {
    const ev = evs.find((e) => e.id === sel);
    if (!ev) { queueMicrotask(() => setSel(null)); return null; }
    const update = (patch) => setEvents((es) => es.map((x) => x.id === ev.id ? { ...x, ...patch } : x));
    const regs = ev.regs || [];
    const attended = regs.filter((r) => r.attended).length;
    const revenue = regs.reduce((a, r) => a + (r.paid || 0), 0);
    const waitlist = ev.waitlist || [];
    const atCap = ev.capacity > 0 && regs.length >= ev.capacity;
    const addReg = (name, contactId, pay) => {
      if (!name) return;
      // At capacity, the sign-up goes to the waitlist instead — and no ticket
      // payment is taken, since they don't have a place yet.
      if (atCap) {
        update({ waitlist: [...waitlist, { id: "w" + Date.now(), name, contactId: contactId || "", added: todayISO() }] });
        appAlert(`${ev.name} is full (${ev.capacity}). ${name} has been added to the waitlist — no payment was taken.`);
        return;
      }
      const r = { id: "r" + Date.now(), name, contactId: contactId || "", attended: false, paid: 0 };
      const method = (pay && pay.method) || "Cash"; const checkNumber = (pay && pay.checkNumber) || undefined;
      if (ev.ticket > 0) { r.method = method; if (checkNumber) r.checkNumber = checkNumber; }
      // if there's a ticket price, record the payment
      if (ev.ticket > 0 && addPayment) { addPayment({ who: name, contact: contactId || undefined, regId: r.id, checkNumber, what: `Event: ${ev.name}`, amt: ev.ticket, type: method, ref: "", date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }), src: "event" }); r.paid = ev.ticket; }
      update({ regs: [...regs, r] });
    };
    // Move someone off the waitlist into a real place (takes payment if there's
    // a ticket price, same as a normal registration).
    const promoteFromWaitlist = (wid) => {
      const w = waitlist.find((x) => x.id === wid);
      if (!w) return;
      const r = { id: "r" + Date.now(), name: w.name, contactId: w.contactId || "", attended: false, paid: 0, ...(ev.ticket > 0 ? { method: "Cash" } : {}) };
      if (ev.ticket > 0 && addPayment) { addPayment({ who: w.name, contact: w.contactId || undefined, regId: r.id, what: `Event: ${ev.name}`, amt: ev.ticket, type: "Cash", ref: "", date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }), src: "event" }); r.paid = ev.ticket; }
      update({ regs: [...regs, r], waitlist: waitlist.filter((x) => x.id !== wid) });
    };
    const removeFromWaitlist = (wid) => update({ waitlist: waitlist.filter((x) => x.id !== wid) });
    const toggleAttend = (id) => update({ regs: regs.map((r) => r.id === id ? { ...r, attended: !r.attended } : r) });
    const expenses = ev.expenses || [];
    const ticketRevenue = regs.reduce((a, r) => a + (Number(r.paid) || 0), 0);
    const totalExpenses = expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);
    const netEvent = ticketRevenue - totalExpenses;
    const addExpense = () => {
      if (!newExp.desc.trim() || !Number(newExp.amount)) return;
      update({ expenses: [...expenses, { id: "exp" + Date.now(), desc: newExp.desc.trim(), amount: Number(newExp.amount), date: todayISO() }] });
      setNewExp({ desc: "", amount: "" });
    };
    const removeExpense = (id) => update({ expenses: expenses.filter((e) => e.id !== id) });
    const removeReg = (id) => update({ regs: regs.filter((r) => r.id !== id) });
    const assignedCommittees = (ev.committeeIds || []).map((id) => (committees || []).find((c) => c.id === id)).filter(Boolean).map((c) => c.name);
    const assignedVols = (ev.volunteerIds || []).map((id) => (contacts || []).find((c) => c.id === id)).filter(Boolean).map((c) => fullName(c));
    const printRoster = () => printHTML(`${ev.name} — roster`, `
      <h1>${escHtml(ev.name)}</h1><div class="sub">${fmtDate(ev.date)}${ev.time ? " · " + escHtml(ev.time) : ""}${ev.location ? " · " + escHtml(ev.location) : ""}</div>
      ${assignedCommittees.length || assignedVols.length ? `<div class="row"><span class="k">Assigned</span><span>${[...assignedCommittees, ...assignedVols].join(", ")}</span></div>` : ""}
      <table><thead><tr><th>Registered</th><th>Paid</th><th>Attended</th></tr></thead><tbody>
      ${regs.map(r => `<tr><td>${escHtml(r.name)}</td><td>${r.paid ? money(r.paid) : "—"}</td><td>${r.attended ? "Yes" : ""}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Registered</span><span>${regs.length}${ev.capacity ? " / " + ev.capacity : ""}</span></div>
      ${(ev.waitlist || []).length ? `<h2 style="margin:18px 0 6px;font-size:14px">Waitlist (${ev.waitlist.length})</h2><table><thead><tr><th>#</th><th>Name</th><th>Added</th></tr></thead><tbody>${ev.waitlist.map((w, i) => `<tr><td>${i + 1}</td><td>${escHtml(w.name)}</td><td>${fmtDate(w.added)}</td></tr>`).join("")}</tbody></table>` : ""}`);
    return (
      <Page T={T} title={ev.name} sub={`${fmtDate(ev.date)}${ev.time ? " · " + ev.time : ""}${ev.location ? " · " + ev.location : ""}`} back={() => setSel(null)}
        action={<><button onClick={() => setCheckInId(ev.id)} style={btn(T, "secondary")} disabled={!regs.length}>Check-in</button><button onClick={printRoster} style={btn(T, "secondary")} disabled={!regs.length}>Print roster</button><button onClick={() => setEditing(ev)} style={btn(T, "secondary")}>Edit</button></>}>
        <div className="stat-row" style={statRow}>
          <Stat T={T} n={regs.length} l="Registered" />
          {ev.capacity > 0 && <Stat T={T} n={Math.max(0, ev.capacity - regs.length)} l="Spots left" tone={regs.length >= ev.capacity ? T.orange : undefined} />}
          <Stat T={T} n={attended} l="Attended" />
          {ev.ticket > 0 && <Stat T={T} n={money(revenue)} l="Ticket revenue" />}
        </div>
        {ev.ticket > 75 && (ev.fmvPerTicket === undefined || ev.fmvPerTicket === "") && (
          <div style={{ background: T.orange + "1a", border: `1px solid ${T.orange}55`, borderRadius: T.radiusMd, padding: "10px 14px", fontSize: 12.5, color: T.text, marginBottom: 12, lineHeight: 1.5 }}>
            Tickets are {money(ev.ticket)}. If attendees receive a meal or other benefit, the IRS requires a written statement of the deductible portion for payments over $75. Use <strong>Edit</strong> to enter the value of what attendees receive; each attendee’s <strong>Receipt</strong> will then state it.
          </div>
        )}
        <div className="two-col" style={two}>
          <Panel T={T} title="Register someone">
            <EventRegister T={T} contacts={contacts} ticket={ev.ticket} onAdd={addReg} atCapacity={ev.capacity > 0 && regs.length >= ev.capacity} />
            {ev.notes && <p style={{ ...tiny(T), marginTop: 14 }}>{ev.notes}</p>}
          </Panel>
          {waitlist.length > 0 && (
            <Panel T={T} title={`Waitlist (${waitlist.length})`}>
              <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>These people signed up after the event filled. No ticket payment has been taken. If a place opens, use \u201cGive a place\u201d \u2014 that registers them and takes payment if there's a ticket price.</p>
              {waitlist.map((w, i) => (
                <div key={w.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: i < waitlist.length - 1 ? `1px solid ${T.border}` : "none" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>{i + 1}. {w.name}</div>
                    <div style={{ fontSize: 11.5, color: T.textMuted }}>Added {fmtDate(w.added)}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                    <button onClick={() => promoteFromWaitlist(w.id)} style={btn(T, "secondary", "sm")}>Give a place</button>
                    <button onClick={() => removeFromWaitlist(w.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
                  </div>
                </div>
              ))}
            </Panel>
          )}
          <Panel T={T} title={`Registrations (${regs.length})`}>
            {regs.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No one registered yet.</p> : regs.map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                <input type="checkbox" checked={!!r.attended} onChange={() => toggleAttend(r.id)} title="Attended" style={{ width: 16, height: 16, accentColor: T.green }} />
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, fontWeight: 600 }}>{r.name}</div>{r.paid > 0 && <div style={muted2(T)}>paid {money(r.paid)}{r.method ? ` · ${r.method}${r.checkNumber ? " #" + r.checkNumber : ""}` : ""}</div>}</div>
                {r.attended && <Badge T={T} tone={T.green}>here</Badge>}
                {r.paid > 0 && <button onClick={() => printTicketReceipt(ev, r, r.contactId ? (contacts || []).find((c) => c.id === r.contactId) : null)} style={linkBtn(T)}>Receipt</button>}
                <button onClick={() => removeReg(r.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
              </div>
            ))}
          </Panel>
        </div>
        <Panel T={T} title="Financials" head={<span style={{ fontSize: 13, fontWeight: 700, color: netEvent >= 0 ? T.green : T.red }}>Net: {money(netEvent)}</span>}>
          <div style={{ display: "flex", gap: 20, marginBottom: 12, fontSize: 13 }}>
            <span>Ticket revenue: <strong>{money(revenue)}</strong></span>
            <span>Expenses: <strong>{money(totalExpenses)}</strong></span>
          </div>
          {expenses.map((e) => (
            <div key={e.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
              <span>{e.desc}</span>
              <span style={{ display: "flex", gap: 10, alignItems: "center" }}>{money(e.amount)}<button onClick={() => removeExpense(e.id)} style={{ ...linkBtn(T), color: T.red, fontSize: 11 }}>Remove</button></span>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "flex-end" }}>
            <Field T={T} label="Expense description" value={newExp.desc} onChange={(v) => setNewExp({ ...newExp, desc: v })} w={2} />
            <Field T={T} label="Amount" value={newExp.amount} onChange={(v) => setNewExp({ ...newExp, amount: v })} w={1} />
            <button onClick={addExpense} disabled={!newExp.desc.trim() || !Number(newExp.amount)} style={{ ...btn(T, "secondary", "sm"), opacity: newExp.desc.trim() && Number(newExp.amount) ? 1 : 0.5, whiteSpace: "nowrap" }}>+ Add</button>
          </div>
        </Panel>
        <EventAssignments T={T} ev={ev} update={update} contacts={contacts} setContacts={setContacts} contactTags={contactTags} setContactTags={setContactTags} committees={committees} />
      </Page>
    );
  }

  const now = new Date(); now.setHours(0, 0, 0, 0);
  // dayStart, not new Date(iso): UTC parsing put today's events in "Past" all day
  // and displayed the previous day's number in the date chip.
  const upcoming = evs.filter((e) => { const d = dayStart(e.date); return d && d >= now; }).sort((a, b) => (dayStart(a.date) || 0) - (dayStart(b.date) || 0));
  const past = evs.filter((e) => { const d = dayStart(e.date); return !d || d < now; }).sort((a, b) => (dayStart(b.date) || 0) - (dayStart(a.date) || 0));
  const row = (e) => (
    <div key={e.id} onClick={() => setSel(e.id)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 8, cursor: "pointer", background: T.surface }}>
      <div style={{ textAlign: "center", minWidth: 46 }}>
        <div style={{ fontSize: 11, color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>{(dayStart(e.date) || new Date()).toLocaleDateString("en-US", { month: "short" })}</div>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 20, fontWeight: 800 }}>{(dayStart(e.date) || new Date()).getDate()}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{e.name}</div><div style={muted2(T)}>{e.time ? e.time + " · " : ""}{e.location || "No location"}{e.ticket > 0 ? " · " + money(e.ticket) : " · Free"}</div></div>
      <div style={{ textAlign: "right" }}><div style={{ fontSize: 13, fontWeight: 700 }}>{(e.regs || []).length}{e.capacity > 0 ? `/${e.capacity}` : ""}</div><div style={muted2(T)}>registered</div></div>
    </div>
  );
  return (
    <Page T={T} title="Events" help={HELP.events} sub="Lectures, tours, and fundraisers. Track registration, attendance, and ticket revenue."
      action={<button onClick={() => setEditing(blank())} style={btn(T)}>+ New event</button>}>
      {evs.length === 0 ? (
        <Panel T={T}><div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}><div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}>📅</div><div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No events yet</div><div style={{ fontSize: 13, marginTop: 4 }}>Create your first event to start taking registrations.</div></div></Panel>
      ) : (
        <>
          <Panel T={T} title={`Upcoming (${upcoming.length})`}>{upcoming.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No upcoming events.</p> : upcoming.map(row)}</Panel>
          {past.length > 0 && <Panel T={T} title={`Past (${past.length})`}>{past.map(row)}</Panel>}
        </>
      )}
    </Page>
  );
}

function EventRegister({ T, contacts, ticket, onAdd, atCapacity }) {
  const [mode, setMode] = useState("contact");
  const [contactId, setContactId] = useState("");
  const [name, setName] = useState("");
  const [method, setMethod] = useState("Cash");
  const [checkNumber, setCheckNumber] = useState("");
  const pay = { method, checkNumber: method === "Check" ? checkNumber.trim() : "" };
  const go = () => {
    if (mode === "contact") { const c = (contacts || []).find((x) => x.id === contactId); if (c) { onAdd(fullName(c), c.id, pay); setContactId(""); setCheckNumber(""); } }
    else if (name.trim()) { onAdd(name.trim(), "", pay); setName(""); setCheckNumber(""); }
  };
  return (
    <>
      {atCapacity && <div style={{ background: T.orange + "1a", border: `1px solid ${T.orange}55`, color: T.orange, borderRadius: T.radiusMd, padding: "8px 11px", fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>At capacity — registering adds to a waitlist.</div>}
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={() => setMode("contact")} style={{ ...btn(T, mode === "contact" ? "primary" : "secondary", "sm"), flex: 1 }}>Existing contact</button>
        <button onClick={() => setMode("guest")} style={{ ...btn(T, mode === "guest" ? "primary" : "secondary", "sm"), flex: 1 }}>Guest</button>
      </div>
      {mode === "contact" ? <MemberSearch T={T} contacts={contacts} value={contactId} onPick={setContactId} /> : <Field T={T} label="Guest name" value={name} onChange={setName} placeholder="First Last" />}
      {ticket > 0 && !atCapacity && (
        <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
          <Select T={T} label="Paid by" value={method} onChange={setMethod} options={["Cash", "Check", "Credit card", "Online", "Other"]} />
          {method === "Check" && <Field T={T} label="Check number" value={checkNumber} onChange={setCheckNumber} placeholder="e.g. 1042" />}
        </div>
      )}
      <button onClick={go} style={{ ...btn(T), marginTop: 12, width: "100%" }}>{ticket > 0 ? `Register & charge ${money(ticket)}` : "Register"}</button>
      {ticket > 0 && <p style={tiny(T)}>The {money(ticket)} ticket is recorded as a payment automatically.</p>}
    </>
  );
}

function EventEdit({ T, init, onSave, onCancel }) {
  const [e, setE] = useState(init);
  const set = (k, v) => setE({ ...e, [k]: v });
  return (
    <Page T={T} title={init.name ? `Edit ${init.name}` : "New event"} sub="Set the details, capacity, and ticket price." back={onCancel}>
      <Panel T={T} title="Event details">
        <Field T={T} label="Event name" value={e.name} onChange={(v) => set("name", v)} placeholder="e.g. Galveston 1900 Storm Lecture" />
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Date" value={e.date} onChange={(v) => set("date", v)} type="date" />
          <Field T={T} label="Time" value={e.time} onChange={(v) => set("time", v)} placeholder="e.g. 6:30 PM" />
        </div>
        <div style={{ marginTop: 12 }}><Field T={T} label="Location" value={e.location} onChange={(v) => set("location", v)} placeholder="e.g. Dickinson Library, Room A" /></div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Capacity (0 = unlimited)" value={String(e.capacity)} onChange={(v) => set("capacity", parseInt(v, 10) || 0)} type="number" />
          <Field T={T} label="Ticket price ($, 0 = free)" value={String(e.ticket)} onChange={(v) => set("ticket", Number(v) || 0)} type="number" />
        </div>
        {Number(e.ticket) > 0 && (
          <div style={{ marginTop: 12, padding: "12px 14px", background: T.surfaceAlt, border: `1px solid ${Number(e.ticket) > 75 && (e.fmvPerTicket === undefined || e.fmvPerTicket === "") ? T.orange : T.border}`, borderRadius: T.radiusMd }}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: "0 0 220px" }}><Field T={T} label="Value of what each attendee receives ($)" value={e.fmvPerTicket === undefined ? "" : String(e.fmvPerTicket)} onChange={(v) => set("fmvPerTicket", v.replace(/[^0-9.]/g, ""))} placeholder="e.g. 40" /></div>
              <div style={{ flex: "1 1 220px" }}><Field T={T} label="What that is (optional)" value={e.fmvDesc || ""} onChange={(v) => set("fmvDesc", v)} placeholder="e.g. dinner and wine" /></div>
            </div>
            <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0", lineHeight: 1.5 }}>
              {e.fmvPerTicket !== undefined && e.fmvPerTicket !== ""
                ? `Deductible portion per ticket: ${money(Math.max(0, Number(e.ticket) - (Number(e.fmvPerTicket) || 0)))}. Ticket receipts will state this.`
                : "For a fundraiser, enter the value of the meal, drinks, or other benefits. Enter 0 if attendees receive nothing of value (the whole ticket is a gift). For a plain admission ticket, leave it blank."}
              {Number(e.ticket) > 75 ? " Tickets over $75 that are partly a gift require a written disclosure to the buyer — print each attendee’s receipt from the registration list." : ""}
            </p>
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Notes</label>
          <textarea value={e.notes} onChange={(ev) => set("notes", ev.target.value)} rows={3} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => onSave(e)} disabled={!e.name.trim()} style={{ ...btn(T), opacity: e.name.trim() ? 1 : 0.5 }}>Save event</button>
        </div>
      </Panel>
    </Page>
  );
}

// ════ LETTERS (mail-merge templates: build, edit, delete, generate, print) ════
function Letters({ T, contacts, donations, templates, setTemplates, logo, setLogo, orgInfo, levels, letterheads, setLetterheads, intent, clearIntent, goLabels, goEnvelopes, goBatchEmail }) {
  const mergeOpts = { orgInfo, levels: (levels && levels.length ? levels : LEVELS), contacts };
  const [view, setView] = useState("list");     // list | edit | generate
  const [tab, setTab] = useState("letters");    // letters | invoices | headers
  const [editing, setEditing] = useState(null);  // template being edited
  const [genFor, setGenFor] = useState(null);    // template being generated
  const [genGroup, setGenGroup] = useState(null); // pre-selected recipient group (from an intent)
  const [genContact, setGenContact] = useState(null); // pre-selected contact (from a contact-detail "Letter" jump)
  // When arriving with a renewal intent, jump straight to Generate with a
  // renewal-ish template pre-picked and the lapsing group selected.
  React.useEffect(() => {
    if (intent && intent.group) {
      const renewalTpl = (templates || []).find((t) => /renew/i.test(t.name)) || (templates || []).find((t) => t.kind !== "invoice") || (templates || [])[0];
      if (renewalTpl) { setGenFor(renewalTpl); setGenGroup(intent.group); setView("generate"); }
      if (clearIntent) clearIntent();
    }
    // eslint-disable-next-line
    if (intent && intent.contactId) {
      setGenContact(intent.contactId);
      clearIntent && clearIntent();
    }
  }, [intent]);
  const heads = letterheads || [];
  const defaultHead = heads.find((h) => h.isDefault) || heads[0] || null;
  // resolve which letterhead a template should use (its assigned one, else the default)
  const headFor = (tpl) => heads.find((h) => h.id === (tpl && tpl.headerId)) || defaultHead;
  // render a template's letterhead to print HTML
  const headerHTMLFor = (tpl) => renderLetterhead(headFor(tpl), orgInfo, logo);
  const onLogoFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!/^image\//.test(f.type)) { appAlert("Please choose an image file (PNG, JPG, etc.)."); return; }
    if (f.size > 2 * 1024 * 1024) { appAlert("That image is over 2 MB. Please use a smaller logo."); return; }
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result));
    reader.readAsDataURL(f);
  };

  // Batch year-end giving statements: one per donor, summarizing a chosen year's gifts.
  // window.prompt is unreliable in packaged Electron, so year selection is an in-app modal.
  const [stmtYearDlg, setStmtYearDlg] = React.useState(null); // { years, value }
  const yearEndStatements = () => {
    const ds = donations || [];
    const now = new Date();
    const defaultYear = now.getMonth() <= 2 ? now.getFullYear() - 1 : now.getFullYear();
    const yearsWithGifts = [...new Set(ds.map((d) => { const iso = toISODate(d.date); return iso ? Number(iso.slice(0, 4)) : null; }).filter(Boolean))].sort((a, b) => b - a);
    const promptDefault = yearsWithGifts.includes(defaultYear) ? defaultYear : (yearsWithGifts[0] || defaultYear);
    setStmtYearDlg({ years: yearsWithGifts, value: String(promptDefault) });
  };
  const runYearEndStatements = (yearStr) => {
    setStmtYearDlg(null);
    const ds = donations || [];
    const year = parseInt(yearStr, 10);
    if (!year || year < 1900 || year > 2200) { appAlert("Please enter a valid four-digit year."); return; }
    const byDonor = {};
    ds.forEach((d) => {
      const iso = toISODate(d.date);
      if (iso && Number(iso.slice(0, 4)) !== year) return;
      if (!iso && d.date) return; // yearless legacy date — year unknowable; excluded (fix-up tool in Settings → Import & Export reports these)
      (byDonor[d.contact] = byDonor[d.contact] || []).push(d);
    });
    const donors = Object.entries(byDonor);
    if (donors.length === 0) { appAlert(`No donations recorded for ${year}.`); return; }
    const body = donors.map(([name, gifts]) => {
      const total = gifts.reduce((a, g) => a + g.amount, 0);
      const rows = gifts.map((g) => `<tr><td>${fmtAnyDate(g.date)}</td><td>${escHtml(g.fund)} fund</td><td style="font-family:monospace;color:#64748b">${g.receiptNo ? "#" + escHtml(g.receiptNo) : ""}</td><td style="text-align:right">${money(g.amount)}</td></tr>`).join("");
      return `<div style="page-break-after:always">
        ${renderLetterhead(defaultHead, orgInfo, logo)}
        <h1>${year} Giving Statement</h1>
        <div class="sub">${(orgInfo && orgInfo.name) || ""} · prepared ${new Date().toLocaleDateString()}</div>
        <p style="font-size:14px;line-height:1.7">Dear ${name},</p>
        <p style="font-size:14px;line-height:1.7">Thank you for your generous support during ${year}. For your tax records, here is a summary of your contributions:</p>
        <table><thead><tr><th>Date</th><th>Fund</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="row tot"><span>Total ${year} giving</span><span>${money(total)}</span></div>
        <p style="font-size:13px;line-height:1.7;margin-top:16px">No goods or services were provided in exchange for these contributions. ${(orgInfo && orgInfo.name) || "The organization"} is a 501(c)(3) tax-exempt organization; please retain this statement for your records.</p>
        <p style="font-size:14px;line-height:1.7;margin-top:20px">With gratitude,<br>${(orgInfo && orgInfo.name) || ""}</p>
      </div>`;
    }).join("");
    printHTML(`${year} Giving Statements`, body);
  };

  const removeTemplate = (id) => { appConfirm("Delete this template? This cannot be undone.").then((ok) => { if (ok) setTemplates(templates.filter((t) => t.id !== id)); }); };
  // Copy everything about a template — name, kind, header, body, floating
  // images/QR codes and all, since those live inside body as saved text — under
  // a new id, so it appears as its own separate entry right away, ready to
  // rename or tweak without touching the original.
  const duplicateTemplate = (t) => {
    const copy = { ...t, id: "lt" + Date.now() + Math.random().toString(36).slice(2, 5), name: t.name + " (Copy)" };
    setTemplates((ts) => [...ts, copy]);
  };
  const saveTemplate = (tpl) => { setTemplates((ts) => ts.some((t) => t.id === tpl.id) ? ts.map((t) => t.id === tpl.id ? tpl : t) : [...ts, tpl]); setEditing(null); setView("list"); };
  const newTemplate = (kind) => { setTab(kind === "invoice" ? "invoices" : "letters"); setEditing({ id: "lt" + Date.now(), name: kind === "invoice" ? "New invoice" : "New letter", kind, headerId: (defaultHead && defaultHead.id) || "", body: kind === "invoice" ? "INVOICE\n\nDate: {today}\n\n{full_name}\n{full_address}\n\nAmount due: {amount_due}\n\nThank you." : "Dear {first_name},\n\n\n\n" + ((orgInfo && orgInfo.name) || "") }); setView("edit"); };

  if (view === "edit" && editing) return <LetterEditor T={T} initial={editing} mergeOpts={mergeOpts} headers={heads} headerHTMLFor={headerHTMLFor} onSave={saveTemplate} onCancel={() => { setEditing(null); setView("list"); }} />;
  if (view === "generate" && genFor) return <LetterGenerate T={T} template={genFor} mergeOpts={mergeOpts} contacts={contacts} initialGroup={genGroup} initialContactId={genContact} headerHTML={headerHTMLFor(genFor)} orgName={(orgInfo && orgInfo.name) || ""} onBack={() => { setGenFor(null); setGenGroup(null); setView("list"); }} goLabels={goLabels} goEnvelopes={goEnvelopes} goBatchEmail={goBatchEmail} />;

  const letters = templates.filter((t) => (t.kind || "letter") !== "invoice");
  const invoices = templates.filter((t) => t.kind === "invoice");
  const card = (t) => (
    <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 8, background: T.surface }}>
      <span style={{ fontSize: 20 }}>{t.kind === "invoice" ? "🧾" : "📝"}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{t.name}</div>
        <div style={{ fontSize: 12, color: T.textMuted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{(t.body || "").replace(/\n+/g, " ").slice(0, 70)}…</div>
      </div>
      <button onClick={() => { setGenFor(t); setView("generate"); }} style={btn(T, "primary", "sm")}>Generate</button>
      <button onClick={() => { setEditing(t); setView("edit"); }} style={btn(T, "secondary", "sm")}>Edit</button>
      <button onClick={() => duplicateTemplate(t)} style={linkBtn(T)}>Duplicate</button>
      <button onClick={() => removeTemplate(t.id)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
    </div>
  );

  return (
    <Page T={T} title="Letters" help={HELP.letters} sub="Build mail-merge letters and membership invoices. Click fields to drop in contact information, then generate and print for one person or a whole group."
      action={<>{goBatchEmail && <button onClick={goBatchEmail} style={btn(T, "secondary")}>Batch email</button>}<button onClick={yearEndStatements} style={btn(T, "secondary")}>Year-end statements</button><button onClick={() => newTemplate("invoice")} style={btn(T, "secondary")}>+ Invoice</button><button onClick={() => newTemplate("letter")} style={btn(T)}>+ Letter</button></>}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <button onClick={() => setTab("letters")} style={btn(T, tab === "letters" ? "primary" : "secondary")}>Letter templates ({letters.length})</button>
        <button onClick={() => setTab("invoices")} style={btn(T, tab === "invoices" ? "primary" : "secondary")}>Invoice templates ({invoices.length})</button>
        <button onClick={() => setTab("headers")} style={btn(T, tab === "headers" ? "primary" : "secondary")}>Headers ({heads.length})</button>
      </div>
      {tab === "letters" && (
        <Panel T={T} title="Letter templates">
          {letters.length === 0 ? <div style={{ fontSize: 13.5, color: T.textMuted, padding: "8px 0" }}>No letter templates yet. Use “+ Letter” above to add one.</div> : letters.map(card)}
        </Panel>
      )}
      {stmtYearDlg && (
        <div onClick={() => setStmtYearDlg(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 24px rgba(0,0,0,.4)", padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Year-end giving statements</div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px" }}>One statement per donor, listing every gift in the chosen year.{stmtYearDlg.years.length ? ` Years with donations: ${stmtYearDlg.years.join(", ")}.` : ""}</p>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Statement year</label>
            {stmtYearDlg.years.length > 0 ? (
              <select autoFocus value={stmtYearDlg.value} onChange={(e) => setStmtYearDlg((d) => ({ ...d, value: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", marginBottom: 16 }}>
                {stmtYearDlg.years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
              </select>
            ) : (
              <input autoFocus type="number" value={stmtYearDlg.value} onChange={(e) => setStmtYearDlg((d) => ({ ...d, value: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") runYearEndStatements(stmtYearDlg.value); if (e.key === "Escape") setStmtYearDlg(null); }}
                style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", marginBottom: 16 }} />
            )}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setStmtYearDlg(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={() => runYearEndStatements(stmtYearDlg.value)} style={btn(T)}>Generate statements</button>
            </div>
          </div>
        </div>
      )}
      {tab === "invoices" && (
        <Panel T={T} title="Invoice templates">
          {invoices.length === 0 ? <div style={{ fontSize: 13.5, color: T.textMuted, padding: "8px 0" }}>No invoice templates yet. Use “+ Invoice” above to add one for membership dues.</div> : invoices.map(card)}
        </Panel>
      )}
      {tab === "headers" && (
        <LetterheadManager T={T} heads={heads} setLetterheads={setLetterheads} orgInfo={orgInfo} logo={logo} setLogo={setLogo} onLogoFile={onLogoFile} />
      )}
      {tab !== "headers" && <p style={tiny(T)}>Templates are shared with the per-contact letter tool and Settings. Deleting a template here removes it everywhere.</p>}
    </Page>
  );
}

// ── manage composable letterheads: logo + which org lines, alignment, default ──
function LetterheadManager({ T, heads, setLetterheads, orgInfo, logo, setLogo, onLogoFile }) {
  // Settings renders this panel too and doesn't pass a handler, so fall back to
  // a local one rather than silently rendering a dead "Upload logo" button.
  const handleLogoFile = onLogoFile || ((e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!/^image\//.test(f.type)) { appAlert("Please choose an image file (PNG, JPG, etc.)."); return; }
    if (f.size > 2 * 1024 * 1024) { appAlert("That image is over 2 MB. Please use a smaller logo."); return; }
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result));
    reader.readAsDataURL(f);
  });
  const update = (id, patch) => setLetterheads(heads.map((h) => h.id === id ? { ...h, ...patch } : h));
  const addHead = () => setLetterheads([...heads, { id: "lh" + Date.now(), name: "New letterhead", isDefault: heads.length === 0, logoAlign: "center", showName: true, showAddress: true, showContact: true, showSocial: false, showTagline: false, rule: true }]);
  const removeHead = (id) => {
    const h = heads.find((x) => x.id === id);
    appConfirm(`Delete the "${h.name}" letterhead?`).then((ok) => {
      if (!ok) return;
      let next = heads.filter((x) => x.id !== id);
      if (h.isDefault && next.length) next = next.map((x, i) => i === 0 ? { ...x, isDefault: true } : x);
      setLetterheads(next);
    });
  };
  const makeDefault = (id) => setLetterheads(heads.map((h) => ({ ...h, isDefault: h.id === id })));
  return (
    <>
      <Panel T={T} title="Shared logo">
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>One logo is shared across all letterheads; each letterhead controls whether and how it's aligned. PNG or JPG, up to 2 MB.</p>
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          {logo ? (
            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 10, background: "#fff", minWidth: 120, textAlign: "center" }}><img src={logo} alt="logo preview" style={{ maxHeight: 70, maxWidth: 220, objectFit: "contain" }} /></div>
          ) : <div style={{ border: `1px dashed ${T.borderMid}`, borderRadius: T.radiusMd, padding: "22px 28px", color: T.textDim, fontSize: 13 }}>No logo set</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label style={{ ...btn(T, "secondary"), display: "inline-block", textAlign: "center" }}>{logo ? "Replace logo" : "Upload logo"}<input type="file" accept="image/*" onChange={handleLogoFile} style={{ display: "none" }} /></label>
            {logo && <button onClick={() => { appConfirm("Remove the logo?").then((ok) => { if (ok) setLogo(""); }); }} style={{ ...btn(T, "secondary"), color: T.red }}>Remove logo</button>}
          </div>
        </div>
      </Panel>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "4px 0 10px" }}>
        <div style={{ fontSize: 13, color: T.textMuted }}>Compose one or more letterheads. The default is used by any template that doesn't pick its own.</div>
        <button onClick={addHead} style={btn(T)}>+ New letterhead</button>
      </div>
      {(!orgInfo || !orgInfo.addr1) && <p style={{ ...tiny(T), color: T.orange }}>Tip: fill in your organization's address and contact info under Settings → Organization so letterheads have something to show.</p>}
      {heads.map((h) => (
        <Panel T={T} key={h.id}>
          <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            <div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
                <input value={h.name} onChange={(e) => update(h.id, { name: e.target.value })} style={{ flex: 1, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14, fontWeight: 700, color: T.text, outline: "none" }} />
                {h.isDefault ? <Badge T={T} tone={T.accent}>default</Badge> : <button onClick={() => makeDefault(h.id)} style={btn(T, "secondary", "sm")}>Make default</button>}
              </div>
              <label style={lblS(T)}>Logo alignment</label>
              <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
                {["left", "center", "right"].map((a) => <button key={a} onClick={() => update(h.id, { logoAlign: a })} style={btn(T, h.logoAlign === a ? "primary" : "secondary", "sm")}>{a[0].toUpperCase() + a.slice(1)}</button>)}
              </div>
              <label style={lblS(T)}>Show on this letterhead</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={h.showName !== false} onChange={(e) => update(h.id, { showName: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Organization name</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={!!h.showTagline} onChange={(e) => update(h.id, { showTagline: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Tagline</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={!!h.showAddress} onChange={(e) => update(h.id, { showAddress: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Address</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={!!h.showContact} onChange={(e) => update(h.id, { showContact: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Phone / email / website</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={!!h.showSocial} onChange={(e) => update(h.id, { showSocial: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Social media</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={h.rule !== false} onChange={(e) => update(h.id, { rule: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Divider line under header</label>
              </div>
              {heads.length > 1 && <button onClick={() => removeHead(h.id)} style={{ ...btn(T, "secondary", "sm"), color: T.red, marginTop: 14 }}>Delete letterhead</button>}
            </div>
            <div>
              <label style={lblS(T)}>Preview</label>
              <div style={{ background: "#fff", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 18, marginTop: 4 }}>
                <div dangerouslySetInnerHTML={{ __html: `<style>.lh{margin-bottom:0;padding-bottom:12px;border-bottom:2px solid #0f172a;}.lh-name{font-size:18px;font-weight:800;margin:0;color:#0f172a;}.lh-line{font-size:11.5px;color:#475569;margin:2px 0 0;}.lh img{max-height:64px;max-width:240px;object-fit:contain;display:inline-block;}</style>${renderLetterhead(h, orgInfo, logo) || '<div style="color:#94a3b8;font-size:13px">Nothing selected to show</div>'}` }} />
              </div>
            </div>
          </div>
        </Panel>
      ))}
    </>
  );
}

// ── template editor with clickable merge-field insertion, live preview, and page count ──
function LetterTplEditor({ T, template, mergeOpts, headers, headerHTMLFor, onSave, onCancel }) {
  const [t, setT] = useState(template);
  const taRef = React.useRef(null);
  const previewRef = React.useRef(null);
  const [pages, setPages] = useState(1);
  const set = (k, v) => setT({ ...t, [k]: v });
  const heads = headers || [];
  // a representative contact so the preview shows realistic merged text
  const sampleContact = { first: "Jane", last: "Sample", org: "", email: "jane@example.com", cell: "(409) 555-0142", addr1: "123 Main St", addr2: "", city: "Galveston", state: "TX", zip: "77550", level: "Patron", status: "active", renews: "2027-03-14", joined: "2014-03-12" };
  const headerHTML = headerHTMLFor ? headerHTMLFor(t) : "";
  // Debounce the preview source: re-merging and re-parsing the whole body on
  // EVERY keystroke lagged badly once bodies carry embedded images. The preview
  // refreshes about a third of a second after you pause typing.
  const [previewSrc, setPreviewSrc] = useState(template.body || "");
  React.useEffect(() => { const h = setTimeout(() => setPreviewSrc(t.body || ""), 350); return () => clearTimeout(h); }, [t.body]);
  const previewBody = mergeLetter(previewSrc, sampleContact, mergeOpts);
  // US Letter at 96dpi ≈ 816×1056px; printable height with ~0.5in margins ≈ 960px
  const PAGE_H = 960;
  React.useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const h = el.scrollHeight;
    setPages(Math.max(1, Math.ceil(h / PAGE_H)));
  }, [t.body, t.headerId, headerHTML]);
  // insert {key} at the cursor position in the body textarea
  const insertField = (key) => {
    const ta = taRef.current;
    const token = `{${key}}`;
    if (!ta) { set("body", (t.body || "") + token); return; }
    const start = ta.selectionStart ?? (t.body || "").length;
    const end = ta.selectionEnd ?? start;
    const next = (t.body || "").slice(0, start) + token + (t.body || "").slice(end);
    set("body", next);
    requestAnimationFrame(() => { ta.focus(); const pos = start + token.length; ta.setSelectionRange(pos, pos); });
  };
  return (
    <Page T={T} title={template.name ? `Edit ${template.name}` : "New template"} sub="Edit on the left, see a live preview on the right. Click a field to insert it where your cursor is." back={onCancel}>
      <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div>
          <Panel T={T} title="Template">
            <div style={{ display: "flex", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
              <Field T={T} label="Template name" value={t.name} onChange={(v) => set("name", v)} placeholder="e.g. Renewal reminder" />
              <Select T={T} label="Type" value={t.kind || "letter"} onChange={(v) => set("kind", v)} options={[{ value: "letter", label: "Letter" }, { value: "invoice", label: "Invoice" }]} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <Select T={T} label="Letterhead" value={t.headerId || (heads.find((h) => h.isDefault) || {}).id || ""}
                onChange={(v) => set("headerId", v)}
                options={heads.map((h) => ({ value: h.id, label: h.name + (h.isDefault ? " (default)" : "") }))} />
            </div>
            <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Body</label>
            <textarea ref={taRef} value={t.body} onChange={(e) => set("body", e.target.value)} rows={14}
              style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {LETTER_FIELDS.map((f) => (
                <button key={f.key} onClick={() => insertField(f.key)} title={`{${f.key}}`}
                  style={{ border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.text, borderRadius: T.radiusSm, padding: "5px 9px", fontSize: 12, cursor: "pointer" }}>{f.label}</button>
              ))}
            </div>
            <p style={tiny(T)}>Click a field to insert a merge tag like {"{first_name}"}. Unknown tags stay visible so typos are easy to spot.</p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
              <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={() => onSave(t)} disabled={!t.name.trim()} style={{ ...btn(T), opacity: t.name.trim() ? 1 : 0.5 }}>Save template</button>
            </div>
          </Panel>
        </div>
        <div>
          <Panel T={T} title={<span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}><span>Live preview</span><Badge T={T} tone={pages > 1 ? T.orange : T.green}>{pages} page{pages === 1 ? "" : "s"}</Badge></span>}>
            <p style={{ fontSize: 11.5, color: T.textMuted, margin: "0 0 10px" }}>Filled in with a sample contact. The page count is an estimate based on this content.</p>
            <div style={{ maxHeight: "62vh", overflow: "auto", background: "#e2e8f0", padding: 16, borderRadius: T.radiusMd }}>
              <div ref={previewRef} style={{ width: 612, minHeight: PAGE_H, margin: "0 auto", background: "#fff", color: "#0f172a", boxShadow: "0 1px 4px rgba(0,0,0,.15)", padding: "48px 54px", boxSizing: "border-box" }}>
                <div dangerouslySetInnerHTML={{ __html: `<style>
                  .lh{margin-bottom:22px;padding-bottom:14px;border-bottom:2px solid #0f172a;}
                  .lh-name{font-size:20px;font-weight:800;margin:0;} .lh-line{font-size:12px;color:#475569;margin:2px 0 0;}
                  .lh img{max-height:80px;max-width:300px;object-fit:contain;display:inline-block;}
                </style>${headerHTML}${letterBodyHTML(previewBody)}` }} />
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </Page>
  );
}

// ── generate a template for one contact or a batch, preview + print ──
// ── Progress dialog shown while Mail Merge sends ──
// ── Batch Email: compose and send a plain email to a group of contacts ──
// ── Batch Email: compose one message for a group, then hand each copy to the
// computer's own default email program one at a time (same mechanism as
// Letters' "Email one at a time" — see EmailStepper below). Hestia never sends
// anything itself; this only prepares messages and opens them for you to send.
function BatchEmail({ T, contacts, orgInfo, intent, clearIntent, onBack }) {
  const [subject, setSubject] = useState((intent && intent.subject) || "");
  const [body, setBody] = useState((intent && intent.body) || "");
  const [presetIds, setPresetIds] = useState((intent && intent.ids) || null);
  const [presetLabel, setPresetLabel] = useState((intent && intent.label) || "");
  const [group, setGroup] = useState(intent && intent.ids ? "custom" : "all");
  const [step, setStep] = useState(null); // set to start the one-at-a-time stepper
  // Consume the intent once on arrival so a later visit without one doesn't reuse stale data.
  React.useEffect(() => {
    if (intent && intent.ids) {
      setPresetIds(intent.ids); setPresetLabel(intent.label || ""); setGroup("custom");
      if (intent.subject) setSubject(intent.subject);
      if (intent.body) setBody(intent.body);
      clearIntent && clearIntent();
    }
  }, [intent]);
  const groups = [
    ...(presetIds ? [{ value: "custom", label: presetLabel || `This list (${presetIds.length})` }] : []),
    { value: "all", label: "All with email" },
    { value: "members", label: "Members" },
    { value: "donors", label: "Donors" },
    { value: "volunteers", label: "Volunteers" },
    { value: "active", label: "Active members" },
  ];
  const recipients = useMemo(() => {
    if (group === "custom" && presetIds) {
      const idSet = new Set(presetIds);
      return contacts.filter((c) => idSet.has(c.id) && c.email && !c.emailOptOut && !c.deceased).sort(byLastName);
    }
    let list = contacts.filter((c) => c.email && !c.emailOptOut && !c.deceased);
    if (group === "members") list = list.filter((c) => c.level);
    else if (group === "donors") list = list.filter((c) => (c.tags || []).includes("Donor"));
    else if (group === "volunteers") list = list.filter((c) => (c.tags || []).includes("Volunteer"));
    else if (group === "active") list = list.filter((c) => c.level && (c.status === "active" || c.status === "lifetime"));
    return list.sort(byLastName);
  }, [contacts, group, presetIds]);

  return (
    <Page T={T} title="Batch Email" help={HELP.email} sub="Compose a message once, then open it in your email program for a batch of recipients at a time." back={onBack}>
      {step && <EmailStepper T={T} recipients={recipients} contacts={contacts} template={{ name: subject || "Message", body }} orgInfo={orgInfo} step={step} setStep={setStep} onClose={() => setStep(null)} />}
      <div className="two-col" style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 400px", minWidth: 0 }}>
          <Panel T={T} title="Compose">
            <div style={{ marginBottom: 12 }}>
              <Select T={T} label="Send to" value={group} onChange={setGroup} options={groups} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <Field T={T} label="Subject" value={subject} onChange={setSubject} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Message</label>
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} placeholder="Write your message here. Use {first_name}, {full_name}, or {org_name} for simple merge fields." style={{ width: "100%", border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 14px", fontSize: 14, color: T.text, resize: "vertical", fontFamily: T.fontBody, lineHeight: 1.6, boxSizing: "border-box" }} />
            </div>
            <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 14px" }}>This hands each message to your computer's own email program, plain text, a batch at a time — you review and press send yourself over there.</p>
            <button onClick={() => setStep({ start: 0, batchSize: 10, subject, opened: new Set() })} disabled={!subject.trim() || !body.trim() || !recipients.length} style={{ ...btn(T), opacity: subject.trim() && body.trim() && recipients.length ? 1 : 0.5 }}>Start — {recipients.length} recipient{recipients.length === 1 ? "" : "s"}</button>
          </Panel>
        </div>
        <div style={{ flex: "0 0 260px", minWidth: 220 }}>
          <Panel T={T} title={"Recipients (" + recipients.length + ")"}>
            {recipients.slice(0, 20).map((c) => (
              <div key={c.id} style={{ padding: "5px 0", borderBottom: "1px solid " + T.border, fontSize: 12.5 }}>
                <div style={{ fontWeight: 600 }}>{fullName(c)}</div>
                <div style={{ color: T.textMuted, fontSize: 11.5 }}>{c.email}</div>
              </div>
            ))}
            {recipients.length > 20 && <p style={{ fontSize: 12, color: T.textMuted, margin: "8px 0 0" }}>… and {recipients.length - 20} more</p>}
            {recipients.length === 0 && <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No contacts with email in this group.</p>}
          </Panel>
        </div>
      </div>
    </Page>
  );
}

// ── Email one at a time: opens each recipient's message in the computer's own
// email program (Outlook, Mail, Thunderbird, whatever is set as default) via
// mailto:, instead of Hestia sending it directly through its own SMTP config.
// Plain text only — no letterhead, no attachments, that's a mailto: limitation,
// not something this can work around. Progress is session-only.
// ── Email in batches: opens a handful of messages in the computer's own email
// program (Outlook, Mail, Thunderbird, etc.) at once via mailto:, instead of
// Hestia sending anything itself. You go send each one over there, then come
// back and open the next batch — repeat until done. Batch size is capped at 20:
// beyond that, mail clients and Windows itself start dropping or mishandling
// windows opened that fast, which looks like the app is broken rather than
// working. Progress is session-only — closing this resets where you were.
function EmailStepper({ T, recipients, contacts, template, orgInfo, step, setStep, onClose }) {
  const hasApi = !!(typeof window !== "undefined" && window.api && window.api.openInClient);
  const total = recipients.length;
  const batchSize = step.batchSize || 10;
  const start = Math.min(step.start || 0, Math.max(total - 1, 0));
  const batch = recipients.slice(start, start + batchSize);
  const [opening, setOpening] = useState(false);
  const [err, setErr] = useState(null);
  if (!batch.length) return null;

  const MAILTO_SAFE = 1800, MAILTO_LIMIT = 2000;
  // Build every message in this batch up front so length warnings show BEFORE
  // opening anything, not discovered one at a time.
  const built = batch.map((c) => {
    // Strip any floating images (QR codes, embedded photos) BEFORE merging —
    // these are stored as a hidden <div data-floating-imgs>[JSON with base64
    // image data]</div> appended to the template body for the print layout.
    // A plain-text email can't show a positioned image anyway, and without
    // this the raw JSON (including the full base64 image) leaks straight into
    // the email body as unreadable text.
    const { html: bodyNoImages } = extractFloatingImgs(template.body);
    const mergedRaw = mergeLetter(bodyNoImages, c, { orgInfo: { name: orgInfo.name }, levels: LEVELS, contacts });
    const plainBody = letterBodyPlainText(mergedRaw);
    const mailtoLen = `mailto:${encodeURIComponent(c.email || "")}?subject=${encodeURIComponent(step.subject || "")}&body=${encodeURIComponent(plainBody)}`.length;
    const lenTone = mailtoLen > MAILTO_LIMIT ? "bad" : mailtoLen > MAILTO_SAFE ? "warn" : "ok";
    return { c, plainBody, mailtoLen, lenTone };
  });
  const anyBad = built.some((b) => b.lenTone === "bad");
  const anyWarn = built.some((b) => b.lenTone === "warn");
  const batchOpened = batch.every((c) => step.opened.has(c.id));
  const isLastBatch = start + batchSize >= total;

  const setBatchSize = (n) => setStep((s) => ({ ...s, batchSize: n }));
  const nextBatch = () => setStep((s) => ({ ...s, start: Math.min(total - 1, (s.start || 0) + (s.batchSize || 10)) }));
  const prevBatch = () => setStep((s) => ({ ...s, start: Math.max(0, (s.start || 0) - (s.batchSize || 10)) }));

  const openBatch = async () => {
    if (!hasApi) { setErr("Opening an email program requires the installed desktop app — this browser preview has no email client to hand off to."); return; }
    if (anyBad) {
      const ok = await appConfirm(`${built.filter((b) => b.lenTone === "bad").length} of these ${batch.length} messages are longer than the ~${MAILTO_LIMIT.toLocaleString()} characters Outlook and some other email programs reliably handle. Those may arrive cut off partway through.\n\nOpen the batch anyway?`);
      if (!ok) return;
    }
    setErr(null); setOpening(true);
    const opened = new Set(step.opened);
    try {
      // A small stagger between calls — opening this many windows in one
      // instant tick is exactly the kind of "too fast" that makes mail clients
      // drop or misplace some of them.
      for (const { c, plainBody } of built) {
        const r = await window.api.openInClient({ to: c.email, subject: step.subject, body: plainBody });
        if (r && r.ok) opened.add(c.id);
        else { setErr(`Opened ${opened.size - step.opened.size} of ${batch.length} before hitting an error: ${(r && r.error) || "unknown"}`); break; }
        await new Promise((res) => setTimeout(res, 250));
      }
    } finally {
      setStep((s) => ({ ...s, opened }));
      setOpening(false);
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 950, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 26, width: 560, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800 }}>Email in batches</div>
          <div style={{ fontSize: 12.5, color: T.textMuted }}>{step.opened.size} of {total} opened</div>
        </div>
        <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 16px", lineHeight: 1.5 }}>Opens this whole batch in your computer's own email program — plain text, no letterhead. Go send each one over there, then come back and open the next batch.</p>

        <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 220px", minWidth: 180 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Subject (used for everyone)</label>
            <input value={step.subject} onChange={(e) => setStep((s) => ({ ...s, subject: e.target.value }))} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
          </div>
          <div style={{ width: 120 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Batch size</label>
            <select value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none" }}>
              {[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n} at a time</option>)}
            </select>
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 6, fontWeight: 600 }}>
          This batch: {start + 1}–{start + batch.length} of {total}
        </div>
        <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, overflow: "hidden", marginBottom: 14, maxHeight: 260, overflowY: "auto" }}>
          {built.map(({ c, mailtoLen, lenTone }, idx) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 12px", background: idx % 2 ? T.surfaceAlt : "transparent", borderBottom: idx < built.length - 1 ? `1px solid ${T.border}` : "none" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{fullName(c)} {step.opened.has(c.id) && <span style={{ fontSize: 11, fontWeight: 600, color: T.green || "#16a34a", marginLeft: 6 }}>✓ opened</span>}</div>
                <div style={{ fontSize: 11.5, color: T.textMuted }}>{c.email}</div>
              </div>
              {lenTone !== "ok" && <span style={{ fontSize: 11, fontWeight: 700, color: lenTone === "bad" ? (T.red || "#dc2626") : (T.orange || "#c2410c"), flexShrink: 0 }} title={`${mailtoLen.toLocaleString()} characters`}>{lenTone === "bad" ? "too long" : "long"}</span>}
            </div>
          ))}
        </div>

        {(anyBad || anyWarn) && (
          <div style={{ marginTop: -8, marginBottom: 14, padding: "9px 12px", background: (anyBad ? (T.red || "#dc2626") : (T.orange || "#c2410c")) + "1a", border: `1px solid ${(anyBad ? (T.red || "#dc2626") : (T.orange || "#c2410c"))}55`, borderRadius: T.radiusSm, fontSize: 12, color: T.text, lineHeight: 1.5 }}>
            {anyBad
              ? "One or more of these messages are over the length most email programs allow — they may arrive cut off partway through."
              : "One or more of these messages are getting long. A few email programs (Outlook especially) may truncate past about 2,000 characters."}
          </div>
        )}
        {err && <div style={{ fontSize: 12.5, color: T.red, marginBottom: 12 }}>{err}</div>}

        <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={prevBatch} disabled={start === 0} style={{ ...btn(T, "secondary", "sm"), opacity: start === 0 ? 0.5 : 1 }}>◂ Previous batch</button>
            <button onClick={nextBatch} disabled={isLastBatch} style={{ ...btn(T, "secondary", "sm"), opacity: isLastBatch ? 0.5 : 1 }}>Next batch ▸</button>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={onClose} style={btn(T, "secondary", "sm")}>Close</button>
            <button onClick={openBatch} disabled={opening} style={btn(T)}>{opening ? "Opening…" : batchOpened ? `Re-open this batch (${batch.length})` : `Open this batch (${batch.length})`}</button>
          </div>
        </div>
      </div>
    </div>
  );
}


function LetterGenerate({ T, template, mergeOpts, contacts, initialGroup, initialContactId, headerHTML, orgName, onBack, goLabels, goEnvelopes, goBatchEmail }) {
  const cs = contacts || [];
  const lh = headerHTML || "";
  const orgInfoName = orgName || "our organization";
  const [scope, setScope] = useState(initialGroup ? "group" : "one"); // one | group
  const [contactId, setContactId] = useState(initialContactId || "");
  const [group, setGroup] = useState(initialGroup || "members_due");
  // Batch queue: type names, check them off, print the checked set in one run
  const [queue, setQueue] = useState([]); // [{id, checked}]
  const queueAdd = (id) => { if (!id) return; setQueue((prev) => prev.some((x) => x.id === id) ? prev : [...prev, { id, checked: true }]); };
  const queueToggle = (id) => setQueue((prev) => prev.map((x) => x.id === id ? { ...x, checked: !x.checked } : x));
  const queueRemove = (id) => setQueue((prev) => prev.filter((x) => x.id !== id));
  const [excludeNoAddr, setExcludeNoAddr] = useState(true); // skip contacts with no street address when printing a group
  // When two linked spouses are both in the group, send the household ONE
  // letter instead of two to the same address. On by default: a couple getting
  // duplicate mail is the more embarrassing and more expensive mistake.
  const [onePerHousehold, setOnePerHousehold] = useState(true);
  // Was a LOCAL check that only looked at addr1 — meaning a contact flagged
  // "bad address" (but with some addr1 text still on file) could still get
  // printed and mailed here, even though every other mailing surface
  // (Envelopes, Labels, Postcards) already excludes them via the shared
  // hasMailingAddress(). Fixed to use the same single choke point.
  const hasAddr = hasMailingAddress;
  const groups = [
    { id: "members_due", label: "Members with dues due", filter: (c) => c.level && !c.deceased && (c.status === "due" || c.status === "lapsed") },
    { id: "all_members", label: "All members", filter: (c) => !!c.level },
    { id: "lapsing", label: "Members lapsing within 30 days", filter: (c) => { const r = dayStart(c.renews); if (!r) return false; const t0 = new Date(); t0.setHours(0, 0, 0, 0); const in30 = new Date(t0.getTime() + 30 * 864e5); return r >= t0 && r <= in30; } },
    { id: "donors", label: "All donors", filter: (c) => (c.tags || []).includes("Donor") },
    { id: "all", label: "All contacts", filter: () => true },
  ];
  const selectedGroup = groups.find((g) => g.id === group) || groups[0];
  // everyone in the chosen group, before the address filter
  // Honor a contact's "No contact" preference here too, matching Envelopes and
  // Labels. Was omitted before, so a "No contact" person got letters/emails
  // despite the setting.
  const groupMatches = (scope === "one" ? cs.filter((c) => c.id === contactId) : scope === "queue" ? queue.filter((x) => x.checked).map((x) => cs.find((c) => c.id === x.id)).filter(Boolean) : cs.filter(selectedGroup.filter)).filter((c) => c.commPref !== "No contact");
  const noContactExcluded = scope === "group" ? cs.filter(selectedGroup.filter).filter((c) => c.commPref === "No contact").length : 0;
  // for a group, optionally drop anyone without a street address (single-contact prints are never filtered)
  const addrFiltered = scope === "group" && excludeNoAddr ? groupMatches.filter(hasAddr) : groupMatches;
  const recipients = scope === "group" && onePerHousehold ? dedupeHouseholds(addrFiltered) : addrFiltered;
  const excludedCount = scope === "group" && excludeNoAddr ? groupMatches.length - addrFiltered.length : 0;
  const householdMerged = scope === "group" && onePerHousehold ? addrFiltered.length - recipients.length : 0;
  // Of those excluded for lack of a mailing address, who can still be reached by email —
  // the exact "send these people an email instead" follow-up.
  const excludedWithEmail = (scope === "group" && excludeNoAddr)
    ? groupMatches.filter((c) => !hasAddr(c) && !!(c.email || "").trim())
    : [];
  // Everyone in the current group/queue/one selection who has an email — a
  // street address isn't relevant here, so this is computed from groupMatches
  // (before the mailing address filter), same population BatchEmail would use.
  const emailRecipients = groupMatches.filter((c) => !!(c.email || "").trim() && !c.emailOptOut && !c.deceased && c.commPref !== "No contact");
  // One-at-a-time email stepper: opens each message in the OS default mail app
  // (Outlook, Mail, Thunderbird, etc.) via mailto:, instead of sending through
  // Hestia's own SMTP config. Session-only progress — not persisted, so leaving
  // this page resets where you were.
  const [emailStep, setEmailStep] = useState(null); // { i, subject, opened: Set<id> }

  // Full recipient breakdown — surfaced BEFORE the user commits to Print or Mail
  // Merge, so they know exactly how many will go each way and who's being left out
  // and why. Uses the same filters the send/print paths use so the numbers match.
  const breakdown = useMemo(() => {
    if (scope !== "group") return null;
    const mailMergeable = recipients.filter((c) => c.email && !c.emailOptOut);
    const noEmail = recipients.filter((c) => !c.email);
    const optedOut = recipients.filter((c) => c.email && c.emailOptOut);
    return {
      total: recipients.length,
      groupTotal: groupMatches.length + noContactExcluded, // people the group filter picked, before ANY exclusion
      mailMergeable: mailMergeable.length,           // will go via Mail Merge
      noEmailWillPrint: noEmail.length,              // in recipients but no email → must be printed
      optedOut: optedOut.length,                     // have email but on do-not-mail-merge → must be printed
      noAddrSkipped: excludedCount,                  // no street address (only if the checkbox is on)
      noContactExcluded,                             // "No contact" preference — always excluded
    };
  }, [scope, recipients, groupMatches, excludedCount, noContactExcluded]);

  const docFor = (c) => letterDocHTML(template.body, c, mergeOpts, lh); // .letter-page breaks after itself
  const printList = (list) => {
    if (!list || list.length === 0) return;
    printHTML(template.name, list.map(docFor).join(""));
  };
  // "Print all" = a paper copy for everyone with a mailing address (email is
  // irrelevant here), sorted alphabetically so the stack matches the labels.
  const printAllMailable = recipients.filter(hasMailingAddress).slice().sort(byLastName);
  const printAll = () => printList(printAllMailable);

  return (
    <Page T={T} title={`Generate: ${template.name}`} sub="Choose one contact or a group. Each copy fills in that person's details, then prints or emails." back={onBack}
      action={<div style={{ display: "flex", gap: 8 }}>
        {goLabels && <button onClick={() => goLabels(printAllMailable.map((c) => c.id), `From letters: ${template.name} (${printAllMailable.length})`)} disabled={!printAllMailable.length} style={{ ...btn(T, "secondary"), opacity: printAllMailable.length ? 1 : 0.5 }}>Labels</button>}
        {goEnvelopes && <button onClick={() => goEnvelopes(printAllMailable.map((c) => c.id), `From letters: ${template.name} (${printAllMailable.length})`)} disabled={!printAllMailable.length} style={{ ...btn(T, "secondary"), opacity: printAllMailable.length ? 1 : 0.5 }}>Envelopes</button>}
        <button onClick={() => setEmailStep({ start: 0, batchSize: 10, subject: template.name, opened: new Set() })} disabled={!emailRecipients.length} title="Opens messages in your computer's default email program in batches, so you review and send each yourself" style={{ ...btn(T, "secondary"), opacity: emailRecipients.length ? 1 : 0.5 }}>Email in batches ({emailRecipients.length})</button>
        <button onClick={printAll} disabled={!printAllMailable.length} title="Print a letter for everyone with a mailing address, in alphabetical order" style={{ ...btn(T), opacity: printAllMailable.length ? 1 : 0.5 }}>Print {printAllMailable.length}{printAllMailable.length === 1 ? " letter" : " letters"}</button>
      </div>}>
      {emailStep && <EmailStepper T={T} recipients={emailRecipients} contacts={contacts} template={template} orgInfo={{ name: orgInfoName }} step={emailStep} setStep={setEmailStep} onClose={() => setEmailStep(null)} />}
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        {/* Who panel — fixed narrow width */}
        <div style={{ width: 260, flexShrink: 0 }}>
        <Panel T={T} title="Who">
          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            <button onClick={() => setScope("one")} style={{ ...btn(T, scope === "one" ? "primary" : "secondary", "sm"), flex: 1 }}>One contact</button>
            <button onClick={() => setScope("group")} style={{ ...btn(T, scope === "group" ? "primary" : "secondary", "sm"), flex: 1 }}>A group</button>
            <button onClick={() => setScope("queue")} style={{ ...btn(T, scope === "queue" ? "primary" : "secondary", "sm"), flex: 1 }}>A batch</button>
          </div>
          {scope === "one" ? (
            <>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Choose a contact</label>
              <MemberSearch T={T} contacts={cs} value={contactId} onPick={setContactId} />
            </>
          ) : scope === "queue" ? (
            <>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Add contacts to the batch</label>
              <MemberSearch T={T} contacts={cs.filter((c) => !queue.some((x) => x.id === c.id))} value="" onPick={queueAdd} />
              {queue.length === 0 ? (
                <p style={{ fontSize: 12.5, color: T.textDim, margin: "10px 0 0" }}>Type a name above and pick people — they collect here. Checked names print together in one batch.</p>
              ) : (
                <div style={{ marginTop: 12, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, overflow: "hidden" }}>
                  {queue.map((x) => { const qc = cs.find((c) => c.id === x.id); if (!qc) return null; return (
                    <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: `1px solid ${T.border}`, background: x.checked ? T.surface : T.surfaceAlt }}>
                      <input type="checkbox" checked={x.checked} onChange={() => queueToggle(x.id)} style={{ width: 16, height: 16, accentColor: T.accent, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: x.checked ? T.text : T.textDim }}>{fullName(qc)}</div>
                        <div style={{ fontSize: 11.5, color: T.textDim }}>{[qc.level, qc.addr1 ? null : "no street address"].filter(Boolean).join(" · ")}</div>
                      </div>
                      <button onClick={() => queueRemove(x.id)} style={{ ...linkBtn(T), color: T.red, fontSize: 11, flexShrink: 0 }}>Remove</button>
                    </div>
                  ); })}
                  <div style={{ padding: "7px 12px", fontSize: 12, color: T.textMuted }}>{queue.filter((x) => x.checked).length} of {queue.length} checked will print</div>
                </div>
              )}
            </>
          ) : (
            <>
              <Select T={T} label="Send to" value={group} onChange={setGroup} options={groups.map((g) => ({ value: g.id, label: g.label }))} />
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 13, color: T.text, cursor: "pointer" }}>
                <input type="checkbox" checked={excludeNoAddr} onChange={(e) => setExcludeNoAddr(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                Skip contacts with no street address
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: 13, color: T.text, cursor: "pointer" }}>
                <input type="checkbox" checked={onePerHousehold} onChange={(e) => setOnePerHousehold(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                One letter per household (couples get a single copy)
              </label>
              {householdMerged > 0 && <div style={{ fontSize: 11.5, color: T.textMuted, margin: "5px 0 0 25px" }}>{householdMerged} partner{householdMerged === 1 ? "" : "s"} merged into {householdMerged === 1 ? "their household\u2019s" : "their households\u2019"} letter. Use {"{household_name}"} in the template to address both.</div>}
              {breakdown && (
                <div style={{ marginTop: 12, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "11px 13px" }}>
                  <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>Who this reaches</div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
                    <span style={{ fontFamily: T.fontDisplay, fontSize: 24, fontWeight: 800, color: T.text }}>{breakdown.mailMergeable}</span>
                    <span style={{ fontSize: 13, color: T.textMuted }}>have an <strong style={{ color: T.text }}>email on file</strong> (not opted out) — usable with Email in batches</span>
                  </div>
                  {(breakdown.noEmailWillPrint > 0 || breakdown.optedOut > 0) && (
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
                      <span style={{ fontFamily: T.fontDisplay, fontSize: 24, fontWeight: 800, color: T.text }}>{breakdown.noEmailWillPrint + breakdown.optedOut}</span>
                      <span style={{ fontSize: 13, color: T.textMuted }}>need to be <strong style={{ color: T.text }}>printed</strong>{breakdown.optedOut > 0 ? ` (incl. ${breakdown.optedOut} excluded from email sends)` : ""}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, borderTop: `1px solid ${T.border}`, paddingTop: 8, marginTop: 8 }}>
                    <span style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700, color: T.text }}>{breakdown.total}</span>
                    <span style={{ fontSize: 12, color: T.textMuted }}>total in this send{breakdown.total !== breakdown.groupTotal ? ` · ${breakdown.groupTotal - breakdown.total} more matched the group but were excluded below` : ""}</span>
                  </div>
                  {(breakdown.noAddrSkipped > 0 || breakdown.noContactExcluded > 0) && (
                    <div style={{ marginTop: 8, fontSize: 12, color: T.orange, lineHeight: 1.55 }}>
                      Excluded: {[
                        breakdown.noAddrSkipped > 0 ? `${breakdown.noAddrSkipped} with no street address` : null,
                        breakdown.noContactExcluded > 0 ? `${breakdown.noContactExcluded} on "No contact" preference` : null,
                      ].filter(Boolean).join(" · ")}
                    </div>
                  )}
                  {excludedWithEmail.length > 0 && goBatchEmail && (
                    <div style={{ marginTop: 10, padding: "10px 12px", background: T.accentSoft, border: `1px solid ${T.accentBorder}`, borderRadius: T.radiusSm, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 12.5, color: T.text }}>{excludedWithEmail.length} of those excluded {excludedWithEmail.length === 1 ? "has" : "have"} an email on file.</span>
                      <button onClick={() => goBatchEmail(excludedWithEmail.map((c) => c.id), `Couldn't mail — ${selectedGroup.label} (${excludedWithEmail.length})`)} style={btn(T, "secondary", "sm")}>Email them instead</button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </Panel>
        </div>

        {/* Preview panel — fills remaining width */}
        <div style={{ flex: 1, minWidth: 0 }}>
        <Panel T={T} title="Preview">
          {recipients.length === 0 ? (
            <div style={{ fontSize: 13, color: T.textMuted, padding: "20px 0", textAlign: "center" }}>{scope === "one" ? "Pick a contact to preview." : scope === "queue" ? "Add and check at least one contact above." : "No one matches this group right now."}</div>
          ) : (
            <>
              {/* Render the merged letter as an actual page, not raw text */}
              <div style={{ background: "#cbd5e1", padding: 16, borderRadius: T.radiusMd, overflowY: "auto", maxHeight: "60vh" }}>
                <div style={{ width: 816, margin: "0 auto", zoom: 0.72, boxShadow: "0 1px 4px rgba(0,0,0,.15)", borderRadius: 4, overflow: "hidden" }}
                  dangerouslySetInnerHTML={{ __html: letterDocHTML(template.body, recipients[0], mergeOpts, lh) }} />
              </div>
              {scope !== "one" && recipients.length > 1 && <p style={tiny(T)}>Showing the first of {recipients.length}. Printing produces one per recipient, each on its own page.</p>}
            </>
          )}
        </Panel>
        </div>
      </div>
    </Page>
  );
}


// ── reusable letter editor: write a template, insert {fields}, see a live preview ──
// ── Full-page Word-style letter editor ──────────────────────────────────────
// Toolbar at top, A-letter page canvas below, live page-break markers + page
// numbers, draggable images/QR codes, merge-field palette in toolbar.
// Bodies stored as HTML. Legacy plain-text converted on load.
function LetterEditor({ T, initial, mergeOpts, onSave, onCancel, previewContact, headers, headerHTMLFor }) {
  const _mo = mergeOpts || { orgInfo: undefined, levels: LEVELS };
  const [name, setName] = React.useState(initial?.name || "");
  const [headerId, setHeaderId] = React.useState(initial?.headerId || (headers && headers.find((h) => h.isDefault) || {}).id || "");
  const [kind, setKind] = React.useState(initial?.kind || "letter");
  const edRef = React.useRef(null);
  const savedRange = React.useRef(null);
  const [rev, setRev] = React.useState(0);
  const [pages, setPages] = React.useState(1);
  const previewTimer = React.useRef(null);
  const [qrDialog, setQrDialog] = React.useState(null);
  const [linkDialog, setLinkDialog] = React.useState(null);
  const [fieldOpen, setFieldOpen] = React.useState(false);
  // Floating images: separately positioned on the page canvas, not in the text flow
  const [floatingImgs, setFloatingImgs] = React.useState([]); // [{id,src,x,y,w,h,isQr}]
  const [selFlt, setSelFlt] = React.useState(null); // id of selected floating image
  const dragRef = React.useRef(null); // {id, startX, startY, origX, origY}
  const resizeRef = React.useRef(null); // {id, startX, startY, origW, origH}
  const canvasRef = React.useRef(null); // the page canvas div
  // Inline images (in text flow, text wraps) — keep old machinery for inline inserts
  const [selImg, setSelImg] = React.useState(null);
  const selImgRef = React.useRef(null);
  const PAGE_H = 1056; // 11in at 96dpi — canvas is 1:1 with the printed sheet

  const schedulePreview = () => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => setRev((n) => n + 1), 350);
  };
  React.useEffect(() => () => { if (previewTimer.current) clearTimeout(previewTimer.current); }, []);

  const toHtml = (b) => {
    if (!b) return "";
    if (/<[a-zA-Z][^>]*>|<br\s*\/?>/i.test(b)) {
      let h = b.replace(/\n/g, "<br>");
      // Runs of <br> were how old bodies faked paragraph breaks. Two or more in
      // a row become a real paragraph so they space like everything else, and
      // trailing <br> before a block close (which added a phantom blank line)
      // is dropped.
      h = h.replace(/(?:\s*<br\s*\/?>\s*){2,}/gi, "</p><p>");
      h = h.replace(/(?:\s*<br\s*\/?>\s*)+(?=<\/(?:p|div|li)>)/gi, "");
      if (!/^\s*<(p|div|h[1-6]|ul|ol|blockquote)/i.test(h)) h = `<p>${h}</p>`;
      return h;
    }
    return b.split(/\n{2,}/).map((para) => `<p>${para.replace(/\n/g, "<br>")}</p>`).join("");
  };
  React.useEffect(() => {
    try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch { /* not supported — harmless */ }
    const { html, imgs } = extractFloatingImgs(initial?.body || "");
    if (edRef.current) edRef.current.innerHTML = toHtml(html);
    if (imgs.length) setFloatingImgs(migrateFloatingImgs(imgs));
    setRev((n) => n + 1);
    // eslint-disable-next-line
  }, []);

  // Page count is measured on the whole page wrapper (letterhead + body), since
  // the letterhead consumes page-1 space too. Re-measured on every settled edit.
  const pageWrapRef = React.useRef(null);
  const lhRef = React.useRef(null);
  const [lhH, setLhH] = React.useState(0);
  React.useEffect(() => {
    setLhH(lhRef.current ? lhRef.current.offsetHeight : 0);
  }, [rev, headerId]);
  React.useEffect(() => {
    const el = pageWrapRef.current || edRef.current;
    if (!el) return;
    // -4px tolerance: content that exactly fills a page shouldn't tip into the next.
    setPages(Math.max(1, Math.ceil((el.scrollHeight - 4) / PAGE_H)));
  }, [rev, headerId, lhH]);

  const saveSel = () => {
    const s = window.getSelection();
    if (s && s.rangeCount && edRef.current && edRef.current.contains(s.anchorNode))
      savedRange.current = s.getRangeAt(0).cloneRange();
  };
  const restoreSel = () => { const s = window.getSelection(); if (savedRange.current) { s.removeAllRanges(); s.addRange(savedRange.current); } };
  const focusEd = () => { edRef.current && edRef.current.focus(); restoreSel(); };
  const exec = (cmd, val) => { focusEd(); document.execCommand(cmd, false, val); saveSel(); schedulePreview(); };

  const insertHTMLAtCaret = (html) => {
    focusEd();
    try {
      const sel = window.getSelection();
      let range;
      if (sel && sel.rangeCount && edRef.current && edRef.current.contains(sel.anchorNode)) {
        range = sel.getRangeAt(0);
      } else if (edRef.current) {
        range = document.createRange();
        range.selectNodeContents(edRef.current);
        range.collapse(false);
      } else { return; }
      range.deleteContents();
      const tpl = document.createElement("template");
      tpl.innerHTML = html;
      const frag = tpl.content;
      const last = frag.lastChild;
      range.insertNode(frag);
      if (last && sel) {
        const r2 = document.createRange();
        r2.setStartAfter(last);
        r2.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r2);
      }
    } catch {
      try { document.execCommand("insertHTML", false, html); } catch { /* quiet */ }
    }
    saveSel();
    schedulePreview();
  };

  // (getHtml defined above with floating image serialization)
  const insertField = (key) => { insertHTMLAtCaret(`<span data-field="${key}" style="background:#dbeafe;color:#1d4ed8;border-radius:3px;padding:0 3px;font-size:.9em">{${key}}</span>`); setFieldOpen(false); };

  // Add a freely-draggable floating image on the canvas overlay
  const addFloatingImg = (imgSrc, isQr) => {
    const id = "fi" + Date.now();
    const sz = isQr ? 140 : 200;
    setFloatingImgs((prev) => [...prev, { id, src: imgSrc, x: 72, y: 72, w: sz, h: sz, isQr, v: 2 }]);
    setSelFlt(id);
  };

  // Build inline (text-flow) image wrapper — for when user explicitly wants inline
  const makeImgWrap = (imgSrc, size, floatDir, isSquare) => {
    const sq = isSquare ? `width:${size}px;height:${size}px;` : `width:${size}px;height:auto;`;
    const floatStyle = floatDir === "none"
      ? `display:block;margin:8px auto;clear:both;`
      : `float:${floatDir};margin:${floatDir === "left" ? "4px 14px 4px 0" : "4px 0 4px 14px"};`;
    return `<span contenteditable="false" data-imgwrap="1" data-float="${floatDir}" style="${floatStyle}${sq}resize:both;overflow:hidden;display:${floatDir === "none" ? "block" : "inline-block"};min-width:40px;min-height:40px;cursor:pointer;position:relative;"><img src="${imgSrc}" style="width:100%;height:100%;object-fit:contain;display:block;pointer-events:none;" /></span>`;
  };

  // Mouse handlers for drag-move and resize of floating images
  const onFltMouseDown = (e, id, mode) => {
    e.preventDefault(); e.stopPropagation();
    setSelFlt(id);
    const img = floatingImgs.find((f) => f.id === id);
    if (!img) return;
    if (mode === "drag") {
      dragRef.current = { id, startX: e.clientX, startY: e.clientY, origX: img.x, origY: img.y };
    } else {
      resizeRef.current = { id, startX: e.clientX, startY: e.clientY, origW: img.w, origH: img.h };
    }
    const onMove = (mv) => {
      const dx = mv.clientX - (dragRef.current || resizeRef.current).startX;
      const dy = mv.clientY - (dragRef.current || resizeRef.current).startY;
      setFloatingImgs((prev) => prev.map((f) => {
        if (f.id !== id) return f;
        if (dragRef.current) return { ...f, x: Math.max(0, dragRef.current.origX + dx), y: Math.max(0, dragRef.current.origY + dy) };
        const nw = Math.max(40, resizeRef.current.origW + dx);
        const nh = Math.max(40, resizeRef.current.origH + dy);
        return { ...f, w: nw, h: nw }; // keep square for QR; free for photos
      }));
    };
    const onUp = () => { dragRef.current = null; resizeRef.current = null; window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Serialize floating images into the saved body so they persist
  const getHtml = () => {
    const bodyHtml = edRef.current ? edRef.current.innerHTML : "";
    if (floatingImgs.length === 0) return bodyHtml;
    // Append floating images as absolutely-positioned data (stored in a hidden div)
    const fltData = JSON.stringify(floatingImgs);
    return bodyHtml + `<div data-floating-imgs style="display:none">${encodeURIComponent(fltData)}</div>`;
  };

  const insertLink = () => setLinkDialog({ url: "https://", text: "" });
  const commitLink = () => {
    const url = (linkDialog?.url || "").trim();
    if (!url) { setLinkDialog(null); return; }
    const text = (linkDialog.text || "").trim() || url;
    insertHTMLAtCaret(`<a href="${url.replace(/"/g, "&quot;")}">${text.replace(/</g, "&lt;")}</a>`);
    setLinkDialog(null);
  };

  const insertImage = () => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        const placeRaw = () => addFloatingImg(reader.result, false);
        img.onload = () => {
          const MAX = 1400;
          const scale = Math.min(1, MAX / Math.max(img.width || 1, img.height || 1));
          const big = typeof reader.result === "string" && reader.result.length > 400000;
          if (scale >= 1 && !big) { placeRaw(); return; }
          try {
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
            canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            addFloatingImg(canvas.toDataURL("image/jpeg", 0.85), false);
          } catch { placeRaw(); }
        };
        img.onerror = placeRaw;
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
    };
    inp.click();
  };

  const insertQR = () => setQrDialog({ text: "https://dickinsonhistoricalsociety.org" });
  const commitQR = () => {
    const data = (qrDialog?.text || "").trim();
    if (!data) { setQrDialog(null); return; }
    try {
      const qr = qrcode(0, "M"); qr.addData(data); qr.make();
      const url = qr.createDataURL(5, 8);
      addFloatingImg(url, true);
      setQrDialog(null);
    } catch (e) {
      appAlert("Couldn't generate that QR code: " + (e && e.message ? e.message : String(e)));
    }
  };

  const hasContent = React.useMemo(() => {
    const html = getHtml();
    return !!html.replace(/<[^>]*>/g, "").trim() || /<img/i.test(html);
    // eslint-disable-next-line
  }, [rev]);

  // Toolbar button helper
  const tb = (label, onClick, title, active) => (
    <button type="button" title={title}
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      style={{ minWidth: 28, height: 28, padding: "0 7px", fontSize: 13, border: `1px solid ${T.border}`, borderRadius: 4, background: active ? T.accentSoft || "#dbeafe" : T.surfaceAlt, color: active ? T.accent : T.text, cursor: "pointer", fontWeight: 600, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      {label}
    </button>
  );
  const tbSep = <span style={{ width: 1, height: 22, background: T.border, margin: "0 4px", flexShrink: 0 }} />;
  const selStyle = { height: 28, border: `1px solid ${T.border}`, borderRadius: 4, background: T.surfaceAlt, color: T.text, fontSize: 12, padding: "0 4px", cursor: "pointer" };
  const heads = headers || [];
  const headerHTML = headerHTMLFor && headerId ? (headerHTMLFor({ headerId }) || "") : "";

  // Page-break bands. Drawn at each sheet boundary as an opaque canvas-coloured
  // strip so the sheets read as separate pieces of paper with space between them,
  // instead of one endless scroll with a hairline through it.
  const PAGE_GAP = 26;
  const pageBreaks = [];
  for (let p = 1; p < pages; p++) pageBreaks.push(p * PAGE_H);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: T.bg || T.surface, overflow: "hidden" }}>
      {/* ── Top meta bar ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", borderBottom: `1px solid ${T.border}`, background: T.surface, flexShrink: 0, flexWrap: "wrap" }}>
        <button onMouseDown={(e) => { e.preventDefault(); onCancel(); }} style={{ ...btn(T, "secondary"), padding: "5px 12px", fontSize: 12 }}>← Back</button>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Template name…"
          style={{ flex: "1 1 180px", minWidth: 120, height: 30, border: `1px solid ${T.border}`, borderRadius: 4, background: T.surfaceAlt, color: T.text, padding: "0 10px", fontSize: 13.5, outline: "none" }} />
        {heads.length > 0 && (
          <select value={headerId} onChange={(e) => setHeaderId(e.target.value)} style={{ ...selStyle, minWidth: 120 }}>
            <option value="">No letterhead</option>
            {heads.map((h) => <option key={h.id} value={h.id}>{h.name}{h.isDefault ? " ✓" : ""}</option>)}
          </select>
        )}
        <select value={kind} onChange={(e) => setKind(e.target.value)} style={selStyle}>
          <option value="letter">Letter</option>
          <option value="invoice">Invoice</option>
        </select>
        <span style={{ fontSize: 12, color: pages > 1 ? T.orange || "#f59e0b" : T.textMuted, fontWeight: 600, marginLeft: 4 }}>
          {pages} page{pages === 1 ? "" : "s"}
        </span>
        <button
          onMouseDown={(e) => { e.preventDefault(); const html = getHtml(); onSave({ id: initial?.id || "lt" + Date.now(), name: name.trim() || "Untitled letter", kind, headerId, body: html }); }}
          disabled={!hasContent}
          style={{ ...btn(T), padding: "5px 16px", fontSize: 12, opacity: hasContent ? 1 : 0.5 }}>
          Save template
        </button>
      </div>

      {/* ── Word-style toolbar ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "6px 12px", borderBottom: `1px solid ${T.border}`, background: T.surface, flexShrink: 0, flexWrap: "wrap", rowGap: 4 }}>
        {/* Style / Font / Size */}
        <select onChange={(e) => { exec("formatBlock", e.target.value); e.target.value = ""; }} defaultValue="" title="Paragraph style" style={selStyle}>
          <option value="" disabled>Style</option>
          <option value="P">Normal</option>
          <option value="H1">Heading 1</option>
          <option value="H2">Heading 2</option>
          <option value="H3">Heading 3</option>
          <option value="BLOCKQUOTE">Quote</option>
        </select>
        <select onChange={(e) => { exec("fontName", e.target.value); e.target.value = ""; }} defaultValue="" title="Font" style={selStyle}>
          <option value="" disabled>Font</option>
          {["Georgia", "Times New Roman", "Arial", "Helvetica", "Courier New", "Verdana", "Palatino"].map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <select onChange={(e) => { exec("fontSize", e.target.value); e.target.value = ""; }} defaultValue="" title="Size" style={selStyle}>
          <option value="" disabled>Size</option>
          <option value="1">8pt</option><option value="2">10pt</option><option value="3">12pt</option>
          <option value="4">14pt</option><option value="5">18pt</option><option value="6">24pt</option><option value="7">36pt</option>
        </select>
        {tbSep}
        {tb(<b>B</b>, () => exec("bold"), "Bold (Ctrl+B)")}
        {tb(<i>I</i>, () => exec("italic"), "Italic (Ctrl+I)")}
        {tb(<u>U</u>, () => exec("underline"), "Underline (Ctrl+U)")}
        {tb(<s>S</s>, () => exec("strikeThrough"), "Strikethrough")}
        <label title="Text color" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, border: `1px solid ${T.border}`, borderRadius: 4, background: T.surfaceAlt, cursor: "pointer", fontSize: 13, color: T.text, position: "relative" }}>
          <span>A</span><span style={{ position: "absolute", bottom: 3, left: 4, right: 4, height: 3, background: "currentColor", borderRadius: 1 }} />
          <input type="color" onMouseDown={(e) => e.stopPropagation()} onChange={(e) => exec("foreColor", e.target.value)} style={{ width: 0, height: 0, opacity: 0, position: "absolute" }} />
        </label>
        <label title="Highlight" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, border: `1px solid ${T.border}`, borderRadius: 4, background: T.surfaceAlt, cursor: "pointer", fontSize: 13 }}>
          🖍<input type="color" onMouseDown={(e) => e.stopPropagation()} onChange={(e) => exec("hiliteColor", e.target.value)} style={{ width: 0, height: 0, opacity: 0, position: "absolute" }} />
        </label>
        {tbSep}
        {tb("≡←", () => exec("justifyLeft"), "Align left")}
        {tb("≡", () => exec("justifyCenter"), "Center")}
        {tb("≡→", () => exec("justifyRight"), "Align right")}
        {tb("⇔", () => exec("justifyFull"), "Justify")}
        {tbSep}
        {tb("• —", () => exec("insertUnorderedList"), "Bullet list")}
        {tb("1. —", () => exec("insertOrderedList"), "Numbered list")}
        {tb("⇥", () => exec("indent"), "Indent")}
        {tb("⇤", () => exec("outdent"), "Outdent")}
        {tbSep}
        {tb("🔗", insertLink, "Insert hyperlink")}
        {tb("🖼", insertImage, "Insert photo")}
        {tb("▦ QR", insertQR, "Insert QR code")}
        {tbSep}
        {tbSep}
        {tb("✕ Clear", () => exec("removeFormat"), "Remove formatting")}
        {tb("— HR", () => exec("insertHorizontalRule"), "Insert horizontal rule")}
      </div>

      {/* ── Merge fields row ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 12px", borderBottom: `1px solid ${T.border}`, background: T.accentSoft || "#eff6ff", flexShrink: 0, flexWrap: "wrap", rowGap: 4 }}>
        <span style={{ fontSize: 11, color: T.accent || "#1d4ed8", fontWeight: 700, marginRight: 4, whiteSpace: "nowrap" }}>INSERT FIELD:</span>
        {LETTER_FIELDS.map((f) => (
          <button key={f.key} type="button"
            onMouseDown={(e) => { e.preventDefault(); insertField(f.key); }}
            title={`Insert {${f.key}}`}
            style={{ height: 24, padding: "0 8px", fontSize: 11.5, border: `1px solid ${T.accent || "#1d4ed8"}44`, borderRadius: 4, background: "#fff", color: T.accent || "#1d4ed8", cursor: "pointer", fontFamily: "monospace", whiteSpace: "nowrap" }}>
            {"{" + f.key + "}"}
          </button>
        ))}
      </div>

      {/* ── Page canvas area ── */}
      <div style={{ flex: 1, overflowY: "auto", background: "#cbd5e1", padding: "24px 0" }}
        onClick={(e) => {
          setFieldOpen(false);
          const wrap = e.target.closest("[data-imgwrap]");
          if (wrap && edRef.current && edRef.current.contains(wrap)) {
            e.preventDefault();
            setSelImg(wrap); selImgRef.current = wrap;
            edRef.current.querySelectorAll("[data-imgwrap]").forEach((w) => w.style.outline = "none");
            wrap.style.outline = "2px solid #3b82f6";
          } else if (!e.target.closest("[data-fltimg]")) {
            if (selImgRef.current) { selImgRef.current.style.outline = "none"; selImgRef.current = null; }
            setSelImg(null);
            if (!e.target.closest("[data-fltimg]")) setSelFlt(null);
          }
        }}>
        <div ref={canvasRef} style={{ position: "relative", width: 816, margin: "0 auto" }}>
          {/* Single unified white page */}
          <div ref={pageWrapRef} style={{ background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,.12)", borderRadius: 6, overflow: "visible", boxSizing: "border-box", position: "relative" }}>
            <style dangerouslySetInnerHTML={{ __html: LH_CSS + LETTER_BODY_CSS }} />
            {headerHTML && (
              <div ref={lhRef} style={{ padding: "48px 72px 0" }}
                dangerouslySetInnerHTML={{ __html: `<style>${LH_CSS}</style>${headerHTML}` }} />
            )}
            <div ref={edRef}
              className="lbody"
              contentEditable suppressContentEditableWarning
              onKeyUp={saveSel} onMouseUp={saveSel}
              onInput={() => { schedulePreview(); saveSel(); }}
              onBlur={saveSel}
              onDragOver={(e) => e.preventDefault()}
              style={{
                minHeight: Math.max(160, PAGE_H - lhH),
                padding: headerHTML ? "10px 72px 48px" : "48px 72px",
                fontSize: 14, lineHeight: 1.75, color: "#1e293b",
                outline: "none", fontFamily: "Georgia, serif",
              }} />

            {/* ── Floating images overlay — absolutely positioned on the page ── */}
            {floatingImgs.map((fi) => {
              const isSel = selFlt === fi.id;
              return (
                <div key={fi.id} data-fltimg="1"
                  onMouseDown={(e) => onFltMouseDown(e, fi.id, "drag")}
                  style={{
                    position: "absolute", left: fi.x, top: fi.y,
                    width: fi.w, height: fi.h,
                    cursor: "move", userSelect: "none",
                    outline: isSel ? "2px solid #3b82f6" : "1px dashed #94a3b8",
                    borderRadius: 3, zIndex: 20,
                  }}>
                  <img src={fi.src} alt={fi.isQr ? "QR code" : "image"}
                    style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", pointerEvents: "none" }} />
                  {/* Resize handle */}
                  <div
                    onMouseDown={(e) => { e.stopPropagation(); onFltMouseDown(e, fi.id, "resize"); }}
                    style={{ position: "absolute", right: -6, bottom: -6, width: 14, height: 14, background: "#3b82f6", borderRadius: 3, cursor: "se-resize", zIndex: 21 }} />
                  {/* Selection toolbar */}
                  {isSel && (
                    <div style={{ position: "absolute", top: -40, left: 0, background: "#fff", border: "1px solid #3b82f6", borderRadius: 5, boxShadow: "0 2px 8px rgba(0,0,0,.18)", padding: "4px 8px", display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", zIndex: 30 }}
                      onMouseDown={(e) => e.stopPropagation()}>
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>SIZE:</span>
                      {[["S", 80], ["M", 140], ["L", 240], ["XL", 380]].map(([lbl, sz]) => (
                        <button key={lbl} type="button"
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setFloatingImgs((prev) => prev.map((f) => f.id === fi.id ? { ...f, w: sz, h: sz } : f)); }}
                          style={{ padding: "2px 7px", fontSize: 11, border: "1px solid #cbd5e1", borderRadius: 3, background: "#f8fafc", cursor: "pointer" }}>{lbl}</button>
                      ))}
                      <span style={{ width: 1, height: 16, background: "#e2e8f0" }} />
                      <button type="button"
                        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setFloatingImgs((prev) => prev.filter((f) => f.id !== fi.id)); setSelFlt(null); }}
                        style={{ padding: "2px 7px", fontSize: 11, border: "1px solid #fca5a5", borderRadius: 3, background: "#fff", color: "#ef4444", cursor: "pointer" }}>✕ Delete</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Inline image selection toolbar (for text-flow images) */}
          {selImg && (() => {
            const setFloat = (dir) => {
              const w = selImgRef.current; if (!w) return;
              w.dataset.float = dir;
              if (dir === "none") w.style.cssText = `display:block;margin:8px auto;clear:both;resize:both;overflow:hidden;min-width:40px;min-height:40px;cursor:pointer;outline:2px solid #3b82f6;width:${w.offsetWidth}px;`;
              else { const mg = dir === "left" ? "4px 14px 4px 0" : "4px 0 4px 14px"; w.style.cssText = `float:${dir};margin:${mg};resize:both;overflow:hidden;display:inline-block;min-width:40px;min-height:40px;cursor:pointer;outline:2px solid #3b82f6;width:${w.offsetWidth}px;`; }
              schedulePreview();
            };
            const deleteImg = () => { const w = selImgRef.current; if (w && w.parentNode) w.parentNode.removeChild(w); setSelImg(null); selImgRef.current = null; schedulePreview(); };
            const cur = selImg.dataset.float || "left";
            const btnS = (active) => ({ padding: "3px 9px", fontSize: 12, border: `1px solid ${active ? "#3b82f6" : "#cbd5e1"}`, borderRadius: 4, background: active ? "#3b82f6" : "#fff", color: active ? "#fff" : "#1e293b", cursor: "pointer" });
            return (
              <div style={{ position: "absolute", top: 4, left: 0, zIndex: 50, background: "#fff", border: "1px solid #3b82f6", borderRadius: 6, boxShadow: "0 2px 10px rgba(0,0,0,.2)", padding: "5px 8px", display: "flex", alignItems: "center", gap: 6, pointerEvents: "all" }}>
                <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>WRAP:</span>
                <button type="button" style={btnS(cur === "left")} onMouseDown={(e) => { e.preventDefault(); setFloat("left"); }}>← Left</button>
                <button type="button" style={btnS(cur === "none")} onMouseDown={(e) => { e.preventDefault(); setFloat("none"); }}>Center</button>
                <button type="button" style={btnS(cur === "right")} onMouseDown={(e) => { e.preventDefault(); setFloat("right"); }}>Right →</button>
                <span style={{ width: 1, height: 18, background: "#e2e8f0" }} />
                <button type="button" style={{ ...btnS(false), color: "#ef4444", borderColor: "#ef4444" }} onMouseDown={(e) => { e.preventDefault(); deleteImg(); }}>✕ Delete</button>
              </div>
            );
          })()}

          {/* Page-break bands — visible space between sheets */}
          {pageBreaks.map((y, i) => (
            <div key={y} aria-hidden="true"
              style={{
                position: "absolute", left: -12, right: -12, top: y, height: PAGE_GAP,
                background: "#cbd5e1", pointerEvents: "none", zIndex: 12,
                borderTop: "1px solid rgba(15,23,42,.18)", borderBottom: "1px solid rgba(15,23,42,.18)",
                boxShadow: "inset 0 6px 8px -8px rgba(15,23,42,.55), inset 0 -6px 8px -8px rgba(15,23,42,.55)",
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "0 14px", boxSizing: "border-box",
              }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: "#475569", letterSpacing: ".04em" }}>END OF PAGE {i + 1}</span>
              <span style={{ fontSize: 10, fontWeight: 700, color: "#475569", letterSpacing: ".04em" }}>PAGE {i + 2} STARTS</span>
            </div>
          ))}
        </div>
        <div style={{ textAlign: "center", marginTop: 12, fontSize: 12, color: "#64748b" }}>
          {pages === 1 ? "1 page" : `${pages} pages — each recipient prints on their own page(s)`}
          {floatingImgs.length > 0 && <span style={{ marginLeft: 10, color: "#f59e0b" }}>⚠️ {floatingImgs.length} floating image{floatingImgs.length > 1 ? "s" : ""} — positions are approximate on print</span>}
        </div>
      </div>

      {/* ── QR dialog ── */}
      {qrDialog && (
        <div onClick={() => setQrDialog(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 24px rgba(0,0,0,.4)", padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Insert QR code</div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px" }}>Enter a URL or any short text. The QR code is generated offline and dropped into the letter. You can drag it to reposition it.</p>
            <input autoFocus value={qrDialog.text} onChange={(e) => setQrDialog({ text: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter") commitQR(); if (e.key === "Escape") setQrDialog(null); }}
              placeholder="https://…"
              style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13, color: T.text, outline: "none", marginBottom: 16 }} />
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setQrDialog(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={commitQR} disabled={!qrDialog.text.trim()} style={{ ...btn(T), opacity: qrDialog.text.trim() ? 1 : 0.5 }}>Insert QR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Link dialog ── */}
      {linkDialog && (
        <div onClick={() => setLinkDialog(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 24px rgba(0,0,0,.4)", padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 14 }}>Insert hyperlink</div>
            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>URL</label>
              <input autoFocus value={linkDialog.url} onChange={(e) => setLinkDialog((d) => ({ ...d, url: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") commitLink(); if (e.key === "Escape") setLinkDialog(null); }}
                placeholder="https://…"
                style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13, color: T.text, outline: "none" }} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Display text (leave blank to show URL)</label>
              <input value={linkDialog.text} onChange={(e) => setLinkDialog((d) => ({ ...d, text: e.target.value }))}
                placeholder="Click here"
                style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13, color: T.text, outline: "none" }} />
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setLinkDialog(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={commitLink} disabled={!linkDialog.url.trim()} style={{ ...btn(T), opacity: linkDialog.url.trim() ? 1 : 0.5 }}>Insert link</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



// ── template manager (lives in Settings; edits the shared template list) ──
function LetterTemplates({ T, templates, setTemplates }) {
  const [editing, setEditing] = React.useState(null);
  const save = (tpl) => {
    setTemplates((prev) => prev.some((t) => t.id === tpl.id) ? prev.map((t) => t.id === tpl.id ? tpl : t) : [...prev, tpl]);
    setEditing(null);
  };
  const remove = (id) => { appConfirm("Delete this letter template?").then((ok) => { if (ok) setTemplates((prev) => prev.filter((t) => t.id !== id)); }); };
  const duplicate = (t) => {
    const copy = { ...t, id: "lt" + Date.now() + Math.random().toString(36).slice(2, 5), name: t.name + " (Copy)" };
    setTemplates((prev) => [...prev, copy]);
  };
  if (editing) return <LetterEditor T={T} initial={editing.id ? editing : null} onSave={save} onCancel={() => setEditing(null)} />;
  return (
    <Panel T={T} title="Letter templates" head={<button onClick={() => setEditing({})} style={btn(T)}>+ New template</button>}>
      <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.5 }}>Write reusable letters with fields like the recipient's name that fill in automatically. These are available in Mailings (mail-merge to a group) and on each contact (print one letter for that person).</p>
      {(templates || []).length === 0 ? (
        <div style={{ fontSize: 13.5, color: T.textMuted, padding: "10px 0" }}>No templates yet. Create one to get started.</div>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead><tr>{["Template", "Preview", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                <Td T={T} name>{t.name}</Td>
                <Td T={T}><span style={{ color: T.textMuted }}>{t.body.replace(/\s+/g, " ").slice(0, 60)}{t.body.length > 60 ? "…" : ""}</span></Td>
                <Td T={T}>
                  <button onClick={() => setEditing(t)} style={linkBtn(T)}>Edit</button>
                  <button onClick={() => duplicate(t)} style={{ ...linkBtn(T), marginLeft: 12 }}>Duplicate</button>
                  <button onClick={() => remove(t.id)} style={{ ...linkBtn(T), color: T.red, marginLeft: 12 }}>Delete</button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}


function Mailings({ T, contacts, labelTarget, clearLabelTarget, labelGroup, clearLabelGroup, labelSettings, setLabelSettings }) {
  const printRef = React.useRef(null);          // LabelPicker hands its print() up here
  const [canPrint, setCanPrint] = useState(0);  // recipient count, to enable/disable the top button
  // when arriving from a contact's page, default to that one contact; otherwise the usual group
  // when arriving from Letters with a group, default to the "from letters" segment
  const [seg, setSeg] = useState(labelGroup ? "fromLetters" : labelTarget ? "one" : "active");
  // if a target arrives after mount, switch to it
  React.useEffect(() => { if (labelTarget) setSeg("one"); }, [labelTarget]);
  React.useEffect(() => { if (labelGroup) setSeg("fromLetters"); }, [labelGroup]);

  const fromLettersIds = labelGroup ? new Set(labelGroup.ids) : null;
  const baseSegs = [
    { id: "active", label: "Active members", filter: (c) => c.status === "active" && c.level },
    { id: "lapsed", label: "Lapsed members", filter: (c) => c.status === "lapsed" },
    { id: "donors", label: "Donors", filter: (c) => (c.tags || []).includes("Donor") },
    { id: "all", label: "All contacts", filter: () => true },
  ];
  // synthetic segments: single contact from detail page, or letter recipients
  let segs = baseSegs;
  if (labelGroup) segs = [{ id: "fromLetters", label: labelGroup.label || "From letters", filter: (c) => fromLettersIds.has(c.id) }, ...segs];
  if (labelTarget) segs = [{ id: "one", label: `Just ${fullName(labelTarget)}`, filter: (c) => c.id === labelTarget.id }, ...segs];
  const cur = segs.find((s) => s.id === seg) || segs[0];
  const recipients = contacts.filter(cur.filter).filter((c) => c.commPref !== "No contact");
  const mailable = recipients.filter(hasMailingAddress).slice().sort(byLastName);

  const pickGroup = (id) => { setSeg(id); if (id !== "one" && clearLabelTarget) clearLabelTarget(); if (id !== "fromLetters" && clearLabelGroup) clearLabelGroup(); };

  return (
    <Page T={T} title="Labels" help={HELP.mailings} sub="Print address labels for a group of contacts on Avery, Office Depot, or custom label sheets."
      action={<button onClick={() => printRef.current && printRef.current()} disabled={!canPrint} style={{ ...btn(T), opacity: canPrint ? 1 : 0.5, cursor: canPrint ? "pointer" : "not-allowed" }}>Print labels{canPrint ? ` (${canPrint})` : ""}</button>}>
      {labelTarget && seg === "one" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.accentSoft, border: `1px solid ${T.accent}55`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: T.text }}>Printing a label for <strong>{fullName(labelTarget)}</strong>. Pick a template on the right, then Print labels.</span>
          <button onClick={() => pickGroup("all")} style={{ ...linkBtn(T), marginLeft: "auto" }}>Switch to a group</button>
        </div>
      )}
      {labelGroup && seg === "fromLetters" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.accentSoft, border: `1px solid ${T.accent}55`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: T.text }}>Printing labels for the <strong>{mailable.length}</strong> recipients from your letter run — same people, same order. Pick a template on the right, then Print labels.</span>
          <button onClick={() => pickGroup("all")} style={{ ...linkBtn(T), marginLeft: "auto" }}>Switch to a group</button>
        </div>
      )}
      <div className="two-col" style={two}>
        <Panel T={T} title="Choose a group">
          {segs.map((s) => {
            const n = contacts.filter(s.filter).length;
            return (
              <button key={s.id} onClick={() => pickGroup(s.id)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 13px", border: `1px solid ${seg === s.id ? T.accent : T.border}`, borderRadius: T.radiusMd, background: seg === s.id ? T.accentSoft : T.surfaceAlt, marginBottom: 8, fontSize: 13.5, color: T.text, fontWeight: 500 }}>
                <span>{s.label}</span><Badge T={T} tone={seg === s.id ? T.accent : undefined}>{n}</Badge>
              </button>
            );
          })}
          <p style={tiny(T)}>Contacts with no mailing address are excluded from labels. To mail-merge personalized letters or invoices, use the Letters page.</p>
          {(() => {
            const emails = recipients.filter((c) => c.email && c.commPref !== "Print only").map((c) => c.email);
            return emails.length > 0 ? (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
                <button onClick={() => { window.location.href = `mailto:?bcc=${encodeURIComponent(emails.join(","))}`; }} style={btn(T, "secondary", "sm")}>Email this group ({emails.length})</button>
                <p style={tiny(T)}>Opens your email program with everyone on BCC. Hestia doesn't send email itself; your mail client does.</p>
              </div>
            ) : null;
          })()}
        </Panel>
        <LabelPicker T={T} recipients={mailable} segLabel={cur.label} totalRecip={recipients.length} printRef={printRef} onCountChange={setCanPrint} labelSettings={labelSettings} setLabelSettings={setLabelSettings} />
      </div>
    </Page>
  );
}

// ── Label template picker with visual preview ──
function LabelPicker({ T, recipients, segLabel, totalRecip, printRef, onCountChange, labelSettings, setLabelSettings }) {
  const [tplId, setTplId] = useState("5160");
  const [brand, setBrand] = useState("Avery");
  const [skip, setSkip] = useState(0); // number of label positions to skip at the start (already-used labels)
  const [custom, setCustom] = useState({ cols: 3, rows: 10, w: 2.625, h: 1, mT: 0.5, mB: 0.5, mL: 0.21975, mR: 0.21975, gx: 0.125, gy: 0 });
  const bump2 = (v, d) => Math.round(((Number(v) || 0) + d) * 100) / 100;
  const brands = ["Avery", "Office Depot", "Custom"];
  const tpls = LABEL_TEMPLATES.filter((t) => t.brand === brand);
  const tpl = brand === "Custom"
    ? { id: "custom", brand: "Custom", name: "Custom size", cols: Number(custom.cols) || 1, rows: Number(custom.rows) || 1, w: Number(custom.w) || 1, h: Number(custom.h) || 1, pageW: 8.5, pageH: 11, mT: Number(custom.mT) || 0, mB: Number(custom.mB) || 0, mL: Number(custom.mL) || 0, mR: Number(custom.mR) || 0, gx: Number(custom.gx) || 0, gy: Number(custom.gy) || 0 }
    : (tpls.find((t) => t.id === tplId) || tpls[0]);
  // Persisted alignment for THIS template (whole-sheet nudge + per-column
  // offsets & on/off). Reading through labelAlignFor gives safe defaults so a
  // template with nothing saved behaves exactly as before.
  const align = labelAlignFor(labelSettings, tpl.id, tpl.cols || 0);
  const nudgeX = align.nudgeX, nudgeY = align.nudgeY;
  // Update helpers write back into the per-template slot and persist via setLabelSettings.
  const writeAlign = (mut) => {
    if (!setLabelSettings) return;
    setLabelSettings((prev) => {
      const all = { ...(prev || {}) };
      const cur = { nudgeX: 0, nudgeY: 0, cols: {}, ...(all[tpl.id] || {}) };
      cur.cols = { ...(cur.cols || {}) };
      mut(cur);
      all[tpl.id] = cur;
      return all;
    });
  };
  const setNudge = (axis, val) => writeAlign((cur) => { cur[axis] = val; });
  const setColField = (ci, field, val) => writeAlign((cur) => { cur.cols[ci] = { dx: 0, dy: 0, on: true, ...(cur.cols[ci] || {}), [field]: val }; });
  const resetAlign = () => writeAlign((cur) => { cur.nudgeX = 0; cur.nudgeY = 0; cur.cols = {}; });
  // Which columns actually print (on !== false). Off columns are skipped.
  const colOn = (ci) => (align.cols[ci] ? align.cols[ci].on !== false : true);
  const activeCols = [];
  for (let c = 0; c < (tpl.cols || 0); c++) if (colOn(c)) activeCols.push(c);

  // per-page capacity now depends on how many columns are enabled
  const effCols = activeCols.length || 1;
  const perPage = effCols * tpl.rows;
  const skipN = Math.max(0, Math.min(Number(skip) || 0, perPage - 1)); // never skip a whole sheet
  const pages = Math.ceil((recipients.length + skipN) / perPage) || 1;

  const printLabels = () => {
    const pageW = tpl.pageW || 8.5, pageH = tpl.pageH || 11;
    const mT = (tpl.mT ?? 0.5) + (Number(nudgeY) || 0);
    const mL = (tpl.mL ?? 0.21975) + (Number(nudgeX) || 0);
    const rowsPer = tpl.rows || 10;
    const gx = tpl.gx || 0, gy = tpl.gy || 0;
    const w = tpl.w || 2.625, h = tpl.h || 1;
    const pitchX = w + gx;   // exact step from one label's left edge to the next
    const pitchY = h + gy;
    const nCols = effCols;   // only enabled columns receive recipients
    const cellsPerPage = nCols * rowsPer;

    // Flat cell list: leading blanks (partial-sheet offset) then recipients
    const allCells = [...Array.from({ length: skipN }).map(() => null), ...recipients];

    const cellHTML = (c) => c
      ? `<div class="nm">${fullName(c)}</div><div>${addrLine1(c)}${addrLine2(c) ? "<br>" + addrLine2(c) : ""}</div><div>${addrCity(c)}, ${addrState(c)} ${addrZip(c)}</div>`
      : "";

    // ABSOLUTE positioning by exact pitch, into ENABLED columns only. Each label
    // sits at its true die-cut position plus this column's saved dx/dy offset, so
    // a single column can be nudged independently and disabled columns are skipped
    // entirely (their positions are never filled).
    const sheets = [];
    for (let p = 0; p * cellsPerPage < Math.max(allCells.length, 1); p++) {
      const pageCells = allCells.slice(p * cellsPerPage, (p + 1) * cellsPerPage);
      const labels = [];
      for (let idx = 0; idx < pageCells.length; idx++) {
        const c = pageCells[idx];
        if (!c) continue; // blank (skipped) position
        const slot = idx % nCols;            // which enabled column in this row
        const realCol = activeCols[slot];    // its true column index on the sheet
        const row = Math.floor(idx / nCols);
        const co = align.cols[realCol] || { dx: 0, dy: 0 };
        const left = mL + realCol * pitchX + (Number(co.dx) || 0);
        const top = mT + row * pitchY + (Number(co.dy) || 0);
        labels.push(`<div class="lbl" style="left:${left}in;top:${top}in;width:${w}in;height:${h}in">${cellHTML(c)}</div>`);
      }
      sheets.push(`<div class="sheet">${labels.join("")}</div>`);
    }

    const body = `<style>
      @page { size: ${pageW}in ${pageH}in; margin: 0; }
      html, body { margin: 0; padding: 0; }
      .label-sheet { font-family: Arial, Helvetica, sans-serif; }
      .sheet {
        position: relative;
        width: ${pageW}in; height: calc(${pageH}in - 0.04in); box-sizing: border-box;
        page-break-after: always; break-after: page; overflow: hidden;
        page-break-inside: avoid; break-inside: avoid;
      }
      .sheet:last-child { page-break-after: auto; break-after: auto; }
      .lbl {
        position: absolute; box-sizing: border-box;
        padding: 0.10in 0.16in; overflow: hidden;
        font-size: 11px; line-height: 1.28; color: #000;
        display: flex; flex-direction: column; justify-content: center;
      }
      .nm { font-weight: 700; }
      @media screen {
        .sheet { background:#fff; box-shadow:0 1px 6px rgba(0,0,0,.2); margin:0 auto 14px; }
        .lbl { outline: 1px dashed #cbd5e1; outline-offset: -1px; }
      }
      @media print { .lbl { outline: none; } .sheet { box-shadow: none; margin: 0; } }
    </style>
    <div class="label-sheet">${sheets.join("")}</div>`;

    printHTML(`${tpl.brand} ${tpl.name} labels`, body);
  };

  // A single-sheet alignment test: a 1" grid + every label position outlined
  // with its column/row number, so the user can nudge and see where labels land
  // without wasting a sheet of stock.
  const printLabelAlignTest = () => {
    const pageW = tpl.pageW || 8.5, pageH = tpl.pageH || 11;
    const mT = (tpl.mT ?? 0.5) + (Number(nudgeY) || 0);
    const mL = (tpl.mL ?? 0.21975) + (Number(nudgeX) || 0);
    const cols = tpl.cols || 3, rowsPer = tpl.rows || 10;
    const w = tpl.w || 2.625, h = tpl.h || 1;
    const pitchX = w + (tpl.gx || 0), pitchY = h + (tpl.gy || 0);
    const boxes = [];
    for (let r = 0; r < rowsPer; r++) for (let c = 0; c < cols; c++) {
      const co = align.cols[c] || { dx: 0, dy: 0, on: true };
      const off = co.on === false;
      const left = mL + c * pitchX + (off ? 0 : (Number(co.dx) || 0));
      const top = mT + r * pitchY + (off ? 0 : (Number(co.dy) || 0));
      boxes.push(`<div class="lbl${off ? " off" : ""}" style="left:${left}in;top:${top}in;width:${w}in;height:${h}in"><span>R${r + 1}C${c + 1}${off ? " (off)" : ""}</span></div>`);
    }
    const grid = [];
    for (let x = 1; x < Math.floor(pageW); x++) grid.push(`<div class="v" style="left:${x}in"><span>${x}"</span></div>`);
    for (let y = 1; y < Math.floor(pageH); y++) grid.push(`<div class="h" style="top:${y}in"><span>${y}"</span></div>`);
    const body = `<style>
      @page { size: ${pageW}in ${pageH}in; margin: 0; }
      html, body { margin: 0; padding: 0; }
      .sheet { position: relative; width: ${pageW}in; height: calc(${pageH}in - 0.04in); overflow: hidden; font-family: Arial, sans-serif; page-break-inside: avoid; break-inside: avoid; }
      .lbl { position: absolute; box-sizing: border-box; border: 1px solid #dc2626; display: flex; align-items: center; justify-content: center; font-size: 9px; color: #dc2626; }
      .lbl.off { border-style: dashed; border-color: #cbd5e1; color: #cbd5e1; }
      .v { position: absolute; top: 0; bottom: 0; border-left: 0.5px solid #cbd5e1; }
      .h { position: absolute; left: 0; right: 0; border-top: 0.5px solid #cbd5e1; }
      .v span, .h span { position: absolute; font-size: 7px; color: #94a3b8; }
      .v span { top: 2px; left: 2px; } .h span { left: 2px; top: 1px; }
      .note { position: absolute; bottom: 0.2in; left: 0.3in; font-size: 8px; color: #64748b; }
    </style><div class="label-sheet"><div class="sheet">${grid.join("")}${boxes.join("")}<div class="note">Alignment test — ${tpl.name}. Red boxes are label positions (nudge X ${nudgeX >= 0 ? "+" : ""}${nudgeX}", Y ${nudgeY >= 0 ? "+" : ""}${nudgeY}"). Grid = 1".</div></div></div>`;
    printHTML(`Label alignment test — ${tpl.name}`, body);
  };

  // expose the print action to the page header, and keep the top button's count in sync
  if (printRef) printRef.current = printLabels;
  React.useEffect(() => { if (onCountChange) onCountChange(recipients.length); }, [recipients.length, onCountChange]);

  // on-screen scaled preview of one sheet
  const scale = 46; // px per inch
  return (
    <Panel T={T} title="Address labels" head={<Badge T={T} tone={T.accent}>{recipients.length} labels</Badge>}>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {brands.map((b) => <button key={b} onClick={() => { setBrand(b); if (b !== "Custom") { const t = LABEL_TEMPLATES.find((t) => t.brand === b); if (t) setTplId(t.id); } }} style={{ ...btn(T, brand === b ? "primary" : "secondary", "sm") }}>{b}</button>)}
      </div>
      {brand !== "Custom" ? (
        <select value={tplId} onChange={(e) => setTplId(e.target.value)} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, marginBottom: 14 }}>
          {tpls.map((t) => <option key={t.id} value={t.id}>{t.brand} {t.name} — {t.cols}×{t.rows}, {t.w}" × {t.h}"</option>)}
        </select>
      ) : (
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
            <Field T={T} label="Columns" value={custom.cols} onChange={(v) => setCustom({ ...custom, cols: v })} type="number" />
            <Field T={T} label="Rows" value={custom.rows} onChange={(v) => setCustom({ ...custom, rows: v })} type="number" />
            <Field T={T} label="Label W (in)" value={custom.w} onChange={(v) => setCustom({ ...custom, w: v })} type="number" />
            <Field T={T} label="Label H (in)" value={custom.h} onChange={(v) => setCustom({ ...custom, h: v })} type="number" />
          </div>
          <div style={{ fontSize: 11, color: T.textDim, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, margin: "4px 0 7px" }}>Page margins (in)</div>
          <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
            <Field T={T} label="Top" value={custom.mT} onChange={(v) => setCustom({ ...custom, mT: v })} type="number" />
            <Field T={T} label="Bottom" value={custom.mB} onChange={(v) => setCustom({ ...custom, mB: v })} type="number" />
            <Field T={T} label="Left" value={custom.mL} onChange={(v) => setCustom({ ...custom, mL: v })} type="number" />
            <Field T={T} label="Right" value={custom.mR} onChange={(v) => setCustom({ ...custom, mR: v })} type="number" />
          </div>
          <div style={{ fontSize: 11, color: T.textDim, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, margin: "4px 0 7px" }}>Gaps between labels (in)</div>
          <div style={{ display: "flex", gap: 10 }}>
            <Field T={T} label="Between columns" value={custom.gx} onChange={(v) => setCustom({ ...custom, gx: v })} type="number" />
            <Field T={T} label="Between rows" value={custom.gy} onChange={(v) => setCustom({ ...custom, gy: v })} type="number" />
          </div>
        </div>
      )}

      {/* start position — for sheets where the first labels are already used */}
      <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 240px" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>Start on a partly-used sheet</div>
            <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>Already peeled some labels off the top? Set how many to skip, or click the first blank spot in the preview below.</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12.5, color: T.textMuted }}>Skip first</span>
            <input type="number" min="0" max={perPage - 1} value={skip} onChange={(e) => setSkip(e.target.value)}
              style={{ width: 64, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surface, padding: "7px 9px", fontSize: 13.5, color: T.text, textAlign: "center" }} />
            <span style={{ fontSize: 12.5, color: T.textMuted }}>labels</span>
            {skipN > 0 && <button onClick={() => setSkip(0)} style={{ ...linkBtn(T), marginLeft: 4 }}>Reset</button>}
          </div>
        </div>
      </div>

      {/* printer alignment: whole-sheet nudge + per-column adjust + test print */}
      <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 240px" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>Printer alignment <span style={{ fontSize: 11, color: T.textMuted, fontWeight: 500 }}>· saved for {tpl.name}</span></div>
            <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>Nudge the whole sheet, or adjust each column on its own below. Right/down are positive. Print the test sheet on plain paper first. Settings are remembered per label type.</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12, color: T.textMuted }}>Across</span>
            <button onClick={() => setNudge("nudgeX", bump2(nudgeX, -0.02))} style={{ ...btn(T, "secondary", "sm") }}>←</button>
            <span style={{ fontSize: 12.5, minWidth: 46, textAlign: "center", color: T.text }}>{(Number(nudgeX) || 0) >= 0 ? "+" : ""}{(Number(nudgeX) || 0).toFixed(2)}"</span>
            <button onClick={() => setNudge("nudgeX", bump2(nudgeX, 0.02))} style={{ ...btn(T, "secondary", "sm") }}>→</button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12, color: T.textMuted }}>Down</span>
            <button onClick={() => setNudge("nudgeY", bump2(nudgeY, -0.02))} style={{ ...btn(T, "secondary", "sm") }}>↑</button>
            <span style={{ fontSize: 12.5, minWidth: 46, textAlign: "center", color: T.text }}>{(Number(nudgeY) || 0) >= 0 ? "+" : ""}{(Number(nudgeY) || 0).toFixed(2)}"</span>
            <button onClick={() => setNudge("nudgeY", bump2(nudgeY, 0.02))} style={{ ...btn(T, "secondary", "sm") }}>↓</button>
          </div>
          <button onClick={printLabelAlignTest} style={{ ...btn(T, "secondary", "sm") }}>Print test sheet</button>
        </div>

        {/* per-column controls */}
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: T.text, marginBottom: 8 }}>Adjust individual columns</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {Array.from({ length: tpl.cols || 1 }).map((_, ci) => {
              const co = align.cols[ci] || { dx: 0, dy: 0, on: true };
              const on = co.on !== false;
              return (
                <div key={ci} style={{ flex: "1 1 150px", minWidth: 150, border: `1px solid ${on ? T.border : T.borderMid}`, borderRadius: T.radiusMd, padding: "9px 11px", background: on ? T.surface : T.surfaceAlt, opacity: on ? 1 : 0.7 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 7 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: T.text }}>Column {ci + 1}</span>
                    <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: T.textMuted, cursor: "pointer" }}>
                      <input type="checkbox" checked={on} onChange={(e) => setColField(ci, "on", e.target.checked)} /> Print
                    </label>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 5, opacity: on ? 1 : 0.5, pointerEvents: on ? "auto" : "none" }}>
                    <span style={{ fontSize: 11, color: T.textMuted, width: 42 }}>Across</span>
                    <button onClick={() => setColField(ci, "dx", bump2(co.dx, -0.02))} style={{ ...btn(T, "secondary", "sm") }}>←</button>
                    <span style={{ fontSize: 11.5, minWidth: 42, textAlign: "center", color: T.text }}>{(Number(co.dx) || 0) >= 0 ? "+" : ""}{(Number(co.dx) || 0).toFixed(2)}"</span>
                    <button onClick={() => setColField(ci, "dx", bump2(co.dx, 0.02))} style={{ ...btn(T, "secondary", "sm") }}>→</button>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, opacity: on ? 1 : 0.5, pointerEvents: on ? "auto" : "none" }}>
                    <span style={{ fontSize: 11, color: T.textMuted, width: 42 }}>Down</span>
                    <button onClick={() => setColField(ci, "dy", bump2(co.dy, -0.02))} style={{ ...btn(T, "secondary", "sm") }}>↑</button>
                    <span style={{ fontSize: 11.5, minWidth: 42, textAlign: "center", color: T.text }}>{(Number(co.dy) || 0) >= 0 ? "+" : ""}{(Number(co.dy) || 0).toFixed(2)}"</span>
                    <button onClick={() => setColField(ci, "dy", bump2(co.dy, 0.02))} style={{ ...btn(T, "secondary", "sm") }}>↓</button>
                  </div>
                </div>
              );
            })}
          </div>
          {activeCols.length === 0 && <div style={{ fontSize: 12, color: T.red, marginTop: 8 }}>All columns are turned off — turn at least one back on to print.</div>}
          {(nudgeX || nudgeY || Object.keys(align.cols).some((k) => { const c = align.cols[k]; return c.dx || c.dy || c.on === false; })) ?
            <button onClick={resetAlign} style={{ ...linkBtn(T), marginTop: 8 }}>Reset all alignment for {tpl.name}</button> : null}
        </div>
      </div>


      {/* visual sheet preview */}
      <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 7 }}>How the first sheet will print ({activeCols.length} of {tpl.cols} column{tpl.cols === 1 ? "" : "s"} × {tpl.rows} = {perPage} per page){skipN > 0 ? ` — first ${skipN} skipped` : ""}. Click a cell to start there:</div>
      <div style={{ background: T.surfaceAlt, borderRadius: T.radiusMd, padding: 12, display: "flex", justifyContent: "center", marginBottom: 12, overflow: "auto" }}>
        <div style={{ width: 8.5 * scale, background: "#fff", boxShadow: T.shadow, paddingTop: ((tpl.mT ?? 0.5) + (Number(nudgeY) || 0)) * scale, paddingBottom: (tpl.mB ?? tpl.mT ?? 0.5) * scale, paddingLeft: ((tpl.mL ?? 0.21975) + (Number(nudgeX) || 0)) * scale, paddingRight: (tpl.mR ?? tpl.mL ?? 0.21975) * scale, borderRadius: 2 }}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${tpl.cols}, ${tpl.w * scale}px)`, columnGap: (tpl.gx || 0) * scale, rowGap: (tpl.gy || 0) * scale }}>
            {(() => {
              // Fill recipients row-major into ENABLED columns only, so the preview
              // matches what prints. Disabled columns show hatched "off".
              const cellsN = tpl.rows * tpl.cols;
              let fillIdx = 0; // advances only for enabled columns
              const out = [];
              for (let i = 0; i < cellsN; i++) {
                const gc = i % tpl.cols;               // grid column index
                const on = colOn(gc);
                const co = align.cols[gc] || { dx: 0, dy: 0 };
                let content;
                if (!on) {
                  content = { off: true };
                } else {
                  const used = fillIdx < skipN;
                  const c = used ? null : recipients[fillIdx - skipN];
                  content = { used, c, myIdx: fillIdx };
                  fillIdx++;
                }
                out.push({ gc, on, co, ...content });
              }
              return out.map((cell, i) => (
                <div key={i} onClick={() => { if (cell.on && !cell.off) setSkip(cell.myIdx); }} title={cell.off ? "Column turned off" : cell.used ? "Already used, click to change start" : "Click to start printing here"}
                  style={{ width: tpl.w * scale, height: tpl.h * scale, border: `1px dashed ${T.borderMid}`, borderRadius: 2, padding: "3px 5px", overflow: "hidden", fontSize: Math.max(5, tpl.h * scale * 0.16), lineHeight: 1.15, color: "#0f172a", display: "flex", flexDirection: "column", justifyContent: "center", cursor: cell.off ? "default" : "pointer", transform: (!cell.off && (cell.co.dx || cell.co.dy)) ? `translate(${(Number(cell.co.dx) || 0) * scale}px, ${(Number(cell.co.dy) || 0) * scale}px)` : "none", background: cell.off ? "repeating-linear-gradient(45deg,#f8fafc,#f8fafc 4px,#eef2f7 4px,#eef2f7 8px)" : cell.used ? "repeating-linear-gradient(45deg,#f1f5f9,#f1f5f9 4px,#e2e8f0 4px,#e2e8f0 8px)" : "transparent", position: "relative" }}>
                  {cell.off ? <span style={{ color: "#cbd5e1", fontWeight: 600, alignSelf: "center", fontSize: Math.max(6, tpl.h * scale * 0.14) }}>off</span>
                    : cell.used ? <span style={{ color: "#94a3b8", fontWeight: 600, alignSelf: "center" }}>used</span>
                    : cell.c ? (<><div style={{ fontWeight: 700 }}>{fullName(cell.c)}</div><div>{addrLine1(cell.c)}</div><div>{addrCity(cell.c)}, {addrState(cell.c)} {addrZip(cell.c)}</div></>)
                    : <span style={{ color: "#cbd5e1" }}>—</span>}
                </div>
              ));
            })()}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: T.textMuted }}>{recipients.length} labels across {pages} sheet{pages !== 1 ? "s" : ""}{skipN > 0 ? `, starting at position ${skipN + 1}` : ""}. {totalRecip - recipients.length > 0 && `${totalRecip - recipients.length} skipped (no address).`}</span>
      </div>
    </Panel>
  );
}

// ════ ENVELOPES ════
// Modeled on the Labels feature: pick a group of contacts, pick an envelope size (or custom),
// and print one envelope per page with the org return address (top-left) and the contact address (centered).
function Envelopes({ T, contacts, orgInfo, letterLogo, labelTarget, clearLabelTarget, labelGroup, clearLabelGroup, envSettings, setEnvSettings }) {
  const printRef = React.useRef(null);
  const [canPrint, setCanPrint] = useState(0);
  const [seg, setSeg] = useState(labelGroup ? "fromLetters" : labelTarget ? "one" : "active");
  React.useEffect(() => { if (labelTarget) setSeg("one"); }, [labelTarget]);
  React.useEffect(() => { if (labelGroup) setSeg("fromLetters"); }, [labelGroup]);

  const fromLettersIds = labelGroup ? new Set(labelGroup.ids) : null;
  const baseSegs = [
    { id: "active", label: "Active members", filter: (c) => c.status === "active" && c.level },
    { id: "lapsed", label: "Lapsed members", filter: (c) => c.status === "lapsed" },
    { id: "donors", label: "Donors", filter: (c) => (c.tags || []).includes("Donor") },
    { id: "all", label: "All contacts", filter: () => true },
  ];
  let segs = baseSegs;
  if (labelGroup) segs = [{ id: "fromLetters", label: labelGroup.label || "From letters", filter: (c) => fromLettersIds.has(c.id) }, ...segs];
  if (labelTarget) segs = [{ id: "one", label: `Just ${fullName(labelTarget)}`, filter: (c) => c.id === labelTarget.id }, ...segs];
  const cur = segs.find((s) => s.id === seg) || segs[0];
  const recipients = contacts.filter(cur.filter).filter((c) => c.commPref !== "No contact");
  const mailable = recipients.filter(hasMailingAddress).slice().sort(byLastName);
  const pickGroup = (id) => { setSeg(id); if (id !== "one" && clearLabelTarget) clearLabelTarget(); if (id !== "fromLetters" && clearLabelGroup) clearLabelGroup(); };

  return (
    <Page T={T} title="Envelopes" help={HELP.envelopes} sub="Print envelopes for a group of contacts in standard sizes or a custom size — your return address and each contact's mailing address."
      action={<button onClick={() => printRef.current && printRef.current()} disabled={!canPrint} style={{ ...btn(T), opacity: canPrint ? 1 : 0.5, cursor: canPrint ? "pointer" : "not-allowed" }}>Print envelopes{canPrint ? ` (${canPrint})` : ""}</button>}>
      {labelTarget && seg === "one" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.accentSoft, border: `1px solid ${T.accent}55`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: T.text }}>Printing an envelope for <strong>{fullName(labelTarget)}</strong>. Pick a size on the right, then Print envelopes.</span>
          <button onClick={() => pickGroup("all")} style={{ ...linkBtn(T), marginLeft: "auto" }}>Switch to a group</button>
        </div>
      )}
      {labelGroup && seg === "fromLetters" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.accentSoft, border: `1px solid ${T.accent}55`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: T.text }}>Printing envelopes for the <strong>{mailable.length}</strong> recipients from your letter run — same people, same order. Pick a size on the right, then Print envelopes.</span>
          <button onClick={() => pickGroup("all")} style={{ ...linkBtn(T), marginLeft: "auto" }}>Switch to a group</button>
        </div>
      )}
      <div className="two-col" style={two}>
        <Panel T={T} title="Choose a group">
          {segs.map((s) => {
            const n = contacts.filter(s.filter).length;
            return (
              <button key={s.id} onClick={() => pickGroup(s.id)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 13px", border: `1px solid ${seg === s.id ? T.accent : T.border}`, borderRadius: T.radiusMd, background: seg === s.id ? T.accentSoft : T.surfaceAlt, marginBottom: 8, fontSize: 13.5, color: T.text, fontWeight: 500 }}>
                <span>{s.label}</span><Badge T={T} tone={seg === s.id ? T.accent : undefined}>{n}</Badge>
              </button>
            );
          })}
          <p style={tiny(T)}>Contacts with no mailing address are excluded. Your return address comes from Settings → Organization.</p>
          {(!orgInfo || !orgInfo.addr1) && <p style={{ ...tiny(T), color: T.orange }}>Tip: fill in your organization's address under Settings → Organization so envelopes show a return address.</p>}
        </Panel>
        <EnvelopePicker T={T} recipients={mailable} orgInfo={orgInfo} logo={letterLogo} totalRecip={recipients.length} printRef={printRef} onCountChange={setCanPrint} env={envSettings || DEFAULT_ENV_SETTINGS} setEnv={setEnvSettings} />
      </div>
    </Page>
  );
}

// ── Envelope size picker with visual preview + per-printer alignment ──
function EnvelopePicker({ T, recipients, orgInfo, logo, totalRecip, printRef, onCountChange, env, setEnv }) {
  // mode: "out" = mail to members (return corner = society) · "remit" = envelopes
  // members mail BACK — recipient block is the society, return corner is the member.
  const [mode, setMode] = useState("out");
  const [showLogo, setShowLogo] = useState(true);
  const [sizeId, setSizeId] = useState("no10");
  const [isCustom, setIsCustom] = useState(false);
  const [custom, setCustom] = useState({ w: 9.5, h: 4.125 });
  const [showReturn, setShowReturn] = useState(true);
  const [showAlign, setShowAlign] = useState(false);
  const o = orgInfo || {};
  const e = env || DEFAULT_ENV_SETTINGS;
  const setOne = (k, v) => setEnv && setEnv({ ...e, [k]: v });
  const nudge = (k, d) => setOne(k, Math.round(((Number(e[k]) || 0) + d) * 100) / 100);

  const baseSize = isCustom
    ? { id: "custom", name: "Custom size", w: Number(custom.w) || 1, h: Number(custom.h) || 1 }
    : (ENVELOPE_SIZES.find((s) => s.id === sizeId) || ENVELOPE_SIZES[0]);
  // Page dimensions sent to the printer. In portrait feed the sheet is rotated 90°.
  const pageW = e.portrait ? baseSize.h : baseSize.w;
  const pageH = e.portrait ? baseSize.w : baseSize.h;
  const size = baseSize;

  const returnLines = [o.name, orgAddressLine(o)].filter(Boolean);
  const remit = mode === "remit";
  const logoOn = showLogo && !!logo;
  const contactAddr = (c) => `<div>${addrLine1(c)}${addrLine2(c) ? "<br>" + addrLine2(c) : ""}</div><div>${[addrCity(c), addrState(c)].filter(Boolean).join(", ")} ${addrZip(c)}</div>`;
  const recipBlock = (c) => remit
    ? `<div class="rname">${o.name || ""}</div><div>${orgAddressLine(o) || ""}</div>`
    : `<div class="rname">${fullName(c)}</div>${contactAddr(c)}`;
  // Return corner: outbound = society (with optional logo) · remit = the member's own address
  const retBlock = (c) => {
    if (remit) return `<div class="rtxt"><div>${fullName(c)}</div>${contactAddr(c)}</div>`;
    const img = logoOn ? `<img class="rlogo" src="${logo}" alt="" />` : "";
    return `${img}<div class="rtxt">${returnLines.map((l) => `<div>${l}</div>`).join("")}</div>`;
  };

  // base positions (inches) + per-printer offsets
  const retTop = 0.3 + (Number(e.retY) || 0), retLeft = 0.35 + (Number(e.retX) || 0);
  const toX = Number(e.toX) || 0, toY = Number(e.toY) || 0;

  const pageCSS = (w, h) => `@page { size: ${w}in ${h}in; margin: 0; }`;
  const envCSS = (w, h) => `
    html, body { margin:0; padding:0; }
    .label-sheet{ font-family:Inter,system-ui,sans-serif; color:#0f172a; }
    .label-sheet .env{ position:relative; width:${w}in; height:calc(${h}in - 0.03in); box-sizing:border-box; overflow:hidden; page-break-after:always; break-after:page; page-break-inside:avoid; break-inside:avoid; }
    .label-sheet .env + .env{ page-break-before:always; break-before:page; }
    .label-sheet .env:last-child{ page-break-after:auto; break-after:auto; }
    .label-sheet .ret{ position:absolute; top:${retTop}in; left:${retLeft}in; font-size:10px; line-height:1.3; color:#0f172a; display:flex; align-items:flex-start; gap:0.08in; }
    .label-sheet .ret .rlogo{ max-height:0.45in; max-width:0.9in; object-fit:contain; display:block; }
    .label-sheet .to{ position:absolute; left:calc(50% + ${toX}in); top:calc(55% + ${toY}in); transform:translate(-50%,-50%); text-align:left; font-size:13px; line-height:1.4; min-width:3in; }
    .label-sheet .to .rname{ font-weight:700; }
    @media screen { .label-sheet .env{ outline:1px dashed #cbd5e1; outline-offset:-1px; margin:0 auto 12px; background:#fff; } }`;

  const printEnvelopes = () => {
    const pages = recipients.map((c) => {
      const ret = showReturn && (remit || returnLines.length) ? `<div class="ret">${retBlock(c)}</div>` : "";
      return `<div class="env">${ret}<div class="to">${recipBlock(c)}</div></div>`;
    }).join("");
    const body = `<style>${pageCSS(pageW, pageH)}${envCSS(pageW, pageH)}</style><div class="label-sheet">${pages}</div>`;
    printHTML(`${remit ? "Remittance envelopes" : "Envelopes"} — ${size.name}`, body);
  };

  // One test page: a ruled grid + crosshairs where the two address blocks land,
  // so the user can see exactly where text prints and nudge it without wasting a batch.
  const printAlignTest = () => {
    const grid = []; // vertical & horizontal inch lines
    for (let x = 1; x <= Math.floor(pageW); x++) grid.push(`<div class="vline" style="left:${x}in"><span>${x}"</span></div>`);
    for (let y = 1; y <= Math.floor(pageH); y++) grid.push(`<div class="hline" style="top:${y}in"><span>${y}"</span></div>`);
    const sampleC = recipients[0] || { first: "Sample", last: "Recipient", addr1: "123 Main St", city: "Dickinson", state: "TX", zip: "77539" };
    const ret = showReturn && (remit || returnLines.length)
      ? `<div class="ret"><div class="cross"></div>${retBlock(sampleC)}</div>` : "";
    const to = `<div class="to"><div class="cross"></div>${recipBlock(sampleC)}</div>`;
    const body = `<style>
      ${pageCSS(pageW, pageH)}
      .label-sheet{ font-family:Inter,system-ui,sans-serif; color:#0f172a; }
      html, body { margin:0; padding:0; }
      .label-sheet .env{ position:relative; width:${pageW}in; height:calc(${pageH}in - 0.03in); box-sizing:border-box; overflow:hidden; }
      .label-sheet .ret{ position:absolute; top:${retTop}in; left:${retLeft}in; font-size:10px; line-height:1.3; display:flex; align-items:flex-start; gap:0.08in; }
      .label-sheet .ret .rlogo{ max-height:0.45in; max-width:0.9in; object-fit:contain; display:block; }
      .label-sheet .to{ position:absolute; left:calc(50% + ${toX}in); top:calc(55% + ${toY}in); transform:translate(-50%,-50%); text-align:left; font-size:13px; line-height:1.4; min-width:3in; }
      .label-sheet .to .rname{ font-weight:700; }
      .label-sheet .vline{ position:absolute; top:0; bottom:0; width:0; border-left:0.5px solid #cbd5e1; }
      .label-sheet .hline{ position:absolute; left:0; right:0; height:0; border-top:0.5px solid #cbd5e1; }
      .label-sheet .vline span,.label-sheet .hline span{ position:absolute; font-size:7px; color:#94a3b8; }
      .label-sheet .vline span{ top:0.05in; left:2px; }
      .label-sheet .hline span{ left:0.05in; top:1px; }
      .label-sheet .cross{ position:absolute; left:-6px; top:-6px; width:12px; height:12px; }
      .label-sheet .cross::before,.label-sheet .cross::after{ content:""; position:absolute; background:#dc2626; }
      .label-sheet .cross::before{ left:5px; top:0; width:1px; height:12px; }
      .label-sheet .cross::after{ top:5px; left:0; height:1px; width:12px; }
      .label-sheet .note{ position:absolute; bottom:0.15in; left:0.35in; font-size:8px; color:#94a3b8; }
    </style><div class="label-sheet"><div class="env">${grid.join("")}${ret}${to}<div class="note">Alignment test — ${size.name} (${pageW}" × ${pageH}"${e.portrait ? ", portrait feed" : ""}). Red crosshairs mark each block's anchor. Grid lines are 1" apart.</div></div></div>`;
    printHTML(`Envelope alignment test — ${size.name}`, body);
  };

  if (printRef) printRef.current = printEnvelopes;
  React.useEffect(() => { if (onCountChange) onCountChange(recipients.length); }, [recipients.length, onCountChange]);

  const scale = 46;
  const sample = recipients[0];
  const inputStyle = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, marginBottom: 14, boxSizing: "border-box" };
  // preview uses the same rotation + offset math as print
  const pvW = e.portrait ? size.h : size.w, pvH = e.portrait ? size.w : size.h;

  const NudgePad = ({ label, xKey, yKey }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
      <div style={{ flex: 1, fontSize: 13, color: T.text }}>{label}<div style={{ fontSize: 11, color: T.textMuted }}>{(Number(e[xKey]) || 0) >= 0 ? "+" : ""}{(Number(e[xKey]) || 0).toFixed(2)}" across · {(Number(e[yKey]) || 0) >= 0 ? "+" : ""}{(Number(e[yKey]) || 0).toFixed(2)}" down</div></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 26px)", gridTemplateRows: "repeat(3, 26px)", gap: 2 }}>
        <span></span><NB onClick={() => nudge(yKey, -0.05)}>↑</NB><span></span>
        <NB onClick={() => nudge(xKey, -0.05)}>←</NB><NB onClick={() => { setOne(xKey, 0); setOne(yKey, 0); }} title="Reset">•</NB><NB onClick={() => nudge(xKey, 0.05)}>→</NB>
        <span></span><NB onClick={() => nudge(yKey, 0.05)}>↓</NB><span></span>
      </div>
    </div>
  );
  const NB = ({ onClick, children, title }) => (
    <button onClick={onClick} title={title} style={{ width: 26, height: 26, border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, fontSize: 13, cursor: "pointer", display: "grid", placeItems: "center", padding: 0 }}>{children}</button>
  );

  return (
    <Panel T={T} title="Envelopes" head={<Badge T={T} tone={T.accent}>{recipients.length} envelope{recipients.length === 1 ? "" : "s"}</Badge>}>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={() => setIsCustom(false)} style={btn(T, !isCustom ? "primary" : "secondary", "sm")}>Standard size</button>
        <button onClick={() => setIsCustom(true)} style={btn(T, isCustom ? "primary" : "secondary", "sm")}>Custom size</button>
      </div>
      {!isCustom ? (
        <select value={sizeId} onChange={(e2) => setSizeId(e2.target.value)} style={inputStyle}>
          {ENVELOPE_SIZES.map((s) => <option key={s.id} value={s.id}>{s.name} — {s.w}" × {s.h}"</option>)}
        </select>
      ) : (
        <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
          <Field T={T} label="Width (in)" value={custom.w} onChange={(v) => setCustom({ ...custom, w: v })} type="number" />
          <Field T={T} label="Height (in)" value={custom.h} onChange={(v) => setCustom({ ...custom, h: v })} type="number" />
        </div>
      )}

      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        <button onClick={() => setMode("out")} style={{ ...btn(T, mode === "out" ? "primary" : "secondary", "sm"), flex: 1 }}>Mail to members</button>
        <button onClick={() => setMode("remit")} style={{ ...btn(T, mode === "remit" ? "primary" : "secondary", "sm"), flex: 1 }}>Remittance (back to us)</button>
      </div>
      {remit && <p style={{ ...tiny(T), marginTop: -6, marginBottom: 10 }}>Addressed to <strong>{o.name || "your organization"}</strong>; each member's own address prints in the return corner. Tuck one into a renewal or invoice mailing so sending money back is effortless.</p>}
      <label style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10, cursor: "pointer" }}>
        <input type="checkbox" checked={showReturn} onChange={(e2) => setShowReturn(e2.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
        <span style={{ fontSize: 13.5, color: T.text }}>{remit ? "Print member's address in the return corner" : `Print return address ${returnLines.length ? "" : "(set it under Settings → Organization)"}`}</span>
      </label>
      {!remit && (
        <label style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10, cursor: logo ? "pointer" : "not-allowed", opacity: logo ? 1 : 0.55 }}>
          <input type="checkbox" disabled={!logo} checked={logoOn} onChange={(e2) => setShowLogo(e2.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
          <span style={{ fontSize: 13.5, color: T.text }}>Include the society logo in the return corner{logo ? "" : " (upload one under Letters → Headers)"}</span>
        </label>
      )}
      <label style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 14, cursor: "pointer" }}>
        <input type="checkbox" checked={!!e.portrait} onChange={(e2) => setOne("portrait", e2.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
        <span style={{ fontSize: 13.5, color: T.text }}>Portrait feed (short edge first)</span>
      </label>

      <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 7 }}>Preview ({size.name}, {pvW}" × {pvH}"). One envelope per page:</div>
      <div style={{ background: T.surfaceAlt, borderRadius: T.radiusMd, padding: 12, display: "flex", justifyContent: "center", marginBottom: 12, overflow: "auto" }}>
        <div style={{ position: "relative", width: pvW * scale, height: pvH * scale, background: "#fff", boxShadow: T.shadow, borderRadius: 3, flexShrink: 0 }}>
          {showReturn && (remit ? !!sample : returnLines.length > 0) && (
            <div style={{ position: "absolute", top: retTop * scale, left: retLeft * scale, fontSize: 8.5, lineHeight: 1.3, color: "#0f172a", display: "flex", alignItems: "flex-start", gap: 4 }}>
              {!remit && logoOn && <img src={logo} alt="" style={{ maxHeight: 0.45 * scale, maxWidth: 0.9 * scale, objectFit: "contain" }} />}
              <div>
                {remit
                  ? <><div>{fullName(sample)}</div><div>{addrLine1(sample)}</div><div>{[addrCity(sample), addrState(sample)].filter(Boolean).join(", ")} {addrZip(sample)}</div></>
                  : returnLines.map((l, i) => <div key={i}>{l}</div>)}
              </div>
            </div>
          )}
          <div style={{ position: "absolute", left: `calc(50% + ${toX * scale}px)`, top: `calc(55% + ${toY * scale}px)`, transform: "translate(-50%,-50%)", fontSize: 10.5, lineHeight: 1.35, color: "#0f172a", textAlign: "left", whiteSpace: "nowrap" }}>
            {remit ? (
              <><div style={{ fontWeight: 700 }}>{o.name || "Your organization"}</div><div>{orgAddressLine(o)}</div></>
            ) : sample ? (
              <><div style={{ fontWeight: 700 }}>{fullName(sample)}</div><div>{addrLine1(sample)}</div><div>{[addrCity(sample), addrState(sample)].filter(Boolean).join(", ")} {addrZip(sample)}</div></>
            ) : <span style={{ color: "#cbd5e1" }}>No addressed contacts in this group</span>}
          </div>
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10, marginBottom: 6 }}>
        <button onClick={() => setShowAlign((s) => !s)} style={{ ...linkBtn(T), fontSize: 13 }}>{showAlign ? "▾" : "▸"} Printer alignment {(e.retX || e.retY || e.toX || e.toY) ? "(adjusted)" : ""}</button>
      </div>
      {showAlign && (
        <div style={{ background: T.surfaceAlt, borderRadius: T.radiusMd, padding: "4px 14px 14px", marginBottom: 12 }}>
          <p style={{ ...tiny(T), marginTop: 10 }}>Every printer feeds envelopes a little differently. Print the test page, see where the text lands against the inch grid, then nudge each block until it's where you want. Each tap moves it 1/20" (0.05"). The setting is saved for next time.</p>
          <button onClick={printAlignTest} style={{ ...btn(T, "secondary", "sm"), marginBottom: 6 }}>Print alignment test page</button>
          <NudgePad label="Return address" xKey="retX" yKey="retY" />
          <NudgePad label="Recipient address" xKey="toX" yKey="toY" />
          <button onClick={() => setEnv && setEnv({ ...DEFAULT_ENV_SETTINGS, portrait: e.portrait })} style={{ ...linkBtn(T), fontSize: 12, marginTop: 8 }}>Reset all offsets</button>
        </div>
      )}

      <div style={{ fontSize: 12, color: T.textMuted }}>
        {recipients.length} envelope{recipients.length === 1 ? "" : "s"}{totalRecip - recipients.length > 0 ? `, ${totalRecip - recipients.length} skipped (no address)` : ""}. Load envelopes into your printer's manual feed and set the printer's paper size to match. Print one as a test first.
      </div>
    </Panel>
  );
}

// ════ DOCUMENT CENTER ════
// Real files stored on disk (userData/documents) via the Electron bridge; only
// metadata lives in app state. Add → native file picker copies the file in;
// click a row → opens it in the OS default app; delete → removes the file too.
// ── Password Vault ───────────────────────────────────────────────────────────
// Stores logins for things the Society uses outside Hestia itself — the
// hosting control panel, social media accounts, the bank's online portal,
// domain registrar, etc. Passwords are encrypted at rest by Windows' own
// secure storage (the exact same mechanism already protecting mail account
// passwords) and are NEVER held in memory or on screen except when explicitly
// revealed one entry at a time. Nothing here is part of the regular
// contacts/donations data — it lives in its own encrypted file and travels
// with backups separately (see Settings → Backup & Restore).
function PasswordVault({ T }) {
  const hasApi = !!(typeof window !== "undefined" && window.api && window.api.vaultList);
  const [entries, setEntries] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(null); // entry being added/edited, or {} for new
  const [revealed, setRevealed] = useState({}); // id -> plaintext, only while shown
  const [busy, setBusy] = useState(null);
  // Master-password gate — separate from entry encryption. "checking" while we
  // find out if one exists; "setup" if none is set yet; "locked" until the
  // right password is entered; "unlocked" for the rest of this session (this
  // resets to locked every time you leave and come back to this page, and on
  // every app restart — it is never remembered between sessions).
  const [gate, setGate] = useState("checking");
  const [changingPw, setChangingPw] = useState(false);

  React.useEffect(() => {
    (async () => {
      if (!hasApi || !window.api.vaultHasMasterPassword) { setGate("unlocked"); return; } // browser preview
      const r = await window.api.vaultHasMasterPassword();
      setGate(r && r.ok && r.data ? "locked" : "setup");
    })();
  }, []);

  const load = async () => {
    if (!hasApi) { setLoaded(true); return; }
    const r = await window.api.vaultList();
    if (r && r.ok) setEntries(r.data || []);
    setLoaded(true);
  };
  React.useEffect(() => { if (gate === "unlocked") load(); }, [gate]);

  const filtered = entries.filter((e) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [e.title, e.username, e.url, e.category, e.notes].some((v) => (v || "").toLowerCase().includes(s));
  }).sort((a, b) => (a.title || "").localeCompare(b.title || ""));

  const toggleReveal = async (id) => {
    if (revealed[id]) { setRevealed((r) => { const n = { ...r }; delete n[id]; return n; }); return; }
    if (!hasApi) return;
    const r = await window.api.vaultReveal({ id });
    if (r && r.ok) setRevealed((prev) => ({ ...prev, [id]: r.data }));
    else appAlert("Could not reveal that password: " + ((r && r.error) || "unknown error"));
  };
  const copyPassword = async (id) => {
    if (!hasApi) return;
    const r = await window.api.vaultReveal({ id });
    if (r && r.ok && navigator.clipboard) { navigator.clipboard.writeText(r.data); appAlert("Password copied to the clipboard."); }
    else if (!(r && r.ok)) appAlert("Could not copy that password: " + ((r && r.error) || "unknown error"));
  };
  const doDelete = (e) => {
    appConfirm(`Delete the saved login for "${e.title}"? This cannot be undone.`).then(async (ok) => {
      if (!ok || !hasApi) return;
      setBusy(e.id);
      const r = await window.api.vaultRemove({ id: e.id });
      setBusy(null);
      if (r && r.ok) setEntries((prev) => prev.filter((x) => x.id !== e.id));
      else appAlert("Could not delete: " + ((r && r.error) || "unknown error"));
    });
  };

  if (gate === "checking") {
    return <Page T={T} title="Password Vault" help={HELP.vault} sub="Logins for things the Society uses outside Hestia — hosting, social media, banking portals, and more."><p style={{ fontSize: 13, color: T.textMuted }}>Loading…</p></Page>;
  }
  if (gate === "setup" || gate === "locked") {
    return <Page T={T} title="Password Vault" help={HELP.vault} sub="Logins for things the Society uses outside Hestia — hosting, social media, banking portals, and more.">
      <VaultLockScreen T={T} mode={gate} onUnlocked={() => setGate("unlocked")} onReset={() => setGate("setup")} />
    </Page>;
  }

  return (
    <Page T={T} title="Password Vault" help={HELP.vault} sub="Logins for things the Society uses outside Hestia — hosting, social media, banking portals, and more.">
      <div style={{ display: "flex", gap: 10, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px", minWidth: 200 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vault…" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
        </div>
        <button onClick={() => setChangingPw(true)} style={btn(T, "secondary")}>Change password</button>
        <button onClick={() => { setRevealed({}); setGate("locked"); }} style={btn(T, "secondary")}>🔒 Lock now</button>
        <button onClick={() => setEditing({})} style={btn(T)}>+ Add login</button>
      </div>

      {!hasApi && (
        <div style={{ background: T.orangeSoft || "#fff7ed", border: `1px solid ${T.orange || "#c2410c"}55`, borderRadius: T.radiusMd, padding: "12px 16px", fontSize: 13, color: T.text, marginBottom: 16 }}>
          The vault only works in the installed desktop app — this browser preview has no secure storage to encrypt passwords with.
        </div>
      )}

      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, overflow: "hidden" }}>
        {loaded && filtered.length === 0 && (
          <div style={{ padding: 28, textAlign: "center", color: T.textDim, fontSize: 13.5 }}>
            {entries.length === 0 ? "No saved logins yet. Click \u201c+ Add login\u201d to store your first one." : "No logins match your search."}
          </div>
        )}
        {filtered.map((e, i) => (
          <div key={e.id} style={{ padding: "14px 16px", borderBottom: i < filtered.length - 1 ? `1px solid ${T.border}` : "none" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: T.text }}>{e.title}{e.category && <span style={{ marginLeft: 8 }}><Badge T={T}>{e.category}</Badge></span>}</div>
                {e.username && <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 2 }}>{e.username}</div>}
                {e.url && /^https?:\/\//i.test(e.url.trim()) && <a href={e.url.trim()} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: T.accent, marginTop: 2, display: "inline-block" }}>{e.url}</a>}
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button onClick={() => setEditing(e)} style={{ ...linkBtn(T), fontSize: 12 }}>Edit</button>
                <button onClick={() => doDelete(e)} disabled={busy === e.id} style={{ ...linkBtn(T), color: T.red, fontSize: 12 }}>Delete</button>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, padding: "7px 10px" }}>
              <span style={{ fontFamily: "monospace", fontSize: 13, color: T.text, flex: 1, letterSpacing: revealed[e.id] ? "normal" : "2px" }}>
                {revealed[e.id] || "••••••••••••"}
              </span>
              <button onClick={() => toggleReveal(e.id)} style={{ ...linkBtn(T), fontSize: 11.5, fontWeight: 700 }}>{revealed[e.id] ? "HIDE" : "SHOW"}</button>
              <button onClick={() => copyPassword(e.id)} style={{ ...linkBtn(T), fontSize: 11.5, fontWeight: 700 }}>COPY</button>
            </div>
            {e.notes && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8, whiteSpace: "pre-wrap" }}>{e.notes}</div>}
          </div>
        ))}
      </div>

      <p style={{ fontSize: 11.5, color: T.textDim, lineHeight: 1.6, marginTop: 16 }}>
        Passwords are encrypted using Windows' own secure storage, tied to this computer and Windows account. This means a backup restored on a different computer, or after a Windows reinstall, may need passwords re-entered here; nothing else is affected.
      </p>

      {editing && <VaultEntryModal T={T} initial={editing} hasApi={hasApi} onSaved={(saved) => {
        setEntries((prev) => prev.some((x) => x.id === saved.id) ? prev.map((x) => x.id === saved.id ? saved : x) : [...prev, saved]);
        setEditing(null);
      }} onClose={() => setEditing(null)} />}
      {changingPw && <VaultChangePasswordModal T={T} onClose={() => setChangingPw(false)} />}
    </Page>
  );
}

function VaultLockScreen({ T, mode, onUnlocked, onReset }) {
  const isSetup = mode === "setup";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr(null);
    if (isSetup) {
      if (password.length < 4) { setErr("Choose a longer password."); return; }
      if (password !== confirm) { setErr("Passwords don't match."); return; }
      setBusy(true);
      const r = await window.api.vaultSetMasterPassword({ newPassword: password });
      setBusy(false);
      if (r && r.ok) onUnlocked();
      else setErr((r && r.error) || "Could not set the password.");
    } else {
      setBusy(true);
      const r = await window.api.vaultVerifyMasterPassword({ password });
      setBusy(false);
      if (r && r.ok && r.data) onUnlocked();
      else setErr("Incorrect password.");
    }
  };
  const onKeyDown = (e) => { if (e.key === "Enter") submit(); };

  return (
    <div style={{ maxWidth: 380, margin: "40px auto", textAlign: "center" }}>
      <div style={{ fontSize: 38, marginBottom: 10 }}>🔒</div>
      <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 6 }}>{isSetup ? "Set up a vault password" : "Vault locked"}</div>
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, marginBottom: 20 }}>
        {isSetup
          ? "This password gates the vault every time you open it — separate from your Windows login, and separate from the encryption already protecting what's stored inside."
          : "Enter your vault password to continue."}
      </p>
      <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={onKeyDown} placeholder={isSetup ? "New vault password" : "Vault password"}
        style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 14, color: T.text, outline: "none", boxSizing: "border-box", marginBottom: isSetup ? 10 : 14, textAlign: "center" }} />
      {isSetup && (
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} onKeyDown={onKeyDown} placeholder="Confirm password"
          style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 14, color: T.text, outline: "none", boxSizing: "border-box", marginBottom: 14, textAlign: "center" }} />
      )}
      {err && <div style={{ fontSize: 12.5, color: T.red, marginBottom: 12 }}>{err}</div>}
      <button onClick={submit} disabled={busy || !password} style={{ ...btn(T), width: "100%", opacity: busy || !password ? 0.5 : 1 }}>{busy ? "Checking…" : isSetup ? "Set password" : "Unlock"}</button>
      {!isSetup && <VaultForgotPassword T={T} onReset={onReset} />}
    </div>
  );
}

// "Forgot password" — clears the gate so a new one can be set, but never
// touches the stored entries or their encryption (see resetMasterPassword in
// electron/vault/storage.js). Gated behind a typed confirmation so it can't be
// used as an accidental or casual bypass.
function VaultForgotPassword({ T, onReset }) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const doReset = async () => {
    const r = await window.api.vaultResetMasterPassword();
    if (r && r.ok) onReset();
  };
  if (!open) return <button onClick={() => setOpen(true)} style={{ ...linkBtn(T), fontSize: 12, marginTop: 14 }}>Forgot your password?</button>;
  return (
    <div style={{ marginTop: 16, padding: 14, border: `1px solid ${T.red || "#dc2626"}55`, borderRadius: T.radiusMd, background: (T.red || "#dc2626") + "0f", textAlign: "left" }}>
      <p style={{ fontSize: 12.5, color: T.text, lineHeight: 1.55, margin: "0 0 10px" }}>This removes the vault password so you can set a new one. Your saved logins are not affected or deleted — they're protected by Windows' own encryption regardless of this password.</p>
      <p style={{ fontSize: 11.5, color: T.textMuted, margin: "0 0 8px" }}>Type RESET to confirm:</p>
      <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13, color: T.text, outline: "none", boxSizing: "border-box", marginBottom: 10 }} />
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => setOpen(false)} style={btn(T, "secondary", "sm")}>Cancel</button>
        <button onClick={doReset} disabled={confirmText !== "RESET"} style={{ ...btn(T), background: T.red || "#dc2626", opacity: confirmText === "RESET" ? 1 : 0.5 }}>Reset password</button>
      </div>
    </div>
  );
}

function VaultChangePasswordModal({ T, onClose }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (t) => <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{t}</label>;

  const submit = async () => {
    setErr(null);
    if (next.length < 4) { setErr("Choose a longer password."); return; }
    if (next !== confirm) { setErr("New passwords don't match."); return; }
    setBusy(true);
    const r = await window.api.vaultSetMasterPassword({ newPassword: next, currentPassword: current });
    setBusy(false);
    if (r && r.ok) { appAlert("Vault password changed."); onClose(); }
    else setErr((r && r.error) || "Could not change the password.");
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 26, width: 380, maxWidth: "95vw" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800, marginBottom: 16 }}>Change vault password</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>{lbl("Current password")}<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} style={fs} autoFocus /></div>
          <div>{lbl("New password")}<input type="password" value={next} onChange={(e) => setNext(e.target.value)} style={fs} /></div>
          <div>{lbl("Confirm new password")}<input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} style={fs} /></div>
        </div>
        {err && <div style={{ fontSize: 12.5, color: T.red, marginTop: 10 }}>{err}</div>}
        <div style={{ display: "flex", gap: 10, marginTop: 20, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={submit} disabled={busy} style={btn(T)}>{busy ? "Saving…" : "Change password"}</button>
        </div>
      </div>
    </div>
  );
}

function VaultEntryModal({ T, initial, hasApi, onSaved, onClose }) {
  const isNew = !initial.id;
  const [title, setTitle] = useState(initial.title || "");
  const [username, setUsername] = useState(initial.username || "");
  const [password, setPassword] = useState(""); // always starts blank — never prefilled with a decrypted secret
  const [url, setUrl] = useState(initial.url || "");
  const [category, setCategory] = useState(initial.category || "");
  const [notes, setNotes] = useState(initial.notes || "");
  const [saving, setSaving] = useState(false);
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{text}</label>;

  const generate = async () => {
    if (!hasApi) return;
    const r = await window.api.vaultGeneratePassword({ length: 20 });
    if (r && r.ok) setPassword(r.data);
  };
  const save = async () => {
    if (!title.trim()) { appAlert("Give this login a name first — e.g. the service or site it's for."); return; }
    if (isNew && !password) { appAlert("Enter a password (or use Generate) for a new login."); return; }
    if (!hasApi) { onClose(); return; }
    setSaving(true);
    const r = isNew
      ? await window.api.vaultAdd({ title: title.trim(), username, password, url, category, notes })
      : await window.api.vaultUpdate({ id: initial.id, patch: { title: title.trim(), username, url, category, notes, ...(password ? { password } : {}) } });
    setSaving(false);
    if (r && r.ok) onSaved(r.data);
    else appAlert("Could not save: " + ((r && r.error) || "unknown error"));
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 28, width: 420, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 18 }}>{isNew ? "Add login" : "Edit login"}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          <div>{lbl("Name")}<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. SiteGround Hosting" style={fs} autoFocus /></div>
          <div>{lbl("Username / email")}<input value={username} onChange={(e) => setUsername(e.target.value)} style={fs} /></div>
          <div>
            {lbl(isNew ? "Password" : "Password (leave blank to keep the current one)")}
            <div style={{ display: "flex", gap: 8 }}>
              <PasswordInput T={T} value={password} onChange={setPassword} placeholder={isNew ? "" : "•••••••••••• (unchanged)"} style={fs} />
              <button type="button" onClick={generate} style={{ ...btn(T, "secondary", "sm"), flexShrink: 0 }}>Generate</button>
            </div>
          </div>
          <div>{lbl("Website (optional)")}<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" style={fs} /></div>
          <div>{lbl("Category (optional)")}<input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Hosting, Social media, Banking" style={fs} /></div>
          <div>{lbl("Notes (optional)")}<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} style={{ ...fs, resize: "vertical" }} /></div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 22, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} disabled={saving} style={btn(T)}>{saving ? "Saving\u2026" : "Save"}</button>
        </div>
      </div>
    </div>
  );
}

function Documents({ T, documents, setDocuments, categories, setCategories, folders, setFolders, grants, contacts, events, activityLog }) {
  const [q, setQ] = useState("");
  const [activeFolder, setActiveFolder] = useState("all"); // "all" | "unfiled" | folderId
  const [tagFilter, setTagFilter] = useState("");
  const [sortBy, setSortBy] = useState("added"); // added | name | size | ext | expiry
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(() => new Set());
  const [root, setRoot] = useState(null);
  const [editDoc, setEditDoc] = useState(null);    // doc open in the details editor
  const [versionsFor, setVersionsFor] = useState(null);
  const [newFolderFor, setNewFolderFor] = useState(undefined); // undefined=closed, null=top-level, id=subfolder
  const [newFolderName, setNewFolderName] = useState("");
  const [folderAction, setFolderAction] = useState(null); // { mode:"rename"|"delete", id, name }
  const hasBridge = !!(typeof window !== "undefined" && window.hestia && window.hestia.addDocument);

  // ---- one-time migration: seed folders from old categories, map files over ----
  React.useEffect(() => {
    if ((folders || []).length === 0 && (documents || []).some((d) => d.category && !d.folderId)) {
      const cats = categories && categories.length ? categories : DOC_CATEGORIES;
      const seeded = cats.map((c) => ({ id: "fold-" + c.key, name: c.label, parent: null }));
      setFolders(seeded);
      setDocuments((prev) => (prev || []).map((d) => d.folderId ? d : { ...d, folderId: d.category ? "fold-" + d.category : null }));
    }
  }, []); // run once

  React.useEffect(() => { if (hasBridge && window.hestia.getDocumentsRoot) window.hestia.getDocumentsRoot().then((r) => { if (r && r.ok) setRoot(r); }).catch(() => {}); }, [hasBridge]);

  const FOLDERS = folders || [];
  const docs = documents || [];
  const folderName = (id) => { const f = FOLDERS.find((x) => x.id === id); return f ? f.name : null; };
  const childFolders = (parent) => FOLDERS.filter((f) => (f.parent || null) === parent);
  // descendant folder ids (so a parent folder shows files in its subfolders too)
  const descendants = (id) => { const out = [id]; const walk = (p) => childFolders(p).forEach((c) => { out.push(c.id); walk(c.id); }); walk(id); return out; };

  const allTags = useMemo(() => { const s = new Set(); docs.forEach((d) => (d.tags || []).forEach((t) => s.add(t))); return [...s].sort(); }, [docs]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    // Compute the visible-folder set ONCE, not per document (was O(docs × folders)).
    const visible = (activeFolder !== "all" && activeFolder !== "unfiled") ? new Set(descendants(activeFolder)) : null;
    let list = docs.filter((d) => {
      // folder scope
      if (activeFolder === "unfiled") { if (d.folderId) return false; }
      else if (visible) { if (!visible.has(d.folderId)) return false; }
      if (tagFilter && !(d.tags || []).includes(tagFilter)) return false;
      if (ql) {
        const hay = `${d.name || ""} ${(d.tags || []).join(" ")} ${d.description || ""}`.toLowerCase();
        if (!hay.includes(ql)) return false;
      }
      return true;
    });
    list = list.slice().sort((a, b) => {
      if (sortBy === "name") return (a.name || "").localeCompare(b.name || "");
      if (sortBy === "size") return (Number(b.size) || 0) - (Number(a.size) || 0);
      if (sortBy === "ext") return (a.ext || "").localeCompare(b.ext || "");
      if (sortBy === "expiry") { const ea = a.expiry || "9999"; const eb = b.expiry || "9999"; return ea.localeCompare(eb); }
      return (b.added || "").localeCompare(a.added || ""); // newest first
    });
    return list;
  }, [docs, q, activeFolder, tagFilter, sortBy, FOLDERS]);

  const totalBytes = docs.reduce((a, d) => a + (Number(d.size) || 0), 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const expirySoon = docs.filter((d) => d.expiry && (new Date(d.expiry) - today) / 864e5 <= 30).length;

  // ---- file operations ----
  const addDocs = async () => {
    if (!hasBridge) { setErr("Adding files works in the installed desktop app."); return; }
    setBusy(true); setErr("");
    try {
      const r = await window.hestia.addDocument();
      if (r && r.ok && r.documents) {
        const folderId = (activeFolder !== "all" && activeFolder !== "unfiled") ? activeFolder : null;
        const stamped = r.documents.map((d) => ({ ...d, folderId, tags: d.tags || [], description: "", linkRef: null, expiry: "" }));
        setDocuments((prev) => [...stamped, ...(prev || [])]);
      } else if (r && r.error) setErr(r.error);
    } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  };
  const addVersion = async (d) => {
    if (!hasBridge || !window.hestia.addDocumentVersion) { setErr("Versioning works in the installed desktop app."); return; }
    setErr("");
    try {
      const r = await window.hestia.addDocumentVersion(d.name);
      if (r && r.ok && r.file) {
        setDocuments((prev) => prev.map((x) => x.id === d.id ? {
          ...x,
          history: [{ storedName: x.storedName, name: x.name, size: x.size, sizeLabel: x.sizeLabel, added: x.added, version: x.version || 1 }, ...(x.history || [])],
          name: x.name, storedName: r.file.storedName, ext: r.file.ext, size: r.file.size, sizeLabel: r.file.sizeLabel,
          added: r.file.added, version: (x.version || 1) + 1,
        } : x));
      } else if (r && r.error) setErr(r.error);
    } catch (e) { setErr(String(e)); }
  };
  const openDoc = async (storedName) => {
    if (!hasBridge) { setErr("Opening files works in the installed desktop app."); return; }
    const r = await window.hestia.openDocument(storedName);
    if (r && !r.ok) setErr(r.error || "Couldn't open that file.");
  };
  const patchDoc = (id, patch) => setDocuments((prev) => prev.map((d) => d.id === id ? { ...d, ...patch } : d));
  const removeDoc = async (d) => {
    if (!await appConfirm(`Remove "${d.name}"? This deletes the stored file (and earlier versions) from this computer.`)) return;
    const names = [d.storedName, ...((d.history || []).map((h) => h.storedName))].filter(Boolean);
    if (hasBridge) { try { await window.hestia.deleteDocument(names); } catch {} }
    setDocuments((prev) => prev.filter((x) => x.id !== d.id));
    setSel((s) => { const n = new Set(s); n.delete(d.id); return n; });
  };
  const bulkRemove = async () => {
    const chosen = docs.filter((d) => sel.has(d.id));
    if (chosen.length === 0 || !await appConfirm(`Remove ${chosen.length} document(s)? This deletes the stored files.`)) return;
    const names = chosen.flatMap((d) => [d.storedName, ...((d.history || []).map((h) => h.storedName))]).filter(Boolean);
    if (hasBridge) { try { await window.hestia.deleteDocument(names); } catch {} }
    setDocuments((prev) => prev.filter((x) => !sel.has(x.id)));
    setSel(new Set());
  };
  const bulkMove = (folderId) => { setDocuments((prev) => prev.map((d) => sel.has(d.id) ? { ...d, folderId } : d)); setSel(new Set()); };
  const openFolderOnDisk = () => { if (hasBridge) window.hestia.openDocumentsFolder(); };
  const chooseFolder = async () => {
    if (!hasBridge || !window.hestia.chooseDocumentsRoot) { setErr("Choosing a folder works in the installed desktop app."); return; }
    const r = await window.hestia.chooseDocumentsRoot();
    if (r && r.ok) { setRoot({ ok: true, dir: r.dir, isDefault: false }); setErr(""); if (r.moved) appAlert(`Moved ${r.moved} file(s) to the new folder.`); }
    else if (r && r.error) setErr(r.error);
  };
  const toggleSel = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allShownSelected = filtered.length > 0 && filtered.every((d) => sel.has(d.id));
  const toggleAll = () => setSel((s) => { if (allShownSelected) { const n = new Set(s); filtered.forEach((d) => n.delete(d.id)); return n; } return new Set([...s, ...filtered.map((d) => d.id)]); });

  // ---- folder operations ----
  const addFolder = () => {
    const name = newFolderName.trim(); if (!name) return;
    const id = "fold-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    setFolders([...FOLDERS, { id, name, parent: newFolderFor === null ? null : newFolderFor }]);
    setNewFolderName(""); setNewFolderFor(undefined);
  };
  // Open the styled confirmation modal instead of native prompt/confirm.
  const renameFolder = (id) => { const f = FOLDERS.find((x) => x.id === id); setFolderAction({ mode: "rename", id, name: f ? f.name : "" }); };
  const deleteFolder = (id) => { const f = FOLDERS.find((x) => x.id === id); setFolderAction({ mode: "delete", id, name: f ? f.name : "" }); };
  // Commit handlers invoked from the modal.
  const commitRename = () => {
    const { id, name } = folderAction;
    if (name && name.trim()) setFolders(FOLDERS.map((x) => x.id === id ? { ...x, name: name.trim() } : x));
    setFolderAction(null);
  };
  const commitDelete = () => {
    const { id } = folderAction;
    const kids = descendants(id);
    setDocuments((prev) => prev.map((d) => kids.includes(d.folderId) ? { ...d, folderId: null } : d));
    setFolders(FOLDERS.filter((f) => !kids.includes(f.id)));
    if (kids.includes(activeFolder)) setActiveFolder("all");
    setFolderAction(null);
  };

  const selStyle = { background: T.surface, color: T.text, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "8px 10px", fontSize: 13, fontFamily: "inherit" };
  // Folder counts, computed once per data change instead of re-scanning every
  // document for every folder row on every render (was O(folders × docs × folders)).
  // One pass over docs for direct counts, one tree walk to roll subtotals up.
  const folderCounts = useMemo(() => {
    const direct = new Map(); let unfiled = 0;
    for (const d of docs) { if (d.folderId) direct.set(d.folderId, (direct.get(d.folderId) || 0) + 1); else unfiled++; }
    const kidsOf = new Map();
    for (const f of FOLDERS) { const p = f.parent || null; if (!kidsOf.has(p)) kidsOf.set(p, []); kidsOf.get(p).push(f.id); }
    const totals = new Map();
    const walk = (id) => { let n = direct.get(id) || 0; for (const k of (kidsOf.get(id) || [])) n += walk(k); totals.set(id, n); return n; };
    for (const top of (kidsOf.get(null) || [])) walk(top);
    return { totals, unfiled };
  }, [docs, FOLDERS]);
  const countIn = (scope) => scope === "all" ? docs.length : scope === "unfiled" ? folderCounts.unfiled : (folderCounts.totals.get(scope) || 0);

  // Folder tree rows as a plain render function — NOT a component defined inside
  // this component (that gets a new identity every render, remounting the whole
  // tree on every keystroke in the search box).
  const renderFolderRows = (parent, depth) => childFolders(parent).flatMap((f) => {
    const isActive = activeFolder === f.id;
    return [
      <div key={f.id} onClick={() => setActiveFolder(f.id)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 8px", paddingLeft: 8 + depth * 14, borderRadius: T.radiusSm, cursor: "pointer", background: isActive ? T.accentSoft : "transparent", color: isActive ? T.accent : T.text, fontSize: 13 }}>
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>📁 {f.name}</span>
        <span style={{ fontSize: 11, color: T.textMuted }}>{countIn(f.id)}</span>
        <span onClick={(e) => { e.stopPropagation(); setNewFolderFor(f.id); }} title="Add sub-folder" style={{ cursor: "pointer", color: T.textMuted, fontSize: 13 }}>+</span>
        <span onClick={(e) => { e.stopPropagation(); renameFolder(f.id); }} title="Rename" style={{ cursor: "pointer", color: T.textMuted, fontSize: 12 }}>✎</span>
        <span onClick={(e) => { e.stopPropagation(); deleteFolder(f.id); }} title="Delete folder" style={{ cursor: "pointer", color: T.textDim, fontSize: 13 }}>✕</span>
      </div>,
      ...renderFolderRows(f.id, depth + 1),
    ];
  });

  const linkLabel = (ref) => {
    if (!ref) return null;
    if (ref.type === "grant") { const g = (grants || []).find((x) => x.id === ref.id); return g ? `Grant: ${g.funder}` : null; }
    if (ref.type === "contact") { const c = (contacts || []).find((x) => x.id === ref.id); return c ? `Contact: ${fullName(c)}` : null; }
    if (ref.type === "event") { const e = (events || []).find((x) => x.id === ref.id); return e ? `Event: ${e.name || e.title}` : null; }
    return null;
  };

  return (
    <Page T={T} title="Document Center" help={HELP.documents} sub="Central file library — folders, tags, notes, and version history."
      action={<>
        <button onClick={openFolderOnDisk} style={btn(T, "secondary")}>📂 Open folder</button>
        <button onClick={addDocs} disabled={busy} style={{ ...btn(T), opacity: busy ? 0.6 : 1 }}>{busy ? "Adding…" : "+ Add document"}</button>
      </>}>

      {err && <div style={{ background: T.redSoft, border: `1px solid ${T.red}`, color: T.red, borderRadius: T.radiusMd, padding: "9px 13px", fontSize: 13, marginBottom: 12 }}>{err}</div>}

      {root && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "7px 12px", marginBottom: 12, fontSize: 12.5 }}>
          <span style={{ color: T.textMuted }}>Stored in:</span>
          <span style={{ color: T.text, fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>{root.dir}{root.isDefault ? "  (default)" : ""}</span>
          <button onClick={chooseFolder} style={btn(T, "secondary", "sm")}>Choose folder…</button>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        {[{ label: "Documents", value: docs.length }, { label: "Folders", value: FOLDERS.length }, { label: "Total size", value: humanBytes(totalBytes) || "0 B" }, { label: "Expiring ≤30d", value: expirySoon, tone: expirySoon > 0 ? T.orange : undefined }].map((s, i) => (
          <div key={i} style={{ flex: "1 1 110px", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 13px" }}>
            <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600 }}>{s.label}</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 19, fontWeight: 800, lineHeight: 1.1, color: s.tone || T.text }}>{s.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "210px 1fr", gap: 14, alignItems: "start" }}>
        {/* folder sidebar */}
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>Folders</span>
            <button onClick={() => setNewFolderFor(null)} title="New top-level folder" style={{ ...btn(T, "secondary", "sm"), padding: "2px 8px" }}>+</button>
          </div>
          {[["all", "All documents"], ["unfiled", "Unfiled"]].map(([id, label]) => (
            <div key={id} onClick={() => setActiveFolder(id)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 8px", borderRadius: T.radiusSm, cursor: "pointer", background: activeFolder === id ? T.accentSoft : "transparent", color: activeFolder === id ? T.accent : T.text, fontSize: 13 }}>
              <span style={{ flex: 1 }}>{id === "all" ? "🗂️" : "📭"} {label}</span>
              <span style={{ fontSize: 11, color: T.textMuted }}>{countIn(id)}</span>
            </div>
          ))}
          <div style={{ height: 1, background: T.border, margin: "6px 0" }} />
          {renderFolderRows(null, 0)}
          {FOLDERS.length === 0 && <p style={{ fontSize: 11.5, color: T.textMuted, padding: "4px 8px", margin: 0 }}>No folders yet. Use + to add one.</p>}

          {newFolderFor !== undefined && (
            <div style={{ marginTop: 8, padding: 8, background: T.surfaceAlt, borderRadius: T.radiusSm }}>
              <div style={{ fontSize: 11, color: T.textMuted, marginBottom: 4 }}>{newFolderFor === null ? "New folder" : "New sub-folder in " + (folderName(newFolderFor) || "")}</div>
              <input autoFocus value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addFolder(); if (e.key === "Escape") { setNewFolderFor(undefined); setNewFolderName(""); } }} placeholder="Folder name" style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 6 }} />
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={addFolder} style={{ ...btn(T, "primary", "sm"), flex: 1 }}>Add</button>
                <button onClick={() => { setNewFolderFor(undefined); setNewFolderName(""); }} style={btn(T, "secondary", "sm")}>Cancel</button>
              </div>
            </div>
          )}
        </div>

        {/* file list */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, tag, or note…" style={{ ...selStyle, flex: "2 1 200px" }} />
            <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} style={{ ...selStyle, flex: "1 1 120px" }}>
              <option value="">All tags</option>
              {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={{ ...selStyle, flex: "1 1 120px" }}>
              <option value="added">Newest first</option>
              <option value="name">Name (A–Z)</option>
              <option value="size">Size (largest)</option>
              <option value="ext">File type</option>
              <option value="expiry">Expiry date</option>
            </select>
          </div>

          {sel.size > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: T.accentSoft, border: `1px solid ${T.accent}`, borderRadius: T.radiusMd, padding: "8px 12px", marginBottom: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: T.accent }}>{sel.size} selected</span>
              <span style={{ fontSize: 12.5, color: T.textMuted }}>Move to:</span>
              <select onChange={(e) => { if (e.target.value === "__unfiled") bulkMove(null); else if (e.target.value) bulkMove(e.target.value); e.target.value = ""; }} defaultValue="" style={{ ...selStyle, padding: "5px 8px", fontSize: 12.5 }}>
                <option value="">Choose folder…</option>
                <option value="__unfiled">Unfiled</option>
                {FOLDERS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <button onClick={bulkRemove} style={{ ...btn(T, "secondary", "sm"), color: T.red, borderColor: T.red }}>Delete</button>
              <button onClick={() => setSel(new Set())} style={linkBtn(T)}>Clear</button>
            </div>
          )}

          <Panel T={T} pad={0}>
            {filtered.length === 0 ? (
              <div style={{ padding: "34px 24px", textAlign: "center" }}>
                <div style={{ fontSize: 26, marginBottom: 8 }}>📄</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{docs.length === 0 ? "No documents yet" : "Nothing here"}</div>
                <div style={{ fontSize: 13, color: T.textMuted, marginTop: 4 }}>{docs.length === 0 ? "Add your first file to start the library." : "Try another folder, tag, or search."}</div>
              </div>
            ) : (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 14px", borderBottom: `1px solid ${T.border}`, fontSize: 12, color: T.textMuted }}>
                  <input type="checkbox" checked={allShownSelected} onChange={toggleAll} style={{ width: 15, height: 15, accentColor: T.accent }} />
                  <span>{filtered.length} document{filtered.length === 1 ? "" : "s"}{activeFolder !== "all" ? " in " + (activeFolder === "unfiled" ? "Unfiled" : folderName(activeFolder)) : ""}</span>
                </div>
                {filtered.map((d) => {
                  const vers = d.version || 1;
                  const hasHistory = (d.history || []).length > 0;
                  const exp = d.expiry ? Math.round((new Date(d.expiry) - today) / 864e5) : null;
                  const expTone = exp == null ? null : exp < 0 ? T.red : exp <= 30 ? T.orange : T.textMuted;
                  return (
                    <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 14px", borderTop: `1px solid ${T.border}`, background: sel.has(d.id) ? T.accentSoft : "transparent" }}>
                      <input type="checkbox" checked={sel.has(d.id)} onChange={() => toggleSel(d.id)} style={{ width: 15, height: 15, accentColor: T.accent, flexShrink: 0 }} />
                      <span onClick={() => openDoc(d.storedName)} style={{ fontSize: 18, flexShrink: 0, cursor: "pointer" }} title="Open">{docIcon(d.ext)}</span>
                      <div onClick={() => openDoc(d.storedName)} style={{ flex: 1, minWidth: 0, cursor: "pointer" }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {d.name}{vers > 1 && <span style={{ fontSize: 11, color: T.accent, marginLeft: 7, fontWeight: 700 }}>v{vers}</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: T.textMuted, display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" }}>
                          <span>{d.sizeLabel || humanBytes(d.size)}</span>
                          {d.added && <span>· {fmtDate((d.added || "").slice(0, 10))}</span>}
                          {hasHistory && <span>· {d.history.length + 1} versions</span>}
                          {linkLabel(d.linkRef) && <span>· 🔗 {linkLabel(d.linkRef)}</span>}
                          {exp != null && <span style={{ color: expTone }}>· ⏰ {exp < 0 ? `expired ${-exp}d ago` : exp === 0 ? "expires today" : `expires in ${exp}d`}</span>}
                          {(d.tags || []).map((t) => <span key={t} style={{ background: T.surfaceAlt, borderRadius: 99, padding: "1px 8px", fontSize: 10.5 }}>{t}</span>)}
                        </div>
                      </div>
                      <button onClick={() => setEditDoc(d)} title="Details, rename, tags, link, expiry" style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, color: T.text, cursor: "pointer", fontSize: 11.5, padding: "4px 9px" }}>Details</button>
                      {hasHistory && <button onClick={() => setVersionsFor(d)} title="Version history" style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, color: T.textMuted, cursor: "pointer", fontSize: 11, padding: "4px 7px" }}>History</button>}
                      <button onClick={() => removeDoc(d)} title="Remove" style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer", fontSize: 16, padding: 4 }}>✕</button>
                    </div>
                  );
                })}
              </>
            )}
          </Panel>
        </div>
      </div>

      {!hasBridge && <p style={{ fontSize: 12, color: T.textMuted, marginTop: 10 }}>Note: adding, opening, versioning, and choosing a folder work in the installed desktop app. This preview can't store real files.</p>}

      {/* details editor */}
      {editDoc && (() => {
        const d = docs.find((x) => x.id === editDoc.id) || editDoc;
        const set = (patch) => patchDoc(d.id, patch);
        const tagsStr = (d.tags || []).join(", ");
        return (
          <div onClick={() => setEditDoc(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}><span style={{ fontSize: 20 }}>{docIcon(d.ext)}</span> Document details</div>
              <label style={lbl(T)}>Name</label>
              <input value={d.name} onChange={(e) => set({ name: e.target.value })} style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 12 }} />
              <label style={lbl(T)}>Folder</label>
              <select value={d.folderId || ""} onChange={(e) => set({ folderId: e.target.value || null })} style={{ ...selStyle, width: "100%", marginBottom: 12 }}>
                <option value="">Unfiled</option>
                {FOLDERS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <label style={lbl(T)}>Tags (comma-separated)</label>
              <input value={tagsStr} onChange={(e) => set({ tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })} placeholder="e.g. 2026, audit, urgent" style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 12 }} />
              <label style={lbl(T)}>Notes</label>
              <textarea value={d.description || ""} onChange={(e) => set({ description: e.target.value })} rows={3} style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 12, resize: "vertical", fontFamily: "inherit" }} />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 150px" }}>
                  <label style={lbl(T)}>Linked to</label>
                  <select value={d.linkRef ? d.linkRef.type + ":" + d.linkRef.id : ""} onChange={(e) => { const v = e.target.value; set({ linkRef: v ? { type: v.split(":")[0], id: v.split(":").slice(1).join(":") } : null }); }} style={{ ...selStyle, width: "100%" }}>
                    <option value="">Nothing</option>
                    <optgroup label="Grants">{(grants || []).map((g) => <option key={g.id} value={"grant:" + g.id}>{g.funder}{g.program ? " — " + g.program : ""}</option>)}</optgroup>
                    <optgroup label="Contacts">{(contacts || []).slice(0, 200).map((c) => <option key={c.id} value={"contact:" + c.id}>{fullName(c)}</option>)}</optgroup>
                    <optgroup label="Events">{(events || []).map((ev) => <option key={ev.id} value={"event:" + ev.id}>{ev.name || ev.title}</option>)}</optgroup>
                  </select>
                </div>
                <div style={{ flex: "1 1 130px" }}>
                  <label style={lbl(T)}>Expiry / review date</label>
                  <input type="date" value={d.expiry || ""} onChange={(e) => set({ expiry: e.target.value })} style={{ ...selStyle, width: "100%", boxSizing: "border-box" }} />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 18 }}>
                <button onClick={() => { addVersion(d); }} style={btn(T, "secondary")}>+ New version</button>
                <button onClick={() => setEditDoc(null)} style={btn(T)}>Done</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* folder rename / delete confirmation */}
      {folderAction && (() => {
        const kids = descendants(folderAction.id);
        const affected = docs.filter((d) => kids.includes(d.folderId)).length;
        const subCount = kids.length - 1;
        return (
          <div onClick={() => setFolderAction(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "90px 20px", overflow: "auto" }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
              {folderAction.mode === "rename" ? (
                <>
                  <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Rename folder</div>
                  <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px" }}>Give this folder a new name.</p>
                  <input autoFocus value={folderAction.name} onChange={(e) => setFolderAction({ ...folderAction, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") setFolderAction(null); }} style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 18 }} />
                  <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                    <button onClick={() => setFolderAction(null)} style={btn(T, "secondary")}>Cancel</button>
                    <button onClick={commitRename} disabled={!folderAction.name.trim()} style={{ ...btn(T), opacity: folderAction.name.trim() ? 1 : 0.5 }}>Rename</button>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Delete folder?</div>
                  <p style={{ fontSize: 13.5, color: T.text, margin: "0 0 10px", lineHeight: 1.55 }}>Delete the folder <strong>"{folderAction.name}"</strong>{subCount > 0 ? ` and its ${subCount} sub-folder${subCount === 1 ? "" : "s"}` : ""}?</p>
                  {affected > 0 ? (
                    <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 18px", lineHeight: 1.55 }}>{affected} file{affected === 1 ? "" : "s"} {affected === 1 ? "is" : "are"} inside. {affected === 1 ? "It" : "They"} will move to <strong>Unfiled</strong> — your files are <strong>not</strong> deleted.</p>
                  ) : (
                    <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 18px" }}>This folder is empty.</p>
                  )}
                  <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                    <button onClick={() => setFolderAction(null)} style={btn(T, "secondary")}>Cancel</button>
                    <button onClick={commitDelete} style={{ ...btn(T), background: T.red, border: `1px solid ${T.red}` }}>Delete folder</button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* version history */}
      {versionsFor && (
        <div onClick={() => setVersionsFor(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px", overflow: "auto" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 2 }}>Version history</div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{versionsFor.name}</p>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
              <Badge T={T} tone={T.green}>Current</Badge>
              <span style={{ flex: 1, fontSize: 13 }}>v{versionsFor.version || 1} · {versionsFor.sizeLabel || humanBytes(versionsFor.size)}</span>
              <span style={{ fontSize: 11.5, color: T.textMuted }}>{versionsFor.added ? fmtDate((versionsFor.added || "").slice(0, 10)) : ""}</span>
              <button onClick={() => openDoc(versionsFor.storedName)} style={linkBtn(T)}>Open</button>
            </div>
            {(versionsFor.history || []).map((h, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                <span style={{ width: 56, fontSize: 12, color: T.textMuted }}>v{h.version || (versionsFor.history.length - i)}</span>
                <span style={{ flex: 1, fontSize: 12.5, color: T.textMuted }}>{h.sizeLabel || humanBytes(h.size)}</span>
                <span style={{ fontSize: 11.5, color: T.textMuted }}>{h.added ? fmtDate((h.added || "").slice(0, 10)) : ""}</span>
                <button onClick={() => openDoc(h.storedName)} style={linkBtn(T)}>Open</button>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
              <button onClick={() => setVersionsFor(null)} style={btn(T, "secondary")}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Activity Log */}
      {(() => {
        const log = activityLog || [];
        const ACTIVITY_ICONS = { renewal: "🔄", donation_deleted: "🗑️", donation_edited: "✏️", dues_deleted: "🗑️", dues_edited: "✏️" };
        const fmtTs = (ts) => { try { const d = new Date(ts); return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) + " " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); } catch { return ts || ""; } };
        return (
          <Panel T={T} title="Activity log" head={<span style={{ fontSize: 12, color: T.textMuted }}>{log.length} event{log.length === 1 ? "" : "s"}</span>}>
            {log.length === 0 ? (
              <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No activity recorded yet. Renewals, dues edits, and donation changes will appear here.</p>
            ) : log.slice(0, 200).map((e) => (
              <div key={e.id} style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}`, alignItems: "flex-start" }}>
                <span style={{ fontSize: 15, flexShrink: 0, marginTop: 1 }}>{ACTIVITY_ICONS[e.kind] || "📋"}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{e.who || "—"}</div>
                  <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 1, lineHeight: 1.4 }}>{e.desc}</div>
                </div>
                <div style={{ fontSize: 11, color: T.textMuted, whiteSpace: "nowrap", flexShrink: 0 }}>{fmtTs(e.ts)}</div>
              </div>
            ))}
          </Panel>
        );
      })()}
    </Page>
  );
}

// ════ REPORTS ════
// ── Reports Center ───────────────────────────────────────────────────────────
// One home for every report in Hestia. A left rail picks a family; the existing
// report engines render on the right (Reports for membership/contact + financial,
// SalesRecords for POS, VolHoursReport for volunteer hours) plus two lightweight
// report views defined below (Tasks, Grants). Nothing about the individual
// reports changed — this only gathers them.
// ── Annual Report: one-page board-ready summary of a year's activity ──
// ── Board Packet: meeting-prep printout ──
function BoardPacket({ T, contacts, donations, payments, volHours, events, grants, tasks, orgName }) {
  const [meetingDate, setMeetingDate] = useState(todayISO());
  const members = contacts.filter((c) => c.level);
  const due = members.filter((c) => c.status === "due" || c.status === "lapsed");
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const upcoming = (events || []).filter((e) => { const d = dayStart(e.date); return d && d >= now; }).sort((a, b) => (dayStart(a.date) || 0) - (dayStart(b.date) || 0)).slice(0, 10);
  const openTasks = (tasks || []).filter((t) => !t.done).sort((a, b) => (a.due || "z").localeCompare(b.due || "z")).slice(0, 15);
  const mo = new Date().toISOString().slice(0, 7);
  const monthDonations = (donations || []).filter((d) => (d.date || "").startsWith(mo)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const monthDues = (payments || []).filter((p) => p.src === "dues" && (p.date || "").startsWith(mo)).reduce((a, p) => a + (Number(p.amt) || 0), 0);
  const activeGrants = (grants || []).filter((g) => g.stage && g.stage !== "Declined" && g.stage !== "Closed");
  const printIt = () => {
    const row = (k, v) => '<div class="row"><span class="k">' + k + '</span><span>' + v + '</span></div>';
    const section = (title, content) => '<h2 style="font-size:14px;margin:18px 0 6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px">' + title + '</h2>' + content;
    printHTML("Board Packet — " + meetingDate,
      '<h1>' + (orgName || "Board Meeting") + '</h1>' +
      '<div class="sub">Meeting packet prepared ' + new Date().toLocaleDateString() + ' for ' + meetingDate + '</div>' +
      section("Membership", row("Total members", members.length) + row("Renewals due/lapsed", due.length) + (due.length ? '<div style="font-size:12px;margin-top:6px">' + due.slice(0, 10).map((c) => fullName(c) + " (" + c.status + ", renews " + (c.renews || "—") + ")").join("<br>") + (due.length > 10 ? "<br>… and " + (due.length - 10) + " more" : "") + '</div>' : "")) +
      section("Finances (this month)", row("Dues collected", money(monthDues)) + row("Donations received", money(monthDonations))) +
      section("Upcoming Events", upcoming.length ? upcoming.map((e) => '<div style="font-size:12px;margin:3px 0">' + (e.date || "") + " — " + (e.name || e.title || "") + " (" + (e.regs || []).length + " registered)</div>").join("") : '<div style="font-size:12px;color:#64748b">None scheduled.</div>') +
      section("Open Tasks", openTasks.length ? '<table style="width:100%;font-size:12px"><thead><tr><th style="text-align:left">Task</th><th>Due</th><th>Priority</th></tr></thead><tbody>' + openTasks.map((t) => '<tr><td>' + (t.title || "") + '</td><td>' + (t.due || "—") + '</td><td>' + (t.priority || "normal") + '</td></tr>').join("") + '</tbody></table>' : '<div style="font-size:12px;color:#64748b">All tasks complete.</div>') +
      (activeGrants.length ? section("Active Grants", activeGrants.map((g) => '<div style="font-size:12px;margin:3px 0">' + (g.funder || "") + " — " + (g.stage || "") + (g.amountAwarded ? " (" + money(g.amountAwarded) + ")" : "") + '</div>').join("")) : "")
    );
  };
  return (
    <Panel T={T} title="Board Packet">
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 12px" }}>Generate a printable meeting-prep packet: membership status, finances, upcoming events, open tasks, and active grants.</p>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
        <div style={{ flex: "0 0 auto" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Meeting date</label><input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} style={{ border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text }} /></div>
        <button onClick={printIt} style={btn(T)}>Print packet</button>
      </div>
    </Panel>
  );
}

function AnnualReport({ T, contacts, donations, payments, volHours, events, grants, orgName, year }) {
  const ctx = React.useContext(HestiaCtx);
  const [selectedYear, setSelectedYear] = useState(year || new Date().getFullYear());
  const yr = selectedYear;
  // normalize first: older records stored "Aug 12, 2026"-style dates
  const inYear = (d) => (toISODate(d) || d || "").startsWith(String(yr));
  const members = contacts.filter((c) => c.level);
  const active = members.filter((c) => c.status === "active" || c.status === "lifetime").length;
  const newMembers = members.filter((c) => inYear(c.joined)).length;
  const lapsed = members.filter((c) => c.status === "lapsed").length;
  const totalDonations = (donations || []).filter((d) => inYear(d.date) && !isInkind(d)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const inkindTotal = (donations || []).filter((d) => inYear(d.date) && isInkind(d)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const inkindCount = (donations || []).filter((d) => inYear(d.date) && isInkind(d)).length;
  const visitors = (ctx.visitorLog || []).filter((v) => inYear(v.date)).reduce((a, v) => a + visitorTotal(v), 0);
  const groupVisits = (ctx.visitorLog || []).filter((v) => inYear(v.date) && v.groupName).length;
  const researchAnswered = (ctx.researchRequests || []).filter((r) => inYear(r.answeredOn) || (r.status === "Answered" && inYear(r.received))).length;
  const donorCount = new Set((donations || []).filter((d) => inYear(d.date)).map((d) => d.contact)).size;
  const totalDues = (payments || []).filter((p) => p.src === "dues" && inYear(p.date)).reduce((a, p) => a + (Number(p.amt) || 0), 0);
  const volTotal = (volHours || []).filter((h) => inYear(h.date)).reduce((a, h) => a + (Number(h.hours) || 0), 0);
  const volCount = new Set((volHours || []).filter((h) => inYear(h.date)).map((h) => h.volId || h.volunteerId)).size; // hours are keyed volId (was reading a field that doesn't exist)
  const eventCount = (events || []).filter((e) => inYear(e.date)).length;
  const eventAttendees = (events || []).filter((e) => inYear(e.date)).reduce((a, e) => a + (e.regs || []).filter((r) => r.attended).length, 0);
  const grantTotal = (grants || []).filter((g) => g.amountAwarded > 0).reduce((a, g) => a + g.amountAwarded, 0);
  const row = (k, v) => '<div class="row"><span class="k">' + k + '</span><span>' + v + '</span></div>';
  const section = (title, rows) => '<h2 style="font-size:15px;margin:18px 0 6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px">' + title + '</h2>' + rows;
  const printIt = () => printHTML("Annual Report " + yr, '' +
    '<h1>' + (orgName || "Annual Report") + '</h1>' +
    '<div class="sub">Year in Review — ' + yr + '</div>' +
    section("Membership", row("Total members", members.length) + row("Active / lifetime", active) + row("New this year", newMembers) + row("Lapsed", lapsed) + row("Dues collected", money(totalDues))) +
    section("Fundraising", row("Cash donations received", money(totalDonations)) + row("Unique donors", donorCount) + (inkindCount ? row("In-kind gifts (donor-estimated value)", inkindCount + " · " + money(inkindTotal)) : "") + row("Grants awarded (all time)", money(grantTotal))) +
    ((visitors || researchAnswered) ? section("Museum", (visitors ? row("Visitors", visitors) + row("School / tour group visits", groupVisits) : "") + (researchAnswered ? row("Research requests answered", researchAnswered) : "")) : "") +
    section("Volunteers", row("Volunteer hours logged", volTotal.toFixed(1)) + row("Active volunteers", volCount)) +
    section("Events", row("Events held", eventCount) + row("Total attendees", eventAttendees)) +
    section("Total Revenue", row("Dues + donations", money(totalDues + totalDonations)))
  );
  const years = [];
  for (let y = new Date().getFullYear(); y >= new Date().getFullYear() - 5; y--) years.push(y);
  return (
    <Panel T={T} title="Annual Report">
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
        <select value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))} style={{ border: "1px solid " + T.border, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 12px", fontSize: 13, color: T.text }}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button onClick={printIt} style={btn(T)}>Print {selectedYear} report</button>
      </div>
      <div style={{ fontSize: 13, color: T.textMuted }}>
        <p>Generates a printable one-page summary of membership, giving, volunteer hours, events, and grants for the selected year.</p>
      </div>
    </Panel>
  );
}

function ReportsCenter({ T, salesHistory, setSalesHistory, addPayment, stock, setStock, contacts, saveContact, donations, payments, levels, givingTiers, inventory, drawerHistory, contactTags, tasks, committees, volHours, grants, grantConfig, initialCat, events, orgInfo, startBatchEmail }) {
  const CATS = [
    { id: "contact", icon: "🎟️", label: "Membership & contacts", desc: "Rosters, members due, dues paid, bad addresses, donor history, lists." },
    { id: "financial", icon: "💰", label: "Financial", desc: "Giving, dues, sales, tax, payments, treasurer." },
    { id: "pos", icon: "🧾", label: "Sales & register", desc: "Sales records, refunds, receipts." },
    { id: "volunteers", icon: "🙋", label: "Volunteer hours", desc: "Hours by period, task, volunteer, or role." },
    { id: "tasks", icon: "☑️", label: "Tasks", desc: "Open or completed tasks by person or committee." },
    { id: "grants", icon: "📜", label: "Grants", desc: "Portfolio summary and per-grant detail." },
    { id: "annual", icon: "📊", label: "Annual Report", desc: "Year-end summary for the board." },
    { id: "board", icon: "📋", label: "Board Packet", desc: "Upcoming meeting prep: renewals, finances, tasks." },
  ];
  const [cat, setCat] = useState(CATS.some((c) => c.id === initialCat) ? initialCat : "contact");
  // Nav submenu items re-target this page with a new initialCat — follow it.
  React.useEffect(() => { if (CATS.some((c) => c.id === initialCat)) setCat(initialCat); }, [initialCat]);

  // refund handler is owned here so SalesRecords can reverse a sale (same logic
  // the old RecordsReports wrapper used).
  const refundSale = (s, reason) => {
    if (!s || s.refunded) return;
    setSalesHistory && setSalesHistory((h) => h.map((x) => x.id === s.id && (x.iso || "") === (s.iso || "") ? { ...x, refunded: true, refundReason: reason || "", refundedAt: new Date().toISOString() } : x)); // id alone isn't unique in older data
    if (addPayment) addPayment({ who: s.member || "Walk-in", what: `Refund — sale ${s.id}${reason ? " (" + reason + ")" : ""}`, amt: -(s.total || 0), type: s.tender || "Cash", ref: "", date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }), src: "sale", refund: true });
    if (setStock) setStock((st) => st.map((p) => { const back = (s.lines || []).filter((l) => l.kind !== "nonsale" && ((l.productId || l.id) === p.id || (!l.productId && l.name === p.name))).reduce((a, l) => a + (Number(l.qty) || 0), 0); return back && typeof p.stock === "number" ? { ...p, stock: p.stock + back } : p; }));
  };

  // volunteer-hours report wants the same helpers the Volunteers page builds.
  const volunteers = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer")).map((c) => ({ id: c.id, name: fullName(c), status: (c.vol && c.vol.status) || "Active" })).sort((a, b) => a.name.localeCompare(b.name));
  const nameFor = (id) => { const v = volunteers.find((x) => x.id === id); return v ? v.name : "Unknown"; };
  const taskTitleFor = (id) => { if (!id) return ""; const t = (tasks || []).find((x) => x.id === id); return t ? t.title : "(deleted task)"; };

  const railBtn = (c) => (
    <button key={c.id} onClick={() => setCat(c.id)} style={{
      display: "flex", alignItems: "flex-start", gap: 11, width: "100%", textAlign: "left",
      padding: "11px 13px", marginBottom: 7, borderRadius: T.radiusMd, cursor: "pointer",
      border: `1px solid ${cat === c.id ? T.accent : T.border}`,
      background: cat === c.id ? T.accent + "14" : T.surface,
    }}>
      <span style={{ fontSize: 19, lineHeight: 1 }}>{c.icon}</span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 13.5, fontWeight: 700, color: cat === c.id ? T.accent : T.text }}>{c.label}</span>
        <span style={{ display: "block", fontSize: 11.5, color: T.textMuted, marginTop: 2, lineHeight: 1.35 }}>{c.desc}</span>
      </span>
    </button>
  );

  const activeCat = CATS.find((c) => c.id === cat) || CATS[0];
  return (
    <Page T={T} title={"Reports — " + activeCat.label} sub={activeCat.desc + " Pick a different report from the Reports menu on the left."}>
      <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 420px", minWidth: 0 }}>
          {cat === "contact" && <Reports T={T} contacts={contacts} saveContact={saveContact} donations={donations} stock={stock} payments={payments} levels={levels} givingTiers={givingTiers} inventory={inventory} drawerHistory={drawerHistory} salesHistory={salesHistory} contactTags={contactTags} orgInfo={orgInfo} startBatchEmail={startBatchEmail} category="contact" tabs={null} />}          {cat === "financial" && <Reports T={T} contacts={contacts} donations={donations} stock={stock} payments={payments} levels={levels} inventory={inventory} drawerHistory={drawerHistory} salesHistory={salesHistory} contactTags={contactTags} category="financial" tabs={null} />}
          {cat === "pos" && <SalesRecords T={T} salesHistory={salesHistory} onRefund={refundSale} tabs={null} />}
          {cat === "volunteers" && <VolHoursReport T={T} volunteers={volunteers} volHours={volHours} tasks={tasks} nameFor={nameFor} taskTitleFor={taskTitleFor} />}
          {cat === "tasks" && <TaskReport T={T} tasks={tasks} contacts={contacts} committees={committees} />}
          {cat === "grants" && <GrantReport T={T} grants={grants} cfg={grantConfig} />}
          {cat === "board" && <BoardPacket T={T} contacts={contacts} donations={donations} payments={payments} volHours={volHours} events={events} grants={grants} tasks={tasks} orgName={(orgInfo || {}).name} />}
          {cat === "annual" && <AnnualReport T={T} contacts={contacts} donations={donations} payments={payments} volHours={volHours} events={events} grants={grants} orgName={(orgInfo || {}).name} />}
        </div>
      </div>
    </Page>
  );
}

// ── Dues Paid report: who has paid membership dues, when, how much, how ───────
// Source of truth is the payments ledger (src:"dues"). Every dues payment carries
// who / contact id / amount / method / date, so we can answer "who has paid for
// <year>" and "who hasn't" directly. Dates are ISO (normalized centrally).
// ── Bad addresses report: everyone currently flagged, so staff can work the list ──
function BadAddressReport({ T, contacts, saveContact }) {
  const hesc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const flagged = (contacts || []).filter((c) => c.addressBad).slice().sort(byLastName);
  const printReport = () => {
    const body = flagged.map((c) => `<tr style="border-bottom:1px solid #eee"><td style="padding:5px 6px">${hesc(fullName(c))}</td><td style="padding:5px 6px">${hesc([c.addr1, c.addr2].filter(Boolean).join(" "))}</td><td style="padding:5px 6px">${hesc([c.city, c.state, c.zip].filter(Boolean).join(", "))}</td><td style="padding:5px 6px">${hesc(c.phone1 || c.cell || c.landline || "")}</td><td style="padding:5px 6px">${hesc(c.email || "")}</td></tr>`).join("");
    printHTML("Bad addresses", `<h1 style="margin:0 0 4px">Contacts with a flagged address</h1><p style="color:#666;font-size:13px;margin:0 0 12px">${flagged.length} contact${flagged.length === 1 ? "" : "s"} excluded from mailings until corrected \u00b7 printed ${hesc(fmtDate(todayISO()))}</p><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th style="padding:5px 6px">Contact</th><th style="padding:5px 6px">Address on file</th><th style="padding:5px 6px">City / State / ZIP</th><th style="padding:5px 6px">Phone</th><th style="padding:5px 6px">Email</th></tr></thead><tbody>${body}</tbody></table>`);
  };
  return (
    <Panel T={T} title="Bad addresses">
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px" }}>Contacts marked with a bad address — from the ✉ button in the Contacts list, or the checkbox on their profile's mailing address. They're skipped by letters, labels, envelopes, and postcards until you uncheck it.</p>
      {flagged.length === 0 ? (
        <p style={{ fontSize: 13, color: T.textDim, textAlign: "center", padding: "20px 0" }}>No one is currently flagged.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: `2px solid ${T.border}`, color: T.textMuted, fontSize: 11.5 }}>
              <th style={{ padding: "6px 8px" }}>Contact</th><th style={{ padding: "6px 8px" }}>Address on file</th><th style={{ padding: "6px 8px" }}>City / State / ZIP</th><th style={{ padding: "6px 8px" }}>Phone</th><th style={{ padding: "6px 8px" }}></th>
            </tr></thead>
            <tbody>
              {flagged.map((c) => (
                <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <td style={{ padding: "6px 8px", fontWeight: 600 }}>{fullName(c)}</td>
                  <td style={{ padding: "6px 8px" }}>{[c.addr1, c.addr2].filter(Boolean).join(" ")}</td>
                  <td style={{ padding: "6px 8px" }}>{[c.city, c.state, c.zip].filter(Boolean).join(", ")}</td>
                  <td style={{ padding: "6px 8px", color: T.textMuted }}>{c.phone1 || c.cell || c.landline || ""}</td>
                  <td style={{ padding: "6px 8px" }}><button onClick={() => saveContact({ ...c, addressBad: false })} style={{ ...linkBtn(T), fontSize: 12 }}>Clear flag</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ marginTop: 14 }}>
        <button onClick={printReport} style={btn(T)} disabled={flagged.length === 0}>Print report</button>
      </div>
    </Panel>
  );
}

function GivingTiersEditor({ T, tiers, setTiers }) {
  const list = (tiers && tiers.length ? tiers : seedGivingTiers);
  const upd = (i, patch) => setTiers(list.map((t, x) => x === i ? { ...t, ...patch } : t));
  const add = () => setTiers([...list, { name: "New level", min: 0 }]);
  const del = (i) => appConfirm(`Remove the \u201c${list[i].name}\u201d giving level? Donors aren't affected \u2014 this only changes how they're grouped in reports.`).then((ok) => { if (ok) setTiers(list.filter((_, x) => x !== i)); });
  const fs = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 13.5, color: T.text, outline: "none" };
  return (
    <Panel T={T} title="Giving levels" head={<button onClick={add} style={btn(T, "secondary", "sm")}>+ Add level</button>}>
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.55 }}>Recognition tiers based on how much someone gives in a year — used by the “Donors by giving level” report for donor walls and annual reports. These are separate from membership levels above, which are about dues.</p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
        <thead><tr style={{ textAlign: "left", color: T.textMuted, fontSize: 11.5, borderBottom: `2px solid ${T.border}` }}>
          <th style={{ padding: "6px 8px" }}>Level name</th><th style={{ padding: "6px 8px" }}>Given at least</th><th style={{ padding: "6px 8px", width: 70 }}></th>
        </tr></thead>
        <tbody>
          {list.slice().sort((a, b) => (Number(a.min) || 0) - (Number(b.min) || 0)).map((t) => {
            const i = list.indexOf(t);
            return (
              <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={{ padding: "6px 8px" }}><input value={t.name} onChange={(e) => upd(i, { name: e.target.value })} style={{ ...fs, width: "100%" }} /></td>
                <td style={{ padding: "6px 8px" }}><input type="number" min="0" value={t.min} onChange={(e) => upd(i, { min: Number(e.target.value) || 0 })} style={{ ...fs, width: 110 }} /></td>
                <td style={{ padding: "6px 8px" }}><button onClick={() => del(i)} style={{ ...linkBtn(T), color: T.red }}>Remove</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

// ── Donors by giving level ──────────────────────────────────────────────────
// Groups donors by TOTAL given within a year into recognition tiers. Money is
// counted once, to the donor on the gift; anyone soft-credited is listed
// separately so they can be thanked without inflating the totals.
function GivingTiersReport({ T, contacts, donations, givingTiers }) {
  const years = Array.from(new Set((donations || []).map((d) => (d.date || "").slice(0, 4)).filter(Boolean))).sort().reverse();
  const [year, setYear] = useState(years[0] || String(new Date().getFullYear()));
  const tiers = (givingTiers && givingTiers.length ? givingTiers : seedGivingTiers).slice().sort((a, b) => (Number(b.min) || 0) - (Number(a.min) || 0));

  const inYear = (donations || []).filter((d) => (d.date || "").slice(0, 4) === year);
  const totals = new Map();
  inYear.forEach((d) => { const k = d.contact || "Anonymous"; totals.set(k, (totals.get(k) || 0) + (Number(d.amount) || 0)); });
  const softCredits = new Map();
  inYear.forEach((d) => { if (d.softCredit) softCredits.set(d.softCredit, (softCredits.get(d.softCredit) || 0) + (Number(d.amount) || 0)); });

  const grouped = tiers.map((t) => ({
    tier: t,
    donors: Array.from(totals.entries()).filter(([, amt]) => { const f = tierFor(amt, tiers); return f && f.name === t.name; }).sort((a, b) => b[1] - a[1]),
  })).filter((g) => g.donors.length);
  const grandTotal = Array.from(totals.values()).reduce((a, b) => a + b, 0);
  const belowLowest = Array.from(totals.entries()).filter(([, amt]) => !tierFor(amt, tiers));

  const printIt = () => {
    const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const body = grouped.map((g) => `<h2 style="margin:18px 0 6px">${esc(g.tier.name)} <span style="font-weight:400;color:#666;font-size:13px">(${money(g.tier.min)}+) \u00b7 ${g.donors.length} donor${g.donors.length === 1 ? "" : "s"}</span></h2><table style="width:100%;border-collapse:collapse;font-size:12.5px">${g.donors.map(([n, amt]) => `<tr style="border-bottom:1px solid #eee"><td style="padding:4px 6px">${esc(n)}</td><td style="padding:4px 6px;text-align:right">${money(amt)}</td></tr>`).join("")}</table>`).join("");
    printHTML(`Donors by giving level ${year}`, `<h1 style="margin:0 0 4px">Donors by giving level</h1><p style="color:#666;font-size:13px;margin:0 0 12px">${year} \u00b7 ${totals.size} donor${totals.size === 1 ? "" : "s"} \u00b7 ${money(grandTotal)} total</p>${body}`);
  };

  return (
    <Panel T={T} title="Donors by giving level">
      <div style={{ display: "flex", gap: 10, marginBottom: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
        <Select T={T} label="Year" value={year} onChange={setYear} options={years.length ? years : [year]} w={120} />
        <div style={{ fontSize: 12.5, color: T.textMuted, paddingBottom: 8 }}>{totals.size} donor{totals.size === 1 ? "" : "s"} \u00b7 {money(grandTotal)} total</div>
      </div>
      <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.5 }}>Tiers are set under Settings \u2192 Membership Levels. Someone's level here reflects what they gave in {year} only \u2014 it isn't their membership level.</p>
      {grouped.length === 0 ? (
        <p style={{ fontSize: 13, color: T.textDim, textAlign: "center", padding: "20px 0" }}>No donations recorded in {year}.</p>
      ) : grouped.map((g) => (
        <div key={g.tier.name} style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6, paddingBottom: 4, borderBottom: `2px solid ${T.border}` }}>
            <span style={{ fontFamily: T.fontDisplay, fontSize: 14.5, fontWeight: 800, color: T.text }}>{g.tier.name}</span>
            <span style={{ fontSize: 11.5, color: T.textMuted }}>{money(g.tier.min)}+ \u00b7 {g.donors.length} donor{g.donors.length === 1 ? "" : "s"}</span>
          </div>
          {g.donors.map(([n, amt]) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between", padding: "5px 2px", fontSize: 13, borderBottom: `1px solid ${T.border}` }}>
              <span style={{ color: T.text }}>{n}</span><span style={{ color: T.textMuted }}>{money(amt)}</span>
            </div>
          ))}
        </div>
      ))}
      {belowLowest.length > 0 && (
        <p style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>{belowLowest.length} donor{belowLowest.length === 1 ? "" : "s"} gave below the lowest tier and {belowLowest.length === 1 ? "isn't" : "aren't"} listed above.</p>
      )}
      {softCredits.size > 0 && (
        <div style={{ marginTop: 18, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 6 }}>Soft credits</div>
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: "0 0 8px", lineHeight: 1.5 }}>Recognized for bringing in a gift. These amounts are already counted under the actual donor above — they are not added to the total.</p>
          {Array.from(softCredits.entries()).sort((a, b) => b[1] - a[1]).map(([n, amt]) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between", padding: "4px 2px", fontSize: 12.5 }}>
              <span style={{ color: T.text }}>{n}</span><span style={{ color: T.textMuted }}>{money(amt)} influenced</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ marginTop: 14 }}><button onClick={printIt} disabled={!grouped.length} style={{ ...btn(T), opacity: grouped.length ? 1 : 0.5 }}>Print report</button></div>
    </Panel>
  );
}

// ── Membership status review ────────────────────────────────────────────────
// Hestia never changes a member's status on its own — a renewal date passing
// doesn't silently flip someone to "lapsed", because that's a judgement call
// (they may have paid by cash at an event, or be on an informal grace period).
// Instead this finds every member whose status disagrees with their renewal
// date and lets you apply the change yourself, individually or in bulk. That
// keeps the data honest without the app making membership decisions for you.
function StatusReviewReport({ T, contacts, saveContact, levels }) {
  const [graceDays, setGraceDays] = useState(30);
  const [picked, setPicked] = useState({});
  const today0 = dayStart(todayISO());
  const dayDiff = (iso) => { const d = dayStart(iso); return d ? Math.round((d - today0) / 864e5) : null; };

  const suggestions = (contacts || []).filter((c) => c.level && c.status !== "lifetime" && c.level !== "Life" && !c.deceased).map((c) => {
    const dd = dayDiff(c.renews);
    if (dd == null) return null;
    let should = null;
    if (dd < -graceDays) should = "lapsed";
    else if (dd <= 0) should = "due";
    else should = "active";
    // Only surface a real disagreement, and never downgrade someone who was
    // just marked active manually with a future date (that's already correct).
    if (should === c.status) return null;
    // Don't nag to move active -> active, or to "promote" a lapsed member whose
    // renewal is in the future (that's a renewal someone recorded; leave it).
    if (should === "active" && c.status !== "due" && c.status !== "lapsed") return null;
    return { c, should, dd };
  }).filter(Boolean).sort((a, b) => (a.dd ?? 0) - (b.dd ?? 0));

  const label = { active: "Active", due: "Due", lapsed: "Lapsed" };
  const toneOf = (st) => st === "lapsed" ? (T.red || "#dc2626") : st === "due" ? (T.orange || "#c2410c") : (T.green || "#16a34a");
  const allPicked = suggestions.length > 0 && suggestions.every((sg) => picked[sg.c.id]);
  const pickedCount = suggestions.filter((sg) => picked[sg.c.id]).length;

  const applySelected = () => {
    const list = suggestions.filter((sg) => picked[sg.c.id]);
    if (!list.length) return;
    appConfirm(`Update ${list.length} member${list.length === 1 ? "" : "s"} to match their renewal dates?\n\nThis only changes their status \u2014 no dates, dues, or payment records are touched.`).then((ok) => {
      if (!ok) return;
      list.forEach((sg) => saveContact({ ...sg.c, status: sg.should }));
      setPicked({});
    });
  };

  return (
    <Panel T={T} title="Membership status review">
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.55 }}>
        Hestia doesn't change anyone's status automatically \u2014 a renewal date passing could mean they lapsed, or just that they paid in person and it hasn't been recorded. This shows where a status and a renewal date disagree so you can decide.
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginBottom: 14, flexWrap: "wrap" }}>
        <div>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Grace period</label>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input type="number" min="0" max="365" value={graceDays} onChange={(e) => setGraceDays(Math.max(0, Number(e.target.value) || 0))} style={{ width: 70, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 13.5, color: T.text, outline: "none" }} />
            <span style={{ fontSize: 12.5, color: T.textMuted }}>days past renewal before counting someone lapsed</span>
          </div>
        </div>
      </div>

      {suggestions.length === 0 ? (
        <p style={{ fontSize: 13, color: T.textDim, textAlign: "center", padding: "20px 0" }}>Every member's status matches their renewal date. Nothing to review.</p>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 10 }}>
            <span style={{ fontSize: 12.5, color: T.textMuted }}><b style={{ color: T.text }}>{suggestions.length}</b> need review{pickedCount ? ` \u00b7 ${pickedCount} selected` : ""}</span>
            <button onClick={() => setPicked(allPicked ? {} : Object.fromEntries(suggestions.map((sg) => [sg.c.id, true])))} style={linkBtn(T)}>{allPicked ? "Clear selection" : "Select all"}</button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", borderBottom: `2px solid ${T.border}`, color: T.textMuted, fontSize: 11.5 }}>
                <th style={{ padding: "6px 8px", width: 30 }}></th>
                <th style={{ padding: "6px 8px" }}>Member</th><th style={{ padding: "6px 8px" }}>Level</th>
                <th style={{ padding: "6px 8px" }}>Renewal</th><th style={{ padding: "6px 8px" }}>Now</th><th style={{ padding: "6px 8px" }}>Suggested</th>
              </tr></thead>
              <tbody>
                {suggestions.map(({ c, should, dd }) => (
                  <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <td style={{ padding: "6px 8px" }}><input type="checkbox" checked={!!picked[c.id]} onChange={(e) => setPicked((p) => ({ ...p, [c.id]: e.target.checked }))} style={{ width: 15, height: 15, accentColor: T.accent }} /></td>
                    <td style={{ padding: "6px 8px", fontWeight: 600 }}>{fullName(c)}</td>
                    <td style={{ padding: "6px 8px" }}>{c.level}</td>
                    <td style={{ padding: "6px 8px", color: T.textMuted }}>{fmtDate(c.renews) || "\u2014"}{dd != null && <span style={{ marginLeft: 6, fontSize: 11.5 }}>({dd < 0 ? `${-dd}d ago` : `in ${dd}d`})</span>}</td>
                    <td style={{ padding: "6px 8px", color: toneOf(c.status) }}>{label[c.status] || c.status}</td>
                    <td style={{ padding: "6px 8px", fontWeight: 700, color: toneOf(should) }}>{label[should]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 14 }}>
            <button onClick={applySelected} disabled={!pickedCount} style={{ ...btn(T), opacity: pickedCount ? 1 : 0.5 }}>Update {pickedCount || ""} selected</button>
          </div>
        </>
      )}
    </Panel>
  );
}

// ── Unreachable by mail: everyone a mailing would miss, split by whether email can reach them ──
function UnreachableByMailReport({ T, contacts, startBatchEmail }) {
  const [scope, setScope] = useState("members"); // members | all
  const hesc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const pool = (contacts || []).filter((c) => !c.deceased && (scope === "all" || !!c.level));
  const missed = pool.filter((c) => !hasMailingAddress(c)).slice().sort(byLastName);
  const withEmail = missed.filter((c) => !!(c.email || "").trim());
  const noWayToReach = missed.filter((c) => !(c.email || "").trim());

  const printReport = () => {
    const row = (c) => `<tr style="border-bottom:1px solid #eee"><td style="padding:5px 6px">${hesc(fullName(c))}</td><td style="padding:5px 6px">${hesc(c.level || "")}</td><td style="padding:5px 6px">${c.addressBad ? "Address flagged bad" : "No address on file"}</td><td style="padding:5px 6px">${hesc(c.email || "")}</td><td style="padding:5px 6px">${hesc(c.cell || c.work || c.landline || "")}</td></tr>`;
    printHTML("Unreachable by mail", `<h1 style="margin:0 0 4px">Contacts a mailing can't reach</h1><p style="color:#666;font-size:13px;margin:0 0 12px">${scope === "members" ? "Members only" : "All contacts"} · ${missed.length} total · ${withEmail.length} reachable by email · ${noWayToReach.length} reachable by neither · printed ${hesc(fmtDate(todayISO()))}</p><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th style="padding:5px 6px">Contact</th><th style="padding:5px 6px">Level</th><th style="padding:5px 6px">Why excluded</th><th style="padding:5px 6px">Email</th><th style="padding:5px 6px">Phone</th></tr></thead><tbody>${missed.map(row).join("")}</tbody></table>`);
  };

  return (
    <Panel T={T} title="Unreachable by mail">
      <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
        <Select T={T} label="Scope" value={scope} onChange={setScope} options={[{ value: "members", label: "Members only" }, { value: "all", label: "All contacts" }]} w={170} />
      </div>
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px" }}>Anyone with no street address on file, or one flagged bad, so every letter, label, envelope, and postcard mailing skips them automatically.</p>
      <div style={{ display: "flex", gap: 14, marginBottom: 14, fontSize: 12.5, color: T.textMuted, flexWrap: "wrap" }}>
        <span><b style={{ color: T.text }}>{missed.length}</b> can't be reached by mail</span>
        <span><b style={{ color: T.accent }}>{withEmail.length}</b> reachable by email instead</span>
        {noWayToReach.length > 0 && <span><b style={{ color: T.red }}>{noWayToReach.length}</b> reachable by neither — needs a phone call or updated info</span>}
      </div>
      {missed.length === 0 ? (
        <p style={{ fontSize: 13, color: T.textDim, textAlign: "center", padding: "20px 0" }}>Everyone in this scope has a usable mailing address.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: `2px solid ${T.border}`, color: T.textMuted, fontSize: 11.5 }}>
              <th style={{ padding: "6px 8px" }}>Contact</th><th style={{ padding: "6px 8px" }}>Level</th><th style={{ padding: "6px 8px" }}>Why excluded</th><th style={{ padding: "6px 8px" }}>Email</th><th style={{ padding: "6px 8px" }}>Phone</th>
            </tr></thead>
            <tbody>
              {missed.map((c) => (
                <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <td style={{ padding: "6px 8px", fontWeight: 600 }}>{fullName(c)}</td>
                  <td style={{ padding: "6px 8px" }}>{c.level || ""}</td>
                  <td style={{ padding: "6px 8px", color: T.textMuted }}>{c.addressBad ? "Address flagged bad" : "No address on file"}</td>
                  <td style={{ padding: "6px 8px" }}>{c.email || <span style={{ color: T.red }}>none</span>}</td>
                  <td style={{ padding: "6px 8px", color: T.textMuted }}>{c.cell || c.work || c.landline || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
        <button onClick={printReport} style={btn(T)} disabled={missed.length === 0}>Print report</button>
        <button onClick={() => startBatchEmail && startBatchEmail(withEmail.map((c) => c.id), `Unreachable by mail (${withEmail.length})`)} style={btn(T, "secondary")} disabled={withEmail.length === 0}>Email these {withEmail.length}</button>
      </div>
    </Panel>
  );
}

function DuesPaidReport({ T, contacts, payments, levels, orgName }) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(String(thisYear));
  const [mode, setMode] = useState("paid"); // paid | unpaid | all
  const [level, setLevel] = useState("");
  const [sortBy, setSortBy] = useState("name"); // name | date | amount
  const hesc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const members = (contacts || []).filter((c) => c.level && c.level !== "None"); // anyone with a membership level (individuals and organizations)
  const dues = (payments || []).filter((p) => p.src === "dues" && (p.amt || 0) > 0);
  const inYear = (p) => { const iso = toISODate(p.date); return year === "all" ? !!iso : (iso || "").startsWith(year + "-"); };
  const yearDues = dues.filter(inYear);

  // latest dues payment per contact within the chosen year (by contact id, else by name)
  const paidMap = new Map();
  yearDues.forEach((p) => {
    const key = p.contact || ("name:" + (p.who || "").trim().toLowerCase());
    const prev = paidMap.get(key);
    const iso = toISODate(p.date) || "";
    if (!prev || iso > prev.iso) paidMap.set(key, { iso, amt: p.amt, type: p.type, what: p.what, ref: p.checkNumber || p.ref || p.note, id: p.id, who: p.who });
  });
  const paymentFor = (c) => paidMap.get(c.id) || paidMap.get("name:" + fullName(c).trim().toLowerCase()) || null;

  const rows = members
    .filter((c) => !level || c.level === level)
    .map((c) => ({ c, pay: paymentFor(c) }))
    .filter((r) => mode === "all" ? true : mode === "paid" ? !!r.pay : !r.pay)
    .sort((a, b) => {
      if (sortBy === "date") return ((b.pay && b.pay.iso) || "").localeCompare((a.pay && a.pay.iso) || "");
      if (sortBy === "amount") return ((b.pay && b.pay.amt) || 0) - ((a.pay && a.pay.amt) || 0);
      return byLastName(a.c, b.c);
    });
  const totalPaid = rows.reduce((a, r) => a + ((r.pay && r.pay.amt) || 0), 0);
  const paidCount = members.filter((c) => (!level || c.level === level) && paymentFor(c)).length;
  const unpaidCount = members.filter((c) => (!level || c.level === level) && !paymentFor(c)).length;

  const yearOpts = (() => {
    const ys = new Set([String(thisYear)]);
    dues.forEach((p) => { const iso = toISODate(p.date); if (iso) ys.add(iso.slice(0, 4)); });
    return Array.from(ys).sort().reverse();
  })();
  const levelOpts = Array.from(new Set(members.map((c) => c.level).filter(Boolean))).sort();
  const yearLabel = year === "all" ? "all years" : year;
  const modeLabel = mode === "paid" ? "Members who have paid" : mode === "unpaid" ? "Members who have NOT paid" : "All members";
  const printReport = () => {
    const body = rows.map((r) => `<tr style="border-bottom:1px solid #eee"><td style="padding:5px 6px">${hesc(fullName(r.c))}</td><td style="padding:5px 6px">${hesc(r.c.level || "")}</td><td style="padding:5px 6px">${r.pay ? hesc(fmtDate(r.pay.iso)) : '<span style="color:#b91c1c">— not paid</span>'}</td><td style="padding:5px 6px;text-align:right">${r.pay ? hesc(money(r.pay.amt)) : ""}</td><td style="padding:5px 6px">${r.pay ? hesc(r.pay.type || "") : ""}</td><td style="padding:5px 6px;color:#666">${r.pay && r.pay.ref ? hesc(r.pay.ref) : ""}</td></tr>`).join("");
    printHTML(`Dues paid — ${yearLabel}`, `<h1 style="margin:0 0 4px">Membership dues — ${hesc(modeLabel)}</h1><p style="color:#666;font-size:13px;margin:0 0 12px">${hesc(orgName || "")}${orgName ? " · " : ""}${hesc(yearLabel)}${level ? " · " + hesc(level) : ""} · ${rows.length} member${rows.length === 1 ? "" : "s"}${mode !== "unpaid" ? " · " + hesc(money(totalPaid)) + " received" : ""} · printed ${hesc(fmtDate(todayISO()))}</p><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th style="padding:5px 6px">Member</th><th style="padding:5px 6px">Level</th><th style="padding:5px 6px">Paid on</th><th style="padding:5px 6px;text-align:right">Amount</th><th style="padding:5px 6px">Method</th><th style="padding:5px 6px">Ref</th></tr></thead><tbody>${body}</tbody></table>`);
  };
  const exportCSV = () => {
    const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const lines = [["Member", "Level", "Paid on", "Amount", "Method", "Ref", "Email"].map(q).join(",")];
    rows.forEach((r) => lines.push([fullName(r.c), r.c.level || "", r.pay ? r.pay.iso : "", r.pay ? r.pay.amt : "", r.pay ? r.pay.type || "" : "", r.pay ? r.pay.ref || "" : "", r.c.email || ""].map(q).join(",")));
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `dues-${mode}-${year}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div>
      <Panel T={T} title="Dues paid report">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <Select T={T} label="Show" value={mode} onChange={setMode} options={[{ value: "paid", label: "Members who have paid" }, { value: "unpaid", label: "Members who have NOT paid" }, { value: "all", label: "All members" }]} w={230} />
          <Select T={T} label="Year" value={year} onChange={setYear} options={[...yearOpts.map((y) => ({ value: y, label: y })), { value: "all", label: "All years" }]} w={120} />
          <Select T={T} label="Level" value={level} onChange={setLevel} options={[{ value: "", label: "All levels" }, ...levelOpts.map((l) => ({ value: l, label: l }))]} w={170} />
          <Select T={T} label="Sort by" value={sortBy} onChange={setSortBy} options={[{ value: "name", label: "Last name" }, { value: "date", label: "Payment date" }, { value: "amount", label: "Amount" }]} w={140} />
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 12, fontSize: 12.5, color: T.textMuted, flexWrap: "wrap" }}>
          <span><b style={{ color: T.green }}>{paidCount}</b> paid</span>
          <span><b style={{ color: T.red }}>{unpaidCount}</b> not paid</span>
          <span>{yearLabel}{level ? " · " + level : ""}</span>
          {mode !== "unpaid" && <span><b style={{ color: T.text }}>{money(totalPaid)}</b> received</span>}
        </div>
        <div style={{ marginTop: 12, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: `2px solid ${T.border}`, color: T.textMuted, fontSize: 11.5 }}>
              <th style={{ padding: "6px 8px" }}>Member</th><th style={{ padding: "6px 8px" }}>Level</th><th style={{ padding: "6px 8px" }}>Paid on</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Amount</th><th style={{ padding: "6px 8px" }}>Method</th><th style={{ padding: "6px 8px" }}>Ref</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} style={{ padding: 16, color: T.textDim, textAlign: "center" }}>No members match.</td></tr>}
              {rows.map((r) => (
                <tr key={r.c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <td style={{ padding: "6px 8px", fontWeight: 600 }}>{fullName(r.c)}</td>
                  <td style={{ padding: "6px 8px" }}>{r.c.level || ""}</td>
                  <td style={{ padding: "6px 8px", color: r.pay ? T.text : T.red }}>{r.pay ? fmtDate(r.pay.iso) : "— not paid"}</td>
                  <td style={{ padding: "6px 8px", textAlign: "right" }}>{r.pay ? money(r.pay.amt) : ""}</td>
                  <td style={{ padding: "6px 8px" }}>{r.pay ? r.pay.type || "" : ""}</td>
                  <td style={{ padding: "6px 8px", color: T.textMuted }}>{r.pay && r.pay.ref ? r.pay.ref : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
          <button onClick={printReport} style={btn(T)} disabled={rows.length === 0}>Print report</button>
          <button onClick={exportCSV} style={btn(T, "secondary")} disabled={rows.length === 0}>Export CSV</button>
        </div>
        <p style={tiny(T)}>Built from the payments ledger — every dues payment is recorded with the date, amount, and method at the moment it is entered. "Not paid" means no dues payment is on record for the selected year.</p>
      </Panel>
    </div>
  );
}

// ── Task report (moved out of the Tasks page) ────────────────────────────────
function TaskReport({ T, tasks, contacts, committees }) {
  const [status, setStatus] = useState("open");      // open | done | all
  const [pri, setPri] = useState("All");
  const [person, setPerson] = useState("");
  const [committee, setCommittee] = useState("");
  const assignable = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer")).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const assignedLabel = (t) => t.assignedTo ? teamMemberName(contacts, t.assignedTo) : t.assignedToCommittee ? committeeName(committees, t.assignedToCommittee) : "Unassigned";
  const rows = (tasks || []).filter((t) => {
    if (status === "open" && t.done) return false;
    if (status === "done" && !t.done) return false;
    if (pri !== "All" && t.priority !== pri) return false;
    if (person && t.assignedTo !== person) return false;
    if (committee && t.assignedToCommittee !== committee) return false;
    return true;
  }).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const parts = [status === "done" ? "Completed" : status === "all" ? "All" : "Open", pri !== "All" ? pri + " priority" : "", person ? teamMemberName(contacts, person) : "", committee ? committeeName(committees, committee) : ""].filter(Boolean).join(" · ");
  const printReport = () => {
    const body = rows.map((t) => `<tr${t.done ? ' style="opacity:.55"' : ""}><td><strong>${t.title}</strong>${t.description ? `<br><span style="color:#888;font-size:12px">${t.description}</span>` : ""}</td><td>${t.priority}</td><td>${t.due ? fmtDate(t.due) : "—"}</td><td>${assignedLabel(t)}</td><td>${t.done ? "✓ Done" : "Pending"}</td></tr>`).join("");
    printHTML(`Task report — ${parts}`, `<h1>Task report</h1><p style="color:#666;font-size:13px">${parts} · ${rows.length} task${rows.length === 1 ? "" : "s"} · ${fmtDate(todayISO())}</p><table style="width:100%;border-collapse:collapse;margin-top:14px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th>Task</th><th>Priority</th><th>Due</th><th>Assigned</th><th>Status</th></tr></thead><tbody>${body}</tbody></table>`);
  };
  const sel = { border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box", width: "100%" };
  const lbl = (t) => <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{t}</label>;
  return (
    <>
      <Panel T={T} title="Report options">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 140px" }}>{lbl("Show")}<select value={status} onChange={(e) => setStatus(e.target.value)} style={sel}><option value="open">Open tasks</option><option value="done">Completed tasks</option><option value="all">All tasks</option></select></div>
          <div style={{ flex: "1 1 140px" }}>{lbl("Priority")}<select value={pri} onChange={(e) => setPri(e.target.value)} style={sel}>{["All", ...PRIORITIES].map((p) => <option key={p}>{p}</option>)}</select></div>
          <div style={{ flex: "1 1 170px" }}>{lbl("Assigned to")}<select value={person} onChange={(e) => setPerson(e.target.value)} style={sel}><option value="">Anyone</option>{assignable.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}</select></div>
          <div style={{ flex: "1 1 170px" }}>{lbl("Committee")}<select value={committee} onChange={(e) => setCommittee(e.target.value)} style={sel}><option value="">Any committee</option>{(committees || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        </div>
        <div style={{ marginTop: 14 }}><button onClick={printReport} style={btn(T)} disabled={rows.length === 0}>Print report</button></div>
      </Panel>
      <Panel T={T} title={`Tasks — ${parts}`} head={<Badge T={T} tone={T.accent}>{rows.length}</Badge>}>
        {rows.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No tasks match these filters.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Task", "Priority", "Due", "Assigned", "Status"].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} style={{ borderBottom: `1px solid ${T.border}`, opacity: t.done ? 0.6 : 1 }}>
                  <Td T={T} name>{t.title}</Td><Td T={T}>{t.priority}</Td><Td T={T}>{t.due ? fmtDate(t.due) : "—"}</Td><Td T={T}>{assignedLabel(t)}</Td><Td T={T}>{t.done ? "✓ Done" : "Pending"}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}

// ── Grant report: portfolio summary + per-grant detail print ─────────────────
function GrantReport({ T, grants, cfg }) {
  const gs = grants || [];
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const requested = gs.reduce((a, g) => a + (Number(g.amount) || 0), 0);
  const awarded = gs.reduce((a, g) => a + (Number(g.amountAwarded) || 0), 0);
  const awardedCount = gs.filter((g) => (Number(g.amountAwarded) || 0) > 0).length;
  const printSummary = () => {
    const body = gs.slice().sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)).map((g) => `<tr><td><strong>${g.funder || "—"}</strong>${g.program ? `<br><span style="color:#888;font-size:12px">${g.program}</span>` : ""}</td><td>${g.stage || "—"}</td><td style="text-align:right">${g.amount > 0 ? money(g.amount) : "—"}</td><td style="text-align:right">${g.amountAwarded > 0 ? money(g.amountAwarded) : "—"}</td></tr>`).join("");
    printHTML("Grants portfolio", `<h1>Grants portfolio</h1><p style="color:#666;font-size:13px">${gs.length} grant${gs.length === 1 ? "" : "s"} · ${fmtDate(todayISO())}</p><table style="width:100%;border-collapse:collapse;margin-top:14px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th>Funder</th><th>Stage</th><th style="text-align:right">Requested</th><th style="text-align:right">Awarded</th></tr></thead><tbody>${body}</tbody><tfoot><tr style="border-top:2px solid #ccc"><td colspan="2"><strong>Total</strong></td><td style="text-align:right"><strong>${money(requested)}</strong></td><td style="text-align:right"><strong>${money(awarded)}</strong></td></tr></tfoot></table>`);
  };
  const printOne = (g) => printHTML(`Grant — ${g.funder}`, grantPrintHTML(g, C));
  return (
    <>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={gs.length} l="Grants tracked" />
        <Stat T={T} n={money(requested)} l="Total requested" tone={T.accent} />
        <Stat T={T} n={money(awarded)} l="Total awarded" tone={awarded > 0 ? T.green : undefined} />
        <Stat T={T} n={awardedCount} l="Awarded" />
      </div>
      <Panel T={T} title="Portfolio" head={gs.length > 0 ? <button onClick={printSummary} style={btn(T, "secondary", "sm")}>Print summary</button> : null}>
        {gs.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No grants tracked yet. Add one on the Grants page.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Funder", "Program", "Stage", "Requested", "Awarded", ""].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {gs.slice().sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)).map((g) => (
                <tr key={g.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{g.funder || "—"}</Td>
                  <Td T={T}>{g.program || "—"}</Td>
                  <Td T={T}>{g.stage || "—"}</Td>
                  <Td T={T}>{g.amount > 0 ? money(g.amount) : "—"}</Td>
                  <Td T={T}>{g.amountAwarded > 0 ? money(g.amountAwarded) : "—"}</Td>
                  <Td T={T}><button onClick={() => printOne(g)} style={{ ...linkBtn(T) }}>Print</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}

function Reports({ T, contacts, saveContact, donations, stock, payments, levels, givingTiers, inventory, drawerHistory, salesHistory, contactTags, orgInfo, startBatchEmail, category, tabs }) {
  const cs = contacts || []; const ds = donations || [];
  const LV = (levels && levels.length ? levels : LEVELS);
  const allLists = contactTags || [];
  const [listFilter, setListFilter] = useState("All lists"); // for contact reports
  // ── Custom filters ──
  const [filterFrom, setFilterFrom] = useState("");  // YYYY-MM-DD
  const [filterTo, setFilterTo]     = useState("");
  const [filterLevel, setFilterLevel] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const filtersActive = filterFrom || filterTo || filterLevel !== "All" || filterStatus !== "All";
  const clearFilters = () => { setFilterFrom(""); setFilterTo(""); setFilterLevel("All"); setFilterStatus("All"); };
  // date-range predicate (works on any YYYY-MM-DD string)
  const inDateRange = (raw) => {
    // Normalize before comparing: legacy records stored "Aug 12, 2026" or even
    // "Aug 12" (no year), and a string compare against ISO filters excluded
    // them from every filtered report. Undecidable dates are included, matching
    // how records with no date at all are treated.
    if (!raw) return true;
    const iso = toISODate(raw);
    if (!iso) return true;
    if (filterFrom && iso < filterFrom) return false;
    if (filterTo   && iso > filterTo)   return false;
    return true;
  };
  const inList = (c) => listFilter === "All lists" || (c.tags || []).includes(listFilter);
  const mem = cs.filter((c) => c.level);
  const memActive = mem.filter((c) => c.status === "active" || c.status === "lifetime").length;
  const memLapsed = mem.filter((c) => c.status === "lapsed").length;
  const memSoon = (() => { const t0 = new Date(); t0.setHours(0, 0, 0, 0); const in30 = new Date(t0.getTime() + 30 * 864e5); return mem.filter((c) => { const r = dayStart(c.renews); return r && r >= t0 && r <= in30; }).length; })();
  const countByLevel = (name) => mem.filter((c) => c.level === name).length;
  const duesFor = (level) => { const l = LV.find((x) => x.name === level); return l ? l.dues : 0; };
  const dueMembers = mem.filter((c) => c.status === "due" || c.status === "lapsed");
  const dueTotal = dueMembers.reduce((a, c) => a + duesForContact(c, LV), 0);
  // Filtered member subset for custom-filter reports
  const filteredMem = mem.filter((c) => {
    if (filterLevel !== "All" && c.level !== filterLevel) return false;
    if (filterStatus !== "All" && c.status !== filterStatus) return false;
    if (filterFrom && c.renews && c.renews < filterFrom) return false;
    if (filterTo   && c.renews && c.renews > filterTo)   return false;
    return true;
  });
  // Filtered donations
  const filteredDs = ds.filter((d) => inDateRange(d.date));
  // Filtered dues payments
  const allDuesPayments = (payments || []).filter((p) => p.src === "dues");
  const filteredDues = allDuesPayments.filter((p) => inDateRange(p.date));
  const reports = [
    { id: "mem", cat: "contact", icon: "🎟️", title: "Membership summary", desc: "Active, lapsed, and lifetime counts by level, plus who's paid and how much has come in. Apply level/status/date filters above to scope.", build: () => {
      const rows = filteredMem; const filterNote = filtersActive ? ` (filtered)` : "";
      // Dues actually PAID — cross-referenced against filteredMem so this respects
      // the same level/status filters as the rest of this report, not just dates.
      const filteredMemIds = new Set(rows.map((c) => c.id));
      const filteredMemNames = new Set(rows.map((c) => fullName(c)));
      const paidDuesRows = filteredDues.filter((p) => (p.contact && filteredMemIds.has(p.contact)) || filteredMemNames.has(p.who));
      const paidMemberKeys = new Set(paidDuesRows.map((p) => p.contact || p.who));
      const paidCount = paidMemberKeys.size;
      const paidTotal = paidDuesRows.reduce((a, p) => a + (p.amt || 0), 0);
      const dateNote = (filterFrom || filterTo) ? ` from ${filterFrom || "the start"} to ${filterTo || "now"}` : " (all time — set a date range above to scope to a year)";
      return `
      <h1>Membership summary</h1><div class="sub">As of ${new Date().toLocaleDateString()}${filterNote}</div>
      <table><thead><tr><th>Level</th><th>Members</th><th>Dues</th></tr></thead><tbody>
      ${LV.map(l => `<tr><td>${l.name}</td><td>${rows.filter(c=>c.level===l.name).length}</td><td>${money(l.dues)}</td></tr>`).join("")}
      </tbody></table>
      <div class="row"><span class="k">Active</span><span>${rows.filter(c=>c.status==="active"||c.status==="lifetime").length}</span></div>
      <div class="row"><span class="k">Renewal due</span><span>${rows.filter(c=>c.status==="due").length}</span></div>
      <div class="row"><span class="k">Lapsed</span><span>${rows.filter(c=>c.status==="lapsed").length}</span></div>
      <div class="row tot"><span>Total matched</span><span>${rows.length}</span></div>
      <h1 style="margin-top:22px">Dues paid</h1><div class="sub">Payments recorded${dateNote}${filterNote}</div>
      <div class="row"><span class="k">Members who have paid</span><span>${paidCount}</span></div>
      <div class="row tot"><span>Total collected</span><span>${money(paidTotal)}</span></div>`; } },
    // These two are interactive tools (filters, CSV export, a live "clear flag"
    // action), not print-only HTML like the rest — `special` tells the render
    // panel below to mount the real component instead of running build().
    { id: "duespaid", cat: "contact", icon: "✅", title: "Dues paid", desc: "Who has paid membership dues, when, how much, and who has not — filter by year and level, print or export CSV.", special: "duespaid" },
    { id: "badaddress", cat: "contact", icon: "✉️", title: "Bad addresses", desc: "Contacts flagged with an undeliverable address — excluded from letters, labels, envelopes, and postcards until fixed.", special: "badaddress" },
    { id: "unreachable", cat: "contact", icon: "📭", title: "Unreachable by mail", desc: "Everyone a mailing would skip — no address or a flagged bad one — split by whether email can still reach them.", special: "unreachable" },
    { id: "statusreview", cat: "contact", icon: "🔁", title: "Membership status review", desc: "Members whose renewal date has passed but whose status doesn't match — review and update them in one pass.", special: "statusreview" },
    { id: "givingtiers", cat: "contact", icon: "🏅", title: "Donors by giving level", desc: "Everyone who gave in a year, grouped into recognition tiers — for donor walls, annual reports, and thank-you segmentation.", special: "givingtiers" },
    { id: "due", cat: "contact", icon: "💰", title: "Members due", desc: "Everyone who owes dues — status \"due\" or \"lapsed\" — with the amount owed, contact details, and total outstanding.", build: () => {
      // Matches how every other part of the app treats "owes dues": due AND
      // lapsed together (dashboard count, amount_due field, mail-merge group).
      // This report used to check only "due", silently dropping anyone who had
      // since drifted to "lapsed" — including people who were mailed an invoice
      // and never paid it, which made the list look almost empty over time.
      const rows = filteredMem.filter((c) => c.status === "due" || c.status === "lapsed");
      const tot = rows.reduce((a,c)=>a+duesForContact(c, LV),0);
      return `
      <h1>Members due</h1><div class="sub">${rows.length} member${rows.length===1?"":"s"} owe dues (due or lapsed), as of ${new Date().toLocaleDateString()}</div>
      ${rows.length===0?`<p style="font-size:14px;color:#64748b">No members currently owe dues.</p>`:`
      <table><thead><tr><th>Member</th><th>Level</th><th>Status</th><th>Email</th><th>Phone</th><th>Dues owed</th></tr></thead><tbody>
      ${rows.map(c=>`<tr><td>${fullName(c)}</td><td>${c.level}</td><td>${c.status==="lapsed"?"Lapsed":"Due"}</td><td>${c.email||"—"}</td><td>${c.cell||c.work||c.landline||"—"}</td><td>${money(duesForContact(c, LV))}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Total outstanding</span><span>${money(tot)}</span></div>`}`; } },
    { id: "memroster", cat: "contact", icon: "📋", title: "Membership roster", desc: "Every member with level, status, join date, and renewal date. Use filters to narrow by level or status.", build: () => {
      const rows = filteredMem; const filterNote = filtersActive ? ` (filtered)` : "";
      return `
      <h1>Membership roster</h1><div class="sub">${rows.length} member${rows.length===1?"":"s"}${filterNote}, as of ${new Date().toLocaleDateString()}</div>
      ${rows.length===0?`<p style="font-size:14px;color:#64748b">No members match the current filters.</p>`:`
      <table><thead><tr><th>Member</th><th>Level</th><th>Status</th><th>Since</th><th>Renews</th></tr></thead><tbody>
      ${rows.map(c=>`<tr><td>${fullName(c)}</td><td>${c.level}</td><td>${c.status}</td><td>${fmtDate(c.joined)}</td><td>${c.level==="Life"||c.status==="lifetime"?"—":(fmtDate(c.renews)||"—")}</td></tr>`).join("")}
      </tbody></table>`}`; } },
    { id: "acksneeded", cat: "contact", icon: "✉️", title: "Acknowledgments needed", desc: "Every gift that hasn\u2019t been thanked yet, oldest first, with amount, fund, and receipt number \u2014 the week\u2019s thank-you list. Date filters apply.", build: () => {
      const e = escHtml;
      const rows = filteredDs.filter((d) => !d.ack && !d.anonymous && d.contact !== "Anonymous").slice().sort((a, b) => (toISODate(a.date) || a.date || "").localeCompare(toISODate(b.date) || b.date || ""));
      const total = rows.reduce((a, d) => a + (Number(d.amount) || 0), 0);
      const oldest = rows[0] ? fmtAnyDate(rows[0].date) : null;
      return `
      <h1>Acknowledgments needed</h1><div class="sub">${rows.length} gift${rows.length===1?"":"s"} awaiting a thank-you \u00b7 ${money(total)}${oldest ? ` \u00b7 oldest from ${oldest}` : ""}</div>
      ${rows.length===0?`<p style="font-size:14px;color:#64748b">Every gift on file has been acknowledged.</p>`:`
      <table><thead><tr><th>Date</th><th>Donor</th><th>Amount</th><th>Fund</th><th>Receipt</th><th>Tribute</th></tr></thead><tbody>
      ${rows.map((d)=>`<tr><td>${fmtAnyDate(d.date)}</td><td>${e(d.contact)}</td><td style="text-align:right">${money(d.amount)}</td><td>${e(d.fund)}</td><td style="font-family:monospace">${d.receiptNo ? "#" + e(d.receiptNo) : ""}</td><td>${d.tribute ? e((d.tribute === "memory" ? "In memory of " : "In honor of ") + (d.honoree || "")) : ""}</td></tr>`).join("")}
      </tbody></table>
      <p style="font-size:12px;color:#64748b;margin-top:12px">Print acknowledgment letters from each donor\u2019s Giving panel or the Giving page; each one is marked acknowledged as it prints. Anonymous gifts are not listed \u2014 there is no one to thank.</p>`}`; } },
    { id: "tributes", cat: "contact", icon: "🕊️", title: "Tribute gifts", desc: "Gifts made in honor or in memory of someone, grouped by honoree \u2014 for the newsletter, annual report, and notifying families. Date filters apply.", build: () => {
      const e = escHtml;
      const gifts = filteredDs.filter((d) => d.tribute && d.honoree);
      const byHonoree = new Map();
      gifts.forEach((d) => { const k = `${d.tribute}|${d.honoree.trim()}`; if (!byHonoree.has(k)) byHonoree.set(k, { tribute: d.tribute, honoree: d.honoree.trim(), gifts: [] }); byHonoree.get(k).gifts.push(d); });
      const groups = Array.from(byHonoree.values()).sort((a, b) => a.tribute.localeCompare(b.tribute) || a.honoree.localeCompare(b.honoree));
      const total = gifts.reduce((a, d) => a + (Number(d.amount) || 0), 0);
      const section = (label, kind) => { const g = groups.filter((x) => x.tribute === kind); if (!g.length) return ""; return `<h2 style="margin:18px 0 6px;font-size:15px">${label}</h2>` + g.map((grp) => `<div style="margin:8px 0 12px"><div style="font-weight:700">${e(grp.honoree)} <span style="font-weight:400;color:#64748b;font-size:12px">\u00b7 ${grp.gifts.length} gift${grp.gifts.length===1?"":"s"} \u00b7 ${money(grp.gifts.reduce((a,d)=>a+(Number(d.amount)||0),0))}</span></div><table style="margin-top:4px"><thead><tr><th>Date</th><th>Given by</th><th>Amount</th><th>Fund</th><th>Notify</th></tr></thead><tbody>${grp.gifts.map((d)=>`<tr><td>${fmtAnyDate(d.date)}</td><td>${d.anonymous ? "<em>Anonymous</em>" : e(d.contact)}</td><td style="text-align:right">${money(d.amount)}</td><td>${e(d.fund)}</td><td>${e(d.notify || "")}</td></tr>`).join("")}</tbody></table></div>`).join(""); };
      return `
      <h1>Tribute gifts</h1><div class="sub">${gifts.length} gift${gifts.length===1?"":"s"} \u00b7 ${groups.length} honoree${groups.length===1?"":"s"} \u00b7 ${money(total)}</div>
      ${gifts.length===0?`<p style="font-size:14px;color:#64748b">No tribute gifts in this period.</p>`:section("In memory of", "memory") + section("In honor of", "honor")}
      <p style="font-size:12px;color:#64748b;margin-top:12px">Gift amounts are shown here for your records; tribute notices sent to families do not disclose amounts.</p>`; } },
    { id: "donors", cat: "contact", icon: "🤝", title: "Donor giving history", desc: "Each donor with their total giving, number of gifts, and acknowledgments outstanding. Date filters apply.", build: () => {
      const byDonor = {};
      filteredDs.forEach((d) => { if (!byDonor[d.contact]) byDonor[d.contact] = { total: 0, count: 0, ackNeeded: 0 }; byDonor[d.contact].total += d.amount; byDonor[d.contact].count += 1; if (!d.ack) byDonor[d.contact].ackNeeded += 1; });
      const donors = Object.entries(byDonor).sort((a, b) => b[1].total - a[1].total);
      const filterNote = (filterFrom || filterTo) ? ` (${filterFrom||"start"} – ${filterTo||"today"})` : "";
      return `
      <h1>Donor giving history</h1><div class="sub">${donors.length} donor${donors.length===1?"":"s"}${filterNote}, ${money(filteredDs.reduce((a,d)=>a+d.amount,0))} total</div>
      ${donors.length===0?`<p style="font-size:14px;color:#64748b">No donations in this period.</p>`:`
      <table><thead><tr><th>Donor</th><th>Gifts</th><th>Total given</th><th>Acks needed</th></tr></thead><tbody>
      ${donors.map(([name,v])=>`<tr><td>${name}</td><td>${v.count}</td><td>${money(v.total)}</td><td>${v.ackNeeded||"—"}</td></tr>`).join("")}
      </tbody></table>`}`; } },
    { id: "giving", cat: "financial", icon: "🎁", title: "Giving report", desc: "Donations by fund and by month, with acknowledgment status. Use date filters above to scope to a period.", build: () => {
      const rows = filteredDs;
      const rangeNote = (filterFrom || filterTo) ? ` (${filterFrom || "start"} – ${filterTo || "today"})` : "";
      return `
      <h1>Giving report</h1><div class="sub">${rows.length} gift${rows.length === 1 ? "" : "s"}${rangeNote}, ${money(rows.reduce((a,d)=>a+d.amount,0))} total</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No donations in this period.</p>` : `
      <table><thead><tr><th>Donor</th><th>Amount</th><th>Date</th><th>Fund</th><th>Method</th><th>Ack</th></tr></thead><tbody>
      ${rows.map(d => `<tr><td>${d.contact}</td><td>${money(d.amount)}</td><td>${fmtAnyDate(d.date)}</td><td>${d.fund || "—"}</td><td>${d.method || "—"}</td><td>${d.ack ? "✓" : "—"}</td></tr>`).join("")}
      </tbody></table><div class="row tot"><span>Total donations</span><span>${money(rows.reduce((a,d)=>a+d.amount,0))}</span></div>`}`;
    } },
    { id: "dues", cat: "financial", icon: "🎟️", title: "Dues collected", desc: "All membership dues payments recorded. Use date filters to scope to a fiscal year.", build: () => {
      const rows = filteredDues;
      const rangeNote = (filterFrom || filterTo) ? ` (${filterFrom || "start"} – ${filterTo || "today"})` : "";
      return `
      <h1>Dues collected</h1><div class="sub">${rows.length} payment${rows.length === 1 ? "" : "s"}${rangeNote}</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No dues payments in this period.</p>` : `
      <table><thead><tr><th>Member</th><th>Amount</th><th>Date</th><th>Method</th><th>Notes</th></tr></thead><tbody>
      ${rows.map(p => `<tr><td>${p.who || "—"}</td><td>${money(p.amt)}</td><td>${fmtAnyDate(p.date) || "—"}</td><td>${p.type || "—"}</td><td>${p.checkNumber || p.ref || p.note || ""}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Total dues collected</span><span>${money(rows.reduce((a,p)=>a+(Number(p.amt)||0),0))}</span></div>`}`;
    } },
    { id: "donsdues", cat: "financial", icon: "💳", title: "Donations & dues combined", desc: "All income — donations and dues together — in one report. Good for board treasurer review.", build: () => {
      const rangeNote = (filterFrom || filterTo) ? ` (${filterFrom || "start"} – ${filterTo || "today"})` : "";
      const donRows = filteredDs.map((d) => ({ date: toISODate(d.date) || d.date || "", who: d.contact, desc: `Donation — ${d.fund || "General"}`, method: d.method || "—", amt: d.amount, kind: "donation" }));
      const duesRows = filteredDues.map((p) => ({ date: toISODate(p.date) || p.date || "", who: p.who || "—", desc: `Dues — ${p.what || "membership"}`, method: p.type || "—", amt: Number(p.amt) || 0, kind: "dues" }));
      const all = [...donRows, ...duesRows].sort((a,b) => (b.date || "").localeCompare(a.date || ""));
      const totDon = donRows.reduce((a,r)=>a+r.amt,0);
      const totDues = duesRows.reduce((a,r)=>a+r.amt,0);
      return `
      <h1>Donations &amp; dues combined</h1><div class="sub">${all.length} transaction${all.length===1?"":"s"}${rangeNote}</div>
      ${all.length === 0 ? `<p style="font-size:14px;color:#64748b">No transactions in this period.</p>` : `
      <table><thead><tr><th>Date</th><th>Who</th><th>Description</th><th>Method</th><th>Amount</th></tr></thead><tbody>
      ${all.map(r => `<tr><td>${fmtAnyDate(r.date)}</td><td>${r.who}</td><td>${r.desc}</td><td>${r.method}</td><td>${money(r.amt)}</td></tr>`).join("")}
      </tbody></table>
      <div class="row"><span class="k">Donations</span><span>${money(totDon)}</span></div>
      <div class="row"><span class="k">Dues</span><span>${money(totDues)}</span></div>
      <div class="row tot"><span>Total income</span><span>${money(totDon+totDues)}</span></div>`}`;
    } },
    { id: "sales", cat: "financial", icon: "🧾", title: "Sales report", desc: "Shop sales by payment type.", build: () => {
      const ps = payments || []; const sales = ps.filter((p) => /Shop sale/.test(p.what || ""));
      const byType = (t) => sales.filter((p) => p.type === t).reduce((a, p) => a + p.amt, 0);
      const tot = sales.reduce((a, p) => a + p.amt, 0);
      return `
      <h1>Shop sales report</h1><div class="sub">${sales.length} sales</div>
      <div class="row"><span class="k">Cash</span><span>${money(byType("Cash"))}</span></div>
      <div class="row"><span class="k">Credit card</span><span>${money(byType("Credit card"))}</span></div>
      <div class="row"><span class="k">Check</span><span>${money(byType("Check"))}</span></div>
      <div class="row tot"><span>Total sales</span><span>${money(tot)}</span></div>`; } },
    { id: "salestax", cat: "financial", icon: "🧾", title: "Sales tax collected", desc: "Tax collected on shop sales, for filing. Taxable vs exempt sales and tax owed.", build: () => {
      const sh = (salesHistory || []);
      const taxedSales = sh.filter((s) => s.taxed && (s.tax || 0) > 0);
      const taxTotal = sh.reduce((a, s) => a + (s.tax || 0), 0);
      const taxableTotal = sh.reduce((a, s) => a + (s.taxed ? (s.subtotal || 0) - (s.discountAmt || 0) : 0), 0);
      const exemptTotal = sh.reduce((a, s) => a + (!s.taxed ? (s.subtotal || 0) - (s.discountAmt || 0) : 0), 0);
      const grossTotal = sh.reduce((a, s) => a + (s.total || 0), 0);
      return `
      <h1>Sales tax collected</h1><div class="sub">${sh.length} sale${sh.length === 1 ? "" : "s"}, as of ${new Date().toLocaleDateString()}</div>
      <div class="row"><span class="k">Taxable sales (net of discounts)</span><span>${money(taxableTotal)}</span></div>
      <div class="row"><span class="k">Tax-exempt / untaxed sales</span><span>${money(exemptTotal)}</span></div>
      <div class="row"><span class="k">Gross sales (incl. tax)</span><span>${money(grossTotal)}</span></div>
      <div class="row tot"><span>Sales tax collected</span><span>${money(taxTotal)}</span></div>
      <p style="font-size:12px;color:#64748b;margin-top:14px">${taxedSales.length} taxed sale${taxedSales.length === 1 ? "" : "s"}. Remit collected tax to your taxing authority per your filing schedule. Verify against your own records before filing.</p>`; } },
    { id: "drawer", cat: "financial", icon: "💵", title: "Cash drawer history", desc: "Opening tills, closing counts, and over/short by day.", build: () => {
      const dh = drawerHistory || [];
      if (dh.length === 0) return `<h1>Cash drawer history</h1><div class="sub">No close-outs recorded yet</div>
        <p style="font-size:13px;color:#64748b">Close a drawer at the register (Point of Sale, then Close drawer) and each close-out is saved here with its over/short.</p>`;
      return `<h1>Cash drawer history</h1><div class="sub">${dh.length} close-out${dh.length === 1 ? "" : "s"}</div>
        <table><thead><tr><th>Date</th><th>Opening</th><th>Cash sales</th><th>Expected</th><th>Counted</th><th>Over / short</th></tr></thead><tbody>
        ${dh.map(d => `<tr><td>${d.date} ${d.time || ""}</td><td>${money(d.till)}</td><td>${money(d.cashSales)}</td><td>${money(d.expected)}</td><td>${money(d.counted)}</td><td style="color:${d.variance < 0 ? "#dc2626" : d.variance > 0 ? "#d97706" : "#16a34a"}">${d.variance >= 0 ? "+" : ""}${money(d.variance)}</td></tr>`).join("")}
        </tbody></table>`;
    } },
    { id: "contactroster", cat: "contact", icon: "🗂️", title: "Contact roster", desc: "Full contact list with addresses and lists, for mailing or backup. Use the list filter to narrow to one list.", build: () => {
      const rows = cs.filter(inList);
      return `
      <h1>Contact roster${listFilter === "All lists" ? "" : " — " + listFilter}</h1><div class="sub">${rows.length} contact${rows.length === 1 ? "" : "s"}${listFilter === "All lists" ? "" : ` on the ${listFilter} list`}</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No contacts${listFilter === "All lists" ? "" : " on this list"}.</p>` : `
      <table><thead><tr><th>Name</th><th>Email</th><th>City</th><th>Lists</th></tr></thead><tbody>
      ${rows.map(c => `<tr><td>${fullName(c)}</td><td>${c.email || "—"}</td><td>${c.city || ""}${c.city ? ", " : ""}${c.state || ""}</td><td>${(c.tags || []).join(", ") || "—"}</td></tr>`).join("")}
      </tbody></table>`}`; } },
    { id: "listmailing", cat: "contact", icon: "✉️", title: "List mailing sheet", desc: "Mailing addresses for everyone on the selected list — ready for labels or a mail house.", build: () => {
      const rows = cs.filter(inList).filter((c) => c.addr1);
      return `
      <h1>Mailing sheet${listFilter === "All lists" ? "" : " — " + listFilter}</h1><div class="sub">${rows.length} mailable address${rows.length === 1 ? "" : "es"}${listFilter === "All lists" ? " (all lists)" : ""}</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No mailable addresses${listFilter === "All lists" ? "" : " on this list"}.</p>` : `
      <table><thead><tr><th>Name</th><th>Address</th><th>City</th><th>State</th><th>ZIP</th></tr></thead><tbody>
      ${rows.map(c => `<tr><td>${fullName(c)}</td><td>${c.addr1}${c.addr2 ? ", " + c.addr2 : ""}</td><td>${c.city || "—"}</td><td>${c.state || "—"}</td><td>${c.zip || "—"}</td></tr>`).join("")}
      </tbody></table>`}`; } },
    { id: "lists", cat: "contact", icon: "🏷️", title: "Lists summary", desc: "Every contact list with how many contacts are on it.", build: () => {
      const counts = allLists.map((t) => ({ name: t, n: cs.filter((c) => (c.tags || []).includes(t)).length }));
      const untagged = cs.filter((c) => !(c.tags || []).length).length;
      return `
      <h1>Contact lists summary</h1><div class="sub">${allLists.length} list${allLists.length === 1 ? "" : "s"} · ${cs.length} total contact${cs.length === 1 ? "" : "s"}</div>
      ${allLists.length === 0 ? `<p style="font-size:14px;color:#64748b">No lists defined yet. Add lists under Contacts → Manage lists.</p>` : `
      <table><thead><tr><th>List</th><th>Contacts</th></tr></thead><tbody>
      ${counts.map(c => `<tr><td>${c.name}</td><td>${c.n}</td></tr>`).join("")}
      </tbody></table>`}
      <div class="row"><span class="k">Contacts on no list</span><span>${untagged}</span></div>`; } },
    { id: "ledger", cat: "financial", icon: "📒", title: "Payments ledger", desc: "Every payment line by line: dues, donations, and shop sales, with date, who, type, and amount.", build: () => {
      const ps = payments || [];
      const cashReceived = ps.filter((p) => !p.noncash).reduce((a, p) => a + p.amt, 0);
      const inkind = ps.filter((p) => p.noncash).reduce((a, p) => a + p.amt, 0);
      return `
      <h1>Payments ledger</h1><div class="sub">${ps.length} payment${ps.length === 1 ? "" : "s"}, as of ${new Date().toLocaleDateString()}</div>
      ${ps.length === 0 ? `<p style="font-size:14px;color:#64748b">No payments recorded yet.</p>` : `
      <table><thead><tr><th>Date</th><th>From</th><th>For</th><th>Type</th><th>Reference</th><th>Amount</th></tr></thead><tbody>
      ${ps.map(p => `<tr><td>${fmtAnyDate(p.date)}</td><td>${p.who}</td><td>${p.what}</td><td>${p.type}${p.noncash ? " (non-cash)" : ""}</td><td>${p.ref || "—"}</td><td>${money(p.amt)}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Cash received total</span><span>${money(cashReceived)}</span></div>
      ${inkind > 0 ? `<div class="row"><span class="k">In-kind value (non-cash)</span><span>${money(inkind)}</span></div>` : ""}`}`; } },
    { id: "peopleledger", cat: "financial", icon: "👥", title: "People payments", desc: "Dues and donations from members and donors, line by line (shop sales excluded).", build: () => {
      const ps = (payments || []).filter((p) => p.src === "dues" || p.src === "donation" || (!p.src && p.who !== "Walk-in" && !(p.what || "").startsWith("Shop sale")));
      const cashReceived = ps.filter((p) => !p.noncash).reduce((a, p) => a + p.amt, 0);
      const inkind = ps.filter((p) => p.noncash).reduce((a, p) => a + p.amt, 0);
      return `
      <h1>People payments</h1><div class="sub">Dues and donations · ${ps.length} payment${ps.length === 1 ? "" : "s"}</div>
      ${ps.length === 0 ? `<p style="font-size:14px;color:#64748b">No dues or donations recorded yet.</p>` : `
      <table><thead><tr><th>Date</th><th>From</th><th>For</th><th>Type</th><th>Amount</th></tr></thead><tbody>
      ${ps.map(p => `<tr><td>${fmtAnyDate(p.date)}</td><td>${p.who}</td><td>${p.what}</td><td>${p.type}${p.noncash ? " (non-cash)" : ""}</td><td>${money(p.amt)}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Cash received total</span><span>${money(cashReceived)}</span></div>
      ${inkind > 0 ? `<div class="row"><span class="k">In-kind value (non-cash)</span><span>${money(inkind)}</span></div>` : ""}`}`; } },
    { id: "payments", cat: "financial", icon: "💳", title: "Payments by type", desc: "How money came in: cash, credit card, check, and in-kind value.", build: () => {
      const ps = payments || [];
      const byType = (t) => ps.filter((p) => p.type === t).reduce((a, p) => a + p.amt, 0);
      const cashReceived = ps.filter((p) => !p.noncash).reduce((a, p) => a + p.amt, 0);
      const inkind = ps.filter((p) => p.noncash).reduce((a, p) => a + p.amt, 0);
      return `
      <h1>Payments by type</h1><div class="sub">${ps.length} payments</div>
      <div class="row"><span class="k">Cash</span><span>${money(byType("Cash"))}</span></div>
      <div class="row"><span class="k">Credit card</span><span>${money(byType("Credit card"))}</span></div>
      <div class="row"><span class="k">Check</span><span>${money(byType("Check"))}</span></div>
      <div class="row tot"><span>Cash received total</span><span>${money(cashReceived)}</span></div>
      ${inkind > 0 ? `<div class="row"><span class="k">In-kind value (non-cash, not deposited)</span><span>${money(inkind)}</span></div>` : ""}`; } },
    { id: "treasurer", cat: "financial", icon: "📋", title: "Treasurer's report (income by category)", desc: "Income for the period grouped by dues, donations, event tickets, shop sales, and grants — for board meetings. Uses the date filters (try the fiscal-year buttons).", build: () => {
      const rows = incomeRows(payments, donations).filter((r) => inDateRange(r.date));
      const cash = rows.filter((r) => !r.noncash);
      const sum = (k) => cash.filter((r) => r.cat === k).reduce((a, r) => a + r.amount, 0);
      const inkind = rows.filter((r) => r.noncash).reduce((a, r) => a + r.amount, 0);
      const cashTotal = cash.reduce((a, r) => a + r.amount, 0);
      const period = (filterFrom || filterTo) ? `${filterFrom ? fmtAnyDate(filterFrom) : "the beginning"} – ${filterTo ? fmtAnyDate(filterTo) : "today"}` : "all time";
      return `
      <h1>Treasurer's report</h1><div class="sub">Income by category, ${period}</div>
      <table><thead><tr><th>Category</th><th>Items</th><th style="text-align:right">Amount</th></tr></thead><tbody>
      ${INCOME_CATS.map(([k, label]) => { const n = cash.filter((r) => r.cat === k).length; return n ? `<tr><td>${label}</td><td>${n}</td><td style="text-align:right">${money(sum(k))}</td></tr>` : ""; }).join("")}
      </tbody></table>
      <div class="row tot"><span>Total cash income</span><span>${money(cashTotal)}</span></div>
      ${inkind > 0 ? `<div class="row"><span class="k">In-kind contributions (donated goods, donor-estimated — not cash)</span><span>${money(inkind)}</span></div>` : ""}
      <p style="font-size:12px;color:#64748b;margin-top:14px">Cash income is money received: dues, Giving-page donations, event tickets, shop sales (including gifts rung up at the register), and grants. Refunds are subtracted. In-kind gifts are listed separately and never counted as cash.</p>`; } },
    { id: "deposits", cat: "financial", icon: "🏦", title: "Bank deposits", desc: "Cash and checks not yet deposited; record a deposit and print the slip.", special: "deposits" },
    { id: "acctexport", cat: "financial", icon: "📤", title: "Accounting export (CSV)", desc: "Every income item for QuickBooks or your bookkeeper.", special: "acctexport" },
    { id: "yoy", cat: "financial", icon: "📈", title: "Year over year", desc: "Giving, dues, events, members, visitors, and volunteer hours, five years side by side.", special: "yoy" },
    { id: "appeals", cat: "contact", icon: "📣", title: "Giving by appeal", desc: "What each letter, event, or campaign raised.", special: "appeals" },
    { id: "retention", cat: "contact", icon: "🔁", title: "Donor retention (LYBUNT / SYBUNT)", desc: "Donors who gave last year (or some year) but not this year.", special: "retention" },
    { id: "planned", cat: "contact", icon: "🕯️", title: "Planned giving", desc: "Bequests and other estate gifts people have told you about.", special: "planned" },
    { id: "bgchecks", cat: "contact", icon: "🛡️", title: "Volunteer background checks", desc: "Missing, expiring, and expired checks.", special: "bgchecks" },
  ];
  const visible = reports.filter((r) => (category === "contact" ? r.cat === "contact" : r.cat === "financial"));
  const isContact = category === "contact";
  const [reportId, setReportId] = useState(visible[0] ? visible[0].id : reports[0].id);
  // when the tab/category changes, snap to the first report in that category
  React.useEffect(() => { if (visible[0] && !visible.some((r) => r.id === reportId)) setReportId(visible[0].id); /* eslint-disable-next-line */ }, [category]);
  const current = visible.find((r) => r.id === reportId) || visible[0];
  const selStyle = { border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13, color: T.text, outline: "none" };
  return (
    <Page T={T} title="Reports" help={HELP.recordsreports} sub={isContact ? "Membership, donor, and contact-list reports. Filter any list, then print." : "Financial summaries: giving, dues, donations, sales, tax, payments, and the cash drawer."}>
      {tabs}

      {/* Custom filters bar */}
      <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 8, padding: "12px 14px", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>Filters</span>
          {filtersActive && <button onClick={clearFilters} style={{ background: "none", border: "none", color: T.accent, fontSize: 12, cursor: "pointer", padding: 0 }}>Clear all</button>}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div>
            <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, marginBottom: 4 }}>From date</div>
            <input type="date" value={filterFrom} onChange={(e) => setFilterFrom(e.target.value)} style={selStyle} />
          </div>
          <div>
            <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, marginBottom: 4 }}>To date</div>
            <input type="date" value={filterTo} onChange={(e) => setFilterTo(e.target.value)} style={selStyle} />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[0, -1].map((off) => { const fy = fiscalYearRange(off); const on = filterFrom === fy.from && filterTo === fy.to; return (
              <button key={off} onClick={() => { setFilterFrom(fy.from); setFilterTo(fy.to); }} title={`${fmtAnyDate(fy.from)} – ${fmtAnyDate(fy.to)}`} style={btn(T, on ? "primary" : "secondary", "sm")}>{off === 0 ? "This" : "Last"} {fiscalStartMonth() === 1 ? "year" : "fiscal year"} ({fy.label})</button>
            ); })}
          </div>
          {isContact && (
            <>
              <div>
                <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, marginBottom: 4 }}>Level</div>
                <select value={filterLevel} onChange={(e) => setFilterLevel(e.target.value)} style={selStyle}>
                  <option>All</option>
                  {LV.map((l) => <option key={l.name}>{l.name}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, marginBottom: 4 }}>Status</div>
                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={selStyle}>
                  {["All","active","due","lapsed","lifetime"].map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, marginBottom: 4 }}>List</div>
                <select value={listFilter} onChange={(e) => setListFilter(e.target.value)} style={selStyle}>
                  <option>All lists</option>
                  {allLists.map((l) => <option key={l}>{l}</option>)}
                </select>
              </div>
            </>
          )}
          {filtersActive && <div style={{ fontSize: 12, color: T.orange, alignSelf: "center", paddingBottom: 2 }}>⚠️ Filters active — report scoped to selection</div>}
        </div>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 18, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div style={{ width: 280 }}><Select T={T} label="Report" value={current ? current.title : ""} onChange={(title) => { const r = visible.find((x) => x.title === title); if (r) setReportId(r.id); }} options={visible.map((r) => r.title)} /></div>
        {current && !current.special && <button onClick={() => current && printHTML(current.title, current.build())} style={btn(T)}>Print this report</button>}
      </div>
      {current && current.special === "duespaid" && <DuesPaidReport T={T} contacts={contacts} payments={payments} levels={levels} orgName={(orgInfo || {}).name} />}
      {current && current.special === "badaddress" && <BadAddressReport T={T} contacts={contacts} saveContact={saveContact} />}
      {current && current.special === "unreachable" && <UnreachableByMailReport T={T} contacts={contacts} startBatchEmail={startBatchEmail} />}
      {current && current.special === "statusreview" && <StatusReviewReport T={T} contacts={contacts} saveContact={saveContact} levels={levels} />}
      {current && current.special === "givingtiers" && <GivingTiersReport T={T} contacts={contacts} donations={donations} givingTiers={givingTiers} />}
      {current && current.special === "deposits" && <BankDeposits T={T} payments={payments} donations={donations} />}
      {current && current.special === "acctexport" && <AccountingExport T={T} payments={payments} donations={donations} inDateRange={inDateRange} filterFrom={filterFrom} filterTo={filterTo} />}
      {current && current.special === "yoy" && <YearOverYearReport T={T} contacts={contacts} donations={donations} payments={payments} />}
      {current && current.special === "appeals" && <AppealsReport T={T} donations={donations} inDateRange={inDateRange} />}
      {current && current.special === "retention" && <RetentionReport T={T} contacts={contacts} donations={donations} />}
      {current && current.special === "planned" && <PlannedGivingReport T={T} contacts={contacts} />}
      {current && current.special === "bgchecks" && <BackgroundChecksReport T={T} contacts={contacts} />}
      {current && !current.special && <Panel T={T} title={<span style={{ display: "flex", alignItems: "center", gap: 9 }}><span style={{ fontSize: 18 }}>{current.icon}</span>{current.title}</span>}>
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.5, margin: "0 0 14px" }}>{current.desc}</p>
        <div style={{ background: "#fff", color: "#1e293b", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "22px 26px", maxHeight: "60vh", overflow: "auto" }}>
          <div dangerouslySetInnerHTML={{ __html: `<style>
            h1{font-size:20px;margin:0 0 2px;font-weight:800;}
            .sub{color:#64748b;font-size:13px;margin-bottom:14px;}
            table{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0;}
            th{text-align:left;color:#64748b;font-size:11px;text-transform:uppercase;letter-spacing:.4px;border-bottom:1px solid #e2e8f0;padding:6px 8px;}
            td{padding:6px 8px;border-bottom:1px solid #f1f5f9;}
            .row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;}
            .row .k{color:#64748b;} .tot{font-weight:800;border-bottom:none;border-top:2px solid #e2e8f0;margin-top:4px;}
          </style>${current.build()}` }} />
        </div>
      </Panel>}
    </Page>
  );
}

// ════ 0.9.89: deposits, accounting export, appeals, retention, year-over-year, planned giving,
//      background checks, visitor log, research requests ════


// ── Bank deposits: group undeposited cash and checks into a deposit, print the slip ──
function BankDeposits({ T, payments, donations }) {
  const ctx = React.useContext(HestiaCtx);
  const deposits = ctx.deposits || [];
  const deposited = new Set(deposits.flatMap((d) => (d.items || []).map((i) => i.kind + ":" + i.id)));
  const pending = incomeRows(payments, donations).filter((r) => !r.noncash && isCashOrCheck(r.method) && r.amount !== 0 && !deposited.has(r.kind + ":" + r.id));
  // Everything is ticked unless you untick it; new items arrive ticked.
  const [excluded, setExcluded] = useState(() => new Set());
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const chosen = pending.filter((r) => !excluded.has(r.kind + ":" + r.id));
  const cash = chosen.filter((r) => /^cash/i.test(r.method)).reduce((a, r) => a + r.amount, 0);
  const checks = chosen.filter((r) => /^check/i.test(r.method));
  const checkTotal = checks.reduce((a, r) => a + r.amount, 0);
  const toggle = (k) => setExcluded((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const printSlip = (dep) => {
    const e = escHtml;
    const ck = (dep.items || []).filter((i) => /^check/i.test(i.method));
    printHTML(`Deposit ${fmtAnyDate(dep.date)}`, `
      <h1>Bank deposit</h1><div class="sub">${e(ORG_NAME || "")} · ${fmtAnyDate(dep.date)}${dep.note ? " · " + e(dep.note) : ""}</div>
      <table><thead><tr><th>Check #</th><th>From</th><th>For</th><th style="text-align:right">Amount</th></tr></thead><tbody>
      ${ck.map((i) => `<tr><td>${e(i.ref || "—")}</td><td>${e(i.who)}</td><td>${e(i.desc)}</td><td style="text-align:right">${money(i.amount)}</td></tr>`).join("") || `<tr><td colspan="4" style="color:#64748b">No checks</td></tr>`}
      </tbody></table>
      <div class="row"><span class="k">Checks (${ck.length})</span><span>${money(dep.checks)}</span></div>
      <div class="row"><span class="k">Cash</span><span>${money(dep.cash)}</span></div>
      <div class="row tot"><span>Total deposit</span><span>${money(dep.total)}</span></div>
      <h2 style="font-size:14px;margin:18px 0 6px">Cash items</h2>
      <table><tbody>${(dep.items || []).filter((i) => /^cash/i.test(i.method)).map((i) => `<tr><td>${fmtAnyDate(i.date)}</td><td>${e(i.who)}</td><td>${e(i.desc)}</td><td style="text-align:right">${money(i.amount)}</td></tr>`).join("")}</tbody></table>`);
  };
  const record = async () => {
    if (!chosen.length) return;
    if (!await appConfirm(`Record a deposit on ${fmtAnyDate(date)}?\n\n${checks.length} check(s): ${money(checkTotal)}\nCash: ${money(cash)}\nTotal: ${money(cash + checkTotal)}\n\nThese items will be marked as deposited.`)) return;
    const dep = { id: "dep" + Date.now(), date, note: note.trim(), createdAt: new Date().toISOString(), cash, checks: checkTotal, total: cash + checkTotal,
      items: chosen.map((r) => ({ kind: r.kind, id: r.id, date: r.date, who: r.who, desc: r.desc, method: r.method, ref: r.ref, amount: r.amount })) };
    ctx.setDeposits((prev) => [dep, ...(prev || [])]);
    ctx.addActivity && ctx.addActivity({ kind: "deposit", who: "", desc: `Recorded bank deposit ${money(dep.total)} on ${dep.date} (${dep.items.length} items)` });
    setNote("");
    printSlip(dep);
  };
  const undo = async (dep) => {
    if (!await appConfirm(`Undo the ${money(dep.total)} deposit from ${fmtAnyDate(dep.date)}? Its ${dep.items.length} items go back to “not yet deposited.” No payments or gifts are changed.`)) return;
    ctx.setDeposits((prev) => prev.filter((d) => d.id !== dep.id));
  };
  return (
    <>
      <Panel T={T} title="Not yet deposited" head={<Badge T={T} tone={pending.length ? T.orange : T.green}>{pending.length} item{pending.length === 1 ? "" : "s"}</Badge>}>
        <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>Cash and checks received (dues, gifts, event tickets, shop sales, grants) that aren’t in a recorded deposit yet. Tick what’s going to the bank, then record it — the slip prints and those items drop off this list. Card and online payments go straight to the bank, so they aren’t listed.</p>
        {pending.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Everything received in cash or check has been deposited.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["", "Date", "From", "For", "Method", "Check #", "Amount"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{pending.map((r) => { const k = r.kind + ":" + r.id; return (
              <tr key={k} style={{ borderBottom: `1px solid ${T.border}` }}>
                <Td T={T}><input type="checkbox" checked={!excluded.has(k)} onChange={() => toggle(k)} style={{ width: 15, height: 15, accentColor: T.accent }} /></Td>
                <Td T={T}>{fmtAnyDate(r.date)}</Td><Td T={T} name>{r.who}</Td><Td T={T}>{r.desc}</Td><Td T={T}>{r.method}</Td><Td T={T}>{/^check/i.test(r.method) ? (r.ref || <span style={{ color: T.orange }}>missing</span>) : ""}</Td>
                <Td T={T}>{money(r.amount)}</Td>
              </tr>); })}</tbody>
          </table>
        )}
        {pending.length > 0 && (
          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap", marginTop: 14 }}>
            <div style={{ flex: "0 0 170px" }}><Field T={T} label="Deposit date" value={date} onChange={setDate} type="date" /></div>
            <div style={{ flex: "1 1 200px" }}><Field T={T} label="Note (optional)" value={note} onChange={setNote} placeholder="e.g. First Bank, slip #" /></div>
            <div style={{ fontSize: 13, color: T.textMuted, paddingBottom: 9 }}>{checks.length} check{checks.length === 1 ? "" : "s"} {money(checkTotal)} · cash {money(cash)} · <strong style={{ color: T.text }}>{money(cash + checkTotal)}</strong></div>
            <button onClick={record} disabled={!chosen.length} style={btn(T)}>Record deposit & print slip</button>
          </div>
        )}
      </Panel>
      <Panel T={T} title="Deposit history">
        {deposits.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No deposits recorded yet.</p> : deposits.map((d) => (
          <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
            <div><div style={{ fontSize: 13.5, fontWeight: 700 }}>{fmtAnyDate(d.date)} · {money(d.total)}</div><div style={{ fontSize: 12, color: T.textMuted }}>{(d.items || []).length} items · checks {money(d.checks)} · cash {money(d.cash)}{d.note ? " · " + d.note : ""}</div></div>
            <div style={{ display: "flex", gap: 10 }}><button onClick={() => printSlip(d)} style={linkBtn(T)}>Print slip</button><button onClick={() => undo(d)} style={{ ...linkBtn(T), color: T.red }}>Undo</button></div>
          </div>
        ))}
      </Panel>
    </>
  );
}

// ── Accounting export: one CSV row per income item, for QuickBooks or a bookkeeper ──
function AccountingExport({ T, payments, donations, inDateRange, filterFrom, filterTo }) {
  const [withInkind, setWithInkind] = useState(false);
  const rows = incomeRows(payments, donations).filter((r) => inDateRange(r.date) && (withInkind || !r.noncash));
  const catLabel = Object.fromEntries(INCOME_CATS);
  const total = rows.filter((r) => !r.noncash).reduce((a, r) => a + r.amount, 0);
  const download = () => {
    const head = ["Date", "Income category", "Fund", "Received from", "Payment method", "Check/ref", "Memo", "Amount", "Non-cash"];
    const lines = [head.join(",")].concat(rows.map((r) => [r.date, catLabel[r.cat] || r.cat, r.fund, r.who, r.method, r.ref, r.desc, (r.amount || 0).toFixed(2), r.noncash ? "yes" : ""].map(csvCell).join(",")));
    downloadText(`hestia-income-${filterFrom || "start"}-to-${filterTo || todayISO()}.csv`, lines.join("\r\n"), "text/csv");
  };
  return (
    <Panel T={T} title="Accounting export (CSV)">
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.55 }}>Every income item in the date range above as a spreadsheet: date, category, fund, who, method, check number, and amount. Open it in Excel, hand it to your bookkeeper, or import it into QuickBooks (map “Income category” to your income accounts). Uses the same rules as the Treasurer’s report, so the totals match.</p>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 12, cursor: "pointer" }}><input type="checkbox" checked={withInkind} onChange={(e) => setWithInkind(e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent }} />Include in-kind (donated goods) rows, marked non-cash</label>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <button onClick={download} disabled={!rows.length} style={btn(T)}>Download CSV ({rows.length} rows)</button>
        <span style={{ fontSize: 13, color: T.textMuted }}>Cash total {money(total)}</span>
      </div>
    </Panel>
  );
}

// ── Giving by appeal ──
function AppealsReport({ T, donations, inDateRange }) {
  const ctx = React.useContext(HestiaCtx);
  const appeals = ctx.appeals || [];
  const gifts = (donations || []).filter((d) => !isInkind(d) && inDateRange(d.date));
  const rows = [...appeals.map((a) => ({ a, g: gifts.filter((d) => d.appealId === a.id) })), { a: { id: "", name: "(no appeal recorded)" }, g: gifts.filter((d) => !d.appealId || !appeals.some((a) => a.id === d.appealId)) }];
  const print = () => printHTML("Giving by appeal", `<h1>Giving by appeal</h1><div class="sub">Cash gifts${gifts.length ? "" : " — none in this period"}</div>
    <table><thead><tr><th>Appeal</th><th>Sent</th><th>Gifts</th><th>Donors</th><th style="text-align:right">Raised</th><th style="text-align:right">Cost</th><th style="text-align:right">Net</th></tr></thead><tbody>
    ${rows.map(({ a, g }) => { const raised = g.reduce((s, d) => s + (Number(d.amount) || 0), 0); const cost = Number(a.cost) || 0; return `<tr><td>${escHtml(a.name)}</td><td>${a.date ? fmtAnyDate(a.date) : ""}</td><td>${g.length}</td><td>${new Set(g.map((d) => d.contactId || d.contact)).size}</td><td style="text-align:right">${money(raised)}</td><td style="text-align:right">${cost ? money(cost) : ""}</td><td style="text-align:right">${cost ? money(raised - cost) : ""}</td></tr>`; }).join("")}
    </tbody></table>`);
  return (
    <Panel T={T} title="Giving by appeal" head={<button onClick={print} style={btn(T, "secondary", "sm")}>Print</button>}>
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>How much each letter, event, or campaign brought in. Add appeals on the Giving page, then pick one when you record a gift. Date filters apply.</p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr>{["Appeal", "Sent", "Gifts", "Donors", "Raised", "Cost", "Net"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
        <tbody>{rows.map(({ a, g }) => { const raised = g.reduce((s, d) => s + (Number(d.amount) || 0), 0); const cost = Number(a.cost) || 0; return (
          <tr key={a.id || "none"} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{a.name}</Td><Td T={T}>{a.date ? fmtAnyDate(a.date) : ""}</Td><Td T={T}>{g.length}</Td><Td T={T}>{new Set(g.map((d) => d.contactId || d.contact)).size}</Td><Td T={T}>{money(raised)}</Td><Td T={T}>{cost ? money(cost) : ""}</Td><Td T={T}>{cost ? money(raised - cost) : ""}</Td></tr>); })}</tbody>
      </table>
    </Panel>
  );
}

// ── Donor retention: LYBUNT / SYBUNT ──
function RetentionReport({ T, contacts, donations }) {
  const ctx = React.useContext(HestiaCtx);
  const thisFY = fiscalYearRange(0).year;
  const [year, setYear] = useState(thisFY);
  const [listName, setListName] = useState("");
  const keyOf = (d) => d.contactId || ("name:" + (d.contact || ""));
  const byDonor = new Map();
  (donations || []).filter((d) => !d.anonymous && d.contact !== "Anonymous").forEach((d) => {
    const fy = fiscalYearOf(toISODate(d.date) || d.date); if (fy === null) return;
    const k = keyOf(d); if (!byDonor.has(k)) byDonor.set(k, { key: k, name: d.contact, contactId: d.contactId || "", years: new Set(), total: 0, last: null });
    const r = byDonor.get(k); r.years.add(fy); r.total += Number(d.amount) || 0;
    const iso = toISODate(d.date) || ""; if (!r.last || iso > r.last.date) r.last = { date: iso, amount: Number(d.amount) || 0 };
  });
  const all = [...byDonor.values()];
  const lybunt = all.filter((r) => r.years.has(year - 1) && !r.years.has(year)).sort((a, b) => b.total - a.total);
  const sybunt = all.filter((r) => !r.years.has(year) && !r.years.has(year - 1) && [...r.years].some((y) => y < year - 1)).sort((a, b) => b.total - a.total);
  const lastYearDonors = all.filter((r) => r.years.has(year - 1)).length;
  const retained = all.filter((r) => r.years.has(year - 1) && r.years.has(year)).length;
  const label = (y) => fiscalStartMonth() === 1 ? String(y) : `FY ${y}–${String(y + 1).slice(2)}`;
  const contactFor = (r) => r.contactId ? (contacts || []).find((c) => c.id === r.contactId) : (contacts || []).find((c) => fullName(c) === r.name);
  const addToList = async (rows, kind) => {
    const name = (listName || `${kind} ${label(year)}`).trim();
    const ids = rows.map(contactFor).filter(Boolean).map((c) => c.id);
    if (!ids.length) { appAlert("None of these donors are linked to a contact record."); return; }
    if (!await appConfirm(`Add ${ids.length} contact(s) to the list “${name}”?\n\nUse it in Letters to send a renewal appeal. Nothing else about them changes.`)) return;
    ctx.setContacts((prev) => prev.map((c) => ids.includes(c.id) && !(c.tags || []).includes(name) ? { ...c, tags: [...(c.tags || []), name] } : c));
    if (ctx.setContactTags) ctx.setContactTags((prev) => (prev || []).includes(name) ? prev : [...(prev || []), name]);
    appAlert(`Added ${ids.length} contact(s) to “${name}”.`);
  };
  const table = (rows) => rows.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>None.</p> : (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead><tr>{["Donor", "Last gift", "Amount", "Lifetime", "Years given"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
      <tbody>{rows.map((r) => (<tr key={r.key} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{r.name}</Td><Td T={T}>{r.last ? fmtAnyDate(r.last.date) : ""}</Td><Td T={T}>{r.last ? money(r.last.amount) : ""}</Td><Td T={T}>{money(r.total)}</Td><Td T={T}>{[...r.years].sort().map(label).join(", ")}</Td></tr>))}</tbody>
    </table>);
  const years = Array.from(new Set([thisFY, ...all.flatMap((r) => [...r.years])])).sort((a, b) => b - a);
  return (
    <>
      <Panel T={T} title="Donor retention">
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: "0 0 200px" }}><Select T={T} label="Year" value={String(year)} onChange={(v) => setYear(Number(v))} options={years.map((y) => ({ value: String(y), label: label(y) }))} /></div>
          <div style={{ flex: "0 0 240px" }}><Field T={T} label="List name for “Add to list”" value={listName} onChange={setListName} placeholder={`e.g. LYBUNT ${label(year)}`} /></div>
          <div style={{ fontSize: 13, color: T.textMuted, paddingBottom: 9 }}>Retention: <strong style={{ color: T.text }}>{lastYearDonors ? Math.round((retained / lastYearDonors) * 100) : 0}%</strong> ({retained} of {lastYearDonors} donors from {label(year - 1)} gave again in {label(year)})</div>
        </div>
      </Panel>
      <Panel T={T} title={`LYBUNT — gave in ${label(year - 1)}, not yet in ${label(year)} (${lybunt.length})`} head={lybunt.length ? <button onClick={() => addToList(lybunt, "LYBUNT")} style={btn(T, "secondary", "sm")}>Add to list</button> : null}>{table(lybunt)}</Panel>
      <Panel T={T} title={`SYBUNT — gave before ${label(year - 1)}, not since (${sybunt.length})`} head={sybunt.length ? <button onClick={() => addToList(sybunt, "SYBUNT")} style={btn(T, "secondary", "sm")}>Add to list</button> : null}>{table(sybunt)}</Panel>
    </>
  );
}

// ── Year over year ──
function YearOverYearReport({ T, contacts, donations, payments }) {
  const ctx = React.useContext(HestiaCtx);
  const now = fiscalYearRange(0).year;
  const years = [now - 4, now - 3, now - 2, now - 1, now];
  const label = (y) => fiscalStartMonth() === 1 ? String(y) : `FY${String(y).slice(2)}–${String(y + 1).slice(2)}`;
  const rows = incomeRows(payments, donations);
  const fyRows = (y) => rows.filter((r) => fiscalYearOf(r.date) === y);
  const metrics = [
    ["Cash gifts", (y) => money(fyRows(y).filter((r) => r.cat === "donation" && !r.noncash).reduce((a, r) => a + r.amount, 0))],
    ["Number of gifts", (y) => fyRows(y).filter((r) => r.cat === "donation" && !r.noncash).length],
    ["Unique donors", (y) => new Set((donations || []).filter((d) => fiscalYearOf(toISODate(d.date)) === y && !d.anonymous).map((d) => d.contactId || d.contact)).size],
    ["In-kind (donor-estimated)", (y) => money(fyRows(y).filter((r) => r.noncash).reduce((a, r) => a + r.amount, 0))],
    ["Dues collected", (y) => money(fyRows(y).filter((r) => r.cat === "dues" && !r.noncash).reduce((a, r) => a + r.amount, 0))],
    ["Event tickets", (y) => money(fyRows(y).filter((r) => r.cat === "event").reduce((a, r) => a + r.amount, 0))],
    ["Shop sales", (y) => money(fyRows(y).filter((r) => r.cat === "sale").reduce((a, r) => a + r.amount, 0))],
    ["Total cash income", (y) => money(fyRows(y).filter((r) => !r.noncash).reduce((a, r) => a + r.amount, 0))],
    ["New members (joined)", (y) => (contacts || []).filter((c) => c.level && fiscalYearOf(c.joined) === y).length],
    ["Museum visitors", (y) => (ctx.visitorLog || []).filter((v) => fiscalYearOf(v.date) === y).reduce((a, v) => a + visitorTotal(v), 0)],
    ["Volunteer hours", (y) => (ctx.volHours || []).filter((h) => fiscalYearOf(h.date) === y).reduce((a, h) => a + (Number(h.hours) || 0), 0).toFixed(1)],
  ];
  const print = () => printHTML("Year over year", `<h1>Year over year</h1><div class="sub">${fiscalStartMonth() === 1 ? "Calendar years" : "Fiscal years"}</div>
    <table><thead><tr><th></th>${years.map((y) => `<th style="text-align:right">${label(y)}</th>`).join("")}</tr></thead><tbody>
    ${metrics.map(([n, f]) => `<tr><td>${n}</td>${years.map((y) => `<td style="text-align:right">${f(y)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
  return (
    <Panel T={T} title="Year over year" head={<button onClick={print} style={btn(T, "secondary", "sm")}>Print</button>}>
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px" }}>The last five {fiscalStartMonth() === 1 ? "calendar" : "fiscal"} years side by side. The current year is still in progress.</p>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr><Th T={T}></Th>{years.map((y) => <Th key={y} T={T}>{label(y)}{y === now ? " (so far)" : ""}</Th>)}</tr></thead>
        <tbody>{metrics.map(([n, f]) => (<tr key={n} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{n}</Td>{years.map((y) => <Td key={y} T={T}>{f(y)}</Td>)}</tr>))}</tbody>
      </table></div>
    </Panel>
  );
}

function PlannedGivingReport({ T, contacts }) {
  const ctx = React.useContext(HestiaCtx);
  const rows = (contacts || []).filter((c) => c.planned && c.planned.status).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const print = () => printHTML("Planned giving", `<h1>Planned giving</h1><div class="sub">${rows.length} contact${rows.length === 1 ? "" : "s"}</div>
    <table><thead><tr><th>Name</th><th>Status</th><th>Type</th><th>Legacy society</th><th>Est. amount</th><th>Notes</th></tr></thead><tbody>
    ${rows.map((c) => `<tr><td>${escHtml(fullName(c))}</td><td>${escHtml(c.planned.status)}</td><td>${escHtml(c.planned.type || "")}</td><td>${c.planned.legacySociety ? "Yes" : ""}</td><td>${Number(c.planned.amount) > 0 ? money(c.planned.amount) : ""}</td><td>${escHtml(c.planned.notes || "")}</td></tr>`).join("")}</tbody></table>`);
  return (
    <Panel T={T} title="Planned giving" head={<button onClick={print} style={btn(T, "secondary", "sm")}>Print</button>}>
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px" }}>People who have told you they plan to remember the society in a will or other estate plan. Record it on the contact’s Edit page under Membership & preferences.</p>
      {rows.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No planned gifts recorded yet.</p> : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr>{["Name", "Status", "Type", "Legacy society", "Est. amount", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>{rows.map((c) => (<tr key={c.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => ctx.openContact && ctx.openContact(c.id)}>
            <Td T={T} name>{fullName(c)}</Td><Td T={T}>{c.planned.status}</Td><Td T={T}>{c.planned.type || ""}</Td><Td T={T}>{c.planned.legacySociety ? "Yes" : ""}</Td><Td T={T}>{Number(c.planned.amount) > 0 ? money(c.planned.amount) : ""}</Td><Td T={T}><span style={{ color: T.textDim }}>›</span></Td></tr>))}</tbody>
        </table>)}
    </Panel>
  );
}

function BackgroundChecksReport({ T, contacts }) {
  const ctx = React.useContext(HestiaCtx);
  const vols = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && (!c.vol || c.vol.status !== "Inactive"));
  const rows = vols.map((c) => ({ c, s: bgCheckState(c.vol) })).sort((a, b) => ({ expired: 0, soon: 1, none: 2, "ok-noexpiry": 3, ok: 4 }[a.s.state] - { expired: 0, soon: 1, none: 2, "ok-noexpiry": 3, ok: 4 }[b.s.state]));
  const lbl = (s) => s.state === "expired" ? <Badge T={T} tone={T.red}>expired {-s.days}d ago</Badge> : s.state === "soon" ? <Badge T={T} tone={T.orange}>expires in {s.days}d</Badge> : s.state === "none" ? <Badge T={T} tone={T.textMuted}>none on file</Badge> : <Badge T={T} tone={T.green}>on file</Badge>;
  return (
    <Panel T={T} title="Volunteer background checks">
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px" }}>Active and prospective volunteers, most urgent first. Set check and renewal dates on the contact’s Edit page → Volunteer tab.</p>
      {rows.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No volunteers yet.</p> : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr>{["Volunteer", "Status", "Checked", "Renew by", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>{rows.map(({ c, s }) => (<tr key={c.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => ctx.openContact && ctx.openContact(c.id)}>
            <Td T={T} name>{fullName(c)}</Td><Td T={T}>{lbl(s)}</Td><Td T={T}>{c.vol && c.vol.bgCheckDate ? fmtDate(c.vol.bgCheckDate) : ""}</Td><Td T={T}>{c.vol && c.vol.bgCheckExpires ? fmtDate(c.vol.bgCheckExpires) : ""}</Td><Td T={T}><span style={{ color: T.textDim }}>›</span></Td></tr>))}</tbody>
        </table>)}
    </Panel>
  );
}

function VisitorLog({ T }) {
  const ctx = React.useContext(HestiaCtx);
  const log = (ctx.visitorLog || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const blank = { date: todayISO(), adults: "", children: "", seniors: "", groupName: "", groupSize: "", notes: "" };
  const [f, setF] = useState(blank);
  const set = (k, v) => setF((p) => ({ ...p, [k]: k === "date" || k === "groupName" || k === "notes" ? v : v.replace(/[^0-9]/g, "") }));
  const n = (x) => Number(x) || 0;
  const entryTotal = visitorTotal(f);
  const save = () => {
    if (!f.date || entryTotal <= 0) { appAlert("Enter the date and at least one visitor."); return; }
    ctx.setVisitorLog((prev) => [{ id: "vis" + Date.now(), ...f, adults: n(f.adults), children: n(f.children), seniors: n(f.seniors), groupSize: n(f.groupSize) }, ...(prev || [])]);
    setF({ ...blank, date: f.date });
  };
  const remove = async (v) => { if (await appConfirm(`Delete the ${fmtAnyDate(v.date)} entry (${visitorTotal(v)} visitors)?`)) ctx.setVisitorLog((prev) => prev.filter((x) => x.id !== v.id)); };
  const fy = fiscalYearRange(0); const lfy = fiscalYearRange(-1);
  const sumRange = (r) => (ctx.visitorLog || []).filter((v) => v.date >= r.from && v.date <= r.to).reduce((a, v) => a + visitorTotal(v), 0);
  const monthKey = (d) => (d || "").slice(0, 7);
  const months = Array.from(new Set(log.map((v) => monthKey(v.date)))).slice(0, 12);
  const print = () => printHTML("Visitor log", `<h1>Museum visitors</h1><div class="sub">${escHtml(ORG_NAME || "")} · ${fy.label}: ${sumRange(fy)} visitors</div>
    <table><thead><tr><th>Month</th><th style="text-align:right">Adults</th><th style="text-align:right">Children</th><th style="text-align:right">Seniors</th><th style="text-align:right">Groups</th><th style="text-align:right">Total</th></tr></thead><tbody>
    ${months.map((m) => { const vs = log.filter((v) => monthKey(v.date) === m); const s = (k) => vs.reduce((a, v) => a + (Number(v[k]) || 0), 0); return `<tr><td>${m}</td><td style="text-align:right">${s("adults")}</td><td style="text-align:right">${s("children")}</td><td style="text-align:right">${s("seniors")}</td><td style="text-align:right">${s("groupSize")}</td><td style="text-align:right">${vs.reduce((a, v) => a + visitorTotal(v), 0)}</td></tr>`; }).join("")}</tbody></table>`);
  return (
    <Page T={T} title="Visitor Log" help={HELP.visitors} sub="Daily museum attendance — the numbers grant applications and annual reports ask for." action={<button onClick={print} style={btn(T, "secondary")}>Print summary</button>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={(ctx.visitorLog || []).filter((v) => v.date === todayISO()).reduce((a, v) => a + visitorTotal(v), 0)} l="Today" />
        <Stat T={T} n={sumRange(fy)} l={`This year (${fy.label})`} />
        <Stat T={T} n={sumRange(lfy)} l={`Last year (${lfy.label})`} />
      </div>
      <Panel T={T} title="Record visitors">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "0 0 160px" }}><Field T={T} label="Date" value={f.date} onChange={(v) => set("date", v)} type="date" /></div>
          {[["adults", "Adults"], ["children", "Children"], ["seniors", "Seniors"]].map(([k, l]) => <div key={k} style={{ flex: "0 0 100px" }}><Field T={T} label={l} value={f[k]} onChange={(v) => set(k, v)} placeholder="0" /></div>)}
          <div style={{ flex: "1 1 180px" }}><Field T={T} label="School / tour group (optional)" value={f.groupName} onChange={(v) => set("groupName", v)} placeholder="e.g. Dickinson ISD 4th grade" /></div>
          <div style={{ flex: "0 0 110px" }}><Field T={T} label="Group size" value={f.groupSize} onChange={(v) => set("groupSize", v)} placeholder="0" /></div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginTop: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px" }}><Field T={T} label="Notes (optional)" value={f.notes} onChange={(v) => set("notes", v)} placeholder="e.g. Heritage Day open house" /></div>
          <button onClick={save} style={btn(T)}>Add {entryTotal > 0 ? entryTotal + " visitor" + (entryTotal === 1 ? "" : "s") : ""}</button>
        </div>
        <p style={tiny(T)}>Several entries on the same day are fine (morning and afternoon counts, or a separate line per group) — totals add them up.</p>
      </Panel>
      <Panel T={T} title="Recent entries">
        {log.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No visitors recorded yet.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Date", "Adults", "Children", "Seniors", "Group", "Total", "Notes", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{log.slice(0, 60).map((v) => (<tr key={v.id} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{fmtAnyDate(v.date)}</Td><Td T={T}>{v.adults || ""}</Td><Td T={T}>{v.children || ""}</Td><Td T={T}>{v.seniors || ""}</Td><Td T={T}>{v.groupName ? `${v.groupName} (${v.groupSize || 0})` : (v.groupSize || "")}</Td><Td T={T}><strong>{visitorTotal(v)}</strong></Td><Td T={T}>{v.notes || ""}</Td><Td T={T}><button onClick={() => remove(v)} style={{ ...linkBtn(T), color: T.red }}>Delete</button></Td></tr>))}</tbody>
          </table>)}
      </Panel>
    </Page>
  );
}

function ResearchRequests({ T }) {
  const ctx = React.useContext(HestiaCtx);
  const list = ctx.researchRequests || [];
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState("Open");
  const blank = () => ({ id: "rr" + Date.now(), received: todayISO(), requester: "", contactId: "", email: "", phone: "", topic: "", details: "", status: "New", assignedTo: "", fee: "", feePaid: false, answer: "", answeredOn: "" });
  const shown = list.filter((r) => filter === "All" ? true : filter === "Open" ? !["Answered", "Closed"].includes(r.status) : r.status === filter).sort((a, b) => (b.received || "").localeCompare(a.received || ""));
  if (editing) {
    const r = editing; const set = (k, v) => setEditing((p) => ({ ...p, [k]: v }));
    const save = () => {
      if (!(r.requester || "").trim() || !(r.topic || "").trim()) { appAlert("Enter who asked and what they’re looking for."); return; }
      const rec = { ...r, answeredOn: r.status === "Answered" && !r.answeredOn ? todayISO() : r.answeredOn };
      ctx.setResearchRequests((prev) => (prev || []).some((x) => x.id === rec.id) ? prev.map((x) => x.id === rec.id ? rec : x) : [rec, ...(prev || [])]);
      setEditing(null);
    };
    const del = async () => { if (await appConfirm("Delete this research request?")) { ctx.setResearchRequests((prev) => prev.filter((x) => x.id !== r.id)); setEditing(null); } };
    return (
      <Page T={T} title={list.some((x) => x.id === r.id) ? "Research request" : "New research request"} back={() => setEditing(null)}
        action={<>{list.some((x) => x.id === r.id) && <button onClick={del} style={{ ...btn(T, "secondary"), color: T.red }}>Delete</button>}<button onClick={() => setEditing(null)} style={btn(T, "secondary")}>Cancel</button><button onClick={save} style={btn(T)}>Save</button></>}>
        <Panel T={T} title="Who’s asking">
          <div style={{ marginBottom: 10 }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Existing contact (optional)</label>
            <MemberSearch T={T} contacts={ctx.contacts || []} value={r.contactId} onPick={(id) => { const c = (ctx.contacts || []).find((x) => x.id === id); setEditing((p) => ({ ...p, contactId: id, ...(c ? { requester: fullName(c), email: c.email || p.email, phone: c.cell || c.work || c.landline || p.phone } : {}) })); }} /></div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Field T={T} label="Name" value={r.requester} onChange={(v) => set("requester", v)} />
            <Field T={T} label="Email" value={r.email} onChange={(v) => set("email", v)} />
            <Field T={T} label="Phone" value={r.phone} onChange={(v) => set("phone", v)} />
          </div>
        </Panel>
        <Panel T={T} title="The request">
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <Field T={T} label="Received" value={r.received} onChange={(v) => set("received", v)} type="date" />
            <Select T={T} label="Status" value={r.status} onChange={(v) => set("status", v)} options={RESEARCH_STATUSES} />
            <Field T={T} label="Assigned to" value={r.assignedTo} onChange={(v) => set("assignedTo", v)} placeholder="volunteer or staff" />
          </div>
          <div style={{ marginBottom: 10 }}><Field T={T} label="Topic" value={r.topic} onChange={(v) => set("topic", v)} placeholder="e.g. Family of Johann Mueller, Dickinson, 1890s" /></div>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Details</label>
          <textarea value={r.details} onChange={(e) => set("details", e.target.value)} rows={4} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, fontFamily: T.fontBody }} />
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: 10 }}>
            <div style={{ flex: "0 0 140px" }}><Field T={T} label="Research fee ($)" value={String(r.fee || "")} onChange={(v) => set("fee", v.replace(/[^0-9.]/g, ""))} placeholder="0" /></div>
            <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, paddingBottom: 9 }}><input type="checkbox" checked={!!r.feePaid} onChange={(e) => set("feePaid", e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent }} />Fee paid</label>
          </div>
          <p style={tiny(T)}>Ticking “Fee paid” only notes it here. To count the money in your reports, record it as a payment or gift too.</p>
        </Panel>
        <Panel T={T} title="What we found">
          <textarea value={r.answer} onChange={(e) => set("answer", e.target.value)} rows={4} placeholder="Sources checked, what was sent, follow-ups" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, fontFamily: T.fontBody }} />
        </Panel>
      </Page>
    );
  }
  const open = list.filter((r) => !["Answered", "Closed"].includes(r.status)).length;
  return (
    <Page T={T} title="Research Requests" help={HELP.research} sub="Questions from the public, genealogists, and researchers — who asked, what they need, and what you sent back." action={<button onClick={() => setEditing(blank())} style={btn(T)}>+ New request</button>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={open} l="Open" tone={open ? T.orange : undefined} />
        <Stat T={T} n={list.filter((r) => r.status === "Answered" && fiscalYearOf(r.answeredOn) === fiscalYearRange(0).year).length} l="Answered this year" />
        <Stat T={T} n={list.length} l="All time" />
      </div>
      <div style={{ display: "flex", gap: 7, marginBottom: 12, flexWrap: "wrap" }}>{["Open", "All", ...RESEARCH_STATUSES].map((s) => <button key={s} onClick={() => setFilter(s)} style={btn(T, filter === s ? "primary" : "secondary", "sm")}>{s}</button>)}</div>
      <Panel T={T} pad={6}>
        {shown.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 12 }}>No requests here.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Received", "From", "Topic", "Status", "Assigned", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{shown.map((r) => (<tr key={r.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setEditing({ ...r })}>
              <Td T={T}>{fmtAnyDate(r.received)}</Td><Td T={T} name>{r.requester}</Td><Td T={T}>{r.topic}</Td><Td T={T}><Badge T={T} tone={["Answered", "Closed"].includes(r.status) ? T.green : r.status === "New" ? T.orange : T.accent}>{r.status}</Badge></Td><Td T={T}>{r.assignedTo || ""}</Td><Td T={T}><span style={{ color: T.textDim }}>›</span></Td></tr>))}</tbody>
          </table>)}
      </Panel>
    </Page>
  );
}

// ════ VOLUNTEERS (contact-backed: roster, scheduling, hours) ════
// Volunteers are now contacts tagged "Volunteer". Each carries a `.vol` detail
// object (roles, skills, availability, etc.). This page is a filtered view over
// contacts; editing a volunteer's details happens on their contact page.
function Volunteers({ T, contacts, setContacts, shifts, setShifts, volHours, setVolHours, tasks, go }) {
  const [tab, setTab] = useState("roster");
  const [sel, setSel] = useState(null);
  const [adding, setAdding] = useState(false);

  // Flatten a contact into the {name, status, roles, ...} shape the rest of the
  // page (and VolSchedule/VolHoursLog) expects.
  const toVol = (c) => ({ id: c.id, name: fullName(c), email: c.email || "", phone: c.cell || c.work || c.landline || "", ...(c.vol || {}), status: (c.vol && c.vol.status) || "Active", _contact: c });
  const volunteers = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer")).map(toVol).sort((a, b) => a.name.localeCompare(b.name));

  const removeVol = (id) => {
    // Demote: drop the Volunteer tag + vol data and unlink hours/shifts. Keep the contact.
    setContacts((prev) => prev.map((c) => c.id === id ? { ...c, tags: (c.tags || []).filter((t) => t !== "Volunteer"), vol: undefined } : c));
    setVolHours((prev) => prev.filter((h) => h.volId !== id));
    setShifts((prev) => prev.map((s) => ({ ...s, signups: (s.signups || []).filter((sid) => sid !== id) })));
    setSel(null);
  };
  const hoursFor = (id) => volHours.filter((h) => h.volId === id).reduce((a, h) => a + (Number(h.hours) || 0), 0);
  const nameFor = (id) => { const v = volunteers.find((x) => x.id === id); return v ? v.name : "Unknown"; };
  const taskTitleFor = (id) => { if (!id) return ""; const t = (tasks || []).find((x) => x.id === id); return t ? t.title : "(deleted task)"; };

  // ---- detail view ----
  if (sel) {
    const v = volunteers.find((x) => x.id === sel); if (!v) { queueMicrotask(() => setSel(null)); return null; }
    const myHours = volHours.filter((h) => h.volId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const myShifts = shifts.filter((s) => (s.signups || []).includes(v.id)).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const printProfile = () => printHTML(`Volunteer, ${v.name}`, `
      <h1>${v.name}</h1><div class="sub">${v.status} · ${(v.roles || []).join(", ") || "no roles set"}</div>
      ${v.email ? `<div class="row"><span class="k">Email</span><span>${v.email}</span></div>` : ""}
      ${v.phone ? `<div class="row"><span class="k">Phone</span><span>${v.phone}</span></div>` : ""}
      <div class="row"><span class="k">Skills</span><span>${(v.skills || []).join(", ") || "—"}</span></div>
      <div class="row"><span class="k">Availability</span><span>${(v.days || []).join(", ")}${v.freq ? " · " + v.freq : ""}</span></div>
      <div class="row"><span class="k">Start date</span><span>${fmtDate(v.startDate) || "—"}</span></div>
      <div class="row"><span class="k">Total hours</span><span>${hoursFor(v.id).toFixed(1)}</span></div>
      ${v.emergencyName ? `<div class="row"><span class="k">Emergency contact</span><span>${v.emergencyName}${v.emergencyPhone ? " · " + v.emergencyPhone : ""}</span></div>` : ""}
      ${v.bgCheck ? `<div class="row"><span class="k">Background check</span><span>On file</span></div>` : ""}
      ${v.causes ? `<div class="row"><span class="k">Causes they care about</span><span>${v.causes}</span></div>` : ""}
      ${v.notes ? `<div class="row"><span class="k">Notes</span><span>${v.notes}</span></div>` : ""}`);
    return (
      <Page T={T} title={v.name} sub={`${v.status} · ${hoursFor(v.id).toFixed(1)} hours logged`} back={() => setSel(null)}
        action={<><button onClick={() => { appConfirm(`Remove ${v.name} from volunteers? This clears their volunteer details, hours, and shift sign-ups. Their contact record stays.`).then((ok) => { if (ok) removeVol(v.id); }); }} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red + "55" }}>Remove from volunteers</button><button onClick={() => go && go("contacts", v.id)} style={btn(T, "secondary")}>Edit on contact page</button><button onClick={printProfile} style={btn(T)}>Print</button></>}>
        <div className="two-col" style={two}>
          <Panel T={T} title="Profile">
            {v.email && <KV T={T} k="Email" v={v.email} />}
            {v.phone && <KV T={T} k="Phone" v={v.phone} />}
            <KV T={T} k="Status" v={<Badge T={T} tone={v.status === "Active" ? T.green : v.status === "Prospective" ? T.orange : T.textMuted}>{v.status}</Badge>} />
            <KV T={T} k="Roles" v={<span style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>{(v.roles || []).length ? v.roles.map((r) => <Badge key={r} T={T}>{r}</Badge>) : "—"}</span>} />
            <KV T={T} k="Skills" v={(v.skills || []).join(", ") || "—"} />
            <KV T={T} k="Availability" v={`${(v.days || []).join(", ") || "—"}${v.freq ? " · " + v.freq : ""}`} />
            <KV T={T} k="Start date" v={fmtDate(v.startDate) || "—"} />
            {v.bgCheck && <KV T={T} k="Background check" v={<Badge T={T} tone={T.green}>on file</Badge>} />}
            {v.emergencyName && <KV T={T} k="Emergency contact" v={`${v.emergencyName}${v.emergencyPhone ? " · " + v.emergencyPhone : ""}`} />}
            {v.notes && <KV T={T} k="Notes" v={v.notes} />}
          </Panel>
          <div>
            <Panel T={T} title="Hours" head={<Badge T={T} tone={T.accent}>{hoursFor(v.id).toFixed(1)} total</Badge>}>
              {myHours.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No hours logged yet.</p> : myHours.slice(0, 8).map((h) => (
                <div key={h.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
                  <span style={{ color: T.textMuted }}>{fmtDate(h.date)}{h.role ? " · " + h.role : ""}{h.taskId ? " · " + taskTitleFor(h.taskId) : ""}</span>
                  <strong style={{ color: T.text }}>{Number(h.hours).toFixed(1)} h</strong>
                </div>
              ))}
            </Panel>
            <Panel T={T} title="Upcoming shifts">
              {myShifts.filter((s) => s.date >= todayISO()).length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Not signed up for any upcoming shifts.</p> : myShifts.filter((s) => s.date >= todayISO()).map((s) => (
                <div key={s.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
                  <span style={{ color: T.textMuted }}>{fmtDate(s.date)} · {s.role}</span><span style={{ color: T.textDim }}>{s.start}–{s.end}</span>
                </div>
              ))}
            </Panel>
          </div>
        </div>
      </Page>
    );
  }

  // ---- main tabbed view ----
  const active = volunteers.filter((v) => v.status === "Active").length;
  const prospective = volunteers.filter((v) => v.status === "Prospective").length;
  const totalHours = volHours.reduce((a, h) => a + (Number(h.hours) || 0), 0);
  const addAsVolunteer = (id) => { setContacts((prev) => prev.map((c) => c.id === id ? { ...c, tags: Array.from(new Set([...(c.tags || []), "Volunteer"])), vol: { ...(c.vol || {}), status: (c.vol && c.vol.status) || "Active" } } : c)); setAdding(false); setSel(id); };
  return (
    <Page T={T} title="Volunteers" help={HELP.volunteers} sub="Roster, scheduling, and hours for the people who give their time. Volunteers are contacts tagged “Volunteer.”"
      action={<button onClick={() => setAdding(true)} style={btn(T)}>+ Add volunteer</button>}>
      {adding && <AddVolunteerModal T={T} contacts={contacts} existing={volunteers} onPick={addAsVolunteer} onClose={() => setAdding(false)} go={go} />}
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={active} l="Active" tone={active ? T.green : undefined} />
        <Stat T={T} n={prospective} l="Prospective" tone={prospective ? T.orange : undefined} />
        <Stat T={T} n={volunteers.length} l="Total volunteers" />
        <Stat T={T} n={totalHours.toFixed(0)} l="Hours logged" />
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {[["roster", "Roster"], ["schedule", "Schedule"], ["hours", "Hours"], ["reports", "Hours report"]].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary")}>{label}</button>
        ))}
      </div>

      {tab === "roster" && (
        <Panel T={T} pad={6}>
          {volunteers.length === 0 ? (
            <div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}>
              <div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}>🙋</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No volunteers yet</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>Tap “Add volunteer” to tag a contact as a volunteer and start tracking roles, schedules, and hours.</div>
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
              <thead><tr>{["Name", "Status", "Roles", "Availability", "Hours", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>
                {volunteers.map((v) => (
                  <tr key={v.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setSel(v.id)}>
                    <Td T={T} name>{v.name}</Td>
                    <Td T={T}><Badge T={T} tone={v.status === "Active" ? T.green : v.status === "Prospective" ? T.orange : T.textMuted}>{v.status}</Badge></Td>
                    <Td T={T}>{(v.roles || []).slice(0, 2).join(", ")}{(v.roles || []).length > 2 ? "…" : ""}</Td>
                    <Td T={T}>{(v.days || []).join(", ") || "—"}</Td>
                    <Td T={T}>{hoursFor(v.id).toFixed(1)}</Td>
                    <Td T={T}><span style={{ color: T.textDim, fontSize: 18 }}>›</span></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      )}

      {tab === "schedule" && <VolSchedule T={T} volunteers={volunteers} shifts={shifts} setShifts={setShifts} nameFor={nameFor} />}
      {tab === "hours" && <VolHoursLog T={T} volunteers={volunteers} volHours={volHours} setVolHours={setVolHours} tasks={tasks} nameFor={nameFor} hoursFor={hoursFor} taskTitleFor={taskTitleFor} />}
      {tab === "reports" && <VolHoursReport T={T} volunteers={volunteers} volHours={volHours} tasks={tasks} nameFor={nameFor} taskTitleFor={taskTitleFor} />}
    </Page>
  );
}

// ---- add an existing contact as a volunteer (tags them "Volunteer") ----
function AddVolunteerModal({ T, contacts, existing, onPick, onClose, go }) {
  const [q, setQ] = useState("");
  const have = new Set((existing || []).map((v) => v.id));
  const pool = (contacts || []).filter((c) => !have.has(c.id));
  const ql = q.trim().toLowerCase();
  const matches = ql
    ? pool.filter((c) => fullName(c).toLowerCase().includes(ql) || (c.email || "").toLowerCase().includes(ql)).slice(0, 30)
    : pool.slice(0, 30);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", zIndex: 60, padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.surface, borderRadius: T.radiusLg, border: `1px solid ${T.border}`, width: "min(520px, 100%)", maxHeight: "80vh", display: "flex", flexDirection: "column", boxShadow: T.shadowLg }}>
        <div style={{ padding: "16px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, color: T.text }}>Add a volunteer</div>
          <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 3 }}>Pick a contact to tag as a volunteer. Fill in their roles, skills, and availability on their contact page afterward.</div>
        </div>
        <div style={{ padding: "12px 18px 6px" }}>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search contacts by name or email…" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, boxSizing: "border-box" }} />
        </div>
        <div style={{ overflow: "auto", padding: "4px 10px 10px" }}>
          {matches.length === 0 ? (
            <div style={{ padding: "20px 12px", textAlign: "center", color: T.textMuted, fontSize: 13 }}>
              {pool.length === 0 ? "Every contact is already a volunteer." : "No matching contacts."}
            </div>
          ) : matches.map((c) => (
            <button key={c.id} onClick={() => onPick(c.id)} style={{ width: "100%", textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 12px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, marginBottom: 6, cursor: "pointer" }}>
              <span><span style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>{fullName(c)}</span>{c.email ? <span style={{ fontSize: 12, color: T.textMuted, marginLeft: 8 }}>{c.email}</span> : null}</span>
              <span style={{ color: T.accent, fontSize: 12.5, fontWeight: 700 }}>+ Add</span>
            </button>
          ))}
        </div>
        <div style={{ padding: "10px 18px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <button onClick={() => { onClose(); go && go("contacts"); }} style={{ ...linkBtn(T), fontSize: 12.5 }}>Need a new contact? Go to Contacts</button>
          <button onClick={onClose} style={btn(T, "secondary", "sm")}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ---- scheduling: create shifts, volunteers sign up ----
function VolSchedule({ T, volunteers, shifts, setShifts, nameFor }) {
  const [creating, setCreating] = useState(false);
  const [s, setS] = useState({ date: "", start: "09:00", end: "12:00", role: VOL_ROLES[0], slots: 2, notes: "" });
  const [assignTo, setAssignTo] = useState({}); // shiftId -> volunteerId pending pick
  const addShift = () => { setShifts((prev) => [...prev, { id: "sh" + Date.now(), ...s, slots: Number(s.slots) || 1, signups: [] }]); setCreating(false); setS({ date: "", start: "09:00", end: "12:00", role: VOL_ROLES[0], slots: 2, notes: "" }); };
  const removeShift = (id) => { appConfirm("Delete this shift?").then((ok) => { if (ok) setShifts((prev) => prev.filter((x) => x.id !== id)); }); };
  const signUp = (shiftId, volId) => { if (!volId) return; setShifts((prev) => prev.map((x) => x.id === shiftId && !(x.signups || []).includes(volId) && (x.signups || []).length < x.slots ? { ...x, signups: [...(x.signups || []), volId] } : x)); setAssignTo({ ...assignTo, [shiftId]: "" }); };
  const dropOut = (shiftId, volId) => setShifts((prev) => prev.map((x) => x.id === shiftId ? { ...x, signups: (x.signups || []).filter((id) => id !== volId) } : x));
  const sorted = [...shifts].sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.start || "").localeCompare(b.start || ""));
  const upcoming = sorted.filter((x) => x.date >= todayISO());
  const past = sorted.filter((x) => x.date < todayISO()).reverse();
  const ShiftCard = ({ x }) => {
    const filled = (x.signups || []).length;
    const open = x.slots - filled;
    return (
      <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "13px 15px", marginBottom: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700 }}>{fmtDate(x.date)} · {x.role}</div>
            <div style={muted2(T)}>{x.start}–{x.end}{x.notes ? " · " + x.notes : ""}</div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Badge T={T} tone={open > 0 ? T.orange : T.green}>{open > 0 ? `${open} open` : "Full"}</Badge>
            <button onClick={() => removeShift(x.id)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          {(x.signups || []).map((id) => (
            <div key={id} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 99, padding: "4px 6px 4px 11px", fontSize: 12.5, marginRight: 6, marginBottom: 6 }}>
              {nameFor(id)}<button onClick={() => dropOut(x.id, id)} style={{ ...linkBtn(T), color: T.red, fontSize: 14, lineHeight: 1 }}>×</button>
            </div>
          ))}
          {open > 0 && volunteers.length > 0 && (
            <div style={{ display: "inline-flex", gap: 6, alignItems: "center", marginTop: 4 }}>
              <select value={assignTo[x.id] || ""} onChange={(e) => setAssignTo({ ...assignTo, [x.id]: e.target.value })}
                style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 12.5, color: T.text }}>
                <option value="">Add volunteer…</option>
                {volunteers.filter((vv) => !(x.signups || []).includes(vv.id)).map((vv) => <option key={vv.id} value={vv.id}>{vv.name}</option>)}
              </select>
              <button onClick={() => signUp(x.id, assignTo[x.id])} disabled={!assignTo[x.id]} style={btn(T, "secondary", "sm")}>Add</button>
            </div>
          )}
        </div>
      </div>
    );
  };
  return (
    <>
      <div style={{ marginBottom: 14 }}>
        {creating ? (
          <Panel T={T} title="New shift">
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
              <Field T={T} label="Date" value={s.date} onChange={(x) => setS({ ...s, date: x })} type="date" />
              <Field T={T} label="Start" value={s.start} onChange={(x) => setS({ ...s, start: x })} type="time" />
              <Field T={T} label="End" value={s.end} onChange={(x) => setS({ ...s, end: x })} type="time" />
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
              <Select T={T} label="Role" value={s.role} onChange={(x) => setS({ ...s, role: x })} options={VOL_ROLES} />
              <Field T={T} label="Slots needed" value={String(s.slots)} onChange={(x) => setS({ ...s, slots: x })} type="number" />
            </div>
            <Field T={T} label="Notes" value={s.notes} onChange={(x) => setS({ ...s, notes: x })} placeholder="Optional, e.g. front desk coverage for the spring exhibit" />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
              <button onClick={() => setCreating(false)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={addShift} disabled={!s.date} style={{ ...btn(T), opacity: s.date ? 1 : 0.5 }}>Create shift</button>
            </div>
          </Panel>
        ) : (
          <button onClick={() => setCreating(true)} style={btn(T)}>+ New shift</button>
        )}
      </div>
      <Panel T={T} title="Upcoming shifts">
        {upcoming.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No upcoming shifts. Create one above.</p> : upcoming.map((x) => <ShiftCard key={x.id} x={x} />)}
      </Panel>
      {past.length > 0 && (
        <Panel T={T} title="Past shifts">
          {past.slice(0, 10).map((x) => <ShiftCard key={x.id} x={x} />)}
        </Panel>
      )}
    </>
  );
}

// ---- hours log ----
// ── Volunteer hours report: totals over a date range, grouped by volunteer,
// task, or role, with a print/export. Answers "how many hours this quarter",
// "hours per task", "who did what". Pure read over volHours + tasks.
function VolHoursReport({ T, volunteers, volHours, tasks, nameFor, taskTitleFor }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [volFilter, setVolFilter] = useState("");
  const [taskFilter, setTaskFilter] = useState("");
  const [groupBy, setGroupBy] = useState("volunteer"); // volunteer | task | role | none

  // Quick presets fill the date range from today's clock.
  const setPreset = (key) => {
    const now = new Date(); const y = now.getFullYear(); const iso = (d) => todayISO(d);
    if (key === "ytd") { setFrom(`${y}-01-01`); setTo(iso(now)); }
    else if (key === "q") { const q = Math.floor(now.getMonth() / 3); setFrom(iso(new Date(y, q * 3, 1))); setTo(iso(now)); }
    else if (key === "30") { const d = new Date(now); d.setDate(d.getDate() - 30); setFrom(iso(d)); setTo(iso(now)); }
    else if (key === "12mo") { const d = new Date(now); d.setFullYear(d.getFullYear() - 1); setFrom(iso(d)); setTo(iso(now)); }
    else if (key === "all") { setFrom(""); setTo(""); }
  };

  // Filter: date range is inclusive; blank ends are open. volHours dates are ISO.
  const rows = (volHours || []).filter((h) => {
    if (from && (h.date || "") < from) return false;
    if (to && (h.date || "") > to) return false;
    if (volFilter && h.volId !== volFilter) return false;
    if (taskFilter === "__none__" && h.taskId) return false;
    else if (taskFilter && taskFilter !== "__none__" && h.taskId !== taskFilter) return false;
    return true;
  });
  const total = rows.reduce((a, h) => a + (Number(h.hours) || 0), 0);
  const rangeLabel = (from || to) ? `${from ? fmtDate(from) : "start"} – ${to ? fmtDate(to) : "today"}` : "all time";

  // Build grouped subtotals.
  const groups = (() => {
    if (groupBy === "none") return null;
    const keyOf = (h) => groupBy === "volunteer" ? h.volId
      : groupBy === "task" ? (h.taskId || "__none__")
      : (h.role || "__none__");
    const labelOf = (k) => groupBy === "volunteer" ? nameFor(k)
      : groupBy === "task" ? (k === "__none__" ? "No task" : taskTitleFor(k))
      : (k === "__none__" ? "No role" : k);
    const m = new Map();
    for (const h of rows) { const k = keyOf(h); const g = m.get(k) || { hours: 0, count: 0 }; g.hours += Number(h.hours) || 0; g.count += 1; m.set(k, g); }
    return [...m.entries()].map(([k, g]) => ({ key: k, label: labelOf(k), ...g })).sort((a, b) => b.hours - a.hours);
  })();

  const groupLabelText = { volunteer: "volunteer", task: "task", role: "role", none: "" }[groupBy];
  const printReport = () => {
    const head = `<h1>Volunteer hours report</h1><div class="sub">${rangeLabel}${volFilter ? " · " + nameFor(volFilter) : ""}${taskFilter && taskFilter !== "__none__" ? " · " + taskTitleFor(taskFilter) : taskFilter === "__none__" ? " · no task" : ""} · ${total.toFixed(1)} hours total</div>`;
    let body = "";
    if (groups) {
      body = `<table><thead><tr><th>${groupLabelText[0].toUpperCase() + groupLabelText.slice(1)}</th><th>Entries</th><th>Hours</th></tr></thead><tbody>` +
        groups.map((g) => `<tr><td>${g.label}</td><td>${g.count}</td><td>${g.hours.toFixed(1)}</td></tr>`).join("") +
        `</tbody></table><div class="row tot"><span>Total</span><span>${total.toFixed(1)} hours</span></div>`;
    } else {
      const sorted = [...rows].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      body = `<table><thead><tr><th>Date</th><th>Volunteer</th><th>Task</th><th>Role</th><th>Hours</th></tr></thead><tbody>` +
        sorted.map((h) => `<tr><td>${fmtDate(h.date)}</td><td>${nameFor(h.volId)}</td><td>${h.taskId ? taskTitleFor(h.taskId) : "—"}</td><td>${h.role || "—"}</td><td>${Number(h.hours).toFixed(1)}</td></tr>`).join("") +
        `</tbody></table><div class="row tot"><span>Total</span><span>${total.toFixed(1)} hours</span></div>`;
    }
    printHTML("Volunteer hours report", head + body);
  };
  const exportCsv = () => {
    const esc = (s) => `"${String(s == null ? "" : s).replace(/"/g, '""')}"`;
    const sorted = [...rows].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const lines = [["Date", "Volunteer", "Task", "Role", "Hours", "Notes"].join(",")]
      .concat(sorted.map((h) => [h.date || "", nameFor(h.volId), h.taskId ? taskTitleFor(h.taskId) : "", h.role || "", Number(h.hours).toFixed(1), h.notes || ""].map(esc).join(",")));
    downloadText("volunteer-hours.csv", lines.join("\n"));
  };

  const selStyle = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{text}</label>;
  const anyFilter = from || to || volFilter || taskFilter;

  return (
    <>
      <Panel T={T} title="Report options">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          {[["30", "Last 30 days"], ["q", "This quarter"], ["ytd", "Year to date"], ["12mo", "Last 12 months"], ["all", "All time"]].map(([k, label]) => (
            <button key={k} onClick={() => setPreset(k)} style={btn(T, "secondary", "sm")}>{label}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 150px" }}>{lbl("From")}<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={selStyle} /></div>
          <div style={{ flex: "1 1 150px" }}>{lbl("To")}<input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={selStyle} /></div>
          <div style={{ flex: "1 1 170px" }}>{lbl("Volunteer")}
            <select value={volFilter} onChange={(e) => setVolFilter(e.target.value)} style={selStyle}>
              <option value="">Everyone</option>
              {volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div style={{ flex: "1 1 170px" }}>{lbl("Task")}
            <select value={taskFilter} onChange={(e) => setTaskFilter(e.target.value)} style={selStyle}>
              <option value="">Any task (and none)</option>
              <option value="__none__">Not tied to a task</option>
              {(tasks || []).map((t) => <option key={t.id} value={t.id}>{t.title}{t.done ? " (done)" : ""}</option>)}
            </select>
          </div>
          <div style={{ flex: "1 1 150px" }}>{lbl("Group by")}
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)} style={selStyle}>
              <option value="volunteer">Volunteer</option>
              <option value="task">Task</option>
              <option value="role">Role</option>
              <option value="none">No grouping (list)</option>
            </select>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 14, alignItems: "center", flexWrap: "wrap" }}>
          <button onClick={printReport} style={btn(T)} disabled={rows.length === 0}>Print report</button>
          <button onClick={exportCsv} style={btn(T, "secondary")} disabled={rows.length === 0}>Export CSV</button>
          {anyFilter && <button onClick={() => { setFrom(""); setTo(""); setVolFilter(""); setTaskFilter(""); }} style={linkBtn(T)}>Clear filters</button>}
        </div>
      </Panel>

      <div className="stat-row" style={statRow}>
        <Stat T={T} n={total.toFixed(1)} l="Hours in range" tone={T.accent} />
        <Stat T={T} n={rows.length} l="Entries" />
        <Stat T={T} n={new Set(rows.map((h) => h.volId)).size} l="Volunteers" />
        <Stat T={T} n={new Set(rows.filter((h) => h.taskId).map((h) => h.taskId)).size} l="Tasks worked" />
      </div>

      <Panel T={T} title={`Results — ${rangeLabel}`} head={<Badge T={T} tone={T.accent}>{total.toFixed(1)} hours</Badge>}>
        {rows.length === 0 ? (
          <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No hours match these filters. Widen the date range or clear a filter.</p>
        ) : groups ? (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{[groupBy === "volunteer" ? "Volunteer" : groupBy === "task" ? "Task" : "Role", "Entries", "Hours", "Share"].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.key} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{g.label}</Td>
                  <Td T={T}>{g.count}</Td>
                  <Td T={T}><strong style={{ color: T.text }}>{g.hours.toFixed(1)}</strong></Td>
                  <Td T={T}>{total > 0 ? Math.round((g.hours / total) * 100) : 0}%</Td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr style={{ borderTop: `2px solid ${T.border}` }}><Td T={T} name><strong>Total</strong></Td><Td T={T}>{rows.length}</Td><Td T={T}><strong style={{ color: T.text }}>{total.toFixed(1)}</strong></Td><Td T={T}>100%</Td></tr></tfoot>
          </table>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Date", "Volunteer", "Task", "Role", "Hours"].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {[...rows].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((h) => (
                <tr key={h.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}>{fmtDate(h.date)}</Td>
                  <Td T={T} name>{nameFor(h.volId)}</Td>
                  <Td T={T}>{h.taskId ? taskTitleFor(h.taskId) : "—"}</Td>
                  <Td T={T}>{h.role || "—"}</Td>
                  <Td T={T}><strong style={{ color: T.text }}>{Number(h.hours).toFixed(1)}</strong></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}

function VolHoursLog({ T, volunteers, volHours, setVolHours, tasks, nameFor, hoursFor, taskTitleFor }) {
  const [adding, setAdding] = useState(false);
  const blankH = () => ({ volId: "", date: todayISO(), hours: "", role: "", taskId: "", notes: "" });
  const [h, setH] = useState(blankH);
  // Open tasks first (most likely target), then completed — both selectable so
  // you can still log hours against something already finished.
  const openTasks = (tasks || []).filter((t) => !t.done);
  const doneTasks = (tasks || []).filter((t) => t.done);
  const addHours = () => { if (!h.volId || !h.hours) return; setVolHours((prev) => [{ id: "h" + Date.now() + Math.random().toString(36).slice(2, 5), ...h, taskId: h.taskId || undefined, hours: Number(h.hours) }, ...prev]); setAdding(false); setH(blankH()); };
  const remove = (id) => setVolHours((prev) => prev.filter((x) => x.id !== id));
  const sorted = [...volHours].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const total = volHours.reduce((a, x) => a + (Number(x.hours) || 0), 0);
  const printLog = () => printHTML("Volunteer hours", `
    <h1>Volunteer hours</h1><div class="sub">${volHours.length} entries · ${total.toFixed(1)} total hours</div>
    <table><thead><tr><th>Date</th><th>Volunteer</th><th>Role</th><th>Task</th><th>Hours</th></tr></thead><tbody>
    ${sorted.map(x => `<tr><td>${fmtDate(x.date)}</td><td>${nameFor(x.volId)}</td><td>${x.role || "—"}</td><td>${x.taskId ? (taskTitleFor ? taskTitleFor(x.taskId) : "") : "—"}</td><td>${Number(x.hours).toFixed(1)}</td></tr>`).join("")}
    </tbody></table>
    <div class="row tot"><span>Total hours</span><span>${total.toFixed(1)}</span></div>`);
  return (
    <>
      <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
        {!adding && <button onClick={() => setAdding(true)} style={btn(T)} disabled={volunteers.length === 0}>+ Log hours</button>}
        <button onClick={printLog} style={btn(T, "secondary")} disabled={!volHours.length}>Print hours report</button>
      </div>
      {volunteers.length === 0 && <Panel T={T}><p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Add a volunteer first, then you can log their hours here.</p></Panel>}
      {adding && (
        <Panel T={T} title="Log hours">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Volunteer</label>
              <select value={h.volId} onChange={(e) => setH({ ...h, volId: e.target.value })}
                style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none" }}>
                <option value="">Choose…</option>
                {volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <Field T={T} label="Date" value={h.date} onChange={(x) => setH({ ...h, date: x })} type="date" />
            <Field T={T} label="Hours" value={h.hours} onChange={(x) => setH({ ...h, hours: x })} type="number" />
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Select T={T} label="Role (optional)" value={h.role} onChange={(x) => setH({ ...h, role: x })} options={["", ...VOL_ROLES]} />
            <div style={{ flex: "1 1 200px", minWidth: 0 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Task (optional)</label>
              <select value={h.taskId} onChange={(e) => setH({ ...h, taskId: e.target.value })}
                style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none" }}>
                <option value="">— none —</option>
                {openTasks.length > 0 && <optgroup label="Open tasks">{openTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>}
                {doneTasks.length > 0 && <optgroup label="Completed tasks">{doneTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>}
              </select>
            </div>
            <Field T={T} label="Notes" value={h.notes} onChange={(x) => setH({ ...h, notes: x })} w={2} />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
            <button onClick={() => setAdding(false)} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={addHours} disabled={!h.volId || !h.hours} style={{ ...btn(T), opacity: (h.volId && h.hours) ? 1 : 0.5 }}>Save</button>
          </div>
        </Panel>
      )}
      <Panel T={T} title="Hours by volunteer">
        {volunteers.length === 0 ? null : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Volunteer", "Entries", "Total hours"].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {volunteers.map((v) => (
                <tr key={v.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{v.name}</Td><Td T={T}>{volHours.filter((x) => x.volId === v.id).length}</Td><Td T={T}><strong style={{ color: T.text }}>{hoursFor(v.id).toFixed(1)}</strong></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <Panel T={T} title="Recent entries">
        {sorted.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No hours logged yet.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Date", "Volunteer", "Role", "Task", "Hours", ""].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {sorted.slice(0, 30).map((x) => (
                <tr key={x.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}>{fmtDate(x.date)}</Td><Td T={T} name>{nameFor(x.volId)}</Td><Td T={T}>{x.role || "—"}</Td><Td T={T}>{x.taskId ? (taskTitleFor ? taskTitleFor(x.taskId) : "—") : "—"}</Td><Td T={T}>{Number(x.hours).toFixed(1)}</Td>
                  <Td T={T}><button onClick={() => remove(x.id)} style={{ ...linkBtn(T), color: T.red }}>Delete</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}

// ════ INVENTORY (owned assets: photo, details, receipt, quantity) ════
function Inventory({ T, inventory, setInventory }) {
  const [editing, setEditing] = useState(null);
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState(""); const [cat, setCat] = useState("All");
  const cats = ["All", ...INV_CATS];
  const rows = inventory.filter((it) => (cat === "All" || it.cat === cat) && it.name.toLowerCase().includes(q.toLowerCase()));
  const totalValue = inventory.reduce((a, it) => a + it.value * it.qty, 0);
  const save = (it) => { setInventory((prev) => prev.some((x) => x.id === it.id) ? prev.map((x) => x.id === it.id ? it : x) : [...prev, it]); setEditing(null); setSel(it.id); };
  const remove = (id) => { setInventory((prev) => prev.filter((x) => x.id !== id)); setSel(null); };

  if (editing) return <InventoryEdit T={T} init={editing} onSave={save} onCancel={() => setEditing(null)} />;

  if (sel) {
    const it = inventory.find((x) => x.id === sel); if (!it) { queueMicrotask(() => setSel(null)); return null; }
    const printTag = () => printHTML(`Inventory, ${it.name}`, `
      <h1>${it.name}</h1><div class="sub">${it.cat} · ${it.location}</div>
      <div class="row"><span class="k">Quantity</span><span>${it.qty}</span></div>
      <div class="row"><span class="k">Value each</span><span>${money(it.value)}</span></div>
      <div class="row tot"><span>Total value</span><span>${money(it.value * it.qty)}</span></div>
      <div class="row"><span class="k">Acquired</span><span>${fmtDate(it.acquired)} · ${it.source}${it.vendor ? " · " + it.vendor : ""}</span></div>
      <div class="row"><span class="k">Receipt on file</span><span>${it.receipt ? "Yes" : "No"}</span></div>
      ${it.notes ? `<div class="row"><span class="k">Notes</span><span>${it.notes}</span></div>` : ""}`);
    return (
      <Page T={T} title={it.name} sub={`${it.cat} · ${it.location}`} back={() => setSel(null)}
        action={<><button onClick={() => setEditing(it)} style={btn(T, "secondary")}>Edit</button><button onClick={printTag} style={btn(T)}>Print</button></>}>
        <div className="two-col" style={two}>
          <Panel T={T} title="Photo">
            {it.photo ? <img src={it.photo} alt={it.name} style={{ width: "100%", borderRadius: T.radiusMd, border: `1px solid ${T.border}` }} />
              : <div style={{ aspectRatio: "4/3", borderRadius: T.radiusMd, border: `1px dashed ${T.borderMid}`, display: "grid", placeItems: "center", color: T.textDim, fontSize: 13, background: T.surfaceAlt }}>No photo</div>}
          </Panel>
          <div>
            <Panel T={T} title="Details">
              <KV T={T} k="Category" v={it.cat} /><KV T={T} k="Location" v={it.location} />
              <KV T={T} k="Quantity" v={<strong style={{ color: T.text }}>{it.qty}</strong>} />
              <KV T={T} k="Value each" v={money(it.value)} />
              <KV T={T} k="Total value" v={<strong style={{ color: T.text }}>{money(it.value * it.qty)}</strong>} />
            </Panel>
            <Panel T={T} title="Acquisition & receipt">
              <KV T={T} k="Acquired" v={fmtDate(it.acquired)} /><KV T={T} k="Source" v={it.source} />
              {it.vendor && <KV T={T} k="From" v={it.vendor} />}
              <KV T={T} k="Receipt" v={it.receipt ? <Badge T={T} tone={T.green}>On file</Badge> : <Badge T={T} tone={T.orange}>None</Badge>} />
              {it.notes && <KV T={T} k="Notes" v={it.notes} />}
            </Panel>
          </div>
        </div>
        <button onClick={() => remove(it.id)} style={{ ...linkBtn(T), color: T.red }}>Remove this item</button>
      </Page>
    );
  }

  const blank = { id: "i" + Date.now(), name: "", cat: "Equipment", location: "", qty: 1, value: 0, acquired: todayISO(), source: "Purchased", vendor: "", photo: null, receipt: false, receiptImg: null, notes: "" };
  return (
    <Page T={T} title="Supplies and Equipment" help={HELP.inventory} sub="Things the society owns: equipment, supplies, and furniture. Photograph an item, record its details, attach a receipt, and track quantity."
      action={<button onClick={() => setEditing(blank)} style={btn(T)}>+ Add item</button>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={inventory.length} l="Items tracked" />
        <Stat T={T} n={inventory.reduce((a, it) => a + it.qty, 0)} l="Total units" />
        <Stat T={T} n={money(totalValue)} l="Estimated value" />
        <Stat T={T} n={inventory.filter((it) => !it.receipt).length} l="Missing a receipt" tone={inventory.some((it) => !it.receipt) ? T.orange : undefined} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 14, marginBottom: 14, flexWrap: "wrap" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search inventory" style={{ flex: 1, minWidth: 220, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 14px", fontSize: 14, color: T.text, outline: "none" }} />
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          {cats.map((c) => <button key={c} onClick={() => setCat(c)} style={{ border: `1px solid ${cat === c ? T.accent : T.border}`, background: cat === c ? T.accentSoft : T.surface, color: cat === c ? T.accent : T.textMuted, padding: "7px 14px", borderRadius: 99, fontSize: 12.5, fontWeight: 600 }}>{c}</button>)}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 14 }}>
        {rows.map((it) => (
          <button key={it.id} onClick={() => setSel(it.id)} className="tile" style={{ textAlign: "left", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, overflow: "hidden", boxShadow: T.shadow, transition: "all .15s", display: "flex", flexDirection: "column" }}>
            <div style={{ aspectRatio: "4/3", background: T.surfaceAlt, display: "grid", placeItems: "center", overflow: "hidden" }}>
              {it.photo ? <img src={it.photo} alt={it.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: 34, opacity: 0.4 }}>📦</span>}
            </div>
            <div style={{ padding: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{it.name}</div>
                <Badge T={T} tone={it.receipt ? T.green : T.orange}>{it.receipt ? "📄" : "no rcpt"}</Badge>
              </div>
              <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 4 }}>{it.cat} · {it.location}</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 12.5 }}>
                <span style={{ color: T.textMuted }}>Qty <strong style={{ color: T.text }}>{it.qty}</strong></span>
                <span style={{ fontFamily: T.fontDisplay, fontWeight: 800 }}>{money(it.value * it.qty)}</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      <p style={tiny(T)}>This is the society's own property, separate from the shop catalog. Use it for insurance, audits, and knowing what you have.</p>
    </Page>
  );
}

// ── add / edit an inventory item, with photo + receipt capture ──
function InventoryEdit({ T, init, onSave, onCancel }) {
  const [it, setIt] = useState(init);
  const set = (k, v) => setIt({ ...it, [k]: v });
  const onPhoto = (e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => set("photo", r.result); r.readAsDataURL(f); };
  const onReceipt = (e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => setIt({ ...it, receiptImg: r.result, receipt: true }); r.readAsDataURL(f); };
  const isNew = init.name === "";
  return (
    <Page T={T} title={isNew ? "Add inventory item" : `Edit ${it.name || "item"}`} sub="Photograph the item, record its details, attach a receipt, and set the quantity." back={onCancel}>
      <div className="two-col" style={two}>
        <Panel T={T} title="Photo">
          <div style={{ aspectRatio: "4/3", borderRadius: T.radiusMd, border: `1px ${it.photo ? "solid" : "dashed"} ${it.photo ? T.border : T.borderMid}`, overflow: "hidden", display: "grid", placeItems: "center", background: T.surfaceAlt, marginBottom: 12 }}>
            {it.photo ? <img src={it.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ color: T.textDim, fontSize: 13, textAlign: "center" }}>No photo yet</span>}
          </div>
          <div style={{ display: "flex", gap: 9 }}>
            <label style={{ ...btn(T, "primary"), flex: 1, textAlign: "center", cursor: "pointer" }}>
              📷 Take photo<input type="file" accept="image/*" capture="environment" onChange={onPhoto} style={{ display: "none" }} />
            </label>
            <label style={{ ...btn(T, "secondary"), flex: 1, textAlign: "center", cursor: "pointer" }}>
              Choose file<input type="file" accept="image/*" onChange={onPhoto} style={{ display: "none" }} />
            </label>
          </div>
          {it.photo && <button onClick={() => set("photo", null)} style={{ ...linkBtn(T), color: T.red, marginTop: 10 }}>Remove photo</button>}
        </Panel>

        <div>
          <Panel T={T} title="Details">
            <div style={{ marginBottom: 12 }}><Field T={T} label="Item name" value={it.name} onChange={(v) => set("name", v)} placeholder="What is it?" /></div>
            <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
              <Select T={T} label="Category" value={it.cat} onChange={(v) => set("cat", v)} options={INV_CATS} />
              <Field T={T} label="Location" value={it.location} onChange={(v) => set("location", v)} placeholder="Where it lives" />
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <Field T={T} label="Quantity" value={it.qty} onChange={(v) => set("qty", Number(v))} type="number" />
              <Field T={T} label="Value each ($)" value={it.value} onChange={(v) => set("value", Number(v))} type="number" />
            </div>
          </Panel>
          <Panel T={T} title="Acquisition">
            <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
              <Field T={T} label="Date acquired" value={it.acquired} onChange={(v) => set("acquired", v)} type="date" />
              <Select T={T} label="Source" value={it.source} onChange={(v) => set("source", v)} options={["Purchased", "Donated", "Grant-funded", "Other"]} />
            </div>
            <Field T={T} label="Vendor or donor" value={it.vendor} onChange={(v) => set("vendor", v)} placeholder="Where it came from" />
          </Panel>
        </div>
      </div>

      <Panel T={T} title="Receipt">
        <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
          <div style={{ width: 160, flexShrink: 0 }}>
            <div style={{ aspectRatio: "3/4", borderRadius: T.radiusMd, border: `1px ${it.receiptImg ? "solid" : "dashed"} ${it.receiptImg ? T.border : T.borderMid}`, overflow: "hidden", display: "grid", placeItems: "center", background: T.surfaceAlt }}>
              {it.receiptImg ? <img src={it.receiptImg} alt="receipt" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ color: T.textDim, fontSize: 12 }}>No receipt</span>}
            </div>
          </div>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Attach a photo or scan of the receipt for purchases. Useful for insurance, audits, and grant reporting.</p>
            <div style={{ display: "flex", gap: 9 }}>
              <label style={{ ...btn(T, "primary"), cursor: "pointer" }}>📷 Photograph receipt<input type="file" accept="image/*" capture="environment" onChange={onReceipt} style={{ display: "none" }} /></label>
              <label style={{ ...btn(T, "secondary"), cursor: "pointer" }}>Upload file<input type="file" accept="image/*,application/pdf" onChange={onReceipt} style={{ display: "none" }} /></label>
            </div>
            {it.receiptImg && <button onClick={() => setIt({ ...it, receiptImg: null, receipt: false })} style={{ ...linkBtn(T), color: T.red, marginTop: 10 }}>Remove receipt</button>}
          </div>
        </div>
      </Panel>

      <Panel T={T} title="Notes">
        <textarea value={it.notes} onChange={(e) => set("notes", e.target.value)} rows={2} placeholder="Condition, serial number, anything worth recording" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical" }} />
      </Panel>

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
        <button onClick={() => onSave(it)} disabled={!it.name.trim()} style={{ ...btn(T), opacity: it.name.trim() ? 1 : 0.5 }}>Save item</button>
      </div>
    </Page>
  );
}

// ════ SETTINGS (import/export, backup/restore, schedule) ════
// ── Point of Sale settings: tax and member discounts ──
function POSSettings({ T, posSettings, setPosSettings, discounts, setDiscounts }) {
  const set = (k, v) => setPosSettings({ ...posSettings, [k]: v });
  const editD = (id, patch) => setDiscounts(discounts.map((d) => d.id === id ? { ...d, ...patch } : d));
  const addD = () => setDiscounts([...discounts, { id: "d" + Date.now(), name: "New discount", kind: "percent", amount: 10 }]);
  const removeD = (id) => setDiscounts(discounts.filter((d) => d.id !== id));
  return (
    <>
      <Panel T={T} title="Sales tax">
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Set your sales-tax rate and whether tax is applied automatically on a new sale. You can still toggle tax on or off for any individual sale at the register.</p>
        <div style={{ display: "flex", gap: 14, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ width: 160 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Tax rate (%)</label>
            <input type="number" step="0.01" value={posSettings.taxRate} onChange={(e) => set("taxRate", Number(e.target.value) || 0)}
              style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 14, color: T.text, outline: "none", boxSizing: "border-box" }} />
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", paddingBottom: 10 }}>
            <input type="checkbox" checked={!!posSettings.taxDefaultOn} onChange={(e) => set("taxDefaultOn", e.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Apply tax by default on new sales</span>
          </label>
        </div>
        <p style={tiny(T)}>Texas state sales tax is 6.25%; with local rates many areas reach 8.25%. Check your jurisdiction. Some items (like certain publications) may be exempt — toggle tax off at the register for those.</p>
      </Panel>

      <Panel T={T} title="Member & other discounts" head={<button onClick={addD} style={btn(T)}>+ Add discount</button>}>
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Set up the discounts you can apply at the register, each as a percentage off or a fixed dollar amount. Pick one per sale when ringing up.</p>
        {discounts.length === 0 ? (
          <div style={{ fontSize: 13.5, color: T.textMuted, padding: "8px 0" }}>No discounts yet. Add one to use it at the register.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Name", "Type", "Amount", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {discounts.map((d) => (
                <tr key={d.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}><input value={d.name} onChange={(e) => editD(d.id, { name: e.target.value })} style={{ width: 160, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 13.5, color: T.text, outline: "none" }} /></Td>
                  <Td T={T}>
                    <select value={d.kind} onChange={(e) => editD(d.id, { kind: e.target.value })} style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 13, color: T.text }}>
                      <option value="percent">Percent off</option>
                      <option value="fixed">Fixed $ off</option>
                    </select>
                  </Td>
                  <Td T={T}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                      {d.kind === "fixed" && <span style={{ color: T.textDim }}>$</span>}
                      <input type="number" value={d.amount} onChange={(e) => editD(d.id, { amount: Number(e.target.value) || 0 })} style={{ width: 70, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 13.5, color: T.text, outline: "none" }} />
                      {d.kind === "percent" && <span style={{ color: T.textDim }}>%</span>}
                    </span>
                  </Td>
                  <Td T={T}><button onClick={() => removeD(d.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p style={tiny(T)}>These appear as choices at the register. Applying one is optional and only affects that sale; you can remove it before taking payment.</p>
      </Panel>
    </>
  );
}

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

// catalog CSV import — reads a real file (columns: code, name, category, price, stock)
function CatalogImport({ T, stock, setStock, done }) {
  const [step, setStep] = useState(0); // 0 = choose file, 1 = review, 2 = done
  const [parsed, setParsed] = useState([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [decisions, setDecisions] = useState({});

  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name); setError("");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCSV(String(reader.result));
        if (rows.length < 2) { setError("That file has no data rows."); return; }
        const hdr = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
        const idx = (names) => hdr.findIndex((h) => names.includes(h));
        const ci = idx(["code", "sku", "itemcode"]); const ni = idx(["name", "item", "product", "title"]);
        const cati = idx(["category", "cat", "type"]); const pi = idx(["price", "cost", "amount"]); const si = idx(["stock", "qty", "quantity", "count", "onhand"]);
        if (ni === -1) { setError("Could not find a name/product column in that file."); return; }
        const recs = rows.slice(1).map((r) => ({
          code: ci >= 0 ? (r[ci] || "").trim() : "",
          name: (r[ni] || "").trim(),
          cat: cati >= 0 ? (r[cati] || "").trim() : "Misc",
          price: pi >= 0 ? Number(String(r[pi]).replace(/[^0-9.]/g, "")) || 0 : 0,
          stock: si >= 0 ? parseInt(String(r[si]).replace(/[^0-9-]/g, ""), 10) || 0 : 0,
        })).filter((r) => r.name);
        setParsed(recs); setStep(1);
      } catch (err) { setError("Could not read that file as CSV. " + String(err)); }
    };
    reader.onerror = () => setError("Could not read the file.");
    reader.readAsText(f);
  };

  const hasCode = (r) => r.code && r.code.trim() !== "";
  const isDup = (r) => hasCode(r) && stock.some((p) => p.code.toLowerCase() === r.code.toLowerCase());
  const dups = parsed.filter(isDup); const fresh = parsed.filter((r) => !isDup(r));
  const doImport = () => {
    fresh.forEach((r) => setStock((s) => [...s, { id: "p" + Date.now() + Math.random().toString(36).slice(2, 5), code: r.code || ("SKU-" + Math.floor(1000 + Math.random() * 9000)), name: r.name, cat: r.cat, price: r.price, stock: r.stock }]));
    dups.forEach((r, i) => { if (decisions[i] === "update") setStock((s) => s.map((p) => p.code.toLowerCase() === r.code.toLowerCase() ? { ...p, name: r.name, cat: r.cat, price: r.price, stock: r.stock } : p)); });
    setStep(2);
  };
  const addedCount = fresh.length + Object.values(decisions).filter((d) => d === "update").length;

  return (
    <Panel T={T} title="Import catalog from CSV" head={<button onClick={done} style={linkBtn(T)}>Cancel</button>}>
      {step === 0 && (<>
        <label style={{ display: "block", border: `2px dashed ${T.borderMid}`, borderRadius: T.radiusLg, padding: "34px 20px", textAlign: "center", cursor: "pointer" }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>📄</div>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Choose a catalog CSV</div>
          <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 14 }}>Columns: code, name, category, price, stock. A header row is required.</div>
          <span style={btn(T)}>Browse for a file</span>
          <input type="file" accept=".csv,text/csv" onChange={onFile} style={{ display: "none" }} />
        </label>
        {error && <p style={{ fontSize: 13, color: T.red, marginTop: 12 }}>{error}</p>}
      </>)}

      {step === 1 && (<>
        <div className="stat-row" style={statRow}>
          <Stat T={T} n={fresh.length} l="New products" tone={T.green} />
          <Stat T={T} n={dups.length} l="Already in catalog" tone={dups.length ? T.orange : undefined} />
          <Stat T={T} n={parsed.length} l={`Rows in ${fileName}`} />
        </div>
        {dups.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Matches by item code, your decision:</div>
            {dups.map((r, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.code} · {r.name}</div><div style={muted2(T)}>matches an existing item</div></div>
                <button onClick={() => setDecisions({ ...decisions, [i]: "skip" })} style={btn(T, decisions[i] === "skip" || decisions[i] === undefined ? "primary" : "secondary", "sm")}>Skip</button>
                <button onClick={() => setDecisions({ ...decisions, [i]: "update" })} style={btn(T, decisions[i] === "update" ? "primary" : "secondary", "sm")}>Update</button>
              </div>
            ))}
          </div>
        )}
        {fresh.length > 0 && (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Code", "Item", "Price", "Stock"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{fresh.slice(0, 50).map((r, i) => <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T}>{r.code || "—"}</Td><Td T={T} name>{r.name}</Td><Td T={T}>{money(r.price)}</Td><Td T={T}>{r.stock}</Td></tr>)}</tbody>
          </table>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={() => setStep(0)} style={btn(T, "secondary")}>Back</button>
          <button onClick={doImport} disabled={addedCount === 0} style={{ ...btn(T), opacity: addedCount ? 1 : 0.5 }}>Import {addedCount} item{addedCount === 1 ? "" : "s"}</button>
        </div>
      </>)}

      {step === 2 && (
        <div style={{ textAlign: "center", padding: "26px 20px" }}>
          <div style={{ width: 46, height: 46, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 23, margin: "0 auto 12px" }}>✓</div>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Catalog imported</div>
          <div style={{ fontSize: 13, color: T.textMuted, marginTop: 4 }}>{addedCount} item{addedCount === 1 ? "" : "s"} added or updated.</div>
          <button onClick={done} style={{ ...btn(T), marginTop: 18 }}>Done</button>
        </div>
      )}
    </Panel>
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



// ── Tasks ──
function Tasks({ T, tasks, setTasks, contacts, committees, mainTeamUser, goReports }) {
  const [editing, setEditing] = useState(null);   // task being edited (or "new")
  const [detail, setDetail] = useState(null);     // task open in detail
  const [priTab, setPriTab] = useState("All");
  const [personFilter, setPersonFilter] = useState("");
  const [committeeFilter, setCommitteeFilter] = useState("");
  const [showDone, setShowDone] = useState(false);

  // people assignable to tasks = contacts tagged as volunteers, shown by full name
  const assignable = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer")).sort((a, b) => fullName(a).localeCompare(fullName(b)));

  const blank = () => ({ id: "t" + Date.now(), title: "", description: "", contact: "", priority: "Medium", due: todayISO(), reminder: "", done: false, file: "", assignedTo: mainTeamUser || "", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "" });

  const save = (t) => {
    setTasks((prev) => prev.some((x) => x.id === t.id) ? prev.map((x) => x.id === t.id ? t : x) : [t, ...prev]);
    setEditing(null);
  };
  const remove = (id) => { appConfirm("Delete this task?").then((ok) => { if (ok) { setTasks((prev) => prev.filter((x) => x.id !== id)); setDetail(null); } }); };
  const toggleDone = (t) => {
    const nowDone = !t.done;
    setTasks((prev) => {
      let next = prev.map((x) => x.id === t.id ? { ...x, done: nowDone } : x);
      // recurring: completing spawns the next occurrence
      if (nowDone && t.recurrence && t.recurrence.type !== "none") {
        const nd = nextOccurrence(t.due, t.recurrence);
        if (nd) next = [{ ...t, id: "t" + Date.now(), due: nd, done: false, completionNotes: "" }, ...next];
      }
      return next;
    });
  };

  const filtered = (tasks || []).filter((t) => {
    if (!showDone && t.done) return false;
    if (showDone && !t.done) return false;
    if (priTab !== "All" && t.priority !== priTab) return false;
    if (personFilter && t.assignedTo !== personFilter) return false;
    if (committeeFilter && t.assignedToCommittee !== committeeFilter) return false;
    return true;
  }).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));

  // printable report respecting the current filters
  const printReport = () => {
    const assignedLabel = (t) => t.assignedTo ? teamMemberName(contacts, t.assignedTo) : t.assignedToCommittee ? committeeName(committees, t.assignedToCommittee) : "Unassigned";
    const rows = filtered.map((t) => `<tr${t.done ? ' style="opacity:.55"' : ""}><td><strong>${t.title}</strong>${t.description ? `<br><span style="color:#888;font-size:12px">${t.description}</span>` : ""}</td><td>${t.priority}</td><td>${t.due ? fmtDate(t.due) : "—"}</td><td>${assignedLabel(t)}</td><td>${t.done ? "✓ Done" : "Pending"}</td></tr>`).join("");
    const parts = [showDone ? "Completed" : "Open", priTab !== "All" ? priTab + " priority" : "", personFilter ? teamMemberName(contacts, personFilter) : "", committeeFilter ? committeeName(committees, committeeFilter) : ""].filter(Boolean).join(" · ");
    printHTML(`Task report — ${parts}`, `<h1>Task report</h1><p style="color:#666;font-size:13px">${parts} · ${filtered.length} task${filtered.length === 1 ? "" : "s"} · ${fmtDate(todayISO())}</p><table style="width:100%;border-collapse:collapse;margin-top:14px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th>Task</th><th>Priority</th><th>Due</th><th>Assigned</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`);
  };

  const inputBase = { border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box", width: "100%" };

  if (editing) {
    const t = editing; const set = (k, v) => setEditing({ ...t, [k]: v });
    const setRec = (k, v) => setEditing({ ...t, recurrence: { ...t.recurrence, [k]: v } });
    return (
      <Page T={T} title={tasks.some((x) => x.id === t.id) ? "Edit task" : "New task"} back={() => setEditing(null)}
        action={<button onClick={() => { if (t.title.trim()) save(t); else appAlert("Give the task a title."); }} style={btn(T)}>Save task</button>}>
        <Panel T={T}>
          <label style={lblS(T)}>Title</label>
          <input value={t.title} onChange={(e) => set("title", e.target.value)} placeholder="What needs doing?" autoFocus style={inputBase} />
          <div style={{ height: 12 }} />
          <label style={lblS(T)}>Description</label>
          <textarea value={t.description} onChange={(e) => set("description", e.target.value)} rows={2} style={{ ...inputBase, resize: "vertical", fontFamily: T.fontBody }} />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <div style={{ flex: "1 1 140px" }}><label style={lblS(T)}>Priority</label>
              <select value={t.priority} onChange={(e) => set("priority", e.target.value)} style={inputBase}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div>
            <div style={{ flex: "1 1 140px" }}><label style={lblS(T)}>Due date</label>
              <input type="date" value={t.due} onChange={(e) => set("due", e.target.value)} style={inputBase} /></div>
            <div style={{ flex: "1 1 120px" }}><label style={lblS(T)}>Due time <span style={{ fontWeight: 400, color: T.textDim }}>(optional)</span></label>
              <input type="time" value={t.reminder} onChange={(e) => set("reminder", e.target.value)} style={inputBase} /></div>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <div style={{ flex: "1 1 180px" }}><label style={lblS(T)}>Assign to person<Tip T={T} text="Only contacts tagged as volunteers appear here. Add the Volunteer tag on a contact (or put them on a committee) to make them assignable." /></label>
              <select value={t.assignedTo} onChange={(e) => set("assignedTo", e.target.value)} style={inputBase}>
                <option value="">— none —</option>
                {assignable.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
              </select></div>
            <div style={{ flex: "1 1 180px" }}><label style={lblS(T)}>Assign to committee</label>
              <select value={t.assignedToCommittee} onChange={(e) => set("assignedToCommittee", e.target.value)} style={inputBase}>
                <option value="">— none —</option>
                {(committees || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></div>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <div style={{ flex: "1 1 160px" }}><label style={lblS(T)}>Repeat</label>
              <select value={t.recurrence.type} onChange={(e) => setRec("type", e.target.value)} style={inputBase}>
                <option value="none">Does not repeat</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select></div>
            <div style={{ flex: "1 1 200px" }}><label style={lblS(T)}>Related contact (free text)</label>
              <input value={t.contact} onChange={(e) => set("contact", e.target.value)} placeholder="Name / phone" style={inputBase} /></div>
          </div>
          <p style={{ ...tiny(T), marginTop: 12 }}>Completing a repeating task automatically creates the next one. Due-date reminders show in the notification bell and as desktop alerts (Settings → Notifications).</p>
        </Panel>
      </Page>
    );
  }

  if (detail) {
    const t = detail;
    return (
      <Page T={T} title={t.title} back={() => setDetail(null)}
        action={<div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => { setEditing(t); setDetail(null); }} style={btn(T, "secondary")}>Edit</button>
          <button onClick={() => toggleDone(t)} style={btn(T)}>{t.done ? "Mark pending" : "Mark complete"}</button>
        </div>}>
        <Panel T={T}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
            <Badge T={T} tone={priTone(T, t.priority)}>{t.priority}</Badge>
            <Badge T={T} tone={t.done ? T.green : T.textMuted}>{t.done ? "✓ Complete" : "Pending"}</Badge>
          </div>
          {t.description && <KV T={T} k="Description" v={t.description} />}
          {t.contact && <KV T={T} k="Contact" v={t.contact} />}
          {t.due && <KV T={T} k="Due" v={fmtDate(t.due)} />}
          {t.reminder && <KV T={T} k="Due time" v={fmtReminder(t.reminder)} />}
          {t.assignedTo && <KV T={T} k="Assigned to" v={teamMemberName(contacts, t.assignedTo)} />}
          {t.assignedToCommittee && <KV T={T} k="Committee" v={committeeName(committees, t.assignedToCommittee)} />}
          {t.recurrence && t.recurrence.type !== "none" && <KV T={T} k="Repeats" v={t.recurrence.type} />}
        </Panel>
        <Panel T={T} title="Completion notes">
          <textarea value={t.completionNotes} onChange={(e) => { const v = e.target.value; setDetail({ ...t, completionNotes: v }); setTasks((prev) => prev.map((x) => x.id === t.id ? { ...x, completionNotes: v } : x)); }} rows={4} placeholder="What happened, outcomes, follow-ups…" style={{ ...inputBase, resize: "vertical", fontFamily: T.fontBody }} />
        </Panel>
        <div style={{ marginTop: 8 }}>
          <button onClick={() => remove(t.id)} style={{ ...btn(T, "secondary"), color: T.red }}>Delete task</button>
        </div>
      </Page>
    );
  }

  return (
    <Page T={T} title="Tasks" help={HELP.tasks} sub="Track work, assign it to your team and committees, and check it off."
      action={<div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => goReports ? goReports() : printReport()} style={btn(T, "secondary")}>Task reports ↗</button>
        <button onClick={() => setEditing(blank())} style={btn(T)}>+ New task</button>
      </div>}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16, alignItems: "center" }}>
        <div style={{ display: "flex", gap: 4, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 4 }}>
          {["All", ...PRIORITIES].map((p) => (
            <button key={p} onClick={() => setPriTab(p)} style={{ padding: "6px 12px", borderRadius: T.radiusMd, border: "none", cursor: "pointer", background: priTab === p ? T.accent : "transparent", color: priTab === p ? "#fff" : T.textMuted, fontWeight: 700, fontSize: 12.5 }}>{p}</button>
          ))}
        </div>
        <select value={personFilter} onChange={(e) => setPersonFilter(e.target.value)} style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13, color: T.text }}>
          <option value="">All people</option>
          {assignable.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
        </select>
        <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13, color: T.text }}>
          <option value="">All committees</option>
          {(committees || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button onClick={() => setShowDone(!showDone)} style={btn(T, showDone ? "primary" : "secondary", "sm")}>{showDone ? "Showing completed" : "Show completed"}</button>
      </div>

      <Panel T={T} pad={0}>
        {filtered.length === 0 ? (
          <p style={{ padding: 24, color: T.textMuted, fontSize: 13, textAlign: "center" }}>No {showDone ? "completed" : "open"} tasks{priTab !== "All" ? ` at ${priTab} priority` : ""}.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th T={T}>Task</Th><Th T={T}>Priority</Th><Th T={T}>Due</Th><Th T={T}>Assigned</Th><Th T={T}></Th></tr></thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} style={{ cursor: "pointer", borderBottom: `1px solid ${T.border}` }} onClick={() => setDetail(t)}>
                  <Td T={T} name><span style={{ textDecoration: t.done ? "line-through" : "none", opacity: t.done ? 0.6 : 1 }}>{t.title}</span></Td>
                  <Td T={T}><Badge T={T} tone={priTone(T, t.priority)}>{t.priority}</Badge></Td>
                  <Td T={T}>{t.due ? fmtDate(t.due) : "—"}</Td>
                  <Td T={T}>{t.assignedTo ? teamMemberName(contacts, t.assignedTo) : t.assignedToCommittee ? committeeName(committees, t.assignedToCommittee) : "—"}</Td>
                  <Td T={T}><button onClick={(e) => { e.stopPropagation(); toggleDone(t); }} style={{ ...btn(T, "secondary", "sm") }}>{t.done ? "Reopen" : "Done"}</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </Page>
  );
}

// ── Committees ──
function Committees({ T, committees, setCommittees, contacts, setContacts, contactTags, setContactTags, tasks, setTasks, calEvents, setCalEvents, mainTeamUser, letterheads, orgInfo, letterLogo, go }) {
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [memberQuery, setMemberQuery] = useState("");
  const [taskEditing, setTaskEditing] = useState(null); // { committeeId, task }
  const [calChoice, setCalChoice] = useState(null); // { task } — the "add to calendar" chooser
  const [deleteConfirm, setDeleteConfirm] = useState(null); // committee to delete
  const blank = () => ({ id: "c" + Date.now(), name: "", description: "", chairId: "", memberIds: [], meetings: [], reminders: [] });

  // ensure the Volunteer tag exists, and apply it to a contact who joins a committee
  const ensureVolunteerTag = (id) => {
    if (setContactTags && !(contactTags || []).includes("Volunteer")) setContactTags([...(contactTags || []), "Volunteer"]);
    if (setContacts) setContacts((prev) => prev.map((c) => c.id === id && !(c.tags || []).includes("Volunteer") ? { ...c, tags: [...(c.tags || []), "Volunteer"] } : c));
  };

  // Advance any past-due recurring reminders to their next occurrence, and
  // create calendar events for upcoming meetings when notify includes calendar.
  const advanceReminders = (committee) => {
    const today = todayISO();
    const reminders = (committee.reminders || []).map((rem) => {
      if (!rem.enabled || !rem.nextDate || rem.nextDate >= today) return rem;
      if (rem.frequency === "once") return { ...rem, enabled: false }; // one-shot, disable
      // Advance: step forward by the interval until nextDate is today or future.
      let d = new Date(rem.nextDate + "T12:00:00");
      if (isNaN(d)) return rem; // malformed saved date — leave it alone rather than crash on toISOString
      const stepDays = rem.frequency === "weekly" ? 7 : rem.frequency === "biweekly" ? 14 : 0;
      const todayD = new Date(today + "T12:00:00");
      if (stepDays) { while (d < todayD) d = new Date(d.getTime() + stepDays * 864e5); }
      else { /* monthly */ while (d < todayD) { d.setMonth(d.getMonth() + 1); } }
      return { ...rem, nextDate: todayISO(d) };
    });
    return { ...committee, reminders };
  };
  const syncCalendarReminders = (committee) => {
    if (!setCalEvents) return;
    for (const rem of (committee.reminders || [])) {
      if (!rem.enabled || !rem.nextDate) continue;
      // Every enabled reminder goes on the calendar. (Older saved reminders may
      // still carry notify:"email" from when email reminders existed — those
      // must not be silently skipped now that email is gone.)
      // Only create if no matching calEvent already exists for this reminder+date.
      setCalEvents((prev) => {
        const key = `comrem:${rem.id}:${rem.nextDate}`;
        if ((prev || []).some((e) => e._remKey === key)) return prev;
        return [...(prev || []), {
          id: "ce" + Date.now() + Math.random().toString(36).slice(2, 5),
          _remKey: key,
          title: rem.title || "Committee meeting",
          type: "Meeting",
          date: rem.nextDate,
          allDay: !rem.time,
          start: rem.time || "",
          end: "",
          repeat: "none",
          repeatUntil: "",
          notes: `${committee.name || "Committee"} meeting`,
        }];
      });
    }
  };
  const save = (c) => {
    const advanced = advanceReminders(c);
    setCommittees((prev) => prev.some((x) => x.id === advanced.id) ? prev.map((x) => x.id === advanced.id ? advanced : x) : [...prev, advanced]);
    syncCalendarReminders(advanced);
    setEditing(null);
  };
  // Delete is confirmed through an in-app modal (window.confirm has been unreliable
  // in packaged Electron — same class of bug as window.prompt was for the QR
  // generator). setDeleteConfirm opens the modal; doDelete completes it.
  const doDelete = (id) => { setCommittees((prev) => prev.filter((x) => x.id !== id)); setDetail(null); setDeleteConfirm(null); };
  const inputBase = { border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box", width: "100%" };

  // ── task helpers ──
  // Save (create or update) a task, keeping the committee link intact.
  const saveTask = (task) => {
    if (!setTasks) return;
    setTasks((prev) => prev.some((t) => t.id === task.id) ? prev.map((t) => t.id === task.id ? task : t) : [...prev, task]);
    setTaskEditing(null);
  };
  const deleteTask = (id) => {
    if (!setTasks) return;
    appConfirm("Delete this task?").then((ok) => { if (ok) setTasks((prev) => prev.filter((t) => t.id !== id)); });
  };
  const toggleDone = (id) => setTasks && setTasks((prev) => prev.map((t) => t.id === id ? { ...t, done: !t.done } : t));

  // Add a task to the calendar as a scheduled event (a meeting-style entry), NOT
  // just a due-date dot. The dot for the due date is already automatic when the
  // task has one — buildCalItems in the Calendar shows every open task with a
  // due date. This helper is for when the user wants a proper timed event.
  const addTaskAsEvent = (task, when, opts) => {
    if (!setCalEvents) return;
    const ev = { id: "ce" + Date.now() + Math.random().toString(36).slice(2, 5),
      title: task.title || "Committee task",
      type: "Meeting",
      date: when || task.due || todayISO(),
      allDay: !opts || !opts.start,
      start: (opts && opts.start) || "",
      end: (opts && opts.end) || "",
      repeat: "none", repeatUntil: "",
      notes: task.description || "",
    };
    setCalEvents((prev) => [...(prev || []), ev]);
  };

  // Print the task list for a committee (letter-sized, black-on-white for the
  // Epson EcoTank; reuses the app's shared printHTML pipeline).
  const printCommitteeTasks = (committee, list) => {
    const rows = list.map((t) => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;vertical-align:top">
          <div style="font-weight:600">${(t.title || "(untitled)").replace(/</g, "&lt;")}</div>
          ${t.description ? `<div style="font-size:11.5px;color:#555;margin-top:2px">${t.description.replace(/</g, "&lt;")}</div>` : ""}
        </td>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;font-size:12px">${t.priority || "—"}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;font-size:12px">${t.due ? fmtDate(t.due) : "—"}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;font-size:12px">${t.done ? "✓ Done" : "Open"}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;font-size:12px">${t.assignedTo || "—"}</td>
      </tr>
    `).join("");
    const chair = committee.chairId ? (contacts || []).find((p) => p.id === committee.chairId) : null;
    const members = (committee.memberIds || []).map((id) => (contacts || []).find((p) => p.id === id)).filter(Boolean);
    const body = `
      <h2 style="font-size:20px;margin:0 0 4px">${(committee.name || "Committee").replace(/</g, "&lt;")}</h2>
      <div style="color:#555;font-size:12px;margin-bottom:12px">Task list — printed ${new Date().toLocaleDateString()}</div>
      ${chair ? `<div style="font-size:12.5px;margin-bottom:4px"><strong>Chair:</strong> ${fullName(chair)}</div>` : ""}
      ${members.length ? `<div style="font-size:12.5px;margin-bottom:14px"><strong>Members:</strong> ${members.map((p) => fullName(p)).join(", ")}</div>` : ""}
      ${list.length === 0
        ? `<p style="color:#666;font-style:italic">No tasks assigned to this committee yet.</p>`
        : `<table style="width:100%;border-collapse:collapse;font-size:13px">
             <thead><tr style="background:#f4f4f4;text-align:left">
               <th style="padding:6px 8px;border-bottom:2px solid #333">Task</th>
               <th style="padding:6px 8px;border-bottom:2px solid #333">Priority</th>
               <th style="padding:6px 8px;border-bottom:2px solid #333">Due</th>
               <th style="padding:6px 8px;border-bottom:2px solid #333">Status</th>
               <th style="padding:6px 8px;border-bottom:2px solid #333">Assigned to</th>
             </tr></thead>
             <tbody>${rows}</tbody>
           </table>`
      }
    `;
    const lh = (letterheads || []).find((h) => h.isDefault) || (letterheads || [])[0] || null;
    printHTML(`${committee.name || "Committee"} — Task list`, body, renderLetterhead(lh, orgInfo, letterLogo));
  };

  if (editing) {
    const c = editing; const set = (k, v) => setEditing({ ...c, [k]: v });
    // Guard: an older committee record might have no memberIds field yet; treat
    // it as an empty array so .includes doesn't throw and crash the render (a
    // silent crash here would look exactly like "no way to add members").
    const memberIds = Array.isArray(c.memberIds) ? c.memberIds : [];
    const addMember = (id) => { ensureVolunteerTag(id); setEditing({ ...c, memberIds: memberIds.includes(id) ? memberIds : [...memberIds, id] }); setMemberQuery(""); };
    const removeMember = (id) => setEditing({ ...c, memberIds: memberIds.filter((x) => x !== id), chairId: c.chairId === id ? "" : c.chairId });
    const chosen = memberIds.map((id) => (contacts || []).find((p) => p.id === id)).filter(Boolean);
    const q = memberQuery.trim().toLowerCase();
    const matches = q ? (contacts || []).filter((p) => !memberIds.includes(p.id) && fullName(p).toLowerCase().includes(q)).slice(0, 8) : [];
    return (
      <Page T={T} title={committees.some((x) => x.id === c.id) ? "Edit committee" : "New committee"} back={() => setEditing(null)}
        action={<button onClick={() => { if (c.name.trim()) save(c); else appAlert("Name the committee."); }} style={btn(T)}>Save</button>}>
        <Panel T={T}>
          <label style={lblS(T)}>Name</label>
          <input value={c.name} onChange={(e) => set("name", e.target.value)} autoFocus style={inputBase} />
          <div style={{ height: 12 }} />
          <label style={lblS(T)}>Description</label>
          <input value={c.description} onChange={(e) => set("description", e.target.value)} style={inputBase} />
          <div style={{ height: 16 }} />
          <label style={lblS(T)}>Members ({chosen.length})</label>
          <p style={{ ...tiny(T), marginTop: 2, marginBottom: 8 }}>Type a contact's name in the search box below to add them. Click × on a chip to remove someone. Anyone added is automatically tagged as a Volunteer.</p>
          {chosen.length > 0 ? (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 10 }}>
              {chosen.map((p) => (
                <span key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 8px 5px 12px", borderRadius: 20, border: `1.5px solid ${T.accent}`, background: T.accentSoft, color: T.accent, fontSize: 12.5, fontWeight: 600 }}>
                  {fullName(p)}<button onClick={() => removeMember(p.id)} title="Remove from committee" style={{ border: "none", background: "none", color: T.accent, cursor: "pointer", fontSize: 16, lineHeight: 1, padding: 0 }}>×</button>
                </span>
              ))}
            </div>
          ) : (
            <div style={{ background: T.surfaceAlt, border: `1px dashed ${T.border}`, borderRadius: T.radiusMd, padding: "10px 12px", fontSize: 12, color: T.textMuted, marginBottom: 10 }}>No members yet. Search below to add the first one.</div>
          )}
          <input value={memberQuery} onChange={(e) => setMemberQuery(e.target.value)} placeholder="Search contacts to add…" style={inputBase} />
          {matches.length > 0 && (
            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginTop: 6, overflow: "hidden" }}>
              {matches.map((p) => (
                <button key={p.id} onClick={() => addMember(p.id)} style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 12px", border: "none", borderBottom: `1px solid ${T.border}`, background: T.surface, color: T.text, fontSize: 13, cursor: "pointer" }}>
                  + {fullName(p)}{(p.tags || []).includes("Volunteer") ? "" : <span style={{ color: T.textDim, fontSize: 11.5 }}>  · will be tagged Volunteer</span>}
                </button>
              ))}
            </div>
          )}
          {q && matches.length === 0 && <p style={{ ...tiny(T), marginTop: 6 }}>No matching contacts. Add them under Contacts first, then come back here.</p>}
          {chosen.length > 0 && (
            <>
              <div style={{ height: 16 }} />
              <label style={lblS(T)}>Chair</label>
              <p style={{ ...tiny(T), marginTop: 2, marginBottom: 6 }}>Pick one member to lead the committee. Only current members can be chair.</p>
              <select value={c.chairId || ""} onChange={(e) => set("chairId", e.target.value)} style={inputBase}>
                <option value="">— No chair —</option>
                {chosen.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
              </select>
            </>
          )}
        </Panel>

        {/* ── Meeting reminders ── */}
        <Panel T={T} title="Meeting reminders"
          head={<button onClick={() => {
            const r = { id: "rem" + Date.now() + Math.random().toString(36).slice(2, 5), title: c.name ? `${c.name} meeting` : "Committee meeting", frequency: "monthly", dayOfWeek: "1", nextDate: "", time: "18:00", notify: "both", leadDays: 2, emailMode: "lead", emailDate: "", emailTime: "09:00", enabled: true, body: "" };
            set("reminders", [...(c.reminders || []), r]);
          }} style={btn(T, "primary", "sm")}>+ Add reminder</button>}>
          {!(c.reminders || []).length ? (
            <p style={tiny(T)}>No reminders yet. Add one to schedule meeting alerts by email, calendar, or both.</p>
          ) : (c.reminders || []).map((rem, ri) => {
            const setRem = (k, v) => set("reminders", (c.reminders || []).map((r, i) => i === ri ? { ...r, [k]: v } : r));
            const removeRem = () => set("reminders", (c.reminders || []).filter((_, i) => i !== ri));
            return (
              <div key={rem.id} style={{ padding: "14px 0", borderBottom: ri < (c.reminders || []).length - 1 ? `1px solid ${T.border}` : "none" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <input type="checkbox" checked={!!rem.enabled} onChange={(e) => setRem("enabled", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                  <input value={rem.title} onChange={(e) => setRem("title", e.target.value)} placeholder="Reminder title" style={{ ...inputBase, flex: 1, fontWeight: 600 }} />
                  <button onClick={removeRem} title="Remove this reminder" style={{ ...btn(T, "secondary", "sm"), color: T.red, padding: "3px 8px" }}>✕</button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 14px", marginBottom: 10 }}>
                  <div>
                    <label style={{ ...lblS(T), marginBottom: 3 }}>Frequency</label>
                    <select value={rem.frequency} onChange={(e) => setRem("frequency", e.target.value)} style={inputBase}>
                      <option value="once">Once</option>
                      <option value="weekly">Every week</option>
                      <option value="biweekly">Every two weeks</option>
                      <option value="monthly">Every month</option>
                    </select>
                  </div>
                  {rem.frequency !== "once" && (
                    <div>
                      <label style={{ ...lblS(T), marginBottom: 3 }}>Day of week</label>
                      <select value={rem.dayOfWeek || "1"} onChange={(e) => setRem("dayOfWeek", e.target.value)} style={inputBase}>
                        {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => <option key={i} value={String(i)}>{d}</option>)}
                      </select>
                    </div>
                  )}
                  <div>
                    <label style={{ ...lblS(T), marginBottom: 3 }}>{rem.frequency === "once" ? "Date" : "Next occurrence"}</label>
                    <input type="date" value={rem.nextDate || ""} onChange={(e) => setRem("nextDate", e.target.value)} style={inputBase} />
                  </div>
                  <div>
                    <label style={{ ...lblS(T), marginBottom: 3 }}>Time</label>
                    <input type="time" value={rem.time || "18:00"} onChange={(e) => setRem("time", e.target.value)} style={inputBase} />
                  </div>
                </div>
              </div>
            );
          })}
          {(c.reminders || []).length > 0 && (
            <p style={{ ...tiny(T), marginTop: 8 }}>Calendar entries are created automatically as the meeting date approaches, and a desktop reminder shows when it's within a few days (Settings → Notifications).</p>
          )}
        </Panel>
      </Page>
    );
  }

  if (detail) {
    const c = (committees || []).find((x) => x.id === detail.id) || detail;
    const members = (c.memberIds || []).map((id) => (contacts || []).find((p) => p.id === id)).filter(Boolean);
    const chair = c.chairId ? (contacts || []).find((p) => p.id === c.chairId) : null;
    const cTasks = (tasks || []).filter((t) => t.assignedToCommittee === c.id);
    const newBlankTask = () => ({ id: "t" + Date.now(), title: "", description: "", contact: "", priority: "Medium", due: "", reminder: "", done: false, file: "", assignedTo: mainTeamUser || "", assignedToCommittee: c.id, recurrence: { type: "none" }, completionNotes: "" });
    return (
      <Page T={T} title={c.name} sub={c.description} back={() => setDetail(null)}
        action={<>
          <button onClick={() => printCommitteeTasks(c, cTasks)} disabled={cTasks.length === 0} style={{ ...btn(T, "secondary"), opacity: cTasks.length === 0 ? 0.5 : 1 }}>🖨 Print tasks</button>
          <button onClick={() => { setEditing(c); setDetail(null); }} style={btn(T, "secondary")}>Edit</button>
        </>}>
        <Panel T={T} title={`Members (${members.length})`}>
          {chair && (
            <div style={{ marginBottom: 10, fontSize: 12.5, color: T.textMuted }}>
              <strong style={{ color: T.text }}>Chair:</strong> <span style={{ color: T.accent, fontWeight: 600 }}>{fullName(chair)}</span>
            </div>
          )}
          {members.length === 0 ? <p style={tiny(T)}>No members yet.</p> :
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>{members.map((p) => (
              <Badge key={p.id} T={T} tone={p.id === c.chairId ? T.orange : T.accent}>
                {p.id === c.chairId ? "★ " : ""}{fullName(p)}
              </Badge>
            ))}</div>}
        </Panel>
        <Panel T={T} title={`Tasks (${cTasks.length})`}
          head={setTasks ? <button onClick={() => setTaskEditing({ committeeId: c.id, task: newBlankTask() })} style={btn(T, "primary", "sm")}>+ New task</button> : null}
          pad={cTasks.length ? 0 : 20}>
          {cTasks.length === 0 ? <p style={tiny(T)}>No tasks assigned to this committee yet. Use "+ New task" to add one.</p> : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>
                <Th T={T}></Th>
                <Th T={T}>Task</Th>
                <Th T={T}>Priority</Th>
                <Th T={T}>Due</Th>
                <Th T={T}>Status</Th>
                <Th T={T}></Th>
              </tr></thead>
              <tbody>{cTasks.map((t) => (
                <tr key={t.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}><input type="checkbox" checked={!!t.done} onChange={() => toggleDone(t.id)} style={{ accentColor: T.accent }} /></Td>
                  <Td T={T} name>
                    <div style={{ textDecoration: t.done ? "line-through" : "none", color: t.done ? T.textDim : T.text }}>{t.title || "(untitled)"}</div>
                    {t.description && <div style={{ fontSize: 11.5, color: T.textDim, marginTop: 2 }}>{t.description}</div>}
                  </Td>
                  <Td T={T}><Badge T={T} tone={priTone(T, t.priority)}>{t.priority}</Badge></Td>
                  <Td T={T}>{t.due ? fmtDate(t.due) : "—"}</Td>
                  <Td T={T}>{t.done ? "✓ Done" : "Pending"}</Td>
                  <Td T={T}>
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                      {setCalEvents && <button onClick={() => setCalChoice({ task: t })} title="Add to calendar" style={{ ...btn(T, "secondary", "sm"), padding: "3px 8px" }}>📅</button>}
                      <button onClick={() => setTaskEditing({ committeeId: c.id, task: t })} title="Edit" style={{ ...btn(T, "secondary", "sm"), padding: "3px 8px" }}>✎</button>
                      <button onClick={() => deleteTask(t.id)} title="Delete" style={{ ...btn(T, "secondary", "sm"), padding: "3px 8px", color: T.red }}>✕</button>
                    </div>
                  </Td>
                </tr>))}</tbody>
            </table>
          )}
          {cTasks.length > 0 && (
            <p style={{ ...tiny(T), padding: "10px 14px 14px", margin: 0 }}>Tasks with a due date automatically appear on the Calendar. Use 📅 to also create a scheduled meeting for one.</p>
          )}
        </Panel>

        {/* ── Reminders summary ── */}
        {(c.reminders || []).length > 0 && (
          <Panel T={T} title={`Meeting reminders (${(c.reminders || []).filter((r) => r.enabled).length} active)`}>
            {(c.reminders || []).map((rem) => {
              const freqLabel = { once: "One-time", weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly" }[rem.frequency] || rem.frequency;
              const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
              return (
                <div key={rem.id} style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}`, opacity: rem.enabled ? 1 : 0.5 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{rem.title || "Untitled"}</span>
                    {!rem.enabled && <Badge T={T} tone={T.textDim}>Paused</Badge>}
                  </div>
                  <div style={{ fontSize: 12, color: T.textMuted }}>
                    {freqLabel}{rem.frequency !== "once" && rem.dayOfWeek ? ` (${dayNames[Number(rem.dayOfWeek)] || ""})` : ""} · {rem.time || "—"} · 📅 Calendar
                    {rem.nextDate ? ` · Next: ${fmtDate(rem.nextDate)}` : ""}
                  </div>
                </div>
              );
            })}
            <p style={{ ...tiny(T), marginTop: 8 }}>Edit these in the committee editor.</p>
          </Panel>
        )}

        <div style={{ marginTop: 8 }}><button onClick={() => setDeleteConfirm(c)} style={{ ...btn(T, "secondary"), color: T.red }}>Delete committee</button></div>

        {/* task editor modal */}
        {taskEditing && (
          <CommitteeTaskModal
            T={T}
            task={taskEditing.task}
            contacts={contacts}
            onSave={saveTask}
            onCancel={() => setTaskEditing(null)}
            inputBase={inputBase}
          />
        )}

        {/* calendar-add chooser */}
        {calChoice && (
          <CalendarAddChooser
            T={T}
            task={calChoice.task}
            onDueDateOnly={() => { setCalChoice(null); if (go) go("calendar"); }}
            onCreateEvent={(when, opts) => { addTaskAsEvent(calChoice.task, when, opts); setCalChoice(null); }}
            onClose={() => setCalChoice(null)}
            inputBase={inputBase}
          />
        )}

        {deleteConfirm && (
          <div onClick={() => setDeleteConfirm(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "80px 20px" }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd || "0 8px 24px rgba(0,0,0,0.4)", padding: 22 }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 6, color: T.red }}>Delete committee?</div>
              <p style={{ fontSize: 13, color: T.text, margin: "0 0 6px", lineHeight: 1.55 }}>
                <strong>{deleteConfirm.name}</strong> and its member list will be removed.
              </p>
              <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 16px", lineHeight: 1.55 }}>
                Any tasks assigned to this committee stay in your Tasks list but lose their committee link. Members keep their Volunteer tag and their contact records.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button onClick={() => setDeleteConfirm(null)} style={btn(T, "secondary")}>Cancel</button>
                <button onClick={() => doDelete(deleteConfirm.id)} style={{ ...btn(T), background: T.red, borderColor: T.red }}>Delete committee</button>
              </div>
            </div>
          </div>
        )}
      </Page>
    );
  }

  return (
    <Page T={T} title="Committees" help={HELP.committees} sub="Group your volunteers into committees and track their work. Committee members are part of your volunteers."
      action={<button onClick={() => setEditing(blank())} style={btn(T)}>+ New committee</button>}>
      {(committees || []).length === 0 ? (
        <Panel T={T}><p style={{ color: T.textMuted, fontSize: 13, textAlign: "center", padding: 20 }}>No committees yet. Create one to group your volunteers' work.</p></Panel>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
          {committees.map((c) => {
            const members = (c.memberIds || []).length;
            const open = (tasks || []).filter((t) => t.assignedToCommittee === c.id && !t.done).length;
            const chair = c.chairId ? (contacts || []).find((p) => p.id === c.chairId) : null;
            return (
              <div key={c.id} onClick={() => setDetail(c)} style={{ cursor: "pointer", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 18 }}>
                <div style={{ fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 16, marginBottom: 4 }}>{c.name}</div>
                <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 8px", lineHeight: 1.5, minHeight: 34 }}>{c.description || "—"}</p>
                {chair && <div style={{ fontSize: 11.5, color: T.orange, marginBottom: 8 }}>★ {fullName(chair)}</div>}
                <div style={{ display: "flex", gap: 14, fontSize: 12.5, color: T.textMuted }}>
                  <span>{members} member{members === 1 ? "" : "s"}</span><span>{open} open task{open === 1 ? "" : "s"}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Page>
  );
}

// Task editor for the committee page — a stripped-down version of the full Tasks
// modal, because when you're on a committee you already know the committee.
function CommitteeTaskModal({ T, task, contacts, onSave, onCancel, inputBase }) {
  const [t, setT] = React.useState(task);
  const set = (k, v) => setT({ ...t, [k]: v });
  const canSave = t.title && t.title.trim();
  return (
    <div onClick={onCancel} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 560, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd || "0 8px 24px rgba(0,0,0,0.4)", padding: 22 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 14 }}>{task.title ? "Edit task" : "New committee task"}</div>
        <label style={lblS(T)}>Title</label>
        <input autoFocus value={t.title} onChange={(e) => set("title", e.target.value)} placeholder="What needs to happen?" style={inputBase} />
        <div style={{ height: 10 }} />
        <label style={lblS(T)}>Description (optional)</label>
        <textarea value={t.description || ""} onChange={(e) => set("description", e.target.value)} rows={3} style={{ ...inputBase, fontFamily: "inherit", resize: "vertical" }} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
          <div>
            <label style={lblS(T)}>Priority</label>
            <select value={t.priority || "Medium"} onChange={(e) => set("priority", e.target.value)} style={inputBase}>
              <option>Low</option><option>Medium</option><option>High</option>
            </select>
          </div>
          <div>
            <label style={lblS(T)}>Due date</label>
            <input type="date" value={t.due || ""} onChange={(e) => set("due", e.target.value)} style={inputBase} />
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <label style={lblS(T)}>Due time <span style={{ fontWeight: 400, color: T.textDim }}>(optional)</span></label>
          <input type="time" value={t.reminder || ""} onChange={(e) => set("reminder", e.target.value)} style={{ ...inputBase, width: 150 }} />
        </div>
        <div style={{ marginTop: 10 }}>
          <label style={lblS(T)}>Assigned to (person, optional)</label>
          <select value={t.assignedTo || ""} onChange={(e) => set("assignedTo", e.target.value)} style={inputBase}>
            <option value="">— Whole committee —</option>
            {(contacts || []).slice(0, 200).map((c) => <option key={c.id} value={fullName(c)}>{fullName(c)}</option>)}
          </select>
        </div>
        <p style={{ ...tiny(T), marginTop: 10 }}>Adding a due date puts the task on the Calendar automatically.</p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => canSave && onSave(t)} disabled={!canSave} style={{ ...btn(T), opacity: canSave ? 1 : 0.5 }}>Save task</button>
        </div>
      </div>
    </div>
  );
}

// Chooser: "add to calendar" — as a due-date reminder (already automatic if the
// task has a due date), or as a proper scheduled event (a meeting entry).
function CalendarAddChooser({ T, task, onDueDateOnly, onCreateEvent, onClose, inputBase }) {
  const [when, setWhen] = React.useState(task.due || todayISO());
  const [timed, setTimed] = React.useState(false);
  const [start, setStart] = React.useState("10:00");
  const [end, setEnd] = React.useState("11:00");
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "80px 20px" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd || "0 8px 24px rgba(0,0,0,0.4)", padding: 22 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Add to calendar</div>
        <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 16px" }}>How should <strong style={{ color: T.text }}>{task.title || "this task"}</strong> appear on the calendar?</p>
        {task.due ? (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "10px 12px", marginBottom: 12, fontSize: 12.5, color: T.textMuted }}>
            ℹ This task already has a due date ({fmtDate(task.due)}), so it's already showing on the Calendar as a to-do dot.
          </div>
        ) : (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "10px 12px", marginBottom: 12, fontSize: 12.5, color: T.textMuted }}>
            This task has no due date yet. Set one below to give it a slot on the calendar.
          </div>
        )}
        <label style={lblS(T)}>Date for the calendar entry</label>
        <input type="date" value={when} onChange={(e) => setWhen(e.target.value)} style={inputBase} />
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 13, color: T.text, cursor: "pointer" }}>
          <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} style={{ accentColor: T.accent }} />
          Give it a specific time (create as a scheduled meeting)
        </label>
        {timed && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 8 }}>
            <div>
              <label style={lblS(T)}>Start</label>
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} style={inputBase} />
            </div>
            <div>
              <label style={lblS(T)}>End</label>
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} style={inputBase} />
            </div>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => onCreateEvent(when, timed ? { start, end } : null)} style={btn(T)}>{timed ? "Create scheduled meeting" : "Create all-day event"}</button>
        </div>
      </div>
    </div>
  );
}

