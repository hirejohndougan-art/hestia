import React from "react";
import { supporterWording } from "../lib/wording.js";

// ════ WordingRewriter (0.9.105) ════
// While "Supporter" is chosen (Settings → Organization), every member / membership on screen is
// shown as supporter / support. See lib/wording.js for the rule and what is left alone.
//
// It watches the page's text (and placeholder / title / aria-label) as React draws it and swaps
// the words in place, remembering the original on each text node. Turning the switch off puts
// every original back at once. Skipped: anything inside [data-noterm] (e.g. the Settings panel
// that explains the two words), letter bodies (.lbody), the letter editor and other editable
// areas, text boxes, scripts and styles.

const SKIP = "[data-noterm], .lbody, [contenteditable=''], [contenteditable='true'], textarea, script, style";
const ATTRS = ["placeholder", "title", "aria-label"];

function skipped(el) { return !el || !!el.closest(SKIP); }

function fixText(n, on) {
  const cur = n.nodeValue;
  if (!on) { if (n.__hNew !== undefined && n.__hNew === cur) n.nodeValue = n.__hOrig; n.__hNew = undefined; return; }
  if (n.__hNew === cur || skipped(n.parentElement)) return;
  const v = supporterWording(cur, true);
  if (v !== cur) { n.__hOrig = cur; n.__hNew = v; n.nodeValue = v; }
}
function fixAttr(el, name, on) {
  const cur = el.getAttribute(name); if (cur == null) return;
  const memo = (el.__hAttr = el.__hAttr || {});
  if (!on) { if (memo[name] && memo[name].v === cur) el.setAttribute(name, memo[name].o); delete memo[name]; return; }
  if (memo[name] && memo[name].v === cur) return;
  if (skipped(el)) return;
  const v = supporterWording(cur, true);
  if (v !== cur) { memo[name] = { o: cur, v }; el.setAttribute(name, v); }
}
function fixTree(root, on) {
  if (!root) return;
  if (root.nodeType === 3) { fixText(root, on); return; }
  if (root.nodeType !== 1) return;
  const w = document.createTreeWalker(root, 4 /* text */);
  let n; while ((n = w.nextNode())) fixText(n, on);
  const els = [root, ...root.querySelectorAll("[placeholder], [title], [aria-label]")];
  els.forEach((el) => ATTRS.forEach((a) => { if (el.hasAttribute && el.hasAttribute(a)) fixAttr(el, a, on); }));
}

function WordingRewriter({ on }) {
  React.useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
    const root = document.body;
    const origTitle = document.title;
    if (!on) { fixTree(root, false); return; } // put originals back
    fixTree(root, true);
    if (/member/i.test(document.title)) document.title = supporterWording(document.title, true);
    const obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") fixText(m.target, true);
        else if (m.type === "childList") m.addedNodes.forEach((n) => fixTree(n, true));
        else if (m.type === "attributes" && m.attributeName) fixAttr(m.target, m.attributeName, true);
      }
    });
    obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => { obs.disconnect(); document.title = origTitle; };
  }, [on]);
  return null;
}

export { WordingRewriter };
