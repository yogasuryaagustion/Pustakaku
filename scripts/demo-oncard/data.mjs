// Data paket demo integrasi OnCard.
//
// Satu tempat untuk DUA sisi yang harus cocok:
//   * `anggota` — baris yang di-seed ke tabel public.anggota (data perpustakaan).
//   * `oncard`  — baris yang dikirim server tiruan sebagai "vendor OnCard".
//
// Dipisah per pasangan supaya email/NIS tidak bisa drift: kalau salah satu
// diubah, keduanya terlihat berdampingan. Delapan baris di bawah sengaja
// memuat semua status yang perlu diperlihatkan di /admin/integrasi:
//
//   1. oc-demo-01  baru        + identitas diterapkan (nama, telepon, alamat)
//   2. oc-demo-02  baru        + pengaktifan anggota (aktif false → true)
//   3. oc-demo-03  baru        + dilewati: vendor tidak mengirim telepon
//   4. oc-demo-04  baru        + jenis dipetakan Guru → Staf
//   5. oc-demo-05  baru        + anggota & kartu BARU dibuat otomatis
//                              (email kosong → jalur pembuatan dari NIS)
//   6. oc-demo-06  gagal       (UID kartu terlalu pendek, ditolak route)
//   7. oc-demo-07  bentrok     } NIS sama pada dua kartu → petugas yang
//   8. oc-demo-08  bentrok     } memutuskan kartu mana yang berlaku
//
// Menjalankan sinkronisasi dua kali: putaran kedua menghasilkan `sama` untuk
// baris 1–5, jadi idempotensi juga terlihat. Anggota yang dibuat otomatis
// (Budi) ikut dihapus oleh `seed.mjs --reset` lewat pemetaan OnCard-nya.

const ANGGOTA = [
  {
    // Nama & kontak sengaja kosong/berbeda supaya penyalinan identitas terlihat.
    id: "d0000000-0000-4000-8000-000000000001",
    // Format AGT-xxxx wajib: QR/barcode kartu hanya menerima nomor anggota
    // sistem (validasi kiosk), jadi nomor demo memakai rentang 9xxx agar
    // tidak bertabrakan dengan urutan nomor sungguhan.
    nomor_anggota: "AGT-9001",
    nama: "Aisyah Nur",
    email: "aisyah.demo@contoh.sch.id",
    telepon: "",
    alamat: "",
    jenis: "Pelajar",
    aktif: true,
  },
  {
    // Anggota nonaktif: vendor mengaktifkan kembali → satu-satunya perubahan.
    id: "d0000000-0000-4000-8000-000000000002",
    nomor_anggota: "AGT-9002",
    nama: "Muhammad Rizky Pratama",
    email: "rizky.demo@contoh.sch.id",
    telepon: "0812-1111-0002",
    alamat: "Jl. Dago No. 2, Bandung",
    jenis: "Pelajar",
    aktif: false,
  },
  {
    // Vendor tidak mengirim telepon: nilai lokal tidak boleh terhapus.
    id: "d0000000-0000-4000-8000-000000000003",
    nomor_anggota: "AGT-9003",
    nama: "Siti Halimah",
    email: "siti.demo@contoh.sch.id",
    telepon: "0812-9999-0003",
    alamat: "",
    jenis: "Pelajar",
    aktif: true,
  },
  {
    // Jenis "Umum" di perpustakaan, vendor menyebut "Guru" → dipetakan ke Staf.
    id: "d0000000-0000-4000-8000-000000000004",
    nomor_anggota: "AGT-9004",
    nama: "Guru Pembina",
    email: "pembina.demo@contoh.sch.id",
    telepon: "0812-1111-0004",
    alamat: "Ruang Guru",
    jenis: "Umum",
    aktif: true,
  },
];

const ONCARD = [
  {
    id: "oc-demo-01",
    nis: "DEMO2024001",
    nama: "Aisyah Nur Fadilah",
    email: "aisyah.demo@contoh.sch.id",
    telepon: "0812-1111-0001",
    alamat: "Jl. Cihampelas No. 15, Bandung",
    kelas: "XI IPA 2",
    jenis: "Pelajar",
    uid_kartu: "RF-DEMO-0001",
    aktif: true,
    diperbarui_pada: "2026-11-10T02:15:00Z",
  },
  {
    id: "oc-demo-02",
    nis: "DEMO2024002",
    nama: "Muhammad Rizky Pratama",
    email: "rizky.demo@contoh.sch.id",
    telepon: "0812-1111-0002",
    alamat: "Jl. Dago No. 2, Bandung",
    kelas: "X IPS 1",
    jenis: "Pelajar",
    uid_kartu: "RF-DEMO-0002",
    aktif: true,
    diperbarui_pada: "2026-11-10T02:16:00Z",
  },
  {
    id: "oc-demo-03",
    nis: "DEMO2024003",
    nama: "Siti Halimah",
    email: "siti.demo@contoh.sch.id",
    telepon: null,
    alamat: null,
    kelas: "XII TKJ",
    jenis: "Pelajar",
    uid_kartu: "RF-DEMO-0003",
    aktif: true,
    diperbarui_pada: "2026-11-09T08:00:00Z",
  },
  {
    id: "oc-demo-04",
    nis: "DEMO2024004",
    nama: "Guru Pembina",
    email: "pembina.demo@contoh.sch.id",
    telepon: "0812-1111-0004",
    alamat: "Ruang Guru",
    jenis: "Guru",
    uid_kartu: "RF-DEMO-0004",
    aktif: true,
    diperbarui_pada: "2026-11-10T02:17:00Z",
  },
  {
    // Anggota baru: tidak ada di tabel anggota, email sengaja kosong untuk
    // menguji jalur pembuatan otomatis dari NIS. Kartu AGT dibuat database.
    id: "oc-demo-05",
    nis: "DEMO2024005",
    nama: "Budi Tanpa Akun",
    email: null,
    telepon: "0812-1111-0005",
    alamat: "Jl. Sukajadi No. 8, Bandung",
    kelas: "XII IPS 3",
    jenis: "Pelajar",
    uid_kartu: "RF-DEMO-0005",
    aktif: true,
    diperbarui_pada: "2026-11-10T02:18:00Z",
  },
  {
    // Gagal: email ada (milik Aisyah), tetapi UID "AB" tidak lolos validasi.
    id: "oc-demo-06",
    nis: "DEMO2024006",
    nama: "Kartu Rusak",
    email: "aisyah.demo@contoh.sch.id",
    uid_kartu: "AB",
    aktif: true,
    diperbarui_pada: "2026-11-10T02:19:00Z",
  },
  {
    // Bentrok: dua kartu memakai NIS yang sama. Sengaja tidak dibuatkan
    // anggota — nomor induk ganda harus diputuskan petugas.
    id: "oc-demo-07",
    nis: "DEMO2024999",
    nama: "Siswa Ganda A",
    email: "ganda.a@contoh.sch.id",
    kelas: "X MIPA 4",
    jenis: "Pelajar",
    uid_kartu: "RF-DEMO-0007",
    aktif: true,
    diperbarui_pada: "2026-11-10T02:20:00Z",
  },
  {
    id: "oc-demo-08",
    nis: "DEMO2024999",
    nama: "Siswa Ganda B",
    email: "ganda.b@contoh.sch.id",
    kelas: "X MIPA 5",
    jenis: "Pelajar",
    uid_kartu: "RF-DEMO-0008",
    aktif: true,
    diperbarui_pada: "2026-11-10T02:20:30Z",
  },
];

/** Baris yang di-seed ke tabel anggota. */
export const DEMO_ANGGOTA = ANGGOTA;

/** Baris yang dikirim server tiruan sebagai data vendor. */
export const DEMO_ONCARD = ONCARD;
