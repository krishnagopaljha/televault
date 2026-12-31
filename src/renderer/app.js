const $ = (id) => document.getElementById(id);

const authView = $('authView');
const driveView = $('driveView');
const authStepCredentials = $('authStepCredentials');
const authStepCode = $('authStepCode');
const authStepPassword = $('authStepPassword');
const authError = $('authError');

let currentConfig = {};
let driveMounted = false;
let currentDriveLetter = 'T:';

function showToast(message, type = 'info') {
  const container = $('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function showError(msg) {
  if (!msg) {
    authError.classList.add('hidden');
    authError.textContent = '';
  } else {
    authError.classList.remove('hidden');
    authError.textContent = msg;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanIpcError(err) {
  const raw = err?.message || String(err);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
}

function setConnectedUI(connected, user) {
  if (connected) {
    authView.classList.add('hidden');
    driveView.classList.remove('hidden');
    const label = user ? (user.username ? `@${user.username}` : user.name) : 'Connected';
    $('userLabel').textContent = `Telegram: ${label}`;
    refreshDriveLetters();
  } else {
    driveView.classList.add('hidden');
    authView.classList.remove('hidden');
    authStepCredentials.classList.remove('hidden');
    authStepCode.classList.add('hidden');
    authStepPassword.classList.add('hidden');
  }
}

async function refreshDriveLetters() {
  try {
    const letters = await window.teleVault.getDriveLetters();
    const sel = $('selectDriveLetter');
    sel.innerHTML = letters
      .map((item) => {
        const suffix = item.isOurs ? ' (Active)' : item.inUse ? ' (Used)' : '';
        return `<option value="${item.letter}">${item.letter}${suffix}</option>`;
      })
      .join('');
    const preferred = currentDriveLetter || currentConfig.driveLetter || 'T:';
    if (letters.some((l) => l.letter === preferred)) {
      sel.value = preferred;
    }
  } catch (_) {}
}

function renderDriveStatus(mounted, letter) {
  driveMounted = Boolean(mounted);
  currentDriveLetter = letter || currentConfig.driveLetter || 'T:';
  const iconWrap = document.querySelector('.drive-icon-wrap');
  const title = $('driveStateTitle');
  const sub = $('driveStateSub');
  const btn = $('btnMountToggle');
  const sel = $('selectDriveLetter');

  if (driveMounted) {
    iconWrap.classList.add('mounted');
    title.textContent = `Drive ${currentDriveLetter} Mounted`;
    sub.textContent = `Active in Windows Explorer (${currentConfig.driveFolder || ''})`;
    btn.textContent = 'Eject Drive';
    btn.className = 'btn btn-secondary flex-1';
    sel.disabled = true;
  } else {
    iconWrap.classList.remove('mounted');
    title.textContent = 'PC Drive Not Mounted';
    sub.textContent = 'Select a drive letter to mount in Windows Explorer';
    btn.textContent = 'Mount Drive';
    btn.className = 'btn btn-primary flex-1';
    sel.disabled = false;
  }

  if (sel.value !== currentDriveLetter && Array.from(sel.options).some((o) => o.value === currentDriveLetter)) {
    sel.value = currentDriveLetter;
  }
}

function renderSyncState(state) {
  const dot = $('watchDot');
  const statusText = $('statusText');
  const count = state.stats?.fileCount ?? 0;
  const size = state.stats?.totalFormatted ?? '0 B';
  $('statSummary').textContent = `${count} file${count === 1 ? '' : 's'} · ${size}`;

  if (state.activeTask) {
    dot.className = 'dot dot-ok';
    const verb = state.activeTask.type === 'download' ? 'Syncing down' : state.activeTask.type === 'delete' ? 'Removing' : 'Syncing';
    statusText.textContent = `${verb}: ${state.activeTask.relPath} (${state.activeTask.progress || 0}%)`;
  } else if (state.watching) {
    dot.className = 'dot dot-ok';
    statusText.textContent = 'Drive sync active';
  } else {
    dot.className = 'dot dot-idle';
    statusText.textContent = 'Sync paused';
  }
}

async function init() {
  const state = await window.teleVault.getInitialState();
  currentConfig = state.config || {};

  $('inputApiId').value = currentConfig.apiId || '';
  $('inputApiHash').value = currentConfig.apiHash || '';
  $('driveFolderPath').textContent = currentConfig.driveFolder || '';
  $('chkRunAtStartup').checked = currentConfig.runAtStartup !== false;
  $('chkAutoMountDrive').checked = Boolean(currentConfig.autoMountDrive);

  await refreshDriveLetters();
  renderDriveStatus(state.driveMounted, state.mountedDriveLetter);
  setConnectedUI(state.connected, state.user);
  renderSyncState(state.syncState);
}

// Auth
$('linkMyTg').addEventListener('click', (e) => {
  e.preventDefault();
  window.teleVault.openExternal('https://my.telegram.org');
});

$('btnStartAuth').addEventListener('click', async () => {
  showError('');
  const apiId = $('inputApiId').value.trim();
  const apiHash = $('inputApiHash').value.trim();
  const phoneNumber = $('inputPhone').value.trim();
  if (!apiId || !apiHash || !phoneNumber) {
    return showError('Enter API ID, API Hash, and Phone Number.');
  }
  $('btnStartAuth').disabled = true;
  $('btnStartAuth').textContent = 'Connecting...';
  try {
    const user = await window.teleVault.startAuth({ apiId, apiHash, phoneNumber });
    setConnectedUI(true, user);
  } catch (err) {
    showError(cleanIpcError(err) || 'Authorization failed.');
    authStepCredentials.classList.remove('hidden');
    authStepCode.classList.add('hidden');
    authStepPassword.classList.add('hidden');
  } finally {
    $('btnStartAuth').disabled = false;
    $('btnStartAuth').textContent = 'Continue';
  }
});

$('btnSubmitCode').addEventListener('click', () => {
  const code = $('inputCode').value.trim();
  if (!code) return showError('Enter verification code.');
  showError('');
  window.teleVault.submitCode(code);
});

$('btnSubmitPassword').addEventListener('click', () => {
  const pw = $('inputPassword').value;
  if (!pw) return showError('Enter 2FA password.');
  showError('');
  window.teleVault.submitPassword(pw);
});

$('btnCancelAuth').addEventListener('click', () => window.teleVault.cancelAuth());
$('btnCancelAuth2').addEventListener('click', () => window.teleVault.cancelAuth());

$('btnLogout').addEventListener('click', async () => {
  await window.teleVault.logout();
  setConnectedUI(false, null);
});

// Drive Controls
$('selectDriveLetter').addEventListener('change', async (e) => {
  currentDriveLetter = e.target.value;
  currentConfig = await window.teleVault.saveConfig({ driveLetter: currentDriveLetter });
});

$('btnMountToggle').addEventListener('click', async () => {
  const letter = $('selectDriveLetter').value || currentDriveLetter;
  try {
    if (driveMounted) {
      await window.teleVault.unmountDrive(letter);
      showToast(`Ejected ${letter}`);
    } else {
      const mounted = await window.teleVault.mountDrive(letter);
      showToast(`Mounted Drive ${mounted}`);
    }
    await refreshDriveLetters();
  } catch (err) {
    showToast(cleanIpcError(err), 'error');
  }
});

$('btnOpenDrive').addEventListener('click', () => window.teleVault.openDriveFolder());

// Settings
$('btnPickFolder').addEventListener('click', async () => {
  const folder = await window.teleVault.pickFolder();
  if (folder) {
    currentConfig = await window.teleVault.saveConfig({ driveFolder: folder });
    $('driveFolderPath').textContent = folder;
    showToast('Updated local drive folder');
  }
});

$('chkRunAtStartup').addEventListener('change', async (e) => {
  currentConfig = await window.teleVault.saveConfig({ runAtStartup: e.target.checked });
});

$('chkAutoMountDrive').addEventListener('change', async (e) => {
  currentConfig = await window.teleVault.saveConfig({ autoMountDrive: e.target.checked });
});

// IPC Subscriptions
window.teleVault.onTgStatus(({ connected, user }) => setConnectedUI(connected, user));
window.teleVault.onAuthStep(({ step }) => {
  authStepCredentials.classList.add('hidden');
  if (step === 'code') {
    authStepCode.classList.remove('hidden');
    authStepPassword.classList.add('hidden');
    $('inputCode').focus();
  } else if (step === 'password') {
    authStepCode.classList.add('hidden');
    authStepPassword.classList.remove('hidden');
    $('inputPassword').focus();
  }
});
window.teleVault.onSyncState(renderSyncState);
window.teleVault.onDriveStatus(({ mounted, letter }) => {
  renderDriveStatus(mounted, letter);
  refreshDriveLetters();
});

init();
