// Inter for printed pages and the print preview (0.9.114). They're separate documents (an
// iframe), so the app's own font files aren't theirs to use: these rules point at the same
// bundled files. Before, each print loaded Inter from Google (nothing at all when offline).
import inter400 from "@fontsource/inter/files/inter-latin-400-normal.woff2";
import inter600 from "@fontsource/inter/files/inter-latin-600-normal.woff2";
import inter700 from "@fontsource/inter/files/inter-latin-700-normal.woff2";

const abs = (u) => { try { return new URL(u, typeof document !== "undefined" ? document.baseURI : "file:///").href; } catch { return u; } };
const face = (w, u) => `@font-face{font-family:Inter;font-style:normal;font-weight:${w};font-display:swap;src:url("${abs(u)}") format("woff2");}`;
const PRINT_FONT_CSS = [face(400, inter400), face(600, inter600), face(700, inter700)].join("");
export { PRINT_FONT_CSS };
