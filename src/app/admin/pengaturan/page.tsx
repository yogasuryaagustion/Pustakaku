"use client";

import { useState } from "react";
import { rupiah } from "@/components/ui";
import { useToast } from "@/components/toast";
import { Naik, NaikBertahap } from "@/components/gerak";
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
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <p className="text-[14px] font-bold text-[var(--foreground)]">
          {label}
        </p>
        <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
          {min.toLocaleString("id-ID")}–{max.toLocaleString("id-ID")} {satuan}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          aria-label={`Kurangi ${label}`}
          disabled={nilai <= min}
          onClick={() => onUbah(Math.max(min, nilai - 1))}
          className="grid h-8 w-8 place-items-center rounded-full bg-[var(--surface-soft)] text-[16px] font-bold leading-none text-[var(--muted)] transition hover:bg-[var(--brand-soft)] hover:text-[var(--brand-ink)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          −
        </button>

        <input
          type="number"
          value={draft}
          min={min}
          max={max}
          aria-label={label}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            }
          }}
          className="h-10 w-[96px] rounded-[10px] border border-[var(--kaca-garis)] bg-[var(--surface-soft)] px-2 text-center text-[14px] font-bold tabular-nums text-[var(--foreground)] outline-none transition focus:border-[var(--brand-solid)] focus:bg-[var(--surface)] focus:ring-4 focus:ring-[var(--brand-soft)]"
        />

        <button
          type="button"
          aria-label={`Tambah ${label}`}
          disabled={nilai >= max}
          onClick={() => onUbah(Math.min(max, nilai + 1))}
          className="grid h-8 w-8 place-items-center rounded-full bg-[var(--surface-soft)] text-[16px] font-bold leading-none text-[var(--muted)] transition hover:bg-[var(--brand-soft)] hover:text-[var(--brand-ink)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          +
        </button>

        <span className="w-[52px] text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
          {satuan}
        </span>
      </div>
    </div>
  );
}

function FieldTeks({
  id,
  label,
  petunjuk,
  nilai,
  onUbah,
}: {
  id: string;
  label: string;
  petunjuk: string;
  nilai: string;
  onUbah: (nilai: string) => void;
}) {
  const [draft, setDraft] = useState(nilai);
  const [nilaiTerakhir, setNilaiTerakhir] = useState(nilai);

  if (nilaiTerakhir !== nilai) {
    setNilaiTerakhir(nilai);
    setDraft(nilai);
  }

  // Teks kosong ditolak: normalisasi server akan menggantinya dengan default,
  // jadi lebih baik input kembali ke nilai tersimpan.
  const commit = () => {
    const bersih = draft.trim();
    if (bersih && bersih !== nilai) onUbah(bersih);
    else setDraft(nilai);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 max-w-[360px]">
        <label
          className="block text-[14px] font-bold text-[var(--foreground)]"
          htmlFor={id}
        >
          {label}
        </label>
        <p className="mt-0.5 text-[11.5px] leading-5 text-[var(--muted)]">
          {petunjuk}
        </p>
      </div>

      <input
        id={id}
        type="text"
        value={draft}
        maxLength={60}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className="h-10 w-full max-w-[300px] rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-4 text-[13px] text-[var(--foreground)] outline-none transition focus:border-[var(--brand-solid)] focus:ring-4 focus:ring-[var(--brand-soft)]"
      />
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
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 max-w-[360px]">
        <label
          className="block text-[14px] font-bold text-[var(--foreground)]"
          htmlFor="format-inventaris"
        >
          Format Nomor Inventaris Otomatis
        </label>

        <p
          className={`mt-0.5 text-[11.5px] leading-5 ${
            sah ? "text-[var(--muted)]" : "text-[var(--nada-rose-ink)]"
          }`}
        >
          {sah ? (
            <>
              Token <code>{"{tahun}"}</code>, <code>{"{bulan}"}</code>,{" "}
              <code>{"{urut}"}</code>, <code>{"{urut:3}"}</code> · contoh{" "}
              <strong className="font-mono text-[var(--muted)]">{contoh}</strong>
            </>
          ) : (
            "Pola wajib memuat {urut} dan hanya boleh berisi huruf, angka, - _ . / { } :"
          )}
        </p>
      </div>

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
        className="h-10 w-full max-w-[300px] rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-4 font-mono text-[12.5px] text-[var(--foreground)] outline-none transition focus:border-[var(--brand-solid)] focus:ring-4 focus:ring-[var(--brand-soft)]"
      />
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
    <main className="min-h-full space-y-5 pb-8">
      {/* Kepala halaman — label status, judul, dan deskripsi seperti referensi. */}
      <div>
        <span
          className={`inline-flex rounded-[6px] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] ${
            kotor
              ? "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]"
              : "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
          }`}
        >
          {kotor ? "Belum disimpan" : "Tersimpan"}
        </span>
        <h1 className="pk-h1 mt-3">Pengaturan</h1>
        <p className="pk-lead">
          Semua aturan operasional dalam satu halaman. Gulir atau lompat lewat
          daftar di samping.
        </p>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Semua bagian tampil berurutan: tidak ada pengaturan tersembunyi
            di balik tab, petugas cukup menggulir. */}
        <NaikBertahap className="space-y-5">
          <section
            id="identitas"
            className="scroll-mt-24"
            aria-labelledby="judul-identitas"
          >
            <header className="mb-2 px-1">
              <h3
                id="judul-identitas"
                className="text-[12px] font-semibold text-[var(--muted)]"
              >
                <span className="font-bold text-[var(--brand-ink)]">1</span>{" "}
                · Identitas Sekolah
              </h3>
            </header>

            <div className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
              <div className="divide-y divide-[var(--kaca-garis)]">
                {/* Nama dan alamat ini tampil di headbar serta halaman masuk,
                    jadi perubahan langsung terlihat seluruh aplikasi. */}
                <FieldTeks
                  id="nama-sekolah"
                  label="Nama Sekolah"
                  petunjuk="Tampil besar di headbar, mis. SMP N RND 1 PKU."
                  nilai={sistem.nama}
                  onUbah={(nilai) => ubahSistem({ nama: nilai })}
                />

                <FieldTeks
                  id="alamat-sekolah"
                  label="Alamat Sekolah"
                  petunjuk="Baris kecil di bawah nama, mis. Panam, Pekanbaru."
                  nilai={sistem.tagline}
                  onUbah={(nilai) => ubahSistem({ tagline: nilai })}
                />
              </div>
            </div>
          </section>

          <section
            id="sirkulasi"
            className="scroll-mt-24"
            aria-labelledby="judul-sirkulasi"
          >
            <header className="mb-2 px-1">
              <h3
                id="judul-sirkulasi"
                className="text-[12px] font-semibold text-[var(--muted)]"
              >
                <span className="font-bold text-[var(--brand-ink)]">2</span>{" "}
                · Aturan Sirkulasi
              </h3>
            </header>

            <div className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
              <div className="divide-y divide-[var(--kaca-garis)]">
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
            </div>
          </section>

          <section
            id="denda"
            className="scroll-mt-24"
            aria-labelledby="judul-denda"
          >
            <header className="mb-2 px-1">
              <h3
                id="judul-denda"
                className="text-[12px] font-semibold text-[var(--muted)]"
              >
                <span className="font-bold text-[var(--brand-ink)]">3</span> ·
                Denda
              </h3>
            </header>

            <div className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
              <div className="divide-y divide-[var(--kaca-garis)]">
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
            </div>
          </section>

          <section
            id="penomoran"
            className="scroll-mt-24"
            aria-labelledby="judul-penomoran"
          >
            <header className="mb-2 px-1">
              <h3
                id="judul-penomoran"
                className="text-[12px] font-semibold text-[var(--muted)]"
              >
                <span className="font-bold text-[var(--brand-ink)]">4</span> ·
                Penomoran &amp; Label
              </h3>
            </header>

            <div className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
              <div className="divide-y divide-[var(--kaca-garis)]">
                <FieldFormatInventaris
                  nilai={sistem.formatInventaris}
                  onUbah={(nilai) => ubahSistem({ formatInventaris: nilai })}
                />

                {/* Bentuk label dipakai sebagai pilihan awal di halaman cetak
                    label, sehingga petugas tidak memilih ulang tiap mencetak. */}
                <div className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0 max-w-[360px]">
                    <span className="block text-[14px] font-bold text-[var(--foreground)]">
                      Bentuk Label Eksemplar Bawaan
                    </span>
                    <p className="mt-0.5 text-[11.5px] leading-5 text-[var(--muted)]">
                      Halaman cetak label tetap bisa mengganti pilihan ini untuk
                      satu kali cetak.
                    </p>
                  </div>

                  <div
                    className="grid gap-2 sm:grid-cols-2"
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
                          className={`min-w-[150px] rounded-[10px] border px-4 py-2.5 text-left transition ${
                            dipilih
                              ? "border-[var(--brand-solid)] bg-[var(--brand-soft)]"
                              : "border-[var(--kaca-garis)] bg-[var(--surface)] hover:border-[var(--brand-light)]"
                          }`}
                        >
                          <span className="block text-[12.5px] font-bold text-[var(--foreground)]">
                            {pilihan.judul}
                          </span>
                          <span className="mt-0.5 block text-[10.5px] leading-4 text-[var(--muted)]">
                            {pilihan.ket}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </NaikBertahap>

        {/* Daftar lompat + ringkasan nilai yang sedang berlaku. */}
        <Naik className="space-y-3 lg:sticky lg:top-4">
          <nav
            className="flex flex-wrap gap-1.5 px-1"
            aria-label="Lompat ke bagian"
          >
            {[
              ["identitas", "Identitas"],
              ["sirkulasi", "Sirkulasi"],
              ["denda", "Denda"],
              ["penomoran", "Penomoran"],
            ].map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                className="rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3 py-1 text-[11px] font-semibold text-[var(--muted)] transition hover:border-[var(--brand-light)] hover:text-[var(--brand-ink)]"
              >
                {label}
              </a>
            ))}
          </nav>

          <section className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Nilai saat ini
            </p>

            <dl className="mt-3 space-y-2.5">
              {ringkasan.map(([label, nilai]) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-3"
                >
                  <dt className="text-[12px] text-[var(--muted)]">{label}</dt>
                  <dd className="truncate text-right text-[12.5px] font-bold text-[var(--foreground)]">
                    {nilai}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="mt-4 border-t border-[var(--kaca-garis)] pt-3 text-[11px] leading-5 text-[var(--muted)]">
              {kotor
                ? "Ada perubahan belum disimpan — tekan Simpan agar berlaku."
                : "Semua perubahan sudah tersimpan."}
            </p>

            <button
              type="button"
              onClick={simpan}
              disabled={!kotor || menyimpan}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--brand-solid)] px-5 py-3 text-[13px] font-bold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:bg-[var(--brand-solid-hover)] focus:outline-none focus:ring-4 focus:ring-[var(--brand-soft)] disabled:cursor-not-allowed disabled:opacity-60"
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
                "Simpan Perubahan"
              )}
            </button>
          </section>
        </Naik>
      </div>

      <p className="pb-2 text-center text-[11.5px] text-[var(--muted)]">
        PustakaKu · Pengaturan operasional perpustakaan
      </p>
    </main>
  );
}
