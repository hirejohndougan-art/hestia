// "Member" or "Supporter" (0.9.105).
//
// Settings → Organization → "What to call the people who pay dues" switches every place Hestia
// says member / members / membership to supporter / supporters / support. It is a choice of word
// only: nothing stored changes (levels, lists, statuses and reports keep working the same), and
// switching back restores the old wording at once.
//
// How: the words are swapped as text is shown (WordingRewriter in ui/wording.jsx watches the
// app's screens) and as documents are printed (printHTML). That reaches every screen, report,
// receipt and card without hand-editing hundreds of strings, and new screens get it for free.
//
// Left alone, because "member" means something else there or the words are yours:
// - board / committee / team / staff / council / family / household members
//   (and "member of" in general — someone is a member OF a committee, not a supporter of it)
// - the body of letters, emails and postcards you wrote (class "lbody"), anything you are typing
//   or editing (inputs, text boxes, the letter editor), and anything marked data-noterm.
// The Windows pop-ups get the same rule in electron/main.js (wordForToast), which keeps its own
// copy because the main process can't import this module.

let SUPPORTER_MODE = false;
function setSupporterMode(on) { SUPPORTER_MODE = !!on; }
function supporterMode() { return SUPPORTER_MODE; }

// member(s) / membership(s), with an optional "non-" in front
const WORD = /\b(non-?)?(member)(ship)?(s)?\b/gi;
// words that make the following "member" mean something else
const OTHER_SENSE_BEFORE = /\b(board|committee|committees|team|staff|council|crew|panel|family|household|cast|faculty|club|group)\s+$/i;
// …and before "membership" (a family membership IS the dues kind; board membership isn't)
const OTHER_SENSE_BEFORE_SHIP = /\b(board|committee|committees|team|staff|council|crew|panel|cast|faculty|club|group)\s+$/i;

// keep the original's capitalisation: MEMBER → SUPPORTER, Member → Supporter, member → supporter
function matchCase(src, word) {
  if (src === src.toUpperCase() && /[A-Z]/.test(src)) return word.toUpperCase();
  if (src[0] === src[0].toUpperCase()) return word[0].toUpperCase() + word.slice(1);
  return word;
}

// The supporter wording for one piece of text (unchanged when the switch is off).
function supporterWording(text, force) {
  if ((!SUPPORTER_MODE && !force) || !text || !/member/i.test(text)) return text;
  return String(text).replace(WORD, (m, non, base, ship, plural, offset, whole) => {
    if ((ship ? OTHER_SENSE_BEFORE_SHIP : OTHER_SENSE_BEFORE).test(whole.slice(Math.max(0, offset - 24), offset))) return m;
    if (!ship && /^\s+of\b/i.test(whole.slice(offset + m.length, offset + m.length + 4))) return m; // "a member of the committee"
    const core = base; // "member" with the source's case
    let word = ship ? "support" : "supporter";
    if (plural && !ship) word += "s";
    if (plural && ship) word = "support"; // "memberships" reads as "support" ("2-year support")
    let out = matchCase(core, word);
    if (non) out = matchCase(non, "non-") + out.toLowerCase();
    return out;
  });
}

// The same for a piece of HTML: only the visible text changes, and never inside the body of a
// letter you wrote (.lbody) or anything marked data-noterm. Without a DOM (node), plain-text rule.
function supporterWordingHTML(html, force) {
  if ((!SUPPORTER_MODE && !force) || !html || !/member/i.test(html)) return html;
  if (typeof DOMParser === "undefined") return html;
  const doc = new DOMParser().parseFromString("<!doctype html><html><body>" + String(html) + "</body></html>", "text/html");
  const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
  let n; let changed = false;
  while ((n = walker.nextNode())) {
    const p = n.parentElement;
    if (p && p.closest(".lbody, [data-noterm], style, script, textarea")) continue;
    const v = supporterWording(n.nodeValue, force);
    if (v !== n.nodeValue) { n.nodeValue = v; changed = true; }
  }
  return changed ? doc.body.innerHTML : html;
}

export { setSupporterMode, supporterMode, supporterWording, supporterWordingHTML };
