"use client";

import { useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useBoleh } from "@/lib/auth";
import { useToast } from "@/components/toast";
import { Badge, EmptyState, Modal, StatCard } from "@/components/ui";
import { Pagination } from "@/components/pagination";
import {
  KepalaInventaris,
  NavigasiInventaris,
  pesanGalat,
  useMuatApi,
} from "@/components/inventaris-ui";

// Hasil Sinkronisasi — membandingkan stok tercatat (buku.stok) dengan jumlah
// eksemplar yang benar-benar ada (salinan hilang tidak dihitung). Tombol
// perbaiki menulis habis salinan hilang lalu menyamakan stok; terbuka untuk
// Admin dan Super Admin (izin `katalog.kelola`).

interface BarisSinkron {
  buku_id: string;
  judul: string;
  penulis: string;
  kategori: string;
  rak: string;
  stok: number;
  total_eksemplar: number;
  tersedia: number;
  dipinjam: number;
  rusak: number;
  hilang: number;
  status_sistem: string;
  fisik: number;
  selisih: number;
  keterangan: string;
}

interface ResponRekonsiliasi {
  ringkasan: BarisSinkron[];
  total_judul: number;
  total_eksemplar: number;
  total_tersedia: number;
  total_dipinjam: number;
  total_rusak: number;
  total_hilang: number;
  perlu_diperbaiki: number;
}

// 15 baris per halaman agar tabel tetap ringkas saat judul bertambah.
const PER_HALAMAN = 15;

export default function HalamanRekonsiliasi({
  tertanam = false,
}: {
  tertanam?: boolean;
} = {}) {
  const toast = useToast();
  const bolehKelola = useBoleh("katalog.kelola");

  const [memperbaiki, setMemperbaiki] = useState(false);
  const [bukaPerbaikan, setBukaPerbaikan] = useState(false);
  const [hanyaSelisih, setHanyaSelisih] = useState(false);
  const [halaman, setHalaman] = useState(1);
  const [segar, setSegar] = useState(0);

  const { data: mentah, memuat, galat } = useMuatApi<ResponRekonsiliasi>(
    "/api/eksemplar/rekonsiliasi",
    segar,
  );

  const data = useMemo<ResponRekonsiliasi | null>(() => {
    if (!mentah) return null;
    return { ...mentah, ringkasan: Array.isArray(mentah.ringkasan) ? mentah.ringkasan : [] };
  }, [mentah]);

  const baris = useMemo(() => {
    const daftar = data?.ringkasan ?? [];
    return hanyaSelisih ? daftar.filter((r) => Number(r.selisih) !== 0) : daftar;
  }, [data, hanyaSelisih]);

  const totalHalaman = Math.max(1, Math.ceil(baris.length / PER_HALAMAN));
  const halamanAman = Math.min(halaman, totalHalaman);
  const mulai = (halamanAman - 1) * PER_HALAMAN;
  const barisHalaman = baris.slice(mulai, mulai + PER_HALAMAN);

  // Jumlah salinan yang benar-benar ada (salinan hilang tidak dihitung).
  const totalFisik = useMemo(
    () =>
      (data?.ringkasan ?? []).reduce(
        (total, r) => total + (Number(r.fisik) || 0),
        0,
      ),
    [data],
  );

  // Hanya judul yang stoknya tidak sama dengan jumlah fisik yang diubah saat
  // perbaikan dijalankan; daftar ini juga ditampilkan di dialog konfirmasi.
  const daftarSelisih = useMemo(
    () => (data?.ringkasan ?? []).filter((r) => Number(r.selisih) !== 0),
    [data],
  );

  const perbaiki = async () => {
    setMemperbaiki(true);
    try {
      const res = await apiFetch<{ diperbaiki: number }>("/api/eksemplar/rekonsiliasi", {
        method: "POST",
      });
      toast.sukses(
        res.diperbaiki > 0
          ? `${res.diperbaiki} salinan hilang ditulis habis; stok disamakan.`
          : "Tidak ada salinan hilang — stok sudah sesuai.",
      );
      setSegar((s) => s + 1);
      setBukaPerbaikan(false);
    } catch (e) {
      toast.gagal(pesanGalat(e));
    } finally {
      setMemperbaiki(false);
    }
  };

  // Dialog konfirmasi hanya perlu saat ada judul menyimpang; bila stok sudah
  // sesuai, permintaan langsung dikirim dan server menjawab "sudah sesuai".
  const mintaPerbaiki = () => {
    if (daftarSelisih.length === 0) {
      void perbaiki();
      return;
    }
    setBukaPerbaikan(true);
  };

  return (
    <div className="space-y-6">
      {!tertanam && (
      <div className="space-y-4">
      <KepalaInventaris
        aksi={
          bolehKelola ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={mintaPerbaiki}
              disabled={memperbaiki || memuat}
            >
              {memperbaiki ? "Memperbaiki…" : "Perbaiki Stok"}
            </button>
          ) : null
        }
      />

      <NavigasiInventaris />
      </div>
      )}

      {/* Saat tertanam, aksi perbaikan massal tetap tersedia. */}
      {tertanam && bolehKelola && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={mintaPerbaiki}
          disabled={memperbaiki || memuat}
        >
          {memperbaiki ? "Memperbaiki…" : "Perbaiki Stok"}
        </button>
      )}

      {!bolehKelola && (
        <p className="text-xs text-[var(--muted)]">
          Perbaikan stok massal hanya tersedia untuk petugas dengan izin kelola
          buku (Admin/Super Admin).
        </p>
      )}

      {galat && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] px-4 py-3 text-sm text-[var(--nada-rose-ink)] sm:flex-row sm:items-center"
        >
          <span>{galat}</span>
          <button
            type="button"
            className="shrink-0 font-semibold underline"
            onClick={() => setSegar((s) => s + 1)}
          >
            Coba muat ulang
          </button>
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Salinan Fisik"
          value={data ? totalFisik : "—"}
          sub={`dari ${data ? data.total_judul : "—"} judul`}
          tone="brand"
          ikon="M20 7l-8-4-8 4v10l8 4 8-4V7z"
        />
        <StatCard
          label="Tersedia"
          value={data ? data.total_tersedia : "—"}
          sub={`${data ? data.total_dipinjam : "—"} sedang dipinjam`}
          tone="sky"
          ikon="M20 6L9 17l-5-5"
        />
        <StatCard
          label="Rusak / Hilang"
          value={data ? data.total_rusak + data.total_hilang : "—"}
          sub={`${data ? data.total_rusak : "—"} rusak · ${data ? data.total_hilang : "—"} hilang`}
          tone="amber"
          ikon="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"
        />
        <StatCard
          label="Perlu Diperbaiki"
          value={data ? data.perlu_diperbaiki : "—"}
          sub="judul dengan selisih stok"
          tone="rose"
          ikon="M3 12h4l3 8 4-16 3 8h4"
        />
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <h2 className="font-bold">Rincian per judul</h2>
          <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--brand)]"
              checked={hanyaSelisih}
              onChange={(e) => {
                setHanyaSelisih(e.target.checked);
                setHalaman(1);
              }}
            />
            Tampilkan hanya yang menyimpang
          </label>
        </div>

        {memuat ? (
          <div className="p-10 text-center text-sm text-[var(--muted)]">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--brand)]" />
            Menghitung sinkronisasi…
          </div>
        ) : baris.length === 0 ? (
          <EmptyState
            kartu={false}
            pesan={hanyaSelisih ? "Semua stok sudah sesuai" : "Belum ada data inventaris"}
            sub={
              hanyaSelisih
                ? "Tidak ada judul yang perlu diperbaiki."
                : "Tambahkan eksemplar terlebih dahulu."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Judul</th>
                  <th className="text-right">Stok</th>
                  <th className="text-right">Fisik</th>
                  <th className="text-right">Selisih</th>
                  <th>Status</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {barisHalaman.map((r) => {
                  const selisih = Number(r.selisih) || 0;
                  return (
                    <tr key={r.buku_id}>
                      <td>
                        <div className="font-semibold text-[var(--foreground)]">{r.judul}</div>
                        <div className="text-xs text-[var(--muted)]">
                          {r.penulis || "Tanpa penulis"} · {r.rak || "tanpa rak"}
                        </div>
                      </td>
                      <td className="text-right font-semibold">{Number(r.stok) || 0}</td>
                      <td className="text-right font-semibold">{Number(r.fisik) || 0}</td>
                      <td className="text-right font-semibold">
                        {selisih > 0 ? `+${selisih}` : selisih}
                      </td>
                      <td>
                        {Number(r.total_eksemplar) === 0 ? (
                          <Badge tone="slate">Belum ada eksemplar</Badge>
                        ) : selisih === 0 ? (
                          <Badge tone="green">Sesuai</Badge>
                        ) : selisih > 0 ? (
                          <Badge tone="amber">Stok lebih</Badge>
                        ) : (
                          <Badge tone="rose">Stok kurang</Badge>
                        )}
                      </td>
                      <td className="text-sm text-[var(--muted)]">{r.keterangan}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!memuat && baris.length > 0 && totalHalaman <= 1 && (
          <div className="border-t border-[var(--border)] px-5 py-3 text-xs text-[var(--muted)]">
            Menampilkan {baris.length} judul
          </div>
        )}
      </section>

      <Pagination
        halaman={halamanAman}
        totalHalaman={totalHalaman}
        mulai={mulai}
        total={baris.length}
        perHalaman={PER_HALAMAN}
        satuan="judul"
        onPilih={setHalaman}
        label="Navigasi halaman perbaiki selisih"
      />

      {/* KONFIRMASI PERBAIKI SELISIH — menggantikan window.confirm bawaan
          browser agar rinciannya bisa dibaca sebelum menulis habis salinan. */}
      <Modal
        open={bukaPerbaikan}
        onClose={() => {
          if (!memperbaiki) setBukaPerbaikan(false);
        }}
        title="Perbaiki Selisih Stok"
        subtitle="Stok katalog akan disamakan dengan salinan fisik yang benar-benar ada."
        width="max-w-lg"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setBukaPerbaikan(false)}
              disabled={memperbaiki}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void perbaiki()}
              disabled={memperbaiki}
            >
              {memperbaiki
                ? "Memperbaiki…"
                : `Perbaiki ${daftarSelisih.length} Judul`}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--nada-amber-bg)] px-2 py-3">
              <div className="text-[19px] font-extrabold leading-none text-[var(--nada-amber-ink)]">
                {daftarSelisih.length}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-[var(--nada-amber-ink)]">
                judul menyimpang
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] px-2 py-3">
              <div className="text-[19px] font-extrabold leading-none text-[var(--nada-rose-ink)]">
                {data ? data.total_hilang : "—"}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-[var(--nada-rose-ink)]">
                salinan hilang
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--fill)] px-2 py-3">
              <div className="text-[19px] font-extrabold leading-none">
                {data ? totalFisik : "—"}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-[var(--muted)]">
                salinan fisik
              </div>
            </div>
          </div>

          <div className="flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--nada-amber-bg)] px-3.5 py-3">
            <svg
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nada-amber-ink)]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
            </svg>
            <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              Salinan berstatus <strong>hilang</strong> akan ditulis habis (dikeluarkan
              dari koleksi), lalu stok tiap judul disamakan dengan jumlah fisik.
              Tindakan ini tercatat di riwayat inventaris dan tidak bisa dibatalkan.
            </p>
          </div>

          {daftarSelisih.length > 0 && (
            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                Judul yang disamakan
              </div>
              <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {daftarSelisih.slice(0, 8).map((r) => (
                  <li
                    key={r.buku_id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-[var(--fill)] px-3 py-2"
                  >
                    <span className="min-w-0 truncate text-[12.5px] font-semibold">
                      {r.judul}
                    </span>
                    <span className="shrink-0 text-[11.5px] tabular-nums text-[var(--muted)]">
                      stok {Number(r.stok) || 0} · fisik {Number(r.fisik) || 0}
                    </span>
                  </li>
                ))}
              </ul>
              {daftarSelisih.length > 8 && (
                <p className="mt-2 text-[11.5px] text-[var(--muted)]">
                  +{daftarSelisih.length - 8} judul lainnya
                </p>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
