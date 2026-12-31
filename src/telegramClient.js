const fs = require('fs');
const path = require('path');
const os = require('os');
const { TelegramClient, Api } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { CustomFile } = require('telegram/client/uploads');

class TelegramStorage {
  constructor(logger) {
    this.client = null;
    this.connected = false;
    this.user = null;
    this.log = logger || (() => {});
    this._pendingCodeResolver = null;
    this._pendingPasswordResolver = null;
    this._pendingAuthReject = null;
  }

  isConnected() {
    return this.connected && this.client !== null;
  }

  async connectWithSession(apiId, apiHash, sessionString) {
    if (!apiId || !apiHash || !sessionString) {
      throw new Error('Missing API ID, API Hash, or saved session.');
    }
    await this.disconnect();
    const session = new StringSession(sessionString);
    this.client = new TelegramClient(session, Number(apiId), apiHash.trim(), {
      connectionRetries: 5,
      useWSS: false
    });
    await this.client.connect();
    const authorized = await this.client.checkAuthorization();
    if (!authorized) {
      await this.disconnect();
      throw new Error('Saved Telegram session expired. Please sign in again.');
    }
    this.user = await this.client.getMe();
    this.connected = true;
    this.log(`Connected to Telegram as ${this.formatUser(this.user)}`);
    return {
      user: this.formatUserObject(this.user),
      sessionString: this.client.session.save()
    };
  }

  async startInteractiveAuth({ apiId, apiHash, phoneNumber, onNeedCode, onNeedPassword }) {
    await this.disconnect();
    const session = new StringSession('');
    this.client = new TelegramClient(session, Number(apiId), apiHash.trim(), {
      connectionRetries: 5,
      useWSS: false
    });

    await this.client.start({
      phoneNumber: async () => phoneNumber.trim(),
      phoneCode: async () => {
        if (onNeedCode) onNeedCode();
        return new Promise((resolve, reject) => {
          this._pendingCodeResolver = resolve;
          this._pendingAuthReject = reject;
        });
      },
      password: async () => {
        if (onNeedPassword) onNeedPassword();
        return new Promise((resolve, reject) => {
          this._pendingPasswordResolver = resolve;
          this._pendingAuthReject = reject;
        });
      },
      onError: (err) => {
        this.log(`Telegram auth error: ${err.message}`, 'error');
      }
    });

    this.user = await this.client.getMe();
    this.connected = true;
    const savedSession = this.client.session.save();
    this.log(`Signed in to Telegram as ${this.formatUser(this.user)}`);
    return {
      user: this.formatUserObject(this.user),
      sessionString: savedSession
    };
  }

  submitCode(code) {
    if (this._pendingCodeResolver) {
      const resolve = this._pendingCodeResolver;
      this._pendingCodeResolver = null;
      resolve(String(code).trim());
      return true;
    }
    return false;
  }

  submitPassword(password) {
    if (this._pendingPasswordResolver) {
      const resolve = this._pendingPasswordResolver;
      this._pendingPasswordResolver = null;
      resolve(String(password));
      return true;
    }
    return false;
  }

  cancelAuth() {
    if (this._pendingAuthReject) {
      this._pendingAuthReject(new Error('Authentication cancelled by user.'));
      this._pendingAuthReject = null;
      this._pendingCodeResolver = null;
      this._pendingPasswordResolver = null;
    }
  }

  async disconnect() {
    this.connected = false;
    this.user = null;
    if (this.client) {
      try {
        await this.client.disconnect();
      } catch (_) {}
      this.client = null;
    }
  }

  formatUser(u) {
    if (!u) return 'Unknown';
    const name = [u.firstName, u.lastName].filter(Boolean).join(' ');
    return u.username ? `${name} (@${u.username})` : name || String(u.id);
  }

  formatUserObject(u) {
    return {
      id: String(u.id),
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Telegram User',
      username: u.username || ''
    };
  }

  async listTargetChats() {
    if (!this.isConnected()) throw new Error('Not connected to Telegram.');
    const dialogs = await this.client.getDialogs({ limit: 50 });
    const chats = [
      { id: 'me', title: 'Saved Messages (Private)', type: 'saved' }
    ];
    for (const d of dialogs) {
      if (d.isChannel || d.isGroup) {
        const idStr = String(d.id);
        if (idStr !== String(this.user?.id)) {
          chats.push({
            id: idStr,
            title: d.title || `Chat ${idStr}`,
            type: d.isChannel ? 'channel' : 'group'
          });
        }
      }
    }
    return chats;
  }

  async resolveTarget(targetChat) {
    if (!targetChat || targetChat === 'me') return 'me';
    const numeric = Number(targetChat);
    return Number.isNaN(numeric) ? targetChat : numeric;
  }

  async uploadFile(localPath, relPath, sha256, chunkSizeBytes, targetChat, onProgress) {
    if (!this.isConnected()) throw new Error('Not connected to Telegram.');
    const stat = fs.statSync(localPath);
    const totalSize = stat.size;
    const entity = await this.resolveTarget(targetChat);
    const baseName = path.basename(relPath);

    // Handle 0-byte files by storing a small metadata marker message
    if (totalSize === 0) {
      const msg = await this.client.sendMessage(entity, {
        message: `[TELEVAULT] empty=1 path=${relPath} size=0 sha256=${sha256}`
      });
      if (onProgress) onProgress(1);
      return [{ messageId: msg.id, part: 1, totalParts: 1, size: 0 }];
    }

    const totalParts = Math.max(1, Math.ceil(totalSize / chunkSizeBytes));
    if (totalParts > 1) {
      this.log(`File "${relPath}" exceeds Telegram limit; keeping whole locally and splitting into ${totalParts} parts on Telegram.`);
    }
    const chunks = [];
    let uploadedBytesTotal = 0;

    for (let part = 0; part < totalParts; part++) {
      const start = part * chunkSizeBytes;
      const end = Math.min(start + chunkSizeBytes, totalSize);
      const partSize = end - start;
      const partName = totalParts === 1 ? baseName : `${baseName}.part${part + 1}of${totalParts}`;

      let uploadSourcePath = localPath;
      let tempChunkPath = null;

      if (totalParts > 1) {
        tempChunkPath = path.join(
          os.tmpdir(),
          `tele2fs_${Date.now()}_${part}_${Math.random().toString(36).slice(2)}.bin`
        );
        await this._sliceFile(localPath, tempChunkPath, start, end);
        uploadSourcePath = tempChunkPath;
      }

      try {
        const customFile = new CustomFile(partName, partSize, uploadSourcePath);
        const caption = `[TELEVAULT] path=${relPath} part=${part + 1}/${totalParts} size=${partSize} total=${totalSize} sha256=${sha256}`;

        const msg = await this.client.sendFile(entity, {
          file: customFile,
          forceDocument: true,
          caption,
          workers: 4,
          progressCallback: (progress) => {
            if (onProgress) {
              const overall = (uploadedBytesTotal + progress * partSize) / totalSize;
              onProgress(Math.min(1, Math.max(0, overall)));
            }
          }
        });

        chunks.push({
          messageId: msg.id,
          part: part + 1,
          totalParts,
          size: partSize
        });
        uploadedBytesTotal += partSize;
      } finally {
        if (tempChunkPath && fs.existsSync(tempChunkPath)) {
          try {
            fs.unlinkSync(tempChunkPath);
          } catch (_) {}
        }
      }
    }

    if (onProgress) onProgress(1);
    return chunks;
  }

  _sliceFile(src, dest, start, end) {
    return new Promise((resolve, reject) => {
      const readStream = fs.createReadStream(src, { start, end: end - 1 });
      const writeStream = fs.createWriteStream(dest);
      readStream.on('error', reject);
      writeStream.on('error', reject);
      writeStream.on('finish', resolve);
      readStream.pipe(writeStream);
    });
  }

  async downloadFile(entry, destPath, targetChat, onProgress) {
    if (!this.isConnected()) throw new Error('Not connected to Telegram.');
    fs.mkdirSync(path.dirname(destPath), { recursive: true });

    if (entry.size === 0) {
      fs.writeFileSync(destPath, Buffer.alloc(0));
      if (onProgress) onProgress(1);
      return;
    }

    const entity = await this.resolveTarget(targetChat);
    const chunks = [...(entry.chunks || [])].sort((a, b) => a.part - b.part);
    if (chunks.length === 0) {
      throw new Error(`No Telegram chunks recorded for ${entry.relPath}`);
    }

    const tempOut = `${destPath}.tele2fs_dl`;
    const writeStream = fs.createWriteStream(tempOut);
    let downloadedTotal = 0;

    try {
      for (const chunk of chunks) {
        const msgs = await this.client.getMessages(entity, { ids: [chunk.messageId] });
        const msg = msgs && msgs[0];
        if (!msg || !msg.media) {
          throw new Error(`Telegram message ${chunk.messageId} missing or has no media.`);
        }

        let chunkReceived = 0;
        for await (const buf of this.client.iterDownload({
          file: msg.media,
          requestSize: 512 * 1024
        })) {
          await new Promise((resolve, reject) => {
            if (!writeStream.write(buf)) {
              writeStream.once('drain', resolve);
              writeStream.once('error', reject);
            } else {
              resolve();
            }
          });
          chunkReceived += buf.length;
          if (onProgress && entry.size > 0) {
            const frac = (downloadedTotal + chunkReceived) / entry.size;
            onProgress(Math.min(1, Math.max(0, frac)));
          }
        }
        downloadedTotal += chunk.size || chunkReceived;
      }

      await new Promise((resolve) => writeStream.end(resolve));
      fs.renameSync(tempOut, destPath);
      if (onProgress) onProgress(1);
    } catch (err) {
      writeStream.destroy();
      if (fs.existsSync(tempOut)) {
        try { fs.unlinkSync(tempOut); } catch (_) {}
      }
      throw err;
    }
  }

  async deleteMessages(messageIds, targetChat) {
    if (!this.isConnected() || !messageIds || messageIds.length === 0) return;
    const entity = await this.resolveTarget(targetChat);
    await this.client.deleteMessages(entity, messageIds, { revoke: true });
  }

  async backupIndexToTelegram(indexData, targetChat) {
    if (!this.isConnected()) throw new Error('Not connected to Telegram.');
    const entity = await this.resolveTarget(targetChat);
    const jsonBuf = Buffer.from(JSON.stringify(indexData, null, 2), 'utf8');
    const tmpFile = path.join(os.tmpdir(), `televault-index-${Date.now()}.json`);
    fs.writeFileSync(tmpFile, jsonBuf);
    try {
      const customFile = new CustomFile('televault-index.json', jsonBuf.length, tmpFile);
      const msg = await this.client.sendFile(entity, {
        file: customFile,
        forceDocument: true,
        caption: `#televault_index updated=${new Date().toISOString()} files=${Object.keys(indexData.files || {}).length}`
      });
      return msg.id;
    } finally {
      if (fs.existsSync(tmpFile)) {
        try { fs.unlinkSync(tmpFile); } catch (_) {}
      }
    }
  }

  async restoreIndexFromTelegram(targetChat) {
    if (!this.isConnected()) throw new Error('Not connected to Telegram.');
    const entity = await this.resolveTarget(targetChat);
    let msgs = await this.client.getMessages(entity, {
      search: '#televault_index',
      limit: 5
    });
    if (!msgs || msgs.length === 0) {
      msgs = await this.client.getMessages(entity, {
        search: '#tele2fs_index',
        limit: 5
      });
    }
    for (const msg of msgs) {
      if (msg && msg.media) {
        const buf = await this.client.downloadMedia(msg, {});
        const parsed = JSON.parse(buf.toString('utf8'));
        if (parsed && typeof parsed.files === 'object') {
          return parsed;
        }
      }
    }
    return null;
  }
}

module.exports = { TelegramStorage };
