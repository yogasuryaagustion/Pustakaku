"use client";

// Pembuatan PDF kartu anggota ukuran ID-1 (85,6 × 53,98 mm).
//
// Dipakai tiga tempat:
//   * halaman anggota (`/anggota/kartu`) untuk kartu sendiri;
//   * popup kartu di halaman kelola anggota (satu kartu);
//   * cetak massal di halaman kelola anggota (grid A4 siap potong).
//
// jsPDF (±300 KB) dimuat dinamis agar tidak membebani halaman lain, dan
// barcode dibuat di sini (bukan oleh pemanggil) supaya semua pemakai
// menghasilkan berkas yang sama. Kartu memakai barcode Code 128 saja — tanpa
// QR — agar sama dengan pratinjau di layar.

import type { jsPDF } from "jspdf";
import { payloadQrAnggota, statusAnggota, UKURAN_KARTU } from "./kartu";
import { pngCode128 } from "./barcode-kartu";

export type DataKartuCetak = {
  nama: string;
  nomorAnggota: string;
  jenis: string;
  bergabungPada?: string;
  aktif: boolean;
  foto?: string | null;
  /** Identitas akademik: pil "NIS" di bawah nomor anggota. */
  nis?: string | null;
  /** Sekolah/instansi asal: pil "INSTANSI" di sebelahnya. */
  instansi?: string | null;
};

const FORMAT_TANGGAL = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function tanggal(iso?: string): string {
  if (!iso) return "—";
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? iso : FORMAT_TANGGAL.format(date);
}

/** Warna aksen aktif (tema admin) sebagai RGB untuk jsPDF. */
function warnaBrand(): [number, number, number] {
  const mentah = getComputedStyle(document.documentElement)
    .getPropertyValue("--brand")
    .trim();
  const cocok = /^#?([0-9a-f]{6})$/i.exec(mentah);
  const n = cocok ? parseInt(cocok[1], 16) : 0x35bb82;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Aksen kartu + versi mudanya (dicampur putih untuk latar avatar inisial). */
function warnaKartu(): { brand: [number, number, number]; muda: [number, number, number] } {
  const brand = warnaBrand();
  return {
    brand,
    muda: brand.map((v) => Math.round(v + (255 - v) * 0.88)) as [
      number,
      number,
      number,
    ],
  };
}

/** Memotong teks agar muat satu baris pada lebar tertentu (dengan elipsis). */
function potongTeks(
  pdf: jsPDF,
  teks: string,
  lebarMaks: number,
): string {
  if (pdf.getTextWidth(teks) <= lebarMaks) return teks;
  let hasil = teks;
  while (hasil.length > 1 && pdf.getTextWidth(`${hasil}…`) > lebarMaks) {
    hasil = hasil.slice(0, -1);
  }
  return `${hasil}…`;
}

/** Barcode Code 128 (PNG) nomor anggota — satu-satunya kode pada kartu. */
async function kodeKartu(nomor: string): Promise<string> {
  return pngCode128(nomor);
}

/**
 * Menggambar satu kartu pada posisi (x, y) di halaman PDF. Semua ukuran dalam
 * milimeter; `x`/`y` adalah sudut kiri-atas kartu.
 */
function gambarKartu(
  pdf: jsPDF,
  kartu: DataKartuCetak,
  x: number,
  y: number,
  namaPerpustakaan: string,
  barcode: string,
  warna: { brand: [number, number, number]; muda: [number, number, number] },
) {
  const { brand, muda: brandMuda } = warna;

  pdf.setFillColor(...brand);
  pdf.roundedRect(x, y, UKURAN_KARTU.lebar, UKURAN_KARTU.tinggi, 2, 2, "F");
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(
    x + 3,
    y + 3,
    UKURAN_KARTU.lebar - 6,
    UKURAN_KARTU.tinggi - 6,
    2,
    2,
    "F",
  );
  pdf.setFillColor(...brand);
  pdf.rect(x + 3, y + 3, 2, UKURAN_KARTU.tinggi - 6, "F");

  pdf.setTextColor(...brand);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(12);
  pdf.text(namaPerpustakaan.slice(0, 32), x + 9, y + 11);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(6.5);
  pdf.setTextColor(90, 105, 118);
  pdf.text("KARTU KEANGGOTAAN", x + 9, y + 15);

  try {
    if (kartu.foto?.startsWith("data:image/")) {
      pdf.addImage(kartu.foto, "JPEG", x + 9, y + 19, 17, 17, undefined, "FAST");
    } else {
      pdf.setFillColor(...brandMuda);
      pdf.circle(x + 17.5, y + 27.5, 8.5, "F");
      pdf.setTextColor(...brand);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(15);
      pdf.text(kartu.nama.trim().charAt(0).toUpperCase() || "?", x + 17.5, y + 30, {
        align: "center",
      });
    }
  } catch {
    pdf.setFillColor(...brandMuda);
    pdf.circle(x + 17.5, y + 27.5, 8.5, "F");
    pdf.setTextColor(...brand);
    pdf.setFontSize(14);
    pdf.text(kartu.nama.trim().charAt(0).toUpperCase() || "?", x + 17.5, y + 30, {
      align: "center",
    });
  }

  pdf.setTextColor(24, 34, 51);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.text(pdf.splitTextToSize(kartu.nama, 46).slice(0, 2), x + 30, y + 23);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.setTextColor(90, 105, 118);
  pdf.text("NOMOR ANGGOTA", x + 30, y + 30);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor(...brand);
  pdf.text(kartu.nomorAnggota, x + 30, y + 35);

  // Pil identitas (NIS, INSTANSI) mengikuti pratinjau di layar. Ruangnya dari
  // kolom kanan sampai tepi dalam kartu; sisanya dipotong dengan elipsis.
  // Tanpa NIS/instansi, barisnya diisi data keanggotaan yang selalu ada agar
  // sama dengan pratinjau dan tidak menyisakan ruang kosong.
  const pilIdentitas: { label: string; nilai: string }[] = [];
  if (kartu.nis?.trim()) {
    pilIdentitas.push({ label: "NIS", nilai: kartu.nis.trim() });
  }
  if (kartu.instansi?.trim()) {
    pilIdentitas.push({ label: "INSTANSI", nilai: kartu.instansi.trim() });
  }
  const pil = pilIdentitas.length
    ? pilIdentitas
    : [
        { label: "JENIS", nilai: kartu.jenis },
        { label: "BERGABUNG", nilai: tanggal(kartu.bergabungPada) },
      ];

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(5.6);
  const tepiKanan = x + UKURAN_KARTU.lebar - 9;
  let pilX = x + 30;
  for (const { label, nilai } of pil) {
    const sisa = tepiKanan - pilX;
    if (sisa < 8) break;
    const teks = potongTeks(pdf, `${label}  ${nilai}`, sisa - 2.6);
    const lebar = Math.min(pdf.getTextWidth(teks) + 2.6, sisa);
    pdf.setFillColor(...brandMuda);
    pdf.roundedRect(pilX, y + 36.5, lebar, 4.4, 2.2, 2.2, "F");
    pdf.setTextColor(...brand);
    pdf.text(teks, pilX + 1.3, y + 39.6);
    pilX += lebar + 1.6;
  }
  // Barcode selebar kolom kanan (±46 mm) menjaga lebar modul ±0,35 mm pada
  // kartu ukuran asli, jadi lebih mudah dibaca barcode gun.
  pdf.addImage(barcode, "PNG", x + 30, y + 41.5, 46, 8.01, undefined, "FAST");

  // Status di kanan atas menggantikan blok QR lama.
  pdf.setTextColor(...brand);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7);
  pdf.text(statusAnggota(kartu).toUpperCase(), x + UKURAN_KARTU.lebar - 9, y + 11, {
    align: "right",
  });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(5.5);
  pdf.setTextColor(90, 105, 118);
  pdf.text("Tunjukkan kartu kepada petugas", x + UKURAN_KARTU.lebar - 9, y + 15, {
    align: "right",
  });
}

/**
 * Membuat & mengunduh PDF satu kartu (ukuran kartu asli, bukan A4). Barcode
 * dibuat di sini, termasuk untuk pratinjau admin yang tidak menyiapkannya
 * lebih dulu.
 */
export async function unduhKartuPdf(
  kartu: DataKartuCetak,
  namaPerpustakaan = "PustakaKu",
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: [UKURAN_KARTU.lebar, UKURAN_KARTU.tinggi],
    compress: true,
  });

  gambarKartu(
    pdf,
    kartu,
    0,
    0,
    namaPerpustakaan,
    await kodeKartu(payloadQrAnggota(kartu.nomorAnggota)),
    warnaKartu(),
  );

  pdf.save(`kartu-${kartu.nomorAnggota.toLowerCase()}.pdf`);
}

export type HasilCetakMassal = {
  /** Kartu yang benar-benar digambar ke PDF. */
  jumlah: number;
  /** Anggota yang dilewati karena nomor bukan AGT-xxxx (barcode tidak valid). */
  dilewati: number;
};

/** Tata letak A4: 2 kolom × 5 baris = 10 kartu per halaman, ada garis potong. */
const PER_BARIS = 2;
const BARIS_PER_HALAMAN = 5;
const PER_HALAMAN = PER_BARIS * BARIS_PER_HALAMAN;
const JARAK = 4;

/**
 * Cetak massal: satu PDF A4 berisi grid kartu ID-1 siap potong. Dipakai
 * setelah sinkronisasi awal, saat mencetak kartu satu per satu terlalu lambat.
 */
export async function unduhKartuMassalPdf(
  daftar: DataKartuCetak[],
  namaPerpustakaan = "PustakaKu",
): Promise<HasilCetakMassal> {
  // Nomor di luar format AGT tidak punya barcode yang bisa divalidasi kiosk, jadi
  // kartunya dilewati — satu nomor lama tidak boleh menggagalkan seluruh PDF.
  // Nomor yang valid disimpan sekali agar tidak divalidasi dua kali.
  const siap: { kartu: DataKartuCetak; nomor: string }[] = [];
  for (const kartu of daftar) {
    try {
      siap.push({ kartu, nomor: payloadQrAnggota(kartu.nomorAnggota) });
    } catch {
      // Dilewati; dihitung lewat selisih di bawah.
    }
  }

  const dilewati = daftar.length - siap.length;
  if (siap.length === 0) {
    throw new Error(
      "Tidak ada nomor anggota berformat AGT-xxxx yang bisa dicetak.",
    );
  }

  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });

  // Grid dipusatkan di kertas, baik horizontal maupun vertikal, supaya margin
  // atas/bawah sama dan tetap di luar area cetak printer (≥5 mm).
  const lebarTotal = PER_BARIS * UKURAN_KARTU.lebar + (PER_BARIS - 1) * JARAK;
  const tinggiTotal =
    BARIS_PER_HALAMAN * UKURAN_KARTU.tinggi + (BARIS_PER_HALAMAN - 1) * JARAK;
  const mulaiX = (210 - lebarTotal) / 2;
  const mulaiY = (297 - tinggiTotal) / 2;

  const warna = warnaKartu();

  // Warna garis potong cukup diatur sekali; jsPDF menyimpannya antar-halaman.
  pdf.setDrawColor(185);
  pdf.setLineWidth(0.1);

  for (let i = 0; i < siap.length; i++) {
    if (i > 0 && i % PER_HALAMAN === 0) pdf.addPage();

    const posisi = i % PER_HALAMAN;
    const kolom = posisi % PER_BARIS;
    const baris = Math.floor(posisi / PER_BARIS);
    const x = mulaiX + kolom * (UKURAN_KARTU.lebar + JARAK);
    const y = mulaiY + baris * (UKURAN_KARTU.tinggi + JARAK);

    const { kartu, nomor } = siap[i];
    const kode = await kodeKartu(nomor);
    gambarKartu(pdf, kartu, x, y, namaPerpustakaan, kode, warna);

    // Garis potong tipis di sekeliling kartu.
    pdf.rect(x, y, UKURAN_KARTU.lebar, UKURAN_KARTU.tinggi);
  }

  pdf.save(`kartu-anggota-${siap.length}.pdf`);
  return { jumlah: siap.length, dilewati };
}
