
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLibrary, useHelper, hariTerlambat } from "@/lib/library-context";
import { useBoleh } from "@/lib/auth";
import { useSistem } from "@/lib/sistem";
import { EmptyState, rupiah, SampulBuku, tanggalPanjang } from "@/components/ui";
import { Pagination } from "@/components/pagination";
import { GrafikTren } from "@/components/grafik-tren";
import { unduhXlsx, type LembarXlsx, type SelXlsx } from "@/lib/xlsx";
import { cetakHTML, eskapHTML } from "@/lib/cetak";
import type { PembayaranDenda, Peminjaman } from "@/lib/types";
// Menu Analitik digabung: Kunjungan & Presensi menjadi tab pertama halaman ini.
import { MonitoringKunjungan } from "@/components/monitoring-kunjungan";

type JenisLaporan = "sirkulasi" | "denda" | "kas" | "inventaris";

const LABEL_LAPORAN: Record<JenisLaporan, string> = {
  sirkulasi: "Laporan Sirkulasi Peminjaman Bulanan",
  denda: "Laporan Denda & Keuangan",
  kas: "Laporan Kas Tunai Denda",
  inventaris: "Laporan Inventaris Katalog Terkini",
};

interface BagianLaporan {
  judul: string;
  kolom: string[];
  baris: (string | number)[][];
}

interface IsiLaporan {
  ringkas: [string, string | number][];
  bagian: BagianLaporan[];
}

type TabLaporan = "kunjungan" | "buku" | "peminjaman";

// Jumlah baris per halaman tabel laporan — sama dengan daftar sirkulasi.
const PER_HALAMAN = 10;

// Satu daftar untuk chip filter DAN hitungan status, supaya tidak ada tahap
// pinjaman yang tampil di tab Semua tetapi tidak masuk kelompok mana pun.
const STATUS_LAPORAN = [
  "Semua",
  "Menunggu Konfirmasi",
  "Menunggu Verifikasi",
  "Dipinjam",
  "Terlambat",
  "Dikembalikan",
] as const;

type StatusLaporan = (typeof STATUS_LAPORAN)[number];

/** Status satu baris; "Semua" bukan status baris, jadi tidak termasuk. */
type StatusBarisPeminjaman = Exclude<StatusLaporan, "Semua">;

// Satu fungsi status untuk chip, kolom Status di ekspor/cetak, dan ringkasan,
// supaya pengelompokan di semua tempat memakai lima tahap yang sama.
function statusBarisPeminjaman(p: Peminjaman): StatusBarisPeminjaman {
  if (p.status === "Dikembalikan") return "Dikembalikan";
  if (p.status === "Menunggu Konfirmasi") return "Menunggu Konfirmasi";
  if (p.status === "Menunggu Verifikasi Pengembalian") {
    return "Menunggu Verifikasi";
  }
  if (p.status === "Terlambat") return "Terlambat";

  // Pinjaman berjalan yang lewat jatuh tempo dilaporkan sebagai Terlambat
  // walau catatannya masih berstatus Dipinjam.
  return hariTerlambat(p.tanggalKembali) > 0 ? "Terlambat" : "Dipinjam";
}

// Warna pil status tabel; labelnya selalu dari statusBarisPeminjaman di atas.
function kelasPilStatus(status: StatusBarisPeminjaman) {
  return status === "Terlambat"
    ? "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]"
    : status === "Menunggu Konfirmasi" || status === "Dipinjam"
      ? "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]"
      : status === "Menunggu Verifikasi"
        ? "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]"
        : "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]";
}

// Palet kategori untuk donut, legenda, dan tabel inventaris.
const WARNA_KATEGORI = [
  "#1F9A64",
  "#2FA8D8",
  "#3B7BE0",
  "#F0A93B",
  "#7A5AF8",
  "#D6455D",
  "#2FB7A0",
  "#8A9B94",
];

// Satu halaman laporan: jenis laporan dipilih dari dropdown, bukan tab.
type ModeLaporan =
  | "kunjungan"
  | "sirkulasi"
  | "denda"
  | "kas"
  | "inventaris";

const MODE_LAPORAN: { id: ModeLaporan; label: string }[] = [
  { id: "kunjungan", label: "Kunjungan & Presensi" },
  { id: "sirkulasi", label: "Sirkulasi Peminjaman" },
  { id: "denda", label: "Denda & Keuangan" },
  { id: "kas", label: "Kas Tunai Denda" },
  { id: "inventaris", label: "Inventaris Buku" },
];

function fmtID(iso: string, opt: Intl.DateTimeFormatOptions) {
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", opt);
}

function tanggalLokalISO(): string {
  const sekarang = new Date();

  const tahun = sekarang.getFullYear();
  const bulan = String(sekarang.getMonth() + 1).padStart(2, "0");
  const hari = String(sekarang.getDate()).padStart(2, "0");

  return `${tahun}-${bulan}-${hari}`;
}

export default function LaporanPage() {
  const { buku, peminjaman, siap } = useLibrary();
  const { cariBuku, cariAnggota, jumlahDipinjam, stokTersedia } = useHelper();
  const sistem = useSistem();
  const bolehEkspor = useBoleh("laporan.ekspor");
  const bolehKas = useBoleh("keuangan.lihat");

  const [mode, setMode] = useState<ModeLaporan>("kunjungan");
  const [tanggalAcuan, setTanggalAcuan] = useState(tanggalLokalISO);
  const [cariTabel, setCariTabel] = useState("");
  const [filterBuku, setFilterBuku] = useState("Semua");
  const [filterStatus, setFilterStatus] = useState<StatusLaporan>("Semua");
  const [halamanTabel, setHalamanTabel] = useState(1);

  // `tab` dan `jenisLaporan` tetap dipakai bagian lain halaman; keduanya kini
  // diturunkan dari satu pilihan dropdown agar tidak ada dua sumber kebenaran.
  const tab: TabLaporan =
    mode === "kunjungan"
      ? "kunjungan"
      : mode === "inventaris"
        ? "buku"
        : "peminjaman";
  const tabBuku = tab === "buku";

  const jenisLaporan: JenisLaporan =
    mode === "kunjungan" ? "sirkulasi" : mode;

  const rentang = useMemo(() => {
    const acuan = new Date(tanggalAcuan + "T00:00:00");
    if (Number.isNaN(acuan.getTime())) return null;

    const mulai = new Date(acuan.getFullYear(), acuan.getMonth(), 1);
    const akhir = new Date(acuan.getFullYear(), acuan.getMonth() + 1, 0);

    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    return { mulai: iso(mulai), akhir: iso(akhir) };
  }, [tanggalAcuan]);

  const labelPeriode = useMemo(
    () =>
      rentang
        ? fmtID(rentang.mulai, { month: "long", year: "numeric" })
        : "-",
    [rentang]
  );

  const aktivitasPeriode = useMemo(() => {
    if (!rentang) return [];

    const diR = (iso?: string | null) =>
      !!iso && iso >= rentang.mulai && iso <= rentang.akhir;

    return peminjaman.filter(
      (p) => diR(p.tanggalPinjam) || diR(p.tanggalKembaliAktual)
    );
  }, [peminjaman, rentang]);

  const ringkasanPeriode = useMemo(() => {
    const diR = (iso?: string | null) =>
      !!iso && !!rentang && iso >= rentang.mulai && iso <= rentang.akhir;

    const dipinjam = aktivitasPeriode.filter((p) => diR(p.tanggalPinjam));
    const dikembalikan = aktivitasPeriode.filter((p) =>
      diR(p.tanggalKembaliAktual)
    );
    const terlambat = dikembalikan.filter((p) => p.denda > 0);
    const denda = dikembalikan.reduce((s, p) => s + p.denda, 0);
    const pengunjungUnik = new Set(
      aktivitasPeriode.map((p) => p.anggotaId)
    ).size;

    return {
      dipinjam: dipinjam.length,
      dikembalikan: dikembalikan.length,
      terlambat: terlambat.length,
      denda,
      pengunjungUnik,
    };
  }, [aktivitasPeriode, rentang]);

  const perPengunjung = useMemo(() => {
    const grup = new Map<
      string,
      {
        anggotaId: string;
        pinjam: number;
        kembali: number;
        telat: number;
        denda: number;
      }
    >();

    for (const p of aktivitasPeriode) {
      const g = grup.get(p.anggotaId) ?? {
        anggotaId: p.anggotaId,
        pinjam: 0,
        kembali: 0,
        telat: 0,
        denda: 0,
      };

      const diR = (iso?: string | null) =>
        !!iso && !!rentang && iso >= rentang.mulai && iso <= rentang.akhir;

      if (diR(p.tanggalPinjam)) g.pinjam += 1;

      if (diR(p.tanggalKembaliAktual)) {
        g.kembali += 1;
        if (p.denda > 0) g.telat += 1;
        g.denda += p.denda;
      }

      grup.set(p.anggotaId, g);
    }

    return Array.from(grup.values()).sort(
      (a, b) => b.pinjam - a.pinjam || b.denda - a.denda
    );
  }, [aktivitasPeriode, rentang]);

  const dendaPeriode = useMemo(() => {
    if (!rentang) return [];

    return peminjaman.filter(
      (p) =>
        p.denda > 0 &&
        p.tanggalKembaliAktual &&
        p.tanggalKembaliAktual >= rentang.mulai &&
        p.tanggalKembaliAktual <= rentang.akhir
    );
  }, [peminjaman, rentang]);

  // === Kas denda =======================================================
  // Semua penerimaan yang tanggalnya masuk periode. Pembayaran yang
  // dibatalkan tetap ditampilkan (berstatus batal) tetapi tidak dihitung ke
  // total kas, sehingga angka rekap selalu sama dengan uang yang benar-benar
  // diterima.
  const pembayaranKas = useMemo(() => {
    const hasil: { bayar: PembayaranDenda; p: Peminjaman }[] = [];

    for (const p of peminjaman) {
      for (const bayar of p.pembayaranDenda ?? []) {
        const tgl = bayar.dibuatPada.slice(0, 10);
        if (rentang && (tgl < rentang.mulai || tgl > rentang.akhir)) continue;
        hasil.push({ bayar, p });
      }
    }

    return hasil.sort((a, b) =>
      a.bayar.dibuatPada < b.bayar.dibuatPada ? 1 : -1
    );
  }, [peminjaman, rentang]);

  const kasRingkas = useMemo(() => {
    const sah = pembayaranKas.filter((x) => !x.bayar.dibatalkanPada);
    const perMetode = { tunai: 0, transfer: 0, qris: 0 };
    const perPetugas = new Map<string, { jumlah: number; nominal: number }>();

    for (const { bayar } of sah) {
      perMetode[bayar.metode ?? "tunai"] += bayar.nominal;
      const nama = bayar.petugasNama?.trim() || "Tidak tercatat";
      const g = perPetugas.get(nama) ?? { jumlah: 0, nominal: 0 };
      g.jumlah += 1;
      g.nominal += bayar.nominal;
      perPetugas.set(nama, g);
    }

    return {
      total: sah.reduce((s, x) => s + x.bayar.nominal, 0),
      jumlah: sah.length,
      batal: pembayaranKas.length - sah.length,
      perMetode,
      perPetugas: Array.from(perPetugas.entries())
        .map(([nama, v]) => ({ nama, ...v }))
        .sort((a, b) => b.nominal - a.nominal),
    };
  }, [pembayaranKas]);

  const ringkasan = useMemo(() => {
    const totalPeminjaman = peminjaman.length;

    const masihDipinjam = peminjaman.filter(
      (p) => statusBarisPeminjaman(p) === "Dipinjam"
    ).length;

    // Tunggakan = pinjaman yang masih berjalan dan sudah lewat jatuh tempo.
    const terlambat = peminjaman.filter(
      (p) =>
        statusBarisPeminjaman(p) === "Terlambat" &&
        p.tanggalKembaliAktual === null
    );

    // Yang sudah selesai hanya Dikembalikan/Terlambat; pengajuan yang masih
    // menunggu konfirmasi atau verifikasi tidak boleh ikut sebagai selesai.
    const sudahKembali = peminjaman.filter((p) => {
      const status = statusBarisPeminjaman(p);
      return status === "Dikembalikan" || status === "Terlambat";
    });

    const dendaTerkumpul = peminjaman.reduce((s, p) => s + p.denda, 0);

    const dendaPotensi = terlambat.reduce(
      (s, p) =>
        s + hariTerlambat(p.tanggalKembali) * sistem.dendaPerHari,
      0
    );

    const rataRata =
      sudahKembali.length === 0
        ? 0
        : sudahKembali.reduce((s, p) => {
            const d1 = new Date(p.tanggalPinjam).getTime();
            const d2 = new Date(
              p.tanggalKembaliAktual ?? p.tanggalKembali
            ).getTime();

            return s + Math.max(0, (d2 - d1) / 86400000);
          }, 0) / sudahKembali.length;

    return {
      totalPeminjaman,
      masihDipinjam,
      terlambat,
      sudahKembali,
      dendaTerkumpul,
      dendaPotensi,
      rataRata: Math.round(rataRata),
    };
  }, [peminjaman, sistem]);

  const perKategori = useMemo(() => {
    const map: Record<string, { judul: number; eksemplar: number }> = {};

    buku.forEach((b) => {
      if (!map[b.kategori]) {
        map[b.kategori] = { judul: 0, eksemplar: 0 };
      }

      map[b.kategori].judul += 1;
      map[b.kategori].eksemplar += b.stok;
    });

    return Object.entries(map)
      .map(([kategori, v]) => ({ kategori, ...v }))
      .sort((a, b) => b.eksemplar - a.eksemplar);
  }, [buku]);

  const maxEksemplar = Math.max(
    1,
    ...perKategori.map((k) => k.eksemplar)
  );

  const populer = useMemo(() => {
    const hitung: Record<string, number> = {};

    peminjaman.forEach((p) => {
      hitung[p.bukuId] = (hitung[p.bukuId] || 0) + 1;
    });

    return Object.entries(hitung)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id, n]) => ({ buku: cariBuku(id), n }))
      .filter((x) => x.buku);
  }, [peminjaman, cariBuku]);

  // === Laporan buku: donut, peringkat populer, dan inventaris ==========
  const totalEksemplar = buku.reduce((s, b) => s + b.stok, 0);
  const kategoriPilihan = ["Semua", ...perKategori.map((k) => k.kategori)];

  const bukuTampil = buku.filter((b) => {
    const cocokKategori =
      filterBuku === "Semua" || b.kategori === filterBuku;
    const kata = cariTabel.toLowerCase().trim();
    const cocokKata =
      !kata ||
      [b.judul, b.penulis, b.kategori].some((v) =>
        String(v).toLowerCase().includes(kata)
      );
    return cocokKategori && cocokKata;
  });

  const maksPopuler = Math.max(1, ...populer.map((p) => p.n));

  // Segmen donut: setiap kategori jadi potongan sesuai jumlah eksemplar.
  const KELILING_DONAT = 2 * Math.PI * 62;
  const segmenDonat = perKategori.map((k, i) => {
    const porsi = totalEksemplar > 0 ? k.eksemplar / totalEksemplar : 0;
    const geser = perKategori
      .slice(0, i)
      .reduce(
        (s, x) =>
          s + (totalEksemplar > 0 ? x.eksemplar / totalEksemplar : 0),
        0
      );
    return {
      ...k,
      porsi,
      geser,
      warna: WARNA_KATEGORI[i % WARNA_KATEGORI.length],
    };
  });

  if (!siap) {
    return (
      <div className="p-6 text-[var(--muted)]">
        Memuat data…
      </div>
    );
  }

  function siapkanLaporan(): IsiLaporan {
    const meta: [string, string | number][] = [
      ["Perpustakaan", sistem.nama],
      ["Jenis Laporan", LABEL_LAPORAN[jenisLaporan]],
    ];

    if (rentang && jenisLaporan !== "inventaris") {
      meta.push(
        ["Periode", labelPeriode],
        ["Rentang Tanggal", `${rentang.mulai} s.d. ${rentang.akhir}`]
      );
    }

    meta.push([
      "Dicetak Pada",
      new Date().toLocaleString("id-ID", {
        dateStyle: "long",
        timeStyle: "short",
      }),
    ]);

    if (jenisLaporan === "inventaris") {
      const kolom = [
        "Judul",
        "Penulis",
        "Penerbit",
        "Tahun",
        "ISBN",
        "Kategori",
        "Rak",
        "Stok",
        "Dipinjam",
        "Tersedia",
      ];

      const baris = buku
        .slice()
        .sort((a, b) => a.judul.localeCompare(b.judul, "id"))
        .map((b) => [
          b.judul,
          b.penulis,
          b.penerbit,
          b.tahun,
          b.isbn,
          b.kategori,
          b.rak,
          b.stok,
          jumlahDipinjam(b.id),
          stokTersedia(b.id),
        ]);

      return {
        ringkas: [
          ...meta,
          ["Total Judul", buku.length],
          ["Total Eksemplar", buku.reduce((s, b) => s + b.stok, 0)],
          [
            "Sedang Dipinjam",
            buku.reduce((s, b) => s + jumlahDipinjam(b.id), 0),
          ],
          ["Kategori", perKategori.length],
        ],
        bagian: [
          {
            judul: "Inventaris Katalog Terkini",
            kolom,
            baris,
          },
        ],
      };
    }

    if (jenisLaporan === "kas") {
      const kolom = [
        "No. Kwitansi",
        "Tanggal",
        "Metode",
        "No. Referensi",
        "Petugas",
        "Anggota",
        "No. Anggota",
        "Buku",
        "Kode Pinjam",
        "Nominal",
        "Status",
      ];

      const barisKas = pembayaranKas.map(({ bayar, p }) => {
        const a = cariAnggota(p.anggotaId);
        return [
          bayar.nomorKwitansi ?? "-",
          new Date(bayar.dibuatPada).toLocaleDateString("id-ID", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          bayar.metode ?? "tunai",
          bayar.nomorReferensi ?? "-",
          bayar.petugasNama ?? "-",
          a?.nama ?? "-",
          a?.nomorAnggota ?? "-",
          cariBuku(p.bukuId)?.judul ?? "-",
          p.kodePinjam,
          bayar.nominal,
          bayar.dibatalkanPada
            ? `Dibatalkan — ${bayar.alasanBatal ?? "tanpa alasan"}`
            : "Diterima",
        ];
      });

      return {
        ringkas: [
          ...meta,
          ["Total Kas Diterima", kasRingkas.total],
          ["Jumlah Transaksi", kasRingkas.jumlah],
          ["Tunai", kasRingkas.perMetode.tunai],
          ["Transfer", kasRingkas.perMetode.transfer],
          ["QRIS", kasRingkas.perMetode.qris],
          ["Pembayaran Dibatalkan", kasRingkas.batal],
        ],
        bagian: [
          {
            judul: `Transaksi Kas — ${labelPeriode}`,
            kolom,
            baris: barisKas,
          },
          {
            judul: "Rekap per Petugas",
            kolom: ["Petugas", "Transaksi", "Nominal"],
            baris: kasRingkas.perPetugas.map((x) => [
              x.nama,
              x.jumlah,
              x.nominal,
            ]),
          },
        ],
      };
    }

    if (jenisLaporan === "denda") {
      const telatHari = (p: (typeof peminjaman)[number]) =>
        p.tanggalKembaliAktual
          ? Math.max(
              0,
              Math.round(
                (new Date(p.tanggalKembaliAktual).getTime() -
                  new Date(p.tanggalKembali).getTime()) /
                  86400000
              )
            )
          : hariTerlambat(p.tanggalKembali);

      const kolom = [
        "Kode",
        "Anggota",
        "No. Anggota",
        "Buku",
        "Jatuh Tempo",
        "Kembali Aktual",
        "Telat (hari)",
        "Denda",
      ];

      const barisRiwayat = dendaPeriode.map((p) => [
        p.kodePinjam,
        cariAnggota(p.anggotaId)?.nama ?? "-",
        cariAnggota(p.anggotaId)?.nomorAnggota ?? "-",
        cariBuku(p.bukuId)?.judul ?? "-",
        p.tanggalKembali,
        p.tanggalKembaliAktual ?? "-",
        telatHari(p),
        p.denda,
      ]);

      const barisTunggakan = ringkasan.terlambat.map((p) => [
        p.kodePinjam,
        cariAnggota(p.anggotaId)?.nama ?? "-",
        cariAnggota(p.anggotaId)?.nomorAnggota ?? "-",
        cariBuku(p.bukuId)?.judul ?? "-",
        p.tanggalKembali,
        "-",
        hariTerlambat(p.tanggalKembali),
        hariTerlambat(p.tanggalKembali) * sistem.dendaPerHari,
      ]);

      return {
        ringkas: [
          ...meta,
          ["Tarif Denda per Hari", sistem.dendaPerHari],
          ["Denda Terkumpul (Periode)", ringkasanPeriode.denda],
          ["Denda Terkumpul (Semua Waktu)", ringkasan.dendaTerkumpul],
          ["Potensi Denda Berjalan", ringkasan.dendaPotensi],
        ],
        bagian: [
          {
            judul: `Denda Terkumpul — ${labelPeriode}`,
            kolom,
            baris: barisRiwayat,
          },
          {
            judul: "Tunggakan Belum Dibayar",
            kolom,
            baris: barisTunggakan,
          },
        ],
      };
    }

    const kolomDetail = [
      "Kode",
      "Anggota",
      "No. Anggota",
      "Email",
      "Telepon",
      "Jenis",
      "Buku",
      "Kategori",
      "Tgl Pinjam",
      "Tgl Kembali Target",
      "Tgl Kembali Aktual",
      "Status",
      "Telat (hari)",
      "Denda",
    ];

    const detailBaris = aktivitasPeriode.map((p) => {
      const a = cariAnggota(p.anggotaId);
      const b = cariBuku(p.bukuId);

      const telat = p.tanggalKembaliAktual
        ? Math.max(
            0,
            Math.round(
              (new Date(p.tanggalKembaliAktual).getTime() -
                new Date(p.tanggalKembali).getTime()) /
                86400000
            )
          )
        : 0;

      return [
        p.kodePinjam,
        a?.nama ?? "-",
        a?.nomorAnggota ?? "-",
        a?.email ?? "-",
        a?.telepon ?? "-",
        a?.jenis ?? "-",
        b?.judul ?? "-",
        b?.kategori ?? "-",
        p.tanggalPinjam,
        p.tanggalKembali,
        p.tanggalKembaliAktual ?? "",
        statusBarisPeminjaman(p),
        telat,
        p.denda,
      ];
    });

    return {
      ringkas: [
        ...meta,
        ["Total Transaksi", aktivitasPeriode.length],
        // Sama persis dengan angka pada chip filter di layar.
        ...STATUS_LAPORAN.filter((s) => s !== "Semua").map(
          (s) => [`Status ${s}`, jumlahStatus[s]] as [string, number]
        ),
        ["Peminjaman (tanggal pinjam di periode)", ringkasanPeriode.dipinjam],
        [
          "Pengembalian (tanggal kembali di periode)",
          ringkasanPeriode.dikembalikan,
        ],
        ["Pengunjung Unik", ringkasanPeriode.pengunjungUnik],
        ["Keterlambatan (pengembalian berdenda)", ringkasanPeriode.terlambat],
        ["Total Denda", ringkasanPeriode.denda],
      ],
      bagian: [
        {
          judul: `Ringkasan Per Pengunjung — ${labelPeriode}`,
          kolom: [
            "No. Anggota",
            "Nama",
            "Email",
            "Telepon",
            "Jenis",
            "Peminjaman",
            "Pengembalian",
            "Keterlambatan",
            "Total Denda",
          ],
          baris: perPengunjung.map((g) => {
            const a = cariAnggota(g.anggotaId);

            return [
              a?.nomorAnggota ?? "-",
              a?.nama ?? "-",
              a?.email ?? "-",
              a?.telepon ?? "-",
              a?.jenis ?? "-",
              g.pinjam,
              g.kembali,
              g.telat,
              g.denda,
            ];
          }),
        },
        {
          judul: `Detail Aktivitas Pengunjung — ${labelPeriode}`,
          kolom: kolomDetail,
          baris: detailBaris,
        },
      ],
    };
  }

  function namaFileLaporan() {
    const tanggal = rentang
      ? rentang.mulai
      : new Date().toISOString().slice(0, 10);

    return `laporan-${jenisLaporan}-${tanggal}`;
  }

  function unduhExcel() {
    const isi = siapkanLaporan();

    const lembar: LembarXlsx[] = [
      {
        nama: "Ringkasan",
        baris: [
          [LABEL_LAPORAN[jenisLaporan]],
          [],
          ...isi.ringkas.map(([k, v]): SelXlsx[] => [k, v]),
        ],
      },
      ...isi.bagian.map((b) => ({
        nama: b.judul,
        baris: [
          [...b.kolom] as SelXlsx[],
          ...b.baris.map((r) => [...r] as SelXlsx[]),
        ],
      })),
    ];

    unduhXlsx(`${namaFileLaporan()}.xlsx`, lembar);
  }

  function cetakPdf() {
    const isi = siapkanLaporan();

    const th = (kolom: string[]) =>
      `<tr>${kolom
        .map((k) => `<th>${eskapHTML(k)}</th>`)
        .join("")}</tr>`;

    const td = (baris: (string | number)[][]) =>
      baris
        .map(
          (r) =>
            `<tr>${r
              .map((c) => `<td>${eskapHTML(String(c ?? ""))}</td>`)
              .join("")}</tr>`
        )
        .join("");

    const html =
      `<h1>${eskapHTML(LABEL_LAPORAN[jenisLaporan])}</h1>` +
      `<table class="ringkas">${isi.ringkas
        .map(
          ([k, v]) =>
            `<tr><td>${eskapHTML(k)}</td><td>${eskapHTML(String(v))}</td></tr>`
        )
        .join("")}</table>` +
      isi.bagian
        .map(
          (b) =>
            `<h2>${eskapHTML(b.judul)}</h2>` +
            (b.baris.length
              ? `<table>${th(b.kolom)}${td(b.baris)}</table>`
              : `<p class="meta">Tidak ada data pada bagian ini.</p>`)
        )
        .join("") +
      `<div class="kaki">Dokumen dihasilkan otomatis oleh ${eskapHTML(sistem.nama)}.</div>`;

    cetakHTML(html, LABEL_LAPORAN[jenisLaporan]);
  }

  const generatorSiap =
    jenisLaporan === "sirkulasi"
      ? aktivitasPeriode.length > 0
      : jenisLaporan === "denda"
        ? dendaPeriode.length > 0 || ringkasan.terlambat.length > 0
        : jenisLaporan === "kas"
          ? pembayaranKas.length > 0
          : buku.length > 0;

  const dataTabel = aktivitasPeriode
    .filter((p) => {
      if (!cariTabel.trim()) return true;

      const q = cariTabel.toLowerCase();
      const nama = cariAnggota(p.anggotaId)?.nama ?? "";
      const judul = cariBuku(p.bukuId)?.judul ?? "";

      return [p.kodePinjam, nama, judul].some((v) =>
        String(v).toLowerCase().includes(q)
      );
    })
    .sort((a, b) =>
      b.tanggalPinjam.localeCompare(a.tanggalPinjam)
    );

  // Status baris laporan peminjaman: yang lewat jatuh tempo dihitung
  // "Terlambat" walau catatannya masih berstatus Dipinjam.
  const statusPeminjaman = (
    p: (typeof aktivitasPeriode)[number],
  ): StatusBarisPeminjaman => statusBarisPeminjaman(p);

  // Dihitung dari daftar yang sama dengan chip filter, sehingga jumlah tiap
  // chip (dan total "Semua") selalu konsisten dengan baris yang ditampilkan.
  const jumlahStatus = STATUS_LAPORAN.reduce(
    (hasil, status) => {
      hasil[status] =
        status === "Semua"
          ? aktivitasPeriode.length
          : aktivitasPeriode.filter((p) => statusPeminjaman(p) === status).length;
      return hasil;
    },
    {} as Record<StatusLaporan, number>,
  );

  const peminjamanTampil =
    filterStatus === "Semua"
      ? dataTabel
      : dataTabel.filter((p) => statusPeminjaman(p) === filterStatus);

  // === Pagination tabel laporan =======================================
  // Satu penghitung dipakai bersama dua tabel; nomor halaman dijaga valid
  // terhadap hasil filter masing-masing agar tidak pernah menunjuk halaman
  // kosong saat pencarian/filter berubah.
  const totalHalamanBuku = Math.max(
    1,
    Math.ceil(bukuTampil.length / PER_HALAMAN)
  );
  const halamanBuku = Math.min(halamanTabel, totalHalamanBuku);
  const mulaiBuku = (halamanBuku - 1) * PER_HALAMAN;
  const bukuHalaman = bukuTampil.slice(mulaiBuku, mulaiBuku + PER_HALAMAN);

  const totalHalamanPeminjaman = Math.max(
    1,
    Math.ceil(peminjamanTampil.length / PER_HALAMAN)
  );
  const halamanPeminjaman = Math.min(halamanTabel, totalHalamanPeminjaman);
  const mulaiPeminjaman = (halamanPeminjaman - 1) * PER_HALAMAN;
  const peminjamanHalaman = peminjamanTampil.slice(
    mulaiPeminjaman,
    mulaiPeminjaman + PER_HALAMAN
  );

  const trenBulanan = Array.from({ length: 6 }, (_, i) => {
    const acuan = new Date();
    acuan.setDate(1);
    acuan.setMonth(acuan.getMonth() - (5 - i));

    const tahun = acuan.getFullYear();
    const bulan = acuan.getMonth();

    const pinjam = peminjaman.filter((p) => {
      const d = new Date(`${p.tanggalPinjam}T00:00:00`);
      return d.getFullYear() === tahun && d.getMonth() === bulan;
    }).length;

    const kembali = peminjaman.filter((p) => {
      if (!p.tanggalKembaliAktual) return false;

      const d = new Date(`${p.tanggalKembaliAktual}T00:00:00`);
      return d.getFullYear() === tahun && d.getMonth() === bulan;
    }).length;

    return {
      label: acuan.toLocaleDateString("id-ID", { month: "short" }),
      pinjam,
      kembali,
    };
  });

  // Pasangan tombol ekspor — dipakai tab Buku maupun Peminjaman. Tampilan
  // mengikuti acuan: utama bergradien hijau "Pinjam Buku", sekunder bergaris
  // tepi; saat data kosong keduanya nonaktif dengan bentuk & ukuran tetap.
  const panelEkspor = (
    <div className="flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        onClick={unduhExcel}
        disabled={!bolehEkspor || !generatorSiap}
        className="tombol-pil"
      >
        <svg
          aria-hidden
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 10v10M15 10v10M3 15h18" />
        </svg>
        Ekspor Excel
      </button>

      <button
        type="button"
        onClick={cetakPdf}
        disabled={!bolehEkspor || !generatorSiap}
        className="tombol-pil tombol-pil-utama"
      >
        <svg
          aria-hidden
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 9V3h12v6" />
          <rect x="3" y="9" width="18" height="8" rx="2" />
          <path d="M6 14h12v7H6z" />
        </svg>
        Cetak PDF
      </button>
    </div>
  );

  return (
    <div className="min-h-full space-y-5 pb-8">
      {/* Kepala halaman — label, judul, dan tab seperti referensi. */}
      <div>
        <span className="inline-flex rounded-[6px] bg-[var(--nada-teal-bg)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--brand-ink)]">
          Analitik
        </span>
        <h1 className="pk-h1 mt-3">Laporan</h1>
      </div>

      {/* Satu halaman: pilih jenis laporan dari dropdown. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <label className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--muted)]">
          Jenis laporan
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as ModeLaporan);
              setCariTabel("");
              setFilterStatus("Semua");
              setHalamanTabel(1);
            }}
            className="min-h-10 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3.5 text-[13px] font-semibold text-[var(--foreground)] outline-none transition focus:border-[var(--brand-solid)] focus:ring-4 focus:ring-[var(--brand-soft)]"
          >
            {MODE_LAPORAN.filter(
              (item) => item.id !== "kas" || bolehKas,
            ).map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        <p className="text-[11.5px] text-[var(--muted)]">
          Semua laporan ada di halaman ini; ganti jenis lewat dropdown.
        </p>
      </div>

        {mode === "kas" && bolehKas ? (
          <section className="pk-kaca-kartu space-y-5 rounded-[18px] border p-5">
            <div className="flex flex-col gap-3 border-b border-[var(--glass-border)] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-[var(--foreground)]">
                  Rekap Kas Denda
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Penerimaan {labelPeriode} — pembayaran yang dibatalkan tidak
                  dihitung ke total.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  aria-label="Tanggal acuan laporan kas"
                  type="date"
                  value={tanggalAcuan}
                  onChange={(e) => setTanggalAcuan(e.target.value)}
                  className="min-h-9 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3.5 text-xs text-[var(--foreground)] outline-none focus:border-[var(--brand-solid)]"
                />
                {panelEkspor}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Total diterima", nilai: rupiah(kasRingkas.total) },
                { label: "Transaksi", nilai: String(kasRingkas.jumlah) },
                { label: "Tunai", nilai: rupiah(kasRingkas.perMetode.tunai) },
                {
                  label: "Transfer + QRIS",
                  nilai: rupiah(
                    kasRingkas.perMetode.transfer + kasRingkas.perMetode.qris
                  ),
                },
              ].map((k) => (
                <div
                  key={k.label}
                  className="rounded-[14px] border border-[var(--kaca-garis)] bg-[var(--surface-soft)] p-3.5"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--muted)]">
                    {k.label}
                  </p>
                  <p className="mt-1 text-lg font-bold text-[var(--foreground)]">
                    {k.nilai}
                  </p>
                </div>
              ))}
            </div>

            {kasRingkas.batal > 0 && (
              <p className="rounded-lg bg-[var(--nada-amber-bg)] px-3 py-2 text-xs text-[var(--nada-amber-ink)]">
                {kasRingkas.batal} pembayaran dibatalkan pada periode ini dan
                tidak dihitung ke total kas.
              </p>
            )}

            {pembayaranKas.length === 0 ? (
              <EmptyState pesan="Belum ada penerimaan denda pada periode ini" />
            ) : (
              <div className="grid gap-5 xl:grid-cols-[1.7fr_1fr]">
                <div className="min-w-0">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                    Daftar transaksi
                  </p>
                  <div className="overflow-x-auto rounded-[14px] border border-[var(--border)]">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead className="bg-[var(--fill)] text-[10px] uppercase tracking-wide text-[var(--muted)]">
                        <tr>
                          <th className="px-3 py-2.5">Kwitansi</th>
                          <th className="px-3 py-2.5">Tanggal</th>
                          <th className="px-3 py-2.5">Anggota</th>
                          <th className="px-3 py-2.5">Petugas</th>
                          <th className="px-3 py-2.5">Metode</th>
                          <th className="px-3 py-2.5">Referensi</th>
                          <th className="px-3 py-2.5 text-right">Nominal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {pembayaranKas.map(({ bayar, p }) => (
                          <tr
                            key={bayar.id}
                            className={bayar.dibatalkanPada ? "opacity-60" : ""}
                          >
                            <td className="px-3 py-2.5 font-mono text-[11px]">
                              {bayar.nomorKwitansi ?? "-"}
                            </td>
                            <td className="px-3 py-2.5 text-[var(--muted)]">
                              {fmtID(bayar.dibuatPada.slice(0, 10), {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </td>
                            <td className="px-3 py-2.5">
                              {cariAnggota(p.anggotaId)?.nama ?? "-"}
                            </td>
                            <td className="px-3 py-2.5 text-[var(--muted)]">
                              {bayar.petugasNama ?? "-"}
                            </td>
                            <td className="px-3 py-2.5 capitalize text-[var(--muted)]">
                              {bayar.metode ?? "tunai"}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--muted)]">
                              {bayar.nomorReferensi ?? "-"}
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right font-semibold ${
                                bayar.dibatalkanPada
                                  ? "text-[var(--muted)] line-through"
                                  : "text-[var(--foreground)]"
                              }`}
                            >
                              {rupiah(bayar.nominal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                    Rekap per petugas
                  </p>
                  {kasRingkas.perPetugas.length === 0 ? (
                    <p className="rounded-lg bg-[var(--fill)] px-3 py-2 text-xs text-[var(--muted)]">
                      Belum ada penerimaan sah.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--border)] rounded-[14px] border border-[var(--border)]">
                      {kasRingkas.perPetugas.map((x) => (
                        <li
                          key={x.nama}
                          className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--foreground)]">
                              {x.nama}
                            </p>
                            <p className="text-[10px] text-[var(--muted)]">
                              {x.jumlah} transaksi
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold">
                            {rupiah(x.nominal)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </section>
        ) : tab === "kunjungan" ? (
          <MonitoringKunjungan tertanam />
        ) : (
        <>
          {tab !== "buku" && (
          <>

          {/* Analitik visual */}
          <section className="pk-kaca-kartu rounded-[18px] border p-5">
            <div className="flex flex-col gap-3 border-b border-[var(--glass-border)] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-lg text-[var(--brand-ink)] shadow-sm ring-1 ring-inset ring-[var(--border)]">
                  ▥
                </span>
                <div>
                  <h2 className="text-sm font-bold text-[var(--foreground)]">
                    Analitik Visual & Tren Operasional
                  </h2>
                  <p className="text-xs text-[var(--muted)]">
                    {tabBuku
                      ? "Distribusi koleksi buku berdasarkan kategori"
                      : "Tren peminjaman dan pengembalian enam bulan terakhir"}
                  </p>
                </div>
              </div>

              <span className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-[var(--nada-green-bg)] px-2.5 py-1 text-[10px] font-bold text-[var(--nada-green-ink)]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Data dari basis data
              </span>
            </div>

            {tabBuku ? (
              <div className="grid gap-6 pt-5 lg:grid-cols-[1.7fr_1fr]">
                <div className="space-y-4">
                  <p className="text-xs font-semibold text-[var(--muted)]">
                    Distribusi koleksi berdasarkan kategori
                  </p>

                  {perKategori.length === 0 ? (
                    <EmptyState pesan="Belum ada data kategori buku" />
                  ) : (
                    perKategori.slice(0, 6).map((k) => (
                      <div key={k.kategori}>
                        <div className="mb-1.5 flex justify-between gap-3 text-xs">
                          <span className="font-medium text-[var(--foreground)]">
                            {k.kategori}
                          </span>
                          <span className="font-mono text-[var(--muted)]">
                            {k.eksemplar} eks.
                          </span>
                        </div>

                        <div className="h-2 overflow-hidden rounded-full bg-[var(--glass-surface)]">
                          <div
                            className="h-full rounded-full bg-[var(--brand)]"
                            style={{
                              width: `${(k.eksemplar / maxEksemplar) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-3 rounded-[14px] border border-[var(--kaca-garis)] bg-[var(--surface-soft)] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
                    Ringkasan inventaris
                  </p>
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--muted)]">Total judul</span>
                    <strong>{buku.length}</strong>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--muted)]">Total eksemplar</span>
                    <strong>
                      {buku.reduce((s, b) => s + b.stok, 0)}
                    </strong>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--muted)]">Sedang dipinjam</span>
                    <strong>
                      {buku.reduce(
                        (s, b) => s + jumlahDipinjam(b.id),
                        0
                      )}
                    </strong>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--muted)]">Tersedia</span>
                    <strong className="text-[var(--nada-green-ink)]">
                      {buku.reduce(
                        (s, b) => s + stokTersedia(b.id),
                        0
                      )}
                    </strong>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-5 pt-5 lg:grid-cols-[1.8fr_1fr]">
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--muted)]">
                    <div className="flex gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <i className="h-2.5 w-2.5 rounded-full tren-pinjam-titik" />
                        Peminjaman Baru
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <i className="h-2.5 w-2.5 rounded-full tren-kembali-titik" />
                        Pengembalian Selesai
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-[var(--muted)]">
                      6 bulan terakhir
                    </span>
                  </div>

                  <div className="rounded-2xl bg-[var(--glass-surface)] px-4 pb-4 pt-4 shadow-[inset_0_1px_0_var(--glass-border)]">
                    <GrafikTren data={trenBulanan} />
                  </div>
                </div>

                <div className="space-y-3 rounded-[14px] border border-[var(--kaca-garis)] bg-[var(--surface-soft)] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
                    Indikator kinerja sirkulasi
                  </p>
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-[var(--muted)]">
                      Peminjaman periode ini
                    </span>
                    <strong>{ringkasanPeriode.dipinjam}</strong>
                  </div>
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-[var(--muted)]">
                      Pengembalian periode ini
                    </span>
                    <strong>{ringkasanPeriode.dikembalikan}</strong>
                  </div>
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-[var(--muted)]">
                      Rata-rata durasi pinjam
                    </span>
                    <strong>{ringkasan.rataRata} hari</strong>
                  </div>
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-[var(--muted)]">
                      Total denda tercatat
                    </span>
                    <strong className="text-[var(--nada-rose-ink)]">
                      {rupiah(ringkasan.dendaTerkumpul)}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </section>
          </>
          )}

          {/* Laporan buku: distribusi koleksi + buku terpopuler */}
          {tab === "buku" && (
            <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.05fr_1fr]">
              <div className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[19px] font-bold tracking-tight">
                      Distribusi koleksi
                    </h2>
                    <p className="mt-1 text-[11.5px] text-[var(--muted)]">
                      Jumlah eksemplar buku menurut kategori
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--nada-green-bg)] px-2.5 py-1 text-[10px] font-bold text-[var(--nada-green-ink)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Data buku aktif
                  </span>
                </div>

                {perKategori.length === 0 ? (
                  <div className="py-10">
                    <EmptyState pesan="Belum ada data kategori buku" />
                  </div>
                ) : (
                  <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
                    <div className="relative h-[168px] w-[168px] shrink-0">
                      <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
                        <circle
                          cx="80"
                          cy="80"
                          r="62"
                          fill="none"
                          stroke="var(--surface-soft)"
                          strokeWidth="17"
                        />
                        {segmenDonat.map((s) => (
                          <circle
                            key={s.kategori}
                            cx="80"
                            cy="80"
                            r="62"
                            fill="none"
                            stroke={s.warna}
                            strokeWidth="17"
                            strokeDasharray={`${s.porsi * KELILING_DONAT} ${KELILING_DONAT}`}
                            strokeDashoffset={-s.geser * KELILING_DONAT}
                          />
                        ))}
                      </svg>
                      <div className="absolute inset-0 grid place-content-center text-center">
                        <span className="text-[26px] font-extrabold leading-none tabular-nums">
                          {totalEksemplar}
                        </span>
                        <span className="mt-1 text-[10.5px] text-[var(--muted)]">
                          eksemplar
                        </span>
                      </div>
                    </div>

                    <ul className="grid w-full max-w-[400px] grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                      {segmenDonat.map((s) => (
                        <li
                          key={s.kategori}
                          className="flex min-w-0 items-center gap-2 text-[12px]"
                        >
                          <i
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: s.warna }}
                          />
                          <span className="min-w-0 truncate font-semibold text-[var(--foreground)]">
                            {s.kategori}
                          </span>
                          <span className="ml-auto shrink-0 text-[11px] text-[var(--muted)]">
                            {s.judul} judul
                          </span>
                          <span className="w-10 shrink-0 text-right text-[11px] font-semibold text-[var(--muted)]">
                            {s.eksemplar} eks
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[19px] font-bold tracking-tight">
                      Buku paling banyak dipinjam
                    </h2>
                    <p className="mt-1 text-[11.5px] text-[var(--muted)]">
                      Berdasarkan frekuensi transaksi
                    </p>
                  </div>
                  <Link
                    href="/katalog"
                    className="shrink-0 text-[12px] font-bold text-[var(--brand-ink)] hover:underline"
                  >
                    Katalog →
                  </Link>
                </div>

                {populer.length === 0 ? (
                  <div className="py-8">
                    <EmptyState pesan="Belum ada data peminjaman buku" />
                  </div>
                ) : (
                  <ul className="mt-2">
                    {populer.map(({ buku: b, n }, i) => (
                      <li
                        key={b!.id}
                        className="flex items-start gap-3 border-b border-[var(--kaca-garis)] py-2.5 last:border-b-0"
                      >
                        <span
                          className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ${
                            i < 3
                              ? "bg-[#E8B341]"
                              : i < 6
                                ? "bg-[var(--brand-solid)]"
                                : "bg-[#3B7BE0]"
                          }`}
                        >
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-semibold text-[var(--foreground)]">
                              {b!.judul}
                            </span>
                            <span className="shrink-0 text-[12px] text-[var(--muted)]">
                              {n}x
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-soft)]">
                            <div
                              className="h-full rounded-full bg-[var(--brand-solid)]"
                              style={{ width: `${(n / maksPopuler) * 100}%` }}
                            />
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          {/* Generator dan tabel laporan */}
          <section className="space-y-3 rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)] sm:p-5">
            {tab === "buku" && (
              <>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-[19px] font-bold tracking-tight">
                      Inventaris buku
                    </h2>
                    <p className="mt-1 text-[11.5px] text-[var(--muted)]">
                      {bukuTampil.length} dari {buku.length} judul ·{" "}
                      {totalEksemplar} eksemplar · Periode{" "}
                      {rentang
                        ? `${rentang.mulai} s.d. ${rentang.akhir}`
                        : "—"}
                    </p>
                  </div>

                  <label className="relative w-full sm:max-w-xs">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        aria-hidden
                      >
                        <circle cx="11" cy="11" r="7" />
                        <path d="m16 16 4 4" />
                      </svg>
                    </span>
                    <input
                      value={cariTabel}
                      onChange={(e) => {
                        setCariTabel(e.target.value);
                        setHalamanTabel(1);
                      }}
                      placeholder="Cari judul atau penulis..."
                      className="min-h-10 w-full rounded-full bg-[var(--surface-soft)] pl-10 pr-4 text-[12.5px] outline-none transition placeholder:text-[var(--text-muted)] focus:ring-4 focus:ring-[var(--brand-soft)]"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-[12px] font-semibold text-[var(--muted)]">
                    Kategori
                    <select
                      value={filterBuku}
                      onChange={(e) => {
                        setFilterBuku(e.target.value);
                        setHalamanTabel(1);
                      }}
                      className="min-h-9 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--foreground)] outline-none focus:border-[var(--brand-solid)]"
                    >
                      {kategoriPilihan.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="ml-auto">{panelEkspor}</div>
                </div>
              </>
            )}

            {!tabBuku && (
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-full border border-[var(--kaca-garis)] bg-[var(--surface-soft)] p-1 text-xs font-semibold">
                  <button
                    onClick={() =>
                      setTanggalAcuan(new Date().toISOString().slice(0, 10))
                    }
                    className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-[var(--foreground)] shadow-[0_2px_8px_rgba(14,42,32,0.12)] ring-1 ring-[var(--kaca-garis)]"
                  >
                    Bulan Ini
                  </button>
                  <span className="px-3 py-2 text-[var(--muted)]">
                    Bulanan
                  </span>
                </div>

                <input
                  aria-label="Tanggal acuan laporan"
                  type="date"
                  value={tanggalAcuan}
                  onChange={(e) => setTanggalAcuan(e.target.value)}
                  disabled={jenisLaporan === "inventaris"}
                  className="min-h-9 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3.5 text-xs text-[var(--foreground)] outline-none focus:border-[var(--brand-solid)]"
                />

              </div>

              {panelEkspor}
            </div>
            )}

            {/* Filter status laporan peminjaman + pencarian tabel. */}
            {jenisLaporan === "sirkulasi" && (
              <>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <label className="flex items-center gap-2 text-[12px] font-semibold text-[var(--muted)]">
                    Status
                    <select
                      value={filterStatus}
                      onChange={(e) => {
                        setFilterStatus(e.target.value as StatusLaporan);
                        setHalamanTabel(1);
                      }}
                      className="min-h-9 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--foreground)] outline-none focus:border-[var(--brand-solid)]"
                    >
                      {STATUS_LAPORAN.map((s) => (
                        <option key={s} value={s}>
                          {s} ({jumlahStatus[s]})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="relative w-full sm:max-w-64">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        aria-hidden
                      >
                        <circle cx="11" cy="11" r="7" />
                        <path d="m16 16 4 4" />
                      </svg>
                    </span>
                    <input
                      value={cariTabel}
                      onChange={(e) => {
                        setCariTabel(e.target.value);
                        setHalamanTabel(1);
                      }}
                      placeholder="Cari dalam tabel..."
                      className="pil-putih min-h-9 w-full rounded-full pl-9 pr-3.5 text-xs outline-none transition placeholder:text-[var(--text-muted)] focus:ring-4 focus:ring-[var(--brand-soft)]"
                    />
                  </label>
                </div>

                <p className="text-[11.5px] text-[var(--muted)]">
                  <span className="font-semibold text-[var(--foreground)]">
                    {peminjamanTampil.length} dari {peminjaman.length}
                  </span>{" "}
                  baris data (tercatat)
                  <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                  Periode{" "}
                  {rentang
                    ? `${rentang.mulai} s.d. ${rentang.akhir}`
                    : "—"}
                </p>
              </>
            )}

            {tab !== "buku" && jenisLaporan === "denda" && (
            <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-[var(--muted)]">
                <strong className="font-mono text-[var(--foreground)]">
                  {dendaPeriode.length + ringkasan.terlambat.length}{" "}
                  baris data
                </strong>
                <span className="mx-2 text-[var(--text-muted)]">·</span>
                Periode{" "}
                {rentang
                  ? `${rentang.mulai} s.d. ${rentang.akhir}`
                  : "—"}
              </p>

              <input
                value={cariTabel}
                onChange={(e) => {
                        setCariTabel(e.target.value);
                        setHalamanTabel(1);
                      }}
                placeholder="Cari dalam tabel..."
                className="min-h-9 w-full rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3.5 text-xs placeholder:text-slate-400 focus:border-[var(--brand-solid)] focus:outline-none sm:max-w-64"
              />
            </div>
            )}

            {jenisLaporan === "inventaris" ? (
              <div className="overflow-x-auto rounded-[12px] border border-[var(--kaca-garis)]">
                <table className="w-full min-w-[760px] text-left text-[12.5px]">
                  <thead className="bg-[var(--surface-soft)] text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    <tr>
                      {[
                        "Judul Buku",
                        "Kategori",
                        "Stok",
                        "Ketersediaan",
                        "Status",
                      ].map((h) => (
                        <th key={h} className="px-4 py-2.5">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[var(--kaca-garis)]">
                    {bukuTampil.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-12 text-center text-[var(--muted)]"
                        >
                          Tidak ada buku yang cocok dengan pencarian atau
                          filter.
                        </td>
                      </tr>
                    ) : (
                      bukuHalaman.map((b) => {
                        const tersedia = Math.max(
                          0,
                          stokTersedia(b.id)
                        );
                        const stok = Math.max(0, b.stok);
                        const persen =
                          stok > 0
                            ? Math.round((tersedia / stok) * 100)
                            : 0;
                        const status =
                          stok === 0
                            ? "HABIS"
                            : tersedia === stok
                              ? "TERSEDIA"
                              : "DIPINJAM";

                        return (
                          <tr
                            key={b.id}
                            className="transition hover:bg-[var(--surface-soft)]/60"
                          >
                            <td className="max-w-[280px] px-4 py-3">
                              <div className="truncate font-semibold text-[var(--foreground)]">
                                {b.judul}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                                {b.penulis || "—"}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[var(--muted)]">
                              {b.kategori}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-mono text-[12px] text-[var(--foreground)]">
                                {tersedia} / {stok}
                              </div>
                              <div className="mt-1 h-1 w-12 overflow-hidden rounded-full bg-[var(--surface-soft)]">
                                <div
                                  className="h-full rounded-full bg-[var(--brand-solid)]"
                                  style={{ width: `${persen}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface-soft)]">
                                  <div
                                    className={`h-full rounded-full ${
                                      persen >= 50
                                        ? "bg-[var(--brand-solid)]"
                                        : "bg-[#E8A93B]"
                                    }`}
                                    style={{ width: `${persen}%` }}
                                  />
                                </div>
                                <span className="text-[11px] tabular-nums text-[var(--muted)]">
                                  {persen}%
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-[5px] px-2 py-0.5 text-[9.5px] font-bold tracking-[0.04em] ${
                                  status === "TERSEDIA"
                                    ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                                    : status === "DIPINJAM"
                                      ? "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]"
                                      : "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]"
                                }`}
                              >
                                {status}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            ) : jenisLaporan === "denda" ? (
              <div className="overflow-x-auto rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)]">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-[var(--glass-surface)] text-[10px] font-bold uppercase text-[var(--muted)]">
                    <tr>
                      {[
                        "Kode",
                        "Anggota",
                        "Buku",
                        "Jatuh Tempo",
                        "Telat",
                        "Denda",
                      ].map((h) => (
                        <th key={h} className="px-4 py-3">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[var(--border)]">
                    {ringkasan.terlambat.map((p) => (
                      <tr key={p.id} className="hover:bg-[var(--fill)]">
                        <td className="px-4 py-3 font-mono">
                          {p.kodePinjam}
                        </td>
                        <td className="px-4 py-3">
                          {cariAnggota(p.anggotaId)?.nama ?? "—"}
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          {cariBuku(p.bukuId)?.judul ?? "—"}
                        </td>
                        <td className="px-4 py-3">
                          {tanggalPanjang(p.tanggalKembali)}
                        </td>
                        <td className="px-4 py-3 text-[var(--nada-rose-ink)]">
                          {hariTerlambat(p.tanggalKembali)} hari
                        </td>
                        <td className="px-4 py-3 font-bold text-[var(--nada-rose-ink)]">
                          {rupiah(
                            hariTerlambat(p.tanggalKembali) *
                              sistem.dendaPerHari
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-[12px] border border-[var(--kaca-garis)]">
                <table className="w-full min-w-[850px] text-left text-[12.5px]">
                  <thead className="bg-[var(--surface-soft)] text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    <tr>
                      {[
                        "ID Pinjam",
                        "Judul Buku",
                        "Peminjam",
                        "Kategori",
                        "Tgl Pinjam",
                        "Batas Kembali",
                        "Status",
                      ].map((h) => (
                        <th key={h} className="px-4 py-3">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[var(--border)]">
                    {dataTabel.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-12 text-center text-[var(--muted)]"
                        >
                          Tidak ada data ditemukan pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      peminjamanHalaman.map((p) => {
                        const b = cariBuku(p.bukuId);
                        const a = cariAnggota(p.anggotaId);

                        return (
                          <tr
                            key={p.id}
                            className="transition hover:bg-[var(--fill)]/70"
                          >
                            <td className="px-4 py-3 font-mono font-semibold text-[var(--foreground)]">
                              {p.kodePinjam}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex min-w-0 items-center gap-2.5">
                                {b && (
                                  <SampulBuku
                                    buku={b}
                                    rounded="rounded-[4px]"
                                    tampilkanJudul={false}
                                    className="h-10 w-7 shrink-0"
                                  />
                                )}
                                <span className="max-w-[220px] truncate font-bold text-[var(--foreground)]">
                                  {b?.judul ?? "—"}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[var(--muted)]">
                              {a?.nama ?? "—"}
                            </td>
                            <td className="px-4 py-3 text-[var(--muted)]">
                              {a?.jenis ?? "—"}
                            </td>
                            <td className="px-4 py-3 font-mono text-[var(--muted)]">
                              {fmtID(p.tanggalPinjam, {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-[var(--foreground)]">
                              {fmtID(p.tanggalKembali, {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <span
                                className={`rounded-md px-2 py-1 text-[10px] font-bold ${kelasPilStatus(
                                  statusPeminjaman(p)
                                )}`}
                              >
                                {statusPeminjaman(p).toUpperCase()}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Navigasi halaman memakai komponen yang sama dengan Data Anggota. */}
            {jenisLaporan === "inventaris" ? (
              <Pagination
                halaman={halamanBuku}
                totalHalaman={totalHalamanBuku}
                mulai={mulaiBuku}
                total={bukuTampil.length}
                perHalaman={PER_HALAMAN}
                satuan="judul buku"
                onPilih={setHalamanTabel}
                label="Navigasi halaman inventaris buku"
                className="mt-4"
              />
            ) : jenisLaporan === "sirkulasi" ? (
              <Pagination
                halaman={halamanPeminjaman}
                totalHalaman={totalHalamanPeminjaman}
                mulai={mulaiPeminjaman}
                total={peminjamanTampil.length}
                perHalaman={PER_HALAMAN}
                satuan="peminjaman"
                onPilih={setHalamanTabel}
                label="Navigasi halaman laporan peminjaman"
                className="mt-4"
              />
            ) : null}
          </section>

        </>
        )}
    </div>
  );
}
