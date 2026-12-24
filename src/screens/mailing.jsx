import React, { useMemo, useState } from "react";
import { Page, Panel, Field, Select, MemberSearch, HestiaCtx } from "../ui/primitives.jsx";
import { Chips } from "../ui/blocks.jsx";
import { btn, linkBtn, tiny } from "../ui/style.jsx";
import { HELP } from "../lib/help.js";
import { LEVELS, appConfirm } from "../lib/runtime.js";
import { extraGroups, solicitOk, looksLikeAsk } from "../lib/groups.js";
import { byLastName, dedupeHouseholds, fullName, hasMailingAddress, donationBelongsTo } from "../lib/contacts.js";
import { isLifetime } from "../lib/dues.js";
import { dayStart, escHtml, todayISO } from "../lib/format.js";
import { printHTML } from "../lib/receipts.js";
import { safeHTML, renderLetterhead } from "../lib/print.js";
import { letterDocHTML } from "../lib/letters.js";
import { pledgesDue } from "../lib/pledges.js";
import { EmailStepper, onePerEmail } from "./letters.jsx";
import { LabelPicker, EnvelopePicker, mailList, hasBothPartners, isActiveMember, HouseholdToggle, SolicitToggle } from "./mailings.jsx";
import { postcardHTML } from "./events.jsx";

// ── New mailing (0.9.122) ──
// Letters, labels, envelopes, postcards and email used to be five pages that each asked who it was for.
// Here it is one: who, what, then check and send. The same people stay picked when what is sent changes,
// so the envelopes for a letter run are one click away. The old pages' ids still open it, on that kind.
const KINDS = [
  { id: "letter", label: "Letters", one: "letter", many: "letters" }, { id: "envelopes", label: "Envelopes", one: "envelope", many: "envelopes" },
  { id: "labels", label: "Labels", one: "label", many: "labels" }, { id: "postcards", label: "Postcards", one: "postcard", many: "postcards" },
  { id: "email", label: "Email", one: "email", many: "emails" }];
const PAGE_KIND = { mailings: "labels", envelopes: "envelopes", postcards: "postcards", batchemail: "email" };

function NewMailing({ T, contacts, donations, templates, orgInfo, levels, letterheads, logo, intent, page, setPage, labelSettings, setLabelSettings, envSettings, setEnvSettings, openLetters }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const LV = levels && levels.length ? levels : LEVELS;
  const start = intent || {};
  const all = contacts || [];
  const [kind, setKind] = useState(start.kind || PAGE_KIND[page] || "letter");
  const [ids, setIds] = useState(start.ids || null); const [idsLabel, setIdsLabel] = useState(start.label || "");
  const [who, setWho] = useState(start.ids ? "given" : start.group || "current");
  const [people, setPeople] = useState([]); // picked by name
  const [templateId, setTemplateId] = useState(start.templateId || "");
  const [askPick, setAsk] = useState(null); const [homePick, setHome] = useState(null); // null: not touched, Hestia's own guess
  const [size, setSize] = useState("4x6"); const [heading, setHeading] = useState((orgInfo || {}).name || ""); const [msg, setMsg] = useState("You are invited to our upcoming event!");
  const [subject, setSubject] = useState(start.subject || ""); const [body, setBody] = useState(start.body || ""); const [step, setStep] = useState(null);
  const printRef = React.useRef(null);
  // a jump here while the page is already open (another "Write to them", a different kind)
  const seen = React.useRef(start.at);
  React.useEffect(() => {
    if (!intent || intent.at === seen.current) return; seen.current = intent.at;
    if (intent.kind) setKind(intent.kind); if (intent.templateId) setTemplateId(intent.templateId);
    if (intent.ids) { setIds(intent.ids); setIdsLabel(intent.label || ""); setWho("given"); } else if (intent.group) setWho(intent.group);
    if (intent.subject) setSubject(intent.subject); if (intent.body) setBody(intent.body); setAsk(null); setHome(null);
  }, [intent && intent.at]);
  React.useEffect(() => { if (PAGE_KIND[page]) setKind(PAGE_KIND[page]); }, [page]);

  const mergeOpts = { orgInfo, levels: LV, contacts: all, customFields: ctx.customFields || [], donations: donations || [] };
  const payer = (c) => !!c.level && !c.familyOf && !isLifetime(c, LV); // a covered family member's mail goes to the primary
  const lists = extraGroups(ctx);
  const groups = useMemo(() => {
    const t0 = dayStart(todayISO()); const in30 = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + 30);
    return [
      { id: "current", label: "Current members", filter: isActiveMember },
      { id: "lapsing", label: "Renewing in the next 30 days", filter: (c) => { if (!payer(c)) return false; const r = dayStart(c.renews); return !!r && r >= t0 && r <= in30; }, some: true },
      { id: "due", label: "Renewal due", filter: (c) => payer(c) && c.status === "due", some: true },
      { id: "lapsed", label: "Lapsed members", filter: (c) => payer(c) && c.status === "lapsed" },
      { id: "members", label: "All members, current and lapsed", filter: (c) => !!c.level },
      { id: "donors", label: "Donors", filter: (c) => (c.tags || []).includes("Donor"), some: true },
      { id: "volunteers", label: "Volunteers", filter: (c) => (c.tags || []).includes("Volunteer"), some: true },
      { id: "pledges", label: "Pledge payments due", filter: (c) => pledgesDue([c], donations || [], donationBelongsTo).length > 0, some: true },
      { id: "all", label: "Everyone", filter: () => true },
    ].map((g) => ({ ...g, n: all.filter((c) => !c.deceased && g.filter(c)).length })).filter((g) => !g.some || g.n > 0 || g.id === who);
  }, [all, donations, LV, who]);
  const list = lists.find((g) => g.id === who);
  const inGroup = useMemo(() => {
    const idSet = who === "given" ? new Set(ids || []) : who === "people" ? new Set(people) : null;
    if (idSet) return all.filter((c) => idSet.has(c.id));
    const g = groups.find((x) => x.id === who) || list; return g ? all.filter(g.filter) : [];
  }, [all, who, ids, people, groups, list && list.id, ctx.selections]);
  const whoLabel = who === "given" ? (idsLabel || `${(ids || []).length} picked`) : who === "people" ? (people.length === 1 && inGroup[0] ? fullName(inGroup[0]) : `${people.length} picked by name`) : (groups.find((x) => x.id === who) || list || {}).label || "";
  const handPicked = who === "people" || (who === "given" && (ids || []).length === 1);

  const letters = (templates || []).filter((t) => t.kind !== "email" || kind === "email");
  const tpl = letters.find((t) => t.id === templateId) || (kind === "letter" ? ((who === "lapsed" || who === "due" || who === "lapsing") && letters.find((t) => /renew/i.test(t.name) && !/thank/i.test(t.name))) || letters.find((t) => t.kind !== "invoice") || letters[0] : null) || null;
  const asks = askPick !== null ? askPick : (kind === "letter" || kind === "email") && !handPicked && looksLikeAsk(tpl);
  const perHome = homePick !== null ? homePick : !((who === "given" || who === "people") && hasBothPartners(inGroup));

  // who gets it, and who doesn't and why
  const noContact = inGroup.filter((c) => c.commPref === "No contact"); const dead = inGroup.filter((c) => c.deceased && c.commPref !== "No contact");
  const okAll = inGroup.filter((c) => c.commPref !== "No contact" && !c.deceased);
  const ok = okAll.filter(solicitOk(asks)); const noAsk = okAll.length - ok.length;
  const byMail = kind !== "email";
  const mailable = mailList(ok, all, byMail && perHome);
  // one or a few people picked by name: a letter prints for each, address or not (it can be handed over)
  const letterList = handPicked ? ok.slice().sort(byLastName) : perHome ? dedupeHouseholds(ok.filter(hasMailingAddress)).sort(byLastName) : ok.filter(hasMailingAddress).sort(byLastName);
  const emailOk = ok.filter((c) => (c.email || "").trim() && !c.emailOptOut && (c.commPref !== "Print only" || handPicked));
  const emailList = onePerEmail(emailOk.slice().sort(byLastName));
  const send = kind === "email" ? emailList : kind === "letter" ? letterList : mailable.list;
  const noAddr = ok.filter((c) => !hasMailingAddress(c)); const noAddrEmail = noAddr.filter((c) => (c.email || "").trim() && !c.emailOptOut && c.commPref !== "Print only");
  const out = byMail ? [
    noAddr.length && !(kind === "letter" && handPicked) ? `${noAddr.length} with no usable mailing address` : "",
    mailable.merged && kind !== "letter" ? `${mailable.merged} sharing with a partner` : "",
    kind === "letter" && !handPicked && ok.filter(hasMailingAddress).length - letterList.length ? `${ok.filter(hasMailingAddress).length - letterList.length} sharing with a partner` : ""]
    : [ok.filter((c) => !(c.email || "").trim()).length ? `${ok.filter((c) => !(c.email || "").trim()).length} with no email` : "",
      ok.filter((c) => (c.email || "").trim()).length - emailOk.length ? `${ok.filter((c) => (c.email || "").trim()).length - emailOk.length} who don\u2019t want email` : "",
      emailOk.length - emailList.length ? `${emailOk.length - emailList.length} sharing an email address` : ""];
  const left = [...out, noContact.length ? `${noContact.length} marked \u201cNo contact\u201d` : "", noAsk ? `${noAsk} marked \u201cNo solicitations\u201d` : "", dead.length ? `${dead.length} deceased` : ""].filter(Boolean);

  const when = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const heads = letterheads || []; const defHead = heads.find((h) => h.isDefault) || heads[0] || null;
  const lh = tpl && tpl.headerId === "none" ? "" : renderLetterhead(heads.find((h) => h.id === (tpl && tpl.headerId)) || defHead, orgInfo, logo);
  const word = (n) => { const k = KINDS.find((x) => x.id === kind); return n === 1 ? k.one : k.many; };
  const mailIds = ok.filter(hasMailingAddress).map((c) => c.id);
  const log = (k) => ({ kind: k, name: `${whoLabel} \u2014 ${k}, ${when}`, ids: mailIds });
  const go = () => {
    if (!send.length) return;
    if (kind === "letter") {
      const has = new Set(letterList.map((c) => c.id)); // the mailing history also gets the partner who shared the letter
      const reached = [...has, ...ok.filter((c) => !has.has(c.id) && c.spouseId && has.has(c.spouseId)).map((c) => c.id)];
      printHTML(tpl.name, letterList.map((c) => letterDocHTML(tpl.body, c, mergeOpts, lh)).join(""), undefined, { kind: "letter", name: `${tpl.name} \u2014 ${whoLabel}, ${when}`, template: tpl.name, templateId: tpl.id, ids: reached });
    } else if (kind === "postcards") printHTML(`Postcards (${send.length})`, postcardHTML({ list: send, nameFor: mailable.nameFor, size, heading, msg }), undefined, { ...log("postcards"), name: `${heading || "Postcard"} \u2014 ${whoLabel}, ${when}` });
    else if (kind === "email") setStep({ start: 0, batchSize: 10, subject: subject.trim() || (tpl && tpl.name) || "", opened: new Set() });
    else if (printRef.current) printRef.current();
  };
  const bcc = () => {
    const url = `mailto:?bcc=${encodeURIComponent(emailList.map((c) => c.email.trim()).join(","))}${subject.trim() ? `&subject=${encodeURIComponent(subject.trim())}` : ""}`;
    const open = () => { window.location.href = url; };
    if (url.length > 2000) appConfirm(`That\u2019s ${emailList.length} addresses, more than many email programs (Outlook especially) take in one link, so some may be dropped without a word. Opening them in batches is safer. Open it anyway?`).then((ok) => { if (ok) open(); });
    else open();
  };
  const ready = send.length > 0 && (kind === "letter" ? !!tpl : kind === "email" ? !!(tpl || (subject.trim() && body.trim())) : true);
  const box = { width: "100%", boxSizing: "border-box", border: `1px solid ${T.borderMid}`, borderRadius: T.radiusMd, background: T.bg, padding: "9px 12px", fontSize: 14.5, color: T.text };
  const pickWho = (id) => { setWho(id); setHome(null); setAsk(null); };
  const row = (id, label, n) => (
    <label key={id} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 40, padding: "0 12px", marginBottom: 6, borderRadius: T.radiusMd, border: `1px solid ${who === id ? T.accent : T.border}`, background: who === id ? T.accentSoft : "transparent", fontSize: 14.5, cursor: "pointer" }}>
      <input type="radio" name="mailing-who" checked={who === id} onChange={() => pickWho(id)} /><span style={{ flex: 1 }}>{label}</span>{n !== undefined && <span style={{ color: T.textMuted }}>{n}</span>}
    </label>);
  const count = <>
    <p style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700 }}>{send.length} {word(send.length)}{kind === "labels" || kind === "envelopes" ? "" : ` ${kind === "email" ? "to send" : "to print"}`}</p>
    {left.length > 0 && <p style={{ margin: "0 0 10px", fontSize: 14.5, color: T.textMuted }}>Left out: {left.join(", ")}.</p>}
    {byMail && !handPicked && noAddrEmail.length > 0 && <p style={{ margin: "0 0 12px", fontSize: 14.5 }}><button onClick={() => { setIds(noAddrEmail.map((c) => c.id)); setIdsLabel(`No mailing address: ${whoLabel} (${noAddrEmail.length})`); setWho("given"); setKind("email"); }} style={linkBtn(T)}>Email the {noAddrEmail.length} with no address instead</button></p>}
  </>;
  const mainButton = <button onClick={go} disabled={!ready} style={{ ...btn(T), opacity: ready ? 1 : 0.5 }}>{kind === "email" ? `Open ${send.length} email${send.length === 1 ? "" : "s"} in batches` : `Print ${send.length} ${word(send.length)}`}</button>;
  const same = byMail && send.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 12, fontSize: 14.5 }}><span style={{ color: T.textMuted }}>For the same people:</span>{KINDS.filter((k) => k.id !== kind).map((k) => <button key={k.id} onClick={() => setKind(k.id)} style={linkBtn(T)}>{k.label}</button>)}</div>;
  const preview = { background: "#cbd5e1", padding: 16, borderRadius: T.radiusMd, overflow: "auto", maxHeight: "60vh" };
  return (
    <Page T={T} title="New mailing" help={HELP.mailing} sub="Letters, envelopes, labels, postcards and email, all from here."
      action={<><button onClick={() => openLetters({ view: "renewals" })} style={btn(T, "secondary")}>Renewal run</button><button onClick={() => openLetters(null)} style={btn(T, "secondary")}>Templates and letterheads</button><button onClick={() => setPage("pastmailings")} style={btn(T, "secondary")}>Past mailings</button></>}>
      {step && <EmailStepper T={T} recipients={emailList} contacts={all} template={tpl || { name: subject || "Message", body: escHtml(body) }} orgInfo={orgInfo} step={step} setStep={setStep} onClose={() => setStep(null)} />}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0 20px", alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 330px", maxWidth: 420, minWidth: 0 }}>
          <Panel T={T} title="1. Who">
            <div role="radiogroup" aria-label="Who">
              {ids && row("given", idsLabel || "Picked contacts", ids.length)}
              {groups.map((g) => row(g.id, g.label, g.n))}
              {row("people", "People I name")}
            </div>
            {who === "people" && <div style={{ margin: "4px 0 10px" }}>
              <MemberSearch T={T} contacts={all.filter((c) => !people.includes(c.id))} value="" onPick={(id) => id && setPeople((p) => [...p, id])} />
              {people.map((id) => { const c = all.find((x) => x.id === id); return c ? <div key={id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 2px", fontSize: 14.5, borderBottom: `1px solid ${T.border}` }}><span>{fullName(c)}</span><button onClick={() => setPeople((p) => p.filter((x) => x !== id))} aria-label={`Take ${fullName(c)} off`} style={linkBtn(T)}>Remove</button></div> : null; })}
            </div>}
            {lists.length > 0 && <select aria-label="A list or saved selection" value={list ? who : ""} onChange={(e) => pickWho(e.target.value || "current")} style={{ ...box, ...(list ? { borderColor: T.accent, background: T.accentSoft } : {}) }}>
              <option value="">One of your lists{"\u2026"}</option>{lists.map((g) => <option key={g.id} value={g.id}>{g.label} ({all.filter((c) => !c.deceased && g.filter(c)).length})</option>)}
            </select>}
            {byMail && !handPicked && <HouseholdToggle T={T} on={perHome} set={setHome} merged={0} />}
            {!handPicked && <SolicitToggle T={T} on={asks} set={setAsk} left={noAsk} />}
          </Panel>
        </div>
        <div style={{ flex: "999 1 560px", minWidth: 0 }}>
          <Panel T={T} title="2. What">
            <Chips T={T} label="What to send" value={kind} onChange={setKind} options={KINDS} />
            {(kind === "letter" || kind === "email") && <div style={{ marginTop: 14, maxWidth: 520 }}>
              <Select T={T} label={kind === "email" ? "Message" : "Letter"} value={tpl ? tpl.id : ""} onChange={setTemplateId} options={[...(kind === "email" ? [{ value: "", label: "Write a new message" }] : letters.length ? [] : [{ value: "", label: "No letters yet" }]), ...letters.map((t) => ({ value: t.id, label: t.name + (t.kind === "invoice" ? " (invoice)" : "") }))]} />
              {tpl && <button onClick={() => openLetters({ editId: tpl.id })} style={{ ...linkBtn(T), marginTop: 8 }}>Change this letter</button>}
            </div>}
            {kind === "email" && <div style={{ marginTop: 12 }}>
              <Field T={T} label="Subject" value={subject} onChange={setSubject} placeholder={tpl ? tpl.name : ""} />
              {!tpl && <div style={{ marginTop: 12 }}><label htmlFor="mailing-body" style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Message</label>
                <textarea id="mailing-body" value={body} onChange={(e) => setBody(e.target.value)} rows={7} placeholder="Write your message here. {first_name}, {full_name} and {org_name} are filled in for each person." style={{ ...box, resize: "vertical", fontFamily: T.fontBody, lineHeight: 1.6 }} /></div>}
            </div>}
            {kind === "postcards" && <div style={{ marginTop: 14 }}>
              <div style={{ display: "flex", gap: 12, marginBottom: 12 }}><Select T={T} label="Size" value={size} onChange={setSize} options={[{ value: "4x6", label: '4×6"' }, { value: "5x7", label: '5×7"' }]} w={1} /><Field T={T} label="Heading" value={heading} onChange={setHeading} w={2} /></div>
              <label htmlFor="mailing-card" style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Message</label>
              <textarea id="mailing-card" value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} style={{ ...box, resize: "vertical" }} />
            </div>}
          </Panel>
          <Panel T={T} title={kind === "email" ? "3. Check and send" : "3. Check and print"} head={mainButton}>
            {count}
            {kind === "email" && <p style={{ ...tiny(T), margin: "0 0 12px" }}>Hestia opens each message in your own email program, a few at a time. You press send there.{emailList.length > 1 && <> <button onClick={bcc} style={linkBtn(T)}>Or open one email with all {emailList.length} on BCC</button></>}</p>}
            {kind === "postcards" && <p style={{ ...tiny(T), margin: "0 0 12px" }}>Each side is its own page: print double-sided, or the fronts and then the backs.</p>}
            {(kind === "labels" || kind === "envelopes") && (!orgInfo || !orgInfo.addr1) && kind === "envelopes" && <p style={{ ...tiny(T), color: T.orange }}>Your return address is empty. Fill it in under Settings, Organization.</p>}
            {send.length === 0 ? <p style={{ margin: "14px 0", color: T.textMuted, fontSize: 14.5 }}>{who === "people" && !people.length ? "Type a name on the left to pick someone." : "Nobody here can get this."}</p>
              : kind === "letter" && tpl ? <><div style={preview}><div style={{ width: 816, margin: "0 auto", zoom: 0.72, background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,.15)", borderRadius: 4, overflow: "hidden" }} dangerouslySetInnerHTML={{ __html: safeHTML(letterDocHTML(tpl.body, letterList[0], mergeOpts, lh)) }} /></div><p style={tiny(T)}>This is the one for {fullName(letterList[0])}.</p></>
              : kind === "email" && tpl ? <div style={preview}><div style={{ width: 816, margin: "0 auto", zoom: 0.72, background: "#fff", borderRadius: 4 }} dangerouslySetInnerHTML={{ __html: safeHTML(letterDocHTML(tpl.body, emailList[0], mergeOpts, "")) }} /></div>
              : kind === "postcards" ? <div data-noterm style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                  <div style={{ width: 300, height: size === "4x6" ? 200 : 214, background: "#fff", color: "#0f172a", borderRadius: 6, padding: 18, boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "center", overflow: "hidden" }}><strong style={{ marginBottom: 8 }}>{heading}</strong><span style={{ whiteSpace: "pre-wrap", fontSize: 14 }}>{msg}</span></div>
                  <div style={{ width: 300, height: size === "4x6" ? 200 : 214, background: "#fff", color: "#0f172a", borderRadius: 6, padding: 18, boxSizing: "border-box", display: "flex", alignItems: "flex-end", justifyContent: "flex-end", textAlign: "right", fontSize: 14 }}><span>{mailable.nameFor(send[0])}<br />{send[0].addr1}<br />{[send[0].city, send[0].state].filter(Boolean).join(", ")} {send[0].zip}</span></div>
                </div>
              : null}
            {same}
          </Panel>
          {kind === "labels" && send.length > 0 && <LabelPicker T={T} mailing={handPicked ? null : log("labels")} recipients={send} nameFor={mailable.nameFor} segLabel={whoLabel} totalRecip={ok.length} printRef={printRef} labelSettings={labelSettings} setLabelSettings={setLabelSettings} />}
          {kind === "envelopes" && send.length > 0 && <EnvelopePicker T={T} mailing={handPicked ? null : log("envelopes")} recipients={send} nameFor={mailable.nameFor} orgInfo={orgInfo} logo={logo} totalRecip={ok.length} printRef={printRef} env={envSettings} setEnv={setEnvSettings} />}
        </div>
      </div>
    </Page>
  );
}
export { NewMailing, PAGE_KIND };
