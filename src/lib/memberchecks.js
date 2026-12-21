// Membership data checks (build list 72, 0.9.116): the problems behind wrong member counts,
// shown in Contacts → Clean up contacts → Membership. Nothing here changes a record: each issue
// may carry a suggested fix (a patch) that runs only when someone clicks it.
import { isLifetime } from "./dues.js";
import { isFamilyLevel, hasMailingAddress, fullName } from "./contacts.js";
import { dayStart, todayISO } from "./format.js";

const CHECKS = [
  ["nolevel", "Status with no membership level"],
  ["lifedate", "Lifetime member with a renewal date"],
  ["unknownlevel", "Level not in Settings"],
  ["familyempty", "Family level, nobody covered"],
  ["coverbroken", "Covered by a family membership that doesn't fit"],
  ["paidlapsed", "Renewal date ahead, status says due or lapsed"],
  ["unreachable", "Member with no address and no email"],
];

function membershipIssues(contacts, levels) {
  const cs = (Array.isArray(contacts) ? contacts : []).filter((c) => c && typeof c === "object" && !c.deceased);
  const lv = Array.isArray(levels) ? levels : [];
  const byId = new Map(cs.map((c) => [c.id, c]));
  const coveredBy = new Map(); cs.forEach((c) => { if (c.familyOf) coveredBy.set(c.familyOf, (coveredBy.get(c.familyOf) || 0) + 1); });
  const today = dayStart(todayISO());
  const out = [];
  const add = (c, code, detail, fix) => out.push({ c, code, label: (CHECKS.find((x) => x[0] === code) || [])[1] || code, detail, fix: fix || null });
  for (const c of cs) {
    if (!c.level) {
      if (c.status) add(c, "nolevel", `Status \u201c${c.status}\u201d but no level, so they look like a member in status counts.`, { label: "Clear the status", patch: { status: "" } });
      continue;
    }
    const lifeLevel = isLifetime({ level: c.level }, lv.length ? lv : undefined); // the level itself, whatever the status says
    if (lifeLevel && c.renews && !c.familyOf) add(c, "lifedate", `${c.level} is a lifetime level, but a renewal date is set.`, { label: "Make lifetime, clear the date", patch: { renews: "", status: "lifetime" } });
    if (lv.length && !lv.some((l) => l.name === c.level) && !/^life$/i.test(c.level)) add(c, "unknownlevel", `\u201c${c.level}\u201d isn't one of the levels in Settings \u2192 Membership Levels, so their dues show as $0.`);
    if (c.familyOf) {
      const p = byId.get(c.familyOf);
      if (!p) add(c, "coverbroken", "Covered by a family membership whose member is no longer in Hestia.");
      else if (!isFamilyLevel(p.level)) add(c, "coverbroken", `Covered by ${fullName(p)}, whose level (${p.level || "none"}) isn't a family level.`);
    } else if (isFamilyLevel(c.level) && !coveredBy.get(c.id) && !(c.family || []).length && !c.spouseId) { // a linked spouse counts as family
      add(c, "familyempty", "On a family level with nobody else covered. Add the family on their record, or change the level.");
    }
    const r = dayStart(c.renews);
    if (!c.familyOf && !isLifetime(c, lv) && r && today && r > today && (c.status === "lapsed" || c.status === "due")) add(c, "paidlapsed", `Status \u201c${c.status}\u201d but the renewal date (${c.renews}) is still ahead, which usually means they paid.`, { label: "Mark active", patch: { status: "active" } });
    if (!c.familyOf && !hasMailingAddress(c) && !String(c.email || "").trim()) add(c, "unreachable", "No usable mailing address and no email: renewal notices can't reach them.");
  }
  return out;
}

export { CHECKS as MEMBERSHIP_CHECKS, membershipIssues };
