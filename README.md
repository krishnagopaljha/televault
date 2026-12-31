 <div align="center">
  <img src="logo.png" alt="TeleVault Logo" width="96" />
  <h1>TeleVault</h1>
  <p><strong>Turn Telegram into your personal cloud storage drive.</strong></p>
  <p>Mount your Telegram cloud storage directly to Windows and access your files like a regular PC drive.</p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%20x64-0a0a0c?style=flat-square&logo=windows" alt="Windows x64" />
    <img src="https://img.shields.io/badge/Backend-Telegram%20Cloud-229ED9?style=flat-square&logo=telegram" alt="Telegram Cloud" />
    <img src="https://img.shields.io/badge/Protocol-MTProto-3b82f6?style=flat-square" alt="MTProto" />
    <img src="https://img.shields.io/badge/Large%20Files-Auto--Split-22c55e?style=flat-square" alt="Large File Support" />
  </p>
</div>

---

## Overview

**TeleVault** transforms Telegram into a personal cloud storage drive for Windows.

By connecting to Telegram through the MTProto protocol, TeleVault makes your private **Saved Messages** accessible as a virtual Windows drive (e.g., `T:\`). This allows you to upload, download, organize, and access your cloud-stored files directly through Windows File Explorer, just like a regular local drive.

Instead of managing files through Telegram's chat interface, TeleVault provides a familiar file-system experience while using Telegram as its underlying cloud storage infrastructure.

### Features

- **Telegram-Powered Cloud Storage:** Uses your Telegram Saved Messages as the cloud storage backend.
- **Virtual Windows Drive:** Mount your Telegram storage using any available drive letter (`D:`–`Z:`).
- **File Explorer Integration:** Manage files through Windows Explorer, editors, and terminal applications.
- **Automatic Synchronization:** Synchronizes files between the mounted drive and Telegram.
- **Large File Handling:** Automatically splits large files into smaller Telegram-compatible parts and reconstructs them during retrieval.
- **Background Operation:** Continues running in the system tray.
- **Auto-Mount on Startup:** Automatically reconnects and mounts the virtual drive when Windows starts.
- **Local Credential Storage:** Stores Telegram API credentials and session information locally.

**Telegram provides the cloud storage. TeleVault makes it accessible as a Windows drive.**

---

## How It Works

TeleVault acts as a bridge between Windows and Telegram's cloud infrastructure.

```text
       WINDOWS COMPUTER
       ┌───────────────────────┐
       │   Windows Explorer    │
       │                       │
       │      T:\ TeleVault    │
       └───────────┬───────────┘
                   │
                   ▼
       ┌───────────────────────┐
       │       TeleVault       │
       │                       │
       │    Virtual Drive      │
       │    Sync Engine        │
       │    File Management    │
       └───────────┬───────────┘
                   │
                   │ Telegram MTProto
                   ▼
       ┌───────────────────────┐
       │     Telegram Cloud    │
       │                       │
       │    Saved Messages     │
       │                       │
       └───────────────────────┘
```

1. Authenticate your Telegram account.
2. Establish a connection through Telegram MTProto.
3. Select an available Windows drive letter.
4. Mount Telegram storage as a virtual drive.
5. Manage files through Windows Explorer.
6. TeleVault handles cloud synchronization in the background.

---

## Setup Guide

### Step 1: Get Telegram API Credentials

1. Visit [my.telegram.org](https://my.telegram.org).
2. Sign in using your Telegram phone number.
3. Open **API development tools**.
4. Create an application by providing an App Title and Short Name.
5. Copy your `api_id` and `api_hash`.

Keep these credentials private.

### Step 2: Install / Run TeleVault

<details open>
<summary><strong>Option A — Standalone Executable (Recommended)</strong></summary>

No Node.js installation or additional development dependencies required.

1. Download `TeleVault.exe` from the repository's Releases section.
2. Double-click the executable to launch.
3. Proceed with Telegram authentication.

</details>

<details>
<summary><strong>Option B — Run or Build from Source</strong></summary>

**Prerequisite:** [Node.js](https://nodejs.org/) v18 or newer on Windows.

```powershell
# Clone the repository
git clone https://github.com/<your-username>/televault.git
cd televault

# Install dependencies
npm install

# Run in development mode
npm start

# Build standalone executable
npm run build:exe
```

**Build Output:**

The standalone executable is generated at:

`dist/TeleVault.exe`

The executable can be distributed to compatible Windows x64 systems without requiring a separate Node.js installation.

If PowerShell blocks `npm.ps1` because of execution policies, use:

```powershell
npm.cmd install
npm.cmd start
npm.cmd run build:exe
```

</details>

### Step 3: Authenticate Telegram

1. Launch TeleVault.
2. Enter your Telegram `API ID` and `API Hash`.
3. Enter your phone number with the country code.
4. Click **Continue**.
5. Enter the verification code received through Telegram.
6. Enter your two-step verification password if enabled.

### Step 4: Mount the Virtual Drive

1. Select an available drive letter, such as `T:`.
2. Click **Mount Drive**.
3. Open the mounted drive through TeleVault or Windows File Explorer.
4. Start accessing and managing your Telegram cloud files.

Optional settings:

- **Auto-Mount on Startup:** Automatically mounts the drive when Windows starts.
- **Run in Background:** Keeps TeleVault running in the system tray after closing the main window.

---

## Large File Handling

TeleVault includes automatic file splitting and reconstruction to handle files exceeding Telegram's individual upload-size restrictions.

### Upload Process

1. A file is added to the TeleVault drive.
2. The application checks its size.
3. Files exceeding the configured `1500 MB` threshold are divided into smaller parts.
4. Each part is uploaded separately to Telegram Saved Messages.
5. SHA-256 checksums and file-part indexing support file identification and integrity verification.

### Download Process

1. TeleVault identifies the indexed file parts.
2. Each part is downloaded in chunks.
3. The parts are reconstructed directly on disk.
4. The original file is restored with its original content.

The original file remains intact on the local computer. Splitting and reconstruction are handled internally.

---

## Privacy & Security

- **Direct Telegram Communication:** Communicates with Telegram through its MTProto infrastructure.
- **Local Credential Storage:** Stores API credentials and session information in `%APPDATA%\televault\config.json`.
- **No Secrets in Repository:** Sensitive configuration files are excluded through `.gitignore`.
- **No Separate Cloud Backend:** Telegram serves as the underlying cloud storage infrastructure.

### Security Considerations

- Keep your Telegram API credentials and session information private.
- Protect your Windows account and local configuration files.
- An authenticated session may provide access to your Telegram account.
- Maintain independent backups of important files.
- Telegram's account-level upload limits, service restrictions, and storage policies still apply.

---

## Project Structure

```text
TeleVault/
│
├── logo.png
├── package.json
│
└── src/
    ├── main.js
    ├── preload.js
    ├── config.js
    ├── telegramClient.js
    ├── syncEngine.js
    ├── webdavServer.js
    │
    └── renderer/
        └── Authorization & Drive Control UI
```

| File | Description |
|---|---|
| `main.js` | Electron main process, application lifecycle, system tray and drive mounting |
| `preload.js` | Secure IPC communication through contextBridge |
| `config.js` | Local configuration and index persistence |
| `telegramClient.js` | Telegram MTProto communication, uploads and downloads |
| `syncEngine.js` | File monitoring, synchronization queue and SHA-256 processing |
| `webdavServer.js` | Local WebDAV server for virtual drive integration |
| `renderer/` | Authentication and drive management interface |

---

## Technology Stack

| Technology | Purpose |
|---|---|
| Electron | Windows desktop application |
| Node.js | Application runtime |
| GramJS | Telegram MTProto client |
| Telegram API | Cloud storage communication |
| WebDAV | Virtual drive integration |
| Chokidar | File-system monitoring |
| SHA-256 | File integrity verification |
| Electron Builder | Windows executable packaging |

---

## Disclaimer

TeleVault is an independent third-party application and is not affiliated with, endorsed by, or officially associated with Telegram.

Telegram's storage infrastructure is used as the underlying cloud backend. Upload limits, account restrictions, availability, and applicable Telegram terms of service remain in effect.

TeleVault should not be considered a replacement for independent backups of critical data.

---

<div align="center">

**TeleVault**

*Your Telegram. Your Cloud. Your Drive.*

</div>
