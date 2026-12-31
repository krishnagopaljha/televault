const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const EventEmitter = require('events');
const chokidar = require('chokidar');

class SyncEngine extends EventEmitter {
  constructor(configStore, telegramStorage) {
    super();
    this.configStore = configStore;
    this.tg = telegramStorage;
    this.watcher = null;
    this.queue = [];
    this.processing = false;
    this.running = false;
    this.suppressedPaths = new Set();
    this.index = this.configStore.loadIndex();
    this.activeTask = null;
  }

  log(message, level = 'info') {
    this.emit('log', {
      time: new Date().toLocaleTimeString(),
      level,
      message
    });
  }

  getDriveFolder() {
    const cfg = this.configStore.loadConfig();
    fs.mkdirSync(cfg.driveFolder, { recursive: true });
    return cfg.driveFolder;
  }

  shouldIgnore(filePath) {
    const base = path.basename(filePath);
    if (!base) return true;
    if (
      base.startsWith('~$') ||
      base.endsWith('.tmp') ||
      base.endsWith('.tele2fs_dl') ||
      base.endsWith('.crdownload') ||
      base.endsWith('.part') ||
      base.toLowerCase() === 'desktop.ini' ||
      base.toLowerCase() === 'thumbs.db'
    ) {
      return true;
    }
    return false;
  }

  toRelPath(fullPath) {
    const driveFolder = this.getDriveFolder();
    return path.relative(driveFolder, fullPath).replace(/\\/g, '/');
  }

  computeSha256(filePath) {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('error', reject);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
    });
  }

  startWatching() {
    this.stopWatching();
    const driveFolder = this.getDriveFolder();
    this.running = true;

    this.watcher = chokidar.watch(driveFolder, {
      ignoreInitial: false,
      persistent: true,
      awaitWriteFinish: {
        stabilityThreshold: 1200,
        pollInterval: 200
      }
    });

    this.watcher.on('add', (fullPath) => {
      if (!this.shouldIgnore(fullPath)) {
        this.enqueue({ type: 'upload', fullPath });
      }
    });

    this.watcher.on('change', (fullPath) => {
      if (!this.shouldIgnore(fullPath)) {
        this.enqueue({ type: 'upload', fullPath });
      }
    });

    this.watcher.on('unlink', (fullPath) => {
      if (!this.shouldIgnore(fullPath)) {
        this.enqueue({ type: 'delete', fullPath });
      }
    });

    this.watcher.on('error', (err) => {
      this.log(`Folder watcher error: ${err.message}`, 'error');
    });

    this.log(`Watching cloud drive folder: ${driveFolder}`);
    this.emitState();
  }

  stopWatching() {
    this.running = false;
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch (_) {}
      this.watcher = null;
    }
    this.emitState();
  }

  enqueue(task) {
    const relPath = this.toRelPath(task.fullPath);
    if (!relPath || relPath.startsWith('..')) return;
    if (this.suppressedPaths.has(relPath)) return;

    // Deduplicate pending identical tasks
    const exists = this.queue.some(
      (t) => t.type === task.type && this.toRelPath(t.fullPath) === relPath
    );
    if (!exists) {
      this.queue.push(task);
      this.emitState();
      this._processQueue();
    }
  }

  async _processQueue() {
    if (this.processing) return;
    this.processing = true;

    try {
      while (this.queue.length > 0) {
        if (!this.tg.isConnected()) {
          // Wait briefly or pause until connected
          break;
        }
        const task = this.queue.shift();
        const relPath = this.toRelPath(task.fullPath);
        this.activeTask = { type: task.type, relPath, progress: 0 };
        this.emitState();

        try {
          if (task.type === 'upload') {
            await this._handleUpload(task.fullPath, relPath);
          } else if (task.type === 'delete') {
            await this._handleDelete(relPath);
          } else if (task.type === 'download') {
            await this._handleDownload(task.entry, task.fullPath, relPath);
          }
        } catch (err) {
          this.log(`Failed ${task.type} for "${relPath}": ${err.message}`, 'error');
        }

        this.activeTask = null;
        this.emitState();
      }
    } finally {
      this.processing = false;
      this.activeTask = null;
      this.emitState();
    }
  }

  async _handleUpload(fullPath, relPath) {
    if (!fs.existsSync(fullPath)) return;
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) return;

    const sha256 = await this.computeSha256(fullPath);
    const existing = this.index.files[relPath];
    if (existing && existing.sha256 === sha256 && existing.size === stat.size) {
      // Already synced identically
      return;
    }

    const cfg = this.configStore.loadConfig();
    const safeMB = Math.min(1900, Math.max(10, Number(cfg.chunkSizeMB || 1500)));
    const chunkSizeBytes = safeMB * 1024 * 1024;

    this.log(`Uploading "${relPath}" (${this.formatBytes(stat.size)}) to Telegram...`);
    const chunks = await this.tg.uploadFile(
      fullPath,
      relPath,
      sha256,
      chunkSizeBytes,
      cfg.targetChat,
      (progress) => {
        if (this.activeTask) {
          this.activeTask.progress = Math.round(progress * 100);
          this.emitState();
        }
      }
    );

    this.index.files[relPath] = {
      relPath,
      size: stat.size,
      sha256,
      mtimeMs: stat.mtimeMs,
      uploadedAt: new Date().toISOString(),
      chunks
    };
    this.configStore.saveIndex(this.index);
    this.log(`Synced "${relPath}" to Telegram (${chunks.length} part${chunks.length > 1 ? 's' : ''}).`, 'success');
    this.emit('indexUpdated', this.getFilesList());
  }

  async _handleDelete(relPath) {
    const existing = this.index.files[relPath];
    if (!existing) return;

    const cfg = this.configStore.loadConfig();
    if (!cfg.syncDeletes) {
      this.log(`"${relPath}" removed locally (kept in Telegram cloud index).`);
      this.emit('indexUpdated', this.getFilesList());
      return;
    }

    const msgIds = (existing.chunks || []).map((c) => c.messageId).filter(Boolean);
    if (msgIds.length > 0) {
      await this.tg.deleteMessages(msgIds, cfg.targetChat);
    }
    delete this.index.files[relPath];
    this.configStore.saveIndex(this.index);
    this.log(`Deleted "${relPath}" from Telegram cloud.`, 'info');
    this.emit('indexUpdated', this.getFilesList());
  }

  async _handleDownload(entry, fullPath, relPath) {
    const cfg = this.configStore.loadConfig();
    this.suppressedPaths.add(relPath);
    try {
      this.log(`Downloading "${relPath}" (${this.formatBytes(entry.size)}) from Telegram...`);
      await this.tg.downloadFile(entry, fullPath, cfg.targetChat, (progress) => {
        if (this.activeTask) {
          this.activeTask.progress = Math.round(progress * 100);
          this.emitState();
        }
      });
      this.log(`Downloaded "${relPath}" to local drive folder.`, 'success');
      this.emit('indexUpdated', this.getFilesList());
    } finally {
      setTimeout(() => this.suppressedPaths.delete(relPath), 2500);
    }
  }

  async scanAndSyncLocal() {
    const driveFolder = this.getDriveFolder();
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile() && !this.shouldIgnore(full)) {
          this.enqueue({ type: 'upload', fullPath: full });
        }
      }
    };
    walk(driveFolder);
  }

  async pullMissingFromTelegram() {
    if (!this.tg.isConnected()) throw new Error('Not connected to Telegram.');
    const driveFolder = this.getDriveFolder();
    let count = 0;

    for (const [relPath, entry] of Object.entries(this.index.files)) {
      const fullPath = path.join(driveFolder, ...relPath.split('/'));
      if (!fs.existsSync(fullPath)) {
        this.enqueue({ type: 'download', fullPath, entry });
        count++;
      }
    }

    this.log(count > 0 ? `Queued ${count} file(s) to download from Telegram.` : 'All indexed files are already present locally.');
    return count;
  }

  async downloadSingleFile(relPath) {
    if (!this.tg.isConnected()) throw new Error('Not connected to Telegram.');
    const entry = this.index.files[relPath];
    if (!entry) throw new Error(`File "${relPath}" not found in vault index.`);
    const driveFolder = this.getDriveFolder();
    const fullPath = path.join(driveFolder, ...relPath.split('/'));
    this.enqueue({ type: 'download', fullPath, entry });
    return true;
  }

  async deleteFileFromVault(relPath) {
    if (!this.tg.isConnected()) throw new Error('Not connected to Telegram.');
    const entry = this.index.files[relPath];
    const cfg = this.configStore.loadConfig();
    if (entry) {
      const msgIds = (entry.chunks || []).map((c) => c.messageId).filter(Boolean);
      if (msgIds.length > 0) {
        await this.tg.deleteMessages(msgIds, cfg.targetChat);
      }
      delete this.index.files[relPath];
      this.configStore.saveIndex(this.index);
    }
    const driveFolder = this.getDriveFolder();
    const fullPath = path.join(driveFolder, ...relPath.split('/'));
    this.suppressedPaths.add(relPath);
    try {
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    } finally {
      setTimeout(() => this.suppressedPaths.delete(relPath), 2000);
    }
    this.log(`Removed "${relPath}" from TeleVault.`);
    this.emit('indexUpdated', this.getFilesList());
    this.emitState();
    return true;
  }

  importExternalFiles(filePaths) {
    const driveFolder = this.getDriveFolder();
    let copied = 0;
    for (const src of filePaths || []) {
      if (!src || !fs.existsSync(src)) continue;
      const stat = fs.statSync(src);
      if (stat.isFile()) {
        const dest = path.join(driveFolder, path.basename(src));
        fs.copyFileSync(src, dest);
        copied++;
      }
    }
    if (copied > 0) {
      this.log(`Added ${copied} file(s) to Vault folder.`);
    }
    return copied;
  }

  async backupIndex() {
    if (!this.tg.isConnected()) throw new Error('Not connected to Telegram.');
    const cfg = this.configStore.loadConfig();
    const msgId = await this.tg.backupIndexToTelegram(this.index, cfg.targetChat);
    this.log(`Backed up cloud index (${Object.keys(this.index.files).length} files) to Telegram (msg #${msgId}).`, 'success');
    return msgId;
  }

  async restoreIndex() {
    if (!this.tg.isConnected()) throw new Error('Not connected to Telegram.');
    const cfg = this.configStore.loadConfig();
    const restored = await this.tg.restoreIndexFromTelegram(cfg.targetChat);
    if (!restored) {
      throw new Error('No #tele2fs_index backup found in this Telegram chat.');
    }
    this.index = {
      version: 1,
      updatedAt: new Date().toISOString(),
      files: { ...restored.files, ...this.index.files }
    };
    this.configStore.saveIndex(this.index);
    this.log(`Restored ${Object.keys(restored.files).length} file record(s) from Telegram index.`, 'success');
    this.emit('indexUpdated', this.getFilesList());
    return Object.keys(restored.files).length;
  }

  getFilesList() {
    const driveFolder = this.getDriveFolder();
    return Object.values(this.index.files)
      .map((entry) => {
        const localPath = path.join(driveFolder, ...entry.relPath.split('/'));
        return {
          ...entry,
          localExists: fs.existsSync(localPath)
        };
      })
      .sort((a, b) => a.relPath.localeCompare(b.relPath));
  }

  getStats() {
    const files = Object.values(this.index.files);
    const totalBytes = files.reduce((acc, f) => acc + (f.size || 0), 0);
    return {
      fileCount: files.length,
      totalBytes,
      totalFormatted: this.formatBytes(totalBytes)
    };
  }

  emitState() {
    this.emit('state', {
      watching: this.running,
      queueLength: this.queue.length,
      activeTask: this.activeTask,
      stats: this.getStats()
    });
  }

  formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
  }
}

module.exports = { SyncEngine };
