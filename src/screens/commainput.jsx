import React, { useState } from "react";

// A text box for a list typed with commas ("audit, board minutes"). The list is saved on every
// keystroke, but the box keeps showing what was typed. Showing the saved list instead dropped each
// comma and space as soon as it was typed, so a second item could never be started.
const parseList = (t) => String(t || "").split(",").map((x) => x.trim()).filter(Boolean);
function CommaInput({ list, onList, ...rest }) {
  const now = Array.isArray(list) ? list : [];
  const [text, setText] = useState(() => now.join(", "));
  const shown = parseList(text).join("\n") === now.join("\n") ? text : now.join(", "); // changed from somewhere else (undo, a suggestion)
  return <input {...rest} value={shown} onChange={(e) => { setText(e.target.value); onList(parseList(e.target.value)); }} />;
}

export { CommaInput, parseList };
