<div align="center">
  <img src="logo.png" alt="TeleVault Logo" width="84" />
  <h1>TeleVault</h1>
  <p><strong>Mount your Telegram Saved Messages as a native Windows PC drive.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%20x64-0a0a0c?style=flat-square&logo=windows" alt="Windows x64" />
    <img src="https://img.shields.io/badge/Protocol-Telegram%20MTProto-3b82f6?style=flat-square&logo=telegram" alt="Telegram MTProto" />
    <img src="https://img.shields.io/badge/File%20Limit-Unlimited%20(Auto--Split)-22c55e?style=flat-square" alt="Auto-Split >2GB" />
  </p>
</div>

---

## Overview

**TeleVault** is a lightweight, minimalist Windows desktop utility with one job: **authorize your Telegram account** and **mount a local PC drive letter** (e.g. `T:\`) backed by your private Telegram **Saved Messages**.

- **Native PC Drive:** Pick any free drive letter (`D:`–`Z:`) and use it directly in Windows Explorer, any editor, or terminal.
- **Large File Auto-Splitting (>2 GB):** Files stay **100% whole** on your PC, while files larger than 1.5 GB are automatically split into Telegram-safe parts on upload and streamed back together on download.
- **Background Sync & Startup:** Closing the window minimizes TeleVault to the system tray so syncing continues silently, with optional **Auto-Mount on Startup**.
- **Local-Only Credentials:** Your Telegram `api_id`, `api_hash`, and session string are stored strictly on your own machine in `%APPDATA%\televault\config.json`—never in the repository.

---

## Setup Guide

### Step 1: Get Your Telegram API Credentials
1. Visit **[my.telegram.org](https://my.telegram.org)** and sign in with your Telegram phone number.
2. Click **API development tools**.
3. Fill in any App title and Short name (e.g. `TeleVault`) and click **Create application**.
4. Copy your **App `api_id`** and **App `api_hash`**.

---

### Step 2: Install / Run TeleVault

<details open>
<summary><strong>Option A — Using the Standalone <code>TeleVault.exe</code> (Recommended)</strong></summary>

No Node.js or extra dependencies required:
1. Download `TeleVault.exe` (from Releases or `dist/TeleVault.exe`).
2. Double-click `TeleVault.exe` to launch.

</details>

<details>
<summary><strong>Option B — Run or Build <code>TeleVault.exe</code> from Source</strong></summary>

**Prerequisites:** [Node.js](https://nodejs.org/) (v18 or newer) on Windows.

```powershell
# 1. Clone the repository
git clone https://github.com/<your-username>/televault.git
cd televault

# 2. Install dependencies
npm install

# 3. (Optional) Run the app directly in development mode
npm start

# 4. Build the standalone portable executable
npm run build:exe
```

**Build Output:**
- `npm run build:exe` packages everything into a single standalone executable at **`dist/TeleVault.exe`** and automatically cleans up all temporary build files (`dist/win-unpacked`, `dist/.icon-ico`, etc.).
- You can share `dist/TeleVault.exe` on any Windows x64 PC—recipients do not need Node.js or any source files.

> **PowerShell tip:** If Windows blocks `npm.ps1` due to execution policy, use `npm.cmd install` and `npm.cmd run build:exe`.

</details>

---

### Step 3: Authorize & Mount Your PC Drive
1. On first launch, enter your **API ID**, **API Hash**, and **Phone Number** (with country code, e.g. `+1 555 010 9999`), then click **Continue**.
2. Enter the verification code sent to your Telegram app (and your 2FA password if enabled).
3. Select any available drive letter (e.g. `T:`) and click **Mount Drive**.
4. Click **Open** (or open **This PC** in Windows Explorer) — your new drive is ready! Any file you save or copy into it automatically syncs to your Telegram **Saved Messages**.
5. *(Optional)* Enable **Auto-Mount on Startup** and **Run in Background** so your drive stays mounted and synced even when the window is closed or after rebooting.

---

<details>
<summary><strong>How Large File Splitting (&gt;2 GB) Works</strong></summary>

- Telegram limits individual document uploads to **2 GB** (4 GB for Telegram Premium).
- TeleVault keeps the full, intact file inside your local Vault folder / mounted drive (`T:\`).
- When syncing to Telegram, files larger than `1500 MB` are sliced into `.part1ofN`, `.part2ofN`, ... documents and indexed with SHA-256 checksums.
- When restoring/downloading, TeleVault streams each part in 512 KB chunks directly to disk and reassembles the exact original file.

</details>

<details>
<summary><strong>Project Structure</strong></summary>

```text
├── logo.png                  # Application & .exe icon
├── package.json              # Scripts (start, build:exe) & electron-builder config
└── src/
    ├── main.js               # Electron main process, tray, single-instance lock, drive mount
    ├── preload.js            # Secure contextBridge IPC API
    ├── config.js             # Local %APPDATA% config & index persistence
    ├── telegramClient.js     # GramJS MTProto client, chunked upload & streamed download
    ├── syncEngine.js         # Chokidar folder watcher & SHA-256 sync queue
    ├── webdavServer.js       # Built-in local WebDAV server (127.0.0.1:4848)
    └── renderer/             # Minimalist Authorization & Drive Control UI
```

</details>

---

## Privacy & Security

- **No telemetry, no external servers:** TeleVault communicates directly with Telegram's official MTProto servers.
- **No secrets in repo:** `.gitignore` excludes `config.json`, `index.json`, `.env`, `node_modules/`, and `dist/`.
- **Terms of Service reminder:** Telegram is not intended as a primary backup service for critical data—always keep local copies of irreplaceable files.
