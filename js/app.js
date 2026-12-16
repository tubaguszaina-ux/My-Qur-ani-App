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
  saveSessionAttendance,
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
  attendance: [],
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

  setSelectOptions(
    'attSession',
    sessions,
    s => s.id,
    s => `${s.halaqoh_name} · ${s.session_date} (${s.session_type}) [${s.status}]`,
    '-- Belum ada sesi halaqoh --'
  );

  setSelectOptions(
    'rekapMemberSelect',
    cachedBundle.members,
    m => m.id,
    m => `${m.full_name} (${m.level || 'Dasar'} · ${m.halaqoh_name})`,
    '-- Belum ada santri --'
  );

  updateMemberOptionsForSelectedSession();
  renderAttendanceForSession();
  renderRekapSantri();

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
        String(m.level || 'Dasar').toLowerCase().includes(keyword) ||
        m.member_code.toLowerCase().includes(keyword)
      )
    : cachedBundle.members;

  const tbody = document.getElementById('memberTableBody');
  tbody.innerHTML = '';
  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.className = 'empty-cell';
    td.textContent = keyword ? 'Santri tidak ditemukan.' : 'Belum ada santri aktif.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  filtered.forEach(m => {
    const tr = document.createElement('tr');
    const level = m.level || 'Dasar';
    const levelClass = level === 'Lanjutan' ? 'level-lanjutan' : level === 'Menengah' ? 'level-menengah' : 'level-dasar';

    [m.member_code, m.full_name, m.gender].forEach(val => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });

    const tdLevel = document.createElement('td');
    const lvlBadge = document.createElement('span');
    lvlBadge.className = `badge ${levelClass}`;
    lvlBadge.textContent = level;
    tdLevel.appendChild(lvlBadge);
    tr.appendChild(tdLevel);

    [m.halaqoh_name, m.phone || '-', m.join_date].forEach(val => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

function renderAttendanceForSession() {
  const sessionId = document.getElementById('attSession')?.value;
  const wrap = document.getElementById('attListContainer');
  const summaryEl = document.getElementById('attSummary');
  if (!wrap || !summaryEl) return;

  wrap.innerHTML = '';
  summaryEl.innerHTML = '';

  const session = cachedBundle.sessions.find(s => s.id === sessionId);
  if (!session) {
    const p = document.createElement('p');
    p.className = 'card-sub';
    p.textContent = 'Pilih atau buka sesi halaqoh terlebih dahulu.';
    wrap.appendChild(p);
    return;
  }

  const membersInHalaqoh = cachedBundle.members.filter(m => m.halaqoh_id === session.halaqoh_id);
  if (membersInHalaqoh.length === 0) {
    const p = document.createElement('p');
    p.className = 'card-sub';
    p.textContent = 'Belum ada santri aktif di halaqoh ini.';
    wrap.appendChild(p);
    return;
  }

  const existingMap = {};
  (cachedBundle.attendance || [])
    .filter(a => a.session_id === sessionId)
    .forEach(a => { existingMap[a.member_id] = a; });

  const counts = { HADIR: 0, IZIN: 0, SAKIT: 0, ALPHA: 0 };

  membersInHalaqoh.forEach(m => {
    const existing = existingMap[m.id];
    const currentStatus = existing ? existing.status : 'HADIR';
    if (existing) counts[currentStatus] = (counts[currentStatus] || 0) + 1;

    const row = document.createElement('div');
    row.className = 'att-row';
    row.dataset.memberId = m.id;

    const info = document.createElement('div');
    const nameEl = document.createElement('strong');
    nameEl.textContent = m.full_name;
    const metaEl = document.createElement('span');
    metaEl.textContent = `${m.member_code} · ${m.level || 'Dasar'}`;
    info.appendChild(nameEl);
    info.appendChild(metaEl);

    const sel = document.createElement('select');
    sel.className = 'form-input att-status-select';
    ['HADIR', 'IZIN', 'SAKIT', 'ALPHA'].forEach(st => {
      const opt = document.createElement('option');
      opt.value = st;
      opt.textContent = st;
      if (st === currentStatus) opt.selected = true;
      sel.appendChild(opt);
    });

    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'form-input att-note-input';
    noteInput.placeholder = 'Keterangan (opsional)';
    noteInput.value = existing?.note || '';

    row.appendChild(info);
    row.appendChild(sel);
    row.appendChild(noteInput);
    wrap.appendChild(row);
  });

  [
    ['Hadir', counts.HADIR, 'ok'],
    ['Izin', counts.IZIN, 'level-menengah'],
    ['Sakit', counts.SAKIT, 'level-lanjutan'],
    ['Alpha', counts.ALPHA, 'void']
  ].forEach(([label, val, cls]) => {
    const b = document.createElement('span');
    b.className = `badge ${cls}`;
    b.textContent = `${label}: ${val}`;
    summaryEl.appendChild(b);
  });
}

function getRekapDataForMember() {
  const memberId = document.getElementById('rekapMemberSelect')?.value;
  const fromDate = document.getElementById('rekapDateFrom')?.value || '';
  const toDate = document.getElementById('rekapDateTo')?.value || '';

  const member = cachedBundle.members.find(m => m.id === memberId) || null;
  if (!member) return { member: null, setoranList: [], attCounts: { HADIR: 0, IZIN: 0, SAKIT: 0, ALPHA: 0 }, avgScore: 0 };

  const setoranList = cachedBundle.setoran.filter(s => {
    if (s.member_id !== memberId || s.status !== 'VALID') return false;
    const d = String(s.created_at).slice(0, 10);
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  });

  const totalScore = setoranList.reduce((acc, s) => acc + Number(s.score || 0), 0);
  const avgScore = setoranList.length > 0 ? Math.round(totalScore / setoranList.length) : 0;

  const attCounts = { HADIR: 0, IZIN: 0, SAKIT: 0, ALPHA: 0 };
  (cachedBundle.attendance || [])
    .filter(a => a.member_id === memberId)
    .forEach(a => {
      if (attCounts[a.status] !== undefined) attCounts[a.status]++;
    });

  return { member, setoranList, attCounts, avgScore, fromDate, toDate };
}

function renderRekapSantri() {
  const tbody = document.getElementById('rekapSetoranBody');
  const statsEl = document.getElementById('rekapStats');
  if (!tbody || !statsEl) return;

  tbody.innerHTML = '';
  statsEl.innerHTML = '';

  const { member, setoranList, attCounts, avgScore } = getRekapDataForMember();
  if (!member) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.className = 'empty-cell';
    td.textContent = 'Pilih santri untuk melihat rekap setoran.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  [
    [`Setoran: ${setoranList.length}`, 'level-lanjutan'],
    [`Rata-rata Nilai: ${avgScore}`, 'level-menengah'],
    [`Hadir: ${attCounts.HADIR}`, 'ok'],
    [`Izin/Sakit: ${attCounts.IZIN + attCounts.SAKIT}`, 'off'],
    [`Alpha: ${attCounts.ALPHA}`, 'void']
  ].forEach(([txt, cls]) => {
    const b = document.createElement('span');
    b.className = `badge ${cls}`;
    b.textContent = txt;
    statsEl.appendChild(b);
  });

  if (setoranList.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.className = 'empty-cell';
    td.textContent = 'Belum ada setoran valid pada rentang ini.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  setoranList.forEach(s => {
    const tr = document.createElement('tr');
    [
      String(s.created_at).slice(0, 10),
      s.submission_type,
      `Juz ${s.juz} (${s.page_start}-${s.page_end})`,
      s.surah_names,
      s.fluency,
      String(s.score),
      s.evaluation_note || '-'
    ].forEach(val => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printRekapPdf() {
  const { member, setoranList, attCounts, avgScore, fromDate, toDate } = getRekapDataForMember();
  if (!member) {
    showToast('Pilih santri terlebih dahulu sebelum mencetak PDF.', 'error');
    return;
  }

  const periodText = (fromDate || toDate)
    ? `${fromDate || 'Awal'} s.d. ${toDate || 'Sekarang'}`
    : 'Semua Periode';

  const rowsHtml = setoranList.length > 0
    ? setoranList.map((s, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(String(s.created_at).slice(0, 10))}</td>
          <td>${escapeHtml(s.submission_type)}</td>
          <td>Juz ${escapeHtml(s.juz)} (${escapeHtml(s.page_start)}-${escapeHtml(s.page_end)})</td>
          <td>${escapeHtml(s.surah_names)}</td>
          <td>${escapeHtml(s.fluency)}</td>
          <td>${escapeHtml(s.score)}</td>
          <td>${escapeHtml(s.evaluation_note || '-')}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="8" style="text-align:center;">Belum ada catatan setoran pada periode ini.</td></tr>';

  const printEl = document.getElementById('printArea');
  printEl.innerHTML = `
    <div class="print-header">
      <div>
        <h1>LAPORAN REKAP SETORAN &amp; PRESENSI SANTRI</h1>
        <p>MY QUR'ANI · Sistem Manajemen Halaqoh Tahfidz</p>
      </div>
      <p>Dicetak: ${escapeHtml(new Date().toLocaleDateString('id-ID'))}</p>
    </div>
    <div class="print-meta">
      <div><strong>Nama Santri:</strong> ${escapeHtml(member.full_name)}</div>
      <div><strong>Kode Santri:</strong> ${escapeHtml(member.member_code)}</div>
      <div><strong>Halaqoh:</strong> ${escapeHtml(member.halaqoh_name)}</div>
      <div><strong>Tingkatan:</strong> ${escapeHtml(member.level || 'Dasar')}</div>
      <div><strong>Periode Rekap:</strong> ${escapeHtml(periodText)}</div>
      <div><strong>Total Setoran / Rata-rata:</strong> ${setoranList.length} kali · Nilai ${avgScore}</div>
      <div><strong>Presensi:</strong> Hadir ${attCounts.HADIR}, Izin ${attCounts.IZIN}, Sakit ${attCounts.SAKIT}, Alpha ${attCounts.ALPHA}</div>
    </div>
    <table class="print-table">
      <thead>
        <tr>
          <th>No</th>
          <th>Tanggal</th>
          <th>Jenis</th>
          <th>Juz / Hal</th>
          <th>Surah</th>
          <th>Kelancaran</th>
          <th>Nilai</th>
          <th>Catatan</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="print-sign">
      <div class="print-sign-box">
        <div>Mengetahui,</div>
        <div>Muhaffidz / Ketua Halaqoh</div>
        <div class="print-sign-space"></div>
        <div><strong>${escapeHtml(currentProfile?.full_name || 'Pengelola')}</strong></div>
      </div>
    </div>
  `;

  window.print();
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
  document.getElementById('attSession').addEventListener('change', renderAttendanceForSession);
  document.getElementById('rekapMemberSelect').addEventListener('change', renderRekapSantri);
  document.getElementById('rekapDateFrom').addEventListener('change', renderRekapSantri);
  document.getElementById('rekapDateTo').addEventListener('change', renderRekapSantri);
  document.getElementById('printRekapPdfBtn').addEventListener('click', printRekapPdf);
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

  document.getElementById('attendanceForm').addEventListener('submit', e => {
    e.preventDefault();
    const sessionId = document.getElementById('attSession').value;
    const session = cachedBundle.sessions.find(s => s.id === sessionId);
    if (!session) {
      showToast('Pilih sesi halaqoh terlebih dahulu.', 'error');
      return;
    }

    const rows = Array.from(document.querySelectorAll('#attListContainer .att-row')).map(rowEl => ({
      member_id: rowEl.dataset.memberId,
      status: rowEl.querySelector('.att-status-select').value,
      note: rowEl.querySelector('.att-note-input').value
    }));

    withFormSubmit(e.target, 'Menyimpan presensi...', async () => {
      await saveSessionAttendance(currentProfile.id, sessionId, session.halaqoh_id, rows);
      showToast('Presensi sesi berhasil disimpan.', 'success');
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
        level: document.getElementById('memLevel').value,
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
