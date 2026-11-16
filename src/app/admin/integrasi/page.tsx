"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  StatCard,
  type BadgeTone,
} from "@/components/ui";
import { useToast } from "@/components/toast";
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

  if (memuatStatus && !status) {
    return (
      <div className="p-6 text-[var(--muted)]">Membaca status integrasi…</div>
    );
  }

  if (galatStatus && !status) {
    return (
      <div className="card space-y-3 p-6">
        <h2 className="font-bold">Status integrasi gagal dibaca</h2>
        <p className="text-sm text-rose-600">{galatStatus}</p>
        <button type="button" className="btn btn-primary" onClick={() => void muatStatus()}>
          Coba Lagi
        </button>
      </div>
    );
  }

  const siapTarikan = Boolean(status?.siap);
  const bolehTulis = Boolean(status?.bolehMenulis);
  const sedangSibuk = proses !== null;

  return (
    <div className="space-y-4">
      {/* Kepala: kondisi integrasi + aksi */}
      <div className="card p-6">
        <p className="max-w-3xl text-sm text-[var(--muted)]">
          Tarik data anggota dari OnCard, cocokkan dengan data perpustakaan lewat
          pemetaan kartu, lalu tulis identitas yang berbeda. Siswa yang belum
          terdaftar dibuatkan anggota dan kartu perpustakaan secara otomatis.
          Pratinjau tidak mengubah database; penulisan memakai izin{" "}
          <code>integrasi.kelola</code>.
        </p>

        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Chip
            teks={status?.mock ? "Mode data contoh (tidak menulis)" : "Sumber: API OnCard"}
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
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-slate-600">
              {status.baseUrl}
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            label="Pemetaan tersimpan"
            value={status?.jumlahPemetaan ?? 0}
            sub="baris anggota_oncard"
            tone="brand"
          />
          <StatCard
            label="Sinkron terakhir"
            value={status?.terakhirSinkron ? "Ada" : "—"}
            sub={waktu(status?.terakhirSinkron)}
            tone="sky"
          />
          <StatCard
            label="Batas halaman"
            value={status?.maksHalaman ?? 0}
            sub={`${status?.batasHalaman ?? 0} baris per halaman`}
            tone="slate"
          />
          <StatCard
            label="Butuh perhatian"
            value={jumlahMasalah}
            sub={hasil ? "bentrok + gagal pada hasil terakhir" : "jalankan pratinjau"}
            tone={jumlahMasalah > 0 ? "rose" : "amber"}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void jalankan(false)}
            disabled={sedangSibuk || !siapTarikan}
          >
            {proses === "pratinjau" ? "Memuat pratinjau…" : "Pratinjau"}
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setTanyaTulis(true)}
            disabled={sedangSibuk || !siapTarikan || !bolehTulis}
          >
            {proses === "tulis" ? "Menulis…" : "Tulis ke database"}
          </button>

          <button
            type="button"
            className="btn btn-ghost"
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
        <div className="card border-rose-200 p-4 text-sm text-rose-700">
          {galat}
        </div>
      )}

      {/* Ringkasan hasil */}
      {hasil && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {URUTAN_KARTU.map((s) => (
              <StatCard
                key={s}
                label={LABEL_STATUS[s]}
                value={hasil.ringkasan[s]}
                sub={s === "bentrok" || s === "gagal" ? "butuh keputusan" : "baris OnCard"}
                tone={
                  s === "gagal" ? "rose" : s === "bentrok" ? "amber" : s === "sama" ? "slate" : "brand"
                }
              />
            ))}
          </div>

          <div className="card space-y-2 p-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={hasil.pratinjau ? "amber" : "green"}>
                {hasil.pratinjau ? "Pratinjau — tidak ada yang ditulis" : "Sudah ditulis"}
              </Badge>
              <span className="text-[var(--muted)]">
                {hasil.total} baris dari {hasil.sumber === "mock" ? "data contoh" : "OnCard"} ·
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
          <div className="card overflow-hidden">
            <div className="flex flex-col justify-between gap-3 border-b border-[var(--border)] px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-bold">Baris hasil sinkronisasi</h2>
                <p className="text-xs text-[var(--muted)]">
                  Field identitas menunjukkan apa yang sudah diterapkan atau
                  sengaja dilewati beserta alasannya.
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  className={`btn ${saring === "masalah" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setSaring("masalah")}
                >
                  Bentrok & gagal ({jumlahMasalah})
                </button>
                <button
                  type="button"
                  className={`btn ${saring === "semua" ? "btn-primary" : "btn-ghost"}`}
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
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-2">Anggota</th>
                      <th className="px-4 py-2">OnCard</th>
                      <th className="px-4 py-2">Status</th>
                      <th className="px-4 py-2">Identitas</th>
                      <th className="px-4 py-2">Catatan</th>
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

      <ConfirmDialog
        open={tanyaTulis}
        onClose={() => setTanyaTulis(false)}
        onConfirm={() => void jalankan(true)}
        title="Tulis hasil sinkronisasi?"
        message="Pemetaan kartu dan identitas anggota (nama, telepon, alamat, jenis, pengaktifan) akan ditulis ke database. Siswa OnCard yang belum terdaftar akan dibuatkan anggota + kartu baru dengan nomor AGT otomatis. Perubahan anggota oleh petugas saat proses berjalan tidak ditimpa. Jalankan pratinjau lebih dulu bila belum yakin."
        confirmLabel="Tulis sekarang"
      />
    </div>
  );
}

function BarisTabel({ baris }: { baris: BarisPratinjau }) {
  const masalah = baris.status === "bentrok" || baris.status === "gagal";

  return (
    <tr className={masalah ? "bg-rose-50/40 align-top" : "align-top"}>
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
          <ul className="space-y-0.5 text-xs text-amber-700">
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
