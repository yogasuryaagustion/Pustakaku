# Paket demo integrasi OnCard

Data contoh untuk mencoba `/admin/integrasi` tanpa akun OnCard sungguhan:
anggota perpustakaan di-seed ke Supabase, lalu server tiruan mengirim data
"vendor" lewat HTTP sehingga tombol **Tulis ke database** benar-benar menulis.

Butuh migrasi `supabase/migrations/202611130001_anggota_oncard.sql` dan
`202611160001_oncard_buat_anggota.sql` sudah diterapkan.

## Nilai yang diharapkan

Anggota lokal (tabel `anggota`) memakai nomor `AGT-9xxx` karena QR/barcode kartu
hanya menerima format `AGT-xxxx`. Rentang 9xxx dipilih agar tidak bertabrakan
dengan nomor urut sungguhan.

| Nomor | Nama | Email |
| --- | --- | --- |
| `AGT-9001` | Aisyah Nur | `aisyah.demo@contoh.sch.id` |
| `AGT-9002` | Muhammad Rizky Pratama | `rizky.demo@contoh.sch.id` |
| `AGT-9003` | Siti Halimah | `siti.demo@contoh.sch.id` |
| `AGT-9004` | Guru Pembina | `pembina.demo@contoh.sch.id` |

Sisi OnCard memakai NIS `DEMO2024001`–`DEMO2024006` dan `DEMO2024999` (dipakai
dua kartu), dengan UID `RF-DEMO-0001`–`RF-DEMO-0005`, `RF-DEMO-0007`, dan
`RF-DEMO-0008`. Baris `oc-demo-06` sengaja memakai UID `AB` yang tidak valid.

## 8 baris skenario

| # | ID OnCard | Nama | Hasil yang diharapkan |
| --- | --- | --- | --- |
| 1 | `oc-demo-01` | Aisyah Nur Fadilah | `diperbarui`: nama, telepon, alamat disalin |
| 2 | `oc-demo-02` | Muhammad Rizky Pratama | `diperbarui`: hanya `aktif` (false → true) |
| 3 | `oc-demo-03` | Siti Halimah | `diperbarui`: telepon lokal dipertahankan (vendor tidak mengirim) |
| 4 | `oc-demo-04` | Guru Pembina | `diperbarui`: jenis `Guru` → `Staf` |
| 5 | `oc-demo-05` | Budi Tanpa Akun | `baru`: anggota + kartu dibuat otomatis (email kosong) |
| 6 | `oc-demo-06` | Kartu Rusak | `gagal`: UID `AB` terlalu pendek |
| 7 | `oc-demo-07` | Siswa Ganda A | `bentrok`: NIS `DEMO2024999` dipakai dua kartu |
| 8 | `oc-demo-08` | Siswa Ganda B | `bentrok`: pasangan baris 7 |

Menjalankan sinkronisasi dua kali membuat baris 1–5 berstatus `sama` pada
putaran kedua, jadi sifat idempotennya ikut terlihat.

## Langkah pakai

```bash
# 1. Seed / segarkan anggota demo (butuh .env.local)
npm run demo:oncard:seed

# 2. Jalankan server tiruan OnCard di :4020 (terminal terpisah)
npm run demo:oncard:server

# 3. Restart `npm run dev`, buka /admin/integrasi → Pratinjau → Tulis
```

Isi `.env.local` untuk demo:

```dotenv
ONCARD_BASE_URL=http://localhost:4020
ONCARD_API_KEY=demo-123
ONCARD_MOCK=
```

`ONCARD_MOCK=` harus kosong agar route memakai HTTP, bukan data di memori.
`ONCARD_API_KEY` opsional; bila diisi, nilainya harus sama dengan
`DEMO_ONCARD_KEY` milik server (bawaan skrip: `demo-123`). Port server bisa
diganti lewat `DEMO_ONCARD_PORT`.

## Reset

```bash
npm run demo:oncard:reset          # hapus anggota demo saja
npm run demo:oncard:seed -- --ulang  # reset lalu seed lagi
```

Reset hanya menghapus anggota demo yang dikenal (termasuk Budi yang dibuat
otomatis, lewat pemetaan OnCard-nya), mengembalikan salinan buku yang dipinjam,
lalu menghapus baris peminjaman demo. Data perpustakaan lain tidak disentuh.
Setelah sinkronisasi, identitas anggota demo berubah mengikuti OnCard;
`--ulang` mengembalikannya ke nilai awal di `data.mjs`.
