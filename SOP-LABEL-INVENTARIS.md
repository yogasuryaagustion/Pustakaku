# SOP Label Inventaris Buku

**Untuk:** petugas sirkulasi · **Alat:** printer A4, kertas stiker label 3 × 8 (24 label/lembar), barcode gun 1D USB (mode keyboard/HID)

Tujuan: setiap buku fisik punya label yang nomornya **sama persis** dengan nomor inventaris di sistem, sehingga dapat dipindai saat peminjaman.

> Versi siap cetak A4 satu halaman: [`SOP-LABEL-INVENTARIS-A4.pdf`](./SOP-LABEL-INVENTARIS-A4.pdf)

---

## 1. Cetak label Code 128

1. Buka **Katalog & Inventaris → Inventaris → Salinan Buku**, lalu klik **Cetak Label**.
   (Alamat langsung: `/inventaris/label`.)
2. Pada **Bentuk kode**, pilih **Barcode 1D (Code 128)** — bukan QR, jika alatnya barcode gun 1D.
3. Persempit daftar bila perlu: isi **Cari judul atau nomor inventaris**, atau pilih **Rak**. Klik **Tampilkan semua** untuk kembali.
4. Periksa pratinjau: **nomor inventaris** dan **judul** pada label harus sesuai buku yang akan ditempeli.
5. Klik **Cetak label**. Di dialog printer pilih:
   - kertas **A4**, skala **100% / ukuran aktual** (jangan “Fit to page”);
   - **nonaktifkan header/footer** browser;
   - margin minimum.
6. Cetak percobaan **1 lembar** dulu, lalu cocokkan satu label dengan bukunya sebelum mencetak banyak.

## 2. Tempel label pada salinan yang benar

1. Ambil buku fisik, cocokkan **judul** dan **nomor inventaris** pada label dengan data di layar **Salinan Buku**.
2. Satu label = **satu salinan fisik**. Buku dengan 3 salinan harus punya 3 nomor berbeda.
3. Tempel di samping barcode ISBN (jangan menutupinya), pada posisi yang mudah dijangkau scanner — biasanya sampul belakang bagian bawah.
4. Tekan hingga menempel rata. Jangan memindahkan label ke buku lain dan jangan memakai ulang label lama.
5. Jika nomor di sistem diubah setelah label dicetak, **cetak ulang** label buku tersebut.

## 3. Uji scan di halaman Peminjaman

1. Buka **Peminjaman & Pengembalian**, mulai **Transaksi Peminjaman**.
2. Tahap **Anggota**: tempelkan kartu RFID ke reader, atau pilih anggota manual, lalu **Lanjut ke Buku**.
3. Tahap **Buku**: klik kolom **Scan barcode buku** (kursor harus aktif di kolom itu).
4. Arahkan barcode gun ke label inventaris. Scanner mengetik kode dan menekan Enter otomatis.
5. Berhasil jika muncul panel hijau **“Buku berhasil dipindai”** dengan **judul yang benar** dan nomornya.
6. Untuk uji coba, jangan simpan transaksi — tutup modal dengan **Batal**, atau keluarkan buku dari daftar sebelum menyimpan.
7. Ulangi untuk 2–3 buku lain. Jika semuanya muncul, label siap dipakai.

## 4. Jika nomor tidak cocok

| Gejala | Penyebab | Tindakan |
|---|---|---|
| “Barcode … tidak terdaftar di inventaris” | Nomor tidak ada di sistem, salah ketik, atau label milik buku lain | Buka **Salinan Buku**, cari nomor tersebut. Jika tidak ada, cocokkan label dengan salinannya; jika salah tempel, pindahkan/ cetak ulang. |
| Hasil scan berbeda dengan nomor di sistem (mis. `001` vs `INV-0001`) | Format/awalan berbeda, spasi, atau nol di depan hilang | Samakan salah satu: ubah **Nomor inventaris** lewat **Ubah** agar sama dengan label fisik (kode harus unik), **atau** cetak label baru sesuai nomor sistem. |
| Scanner membaca `978…` / `979…` | Yang dipindai barcode **ISBN** penerbit | Pindai label inventaris, bukan ISBN. ISBN tidak bisa dipakai untuk peminjaman. |
| “Data duplikat” saat menyimpan nomor | Nomor sudah dipakai salinan lain | Gunakan nomor unik; periksa daftar salinan dan cetak label yang benar. |
| Buku tidak bisa dipinjam | Status salinan bukan **tersedia**, atau judul diarsipkan | Selesaikan pengembalian/perbaikan status lebih dulu; buku arsip tidak dapat dipinjam. |
| Scanner tidak mengeluarkan teks | Mode bukan HID/keyboard, atau Code 128 tidak aktif | Uji scan ke Notepad. Jika tidak muncul, aktifkan mode keyboard dan symbology Code 128 pada panduan scanner. |

**Aturan penting:** jangan mengubah nomor inventaris tanpa mencetak ulang labelnya, dan jangan memakai satu nomor untuk dua buku. Setelah perbaikan, ulangi **Langkah 3** pada buku yang diperbaiki.
