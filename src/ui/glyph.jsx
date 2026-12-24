import React from "react";
import { AlertTriangle, Archive, Banknote, Bell, BookOpen, Calculator, Calendar, Camera, CheckSquare, ClipboardList, CreditCard, FileText, Flower2, Folder, Gift, Handshake, Hand, Image, Inbox, Landmark, LineChart, Link, Lock, Mail, Megaphone, MessageCircle, Package, Paperclip, Pencil, Phone, Printer, Receipt, Repeat, ArrowLeftRight, Save, ScrollText, Search, Shield, ShoppingBag, Tag, Ticket, Trash2, Undo2, Upload, User, Plug, Lightbulb, Bookmark } from "lucide-react";

// Line icons where Hestia used emoji (build list 65, 0.9.122). Records and lists still name an emoji;
// this draws the matching icon in the text's own color, and shows the emoji itself if there is no match.
const MAP = {
  "🎫": Ticket, "🎟": Ticket, "🎁": Gift, "🙋": Hand, "👋": Hand, "📅": Calendar, "🗓": Calendar, "📋": ClipboardList, "🤝": Handshake, "🏛": Landmark, "🏦": Landmark, "✉": Mail, "💌": Mail, "📬": Mail, "📮": Mail, "📧": Mail,
  "📞": Phone, "💬": MessageCircle, "🖼": Image, "📄": FileText, "📘": FileText, "📗": FileText, "📕": FileText, "📙": FileText, "📃": FileText, "📑": FileText, "📝": FileText, "📎": Paperclip, "📜": ScrollText, "📥": Inbox, "📭": Inbox, "📤": Upload, "🗂": Archive, "📁": Folder, "📂": Folder, "🔖": Bookmark, "🔗": Link, "📖": BookOpen,
  "🔄": Repeat, "🔁": Repeat, "🗑": Trash2, "✏": Pencil, "✎": Pencil, "☑": CheckSquare, "🔔": Bell, "⚠": AlertTriangle, "🧮": Calculator, "🏷": Tag, "📷": Camera, "🛍": ShoppingBag, "🧾": Receipt, "📦": Package, "🏺": Package, "👤": User, "👥": User,
  "💾": Save, "↩": Undo2, "↔": ArrowLeftRight, "🖨": Printer, "🔒": Lock, "🔐": Lock, "🔌": Plug, "💡": Lightbulb, "💰": Banknote, "💵": Banknote, "💳": CreditCard, "📈": LineChart, "📊": LineChart, "📉": LineChart, "📣": Megaphone, "🕯": Flower2, "🕊": Flower2, "🛡": Shield, "🔎": Search, "🔍": Search,
};
const bare = (e) => String(e || "").replace(/\uFE0F/g, "").trim();
function Glyph({ e, size = 18, style }) {
  const I = MAP[bare(e)];
  return I ? <I aria-hidden="true" size={size} strokeWidth={1.9} style={{ display: "inline-block", verticalAlign: "-0.2em", flexShrink: 0, ...style }} /> : <span aria-hidden="true">{e}</span>;
}
export { Glyph };
