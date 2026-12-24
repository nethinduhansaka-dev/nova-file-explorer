<div align="center">

# Nova Explorer

### Your files, fast and beautiful. Your AI, local and private with `qwen3:8b` on Ollama.

**Turn a messy folder into a plan you can see, edit and approve.**<br>
No cloud AI account. Works offline once the model is downloaded.

[![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![React](https://img.shields.io/badge/React-19.3.1-20232A?logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0.3-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4.19-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Ollama](https://img.shields.io/badge/Ollama-qwen3%3A8b-111111)](https://ollama.com/)
[![Windows](https://img.shields.io/badge/Windows-x64-0078D4)](#try-it-in-60-seconds)
[![macOS](https://img.shields.io/badge/macOS-universal-111111?logo=apple&logoColor=white)](#try-it-in-60-seconds)
[![License](https://img.shields.io/badge/license-pending-lightgrey)](#license)

[**Why Nova?**](#why-nova-explorer) • [**All Features**](#complete-feature-breakdown) • [**AI Reorganizer**](#ai-workspace-reorganizer) • [**Quick Start**](#try-it-in-60-seconds) • [**Architecture**](#tech-stack--project-architecture)

<table>
  <tr>
    <td align="center"><strong>Dark Mode</strong><br><img src="docs/screenshots/dark-theme.png" alt="Nova Explorer dark mode" width="420"></td>
    <td align="center"><strong>Light Mode</strong><br><img src="docs/screenshots/light-theme.png" alt="Nova Explorer light mode" width="420"></td>
  </tr>
  <tr>
    <td align="center"><strong>Dashboard</strong><br><img src="docs/screenshots/main-window.png" alt="Nova Explorer dashboard" width="420"></td>
    <td align="center"><strong>AI Workspace Reorganizer</strong><br><sub>Screenshot coming soon</sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><strong>AI Chat Mode</strong><br><sub>Screenshot coming soon</sub></td>
  </tr>
</table>

</div>

## Why Nova Explorer?

A native file manager and a local AI organizer in one app. These are typical trade-offs; individual products vary.

| | Traditional File Managers | Cloud AI Organizers | **Nova Explorer** |
|---|---|---|---|
| **Performance** | Familiar native browsing | Depends on network | ⚡ Native Rust file operations |
| **Privacy** | Files stay local | May send file data out | 🔒 Local AI that reads metadata, not contents |
| **Installer size** | Built into the OS | Varies | 📦 Tauri app; AI model installed separately |
| **AI renaming & chat** | Usually none | Varies | 🤖 Editable local plans with chat |
| **Undo safety** | Varies | Varies | ↩️ Preview first; undo for Reorganizer moves |
| **UI / UX** | Platform-dependent | Product-dependent | ✨ Glass dark mode, high-contrast light mode |

## Complete Feature Breakdown

### AI Workspace Reorganizer

**Say how you want it. See the plan. Then decide.** Find it under **Smart Organize → AI Organize**.

- 🚀 **Quick Reorganize:** pick a goal, add an optional instruction and generate a plan.
- 💬 **AI Chat:** refine the preview in plain language. It currently sends the model only 40 files and 40 plan entries, so larger plans may lose entries.
- ✏️ **Edit everything:** change folders and filenames inline, filter high-confidence picks and apply only what you select.
- 🗂️ **Rename and restructure:** allow or block renaming, subfolder creation and skipping organized files.
- 🔎 **Flexible scans:** top level, two levels or recursive, capped at 500 files and 12 levels. Symbolic links are skipped.
- 🔒 **Metadata only:** names, extensions, paths and sizes go to Ollama on `localhost`. Document contents are not read.
- ⚙️ **Built to stay responsive:** batches of five, `think: false` and a non-blocking progress indicator.
- 🪶 **No sidecar:** no Python runtime or bundled AI service. An Ollama status check is built in.

### Safety & Reliability

- 👀 **Dry-run previews** for AI plans and custom rules.
- ⚖️ **Conflict choices:** Skip, Rename (keep both) or Overwrite. ⚠️ Overwrite permanently removes the existing item, and Undo cannot restore it.
- ↩️ **Undo Last Run:** reverses the latest Workspace Reorganizer batch. It does not cover AI file classification or ordinary copy, move and delete.
- 🛡️ **Protected folders:** Reorganizer scans skip `$RECYCLE.BIN`, `System Volume Information`, `Windows`, `Program Files`, `Program Files (x86)`, `AppData`, `node_modules`, `.git`, `SteamLibrary`, `target`, `venv` and `.venv`. The list is editable and does not restrict custom rules or manual actions.
- 🧭 **Path validation:** traversal segments and null bytes are rejected, and new names are checked, including Windows reserved names.
- 🚚 **Cross-drive moves:** copy then remove, with a byte-size check for single files.
- 🧹 **Tidy results:** the Reorganizer removes folders it leaves empty, never the selected root.
- 🗄️ **SQLite history:** records Reorganizer moves and custom-rule runs made with subfolders off and conflicts set to Skip. The database also holds settings, pins, saved rules and undo batches.

### Custom Rule Engine

- 🧩 **Rule builder:** name, source, destination and extensions.
- ⚡ **Quick presets:** documents, images, video, audio, archives and code.
- 🔁 **Recursive scanning:** optional, up to 200 folders.
- 💾 **Saved rules:** load, edit and delete.
- 🤖 **AI file classification:** editable names, confidence filtering and confirm-before-move.

### Core File Manager, Dashboard & Tools

| Area | What you get |
|---|---|
| 🏠 **Dashboard** | Drives and capacity, known-folder summaries, category activity and recently modified files |
| 📁 **Browser** | Grid, list and details views; sorting, filtering, hidden files; TanStack virtualization in details view |
| ✂️ **File actions** | Create, open, copy, cut, paste, drag-and-drop, rename, trash or permanent delete, properties |
| ⌨️ **Navigation** | Tabs, breadcrumbs, history, pinned folders, multi-select, `Ctrl/Cmd+A/C/X/V`, `F2`, `Delete` |
| 🔍 **Search** | `Ctrl/Cmd+K` filters the current folder; advanced search covers name, extension, category and size |
| 👯 **Duplicates** | Size, partial hash, then full SHA-256; you choose what to remove |
| 📊 **Storage analyzer** | Totals, category breakdown, largest files and folders, with cancellation |
| 🖥️ **Native integration** | Open with default app, reveal in file manager, drive and known-folder detection |

### Modern UI/UX & Installers

- 🌗 Light, dark and system themes, four accent palettes, adjustable glass opacity and density.
- ✨ Glassmorphism, Lucide icons, Framer Motion in the organizer, Zustand state.
- 📦 Windows x64 NSIS installer (per-user) and universal macOS DMG (macOS 11+).

## Try It in 60 Seconds

**Prerequisites:** Node.js (CI uses 24), Rust stable, and [Ollama](https://ollama.com/) for AI features. Windows also needs MSVC C++ Build Tools and the Windows SDK; macOS needs Xcode Command Line Tools. Downloads and the first compile take longer than 60 seconds.

```bash
git clone https://github.com/nethinduhansaka-dev/nova-file-explorer.git
cd nova-file-explorer

ollama pull qwen3:8b                  # 1. Pull the model
npm install && npm run tauri dev      # 2. Install and launch
```

```bash
npm run tauri build                   # 3. Build an installer for this OS
npm run test                          # 4. Frontend tests
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

Platform builds: `npm run build:windows` or `npm run build:macos`.

## Tech Stack & Project Architecture

Versions are those locked in `package-lock.json` and `Cargo.lock`.

| Layer | Technology |
|---|---|
| Desktop | Tauri 2.13.1, Rust edition 2024, tauri-build 2.8.1 |
| Frontend | React 19.3.1, TypeScript 6.0.3, Vite 5.4.21, Tailwind CSS 3.4.19 |
| Bridge | `@tauri-apps/api` 2.13.0, opener plugin 2.7.3, Tauri CLI 2.13.1 |
| UI | Framer Motion 12.43.0, Lucide React 1.92.0, Zustand 5.1.0, TanStack Virtual 3.15.0 |
| Backend | rusqlite 0.32.1, Tokio 1.54.2, reqwest 0.12.28, Serde 1.0.230, serde_json 1.0.157, thiserror 2.0.21 |
| Platform | sysinfo 0.33.1, dirs 6.0.0, trash 5.4.2, sha2 0.10.9, uuid 1.29.3 |
| Tests | Vitest 2.1.9, Testing Library React 16.3.3, jsdom 25.0.1 |

### Useful npm scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start the Vite frontend only |
| `npm run build` | Type-check and build the frontend |
| `npm run preview` | Preview the built frontend |
| `npm run test` | Run Vitest tests |
| `npm run tauri dev` | Launch the desktop app in development |
| `npm run tauri build` | Build the desktop app and installer |
| `npm run dev:windows` | Launch with the Windows window configuration |
| `npm run build:windows` | Build the Windows x64 NSIS installer |
| `npm run test:installer:windows` | Run the Windows installer smoke test |
| `npm run build:macos` | Build the universal macOS DMG |
| `npm run stage:windows` | Stage the latest Windows installer for release |
| `npm run stage:macos` | Stage the latest macOS installer for release |

### Source layout

```text
src/
├── App.tsx
├── components/
│   ├── common/                 # File icons
│   ├── glass/                  # Panels, cards, buttons, search, storage cards
│   ├── layout/                 # Title bar, navigation, sidebar, tabs, status, progress
│   ├── modals/                 # Folder picker and file-operation dialogs
│   └── organize/               # AI Workspace Reorganizer UI
├── pages/                      # Dashboard, browser, search, organize, duplicates,
│                               # storage analyzer, settings
├── services/tauriClient.ts     # Typed invoke/event client
├── store/                      # Explorer and theme Zustand stores
├── test/                       # Vitest / Testing Library tests
├── types/filesystem.ts         # Shared data contracts
└── utils/                      # Formatting and platform helpers

src-tauri/src/
├── commands/                   # Tauri commands, Ollama, AI reorganization
├── db/mod.rs                   # SQLite schema and persistence
├── fs/                         # Analyzer, browser, drives, duplicates,
│                               # known folders, operations, organizer, search
├── security/path_validator.rs  # Path and entry-name validation
├── windows/shell.rs            # Native open, reveal and properties
├── error.rs                    # Structured errors
├── lib.rs                      # Tauri setup and command registration
└── main.rs                     # Desktop entry point
```

## Roadmap

- [x] Windows and macOS desktop app with installer workflows
- [x] File browsing and operations
- [x] Local AI planning, chat and Reorganizer undo
- [x] Saved rules, duplicate detection and storage analysis
- [ ] Keep every plan entry when chatting about more than 40 files
- [ ] Extend undo and history to all organization moves
- [ ] Finish Favorites and Recent views (now in navigation, not yet full listings)
- [ ] Add network discovery and tags (now placeholders)
- [ ] Persistent indexed global search
- [ ] Configurable dashboard cards
- [ ] Reorganizer and AI Chat screenshots

## Contributing

Issues and pull requests are welcome. Keep changes focused, run the tests above, and run `npm run build` for frontend changes.

## License

**MIT placeholder, not yet a license grant.** The repository has no `LICENSE` file. Add one before distributing Nova Explorer.

<div align="center">

### Give Nova Explorer a ⭐ if it saved your Desktop!

</div>