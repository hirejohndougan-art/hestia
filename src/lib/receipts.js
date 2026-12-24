import { isLifetime } from "./dues.js";
import { _printPreviewHandler, ORG_INFO, ORG_NAME, LEVELS } from "./runtime.js";
import { supporterMode, supporterWording, supporterWordingHTML } from "./wording.js";
import { printNow, orgAddressLine, barcodeSVG } from "./print.js";
import { displayName, fullName, greetName, hasMailingAddress, addrLine1, addrLine2, addrCity, addrState, addrZip } from "./contacts.js";
import { escHtml, fmtAnyDate, money, todayISO } from "./format.js";
import { letterDocHTML, giftTaxSentence } from "./letters.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// donor address lines for receipts, through the shared helpers (records store addresses several ways)
const addrLines = (c) => (c && hasMailingAddress(c)) ? [addrLine1(c), addrLine2(c), [[addrCity(c), addrState(c)].filter(Boolean).join(", "), addrZip(c)].filter(Boolean).join(" ")].filter(Boolean) : [];
// Public entry point used everywhere in the app. Shows the preview overlay when available.
// mailing (optional): { kind, name, template, ids, … } — after printing, the preview asks
// "Mark as sent?" and only then records it in the mailing history (lib/maillog.js).
// opts.sort: the order a report was in on screen, so the print preview opens in it (0.9.102)
function printHTML(title, bodyHTML, headerHTML, mailing, opts) {
  if (supporterMode()) { title = supporterWording(title); bodyHTML = supporterWordingHTML(bodyHTML); } // "Supporter" wording (0.9.105); letter bodies (.lbody) untouched
  if (_printPreviewHandler) { _printPreviewHandler({ title, bodyHTML, headerHTML, sort: opts && opts.sort, mailing: mailing && ((mailing.ids || []).length || typeof mailing.onSent === "function") ? mailing : null }); return; }
  printNow(title, bodyHTML, headerHTML);
}
function inkindReceiptHTML(d, contact) {
  const e = escHtml;
  const o = ORG_INFO || {};
  const org = o.name || ORG_NAME || "The organization";
  const orgAddr = orgAddressLine(o);
  const val = Number(d.amount) || 0;
  // A tax receipt must name the donor. "Anonymous" only keeps a gift out of public recognition,
  // so the receipt still goes in the donor's own name when we know it (was: "Anonymous").
  const donorName = (contact ? (displayName(contact) || fullName(contact)) : (d.contact && d.contact !== "Anonymous" ? d.contact : "")) || "Anonymous";
  const donorAddr = addrLines(contact).map(e).join("<br>");
  const quid = (d.quidDesc || "").trim();
  const quidVal = Number(d.quidValue) || 0;
  const row = (k, v) => `<tr><td style="padding:6px 10px 6px 0;color:#475569;vertical-align:top;white-space:nowrap;width:190px">${k}</td><td style="padding:6px 0;vertical-align:top">${v}</td></tr>`;
  return `
    <div style="text-align:center;margin-bottom:14px">
      <div style="font-size:18px;font-weight:800">${e(org)}</div>
      ${orgAddr ? `<div style="font-size:12px;color:#475569">${e(orgAddr)}</div>` : ""}
      ${o.ein ? `<div style="font-size:12px;color:#475569">EIN ${e(o.ein)}</div>` : ""}
    </div>
    <h1 style="text-align:center">Receipt for Non-Cash Contribution</h1>
    <div class="sub" style="text-align:center">${d.receiptNo ? `Receipt #${e(d.receiptNo)} · ` : ""}Issued ${fmtAnyDate(todayISO())}</div>
    <table style="width:100%;border-collapse:collapse;font-size:13.5px;margin:18px 0">
      ${row("Donor", `<strong>${e(donorName)}</strong>${donorAddr ? `<br>${donorAddr}` : ""}`)}
      ${row("Date received", e(fmtAnyDate(d.date)))}
      ${row("Description of property", e(d.desc || "(no description recorded)").replace(/\n/g, "<br>"))}
      ${d.condition ? row("Condition", e(d.condition)) : ""}
      ${row("Value", val > 0
        ? `${money(val)} <span style="color:#475569">— estimated by the donor.</span>`
        : `<span style="color:#475569">To be determined by the donor.</span>`)}
    </table>
    <p style="font-size:13px;line-height:1.65">${e(org)} has not appraised the property described above and makes no representation as to its value. Determining the value for tax purposes is the donor’s responsibility.</p>
    <p style="font-size:13px;line-height:1.65">${quid
      ? `In exchange for this contribution, the donor received: ${e(quid)}${quidVal > 0 ? ` (estimated value ${money(quidVal)})` : ""}.`
      : `No goods or services were provided in exchange for this contribution.`}</p>
    <p style="font-size:13px;line-height:1.65">${e(org)} is a tax-exempt organization under Section 501(c)(3) of the Internal Revenue Code${o.ein ? ` (EIN ${e(o.ein)})` : ""}. Please keep this receipt for your tax records.</p>
    <p style="font-size:11.5px;line-height:1.6;color:#475569">Donors claiming more than $500 in non-cash contributions for the year generally must file IRS Form 8283 with their return; property valued over $5,000 generally requires a qualified appraisal. Consult your tax advisor.</p>
    <div style="margin-top:36px;display:flex;gap:40px">
      <div style="flex:1;border-top:1px solid #0f172a;padding-top:4px;font-size:12px;color:#475569">Authorized representative</div>
      <div style="flex:0 0 160px;border-top:1px solid #0f172a;padding-top:4px;font-size:12px;color:#475569">Date</div>
    </div>`;
}
function printInkindReceipt(d, contact, onSent) {
  printHTML(`In-kind receipt, ${d.contact || ""}`, inkindReceiptHTML(d, contact), undefined, onSent ? { kind: "ack", name: `In-kind receipt \u2014 ${d.desc ? String(d.desc).slice(0, 40) : "donated items"} (${fmtAnyDate(d.date)})`, template: "In-kind receipt", giftId: d.id, ids: contact && contact.id ? [contact.id] : [], onSent } : null);
}
// ── Event ticket receipt with the quid-pro-quo disclosure ──
// When a payment is partly a gift and partly a purchase (a $100 gala ticket that
// includes a $40 dinner), the IRS requires a written statement for payments over
// $75 saying how much is deductible. fmvPerTicket on the event = the value of
// what an attendee receives. Not tax advice.
function printTicketReceipt(ev, reg, contact) {
  const e = escHtml;
  const o = ORG_INFO || {};
  const org = o.name || ORG_NAME || "The organization";
  const paid = Number(reg.paid) || 0;
  const hasFmv = ev.fmvPerTicket !== undefined && ev.fmvPerTicket !== null && String(ev.fmvPerTicket) !== "";
  const fmv = Number(ev.fmvPerTicket) || 0;
  const deductible = Math.max(0, paid - fmv);
  const donorAddr = addrLines(contact).length ? "<br>" + addrLines(contact).map(e).join("<br>") : "";
  const row = (k, v) => `<tr><td style="padding:6px 10px 6px 0;color:#475569;width:210px">${k}</td><td style="padding:6px 0">${v}</td></tr>`;
  printHTML(`Event receipt, ${reg.name}`, `
    <div style="text-align:center;margin-bottom:14px">
      <div style="font-size:18px;font-weight:800">${e(org)}</div>
      ${orgAddressLine(o) ? `<div style="font-size:12px;color:#475569">${e(orgAddressLine(o))}</div>` : ""}
      ${o.ein ? `<div style="font-size:12px;color:#475569">EIN ${e(o.ein)}</div>` : ""}
    </div>
    <h1 style="text-align:center">Event Payment Receipt</h1>
    <div class="sub" style="text-align:center">Issued ${fmtAnyDate(todayISO())}</div>
    <table style="width:100%;border-collapse:collapse;font-size:13.5px;margin:18px 0">
      ${row("Received from", `<strong>${e(reg.name)}</strong>${donorAddr}`)}
      ${row("Event", `${e(ev.name || "")}${ev.date ? ` — ${e(fmtAnyDate(ev.date))}` : ""}`)}
      ${row("Amount paid", money(paid) + (reg.method ? ` (${e(reg.method)}${reg.checkNumber ? " #" + e(reg.checkNumber) : ""})` : ""))}
      ${hasFmv ? row("Value of goods/services received", money(fmv) + (ev.fmvDesc ? ` — ${e(ev.fmvDesc)}` : "")) : ""}
      ${hasFmv ? row("<strong>Tax-deductible portion</strong>", `<strong>${money(deductible)}</strong>`) : ""}
    </table>
    ${hasFmv
      ? `<p style="font-size:13px;line-height:1.65">${deductible > 0
          ? `The amount of your contribution that is deductible for federal income tax purposes is limited to the excess of the amount paid (${money(paid)}) over the value of goods or services provided by ${e(org)} (${money(fmv)}), or <strong>${money(deductible)}</strong>.`
          : `The value of the goods or services provided equals or exceeds the amount paid, so no part of this payment is deductible as a charitable contribution.`}</p>`
      : `<p style="font-size:13px;line-height:1.65;color:#475569">This receipt confirms payment. The value of what attendees receive at this event has not been set, so no deductible amount is stated.</p>`}
    <p style="font-size:13px;line-height:1.65">${e(org)} is a tax-exempt organization under Section 501(c)(3) of the Internal Revenue Code${o.ein ? ` (EIN ${e(o.ein)})` : ""}. Please keep this receipt for your records.</p>`);
}
// ════════════════════════════════════════════════════════════════════
// Membership — a fundraising-lens view of the membership program.
// Reads contacts/payments/levels (does not own member records — those live
// under People/Contacts). Shows dues revenue, the current/lapsed picture,
// renewals coming due, and a per-level breakdown, with quick actions that
// jump to the existing screens that do the work.
// ════════════════════════════════════════════════════════════════════
// ── Membership Cards: print business-card-size member cards (10 per sheet) ──
// opts: { levels, contacts, onePerFamily (default true: a family's covered members go on the
// primary's card instead of their own), onSent(entry) — runs after "Mark as sent" }
function printMemberCards(members, orgName, opts) {
  const o = opts || {}; const all = o.contacts || members;
  const onePerFamily = o.onePerFamily !== false;
  // no cards for the deceased; dates printed readably ("Dec 31, 2026", not "2026-12-31"); text escaped
  const list = members.filter((c) => c.level && !c.deceased && !(onePerFamily && c.familyOf && all.some((p) => p.id === c.familyOf && !p.deceased)));
  const cards = list.map((c) => {
    const lvl = (o.levels || LEVELS || []).find((l) => l.name === c.level) || {};
    const exp = isLifetime(c) ? "Lifetime" : (c.renews ? "Valid through " + fmtAnyDate(c.renews) : "");
    const also = onePerFamily ? all.filter((x) => x.familyOf === c.id && !x.deceased) : [];
    const names = also.length === 1 ? `${escHtml(fullName(c))} &amp; ${escHtml(fullName(also[0]))}` : escHtml(fullName(c));
    const recip = String(lvl.reciprocal || "").trim();
    const no = String(c.memberNo || "").trim();
    return '<div class="mcard">' +
      (recip ? '<div class="mc-recip">' + escHtml(recip) + '</div>' : '') +
      '<div class="mc-org">' + escHtml(orgName || "") + '</div>' +
      '<div data-noterm class="mc-name' + (also.length === 1 ? ' two' : '') + '">' + names + '</div>' +
      (also.length > 1 ? '<div data-noterm class="mc-also">Also: ' + also.map((x) => escHtml(fullName(x))).join(", ") + '</div>' : '') +
      '<div class="mc-level">' + escHtml(c.level || "") + ' Member</div>' +
      '<div class="mc-since">Since ' + (c.joined ? fmtAnyDate(c.joined) : "\u2014") + '</div>' +
      '<div class="mc-exp">' + exp + '</div>' +
      (no ? '<div class="mc-bar">' + barcodeSVG(no, 24, 1) + '</div>' : '<div class="mc-id">ID: ' + (c.id || "").slice(-6) + '</div>') +
      '</div>';
  });
  if (!cards.length) return;
  const perPage = 10, cols = 2;
  const sheets = [];
  for (let i = 0; i < cards.length; i += perPage) {
    const page = cards.slice(i, i + perPage);
    const rows = [];
    for (let r = 0; r < page.length; r += cols) rows.push('<div class="mc-row">' + page.slice(r, r + cols).join("") + '</div>');
    sheets.push('<div class="mc-sheet">' + rows.join("") + '</div>');
  }
  const body = '<style>' +
    '@page{size:8.5in 11in;margin:0}html,body{margin:0;padding:0}' +
    '.mc-sheet{width:8.5in;height:calc(11in - 0.04in);display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:0.5in;break-after:page;page-break-after:always;break-inside:avoid;}' +
    '.mc-sheet:last-child{break-after:auto;page-break-after:auto;}' +
    '.mc-row{display:flex;gap:0.25in;margin-bottom:0.25in;}' +
    '.mcard{width:3.5in;height:2in;border:1px solid #cbd5e1;border-radius:8px;padding:0.2in 0.25in;box-sizing:border-box;font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column;justify-content:center;position:relative;overflow:hidden;}' +
    '.mc-org{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#64748b;margin-bottom:6px;padding-right:0.6in;}' +
    '.mc-name{font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;}.mc-name.two{font-size:13.5px;}' +
    '.mc-also{font-size:10px;color:#334155;margin:-2px 0 4px;}' +
    '.mc-level{font-size:12px;font-weight:600;color:#1e40af;margin-bottom:2px;}' +
    '.mc-since{font-size:10px;color:#64748b;}' +
    '.mc-exp{font-size:10px;color:#0f172a;font-weight:600;margin-top:2px;}' +
    '.mc-id{position:absolute;bottom:0.15in;right:0.2in;font-size:8px;color:#94a3b8;font-family:monospace;}' +
    '.mc-bar{position:absolute;bottom:0.1in;right:0.18in;}.mc-bar svg{display:block}' +
    '.mc-recip{position:absolute;top:0.14in;right:0.16in;border:1.5px solid #b8860b;background:#f6e7b0;color:#5c4400;border-radius:4px;padding:2px 6px;font-size:9px;font-weight:800;letter-spacing:.5px;}' +
    '@media print{.mcard{border:1px solid #e2e8f0;}}' +
    '</style><div class="label-sheet">' + sheets.join("") + '</div>';
  printHTML("Membership Cards", body, undefined, o.onSent ? { kind: "cards", name: `Membership card${cards.length === 1 ? "" : "s"} (${cards.length})`, ids: list.map((c) => c.id), onSent: o.onSent } : null);
}

// ── exports ──
// ── Thank-you letter for a cash gift (Giving page and a contact's Giving panel share it) ──
// opts.template: a Letters template to use instead of the built-in letter (Giving page →
// "Thank-you letter"); its gift fields ({gift_amount}, {gift_tax_statement}, …) are filled from
// this gift. opts.onSent(entry, html) runs only after "Mark as sent" — that is what marks the
// gift thanked, records the date and keeps a copy for reprinting.
function giftAckHTML(g, contact, opts) {
  const e = escHtml; const o = opts || {};
  if (o.template && o.template.body) return letterDocHTML(o.template.body, contact || { first: g.contact || "" }, { ...(o.mergeOpts || {}), gift: g }, "");
  const dear = (contact && greetName(contact)) || g.contact || "Friend";
  return `
      <h1>Thank you for your gift</h1><div class="sub">${new Date().toLocaleDateString()}</div>
      <p style="font-size:14px;line-height:1.7">Dear ${e(dear)},</p>
      <p style="font-size:14px;line-height:1.7">Thank you for your generous gift of <strong>${money(g.amount)}</strong> to the ${e(g.fund || "General")} fund, received ${fmtAnyDate(g.date)}.${g.receiptNo ? ` <span style="color:#475569">Receipt #${e(g.receiptNo)}.</span>` : ""} Your support helps ${e(ORG_NAME || "our organization")} preserve and share our community\u2019s history.</p>
      <p style="font-size:14px;line-height:1.7">${e(giftTaxSentence(g))} ${e(ORG_NAME || "The organization")} is a 501(c)(3) nonprofit; please keep this letter for your tax records.</p>
      <p style="font-size:14px;line-height:1.7;margin-top:24px">With gratitude,<br>${e(ORG_NAME || "")}</p>`;
}
function printGiftAck(g, contact, opts) {
  const o = opts || {};
  const html = giftAckHTML(g, contact, o);
  printHTML(`Acknowledgment, ${g.contact || ""}`, html, undefined, {
    kind: "ack", name: `Thank-you \u2014 ${money(g.amount)} gift of ${fmtAnyDate(g.date)}`, template: (o.template && o.template.name) || "Built-in thank-you", templateId: o.template && o.template.id, giftId: g.id,
    ids: contact && contact.id ? [contact.id] : [], onSent: (entry) => { if (o.onSent) o.onSent(entry, html); } });
}
// ── Thank-you and receipt for a dues payment (0.9.115) ──
// A saved letter template (Settings → Organization → dues thank-you, or one named like
// "Thank you for renewing your membership") is used when there is one; otherwise a
// built-in letter with the amount, date, receipt number, level and renewal date.
function duesAckHTML(p, contact, opts) {
  const e = escHtml; const o = opts || {};
  const asGift = { amount: Number(p.amt) || 0, date: p.date, receiptNo: p.receiptNo, fund: "Membership", method: p.type };
  if (o.template && o.template.body) return letterDocHTML(o.template.body, contact || { first: p.who || "" }, { ...(o.mergeOpts || {}), gift: asGift, payment: p }, "");
  const dear = (contact && greetName(contact)) || p.who || "Friend";
  // the level this payment was for, not whatever level they're on today
  const what = String(p.what || ""); const level = (/^(.+?) (?:gift )?membership\b/.exec(what) || [])[1] || (contact && contact.level) || what.replace(/ membership dues$/, "");
  // Paid for someone else: thank the giver for the gift. It used to describe the giver's own level,
  // renewal date and member number.
  const giftFor = p.forContact && !(contact && contact.id === p.forContact) ? ((/gift membership for (.+)$/.exec(what) || /\(gift for (.+)\)$/.exec(what) || [])[1] || "someone else") : "";
  const life = contact && isLifetime(contact);
  const through = contact && contact.renews && !life ? fmtAnyDate(contact.renews) : "";
  const no = contact && contact.memberNo ? String(contact.memberNo) : "";
  return `
      <h1>Thank you for your membership</h1><div class="sub">${new Date().toLocaleDateString()}</div>
      <p style="font-size:14px;line-height:1.7">Dear ${e(dear)},</p>
      <p style="font-size:14px;line-height:1.7">${giftFor ? `Thank you for giving ${e(giftFor)} a${/^[aeiou]/i.test(level) ? "n" : ""} ${level ? e(level) + " " : ""}membership. We received your payment of <strong>${money(Number(p.amt) || 0)}</strong> on` : `Thank you for your ${e(level || "membership")}${level ? " membership" : ""} dues of <strong>${money(Number(p.amt) || 0)}</strong>, received`} ${fmtAnyDate(p.date)}${p.type ? ` by ${e(String(p.type).toLowerCase())}` : ""}.${p.receiptNo ? ` <span style="color:#475569">Receipt #${e(p.receiptNo)}.</span>` : ""}</p>
      ${giftFor ? "" : `<p style="font-size:14px;line-height:1.7">${life ? "Your lifetime membership never needs renewing." : through ? `Your membership runs through <strong>${e(through)}</strong>.` : ""}${no ? ` Your member number is <strong>${e(no)}</strong>.` : ""}</p>`}
      <p style="font-size:14px;line-height:1.7">Members like you keep ${e(ORG_NAME || "our organization")} going. Please keep this letter as your receipt.</p>
      <p style="font-size:14px;line-height:1.7;margin-top:24px">With gratitude,<br>${e(ORG_NAME || "")}</p>`;
}
function printDuesAck(p, contact, opts) {
  const o = opts || {};
  const html = duesAckHTML(p, contact, o);
  printHTML(`Membership thank-you, ${p.who || ""}`, html, undefined, {
    kind: "ack", name: `Thank-you \u2014 ${money(Number(p.amt) || 0)} dues of ${fmtAnyDate(p.date)}`, template: (o.template && o.template.name) || "Built-in membership thank-you", templateId: o.template && o.template.id, paymentId: p.id,
    ids: contact && contact.id ? [contact.id] : [], onSent: (entry) => { if (o.onSent) o.onSent(entry, html); } });
}
// ── Tribute notice to the family (amount never shown). onSent records "family notified". ──
function printTributeNotice(g, contact, onSent) {
  const e = escHtml; const org = ORG_NAME || "our organization";
  const html = `
      <h1>A gift has been made ${g.tribute === "memory" ? "in memory" : "in honor"} of ${e(g.honoree)}</h1><div class="sub">${new Date().toLocaleDateString()}</div>
      <p style="font-size:14px;line-height:1.7">${g.notify ? "Dear " + e(g.notify) + "," : "To the family,"}</p>
      <p style="font-size:14px;line-height:1.7">A generous gift has been made to ${e(org)} ${g.tribute === "memory" ? "in loving memory" : "in honor"} of <strong>${e(g.honoree)}</strong> by ${e(g.anonymous ? "a friend who wishes to remain anonymous" : ((contact && (displayName(contact) || fullName(contact))) || g.contact || "a friend"))}. We are grateful for this thoughtful tribute, which supports our work preserving our community\u2019s history.</p>
      <p style="font-size:13px;line-height:1.7;color:#475569">In keeping with the donor\u2019s wishes, the gift amount is not disclosed.</p>
      <p style="font-size:14px;line-height:1.7;margin-top:20px">${g.tribute === "memory" ? "With sympathy and gratitude" : "With gratitude"},<br>${e(ORG_NAME || "")}</p>`;
  printHTML(`Tribute notice \u2014 ${g.honoree}`, html, undefined, { kind: "tribute", name: `Tribute notice to ${g.notify || "the family"} (${g.tribute === "memory" ? "in memory of" : "in honor of"} ${g.honoree})`, giftId: g.id, ids: contact && contact.id ? [contact.id] : [], onSent: (entry) => { if (onSent) onSent(entry); } });
}
export { printHTML, inkindReceiptHTML, printInkindReceipt, printTicketReceipt, printMemberCards, printGiftAck, giftAckHTML, printTributeNotice, duesAckHTML, printDuesAck };
