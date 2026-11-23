
"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useBoleh } from "@/lib/auth";
import { useLibrary } from "@/lib/library-context";

type JenisAnggota = "Pelajar" | "Mahasiswa" | "Umum" | "Staf";

export default function TambahAnggotaPage() {
  const router = useRouter();
  const bolehKelola = useBoleh("anggota.kelola");
  const { tambahAnggota } = useLibrary();

  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [telepon, setTelepon] = useState("");
  // UID kartu RFID opsional; reader USB mengisi kolom ini seperti keyboard.
  const [uidKartu, setUidKartu] = useState("");
  const [alamat, setAlamat] = useState("");
  const [jenis, setJenis] = useState<JenisAnggota>("Umum");
  const [aktif, setAktif] = useState(true);
  const [memproses, setMemproses] = useState(false);
  const [pesan, setPesan] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPesan("");

    if (nama.trim().length < 3) {
      setPesan("Nama anggota minimal 3 karakter.");
      return;
    }

    if (
      email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      setPesan("Format email tidak valid.");
      return;
    }

    setMemproses(true);

    try {
      const hasil = await tambahAnggota({
        nama: nama.trim(),
        email: email.trim().toLowerCase(),
        telepon: telepon.trim(),
        uidKartu: uidKartu.replace(/\s+/g, "").toUpperCase() || null,
        alamat: alamat.trim(),
        jenis,
        aktif,
      });

      if (!hasil.ok) {
        setPesan(hasil.pesan || "Gagal menambahkan anggota.");
        return;
      }

      router.push("/anggota");
      router.refresh();
    } catch (error) {
      setPesan(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat menyimpan anggota."
      );
    } finally {
      setMemproses(false);
    }
  }

  if (!bolehKelola) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <div className="rounded-2xl border border-[var(--nada-amber-bg)] bg-[var(--nada-amber-bg)] p-6">
          <h1 className="text-lg font-semibold text-[var(--foreground)]">
            Akses Tidak Diizinkan
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Kamu tidak memiliki izin untuk menambahkan anggota.
          </p>
          <Link
            href="/anggota"
            className="mt-5 inline-flex rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white"
          >
            Kembali ke Direktori Anggota
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <div>
        <Link
          href="/anggota"
          className="text-sm font-medium text-[var(--muted)] hover:text-[var(--brand-ink)]"
        >
          ← Kembali ke Direktori Anggota
        </Link>

        <p className="mt-5 text-sm font-semibold text-[var(--brand-ink)]">
          MANAJEMEN ANGGOTA
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[var(--foreground)] sm:text-3xl">
          Tambah Anggota Baru
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Masukkan informasi anggota untuk membuat kartu keanggotaan.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-sm"
      >
        <div className="border-b border-[var(--border)] p-5 sm:p-7">
          <h2 className="font-semibold text-[var(--foreground)]">
            Informasi Anggota
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Field bertanda * wajib diisi.
          </p>
        </div>

        <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-7">
          <div className="sm:col-span-2">
            <label htmlFor="nama" className="mb-2 block text-sm font-medium text-[var(--foreground)]">
              Nama lengkap *
            </label>
            <input
              id="nama"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              required
              minLength={3}
              maxLength={120}
              placeholder="Masukkan nama lengkap"
              className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[var(--brand-soft)]"
            />
          </div>

          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-medium text-[var(--foreground)]">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={200}
              placeholder="nama@email.com"
              className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[var(--brand-soft)]"
            />
          </div>

          <div>
            <label htmlFor="telepon" className="mb-2 block text-sm font-medium text-[var(--foreground)]">
              Nomor telepon
            </label>
            <input
              id="telepon"
              type="tel"
              value={telepon}
              onChange={(e) => setTelepon(e.target.value)}
              maxLength={40}
              placeholder="08xxxxxxxxxx"
              className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[var(--brand-soft)]"
            />
          </div>

          <div>
            <label htmlFor="uidKartu" className="mb-2 block text-sm font-medium text-[var(--foreground)]">
              UID kartu RFID
            </label>
            <input
              id="uidKartu"
              value={uidKartu}
              onChange={(e) => setUidKartu(e.target.value)}
              maxLength={64}
              autoComplete="off"
              placeholder="Tempelkan kartu ke reader"
              className="w-full rounded-xl border border-[var(--border)] px-4 py-3 font-mono text-sm uppercase outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[var(--brand-soft)]"
            />
            <p className="mt-1 text-xs text-[var(--muted)]">
              Opsional — dipakai untuk check-in dan peminjaman via reader RFID.
            </p>
          </div>

          <div>
            <label htmlFor="jenis" className="mb-2 block text-sm font-medium text-[var(--foreground)]">
              Jenis anggota *
            </label>
            <select
              id="jenis"
              value={jenis}
              onChange={(e) => setJenis(e.target.value as JenisAnggota)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)]"
            >
              <option value="Pelajar">Pelajar</option>
              <option value="Mahasiswa">Mahasiswa</option>
              <option value="Umum">Umum</option>
              <option value="Staf">Staf</option>
            </select>
          </div>

          <div>
            <label htmlFor="aktif" className="mb-2 block text-sm font-medium text-[var(--foreground)]">
              Status anggota
            </label>
            <select
              id="aktif"
              value={aktif ? "aktif" : "nonaktif"}
              onChange={(e) => setAktif(e.target.value === "aktif")}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)]"
            >
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="alamat" className="mb-2 block text-sm font-medium text-[var(--foreground)]">
              Alamat
            </label>
            <textarea
              id="alamat"
              value={alamat}
              onChange={(e) => setAlamat(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Masukkan alamat anggota"
              className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[var(--brand-soft)]"
            />
          </div>

          <div className="sm:col-span-2 rounded-xl bg-[var(--nada-teal-bg)] p-4">
            <p className="text-sm font-semibold text-[var(--nada-teal-ink)]">
              Nomor anggota otomatis
            </p>
            <p className="mt-1 text-sm text-[var(--brand-ink)]">
              Nomor kartu akan dibuat oleh sistem setelah data berhasil disimpan.
              Formulir ini tidak membuat akun login Supabase Auth.
            </p>
          </div>

          {pesan && (
            <div role="alert" className="sm:col-span-2 rounded-xl bg-[var(--nada-rose-bg)] p-4 text-sm text-[var(--nada-rose-ink)]">
              {pesan}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-[var(--border)] bg-[var(--fill)] p-5 sm:flex-row sm:justify-end sm:px-7">
          <Link
            href="/anggota"
            className="inline-flex justify-center rounded-xl border border-[var(--border)] bg-[var(--card)] px-5 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--fill)]"
          >
            Batal
          </Link>

          <button
            type="submit"
            disabled={memproses}
            className="inline-flex justify-center rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-[var(--brand-solid)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {memproses ? "Menyimpan..." : "Simpan Anggota"}
          </button>
        </div>
      </form>
    </main>
  );
}
