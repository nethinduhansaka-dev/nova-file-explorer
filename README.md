<div align="center">

<!-- Replace with your logo: <img src="docs/assets/logo.png" width="120" alt="Nova Explorer logo" /> -->

# 🚀 Nova Explorer

### A modern desktop file explorer for a cleaner, faster, and more intuitive way to manage your files.

<br />

[![Release](https://img.shields.io/github/v/release/nethinduhansaka-dev/nova-file-explorer?style=for-the-badge&color=6C5CE7)](https://github.com/nethinduhansaka-dev/nova-file-explorer/releases)
[![License](https://img.shields.io/github/license/nethinduhansaka-dev/nova-file-explorer?style=for-the-badge&color=00B894)](LICENSE)
[![Stars](https://img.shields.io/github/stars/nethinduhansaka-dev/nova-file-explorer?style=for-the-badge&color=FDCB6E)](https://github.com/nethinduhansaka-dev/nova-file-explorer/stargazers)
[![Issues](https://img.shields.io/github/issues/nethinduhansaka-dev/nova-file-explorer?style=for-the-badge&color=FF7675)](https://github.com/nethinduhansaka-dev/nova-file-explorer/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-0984E3?style=for-the-badge)](#-contributing)

![Tauri](https://img.shields.io/badge/Tauri-24C8DB?style=flat-square&logo=tauri&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)

[**Download**](#-download) · [**Features**](#-features) · [**Development**](#-development-setup) · [**Contributing**](#-contributing) · [**Report a Bug**](https://github.com/YOUR_USERNAME/nova-explorer/issues)

</div>

---

## 📖 About

**Nova Explorer** is an open-source desktop application that rethinks how you browse and manage files. Built with a clean interface and a strong focus on usability, it makes everyday file management simpler, faster, and more enjoyable.

---

## ✨ Features

| | Feature | Description |
|---|---|---|
| 🎨 | **Modern Interface** | A clean, intuitive desktop experience. |
| 🖥️ | **Cross-Platform** | Designed for Windows and macOS. |
| ⚡ | **Fast Navigation** | Move through folders and files with ease. |
| 🔍 | **Quick Search** | Find files and folders conveniently. |
| 🌊 | **Smooth Animations** | Fluid transitions and interactions. |
| 🌗 | **Modern Themes** | A customizable visual experience. |
| 📦 | **Native Performance** | A lightweight native app powered by Tauri. |

> [!NOTE]
> Features may vary depending on the current development version.

---

## 📸 Screenshots

<div align="center">

<img src="docs/screenshots/main-window.png" alt="Nova Explorer main window" width="90%" />

<br /><br />

<table>
  <tr>
    <td align="center"><b>Dark Theme</b><br /><img src="docs/screenshots/dark-theme.png" alt="Nova Explorer dark theme" /></td>
    <td align="center"><b>Light Theme</b><br /><img src="docs/screenshots/light-theme.png" alt="Nova Explorer light theme" /></td>
  </tr>
</table>

</div>

---

## 📥 Download

Grab the latest installer from the [**Releases page**](https://github.com/nethinduhansaka-dev/nova-file-explorer/releases/latest).

| Platform | Architecture | Installer |
|---|---|---|
| 🪟 Windows | x64 | `.msi` / `.exe` |
| 🍎 macOS | Apple Silicon | `.dmg` |
| 🍎 macOS | Intel | `.dmg` |

<details>
<summary><b>🪟 Windows installation</b></summary>

<br />

1. Download the `.msi` or `.exe` installer from Releases.
2. Run the installer and follow the on-screen instructions.
3. Launch **Nova Explorer** from the Start menu.

</details>

<details>
<summary><b>🍎 macOS installation</b></summary>

<br />

1. Download the `.dmg` that matches your Mac (Apple Silicon or Intel).
2. Open the disk image and drag **Nova Explorer** into your Applications folder.
3. Launch the app from Applications.

> [!WARNING]
> If the app is not yet signed and notarized, macOS Gatekeeper may show a warning on first launch.

</details>

---

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| [React](https://react.dev/) | User interface |
| [Vite](https://vitejs.dev/) | Frontend development and bundling |
| [Tailwind CSS](https://tailwindcss.com/) | UI styling |
| [Tauri](https://tauri.app/) | Native desktop application framework |
| [JavaScript / TypeScript](https://www.typescriptlang.org/) | Application development |

---

## 💻 Development Setup

Want to explore the code or contribute? Get up and running in a few steps.

### Prerequisites

- [Node.js](https://nodejs.org/) and [npm](https://www.npmjs.com/)
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system

### Quick start

```bash
# 1. Clone the repository
git clone https://github.com/nethinduhansaka-dev/nova-file-explorer.git

# 2. Enter the project directory
cd nova-explorer

# 3. Install dependencies
npm install

# 4. Start the app in development mode
npm run tauri dev
```

---

## 🏗️ Building

Create a production build for your platform:

```bash
# Windows – MSI installer
npm run tauri build -- --bundles msi

# Windows – NSIS (.exe) installer
npm run tauri build -- --bundles nsis

# macOS – DMG installer
npm run tauri build -- --bundles dmg
```

> [!IMPORTANT]
> Installers must be built on their target platform: Windows installers on Windows, macOS installers on macOS. To produce both, use separate machines or a CI/CD workflow such as GitHub Actions.

---

## 📁 Project Structure

```text
nova-explorer/
├── src/              # Frontend source code
├── src-tauri/        # Tauri (Rust) application source
├── public/           # Static assets
├── package.json      # Project dependencies and scripts
├── vite.config.js    # Vite configuration
└── README.md         # Project documentation
```

<sub>The structure above is illustrative; adjust it to match the actual repository.</sub>

---

## 🤝 Contributing

Contributions of all kinds are welcome, from bug fixes to new ideas.

1. **Fork** the repository.
2. **Create** a feature branch: `git checkout -b feature/amazing-feature`
3. **Commit** your changes: `git commit -m "Add amazing feature"`
4. **Test** your changes thoroughly.
5. **Push** to your branch: `git push origin feature/amazing-feature`
6. **Open** a Pull Request.

---

## 🐛 Bug Reports & Feature Requests

Found a bug or have an idea? [Open an issue](https://github.com/nethinduhansaka-dev/nova-file-explorer/issues/new) and include:

- A clear description of the problem or idea
- Steps to reproduce (for bugs)
- Your operating system and version
- Screenshots or error messages, if applicable

---

## 📄 License

Distributed under the **MIT License**. See [`LICENSE`](LICENSE) for details.

<sub>If you choose a different license, update this section and the license badge at the top.</sub>

---

## ⭐ Support the Project

If Nova Explorer is useful to you:

- ⭐ **Star** the repository
- 🐞 **Report** bugs and suggest improvements
- 📣 **Share** the project with others
- 🛠️ **Contribute** to its development

<div align="center">

<br />

**Made with ❤️ for a better desktop experience.**

</div>