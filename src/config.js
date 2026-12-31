const fs = require('fs');
const path = require('path');
const os = require('os');

class ConfigStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.configPath = path.join(dataDir, 'config.json');
    this.indexPath = path.join(dataDir, 'index.json');
    fs.mkdirSync(dataDir, { recursive: true });
  }

  getDefaultConfig() {
    return {
      apiId: '',
      apiHash: '',
      sessionString: '',
      targetChat: 'me',
      targetChatTitle: 'Saved Messages',
      driveFolder: path.join(os.homedir(), 'TeleVault'),
      chunkSizeMB: 1500,
      webdavEnabled: true,
      webdavPort: 4848,
      driveLetter: 'T:',
      autoMountDrive: false,
      runAtStartup: true,
      syncDeletes: false,
      autoStartSync: true
    };
  }

  loadConfig() {
    const defaults = this.getDefaultConfig();
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        return { ...defaults, ...JSON.parse(raw) };
      }
    } catch (err) {
      console.error('Failed to load config:', err);
    }
    return defaults;
  }

  saveConfig(partial) {
    const current = this.loadConfig();
    const updated = { ...current, ...partial };
    fs.writeFileSync(this.configPath, JSON.stringify(updated, null, 2), 'utf8');
    return updated;
  }

  loadIndex() {
    try {
      if (fs.existsSync(this.indexPath)) {
        const raw = fs.readFileSync(this.indexPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.files === 'object') {
          return parsed;
        }
      }
    } catch (err) {
      console.error('Failed to load index:', err);
    }
    return { version: 1, updatedAt: null, files: {} };
  }

  saveIndex(indexData) {
    indexData.updatedAt = new Date().toISOString();
    fs.writeFileSync(this.indexPath, JSON.stringify(indexData, null, 2), 'utf8');
    return indexData;
  }
}

module.exports = { ConfigStore };
