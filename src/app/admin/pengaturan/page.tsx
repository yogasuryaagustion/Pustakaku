"use client";

import { useState } from "react";
import { rupiah } from "@/components/ui";
import { useToast } from "@/components/toast";
import { catatJejak } from "@/lib/audit";
import { aktorSesi } from "@/lib/auth";
import {
  useSistem,
  terapkanSistem,
  simpanSistem,
  type SistemPengaturan,
} from "@/lib/sistem";
import { formatInventarisSah, nomorInventarisContoh } from "@/lib/sistem-nilai";
import { PILIHAN_FORMAT_LABEL } from "@/lib/label-format";

function FieldAngka({
  label,
  nilai,
  min,
  max,
  satuan,
  onUbah,
}: {
  label: string;
  nilai: number;
  min: number;
  max: number;
  satuan: string;
  onUbah: (nilai: number) => void;
}) {
  const [draft, setDraft] = useState(String(nilai));

  // Perbarui input jika nilai resmi berubah dari luar.
  const [nilaiTerakhir, setNilaiTerakhir] = useState(nilai);

  if (nilaiTerakhir !== nilai) {
    setNilaiTerakhir(nilai);
    setDraft(String(nilai));
  }

  const commit = () => {
    const angka = Number(draft);

    if (
      draft.trim() !== "" &&
      Number.isFinite(angka) &&
      Number.isInteger(angka) &&
      angka >= min &&
      angka <= max
    ) {
      onUbah(angka);
      setDraft(String(angka));
    } else {
      setDraft(String(nilai));
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-slate-800">
        {label}
      </label>

      <div className="relative">
        <input
          type="number"
          value={draft}
          min={min}
          max={max}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            }
          }}
          className="h-12 w-full rounded-xl border border-white/70 bg-white/85 px-4 pr-24 text-base font-semibold text-slate-900 outline-none backdrop-blur-sm transition hover:bg-white focus:border-[var(--brand-solid)] focus:bg-white focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand)_14%,transparent)]"
        />

        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-xs font-semibold uppercase tracking-wide text-slate-400">
          {satuan}
        </span>
      </div>

      <p className="text-xs text-slate-400">
        {min.toLocaleString("id-ID")}–{max.toLocaleString("id-ID")} {satuan}
      </p>
    </div>
  );
}

function FieldFormatInventaris({
  nilai,
  onUbah,
}: {
  nilai: string;
  onUbah: (nilai: string) => void;
}) {
  const [draft, setDraft] = useState(nilai);
  const [nilaiTerakhir, setNilaiTerakhir] = useState(nilai);

  if (nilaiTerakhir !== nilai) {
    setNilaiTerakhir(nilai);
    setDraft(nilai);
  }

  const bersih = draft.trim();
  const sah = formatInventarisSah(bersih);
  const contoh = sah ? nomorInventarisContoh(bersih, 1) : null;

  const commit = () => {
    if (formatInventarisSah(draft.trim())) onUbah(draft.trim());
    else setDraft(nilai);
  };

  return (
    <div className="space-y-2">
      <label
        className="block text-sm font-semibold text-slate-800"
        htmlFor="format-inventaris"
      >
        Format Nomor Inventaris Otomatis
      </label>

      <input
        id="format-inventaris"
        type="text"
        value={draft}
        maxLength={40}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        placeholder="INV-{tahun}-{urut}"
        className="h-12 w-full rounded-xl border border-white/70 bg-white/85 px-4 font-mono text-sm text-slate-900 outline-none backdrop-blur-sm transition hover:bg-white focus:border-[var(--brand-solid)] focus:bg-white focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand)_14%,transparent)]"
      />

      <p className={`text-xs ${sah ? "text-slate-400" : "text-rose-600"}`}>
        {sah ? (
          <>
            Token <code>{"{tahun}"}</code>, <code>{"{bulan}"}</code>,{" "}
            <code>{"{urut}"}</code>, <code>{"{urut:3}"}</code> · contoh{" "}
            <strong className="font-mono text-slate-600">{contoh}</strong>
          </>
        ) : (
          "Pola wajib memuat {urut} dan hanya boleh berisi huruf, angka, - _ . / { } :"
        )}
      </p>
    </div>
  );
}

export default function PengaturanTemaPage() {
  const sistem = useSistem();
  const toast = useToast();
  const [kotor, setKotor] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);

  const ubahSistem = (patch: Partial<SistemPengaturan>) => {
    terapkanSistem(patch);
    setKotor(true);
  };

  const simpan = async () => {
    if (menyimpan || !kotor) return;

    setMenyimpan(true);

    try {
      simpanSistem(sistem);

      const aktor = aktorSesi();

      catatJejak({
        aktor: aktor.nama,
        peran: aktor.peran,
        jenis: "sistem",
        aksi: "Pengaturan sirkulasi disimpan",
        objek: sistem.nama,
        detail:
          `Lama pinjam ${sistem.lamaPinjam} hari; ` +
          `maksimal ${sistem.maksPinjaman} buku; ` +
          `denda ${rupiah(sistem.dendaPerHari)}/hari; ` +
          `penggantian buku hilang ${rupiah(sistem.dendaHilang)}`,
      });

      setKotor(false);
      toast.sukses("Pengaturan berhasil disimpan.");
    } catch {
      toast.gagal("Pengaturan gagal disimpan. Silakan coba lagi.");
    } finally {
      setMenyimpan(false);
    }
  };

  const contohInventaris = formatInventarisSah(sistem.formatInventaris)
    ? nomorInventarisContoh(sistem.formatInventaris, 1)
    : "—";
  const labelAktif =
    PILIHAN_FORMAT_LABEL.find((p) => p.nilai === sistem.formatLabel)?.judul ??
    "—";

  const ringkasan = [
    ["Masa pinjam", `${sistem.lamaPinjam} hari`],
    ["Batas judul", `${sistem.maksPinjaman} buku`],
    ["Denda / hari", rupiah(sistem.dendaPerHari)],
    ["Buku hilang", rupiah(sistem.dendaHilang)],
    ["Nomor inventaris", contohInventaris],
    ["Label", labelAktif],
  ];

  return (
    // Latar dibiarkan transparan: pendar kaca berasal dari .app-kaca di
    // cangkang. Blob lokal + overflow-hidden sempat membuat tepi kotak terlihat.
    <main className="min-h-full px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Latar halaman itu sendiri berupa permukaan kaca: pendar cangkang di
          belakangnya diburamkan, bukan sekadar dibiarkan tembus tanpa efek. */}
      <div className="mx-auto max-w-6xl rounded-[28px] border border-white/60 bg-gradient-to-br from-white/60 via-white/35 to-white/20 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_24px_60px_-30px_rgba(15,23,42,0.35)] backdrop-blur-2xl sm:p-5">
        {/* Kepala halaman */}
        <div className="card mb-4 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Pengaturan
              </h2>
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                  kotor
                    ? "bg-amber-100/80 text-amber-700"
                    : "bg-emerald-100/80 text-emerald-700"
                }`}
              >
                {kotor ? "Belum disimpan" : "Tersimpan"}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Semua aturan operasional dalam satu halaman — gulir atau lompat
              lewat daftar di samping.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 sm:justify-end">
            {[
              `${sistem.lamaPinjam} hari`,
              `${sistem.maksPinjaman} buku`,
              `${rupiah(sistem.dendaPerHari)}/hari`,
            ].map((teks) => (
              <span
                key={teks}
                className="rounded-full bg-white/50 px-3 py-1.5 text-[11px] font-semibold text-slate-600 backdrop-blur-sm ring-1 ring-inset ring-white/60"
              >
                {teks}
              </span>
            ))}
          </div>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          {/* Semua bagian tampil berurutan: tidak ada pengaturan tersembunyi
              di balik tab, petugas cukup menggulir. */}
          <div className="space-y-4">
            <section
              id="sirkulasi"
              className="card scroll-mt-24 p-5 sm:p-6"
              aria-labelledby="judul-sirkulasi"
            >
              <header className="mb-5 flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--brand-soft)]/70 text-xs font-bold text-[var(--brand-ink)]">
                  01
                </span>
                <div>
                  <h3
                    id="judul-sirkulasi"
                    className="text-base font-bold text-slate-900"
                  >
                    Aturan Sirkulasi
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Berlaku untuk setiap peminjaman baru.
                  </p>
                </div>
              </header>

              <div className="grid gap-5 sm:grid-cols-2">
                <FieldAngka
                  label="Durasi Peminjaman Standar"
                  nilai={sistem.lamaPinjam}
                  min={1}
                  max={90}
                  satuan="hari"
                  onUbah={(nilai) => ubahSistem({ lamaPinjam: nilai })}
                />

                <FieldAngka
                  label="Maksimal Judul per Anggota"
                  nilai={sistem.maksPinjaman}
                  min={1}
                  max={50}
                  satuan="buku"
                  onUbah={(nilai) => ubahSistem({ maksPinjaman: nilai })}
                />
              </div>
            </section>

            <section
              id="denda"
              className="card scroll-mt-24 p-5 sm:p-6"
              aria-labelledby="judul-denda"
            >
              <header className="mb-5 flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-100/70 text-xs font-bold text-amber-700">
                  02
                </span>
                <div>
                  <h3
                    id="judul-denda"
                    className="text-base font-bold text-slate-900"
                  >
                    Denda
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Nilai 0 berarti tidak ada denda untuk aturan tersebut.
                  </p>
                </div>
              </header>

              <div className="grid gap-5 sm:grid-cols-2">
                <FieldAngka
                  label="Denda Keterlambatan per Hari"
                  nilai={sistem.dendaPerHari}
                  min={0}
                  max={1_000_000}
                  satuan="rupiah"
                  onUbah={(nilai) => ubahSistem({ dendaPerHari: nilai })}
                />

                <FieldAngka
                  label="Denda Buku Hilang (penggantian)"
                  nilai={sistem.dendaHilang}
                  min={0}
                  max={10_000_000}
                  satuan="rupiah"
                  onUbah={(nilai) => ubahSistem({ dendaHilang: nilai })}
                />
              </div>
            </section>

            <section
              id="penomoran"
              className="card scroll-mt-24 p-5 sm:p-6"
              aria-labelledby="judul-penomoran"
            >
              <header className="mb-5 flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-sky-100/70 text-xs font-bold text-sky-700">
                  03
                </span>
                <div>
                  <h3
                    id="judul-penomoran"
                    className="text-base font-bold text-slate-900"
                  >
                    Penomoran &amp; Label
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Dipakai saat menambah eksemplar dan mencetak label.
                  </p>
                </div>
              </header>

              <div className="space-y-6">
                <FieldFormatInventaris
                  nilai={sistem.formatInventaris}
                  onUbah={(nilai) => ubahSistem({ formatInventaris: nilai })}
                />

                {/* Bentuk label dipakai sebagai pilihan awal di halaman cetak
                    label, sehingga petugas tidak memilih ulang tiap mencetak. */}
                <div className="space-y-2">
                  <span className="block text-sm font-semibold text-slate-800">
                    Bentuk Label Eksemplar Bawaan
                  </span>

                  <div
                    className="grid gap-3 sm:grid-cols-2"
                    role="radiogroup"
                    aria-label="Bentuk label eksemplar bawaan"
                  >
                    {PILIHAN_FORMAT_LABEL.map((pilihan) => {
                      const dipilih = sistem.formatLabel === pilihan.nilai;

                      return (
                        <button
                          key={pilihan.nilai}
                          type="button"
                          role="radio"
                          aria-checked={dipilih}
                          onClick={() =>
                            ubahSistem({ formatLabel: pilihan.nilai })
                          }
                          className={`rounded-xl border-2 px-4 py-3 text-left backdrop-blur-sm transition ${
                            dipilih
                              ? "border-[var(--brand-solid)] bg-[var(--brand-soft)]/45"
                              : "border-white/60 bg-white/45 hover:border-white hover:bg-white/65"
                          }`}
                        >
                          <span className="block text-sm font-semibold text-slate-800">
                            {pilihan.judul}
                          </span>
                          <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                            {pilihan.ket}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-xs text-slate-400">
                    Halaman cetak label tetap bisa mengganti pilihan ini untuk
                    satu kali cetak.
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Daftar lompat + ringkasan nilai yang sedang berlaku. */}
          <aside className="space-y-4 lg:sticky lg:top-4">
            <nav className="card p-2" aria-label="Lompat ke bagian">
              <p className="px-2.5 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Langsung ke
              </p>

              {[
                ["sirkulasi", "Aturan Sirkulasi"],
                ["denda", "Denda"],
                ["penomoran", "Penomoran & Label"],
              ].map(([id, label]) => (
                <a
                  key={id}
                  href={`#${id}`}
                  className="block rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-white/45 hover:text-[var(--brand-ink)]"
                >
                  {label}
                </a>
              ))}
            </nav>

            <section className="card p-5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Nilai saat ini
              </p>

              <dl className="mt-3 space-y-2.5">
                {ringkasan.map(([label, nilai]) => (
                  <div
                    key={label}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="truncate text-right text-sm font-semibold text-slate-800">
                      {nilai}
                    </dd>
                  </div>
                ))}
              </dl>

              <p className="mt-4 border-t border-white/50 pt-3 text-xs leading-5 text-slate-500">
                Ringkasan mengikuti draf, termasuk perubahan yang belum
                disimpan.
              </p>
            </section>
          </aside>
        </div>

        {/* Aksi melekat di bawah layar agar tombol simpan selalu terjangkau. */}
        <div className="sticky bottom-4 z-10 mt-4">
          <div className="card flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs leading-5 text-slate-500">
              {kotor
                ? "Ada perubahan belum disimpan — tekan Simpan agar berlaku."
                : "Semua perubahan sudah tersimpan."}
            </p>

            <button
              type="button"
              onClick={simpan}
              disabled={!kotor || menyimpan}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand-solid)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--brand-solid-hover)] focus:outline-none focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand)_22%,transparent)] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
            >
              {menyimpan ? (
                <>
                  <svg
                    className="h-4 w-4 animate-spin"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                      opacity="0.25"
                    />
                    <path
                      d="M4 12a8 8 0 0 1 8-8"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                  </svg>
                  Menyimpan...
                </>
              ) : (
                <>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
                    <path d="M17 21v-8H7v8" />
                    <path d="M7 3v5h8" />
                  </svg>
                  Simpan Perubahan
                </>
              )}
            </button>
          </div>
        </div>

        <p className="mt-4 pb-2 text-center text-xs text-slate-400">
          PustakaKu · Pengaturan operasional perpustakaan
        </p>
      </div>
    </main>
  );
}
