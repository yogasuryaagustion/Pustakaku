"use client";

import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog, tanggalPanjang } from "@/components/ui";
import { useToast } from "@/components/toast";
import { AngkaHitung, NaikBertahap } from "@/components/gerak";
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
      className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full ring-1 ring-inset transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${
        terkunci
          ? "cursor-not-allowed bg-[var(--surface-soft)] ring-[var(--kaca-garis)]"
          : nyala
            ? "cursor-pointer bg-[var(--brand-solid)] ring-transparent hover:brightness-105"
            : "cursor-pointer bg-[var(--fill-strong)] ring-[var(--kaca-garis)] hover:bg-slate-300"
      }`}
    >
      <span
        className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(15,23,42,0.25)] transition-transform duration-200 ${
          nyala ? "translate-x-[18px]" : "translate-x-0.5"
        } ${terkunci ? "opacity-70" : ""}`}
      />
    </button>
  );
}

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

/** Kartu angka ringkas tanpa ikon, mengikuti deret KPI pada referensi. */
function KartuAngka({
  label,
  nilai,
  sub,
}: {
  label: string;
  nilai: number;
  sub: string;
}) {
  return (
    <div className="flex min-h-[104px] flex-col justify-between rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
      <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
        {label}
      </p>
      <div>
        <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
          <AngkaHitung nilai={nilai} />
        </p>
        <p className="mt-2 truncate text-[11.5px] text-[var(--muted)]">{sub}</p>
      </div>
    </div>
  );
}

/** Satu izin sebagai baris: label + keterangan di kiri, sakelar di kanan. */
function BarisIzin({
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
    <li className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--surface-soft)]">
      <div className="min-w-0">
        <p className="text-[13.5px] font-bold leading-5 text-[var(--foreground)]">
          {z.label}
        </p>
        <p className="mt-0.5 text-[11.5px] leading-5 text-[var(--muted)]">
          {z.bantuan} · <span className="font-mono">{z.id}</span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {terkunci && <IkonKunci />}
        <Sakelar
          nyala={nyala}
          terkunci={terkunci}
          onUbah={onToggle}
          label={`${z.label} — ${INFO_PERAN[peran].label}`}
        />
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

  const catatanUbah = tersimpan.diubahPada ? (
    <>
      Terakhir diubah {tanggalPanjang(tersimpan.diubahPada.slice(0, 10))}
      {tersimpan.diubahOleh ? ` oleh ${tersimpan.diubahOleh}` : ""}
    </>
  ) : null;

  /** Kepala halaman — selalu tampil, juga saat memuat atau gagal. */
  const kepala = (
    <div>
      <span className="inline-flex rounded-[6px] bg-[var(--nada-teal-bg)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--brand-ink)]">
        Sistem
      </span>
      <h1 className="pk-h1 mt-3">Hak Akses Pengguna</h1>
      <p className="pk-lead">
        Pilih peran, lalu atur izinnya. Menyimpan perubahan langsung berlaku di
        seluruh aplikasi tanpa mengubah kode atau memuat ulang.
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2 text-[11px]">
          <span className="rounded-full bg-[var(--surface-soft)] px-3 py-1.5 font-semibold text-[var(--muted)]">
            Default-deny: izin tak dicentang berarti ditolak
          </span>
          <span className="rounded-full bg-[var(--surface-soft)] px-3 py-1.5 font-semibold text-[var(--muted)]">
            Tersimpan di database (tabel kebijakan_akses)
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            className="h-9 w-full rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] pl-9 pr-4 text-[12.5px] text-[var(--foreground)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-solid)] focus:ring-4 focus:ring-[var(--brand-soft)]"
            placeholder="Cari izin, grup, atau id…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Cari izin"
          />
        </div>
      </div>
    </div>
  );

  if (sedangMemuat) {
    return (
      <main className="min-h-full space-y-5 pb-8">
        {kepala}
        <div className="rounded-[20px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-6 py-16 text-center">
          <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-4 border-[var(--surface-soft)] border-t-[var(--brand-solid)]" />
          <p className="text-[13px] text-[var(--muted)]">
            Memuat kebijakan akses dari server…
          </p>
        </div>
      </main>
    );
  }

  if (galatMuat || !draf) {
    return (
      <main className="min-h-full space-y-5 pb-8">
        {kepala}
        <div className="rounded-[20px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-6 py-12 text-center">
          <p className="text-[13px] font-semibold text-[var(--nada-rose-ink)]">
            {galatMuat || "Data kebijakan belum tersedia."}
          </p>
          <button
            type="button"
            className="mt-4 inline-flex items-center justify-center rounded-full bg-[var(--brand-solid)] px-6 py-2.5 text-[12.5px] font-bold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:-translate-y-0.5 hover:bg-[var(--brand-solid-hover)]"
            onClick={muatUlang}
          >
            Coba Muat Ulang
          </button>
        </div>
      </main>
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
    <main className="min-h-full space-y-4 pb-8">
      {kepala}

      <NaikBertahap className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KartuAngka
          label="Izin terdaftar"
          nilai={DAFTAR_IZIN.length}
          sub="dipakai guard rute, tombol & data"
        />
        <KartuAngka
          label="Peran"
          nilai={PERAN_AKSES.length}
          sub="tamu · anggota · admin · super admin"
        />
        <KartuAngka
          label="Izin aktif (draf)"
          nilai={
            jumlahAktif("tamu") + jumlahAktif("user") + jumlahAktif("admin")
          }
          sub="dari total kemungkinan"
        />
        <KartuAngka
          label="Terkunci"
          nilai={Object.keys(KUNCI_IZIN).length}
          sub="anti-lockout admin"
        />
      </NaikBertahap>

      {/* Pemilih peran */}
      <NaikBertahap className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {PERAN_AKSES.map((p) => {
          const dipilih = p === peranAktif;

          return (
            <button
              key={p}
              type="button"
              onClick={() => setPeranAktif(p)}
              aria-pressed={dipilih}
              title={INFO_PERAN[p].bantuan}
              className={`flex items-center gap-3 rounded-[16px] border px-4 py-3.5 text-left transition-all ${
                dipilih
                  ? "border-[var(--brand-solid)] bg-[color-mix(in_srgb,var(--brand-soft)_55%,transparent)] shadow-[0_1px_2px_rgba(14,42,32,0.05)]"
                  : "border-[var(--kaca-garis)] bg-[var(--surface)] hover:-translate-y-0.5 hover:border-[var(--brand-light)]"
              }`}
            >
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                  dipilih
                    ? "bg-[var(--brand-solid)] text-white"
                    : "bg-[var(--brand-soft)] text-[var(--brand-ink)]"
                }`}
                aria-hidden
              >
                {INISIAL_PERAN[p]}
              </span>

              <span className="min-w-0">
                <span className="block truncate text-[13.5px] font-bold">
                  {INFO_PERAN[p].label}
                </span>
                <span className="block text-[11.5px] text-[var(--muted)]">
                  {jumlahAktif(p)}/{DAFTAR_IZIN.length} izin
                </span>
              </span>
            </button>
          );
        })}
      </NaikBertahap>

      <p className="px-1 text-[11px] text-[var(--text-muted)]">
        {INFO_PERAN[peranAktif].bantuan}. Ikon gembok menandai izin wajib yang
        tidak bisa dicabut.
      </p>

      {hasil.length === 0 ? (
        <div className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-10 text-center text-[13px] text-[var(--muted)]">
          Tidak ada izin yang cocok dengan pencarian.
        </div>
      ) : (
        <NaikBertahap className="space-y-4">
          {GRUP_IZIN.map((grup) => {
            const baris = hasil.filter((z) => z.grup === grup);
            if (baris.length === 0) return null;

            const aktifGrup = baris.filter(
              (z) => draf.izin[peranAktif][z.id]
            ).length;

            return (
              <section key={grup} className="scroll-mt-24">
                <header className="mb-2 flex items-center justify-between gap-2 px-1">
                  <h3 className="text-[11.5px] font-semibold text-[var(--muted)]">
                    {grup}
                  </h3>
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                    {aktifGrup}/{baris.length} aktif
                  </span>
                </header>

                <ul className="divide-y divide-[var(--kaca-garis)] overflow-hidden rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
                  {baris.map((z) => {
                    const terkunci = (KUNCI_IZIN[z.id] ?? []).includes(
                      peranAktif
                    );

                    return (
                      <BarisIzin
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
        </NaikBertahap>
      )}

      {/* Bilah aksi melekat di bawah layar. */}
      <div className="sticky bottom-4 z-10">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-3 shadow-[0_12px_28px_-22px_rgba(14,42,32,0.5)]">
          <span className="text-[11.5px] text-[var(--muted)]">
            {kotor ? (
              <span className="font-semibold text-[var(--nada-amber-ink)]">
                Ada perubahan belum disimpan
              </span>
            ) : (
              <>
                Kebijakan tersimpan sedang berlaku
                {catatanUbah ? <> · {catatanUbah}</> : null}
              </>
            )}
          </span>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="inline-flex items-center justify-center rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-2.5 text-[12.5px] font-semibold text-[var(--foreground)] transition hover:-translate-y-0.5 hover:border-[var(--brand-light)] disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => setTanyaReset(true)}
              disabled={samaBawaan || proses}
            >
              Pulihkan Bawaan
            </button>

            <button
              type="button"
              className="inline-flex items-center justify-center rounded-full bg-[var(--brand-solid)] px-5 py-2.5 text-[12.5px] font-bold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:-translate-y-0.5 hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
              onClick={simpan}
              disabled={!kotor || proses}
            >
              {proses ? "Menyimpan…" : "Simpan Kebijakan"}
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={tanyaReset}
        onClose={() => setTanyaReset(false)}
        onConfirm={pulihkanBawaan}
        title="Pulihkan Kebijakan Bawaan"
        message="Seluruh matriks dikembalikan ke pengaturan bawaan. Kendali halaman ini tetap terkunci di peran Super Admin. Ini baru draf — tekan Simpan Kebijakan agar berlaku."
      />
    </main>
  );
}
