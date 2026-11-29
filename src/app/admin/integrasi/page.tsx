"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  type BadgeTone,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { AngkaHitung, Naik, NaikBertahap } from "@/components/gerak";
import { apiFetch } from "@/lib/api";
import type {
  BarisPratinjau,
  RingkasanSinkron,
  StatusSinkron,
} from "@/lib/oncard/tipe";

// === Integrasi OnCard =====================================================
// Satu-satunya halaman pemakai GET/POST /api/integrasi/oncard/sync.
//
// Alur: pratinjau dulu (tidak menulis apa pun), baru tulis. Server yang
// memutuskan baris mana yang boleh ditulis — halaman ini tidak pernah
// mengirim daftar baris, hanya `{ tulis }`, sehingga pencocokan & aturan
// konflik tetap satu sumber di route + RPC.
//
// Izin halaman: `integrasi.kelola` (RUTE_IZIN di src/lib/akses.ts). Super Admin
// memilikinya secara bawaan; admin lain hanya bila dicentang di Kontrol Akses.

interface StatusIntegrasi {
  /** Penyedia aktif dari env AKADEMIK_PENYEDIA (oncard | http). */
  penyedia?: string;
  mock: boolean;
  siap: boolean;
  baseUrl: string | null;
  punyaKunci: boolean;
  batasHalaman: number;
  maksHalaman: number;
  bolehMenulis: boolean;
  jumlahPemetaan: number;
  terakhirSinkron: string | null;
}

const LABEL_STATUS: Record<StatusSinkron, string> = {
  baru: "Baru",
  diperbarui: "Diperbarui",
  sama: "Sama",
  bentrok: "Bentrok",
  gagal: "Gagal",
};

const TON_STATUS: Record<StatusSinkron, BadgeTone> = {
  baru: "teal",
  diperbarui: "sky",
  sama: "slate",
  bentrok: "amber",
  gagal: "rose",
};

const URUTAN_KARTU: StatusSinkron[] = [
  "baru",
  "diperbarui",
  "sama",
  "bentrok",
  "gagal",
];

function waktu(iso?: string | null): string {
  if (!iso) return "belum pernah";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return t.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

/** Chip kecil untuk nama field — dipakai `ubah` maupun hasil identitas. */
function Chip({ teks, tone = "slate" }: { teks: string; tone?: BadgeTone }) {
  return <Badge tone={tone}>{teks}</Badge>;
}

const NADA_KARTU: Record<string, string> = {
  teal: "bg-[var(--nada-teal-bg)] text-[var(--brand-ink)]",
  sky: "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]",
  green: "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]",
  amber: "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]",
  rose: "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]",
  slate: "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]",
};

/** Kartu angka ringkas, mengikuti deret KPI pada referensi. */
function KartuAngka({
  label,
  nilai,
  sub,
  tone,
  ikon,
}: {
  label: string;
  nilai: number | string;
  sub?: string;
  tone: keyof typeof NADA_KARTU;
  ikon: string;
}) {
  return (
    <div className="flex min-h-[104px] flex-col justify-between rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
          {label}
        </p>
        <span
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-[10px] ${NADA_KARTU[tone]}`}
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
            <path d={ikon} />
          </svg>
        </span>
      </div>

      <div>
        <p className="text-[26px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
          {typeof nilai === "number" ? <AngkaHitung nilai={nilai} /> : nilai}
        </p>
        {sub && (
          <p className="mt-2 truncate text-[11.5px] text-[var(--muted)]">
            {sub}
          </p>
        )}
      </div>
    </div>
  );
}

export default function IntegrasiOnCardPage() {
  const toast = useToast();

  const [status, setStatus] = useState<StatusIntegrasi | null>(null);
  const [memuatStatus, setMemuatStatus] = useState(true);
  const [galatStatus, setGalatStatus] = useState("");

  const [hasil, setHasil] = useState<RingkasanSinkron | null>(null);
  const [galat, setGalat] = useState("");
  const [proses, setProses] = useState<"pratinjau" | "tulis" | null>(null);
  const [tanyaTulis, setTanyaTulis] = useState(false);
  const [saring, setSaring] = useState<"masalah" | "semua">("masalah");

  const muatStatus = useCallback(async () => {
    setMemuatStatus(true);
    setGalatStatus("");
    try {
      const data = await apiFetch<{ integrasi: StatusIntegrasi }>(
        "/api/integrasi/oncard/sync",
      );
      setStatus(data.integrasi);
    } catch (e) {
      setGalatStatus(
        e instanceof Error ? e.message : "Gagal membaca status integrasi.",
      );
    } finally {
      setMemuatStatus(false);
    }
  }, []);

  // Pemuatan awal ditulis inline (bukan memanggil muatStatus) supaya tidak ada
  // setState sinkron di badan effect — muatStatus tetap dipakai tombol manual.
  useEffect(() => {
    let aktif = true;

    (async () => {
      try {
        const data = await apiFetch<{ integrasi: StatusIntegrasi }>(
          "/api/integrasi/oncard/sync",
        );
        if (aktif) setStatus(data.integrasi);
      } catch (e) {
        if (aktif) {
          setGalatStatus(
            e instanceof Error ? e.message : "Gagal membaca status integrasi.",
          );
        }
      } finally {
        if (aktif) setMemuatStatus(false);
      }
    })();

    return () => {
      aktif = false;
    };
  }, []);

  async function jalankan(tulis: boolean) {
    setProses(tulis ? "tulis" : "pratinjau");
    setGalat("");

    try {
      const data = await apiFetch<RingkasanSinkron>("/api/integrasi/oncard/sync", {
        method: "POST",
        body: { tulis },
      });
      setHasil(data);

      const r = data.ringkasan;
      toast.sukses(
        tulis
          ? `Sinkronisasi selesai: ${r.baru} baru, ${r.diperbarui} diperbarui, ${r.bentrok} bentrok, ${r.gagal} gagal.`
          : `Pratinjau siap: ${r.baru} baru, ${r.diperbarui} diperbarui, ${r.bentrok} bentrok, ${r.gagal} gagal.`,
      );

      // Angka pemetaan & waktu sinkron berubah setelah penulisan.
      if (tulis) void muatStatus();
    } catch (e) {
      const pesan = e instanceof Error ? e.message : "Sinkronisasi gagal.";
      setGalat(pesan);
      toast.gagal(pesan);
    } finally {
      setProses(null);
    }
  }

  const baris = useMemo(() => {
    if (!hasil) return [];
    if (saring === "semua") return hasil.baris;
    return hasil.baris.filter((b) => b.status === "bentrok" || b.status === "gagal");
  }, [hasil, saring]);

  const jumlahMasalah = hasil
    ? hasil.ringkasan.bentrok + hasil.ringkasan.gagal
    : 0;

  const siapTarikan = Boolean(status?.siap);
  const bolehTulis = Boolean(status?.bolehMenulis);
  const sedangSibuk = proses !== null;
  const gagalStatus = Boolean(galatStatus) && !status;

  return (
    <main className="min-h-full space-y-5 pb-8">
      {/* Kepala halaman — label, judul, dan deskripsi seperti referensi. */}
      <div>
        <span className="inline-flex rounded-[6px] bg-[var(--nada-teal-bg)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--brand-ink)]">
          Sistem
        </span>
        <h1 className="pk-h1 mt-3">Integrasi OnCard</h1>
        <p className="pk-lead">Sinkronisasi pemetaan anggota ke kartu OnCard.</p>
      </div>

      {memuatStatus && !status ? (
        <div className="rounded-[20px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-6 py-16 text-center">
          <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-4 border-[var(--surface-soft)] border-t-[var(--brand-solid)]" />
          <p className="text-[13px] text-[var(--muted)]">
            Membaca status integrasi…
          </p>
        </div>
      ) : gagalStatus ? (
        <Naik>
        <section className="rounded-[20px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-6 py-14 text-center shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-[14px] bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
            </svg>
          </span>

          <h2 className="mt-4 text-[17px] font-extrabold tracking-tight">
            Status integrasi gagal dibaca
          </h2>

          <p className="mx-auto mt-2 max-w-xl text-[13px] leading-6 text-[var(--muted)]">
            {galatStatus}
          </p>

          <button
            type="button"
            onClick={() => void muatStatus()}
            className="mt-5 inline-flex items-center justify-center rounded-full bg-[var(--brand-solid)] px-6 py-2.5 text-[12.5px] font-bold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:-translate-y-0.5 hover:bg-[var(--brand-solid-hover)]"
          >
            Coba Lagi
          </button>
        </section>
        </Naik>
      ) : (
        <div className="space-y-4">
      {/* Kepala: kondisi integrasi + aksi */}
      <div className="rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(14,42,32,0.05)] sm:p-6">
        <p className="max-w-3xl text-sm text-[var(--muted)]">
          Tarik data anggota dari OnCard, cocokkan dengan data perpustakaan lewat
          pemetaan kartu, lalu tulis identitas yang berbeda. Siswa yang belum
          terdaftar dibuatkan anggota dan kartu perpustakaan secara otomatis.
          Pratinjau tidak mengubah database; penulisan memakai izin{" "}
          <code>integrasi.kelola</code>.
        </p>

        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Chip
            teks={
              status?.mock
                ? "Mode data contoh (tidak menulis)"
                : status?.penyedia === "http"
                  ? "Sumber: API akademik"
                  : "Sumber: API OnCard"
            }
            tone={status?.mock ? "amber" : "teal"}
          />
          <Chip
            teks={siapTarikan ? "Konfigurasi siap" : "Belum dikonfigurasi"}
            tone={siapTarikan ? "green" : "rose"}
          />
          <Chip
            teks={bolehTulis ? "Penulisan aktif" : "Hanya pratinjau"}
            tone={bolehTulis ? "sky" : "slate"}
          />
          {status?.baseUrl && (
            <span className="rounded-full bg-[var(--fill)] px-2.5 py-1 font-mono text-[var(--muted)]">
              {status.baseUrl}
            </span>
          )}
        </div>

        <NaikBertahap className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <KartuAngka
            label="Pemetaan tersimpan"
            nilai={status?.jumlahPemetaan ?? 0}
            sub="baris anggota_oncard"
            tone="teal"
            ikon="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21zM8 8h8M8 12h5"
          />
          <KartuAngka
            label="Sinkron terakhir"
            nilai={status?.terakhirSinkron ? "Ada" : "—"}
            sub={waktu(status?.terakhirSinkron)}
            tone="sky"
            ikon="M12 7v5l3 2M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9z"
          />
          <KartuAngka
            label="Batas halaman"
            nilai={status?.maksHalaman ?? 0}
            sub={`${status?.batasHalaman ?? 0} baris per halaman`}
            tone="slate"
            ikon="M12 3 2 8l10 5 10-5-10-5zM2 16l10 5 10-5M2 12l10 5 10-5"
          />
          <KartuAngka
            label="Butuh perhatian"
            nilai={jumlahMasalah}
            sub={hasil ? "bentrok + gagal pada hasil terakhir" : "jalankan pratinjau"}
            tone={jumlahMasalah > 0 ? "rose" : "amber"}
            ikon="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"
          />
        </NaikBertahap>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-2.5 text-[12.5px] font-semibold text-[var(--foreground)] transition hover:-translate-y-0.5 hover:border-[var(--brand-light)] hover:text-[var(--brand-ink)] disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void jalankan(false)}
            disabled={sedangSibuk || !siapTarikan}
          >
            {proses === "pratinjau" ? "Memuat pratinjau…" : "Pratinjau"}
          </button>

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-full bg-[var(--brand-solid)] px-5 py-2.5 text-[12.5px] font-bold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:-translate-y-0.5 hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            onClick={() => setTanyaTulis(true)}
            disabled={sedangSibuk || !siapTarikan || !bolehTulis}
          >
            {proses === "tulis" ? "Menulis…" : "Tulis ke database"}
          </button>

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-full px-4 py-2.5 text-[12.5px] font-semibold text-[var(--muted)] transition hover:bg-[var(--surface-soft)] hover:text-[var(--brand-ink)] disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void muatStatus()}
            disabled={sedangSibuk || memuatStatus}
          >
            Muat ulang status
          </button>

          {!siapTarikan && (
            <span className="text-xs text-[var(--muted)]">
              Isi <code>ONCARD_BASE_URL</code> + <code>ONCARD_API_KEY</code>, atau
              setel <code>ONCARD_MOCK=1</code>.
            </span>
          )}
        </div>
      </div>

      {galat && (
        <div className="rounded-[16px] border border-[var(--nada-rose-ring,var(--kaca-garis))] bg-[var(--nada-rose-bg)] px-4 py-3 text-[13px] text-[var(--nada-rose-ink)]">
          {galat}
        </div>
      )}

      {/* Ringkasan hasil */}
      {hasil && (
        <>
          <NaikBertahap className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {URUTAN_KARTU.map((s) => (
              <KartuAngka
                key={s}
                label={LABEL_STATUS[s]}
                nilai={hasil.ringkasan[s]}
                sub={
                  s === "bentrok" || s === "gagal"
                    ? "butuh keputusan"
                    : "baris OnCard"
                }
                tone={
                  s === "gagal"
                    ? "rose"
                    : s === "bentrok"
                      ? "amber"
                      : s === "sama"
                        ? "slate"
                        : s === "diperbarui"
                          ? "sky"
                          : "teal"
                }
                ikon={
                  s === "gagal" || s === "bentrok"
                    ? "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"
                    : s === "sama"
                      ? "m5 13 4 4L19 7"
                      : s === "diperbarui"
                        ? "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"
                        : "M12 5v14M5 12h14"
                }
              />
            ))}
          </NaikBertahap>

          <div className="space-y-2 rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-5 text-sm shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={hasil.pratinjau ? "amber" : "green"}>
                {hasil.pratinjau ? "Pratinjau — tidak ada yang ditulis" : "Sudah ditulis"}
              </Badge>
              <span className="text-[var(--muted)]">
                {hasil.total} baris dari{" "}
                {hasil.sumber === "mock"
                  ? "data contoh"
                  : hasil.sumber === "http"
                    ? "API akademik"
                    : "OnCard"}{" "}
                ·
                diambil {waktu(hasil.diambilPada)}
              </span>
            </div>

            {hasil.ditulis && (
              <p>
                Pemetaan: <strong>{hasil.ditulis.baru}</strong> baru ·{" "}
                <strong>{hasil.ditulis.diperbarui}</strong> diperbarui ·{" "}
                <strong>{hasil.ditulis.sama}</strong> sama ·{" "}
                <strong>{hasil.ditulis.gagal}</strong> gagal. Anggota baru dibuat:{" "}
                <strong>{hasil.ditulis.dibuat}</strong>. Identitas:{" "}
                <strong>{hasil.ditulis.identitas.diterapkan}</strong> field diterapkan,{" "}
                <strong>{hasil.ditulis.identitas.dilewati}</strong> dilewati.
              </p>
            )}

            {hasil.catatan.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--muted)]">
                {hasil.catatan.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Daftar baris — default hanya yang butuh keputusan petugas */}
          <div className="overflow-hidden rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <div className="flex flex-col justify-between gap-3 border-b border-[var(--kaca-garis)] px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-[14px] font-bold">Baris hasil sinkronisasi</h2>
                <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
                  Field identitas menunjukkan apa yang sudah diterapkan atau
                  sengaja dilewati beserta alasannya.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className={`rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold transition ${
                    saring === "masalah"
                      ? "bg-[var(--brand-soft)] text-[var(--brand-ink)] ring-1 ring-inset ring-[var(--brand-light)]"
                      : "text-[var(--muted)] hover:bg-[var(--surface-soft)]"
                  }`}
                  onClick={() => setSaring("masalah")}
                >
                  Bentrok & gagal ({jumlahMasalah})
                </button>
                <button
                  type="button"
                  className={`rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold transition ${
                    saring === "semua"
                      ? "bg-[var(--brand-soft)] text-[var(--brand-ink)] ring-1 ring-inset ring-[var(--brand-light)]"
                      : "text-[var(--muted)] hover:bg-[var(--surface-soft)]"
                  }`}
                  onClick={() => setSaring("semua")}
                >
                  Semua ({hasil.baris.length})
                </button>
              </div>
            </div>

            {baris.length === 0 ? (
              <EmptyState
                kartu={false}
                pesan={
                  saring === "masalah"
                    ? "Tidak ada baris bentrok atau gagal."
                    : "Belum ada baris pada hasil ini."
                }
                sub={
                  saring === "masalah"
                    ? "Semua baris berhasil dicocokkan atau cocok dengan pemetaan yang ada."
                    : undefined
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-[var(--kaca-garis)] bg-[var(--surface-soft)] text-left text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Anggota</th>
                      <th className="px-4 py-2.5 font-semibold">OnCard</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold">Identitas</th>
                      <th className="px-4 py-2.5 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {baris.map((b) => (
                      <BarisTabel key={`${b.oncardId}-${b.nama}`} baris={b} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

        </div>
      )}

      <ConfirmDialog
        open={tanyaTulis}
        onClose={() => setTanyaTulis(false)}
        onConfirm={() => void jalankan(true)}
        title="Tulis hasil sinkronisasi?"
        message="Pemetaan kartu dan identitas anggota (nama, telepon, alamat, jenis, pengaktifan) akan ditulis ke database. Siswa OnCard yang belum terdaftar akan dibuatkan anggota + kartu baru dengan nomor AGT otomatis. Perubahan anggota oleh petugas saat proses berjalan tidak ditimpa. Jalankan pratinjau lebih dulu bila belum yakin."
        confirmLabel="Tulis sekarang"
      />
    </main>
  );
}

function BarisTabel({ baris }: { baris: BarisPratinjau }) {
  const masalah = baris.status === "bentrok" || baris.status === "gagal";

  return (
    <tr
      className={`border-b border-[var(--kaca-garis)] align-top last:border-0 ${
        masalah
          ? "bg-[color-mix(in_srgb,var(--nada-rose-bg)_55%,transparent)]"
          : "hover:bg-[var(--surface-soft)]"
      }`}
    >
      <td className="px-4 py-3">
        <div className="font-medium">{baris.nama || "—"}</div>
        <div className="text-xs text-[var(--muted)]">
          NIS {baris.nis || "—"}
          {baris.nomorAnggota ? ` · ${baris.nomorAnggota}` : ""}
        </div>
      </td>

      <td className="px-4 py-3 font-mono text-xs">
        {baris.oncardId || "—"}
      </td>

      <td className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-1">
          <Badge tone={TON_STATUS[baris.status]}>{LABEL_STATUS[baris.status]}</Badge>
          {baris.dibuat && (
            <Badge tone="sky">{baris.status === "gagal" ? "batal" : "kartu baru"}</Badge>
          )}
        </div>
      </td>

      <td className="px-4 py-3">
        <SelIdentitas baris={baris} />
      </td>

      <td className="px-4 py-3 text-xs text-[var(--muted)]">
        {baris.alasan || "—"}
      </td>
    </tr>
  );
}

function SelIdentitas({ baris }: { baris: BarisPratinjau }) {
  // Setelah penulisan, identitas memuat hasil nyata (diterapkan/dilewati).
  // Saat pratinjau, cukup tampilkan field yang akan dicoba.
  if (baris.identitas) {
    return (
      <div className="space-y-1">
        {baris.identitas.diterapkan.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {baris.identitas.diterapkan.map((f) => (
              <Chip key={f} teks={`✓ ${f}`} tone="teal" />
            ))}
          </div>
        )}

        {baris.identitas.dilewati.length > 0 && (
          <ul className="space-y-0.5 text-xs text-[var(--nada-amber-ink)]">
            {baris.identitas.dilewati.map((d) => (
              <li key={`${d.field}-${d.alasan}`}>
                <span className="font-mono">{d.field}</span>: {d.alasan}
              </li>
            ))}
          </ul>
        )}

        {baris.identitas.diterapkan.length === 0 &&
          baris.identitas.dilewati.length === 0 && (
            <span className="text-xs text-[var(--muted)]">tidak ada</span>
          )}
      </div>
    );
  }

  if (baris.ubah && baris.ubah.length > 0) {
    return (
      <div className="flex flex-wrap gap-1">
        {baris.ubah.map((f) => (
          <Chip key={f} teks={f} tone="sky" />
        ))}
      </div>
    );
  }

  return <span className="text-xs text-[var(--muted)]">tidak ada</span>;
}
