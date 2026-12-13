import {
  loginWithUsername,
  getSessionProfile,
  logout,
  updateOwnPassword,
  fetchDashboardBundle,
  createHalaqoh,
  assignMuhaffidz,
  registerMember,
  openSession,
  closeSession,
  submitSetoran,
  voidSetoran,
  createUserAccount,
  resetMuhaffidzPassword,
  toggleUserStatus
} from './api.js';

let currentProfile = null;
let cachedBundle = {
  halaqohs: [],
  members: [],
  sessions: [],
  setoran: [],
  users: []
};

function showView(viewId) {
  ['bootLoader', 'viewLogin', 'viewForcePassword', 'viewDashboard'].forEach(id => {
    document.getElementById(id).classList.toggle('hidden', id !== viewId);
  });
}

function showBoxMessage(elId, message, type = 'error') {
  const el = document.getElementById(elId);
  el.textContent = message;
  el.className = `login-message ${type}`;
}

function showToast(message, type = 'success') {
  const el = document.getElementById('globalToast');
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => {
    el.className = 'toast hidden';
  }, 4500);
}

function setSelectOptions(selectId, items, getValue, getLabel, emptyText) {
  const sel = document.getElementById(selectId);
  sel.innerHTML = '';
  if (!items || items.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = emptyText || '-- Tidak ada data --';
    sel.appendChild(opt);
    return;
  }
  items.forEach(item => {
    const opt = document.createElement('option');
    opt.value = getValue(item);
    opt.textContent = getLabel(item);
    sel.appendChild(opt);
  });
}

function activateTab(tabId) {
  const navButtons = document.querySelectorAll('.bottom-nav-item');
  let activeTitle = 'Beranda';
  navButtons.forEach(btn => {
    const isMatch = btn.getAttribute('data-tab') === tabId;
    btn.classList.toggle('active', isMatch);
    if (isMatch) {
      activeTitle = btn.getAttribute('data-title') || btn.textContent.trim();
    }
  });
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('hidden', p.id !== tabId);
  });
  document.getElementById('pageTitle').textContent = activeTitle;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function withFormSubmit(formEl, loadingLabel, fn) {
  const btn = formEl.querySelector('button[type="submit"]');
  const originalText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = loadingLabel || 'Menyimpan...';
  }
  try {
    await fn();
  } catch (err) {
    showToast(err.message || 'Terjadi kesalahan.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = originalText;
    }
  }
}

async function enterAuthenticatedState(profile) {
  currentProfile = profile;
  if (profile.must_change_password) {
    showView('viewForcePassword');
    return;
  }

  document.getElementById('heroUserName').textContent = profile.full_name;
  document.getElementById('userFullName').textContent = profile.full_name;
  document.getElementById('userUsername').textContent = `@${profile.username}`;
  document.getElementById('userRoleBadge').textContent =
    profile.role === 'KETUA_QURANI' ? 'KETUA' : 'MUHAFFIDZ';
  document.getElementById('profileAvatar').textContent =
    String(profile.full_name || 'M').trim().charAt(0).toUpperCase();

  const isKetua = profile.role === 'KETUA_QURANI';
  document.querySelectorAll('.ketua-only').forEach(el => {
    el.classList.toggle('hidden', !isKetua);
  });

  document.getElementById('sessDate').value = new Date().toISOString().slice(0, 10);

  showView('viewDashboard');
  await refreshDashboardData();
}

async function refreshDashboardData() {
  if (!currentProfile) return;
  const refreshBtn = document.getElementById('refreshAllBtn');
  refreshBtn.disabled = true;

  try {
    const bundle = await fetchDashboardBundle(currentProfile);
    cachedBundle = bundle;

    const s = bundle.summary;
    document.getElementById('statHalaqoh').textContent = s.total_halaqoh;
    document.getElementById('statSantri').textContent = s.total_santri;
    document.getElementById('statOpenSessions').textContent = s.open_sessions;
    document.getElementById('statSetoran').textContent = s.total_setoran;
    document.getElementById('statAvgScore').textContent = s.avg_score;

    renderSelects();
    renderSetoranTable(bundle.setoran);
    renderSessionsList(bundle.sessions);
    renderHalaqohAndMembers();
    if (currentProfile.role === 'KETUA_QURANI') {
      renderUsersTable();
    }
  } catch (err) {
    showToast(err.message || 'Gagal memuat data.', 'error');
  } finally {
    refreshBtn.disabled = false;
  }
}

function renderSelects() {
  const { halaqohs, sessions, users } = cachedBundle;

  setSelectOptions('sessHalaqoh', halaqohs, h => h.id, h => h.halaqoh_name, '-- Belum ada halaqoh --');
  setSelectOptions('memHalaqoh', halaqohs, h => h.id, h => h.halaqoh_name, '-- Belum ada halaqoh --');
  setSelectOptions('assignHalaqoh', halaqohs, h => h.id, h => h.halaqoh_name, '-- Belum ada halaqoh --');

  const openSessions = sessions.filter(s => s.status === 'OPEN');
  setSelectOptions(
    'setSession',
    openSessions,
    s => s.id,
    s => `${s.halaqoh_name} · ${s.session_date} (${s.session_type})`,
    '-- Buka sesi terlebih dahulu --'
  );

  updateMemberOptionsForSelectedSession();

  const muhaffidzActive = users.filter(u => u.role === 'MUHAFFIDZ' && u.status === 'ACTIVE');
  setSelectOptions(
    'assignMuhaffidz',
    muhaffidzActive,
    u => u.id,
    u => `${u.full_name} (@${u.username})`,
    '-- Belum ada muhaffidz aktif --'
  );

  const muhaffidzAll = users.filter(u => u.role === 'MUHAFFIDZ');
  setSelectOptions(
    'resetTargetUser',
    muhaffidzAll,
    u => u.id,
    u => `${u.full_name} (@${u.username})`,
    '-- Belum ada muhaffidz --'
  );
}

function updateMemberOptionsForSelectedSession() {
  const selectedSessionId = document.getElementById('setSession').value;
  const session = cachedBundle.sessions.find(s => s.id === selectedSessionId);
  const filteredMembers = session
    ? cachedBundle.members.filter(m => m.halaqoh_id === session.halaqoh_id)
    : cachedBundle.members;

  setSelectOptions(
    'setMember',
    filteredMembers,
    m => m.id,
    m => `${m.full_name} (${m.halaqoh_name})`,
    '-- Belum ada santri di halaqoh ini --'
  );
}

function renderSetoranTable(list) {
  const tbody = document.getElementById('recentSetoranBody');
  tbody.innerHTML = '';

  if (!list || list.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 9;
    td.className = 'empty-cell';
    td.textContent = 'Belum ada data setoran.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  list.slice(0, 40).forEach(item => {
    const tr = document.createElement('tr');
    const cols = [
      String(item.created_at).slice(0, 16).replace('T', ' '),
      item.member_name,
      item.halaqoh_name,
      item.submission_type,
      `Juz ${item.juz} (${item.page_start}-${item.page_end})`,
      item.surah_names,
      `${item.fluency} (${item.score})`
    ];

    cols.forEach(val => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });

    const tdStatus = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `badge ${item.status === 'VALID' ? 'ok' : 'void'}`;
    badge.textContent = item.status;
    tdStatus.appendChild(badge);
    tr.appendChild(tdStatus);

    const tdAction = document.createElement('td');
    if (item.status === 'VALID') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-small danger';
      btn.textContent = 'Batalkan';
      btn.addEventListener('click', async () => {
        const reason = window.prompt('Alasan pembatalan setoran:');
        if (!reason || !reason.trim()) return;
        try {
          await voidSetoran(item.id, reason.trim());
          showToast('Setoran dibatalkan (VOID).', 'success');
          await refreshDashboardData();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
      tdAction.appendChild(btn);
    } else {
      tdAction.textContent = '-';
    }
    tr.appendChild(tdAction);

    tbody.appendChild(tr);
  });
}

function renderSessionsList(list) {
  const wrap = document.getElementById('sessionListContainer');
  wrap.innerHTML = '';

  if (!list || list.length === 0) {
    const p = document.createElement('p');
    p.style.fontSize = '13px';
    p.style.color = '#5B678A';
    p.textContent = 'Belum ada sesi.';
    wrap.appendChild(p);
    return;
  }

  list.slice(0, 10).forEach(s => {
    const row = document.createElement('div');
    row.className = 'list-item';

    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = `${s.halaqoh_name} · ${s.session_date} (${s.session_type})`;
    info.appendChild(title);

    const right = document.createElement('div');
    const badge = document.createElement('span');
    badge.className = `badge ${s.status === 'OPEN' ? 'ok' : 'off'}`;
    badge.textContent = s.status;
    right.appendChild(badge);

    if (s.status === 'OPEN') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-small';
      btn.style.marginLeft = '8px';
      btn.textContent = 'Tutup';
      btn.addEventListener('click', async () => {
        try {
          await closeSession(currentProfile.id, s.id);
          showToast('Sesi berhasil ditutup.', 'success');
          await refreshDashboardData();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
      right.appendChild(btn);
    }

    row.appendChild(info);
    row.appendChild(right);
    wrap.appendChild(row);
  });
}

function renderHalaqohAndMembers() {
  const cards = document.getElementById('halaqohCards');
  cards.innerHTML = '';

  cachedBundle.halaqohs.forEach(h => {
    const card = document.createElement('div');
    card.className = 'halaqoh-card';

    const codePill = document.createElement('span');
    codePill.className = 'halaqoh-code-pill';
    codePill.textContent = h.halaqoh_code;

    const title = document.createElement('strong');
    title.textContent = `${h.halaqoh_name} (${h.active_member_count} santri)`;

    const sub = document.createElement('span');
    sub.textContent = `Muhaffidz: ${h.muhaffidz_names.join(', ') || 'Belum ditugaskan'}`;

    card.appendChild(codePill);
    card.appendChild(title);
    card.appendChild(sub);
    cards.appendChild(card);
  });

  renderFilteredMemberRows();
}

function renderFilteredMemberRows() {
  const keyword = String(document.getElementById('memberSearchInput')?.value || '').trim().toLowerCase();
  const filtered = keyword
    ? cachedBundle.members.filter(m =>
        m.full_name.toLowerCase().includes(keyword) ||
        m.halaqoh_name.toLowerCase().includes(keyword) ||
        m.member_code.toLowerCase().includes(keyword)
      )
    : cachedBundle.members;

  const tbody = document.getElementById('memberTableBody');
  tbody.innerHTML = '';
  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'empty-cell';
    td.textContent = keyword ? 'Santri tidak ditemukan.' : 'Belum ada santri aktif.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  filtered.forEach(m => {
    const tr = document.createElement('tr');
    [m.member_code, m.full_name, m.gender, m.halaqoh_name, m.phone || '-', m.join_date].forEach(val => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

function renderUsersTable() {
  const tbody = document.getElementById('userTableBody');
  tbody.innerHTML = '';

  cachedBundle.users.forEach(u => {
    const tr = document.createElement('tr');
    [
      u.username,
      u.full_name,
      u.role,
      u.status,
      u.last_login ? String(u.last_login).slice(0, 16).replace('T', ' ') : '-'
    ].forEach(val => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });

    const tdAction = document.createElement('td');
    if (u.id !== currentProfile.id) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn-small ${u.status === 'ACTIVE' ? 'danger' : ''}`;
      btn.textContent = u.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan';
      btn.addEventListener('click', async () => {
        const nextStatus = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        try {
          await toggleUserStatus(u.id, nextStatus);
          showToast('Status akun berhasil diperbarui.', 'success');
          await refreshDashboardData();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
      tdAction.appendChild(btn);
    } else {
      tdAction.textContent = 'Akun Anda';
    }
    tr.appendChild(tdAction);
    tbody.appendChild(tr);
  });
}

async function initApp() {
  const passwordInput = document.getElementById('password');
  const togglePassword = document.getElementById('togglePassword');
  togglePassword.addEventListener('click', () => {
    const isPw = passwordInput.type === 'password';
    passwordInput.type = isPw ? 'text' : 'password';
    togglePassword.textContent = isPw ? 'Sembunyikan' : 'Lihat';
  });

  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const username = document.getElementById('username').value.trim();
    const password = passwordInput.value;
    const btn = document.getElementById('loginButton');
    btn.disabled = true;
    btn.textContent = 'Memproses...';

    try {
      const profile = await loginWithUsername(username, password);
      passwordInput.value = '';
      await enterAuthenticatedState(profile);
    } catch (err) {
      showBoxMessage('loginMessage', err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = "Masuk ke MY QUR'ANI";
    }
  });

  document.getElementById('forcePwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const nw = document.getElementById('forceNewPw').value;
    const cf = document.getElementById('forceConfirmPw').value;
    if (nw !== cf) {
      showBoxMessage('forcePwMessage', 'Konfirmasi password baru tidak cocok.', 'error');
      return;
    }

    withFormSubmit(e.target, 'Menyimpan...', async () => {
      await updateOwnPassword(nw);
      e.target.reset();
      const updatedProfile = await getSessionProfile();
      await enterAuthenticatedState(updatedProfile);
      showToast('Password baru berhasil disimpan.', 'success');
    });
  });

  async function doLogout() {
    await logout();
    currentProfile = null;
    showView('viewLogin');
  }

  document.getElementById('logoutBtn').addEventListener('click', doLogout);
  document.getElementById('forceLogoutBtn').addEventListener('click', doLogout);
  document.getElementById('refreshAllBtn').addEventListener('click', refreshDashboardData);
  document.getElementById('setSession').addEventListener('change', updateMemberOptionsForSelectedSession);
  document.getElementById('memberSearchInput').addEventListener('input', renderFilteredMemberRows);
  document.getElementById('quickCatatBtn').addEventListener('click', () => activateTab('tabSetoran'));

  document.querySelectorAll('.bottom-nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      activateTab(btn.getAttribute('data-tab'));
    });
  });

  document.getElementById('openSessionForm').addEventListener('submit', e => {
    e.preventDefault();
    withFormSubmit(e.target, 'Membuka sesi...', async () => {
      await openSession(currentProfile.id, {
        halaqoh_id: document.getElementById('sessHalaqoh').value,
        session_date: document.getElementById('sessDate').value,
        session_type: document.getElementById('sessType').value,
        entry_reason: document.getElementById('sessLateReason').value
      });
      showToast('Sesi halaqoh berhasil dibuka.', 'success');
      await refreshDashboardData();
    });
  });

  document.getElementById('submitSetoranForm').addEventListener('submit', e => {
    e.preventDefault();
    withFormSubmit(e.target, 'Menyimpan setoran...', async () => {
      await submitSetoran(currentProfile.id, {
        session_id: document.getElementById('setSession').value,
        member_id: document.getElementById('setMember').value,
        submission_type: document.getElementById('setType').value,
        fluency: document.getElementById('setFluency').value,
        juz: document.getElementById('setJuz').value,
        page_start: document.getElementById('setPageStart').value,
        page_end: document.getElementById('setPageEnd').value,
        surah_names: document.getElementById('setSurah').value,
        evaluation_note: document.getElementById('setNote').value
      });
      document.getElementById('setSurah').value = '';
      document.getElementById('setNote').value = '';
      showToast('Setoran berhasil dicatat.', 'success');
      await refreshDashboardData();
    });
  });

  document.getElementById('createHalaqohForm').addEventListener('submit', e => {
    e.preventDefault();
    withFormSubmit(e.target, 'Membuat halaqoh...', async () => {
      await createHalaqoh(currentProfile.id, {
        halaqoh_code: document.getElementById('halCode').value,
        halaqoh_name: document.getElementById('halName').value
      });
      e.target.reset();
      showToast('Halaqoh baru berhasil dibuat.', 'success');
      await refreshDashboardData();
    });
  });

  document.getElementById('assignMuhaffidzForm').addEventListener('submit', e => {
    e.preventDefault();
    withFormSubmit(e.target, 'Menyimpan...', async () => {
      await assignMuhaffidz(currentProfile.id, {
        halaqoh_id: document.getElementById('assignHalaqoh').value,
        muhaffidz_id: document.getElementById('assignMuhaffidz').value
      });
      showToast('Muhaffidz berhasil ditugaskan.', 'success');
      await refreshDashboardData();
    });
  });

  document.getElementById('createMemberForm').addEventListener('submit', e => {
    e.preventDefault();
    withFormSubmit(e.target, 'Mendaftarkan...', async () => {
      await registerMember({
        halaqoh_id: document.getElementById('memHalaqoh').value,
        full_name: document.getElementById('memName').value,
        gender: document.getElementById('memGender').value,
        phone: document.getElementById('memPhone').value
      });
      e.target.reset();
      showToast('Santri berhasil didaftarkan.', 'success');
      await refreshDashboardData();
    });
  });

  document.getElementById('createUserForm').addEventListener('submit', e => {
    e.preventDefault();
    withFormSubmit(e.target, 'Membuat akun...', async () => {
      await createUserAccount({
        username: document.getElementById('newUserUsername').value,
        full_name: document.getElementById('newUserFullName').value,
        role: document.getElementById('newUserRole').value,
        temporary_password: document.getElementById('newUserPass').value
      });
      e.target.reset();
      showToast('Akun baru berhasil dibuat.', 'success');
      await refreshDashboardData();
    });
  });

  document.getElementById('resetPwForm').addEventListener('submit', e => {
    e.preventDefault();
    withFormSubmit(e.target, 'Mereset...', async () => {
      await resetMuhaffidzPassword(
        document.getElementById('resetTargetUser').value,
        document.getElementById('resetTempPass').value
      );
      e.target.reset();
      showToast('Password sementara muhaffidz berhasil direset.', 'success');
    });
  });

  document.getElementById('changeOwnPwForm').addEventListener('submit', e => {
    e.preventDefault();
    const nw = document.getElementById('ownNewPw').value;
    const cf = document.getElementById('ownConfirmPw').value;
    if (nw !== cf) {
      showToast('Konfirmasi password baru tidak cocok.', 'error');
      return;
    }
    withFormSubmit(e.target, 'Memperbarui...', async () => {
      await updateOwnPassword(nw);
      e.target.reset();
      showToast('Password Anda berhasil diperbarui.', 'success');
    });
  });

  try {
    const profile = await getSessionProfile();
    if (profile) {
      await enterAuthenticatedState(profile);
    } else {
      showView('viewLogin');
    }
  } catch (err) {
    showView('viewLogin');
  }
}

document.addEventListener('DOMContentLoaded', initApp);
