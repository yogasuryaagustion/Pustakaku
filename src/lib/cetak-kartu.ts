"use client";

// Pembuatan PDF kartu anggota ukuran ID-1 (85,6 × 53,98 mm).
//
// Dipakai tiga tempat:
//   * halaman anggota (`/anggota/kartu`) untuk kartu sendiri;
//   * popup kartu di halaman kelola anggota (satu kartu);
//   * cetak massal di halaman kelola anggota (grid A4 siap potong).
//
// jsPDF (±300 KB) dimuat dinamis agar tidak membebani halaman lain, dan QR
// dibuat di sini (bukan oleh pemanggil) supaya semua pemakai menghasilkan
// berkas yang sama.

import QRCode from "qrcode";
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

async function kodeKartu(nomor: string): Promise<{ qr: string; barcode: string }> {
  const [qr, barcode] = await Promise.all([
    QRCode.toDataURL(nomor, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 256,
      color: { dark: "#102a2a", light: "#ffffff" },
    }),
    pngCode128(nomor),
  ]);
  return { qr, barcode };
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
  kode: { qr: string; barcode: string },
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
  pdf.text(pdf.splitTextToSize(kartu.nama, 38).slice(0, 2), x + 30, y + 23);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.setTextColor(90, 105, 118);
  pdf.text("NOMOR ANGGOTA", x + 30, y + 30);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor(...brand);
  pdf.text(kartu.nomorAnggota, x + 30, y + 35);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.setTextColor(90, 105, 118);
  // Jenis dan tanggal bergabung digabung satu baris agar ruang di bawahnya
  // cukup untuk barcode 1D yang terbaca barcode gun.
  pdf.text(
    `${kartu.jenis} · Bergabung ${tanggal(kartu.bergabungPada)}`,
    x + 30,
    y + 39.5,
  );
  // Lebar 33 mm menjaga lebar modul ±0,25 mm pada kartu ukuran asli.
  pdf.addImage(kode.barcode, "PNG", x + 30, y + 41.2, 33, 5.75, undefined, "FAST");

  pdf.addImage(kode.qr, "PNG", x + 67, y + 15, 14, 14, undefined, "FAST");
  pdf.setTextColor(...brand);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7);
  pdf.text(statusAnggota(kartu).toUpperCase(), x + 74, y + 34, { align: "center" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(5.5);
  pdf.setTextColor(90, 105, 118);
  pdf.text("Tunjukkan kartu kepada petugas", x + 74, y + 39, {
    align: "center",
    maxWidth: 24,
  });
  pdf.text("QR berisi nomor anggota; bukan bukti check-in", x + 74, y + 44, {
    align: "center",
    maxWidth: 25,
  });
}

/**
 * Membuat & mengunduh PDF satu kartu (ukuran kartu asli, bukan A4). QR dan
 * barcode dibuat di sini, termasuk untuk pratinjau admin yang tidak
 * menyiapkannya lebih dulu.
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
  /** Anggota yang dilewati karena nomor bukan AGT-xxxx (QR tidak valid). */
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
  // Nomor di luar format AGT tidak punya QR yang bisa divalidasi kiosk, jadi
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
