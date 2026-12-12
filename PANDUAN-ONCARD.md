# Panduan Integrasi OnCard

Panduan singkat untuk petugas/admin: mengisi kredensial dengan aman, menguji
Pratinjau memakai data nyata, dan membaca hasil sinkronisasi.

Halaman: **Integrasi OnCard** (`/admin/integrasi`). Butuh izin `integrasi.kelola`.

---

## 1. Mengisi kredensial dengan aman

Kredensial OnCard adalah kunci akses ke data seluruh siswa. Perlakukan seperti
kata sandi admin.

### Langkah

1. Minta **Base URL** dan **API Key** dari pengelola OnCard sekolah.
2. Buka berkas `.env.local` di server/aplikasi (bukan lewat halaman admin — tidak
   ada formulir kunci di UI, dan itu memang disengaja).
3. Isi tiga baris berikut:

   ```dotenv
   ONCARD_BASE_URL=https://api.oncard.sch.id
   ONCARD_API_KEY=xxxxxxxxxxxxxxxx
   ONCARD_MOCK=
   ```

   - `ONCARD_BASE_URL` — alamat API vendor, tanpa garis miring di akhir.
   - `ONCARD_API_KEY` — kunci rahasia, dikirim sebagai `Authorization: Bearer <kunci>`.
   - `ONCARD_MOCK=` — **harus kosong** untuk data nyata. Nilai `1` berarti memakai
     data contoh di memori dan penulisan ke database sengaja dimatikan.
4. Simpan, lalu **restart** aplikasi (`npm run dev` saat pengembangan). Next.js
   hanya membaca env saat start — tanpa restart, halaman tetap "Belum dikonfigurasi".
5. Buka `/admin/integrasi`. Kondisi yang benar: **Sumber: API OnCard · siap ·
   penulisan aktif**, menampilkan Base URL yang dipakai dan jumlah pemetaan.

### Aturan keamanan

| Lakukan | Jangan |
|---|---|
| Simpan di `.env.local` (sudah masuk `.gitignore` lewat `.env*`) | Menempelkan kunci di chat, tiket, atau grup WhatsApp |
| Beri nama variabel tanpa prefiks `NEXT_PUBLIC_` | Membuat `NEXT_PUBLIC_ONCARD_API_KEY` — nilai itu terkirim ke browser |
| Isi kunci langsung di berkas oleh orang yang berwenang | Mengirim kunci lewat commit, screenshot, atau email |
| Ganti (rotate) kunci bila pernah bocor atau terkirim ke chat | Memakai kunci demo/vendor lain di database produksi |

Kunci hanya dibaca di sisi server (route `/api/integrasi/oncard/sync`). Untuk
memastikan: buka DevTools → Network saat menekan Pratinjau; tidak boleh ada
permintaan dari browser ke `api.oncard.*` dan kunci tidak boleh muncul di
response mana pun.

Bila vendor memakai whitelist IP, daftarkan IP server aplikasi lebih dulu.
Dari laptop dengan IP dinamis, kunci yang benar pun bisa ditolak.

---

## 2. Menguji Pratinjau dengan data nyata

**Pratinjau tidak mengubah database.** Ia hanya menarik data OnCard, mencocokkan,
lalu menampilkan apa yang *akan* terjadi. Lakukan ini setiap kali sebelum menulis.

1. Pastikan status hijau dan tombol **Pratinjau** aktif (bukan abu-abu).
2. Tekan **Pratinjau**. Tombol berubah "Memuat pratinjau…".
3. Baca lima kartu ringkasan: **Baru, Diperbarui, Sama, Bentrok, Gagal**.
4. Buka tab **Bentrok & gagal** lebih dulu — itu satu-satunya bagian yang menuntut
   keputusan. Periksa kolom keterangan pada tiap baris.
5. Baru setelah itu periksa **Semua** untuk melihat keseluruhan tarikan.
6. Bandingkan angka **total** dengan perkiraan jumlah siswa di OnCard.

Yang perlu diketahui saat menguji:

- **Batas halaman 20 × 100 baris = maksimal 2.000 siswa** per tarikan. Bila
  melebihi, akan muncul catatan bahwa hasil dipotong; Tulis hanya memproses yang
  tampil. Untuk sekolah besar, tarik bertahap.
- Daftar baris di layar dibatasi 200 baris pertama, tetapi angka ringkasan
  dihitung dari seluruh hasil.
- Timeout tiap permintaan ke OnCard 8 detik; galat 429/5xx dicoba ulang otomatis.
- Bila muncul "Belum dikonfigurasi": env belum terbaca (lupa restart) atau salah
  nama variabel.
- Bila muncul "Hanya pratinjau" dan Tulis nonaktif: `ONCARD_MOCK=1` masih aktif.
- Bila muncul galat 401/403: kunci salah, kedaluwarsa, atau IP belum diizinkan.
- Bila galat menyebut migrasi: tabel `anggota_oncard` belum ada di database itu.
  Jalankan dua migrasi OnCard di Supabase **SQL Editor**, berurutan dan
  masing-masing satu kali Run:
  `supabase/migrations/202611130001_anggota_oncard.sql` lalu
  `supabase/migrations/202611160001_oncard_buat_anggota.sql`. Urutannya wajib:
  migrasi kedua memakai tabel, kolom, izin, dan `nomor_anggota_baru()` yang
  dibuat migrasi pertama.

Setelah Pratinjau terlihat wajar (tidak ada kegagalan massal, bentrok bisa
dijelaskan), baru tekan **Tulis ke database** dan setujui dialog konfirmasi.
Setelah menulis, halaman otomatis memuat ulang status: **Sinkron terakhir**
terisi dan **Pemetaan tersimpan** bertambah.

---

## 3. Membaca status hasil

Urutan pencocokan yang dipakai sistem (mengikat, tidak bisa diubah dari UI):

1. **ID OnCard** yang sudah punya pemetaan — selalu menang.
2. **NIS** yang sudah dipetakan — dianggap bentrok, bukan pindah pemetaan.
3. **Email** anggota yang belum punya kartu — jalur cadangan.
4. Tidak ada yang cocok — dianggap siswa baru.

| Status | Arti | Kapan muncul | Yang harus dilakukan |
|---|---|---|---|
| **Baru** (teal) | Pemetaan kartu belum ada | Kartu ini belum pernah dipetakan. Dua kemungkinan: (a) anggota lokal ditemukan lewat email → hanya pemetaannya yang ditambahkan; (b) tidak ada anggota sama sekali → saat Tulis dibuatkan anggota + kartu `AGT-xxxx` baru (ditandai "anggota baru") | Tidak ada, kecuali Anda tidak ingin siswa itu punya akun perpustakaan — periksa dulu di tab Semua |
| **Diperbarui** (biru) | Pemetaan ada, identitas berbeda | Ada kolom yang berubah; kolom `ubah` menyebut fieldnya (mis. `nama`, `telepon`, `alamat`, `jenis`, `aktif`) | Cek apakah perubahan itu wajar (mis. koreksi ejaan nama). Bila tidak, perbaiki di OnCard dulu, jangan ditulis |
| **Sama** (abu) | Pemetaan ada, tidak ada beda | Data OnCard dan perpustakaan sudah identik | Tidak ada. Status ini tanda sinkronisasi sebelumnya berhasil |
| **Bentrok** (kuning) | Perlu keputusan petugas; **tidak** ditulis | NIS sudah terhubung ke kartu lain · NIS muncul ganda di data OnCard · ID OnCard muncul ganda · email anggota sudah memakai kartu lain · pemetaan menunjuk anggota yang sudah dihapus | Baca keterangannya (nomor `AGT` dan ID OnCard lawannya disebut). Perbaiki data sumber di OnCard (NIS ganda, email ganda), atau selesaikan manual di database. Baris ini tetap dilewati sampai beres |
| **Gagal** (merah) | Data tidak lolos aturan dan **tidak** ditulis | ID OnCard kosong · NIS kosong · nama < 3 karakter · UID kartu tidak valid (harus 4–64 huruf/angka, tanpa spasi) · galat saat menulis | Betulkan di OnCard, lalu Pratinjau ulang. Untuk UID, minta vendor mengirim format yang benar (mis. `RF-0001`, bukan `AB`) |

Catatan penting:

- **"Baru" bukan berarti anggotanya baru.** Pada anggota lama, "Baru" hanya berarti
  pemetaannya belum ada. Lihat kolom nomor anggota: bila terisi `AGT-…`, anggotanya
  sudah ada.
- **Bentrok ≠ data rusak.** Sistem sengaja tidak menebak; dua kartu tidak boleh
  menunjuk satu anggota tanpa keputusan manusia.
- **Field yang disalin hanya**: nama, telepon, alamat, jenis, dan pengaktifan.
  Email dan nomor anggota **tidak pernah** diubah oleh OnCard (email adalah kunci
  login). Foto tidak disalin.
- **Penonaktifan tidak diikuti.** Siswa yang dinonaktifkan di OnCard tidak otomatis
  diblokir meminjam di perpustakaan; itu keputusan petugas.
- **Perubahan petugas tidak ditimpa.** Bila identitas diubah manual saat proses
  berjalan, penulisan melewatinya.
- **NIS, kelas, dan status siswa disimpan** di tabel `anggota` (migrasi
  `202611280001_anggota_akademik.sql`) sehingga pencarian NIS dan halaman anggota
  tidak perlu membaca tabel pemetaan.

---

## 4. Bila perlu mengulang dari nol

Penulisan bersifat idempoten: Pratinjau/Tulis berikutnya pada data yang sama akan
menghasilkan **Sama**, bukan duplikat. Karena itu mengulang sinkronisasi aman.

Untuk berhenti memakai OnCard sementara: kosongkan `ONCARD_BASE_URL` dan
`ONCARD_API_KEY`, restart. Halaman kembali "Belum dikonfigurasi"; data pemetaan
dan anggota yang sudah dibuat **tetap ada** dan tidak terpengaruh.

---

## 5. Memakai API akademik sekolah sendiri (bukan OnCard)

Selain OnCard, aplikasi bisa menarik data siswa dari API sekolah sendiri.
Kontrak datanya sama: NIS, nama, kelas, status aktif, UID kartu (opsional).

1. Isi env berikut lalu restart:

   ```dotenv
   AKADEMIK_PENYEDIA=http
   AKADEMIK_BASE_URL=https://api.sekolah.id
   AKADEMIK_API_KEY=xxxxxxxxxxxxxxxx
   AKADEMIK_ENDPOINT=/siswa
   ```

   Bila vendor memakai header lain, tambahkan `AKADEMIK_KEY_HEADER=X-API-Key`
   dan kosongkan `AKADEMIK_KEY_PREFIX`.
2. Respons yang diterima: array polos, atau `{ data | siswa | students | anggota }`.
   Halaman dibaca dengan `page` & `limit`; bila tidak ada `meta.has_more`, halaman
   yang tidak penuh dianggap terakhir.
3. Buka `/admin/integrasi` — label berubah menjadi **Sumber: API akademik**.
   Alur Pratinjau dan Tulis sama persis dengan OnCard.
4. Bila nama field API berbeda, sesuaikan pemetaan di
   `src/lib/akademik/http.ts` fungsi `keSiswa` (satu tempat, tanpa mengubah route).

### Sinkronisasi terjadwal

Penjadwal tidak memakai cookie sesi. Isi `AKADEMIK_SYNC_TOKEN` (minimal 16
karakter) di server, lalu panggil endpoint netral berikut dari cron:

```bash
curl -X POST https://perpustakaan.sekolah.id/api/integrasi/akademik/sinkron \
  -H "Authorization: Bearer $AKADEMIK_SYNC_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"tulis":true}'
```

- Tanpa token yang cocok, endpoint tetap hanya menerima sesi pengguna dengan izin
  `integrasi.kelola`.
- `{"tulis":false}` menjalankan pratinjau; `{"updatedSince":"2026-01-01T00:00:00Z"}`
  menarik perubahan sejak tanggal itu.
- Jalur ini memakai kunci service role, jadi `SUPABASE_SERVICE_ROLE_KEY` wajib
  terisi di server.
