// ── Menu icons (0.9.118, build list 65) ──
// One line-icon set (Lucide, bundled, works offline) instead of emoji, which Windows draws
// differently from other systems. Keyed by the menu item's id from NAV_GROUPS (lib/help.js);
// anything not listed falls back to its emoji. Icons take the text color, so they follow the theme.
import React from "react";
import {
  Landmark, CalendarDays, SquareCheck, BookUser, List, HandHeart, UsersRound, Handshake, Ticket, Gift,
  CalendarRange, ScrollText, Receipt, Tag, PenLine, Mail, Tags, Mailbox, Send, DoorOpen, Search, Amphora,
  ChartColumn, FileText, LockKeyhole, Package, MailPlus, MailCheck, Bell, History, Settings, CircleHelp,
} from "lucide-react";

const NAV_ICONS = {
  dash: Landmark, calendar: CalendarDays, tasks: SquareCheck,
  contacts: BookUser, lists: List, volunteers: HandHeart, committees: UsersRound, connections: Handshake,
  membership: Ticket,
  giving: Gift, events: CalendarRange, grants: ScrollText, pos: Receipt, catalog: Tag,
  letters: PenLine, envelopes: Mail, mailings: Tags, postcards: Mailbox, batchemail: Send,
  mailing: MailPlus, pastmailings: MailCheck, visitors: DoorOpen, research: Search, objects: Amphora,
  reports: ChartColumn,
  documents: FileText, vault: LockKeyhole, inventory: Package,
  notifications: Bell, history: History, settings: Settings, help: CircleHelp,
};

function NavIcon({ id, emoji, size = 17, style }) {
  const C = NAV_ICONS[id];
  if (!C) return <span aria-hidden="true" style={style}>{emoji}</span>;
  return <C aria-hidden="true" size={size} strokeWidth={1.9} style={{ display: "block", flexShrink: 0, ...(style || {}) }} />;
}

export { NavIcon, NAV_ICONS };
