# MY QUR'ANI Web Application

Aplikasi pengelolaan halaqoh tahfidz berbasis **HTML, CSS, JavaScript** (Frontend statis untuk **VS Code** & **GitHub Pages**) dan **Supabase** (Backend Auth, Edge Functions, & Database PostgreSQL dengan Row Level Security).

## Struktur Folder
- `index.html` — Halaman utama aplikasi web
- `css/styles.css` — Desain responsif (tema hijau MY QUR'ANI)
- `js/config.js` — Konfigurasi koneksi ke Supabase (`btdorlpxdejgnksvjptl.supabase.co`)
- `js/supabaseClient.js` — Inisialisasi `@supabase/supabase-js` v2
- `js/api.js` — Layanan autentikasi, halaqoh, santri, sesi, setoran, dan admin user
- `js/app.js` — Pengendali antarmuka & interaksi pengguna
- `supabase/` — Arsip skema SQL migrasi PostgreSQL dan Edge Function `admin-users` yang sudah terpasang di Supabase

## Cara Menjalankan di VS Code (Lokal)
1. Buka folder `MY_QURANI_WEB` di **VS Code**.
2. Jalankan dengan ekstensi **Live Server** (*Klik kanan `index.html` → Open with Live Server*) atau jalankan static server lokal (mis. `npx serve .`).
   *(Penting: Jangan buka `index.html` langsung via `file:///`, karena ES Module `<script type="module">` membutuhkan HTTP server seperti Live Server atau GitHub Pages.)*
3. Login dengan akun Ketua awal:
   - **Username:** `TUBAGUS`
   - **Password:** `28032007`

## Cara Deploy ke GitHub Pages
1. Buat repository baru di GitHub (mis. `my-qurani`).
2. Upload/push seluruh isi folder `MY_QURANI_WEB` ke branch `main`.
3. Di repository GitHub, buka **Settings → Pages**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)` → klik **Save**.
4. Tunggu ~1 menit lalu buka URL GitHub Pages (`https://<username>.github.io/my-qurani/`) dan aplikasi langsung aktif terhubung ke database PostgreSQL Supabase!
