
"use client";

import { useState } from "react";
import { useAuth, useBoleh } from "@/lib/auth";
import { useSistem } from "@/lib/sistem";
import { tanggalPanjang } from "@/components/ui";
import { useToast } from "@/components/toast";

type SedangMasuk = NonNullable<
  ReturnType<typeof useAuth>["sedangMasuk"]
>;

function Ikon({
  nama,
  ukuran = 17,
}: {
  nama: string;
  ukuran?: number;
}) {
  const props = {
    width: ukuran,
    height: ukuran,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  const gambar: Record<string, React.ReactNode> = {
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M5 21a7 7 0 0 1 14 0" />
      </>
    ),
    book: (
      <>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z" />
        <path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20" />
        <path d="M9 7h6" />
      </>
    ),
    lock: (
      <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </>
    ),
    trophy: (
      <>
        <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" />
        <path d="M7 6H4v2a4 4 0 0 0 4 4M17 6h3v2a4 4 0 0 1-4 4" />
      </>
    ),
    camera: (
      <>
        <path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" />
        <circle cx="12" cy="13" r="3" />
      </>
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    phone: (
      <path d="M5 3h4l2 5-3 2a16 16 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z" />
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    location: (
      <>
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    download: (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5" />
        <path d="M4 17v3h16v-3" />
      </>
    ),
    card: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 10h18M7 15h4" />
      </>
    ),
    flame: (
      <path d="M12 22c4.5 0 7-3.1 7-7 0-3-1.5-5-4-7-.2 2-1 3-2 3-1-3-2-5-4-7 0 4-1 6-3 9-2 4 1 9 6 9z" />
    ),
    shield: (
      <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z" />
    ),
    eye: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    logout: (
      <>
        <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
        <path d="M10 8l-4 4 4 4" />
        <path d="M6 12h9" />
      </>
    ),
    building: (
      <>
        <path d="M3 21V9l9-5 9 5v12" />
        <path d="M9 21v-6h6v6" />
        <path d="M7 11h.01M12 11h.01M17 11h.01" />
      </>
    ),
    pencil: (
      <>
        <path d="M4 20h4l10-10-4-4L4 16v4z" />
        <path d="M14.5 4.5l4 4" />
      </>
    ),
    x: (
      <>
        <path d="M6 6l12 12M18 6 6 18" />
      </>
    ),
  };

  return <svg {...props}>{gambar[nama] ?? gambar.user}</svg>;
}

function InputProfil({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div className="min-w-0">
      <label className="mb-2 block text-xs font-semibold text-[var(--foreground)]">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--foreground)] outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-50"
      />
    </div>
  );
}

// Satu baris "label : nilai" untuk tabel data profil.
function BarisProfil({
  label,
  nilai,
  kosong = false,
}: {
  label: string;
  nilai: React.ReactNode;
  kosong?: boolean;
}) {
  // Label huruf kapital kecil di kiri, nilai tebal di kanan — dipisah garis
  // tipis, seperti daftar data pada acuan (tanpa kotak terisi).
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[var(--border)] py-3.5 last:border-b-0">
      <dt className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
        {label}
      </dt>
      <dd
        className={`text-right text-[11.5px] ${
          kosong
            ? "font-normal text-[var(--muted)]"
            : "font-bold text-[var(--foreground)]"
        }`}
      >
        {nilai}
      </dd>
    </div>
  );
}

// Lencana ikon berwarna untuk kepala kartu profil staf.
function LencanaKartu({
  ikon,
  nada,
}: {
  ikon: string;
  nada: "green" | "sky" | "amber" | "rose";
}) {
  return (
    <span
      className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px]"
      style={{
        background: `var(--nada-${nada}-bg)`,
        color: `var(--nada-${nada}-ink)`,
      }}
    >
      <Ikon nama={ikon} ukuran={15} />
    </span>
  );
}

function KepalaKartu({
  ikon,
  nada,
  judul,
  deskripsi,
  aksi,
}: {
  ikon: string;
  nada: "green" | "sky" | "amber" | "rose";
  judul: string;
  deskripsi: string;
  aksi?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <LencanaKartu ikon={ikon} nada={nada} />
      <div className="min-w-0 flex-1">
        <h2 className="text-[13px] font-bold text-[var(--foreground)]">{judul}</h2>
        <p className="mt-0.5 text-[10.5px] leading-relaxed text-[var(--muted)]">
          {deskripsi}
        </p>
      </div>
      {aksi}
    </div>
  );
}

function InputSandi({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const [tampil, setTampil] = useState(false);

  return (
    <div className="min-w-0">
      <label className="mb-2 block text-xs font-semibold text-[var(--foreground)]">
        {label}
      </label>
      <div className="relative">
        <input
          type={tampil ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 pr-11 text-sm text-[var(--foreground)] outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-50"
        />
        <button
          type="button"
          onClick={() => setTampil((v) => !v)}
          aria-label={tampil ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
          className="absolute right-3 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface-soft)] hover:text-[var(--foreground)]"
        >
          <Ikon nama="eye" ukuran={16} />
        </button>
      </div>
    </div>
  );
}

// Profil akun staf (admin/superadmin) — selalu memakai tampilan ini, meski
// emailnya cocok dengan kartu anggota.
// Struktur: identitas + Informasi Profil (kiri), Keamanan (tengah), Akun &
// Akses (kanan). Tombol keluar ada di dasar sidebar (AppShell).
function ProfilStaf({ sedangMasuk }: { sedangMasuk: SedangMasuk }) {
  const { ubahProfil, gantiSandi } = useAuth();
  const sistem = useSistem();
  const toast = useToast();
  const [sandi, setSandi] = useState({ lama: "", baru: "", ulangi: "" });
  const [proses, setProses] = useState(false);
  const [modeEdit, setModeEdit] = useState(false);
  const [prosesProfil, setProsesProfil] = useState(false);
  const [form, setForm] = useState({
    nama: sedangMasuk.nama,
    email: sedangMasuk.email,
  });

  function batalkanEdit() {
    setForm({ nama: sedangMasuk.nama, email: sedangMasuk.email });
    setModeEdit(false);
  }

  async function simpanProfil(e: React.FormEvent) {
    e.preventDefault();

    const nama = form.nama.trim();
    const email = form.email.trim();

    if (!nama || !email) {
      toast.gagal("Nama dan email wajib diisi.");
      return;
    }
    if (nama === sedangMasuk.nama && email === sedangMasuk.email) {
      toast.info("Tidak ada perubahan untuk disimpan.");
      return;
    }

    setProsesProfil(true);
    const hasil = await ubahProfil({ nama, email });
    setProsesProfil(false);

    if (!hasil.ok) {
      toast.gagal(hasil.pesan);
      return;
    }

    setForm({ nama, email });
    setModeEdit(false);
    toast.sukses("Profil berhasil diperbarui.");
  }

  const inisial = sedangMasuk.nama
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((kata) => kata[0])
    .join("")
    .toUpperCase();

  const superadmin = sedangMasuk.peran === "superadmin";
  const jabatan = superadmin
    ? "Pengelola Sistem Perpustakaan"
    : "Administrator Perpustakaan";
  const namaPeran = superadmin ? "Super Admin" : "Admin";

  // Kelengkapan profil dihitung dari empat sel Informasi Profil. Nomor telepon
  // belum disimpan untuk akun staf, jadi selalu dihitung belum terisi.
  const selTerisi = [sedangMasuk.nama, sedangMasuk.email, "", jabatan].filter(
    Boolean,
  ).length;
  const kelengkapan = Math.round((selTerisi / 4) * 100);

  // Syarat kata sandi baru — dipakai chip indikator di kartu Keamanan.
  const syarat = [
    { label: "Minimal 8 karakter", terpenuhi: sandi.baru.length >= 8 },
    { label: "Huruf besar", terpenuhi: /[A-Z]/.test(sandi.baru) },
    { label: "Angka", terpenuhi: /\d/.test(sandi.baru) },
    { label: "Simbol", terpenuhi: /[^A-Za-z0-9]/.test(sandi.baru) },
  ];

  // Jumlah syarat yang sudah terpenuhi (0–4) menentukan label kekuatan.
  const syaratTerpenuhi = syarat.filter((s) => s.terpenuhi).length;
  const kualitas =
    sandi.baru.length === 0
      ? { label: "Belum diisi", bg: "var(--fill)", ink: "var(--muted)" }
      : syaratTerpenuhi <= 1
        ? { label: "Lemah", bg: "var(--nada-rose-bg)", ink: "var(--nada-rose-ink)" }
        : syaratTerpenuhi <= 3
          ? { label: "Sedang", bg: "var(--nada-amber-bg)", ink: "var(--nada-amber-ink)" }
          : { label: "Kuat", bg: "var(--nada-green-bg)", ink: "var(--nada-green-ink)" };

  async function simpanSandi(e: React.FormEvent) {
    e.preventDefault();
    setProses(true);
    const hasil = await gantiSandi(sandi.lama, sandi.baru, sandi.ulangi);
    setProses(false);
    if (hasil.ok) {
      setSandi({ lama: "", baru: "", ulangi: "" });
      toast.sukses(hasil.pesan);
    } else {
      toast.gagal(hasil.pesan);
    }
  }

  return (
    // Tanpa mx-auto: konten menempel ke kiri (rapat ke sidebar), bukan
    // terpusat sehingga menyisakan ruang kosong di antara keduanya.
    <div className="w-full pb-8">
      {/* KARTU IDENTITAS — latar bergradasi hijau lembut dari kiri. */}
      <section
        className="card overflow-hidden p-5 sm:p-6"
        style={{
          backgroundImage:
            "linear-gradient(110deg, var(--nada-green-bg) 0%, var(--card) 62%)",
        }}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="relative shrink-0">
              <div className="grid h-[72px] w-[72px] place-items-center rounded-[22px] bg-[#2FA36B] text-[23px] font-extrabold text-white shadow-[0_14px_26px_-16px_rgba(31,154,100,0.95)]">
                {inisial || "A"}
              </div>
              {/* Lencana kamera gelap di sudut avatar, seperti acuan. */}
              <span
                aria-hidden="true"
                className="absolute -bottom-1 -right-1 grid h-[25px] w-[25px] place-items-center rounded-full border-[3px] border-[var(--card)] bg-[#12303F] text-white"
              >
                <Ikon nama="camera" ukuran={11} />
              </span>
            </div>

            <div className="min-w-0">
              <h1 className="break-words text-[23px] font-extrabold leading-tight tracking-tight text-[var(--foreground)]">
                {sedangMasuk.nama}
              </h1>
              <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
                {jabatan}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-[3px] text-[10px] font-semibold text-[var(--foreground)]">
                  <Ikon nama="shield" ukuran={11} />
                  {superadmin
                    ? "Superadmin Perpustakaan"
                    : "Admin Perpustakaan"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--nada-green-bg)] px-2.5 py-[3px] text-[10px] font-semibold text-[var(--nada-green-ink)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--nada-green-ink)]" />
                  Aktif
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--nada-slate-bg)] px-2.5 py-[3px] text-[10px] font-semibold text-[var(--nada-slate-ink)]">
                  <Ikon nama="building" ukuran={11} />
                  {sistem.nama || "Sekolah belum diatur"}
                </span>
              </div>
            </div>
          </div>

          {/* Kelengkapan profil + tombol edit dikelompokkan di sisi kanan
              kartu identitas, seperti acuan. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:shrink-0">
            {/* Acuan: label + persentase sebaris, bar penuh di bawahnya, lalu
                keterangan kecil. */}
            <div className="w-full sm:w-[240px]">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-semibold text-[var(--foreground)]">
                  Profil lengkap
                </p>
                <span className="text-[11px] font-bold text-[var(--nada-green-ink)]">
                  {kelengkapan}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--fill-strong)]">
                <span
                  className="block h-full rounded-full bg-[linear-gradient(90deg,#5BDBA4,#1F9A64)] transition-[width]"
                  style={{ width: `${kelengkapan}%` }}
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1.5 text-[10.5px] text-[var(--muted)]">
                {kelengkapan < 100
                  ? "Lengkapi nomor telepon"
                  : "Semua data terisi"}
              </p>
            </div>

            {/* Tombol utama seperti "Cetak PDF"; saat mode edit ia berubah
                menjadi tombol garis tepi "Batal edit". */}
            <button
              type="button"
              onClick={() => (modeEdit ? batalkanEdit() : setModeEdit(true))}
              className={`shrink-0 ${
                modeEdit
                  ? "tombol-pil"
                  : "tombol-pil tombol-pil-utama profil-utama"
              }`}
            >
              <Ikon nama={modeEdit ? "x" : "pencil"} ukuran={16} />
              {modeEdit ? "Batal edit" : "Edit profil"}
            </button>
          </div>
        </div>
      </section>

      {/* Tiga kolom setara seperti acuan: Informasi profil di kiri, Keamanan
          di tengah, Akun dan akses di kanan. */}
      <div className="mt-4 grid grid-cols-1 items-stretch gap-5 lg:grid-cols-3">
        {/* KOLOM 1 · Informasi Profil */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* 1 · INFORMASI PROFIL */}
          <section className="card flex h-full flex-col p-5">
            <KepalaKartu
              ikon="user"
              nada="green"
              judul="Informasi profil"
              deskripsi="Data pribadi yang tercatat di sistem perpustakaan."
            />

            {modeEdit ? (
              <form onSubmit={simpanProfil} className="pt-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <InputProfil
                    label="Nama Lengkap"
                    value={form.nama}
                    onChange={(v) => setForm({ ...form, nama: v })}
                    placeholder="Masukkan nama lengkap"
                  />
                  <InputProfil
                    label="Email"
                    type="email"
                    value={form.email}
                    onChange={(v) => setForm({ ...form, email: v })}
                    placeholder="nama@email.com"
                  />
                </div>

                <p className="mt-4 rounded-lg bg-[var(--fill)] p-3 text-[11px] text-[var(--muted)]">
                  Perubahan email mungkin perlu dikonfirmasi lewat tautan yang
                  dikirim ke alamat email baru.
                </p>

                <div className="mt-5 flex flex-col-reverse justify-end gap-3 border-t border-[var(--border)] pt-5 sm:flex-row">
                  <button
                    type="button"
                    onClick={batalkanEdit}
                    className="tombol-pil"
                  >
                    <Ikon nama="x" ukuran={16} />
                    Batal edit
                  </button>
                  <button
                    type="submit"
                    disabled={prosesProfil}
                    className="tombol-pil tombol-pil-utama"
                  >
                    {prosesProfil ? "Menyimpan..." : "Simpan Perubahan"}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <dl className="mt-1">
                  <BarisProfil label="Nama Lengkap" nilai={sedangMasuk.nama} />
                  <BarisProfil label="Email" nilai={sedangMasuk.email} />
                  <BarisProfil
                    label="Nomor Telepon"
                    nilai="Belum diisi"
                    kosong
                  />
                  <BarisProfil label="Jabatan" nilai={jabatan} />
                </dl>
                <p className="mt-auto pt-4 text-[10.5px] text-[var(--muted)]">
                  Pilih Edit profil untuk mengubah data ini.
                </p>
              </>
            )}
          </section>

        </div>

        {/* KOLOM 2 · Keamanan */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* 2 · KEAMANAN */}
          <form
            id="keamanan-akun"
            onSubmit={simpanSandi}
            className="card flex h-full scroll-mt-24 flex-col p-5"
          >
            <KepalaKartu
              ikon="lock"
              nada="green"
              judul="Keamanan"
              deskripsi="Kata sandi untuk masuk ke akun."
            />

            {/* Di luar mode edit hanya status kata sandi yang tampil; isian
                muncul bersama isian profil saat "Edit profil" ditekan. */}
            {!modeEdit && (
              <>
                <dl className="mt-1">
                  <BarisProfil
                    label="Kata sandi"
                    nilai={
                      <span className="tracking-[0.22em]">••••••••</span>
                    }
                  />
                </dl>
                <div className="mt-auto flex gap-2 rounded-xl bg-[var(--nada-green-bg)] p-3 text-[10.5px] leading-relaxed text-[var(--nada-green-ink)]">
                  <span className="mt-px shrink-0">
                    <Ikon nama="lock" ukuran={13} />
                  </span>
                  Untuk mengubah kata sandi, pilih Edit profil. Kata sandi baru
                  disimpan bersama data lainnya.
                </div>
              </>
            )}

            {modeEdit && (
              <div className="grid grid-cols-1 gap-3.5 pt-4">
              <InputSandi
                label="Kata sandi saat ini"
                value={sandi.lama}
                onChange={(v) => setSandi({ ...sandi, lama: v })}
                placeholder="Masukkan kata sandi lama"
              />
              <InputSandi
                label="Kata sandi baru"
                value={sandi.baru}
                onChange={(v) => setSandi({ ...sandi, baru: v })}
                placeholder="Minimal 8 karakter"
              />
              <InputSandi
                label="Ulangi kata sandi baru"
                value={sandi.ulangi}
                onChange={(v) => setSandi({ ...sandi, ulangi: v })}
                placeholder="Ulangi kata sandi baru"
              />

              {/* Kotak kekuatan kata sandi: label + status di atas, chip syarat
                  di bawah, seperti acuan. */}
              <div className="rounded-xl bg-[var(--fill)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[var(--muted)]">
                    Kekuatan
                  </p>
                  <span
                    className="rounded-full px-2.5 py-1 text-[10px] font-semibold"
                    style={{ background: kualitas.bg, color: kualitas.ink }}
                    aria-live="polite"
                  >
                    {kualitas.label}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {syarat.map((s) => (
                    <span
                      key={s.label}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-medium ${
                        s.terpenuhi
                          ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                          : "bg-[var(--card)] text-[var(--muted)]"
                      }`}
                    >
                      <span aria-hidden="true">{s.terpenuhi ? "✓" : "•"}</span>
                      {s.label}
                    </span>
                  ))}
                </div>
              </div>
                          </div>
            )}

            {modeEdit && (
              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={proses}
                  className="pil-putih px-5 py-2.5 text-xs"
                >
                  {proses ? "Memproses..." : "Perbarui kata sandi"}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* KOLOM 3 · Akun & Akses */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* 3 · AKUN & AKSES */}
          <section className="card flex h-full flex-col p-5">
            <KepalaKartu
              ikon="shield"
              nada="green"
              judul="Akun dan akses"
              deskripsi="Peran dan status untuk masuk ke PustakaKu."
            />

            <dl className="mt-1">
              <BarisProfil
                label="Peran"
                nilai={superadmin ? "Super Admin" : "Admin Perpustakaan"}
              />
              <BarisProfil
                label="Status akun"
                nilai={
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--nada-green-bg)] px-2.5 py-1 text-[10px] font-semibold text-[var(--nada-green-ink)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--nada-green-ink)]" />
                    Aktif
                  </span>
                }
              />
              <BarisProfil
                label="Sekolah"
                nilai={sistem.nama || "Belum diatur"}
              />
              <BarisProfil label="NPSN" nilai="Belum diatur" kosong />
              <BarisProfil
                label="Bergabung sejak"
                nilai={tanggalPanjang(sedangMasuk.dibuatPada)}
              />
            </dl>

            <p className="mt-auto flex gap-2 rounded-xl bg-[var(--nada-green-bg)] p-3 text-[10.5px] leading-relaxed text-[var(--nada-green-ink)]">
              <span className="mt-px shrink-0">
                <Ikon nama="shield" ukuran={13} />
              </span>
              Peran dan sekolah diatur oleh Super Admin. Hubungi mereka untuk
              mengubahnya.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

export default function PengaturanProfilPage() {
  const { sedangMasuk } = useAuth();
  const boleh = useBoleh("panel.profil");

  if (!sedangMasuk || !boleh) {
    return (
      <div className="card p-8 text-center text-sm text-[var(--muted)]">
        Memuat data profil...
      </div>
    );
  }

  // Mode admin-only: halaman profil hanya untuk akun staf. Akun anggota tetap
  // melihat pemberitahuan, bukan tampilan profil peminjam.
  if (sedangMasuk.peran === "admin" || sedangMasuk.peran === "superadmin") {
    return <ProfilStaf sedangMasuk={sedangMasuk} />;
  }

  return (
    <div className="card p-8 text-center text-sm text-[var(--muted)]">
      Halaman profil hanya tersedia untuk akun staf perpustakaan.
    </div>
  );
}

