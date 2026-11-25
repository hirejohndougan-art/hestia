# Hestia

> **Picking this up in a new session?** Read **CONTINUE_HERE.md** first — it has the
> full project state, architecture, platform gotchas, known issues (esp. email),
> and the build/verify pipeline.

A standalone CRM for a small historical society: contacts, memberships, donors,
payments, point of sale, inventory, and mailings.

Hestia is fully independent. It owns its own data and has no connection to any
other app (including Polybius); none is planned.

## What you need first (one time)

Install Node.js LTS (this gives you `node` and `npm`):
https://nodejs.org  → download the **LTS** Windows installer → run it → accept defaults.

Check it worked. Open **PowerShell** and run:

```powershell
node --version
npm --version
```

You should see version numbers (e.g. v20.x and 10.x).

## Run Hestia while you work on it (development)

From the project folder:

```powershell
npm install
npm run electron:dev
```

A Hestia window opens. Edits to the code reload automatically.

## Build the Windows installer

```powershell
npm run electron:build
```

When it finishes, the installer is in the **release** folder:
`release\Hestia Setup <version>.exe`

Double-click that to install Hestia like any normal Windows program. It creates a
Start menu entry and a desktop shortcut. Installing a new version over an old one
keeps your data. Uninstalling asks whether to delete your data (default: keep it).

### "Windows protected your PC" (SmartScreen)

The installer isn't code-signed, so Windows warns on first run: click
**More info → Run anyway**. Removing the warning requires a code-signing
certificate (an OV or EV certificate from a certificate authority, or Microsoft's
Azure Trusted Signing service), bought in the society's name. Once you have one,
electron-builder signs automatically: set `CSC_LINK` (the .pfx file) and
`CSC_KEY_PASSWORD`, and remove `CSC_IDENTITY_AUTO_DISCOVERY=false` from the
`dist` script. SmartScreen reputation still builds up over the first installs.

### Building the installer on Linux (how Claude builds it)

electron-builder needs wine for the Windows parts: `apt-get install wine64 wine32:i386`,
put `/usr/lib/wine` on PATH, then `npm run dist`.

## Where Hestia keeps its data

`C:\Users\<you>\AppData\Roaming\Hestia\hestia-data.json` by default.
**Settings → Backup & Restore → Where your data lives** can move it to a shared
folder so two computers can use it; only one can make changes at a time (the
other opens read-only). That choice is remembered per computer in
`AppData\Roaming\Hestia\data-location.json`.

Also in that folder: `backups\` (automatic backups), `app-lock.json` (only if
the optional start-up password is on — delete it to remove a forgotten
password), the password vault, and `documents\` unless moved.

Use **Settings → Backup & Restore** to make backups, and set a second backup
folder (USB drive, OneDrive, network folder) so copies exist off this hard drive.

## Project layout

- `electron/main.js` — the desktop window and local file storage
- `electron/preload.js` — the safe bridge between the app and the file system
- `src/HestiaApp.jsx` — the app shell: state, loading/saving, navigation (~680 lines)
- `src/screens/` — one file per area: contacts, giving (and membership), pos,
  inventory, calendar, grants, events, letters, mailings, vault, documents,
  volunteers, tasks, museum, reports, settings, dashboard
- `src/ui/` — shared building blocks (`primitives.jsx`: Page, Panel, Field,
  Select, modals...; `shell.jsx`: top nav, lock screen, about; `style.jsx`)
- `src/lib/` — plain helpers with no screens: formatting, contacts/households,
  giving/receipts, dues and fiscal year, letters, printing, grants, calendar,
  CSV import, help text, demo data, theme, and `runtime.js` (the few shared
  values the app updates as it runs, each with a setter)
- `src/main.jsx` — mounts the app
- `dev/` — developer tools: `run-all.sh` (full regression), `tests/`, and the
  restructure tools (`move.mjs`, `verify-move.py`, `do-move.sh`)
- `index.html` — the page the app loads into
- `build/icon.ico` — the app icon (replace with your own; see build/README.txt)
