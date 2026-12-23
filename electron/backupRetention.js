// electron/backupRetention.js — how long automatic backups are kept.
//
// The rule (asked for 2026-10-14):
//   • Daily backups ("auto-…") are kept for 30 days, then deleted.
//   • Every 30 days one backup is also saved as a milestone ("milestone-…").
//   • Milestones are kept for 2 years, then deleted.
//
// A milestone is a full copy of a daily backup, made when the newest milestone
// in the folder is 30 or more days old (or there isn't one yet). The same rule
// runs on the second backup folder too, so it keeps its own milestones.
//
// Ages come from the timestamp in the file name (auto-2026-10-14T23-05-12.zip
// is UTC, from toISOString). The file's modified time is the fallback, because
// copying a file to a USB stick or cloud folder can change that time.
const fs = require("fs");
const path = require("path");

const DAY = 864e5;
const DAILY_KEEP_DAYS = 30;     // daily backups older than this are deleted
const MILESTONE_EVERY_DAYS = 30; // a new milestone when the newest is this old
const MILESTONE_KEEP_DAYS = 730; // milestones older than this (2 years) are deleted

const isDaily = (f) => f.startsWith("auto-") && (f.endsWith(".zip") || f.endsWith(".json")); // .json = pre-zip backups
const isMilestone = (f) => f.startsWith("milestone-") && f.endsWith(".zip");

// "auto-2026-10-14T23-05-12.zip" -> ms since 1970, or null when the name has no stamp
function timeFromName(name) {
  const m = /^(?:auto|milestone)-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})/.exec(name);
  if (!m) return null;
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`);
  return Number.isFinite(t) ? t : null;
}

// Every automatic backup in a folder: { name, path, time, kind: "daily" | "milestone" }, newest first.
function listBackupFiles(dir) {
  try {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((f) => isDaily(f) || isMilestone(f))
      .map((f) => {
        const p = path.join(dir, f);
        let time = timeFromName(f);
        if (time === null) { try { time = fs.statSync(p).mtimeMs; } catch { time = 0; } }
        return { name: f, path: p, time, kind: isMilestone(f) ? "milestone" : "daily" };
      })
      .sort((a, b) => b.time - a.time);
  } catch { return []; }
}

// Pure decision, no disk access: given the files and the time now, which to
// delete and whether a new milestone is due. `keepName` (the backup just made)
// is never deleted.
function planRetention(files, now, keepName) {
  const milestones = files.filter((f) => f.kind === "milestone");
  const newestMilestone = milestones.reduce((t, f) => Math.max(t, f.time), -Infinity);
  const milestoneDue = milestones.length === 0 || now - newestMilestone >= MILESTONE_EVERY_DAYS * DAY;
  const remove = files.filter((f) => {
    if (f.name === keepName) return false;
    const age = now - f.time;
    return f.kind === "milestone" ? age > MILESTONE_KEEP_DAYS * DAY : age > DAILY_KEEP_DAYS * DAY;
  }).map((f) => f.name);
  return { milestoneDue, remove };
}

// Apply the rule to one folder. `justMadeName` is the daily backup that was
// just written there (it becomes the milestone when one is due).
// Returns { milestone: name|null, removed: n, error?: message }.
function applyRetention(dir, justMadeName, now = Date.now()) {
  const out = { milestone: null, removed: 0 };
  let plan = planRetention(listBackupFiles(dir), now, justMadeName);
  if (plan.milestoneDue && justMadeName && justMadeName.endsWith(".zip")) {
    const name = "milestone-" + justMadeName.slice("auto-".length);
    try {
      const part = path.join(dir, name + ".part"); // renamed when complete, so half a copy is never a milestone
      try { fs.copyFileSync(path.join(dir, justMadeName), part); fs.renameSync(part, path.join(dir, name)); }
      catch (err) { try { fs.unlinkSync(part); } catch {} throw err; }
      out.milestone = name;
    } catch (err) { out.error = "Could not save the milestone backup: " + String(err && err.message || err); }
    plan = planRetention(listBackupFiles(dir), now, justMadeName); // re-plan with the new milestone in place
  }
  for (const name of plan.remove) {
    try { fs.unlinkSync(path.join(dir, name)); out.removed++; } catch {}
  }
  return out;
}

module.exports = { DAY, DAILY_KEEP_DAYS, MILESTONE_EVERY_DAYS, MILESTONE_KEEP_DAYS, timeFromName, listBackupFiles, planRetention, applyRetention };
