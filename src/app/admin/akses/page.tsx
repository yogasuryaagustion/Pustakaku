
"use client";

import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog, StatCard, tanggalPanjang } from "@/components/ui";
import { useToast } from "@/components/toast";
import {
  salinKebijakan,
  KEBIJAKAN_BAWAAN,
  DAFTAR_IZIN,
  GRUP_IZIN,
  PERAN_AKSES,
  INFO_PERAN,
  KUNCI_IZIN,
  type DefinisiIzin,
  type Kebijakan,
  type PeranAkses,
} from "@/lib/akses";
import {
  muatKebijakan,
  useKebijakan,
  simpanKebijakan,
} from "@/lib/kebijakan";

function Sakelar({
  nyala,
  onUbah,
  label,
  terkunci,
}: {
  nyala: boolean;
  onUbah: () => void;
  label: string;
  terkunci?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={nyala}
      aria-label={label}
      disabled={terkunci}
      onClick={onUbah}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full ring-1 ring-inset transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${
        terkunci
          ? "cursor-not-allowed bg-slate-100 ring-slate-200"
          : nyala
            ? "cursor-pointer bg-[var(--brand-solid)] ring-transparent hover:brightness-105"
            : "cursor-pointer bg-slate-200 ring-slate-300/60 hover:bg-slate-300"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-[0_1px_3px_rgba(15,23,42,0.25)] transition-transform duration-200 ${
          nyala ? "translate-x-[18px]" : "translate-x-0.5"
        } ${terkunci ? "opacity-70" : ""}`}
      />
    </button>
  );
}

/** Warna pembeda tiap peran — hanya untuk identitas visual kolom. */
const WARNA_PERAN: Record<PeranAkses, string> = {
  tamu: "bg-slate-100 text-slate-600 ring-slate-200",
  user: "bg-sky-50 text-sky-700 ring-sky-200",
  admin: "bg-teal-50 text-teal-800 ring-teal-200",
  superadmin: "bg-violet-50 text-violet-700 ring-violet-200",
};

const INISIAL_PERAN: Record<PeranAkses, string> = {
  tamu: "TM",
  user: "AG",
  admin: "AD",
  superadmin: "SA",
};

function IkonKunci() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-[var(--muted)]"
      aria-hidden
    >
      <rect x="3" y="11" width="18" height="10" rx="2" />
      <path d="M7 11V7a5 5 0 0110 0v4" />
    </svg>
  );
}

/** Satu izin sebagai kartu kecil; dipakai pada tampilan per peran. */
function KartuIzin({
  z,
  peran,
  nyala,
  terkunci,
  onToggle,
}: {
  z: DefinisiIzin;
  peran: PeranAkses;
  nyala: boolean;
  terkunci: boolean;
  onToggle: () => void;
}) {
  return (
    <li
      className={`rounded-2xl border p-4 backdrop-blur-sm transition-colors ${
        nyala
          ? "border-white/70 bg-[var(--brand-soft)]/50"
          : "border-white/55 bg-white/40 hover:bg-white/60"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-5">{z.label}</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
            {z.bantuan}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {terkunci && <IkonKunci />}
          <Sakelar
            nyala={nyala}
            terkunci={terkunci}
            onUbah={onToggle}
            label={`${z.label} — ${INFO_PERAN[peran].label}`}
          />
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="rounded-md bg-[var(--fill)] px-1.5 py-0.5 font-mono text-[10px] leading-4 text-[var(--muted)]">
          {z.id}
        </span>
        <span
          className={`text-[10px] font-semibold ${
            nyala ? "text-[var(--brand-ink)]" : "text-[var(--muted)]"
          }`}
        >
          {nyala ? "Aktif" : "Nonaktif"}
          {terkunci ? " · wajib" : ""}
        </span>
      </div>
    </li>
  );
}

export default function KontrolAksesPage() {
  const tersimpan = useKebijakan();
  const toast = useToast();

  const [draf, setDraf] = useState<Kebijakan | null>(null);
  const [sedangMemuat, setSedangMemuat] = useState(true);
  const [galatMuat, setGalatMuat] = useState("");
  const [q, setQ] = useState("");
  const [tanyaReset, setTanyaReset] = useState(false);
  const [proses, setProses] = useState(false);
  // Peran yang sedang disunting. Hanya memengaruhi tampilan; draf tetap utuh.
  const [peranAktif, setPeranAktif] = useState<PeranAkses>("admin");

  // Muat draf berdasarkan data yang benar-benar diterima dari server.
  useEffect(() => {
    let aktif = true;

    async function muat() {
      setSedangMemuat(true);
      setGalatMuat("");

      try {
        const nilai = await muatKebijakan();

        if (aktif) {
          setDraf(salinKebijakan(nilai));
        }
      } catch (error) {
        if (aktif) {
          const pesan =
            error instanceof Error
              ? error.message
              : "Gagal memuat kebijakan akses.";

          setGalatMuat(pesan);
        }
      } finally {
        if (aktif) {
          setSedangMemuat(false);
        }
      }
    }

    void muat();

    return () => {
      aktif = false;
    };
  }, []);

  const hasil = useMemo(() => {
    const kata = q.trim().toLowerCase();

    return DAFTAR_IZIN.filter(
      (z) =>
        !kata ||
        z.label.toLowerCase().includes(kata) ||
        z.id.toLowerCase().includes(kata) ||
        z.grup.toLowerCase().includes(kata)
    );
  }, [q]);

  async function muatUlang() {
    setSedangMemuat(true);
    setGalatMuat("");

    try {
      const nilai = await muatKebijakan();
      setDraf(salinKebijakan(nilai));
    } catch (error) {
      const pesan =
        error instanceof Error
          ? error.message
          : "Gagal memuat kebijakan akses.";

      setGalatMuat(pesan);
      toast.gagal(pesan);
    } finally {
      setSedangMemuat(false);
    }
  }

  if (sedangMemuat) {
    return (
      <div className="p-6 text-[var(--muted)]">
        Memuat kebijakan akses dari server…
      </div>
    );
  }

  if (galatMuat || !draf) {
    return (
      <div className="card space-y-3 p-6">
        <h2 className="font-bold">Kebijakan gagal dimuat</h2>
        <p className="text-sm text-rose-600">
          {galatMuat || "Data kebijakan belum tersedia."}
        </p>
        <div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={muatUlang}
            disabled={sedangMemuat}
          >
            Coba Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  const kotor =
    JSON.stringify(draf.izin) !== JSON.stringify(tersimpan.izin);

  const samaBawaan =
    JSON.stringify(draf.izin) ===
    JSON.stringify(KEBIJAKAN_BAWAAN.izin);

  const jumlahAktif = (peran: PeranAkses) =>
    DAFTAR_IZIN.filter((z) => draf.izin[peran][z.id]).length;

  function toggle(peran: PeranAkses, id: string) {
    setDraf((d) => {
      if (!d) return d;

      return {
        ...d,
        izin: {
          ...d.izin,
          [peran]: {
            ...d.izin[peran],
            [id]: !d.izin[peran][id],
          },
        },
      };
    });
  }

  async function simpan() {
    if (!draf || proses || !kotor) return;

    setProses(true);

    try {
      const hasilSimpan = await simpanKebijakan(draf);

      // Sinkronkan draf dengan hasil resmi dari server.
      setDraf(salinKebijakan(hasilSimpan));

      toast.sukses(
        "Kebijakan akses berhasil disimpan dan berlaku di aplikasi."
      );
    } catch (error) {
      const pesan =
        error instanceof Error
          ? error.message
          : "Gagal menyimpan kebijakan akses.";

      toast.gagal(pesan);
    } finally {
      setProses(false);
    }
  }

  function pulihkanBawaan() {
    setDraf(salinKebijakan(KEBIJAKAN_BAWAAN));
    setTanyaReset(false);
  }

  return (
    <div className="relative isolate">
      {/* Pendar warna di belakang konten: kaca hanya terlihat bila ada warna
          yang diburamkan di belakangnya. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 -top-24 -z-10 h-72 w-72 rounded-full bg-[var(--brand)]/25 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 top-48 -z-10 h-80 w-80 rounded-full bg-sky-300/25 blur-3xl"
      />

      <div className="relative space-y-4">
      {/* Kepala dan ringkasan */}
      <div className="card relative overflow-hidden bg-gradient-to-br from-[var(--brand-soft)]/50 via-white/20 to-white/10 p-6">
        {/* Judul "Kelola Akses" sudah tampil di header AppShell. */}
        <p className="max-w-3xl text-sm text-[var(--muted)]">
          Pilih peran, lalu atur izinnya. Izin menentukan halaman, tombol, dan
          data mana yang bisa diakses; menyimpan perubahan langsung berlaku di
          seluruh aplikasi tanpa mengubah kode atau memuat ulang.
        </p>

        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-[var(--brand-soft)] px-2.5 py-1 font-semibold text-[var(--brand-ink)]">
            Default-deny — izin tak dicentang berarti ditolak
          </span>

          <span className="rounded-full bg-white/45 px-2.5 py-1 font-semibold text-slate-600 ring-1 ring-inset ring-white/50 backdrop-blur-sm">
            Tersimpan di database (tabel kebijakan_akses)
          </span>

          <span className="rounded-full bg-white/45 px-2.5 py-1 font-semibold text-slate-600 ring-1 ring-inset ring-white/50 backdrop-blur-sm">
            Halaman ini khusus admin (gerbang peran, di luar matriks)
          </span>

          {tersimpan.diubahPada && (
            <span className="rounded-full bg-white/45 px-2.5 py-1 font-semibold text-slate-600 ring-1 ring-inset ring-white/50 backdrop-blur-sm">
              Terakhir diubah{" "}
              {tanggalPanjang(tersimpan.diubahPada.slice(0, 10))}
              {tersimpan.diubahOleh
                ? ` oleh ${tersimpan.diubahOleh}`
                : ""}
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            label="Izin Terdaftar"
            value={DAFTAR_IZIN.length}
            sub="dipakai guard rute, tombol & data"
            tone="brand"
          />

          <StatCard
            label="Peran"
            value={PERAN_AKSES.length}
            sub="tamu · anggota · admin · super admin"
            tone="sky"
          />

          <StatCard
            label="Izin Aktif (draf)"
            value={
              jumlahAktif("tamu") +
              jumlahAktif("user") +
              jumlahAktif("admin")
            }
            sub="dari total kemungkinan"
            tone="amber"
          />

          <StatCard
            label="Terkunci"
            value={Object.keys(KUNCI_IZIN).length}
            sub="anti-lockout admin"
            tone="rose"
          />
        </div>
      </div>

      {/* Pemilih peran */}
      <div className="card p-2">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PERAN_AKSES.map((p) => {
            const dipilih = p === peranAktif;

            return (
              <button
                key={p}
                type="button"
                onClick={() => setPeranAktif(p)}
                aria-pressed={dipilih}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                  dipilih
                    ? "bg-[var(--brand-soft)]/70 ring-1 ring-inset ring-white/60 backdrop-blur-sm"
                    : "hover:bg-white/45"
                }`}
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[11px] font-bold ring-1 ring-inset ${WARNA_PERAN[p]}`}
                  aria-hidden
                >
                  {INISIAL_PERAN[p]}
                </span>

                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">
                    {INFO_PERAN[p].label}
                  </span>
                  <span className="block text-[11px] text-[var(--muted)]">
                    {jumlahAktif(p)}/{DAFTAR_IZIN.length} izin
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Izin untuk peran terpilih */}
      <div className="card flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold">Izin {INFO_PERAN[peranAktif].label}</h2>
            <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--brand-ink)]">
              {jumlahAktif(peranAktif)}/{DAFTAR_IZIN.length} aktif
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {INFO_PERAN[peranAktif].bantuan}. Ikon gembok menandai izin wajib
            yang tidak bisa dicabut.
          </p>
        </div>

        <div className="relative sm:w-64">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            className="input pl-9"
            placeholder="Cari izin, grup, atau id…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Cari izin"
          />
        </div>
      </div>

      {hasil.length === 0 ? (
        <div className="card p-8 text-center text-sm text-[var(--muted)]">
          Tidak ada izin yang cocok dengan pencarian.
        </div>
      ) : (
        <div className="space-y-4">
          {GRUP_IZIN.map((grup) => {
            const baris = hasil.filter((z) => z.grup === grup);
            if (baris.length === 0) return null;

            const aktifGrup = baris.filter(
              (z) => draf.izin[peranAktif][z.id]
            ).length;

            return (
              <section key={grup} className="card overflow-hidden">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3">
                  <h3 className="text-sm font-bold">{grup}</h3>
                  <span className="rounded-full bg-[var(--fill)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                    {aktifGrup}/{baris.length} aktif
                  </span>
                </header>

                <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
                  {baris.map((z) => {
                    const terkunci = (KUNCI_IZIN[z.id] ?? []).includes(
                      peranAktif
                    );

                    return (
                      <KartuIzin
                        key={z.id}
                        z={z}
                        peran={peranAktif}
                        nyala={Boolean(draf.izin[peranAktif][z.id])}
                        terkunci={terkunci}
                        onToggle={() => toggle(peranAktif, z.id)}
                      />
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {/* Tombol aksi */}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <span className="text-xs text-[var(--muted)]">
          {kotor ? (
            <span className="font-semibold text-amber-600">
              Ada perubahan belum disimpan
            </span>
          ) : (
            "Kebijakan tersimpan sedang berlaku"
          )}
        </span>

        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setTanyaReset(true)}
            disabled={samaBawaan || proses}
          >
            Pulihkan Bawaan
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={simpan}
            disabled={!kotor || proses}
          >
            {proses ? "Menyimpan…" : "Simpan Kebijakan"}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={tanyaReset}
        onClose={() => setTanyaReset(false)}
        onConfirm={pulihkanBawaan}
        title="Pulihkan Kebijakan Bawaan"
        message="Seluruh matriks dikembalikan ke pengaturan bawaan. Kendali halaman ini tetap terkunci di peran Super Admin. Ini baru draf — tekan Simpan Kebijakan agar berlaku."
      />
      </div>
    </div>
  );
}
