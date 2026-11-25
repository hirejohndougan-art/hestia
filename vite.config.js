// vite.config.js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Content-Security-Policy for the installed app (0.9.114). Hestia's window runs only its own
// bundled code: no inline or downloaded scripts, no plugins, no forms posting anywhere, and the
// only outside addresses are Google's font files. If anything ever slips markup with a script
// into the page (a letter template, an imported record), the browser refuses to run it.
// Added at build time only, so the Vite dev server and its live reload keep working.
// Inline styles stay allowed: React's style={…} props and letter formatting depend on them.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const cspMeta = () => ({
  name: "hestia-csp",
  apply: "build",
  transformIndexHtml(html) {
    return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
  },
});

export default defineConfig({
  plugins: [react(), cspMeta()],
  // relative base so the built files load correctly from a file:// path in Electron
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
  },
});
