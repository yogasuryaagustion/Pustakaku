
"use client";

import { useMemo, useState } from "react";
import { useLibrary, useHelper, hariTerlambat } from "@/lib/library-context";
import { useBoleh } from "@/lib/auth";
import { useSistem } from "@/lib/sistem";
import { EmptyState, rupiah, tanggalPanjang } from "@/components/ui";
import { GrafikTren } from "@/components/grafik-tren";
import { AngkaHitung, NaikBertahap } from "@/components/gerak";
import { unduhXlsx, type LembarXlsx, type SelXlsx } from "@/lib/xlsx";
import { cetakHTML, eskapHTML } from "@/lib/cetak";
// Menu Analitik digabung: Kunjungan & Presensi menjadi tab pertama halaman ini.
import { MonitoringKunjungan } from "@/components/monitoring-kunjungan";

type JenisLaporan = "sirkulasi" | "denda" | "inventaris";

const LABEL_LAPORAN: Record<JenisLaporan, string> = {
  sirkulasi: "Laporan Sirkulasi Peminjaman Bulanan",
  denda: "Laporan Denda & Keuangan",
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

const TAB_LAPORAN: { id: TabLaporan; label: string }[] = [
  { id: "kunjungan", label: "Kunjungan & Presensi" },
  { id: "buku", label: "Laporan Buku" },
  { id: "peminjaman", label: "Laporan Peminjaman" },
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

  const [tab, setTab] = useState<TabLaporan>("kunjungan");
  const [jenisPilihan, setJenisLaporan] = useState<JenisLaporan>("sirkulasi");
  const [tanggalAcuan, setTanggalAcuan] = useState(tanggalLokalISO);
  const [cariTabel, setCariTabel] = useState("");

  const jenisLaporan: JenisLaporan =
    tab === "buku"
      ? "inventaris"
      : tab === "peminjaman" && jenisPilihan === "inventaris"
        ? "sirkulasi"
        : jenisPilihan;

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

  const ringkasan = useMemo(() => {
    const totalPeminjaman = peminjaman.length;
    const masihDipinjam = peminjaman.filter(
      (p) => p.status === "Dipinjam"
    ).length;

    const terlambat = peminjaman.filter(
      (p) =>
        p.status === "Dipinjam" &&
        hariTerlambat(p.tanggalKembali) > 0
    );

    const sudahKembali = peminjaman.filter(
      (p) => p.status !== "Dipinjam"
    );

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
        p.status,
        telat,
        p.denda,
      ];
    });

    return {
      ringkas: [
        ...meta,
        ["Total Transaksi", aktivitasPeriode.length],
        ["Peminjaman", ringkasanPeriode.dipinjam],
        ["Pengembalian", ringkasanPeriode.dikembalikan],
        ["Pengunjung Unik", ringkasanPeriode.pengunjungUnik],
        ["Keterlambatan", ringkasanPeriode.terlambat],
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

  return (
    <div className="min-h-full space-y-5 pb-8">
      {/* Kepala halaman — label, judul, dan tab seperti referensi. */}
      <div>
        <span className="inline-flex rounded-[6px] bg-[var(--nada-teal-bg)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--brand-ink)]">
          Analitik
        </span>
        <h1 className="pk-h1 mt-3">Laporan</h1>
      </div>

      {/* Navigasi tab laporan — selebar isinya supaya tidak menyisakan
          pil kosong panjang di sisi kanan. */}
      <nav
        aria-label="Navigasi laporan"
        className="tanpa-scrollbar inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-[var(--kaca-garis)] bg-[var(--surface-soft)] p-1"
      >
        {TAB_LAPORAN.map((item) => {
          // Kunjungan punya sumber data sendiri (API), jadi tanpa angka di tab.
          const jumlah =
            item.id === "buku"
              ? buku.length
              : item.id === "peminjaman"
                ? peminjaman.length
                : null;

          return (
            <button
              key={item.id}
              onClick={() => {
                setTab(item.id);
                setCariTabel("");
              }}
              aria-current={tab === item.id ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-[7px] text-[12.5px] font-semibold transition ${
                tab === item.id
                  ? "bg-[var(--surface)] text-[var(--foreground)] shadow-[0_2px_8px_rgba(14,42,32,0.12)] ring-1 ring-[var(--kaca-garis)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {item.label}
              {jumlah !== null && (
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    tab === item.id
                      ? "text-[var(--brand-ink)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {jumlah}
                </span>
              )}
            </button>
          );
        })}
      </nav>

        {tab === "kunjungan" ? (
          <MonitoringKunjungan tertanam />
        ) : (
        <>
          {/* KPI laporan umum */}
          <NaikBertahap className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label:
                  tab === "buku" ? "Total Judul Buku" : "Total Peminjaman",
                value:
                  tab === "buku"
                    ? buku.length
                    : ringkasan.totalPeminjaman,
                sub:
                  tab === "buku"
                    ? "Koleksi terdaftar"
                    : "Seluruh transaksi tercatat",
                icon: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z M4 5.5V21 M8 7h8 M8 11h8",
                tone: "teal",
                utama: true,
              },
              {
                label:
                  tab === "buku" ? "Total Eksemplar" : "Masih Dipinjam",
                value:
                  tab === "buku"
                    ? buku.reduce((s, b) => s + b.stok, 0)
                    : ringkasan.masihDipinjam,
                sub:
                  tab === "buku"
                    ? "Jumlah stok buku"
                    : "Sedang di tangan anggota",
                icon: "M12 7v5l3 2 M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9z",
                tone: "amber",
                utama: false,
              },
              {
                label:
                  tab === "buku" ? "Kategori Koleksi" : "Telah Kembali",
                value:
                  tab === "buku"
                    ? perKategori.length
                    : ringkasan.sudahKembali.length,
                sub:
                  tab === "buku"
                    ? "Klasifikasi buku"
                    : "Transaksi selesai",
                icon: "m5 12 4 4L19 6",
                tone: "green",
                utama: false,
              },
              {
                label:
                  tab === "buku" ? "Sedang Dipinjam" : "Keterlambatan",
                value:
                  tab === "buku"
                    ? buku.reduce(
                        (s, b) => s + jumlahDipinjam(b.id),
                        0
                      )
                    : ringkasan.terlambat.length,
                sub:
                  tab === "buku"
                    ? "Eksemplar dalam sirkulasi"
                    : "Melewati batas kembali",
                icon: "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
                tone: "rose",
                utama: false,
              },
            ].map((item) => (
              <article
                key={item.label}
                className="flex min-h-[104px] flex-col justify-between rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    {item.label}
                  </p>

                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-[10px] ${
                      item.tone === "amber"
                        ? "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]"
                        : item.tone === "green"
                          ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                          : item.tone === "rose"
                            ? "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]"
                            : "bg-[var(--nada-teal-bg)] text-[var(--brand-ink)]"
                    }`}
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d={item.icon} />
                    </svg>
                  </span>
                </div>

                <div>
                  <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
                    {typeof item.value === "number" ? (
                      <AngkaHitung nilai={item.value} />
                    ) : (
                      item.value
                    )}
                  </p>
                  <p className="mt-2 text-[11.5px] text-[var(--muted)]">
                    {item.sub}
                  </p>
                </div>
              </article>
            ))}
          </NaikBertahap>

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
                    {tab === "buku"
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

            {tab === "buku" ? (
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

          {/* Generator dan tabel laporan */}
          <section className="pk-kaca-kartu space-y-3 rounded-[18px] border p-4 sm:p-5">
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

                <select
                  value={jenisLaporan}
                  onChange={(e) =>
                    setJenisLaporan(e.target.value as JenisLaporan)
                  }
                  disabled={tab === "buku"}
                  className="min-h-9 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--foreground)] outline-none focus:border-[var(--brand-solid)]"
                >
                  {tab !== "buku" && (
                    <>
                      <option value="sirkulasi">Sirkulasi</option>
                      <option value="denda">Denda & Sanksi</option>
                    </>
                  )}
                  {tab !== "peminjaman" && (
                    <option value="inventaris">Inventaris Buku</option>
                  )}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={unduhExcel}
                  disabled={!bolehEkspor || !generatorSiap}
                  className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--card)] px-4 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--fill)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ▦ Ekspor Excel
                </button>

                <button
                  onClick={cetakPdf}
                  disabled={!bolehEkspor || !generatorSiap}
                  className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[var(--brand-solid)] px-4 text-xs font-bold text-white transition hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ▣ Cetak PDF
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-[var(--muted)]">
                <strong className="font-mono text-[var(--foreground)]">
                  {jenisLaporan === "inventaris"
                    ? buku.length
                    : jenisLaporan === "denda"
                      ? dendaPeriode.length +
                        ringkasan.terlambat.length
                      : dataTabel.length}{" "}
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
                onChange={(e) => setCariTabel(e.target.value)}
                placeholder="Cari dalam tabel..."
                className="min-h-9 w-full rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3.5 text-xs placeholder:text-slate-400 focus:border-[var(--brand-solid)] focus:outline-none sm:max-w-64"
              />
            </div>

            {jenisLaporan === "inventaris" ? (
              <div className="overflow-x-auto rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)]">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-[var(--glass-surface)] text-[10px] font-bold uppercase text-[var(--muted)]">
                    <tr>
                      {[
                        "Judul Buku",
                        "Penulis",
                        "Kategori",
                        "Stok",
                        "Dipinjam",
                        "Tersedia",
                      ].map((h) => (
                        <th key={h} className="px-4 py-3">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[var(--border)]">
                    {buku
                      .filter(
                        (b) =>
                          !cariTabel ||
                          [b.judul, b.penulis, b.kategori].some((v) =>
                            String(v)
                              .toLowerCase()
                              .includes(cariTabel.toLowerCase())
                          )
                      )
                      .map((b) => (
                        <tr key={b.id} className="hover:bg-[var(--fill)]">
                          <td className="px-4 py-3 font-bold text-[var(--foreground)]">
                            {b.judul}
                          </td>
                          <td className="px-4 py-3 text-[var(--muted)]">
                            {b.penulis || "—"}
                          </td>
                          <td className="px-4 py-3 text-[var(--muted)]">
                            {b.kategori}
                          </td>
                          <td className="px-4 py-3 font-mono">
                            {b.stok}
                          </td>
                          <td className="px-4 py-3 font-mono">
                            {jumlahDipinjam(b.id)}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-[var(--nada-green-ink)]">
                            {stokTersedia(b.id)}
                          </td>
                        </tr>
                      ))}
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
              <div className="overflow-x-auto rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)]">
                <table className="w-full min-w-[850px] text-left text-xs">
                  <thead className="bg-[var(--glass-surface)] text-[10px] font-bold uppercase text-[var(--muted)]">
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
                      dataTabel.map((p) => {
                        const b = cariBuku(p.bukuId);
                        const a = cariAnggota(p.anggotaId);
                        const telat =
                          p.status === "Dipinjam" &&
                          hariTerlambat(p.tanggalKembali) > 0;

                        return (
                          <tr
                            key={p.id}
                            className="transition hover:bg-[var(--fill)]/70"
                          >
                            <td className="px-4 py-3 font-mono font-semibold text-[var(--foreground)]">
                              {p.kodePinjam}
                            </td>
                            <td className="max-w-xs truncate px-4 py-3 font-bold text-[var(--foreground)]">
                              {b?.judul ?? "—"}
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
                                className={`rounded-md px-2 py-1 text-[10px] font-bold ${
                                  telat
                                    ? "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]"
                                    : p.status === "Dipinjam"
                                      ? "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]"
                                      : "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                                }`}
                              >
                                {telat
                                  ? "TERLAMBAT"
                                  : p.status.toUpperCase()}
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
          </section>

          {/* Statistik koleksi dan buku populer */}
          {tab === "buku" && (
            <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <div className="pk-kaca-kartu rounded-[18px] border p-5">
                <h2 className="text-sm font-bold text-[var(--foreground)]">
                  Koleksi per Kategori
                </h2>
                <p className="mb-4 mt-1 text-xs text-[var(--muted)]">
                  Distribusi judul dan jumlah eksemplar
                </p>

                {perKategori.length === 0 ? (
                  <EmptyState pesan="Belum ada kategori buku" />
                ) : (
                  perKategori.map((k) => (
                    <div key={k.kategori} className="mb-4">
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-[var(--foreground)]">
                          {k.kategori}
                        </span>
                        <span className="text-[var(--muted)]">
                          {k.judul} judul · {k.eksemplar} eksemplar
                        </span>
                      </div>

                      <div className="h-2 overflow-hidden rounded-full bg-[var(--glass-surface)]">
                        <div
                          className="h-full rounded-full bg-[var(--brand)]"
                          style={{
                            width: `${
                              (k.eksemplar / maxEksemplar) * 100
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="pk-kaca-kartu overflow-hidden rounded-[18px] border">
                <div className="border-b border-[var(--glass-border)] p-5">
                  <h2 className="text-sm font-bold text-[var(--foreground)]">
                    Buku Paling Banyak Dipinjam
                  </h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Berdasarkan frekuensi transaksi
                  </p>
                </div>

                {populer.length === 0 ? (
                  <div className="p-5">
                    <EmptyState pesan="Belum ada data peminjaman buku" />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--glass-surface)] text-[10px] uppercase text-[var(--muted)]">
                        <tr>
                          <th className="px-5 py-3">#</th>
                          <th className="px-5 py-3">Judul Buku</th>
                          <th className="px-5 py-3 text-right">
                            Dipinjam
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-[var(--border)]">
                        {populer.map(({ buku: b, n }, i) => (
                          <tr key={b!.id}>
                            <td className="px-5 py-3 text-[var(--muted)]">
                              #{i + 1}
                            </td>
                            <td className="px-5 py-3 font-semibold text-[var(--foreground)]">
                              {b!.judul}
                            </td>
                            <td className="px-5 py-3 text-right font-bold text-[var(--brand-ink)]">
                              {n}x
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}
        </>
        )}
    </div>
  );
}
