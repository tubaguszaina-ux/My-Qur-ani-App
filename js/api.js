import { supabase } from './supabaseClient.js';
import { FLUENCY_SCORE, usernameToEmail } from './config.js';

async function getCurrentProfileOrThrow(userId) {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, username, full_name, role, status, must_change_password, last_login')
    .eq('id', userId)
    .single();

  if (error || !profile) {
    throw new Error('Profil akun tidak ditemukan.');
  }
  if (profile.status !== 'ACTIVE') {
    await supabase.auth.signOut();
    throw new Error('Akun Anda sedang dinonaktifkan.');
  }
  return profile;
}

export async function loginWithUsername(username, password) {
  const email = usernameToEmail(username);
  if (!email || !password) {
    throw new Error('Username dan password wajib diisi.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error('Username atau password tidak sesuai.');
  }

  const profile = await getCurrentProfileOrThrow(data.user.id);

  // Catat last_login tanpa memblokir tampilan dashboard
  supabase
    .from('profiles')
    .update({ last_login: new Date().toISOString() })
    .eq('id', profile.id)
    .then(() => {});

  return profile;
}

export async function getSessionProfile() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || !session.user) return null;

  try {
    return await getCurrentProfileOrThrow(session.user.id);
  } catch (err) {
    await supabase.auth.signOut();
    return null;
  }
}

export async function logout() {
  await supabase.auth.signOut();
}

export async function updateOwnPassword(newPassword) {
  if (!newPassword || newPassword.length < 8 || newPassword.length > 128) {
    throw new Error('Password baru harus 8 sampai 128 karakter.');
  }

  const { data: { user }, error: authErr } = await supabase.auth.updateUser({ password: newPassword });
  if (authErr || !user) {
    throw new Error(authErr?.message || 'Gagal memperbarui password.');
  }

  const { error: profErr } = await supabase
    .from('profiles')
    .update({ must_change_password: false })
    .eq('id', user.id);

  if (profErr) {
    throw new Error(profErr.message);
  }
}

export async function fetchDashboardBundle(profile) {
  const isKetua = profile.role === 'KETUA_QURANI';

  const queries = [
    supabase.from('halaqoh').select('id, halaqoh_code, halaqoh_name, status').eq('status', 'ACTIVE').order('halaqoh_code'),
    supabase.from('muhaffidz_assignments').select('id, halaqoh_id, muhaffidz_id, status, end_date').eq('status', 'ACTIVE').is('end_date', null),
    supabase.from('member_enrollments').select('id, member_id, halaqoh_id, status, end_date').eq('status', 'ACTIVE').is('end_date', null),
    supabase.from('members').select('id, member_code, full_name, gender, phone, level, join_date, status').eq('status', 'ACTIVE').order('full_name'),
    supabase.from('halaqoh_sessions').select('id, halaqoh_id, session_date, session_type, status, created_at').order('created_at', { ascending: false }).limit(50),
    supabase.from('setoran').select('id, session_id, member_id, halaqoh_id, submission_type, juz, surah_names, page_start, page_end, fluency, score, evaluation_note, status, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('profiles').select('id, username, full_name, role, status, last_login, must_change_password').order('full_name'),
    supabase.from('session_attendance').select('id, session_id, member_id, halaqoh_id, status, note, updated_at').order('updated_at', { ascending: false }).limit(200)
  ];

  const [
    halRes,
    assignRes,
    enrollRes,
    memRes,
    sessRes,
    setRes,
    profRes,
    attRes
  ] = await Promise.all(queries);

  [halRes, assignRes, enrollRes, memRes, sessRes, setRes, profRes, attRes].forEach(r => {
    if (r.error) throw new Error(r.error.message);
  });

  const allProfiles = profRes.data || [];
  const profileMap = Object.fromEntries(allProfiles.map(p => [p.id, p]));
  const rawHalaqoh = halRes.data || [];
  const halaqohMap = Object.fromEntries(rawHalaqoh.map(h => [h.id, h.halaqoh_name]));
  const activeAssignments = assignRes.data || [];
  const activeEnrollments = enrollRes.data || [];
  const rawMembers = memRes.data || [];
  const memberMap = Object.fromEntries(rawMembers.map(m => [m.id, m]));

  const halaqohs = rawHalaqoh.map(h => {
    const muhaffidzNames = activeAssignments
      .filter(a => a.halaqoh_id === h.id)
      .map(a => profileMap[a.muhaffidz_id]?.full_name || '-');
    const activeMemberCount = activeEnrollments.filter(e => e.halaqoh_id === h.id).length;
    return {
      ...h,
      muhaffidz_names: muhaffidzNames,
      active_member_count: activeMemberCount
    };
  });

  const members = activeEnrollments
    .map(e => {
      const m = memberMap[e.member_id];
      if (!m) return null;
      return {
        ...m,
        halaqoh_id: e.halaqoh_id,
        halaqoh_name: halaqohMap[e.halaqoh_id] || '-'
      };
    })
    .filter(Boolean);

  const sessions = (sessRes.data || []).map(s => ({
    ...s,
    halaqoh_name: halaqohMap[s.halaqoh_id] || '-'
  }));

  const setoran = (setRes.data || []).map(s => ({
    ...s,
    member_name: memberMap[s.member_id]?.full_name || '-',
    halaqoh_name: halaqohMap[s.halaqoh_id] || '-'
  }));

  const validSetoran = setoran.filter(s => s.status === 'VALID');
  const totalScore = validSetoran.reduce((acc, s) => acc + Number(s.score || 0), 0);

  return {
    summary: {
      total_halaqoh: halaqohs.length,
      total_santri: members.length,
      open_sessions: sessions.filter(s => s.status === 'OPEN').length,
      total_setoran: validSetoran.length,
      avg_score: validSetoran.length > 0 ? Math.round(totalScore / validSetoran.length) : 0
    },
    halaqohs,
    members,
    sessions,
    setoran,
    attendance: attRes.data || [],
    users: isKetua ? allProfiles : allProfiles.filter(u => u.role === 'MUHAFFIDZ')
  };
}

export async function createHalaqoh(userId, { halaqoh_code, halaqoh_name }) {
  const code = String(halaqoh_code || '').trim().toUpperCase();
  const name = String(halaqoh_name || '').trim();
  if (!code || !name) throw new Error('Kode dan nama halaqoh wajib diisi.');

  const { data, error } = await supabase
    .from('halaqoh')
    .insert({ halaqoh_code: code, halaqoh_name: name, created_by: userId })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function assignMuhaffidz(userId, { halaqoh_id, muhaffidz_id }) {
  if (!halaqoh_id || !muhaffidz_id) throw new Error('Halaqoh dan Muhaffidz wajib dipilih.');
  const { data, error } = await supabase
    .from('muhaffidz_assignments')
    .insert({ halaqoh_id, muhaffidz_id, assigned_by: userId })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function registerMember({ halaqoh_id, full_name, gender, phone, level }) {
  if (!halaqoh_id || !String(full_name || '').trim()) {
    throw new Error('Halaqoh dan nama santri wajib diisi.');
  }
  const { data, error } = await supabase.rpc('register_member_in_halaqoh', {
    p_halaqoh_id: halaqoh_id,
    p_full_name: String(full_name).trim(),
    p_gender: gender,
    p_phone: phone ? String(phone).trim() : null,
    p_level: level || 'Dasar'
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function saveSessionAttendance(userId, sessionId, halaqohId, rows) {
  if (!sessionId || !halaqohId || !Array.isArray(rows) || rows.length === 0) {
    throw new Error('Pilih sesi dan minimal satu santri.');
  }

  const nowIso = new Date().toISOString();
  const payload = rows.map(r => ({
    session_id: sessionId,
    member_id: r.member_id,
    halaqoh_id: halaqohId,
    status: r.status,
    note: r.note ? String(r.note).trim() : null,
    recorded_by: userId,
    updated_at: nowIso
  }));

  const { data, error } = await supabase
    .from('session_attendance')
    .upsert(payload, { onConflict: 'session_id,member_id' })
    .select();

  if (error) throw new Error(error.message);
  return data;
}

export async function openSession(userId, { halaqoh_id, session_date, session_type, entry_reason }) {
  const today = new Date().toISOString().slice(0, 10);
  const isLate = session_date !== today;
  if (isLate && !String(entry_reason || '').trim()) {
    throw new Error('Alasan wajib diisi untuk pencatatan tanggal selain hari ini.');
  }

  const { data, error } = await supabase
    .from('halaqoh_sessions')
    .insert({
      halaqoh_id,
      session_date,
      session_type,
      opened_by: userId,
      is_late_entry: isLate,
      entry_reason: entry_reason ? String(entry_reason).trim() : null
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function closeSession(userId, sessionId) {
  const { data, error } = await supabase
    .from('halaqoh_sessions')
    .update({
      status: 'CLOSED',
      closed_by: userId,
      closed_at: new Date().toISOString()
    })
    .eq('id', sessionId)
    .eq('status', 'OPEN')
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function submitSetoran(userId, payload) {
  const score = FLUENCY_SCORE[payload.fluency];
  if (score === undefined) throw new Error('Nilai kelancaran tidak valid.');

  const juz = Number(payload.juz);
  const pageStart = Number(payload.page_start);
  const pageEnd = Number(payload.page_end);
  if (juz < 1 || juz > 30) throw new Error('Juz harus antara 1 sampai 30.');
  if (pageStart < 1 || pageEnd < pageStart || pageEnd > 604) {
    throw new Error('Rentang halaman mushaf harus 1–604 dan halaman akhir >= awal.');
  }

  // Ambil halaqoh_id dari sesi yang dipilih
  const { data: session, error: sessErr } = await supabase
    .from('halaqoh_sessions')
    .select('id, halaqoh_id, status')
    .eq('id', payload.session_id)
    .single();

  if (sessErr || !session || session.status !== 'OPEN') {
    throw new Error('Sesi harus berstatus OPEN.');
  }

  const { data, error } = await supabase
    .from('setoran')
    .insert({
      session_id: session.id,
      member_id: payload.member_id,
      halaqoh_id: session.halaqoh_id,
      muhaffidz_id: userId,
      submission_type: payload.submission_type,
      juz,
      surah_names: String(payload.surah_names || '').trim(),
      page_start: pageStart,
      page_end: pageEnd,
      fluency: payload.fluency,
      score,
      evaluation_note: payload.evaluation_note ? String(payload.evaluation_note).trim() : null,
      created_by: userId
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function voidSetoran(submissionId, reason) {
  const { error } = await supabase
    .from('setoran')
    .update({ status: 'VOID', void_reason: reason || 'Dibatalkan oleh pengelola' })
    .eq('id', submissionId)
    .eq('status', 'VALID');
  if (error) throw new Error(error.message);
}

async function callAdminUsersFunction(payload) {
  const { data, error } = await supabase.functions.invoke('admin-users', {
    body: payload
  });
  if (error) {
    throw new Error(error.message || 'Gagal menghubungi layanan admin.');
  }
  if (data && data.error) {
    throw new Error(data.error);
  }
  return data?.data;
}

export function createUserAccount(payload) {
  return callAdminUsersFunction({ action: 'createUser', ...payload });
}

export function resetMuhaffidzPassword(targetUserId, temporaryPassword) {
  return callAdminUsersFunction({
    action: 'resetPassword',
    target_user_id: targetUserId,
    temporary_password: temporaryPassword
  });
}

export function toggleUserStatus(targetUserId, status) {
  return callAdminUsersFunction({
    action: 'toggleStatus',
    target_user_id: targetUserId,
    status
  });
}
