// Konfigurasi koneksi Supabase (Publishable Key aman untuk frontend/GitHub Pages;
// seluruh akses data tetap dikontrol oleh Row Level Security di PostgreSQL).
export const SUPABASE_URL = 'https://btdorlpxdejgnksvjptl.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_pupvpkR5w9u0XUhywopkJg_BFc1JgHd';

export const FLUENCY_SCORE = Object.freeze({
  LANCAR: 100,
  AGAK_LANCAR: 50,
  TIDAK_LANCAR: 0
});

export function usernameToEmail(username) {
  const clean = String(username || '').trim().toLowerCase();
  if (!clean) return '';
  return clean.includes('@') ? clean : `${clean}@myqurani.local`;
}
