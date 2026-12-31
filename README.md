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

## What is TeleVault?

I built **TeleVault** to solve a simple problem: cloud storage is useful, but maintaining multiple storage subscriptions just to store and access personal files can be unnecessary.

TeleVault turns your existing Telegram account into a personal cloud storage solution by connecting Telegram's cloud infrastructure directly to your Windows computer.

Once connected, TeleVault mounts your Telegram **Saved Messages** as a virtual drive (for example, `T:\`) that appears in Windows File Explorer.

Instead of manually opening Telegram, uploading documents, downloading files, and managing everything through chat, you can interact with your Telegram storage just like a normal computer drive.

Simply copy files into the mounted drive, and TeleVault handles the synchronization with Telegram in the background.

### What can you do with it?

- **Use Telegram as Cloud Storage:** Repurpose your Telegram Saved Messages as your personal cloud storage backend.
- **Mount a Virtual Drive:** Connect your Telegram storage to Windows using any available drive letter (`D:`–`Z:`).
- **Manage Files Normally:** Copy, move, organize, and access files through Windows File Explorer.
- **Automatic Synchronization:** Files placed in the mounted drive are synchronized with your Telegram account.
- **Large File Support:** Automatically split large files into smaller parts for Telegram upload and reconstruct them during retrieval.
- **Background Operation:** Keep TeleVault running quietly in the Windows system tray.
- **Automatic Drive Mounting:** Optionally reconnect and mount your drive when Windows starts.
- **Local Credential Management:** Keep your Telegram authentication credentials and session information on your own computer.

**The concept is simple: Telegram provides the cloud storage, while TeleVault provides the drive interface.**

---

## How It Works

TeleVault acts as a bridge between your Windows computer and Telegram's cloud infrastructure.

<pre>
       YOUR WINDOWS COMPUTER
       ┌──────────────────────────┐
       │                          │
       │     Windows Explorer     │
       │                          │
       │       T:\ TeleVault      │
       │                          │
       └────────────┬─────────────┘
                    │
                    │ File Operations
                    ▼
       ┌──────────────────────────┐
       │                          │
       │        TeleVault         │
       │                          │
       │   Virtual Drive Layer    │
       │   Sync Engine            │
       │   File Management        │
       │                          │
       └────────────┬─────────────┘
                    │
                    │ Telegram MTProto
                    ▼
       ┌──────────────────────────┐
       │                          │
       │      Telegram Cloud      │
       │                          │
       │      Saved Messages      │
       │                          │
       │    Your Cloud Storage    │
       │                          │
       └──────────────────────────┘
</pre>

1. Connect your Telegram account using your API credentials.
2. TeleVault authenticates your account through Telegram MTProto.
3. Select a drive letter and mount your Telegram storage.
4. Access the drive through Windows Explorer.
5. Add or manage files as you normally would.
6. TeleVault handles communication and synchronization with Telegram in the background.

---

## Installation & Setup

### Step 1: Get Telegram API Credentials

TeleVault uses Telegram's official API to communicate with your account.

1. Visit [my.telegram.org](https://my.telegram.org).
2. Sign in using your Telegram phone number.
3. Open **API development tools**.
4. Create an application by providing an App Title and Short Name.
5. Copy your generated `api_id` and `api_hash`.

Keep these credentials private.

### Step 2: Install TeleVault

<details open>
<summary><strong>Option A — Download the Standalone Application (Recommended)</strong></summary>

No Node.js installation or additional development dependencies are required.

1. Download `TeleVault.exe` from the repository's Releases section.
2. Run the executable.
3. Launch TeleVault and proceed with Telegram authentication.

</details>

<details>
<summary><strong>Option B — Run or Build from Source</strong></summary>

**Prerequisite:** Windows x64 and [Node.js](https://nodejs.org/) v18 or newer.

```powershell
# Clone the repository
git clone https://github.com/<your-username>/televault.git

# Navigate into the project
cd televault

# Install dependencies
npm install

# Run TeleVault
npm start

# Build standalone executable
npm run build:exe
```

**Build Output:**

The standalone executable will be generated at:

`dist/TeleVault.exe`

The resulting application can run on compatible Windows x64 systems without requiring a separate Node.js installation.

If PowerShell blocks `npm.ps1` because of execution policies, use:

```powershell
npm.cmd install
npm.cmd start
npm.cmd run build:exe
```

</details>

### Step 3: Connect Telegram

1. Launch TeleVault.
2. Enter your Telegram `API ID`.
3. Enter your Telegram `API Hash`.
4. Provide your phone number with the appropriate country code.
5. Click **Continue**.
6. Enter the verification code received through Telegram.
7. Enter your two-step verification password if requested.

Once authenticated, TeleVault establishes a connection to your Telegram account.

### Step 4: Mount Your Cloud Drive

1. Select an available Windows drive letter, such as `T:`.
2. Click **Mount Drive**.
3. Open the mounted drive using the application or Windows File Explorer.
4. Start managing your Telegram cloud files directly from your computer.

You can optionally enable:

- **Auto-Mount on Startup:** Automatically mount the drive when Windows starts.
- **Run in Background:** Keep TeleVault active in the system tray after closing its main window.

---

## Large File Handling

One of the features I implemented in TeleVault is automatic large-file handling.

Telegram has individual file-upload size restrictions, so TeleVault handles larger files by splitting them into smaller upload-compatible parts.

### How it works

1. A large file is added to the TeleVault drive.
2. TeleVault checks its file size.
3. Files exceeding the configured `1500 MB` threshold are divided into smaller parts.
4. Each part is uploaded separately to Telegram Saved Messages.
5. SHA-256 checksums and file-part indexing are maintained to support file identification and integrity checks.
6. When retrieving the file, TeleVault downloads the individual parts and reconstructs the original file.

**The important part:** The original file remains intact on your computer. Splitting is handled internally during cloud synchronization.

---

## Privacy & Security

TeleVault is designed to communicate directly with Telegram rather than relying on a separate third-party cloud storage server.

- **Direct Telegram Connection:** Uses Telegram's MTProto protocol for account communication.
- **Local Credential Storage:** API credentials and session information are stored locally in `%APPDATA%\televault\config.json`.
- **No Credentials in Repository:** Sensitive configuration files are excluded through `.gitignore`.
- **No Additional Cloud Backend:** Telegram acts as the underlying storage infrastructure.

### Important Security Notes

- Keep your Telegram API credentials and session information private.
- Anyone with access to your authenticated session may be able to access your Telegram account.
- Protect your Windows user account and local application configuration.
- Keep independent backups of important files. TeleVault should not be treated as the only backup of irreplaceable data.
- Telegram storage and upload restrictions still apply. Auto-splitting does not eliminate Telegram's account-level or service limitations.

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

| Component | Responsibility |
|---|---|
| `main.js` | Electron main process, application lifecycle, system tray and drive mounting |
| `preload.js` | Secure IPC communication through contextBridge |
| `config.js` | Local configuration and index persistence |
| `telegramClient.js` | Telegram MTProto communication, uploads and downloads |
| `syncEngine.js` | File monitoring, synchronization queue and SHA-256 processing |
| `webdavServer.js` | Local WebDAV server for virtual drive integration |
| `renderer/` | Application interface and authentication controls |

---

## Technology Stack

| Technology | Purpose |
|---|---|
| Electron | Windows desktop application |
| Node.js | Application runtime |
| GramJS | Telegram MTProto client |
| Telegram API | Cloud storage communication |
| WebDAV | Local virtual drive integration |
| Chokidar | File-system monitoring |
| SHA-256 | File integrity and identification |
| Electron Builder | Standalone Windows executable packaging |

---

## Project Philosophy

I wanted to build something practical using infrastructure that already exists.

Most people use Telegram to communicate, exchange documents, and save files. TeleVault takes that existing functionality a step further by making Telegram storage accessible directly from the operating system.

Rather than building another cloud storage platform with its own servers, infrastructure, and subscription model, I built a bridge that connects Telegram's cloud storage to the Windows file system.

**No separate cloud storage subscription. No complicated file management. Just Telegram working as your personal cloud drive.**

---

<div align="center">

### TeleVault

**Your Telegram. Your Cloud. Your Drive.**

Built with Electron, Node.js and Telegram MTProto.

</div>
