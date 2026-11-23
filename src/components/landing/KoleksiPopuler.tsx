"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLibrary, useHelper } from "@/lib/library-context";
import { useAuth, useBoleh } from "@/lib/auth";
import type { Buku } from "@/lib/types";

const BATAS_BUKU = 6;

// Palet sampul rak buku: warna solid pekat seperti referensi.
const WARNA_SAMPUL = [
  "bg-[#d1519b]",
  "bg-[#3f86c9]",
  "bg-[#6652c4]",
  "bg-[#d75a45]",
  "bg-[#cf4a9b]",
  "bg-[#4388cb]",
];

const KATEGORI_UTAMA = [
  "Semua",
  "Fiksi Populer",
  "Sains & Teknologi",
  "Pengembangan Diri",
  "Bisnis & Finansial",
];

function tanggalHariIni() {
  const sekarang = new Date();
  const tahun = sekarang.getFullYear();
  const bulan = String(sekarang.getMonth() + 1).padStart(2, "0");
  const tanggal = String(sekarang.getDate()).padStart(2, "0");

  return `${tahun}-${bulan}-${tanggal}`;
}

function CoverBuku({ buku, warna }: { buku: Buku; warna: string }) {
  const [gambarGagal, setGambarGagal] = useState(false);
  const adaGambar = Boolean(buku.gambar) && !gambarGagal;

  return (
    <div
      className={`relative aspect-[3/3.55] w-full overflow-hidden rounded-2xl p-3.5 text-white shadow-[0_18px_34px_-26px_rgba(7,20,18,.65)] ring-1 ring-black/5 ${warna}`}
    >
      {adaGambar && (
        <>
          <Image
            src={buku.gambar!}
            alt={`Sampul ${buku.judul}`}
            fill
            sizes="(max-width: 640px) 46vw, 22vw"
            className="object-cover"
            onError={() => setGambarGagal(true)}
          />
          {/* Lapisan gelap tipis agar judul/penulis tetap terbaca di atas gambar. */}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/10 to-slate-950/60"
          />
        </>
      )}

      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-7 -top-7 h-24 w-24 rounded-full border border-white/20"
      />

      <div className="relative flex h-full flex-col justify-between">
        <p className="line-clamp-4 text-xs font-extrabold uppercase leading-tight tracking-tight drop-shadow-sm sm:text-[13px]">
          {buku.judul}
        </p>
        <p className="line-clamp-2 text-[9px] font-medium text-white/85 drop-shadow-sm sm:text-[10px]">
          {buku.penulis}
        </p>
      </div>
    </div>
  );
}

function labelKategori(kategori: string) {
  const kata = (kategori || "").toLowerCase();

  if (kata.includes("fiksi") || kata.includes("novel")) {
    return "Fiksi Populer";
  }

  if (
    kata.includes("sains") ||
    kata.includes("teknologi") ||
    kata.includes("komputer")
  ) {
    return "Sains & Teknologi";
  }

  if (
    kata.includes("pengembangan") ||
    kata.includes("motivasi") ||
    kata.includes("psikologi")
  ) {
    return "Pengembangan Diri";
  }

  if (
    kata.includes("bisnis") ||
    kata.includes("ekonomi") ||
    kata.includes("keuangan")
  ) {
    return "Bisnis & Finansial";
  }

  return kategori;
}

export default function KoleksiPopuler() {
  const { buku, pinjamBuku, muatKatalogPublik } = useLibrary();
  const { stokTersedia } = useHelper();

  const { sedangMasuk, siap: authSiap } = useAuth();
  const bolehPinjam = useBoleh("katalog.pinjam");
  const router = useRouter();

  const [kategoriAktif, setKategoriAktif] = useState("Semua");
  const [sedangPinjam, setSedangPinjam] = useState<string | null>(null);
  const [pesan, setPesan] = useState("");
  const [jenisPesan, setJenisPesan] = useState<"sukses" | "gagal" | "info">(
    "info",
  );

  useEffect(() => {
    void muatKatalogPublik();
  }, [muatKatalogPublik]);

  const daftarBuku = useMemo(() => buku, [buku]);

  const kategoriTersedia = useMemo(() => {
    const kategoriData = daftarBuku
      .map((item) => labelKategori(item.kategori))
      .filter(Boolean);

    return KATEGORI_UTAMA.filter(
      (kategori) => kategori === "Semua" || kategoriData.includes(kategori),
    );
  }, [daftarBuku]);

  const bukuTampil = useMemo(() => {
    const hasil = daftarBuku.filter((item) => {
      if (kategoriAktif === "Semua") return true;

      return labelKategori(item.kategori) === kategoriAktif;
    });

    return hasil.slice(0, BATAS_BUKU);
  }, [daftarBuku, kategoriAktif]);

  async function handlePinjam(item: Buku) {
    setPesan("");

    if (!authSiap) {
      setJenisPesan("info");
      setPesan("Sedang memeriksa akun. Silakan tunggu sebentar.");
      return;
    }

    if (!sedangMasuk) {
      router.push(`/login?redirect=${encodeURIComponent("/")}`);
      return;
    }

    if (!bolehPinjam) {
      setJenisPesan("gagal");
      setPesan("Akun kamu belum memiliki izin untuk meminjam buku.");
      return;
    }

    const anggotaId = sedangMasuk.anggotaId;

    if (!anggotaId) {
      setJenisPesan("gagal");
      setPesan("Data anggota belum terhubung dengan akun kamu.");
      return;
    }

    const stok = stokTersedia(item.id);

    if (stok <= 0) {
      setJenisPesan("gagal");
      setPesan("Maaf, buku ini sedang tidak tersedia.");
      return;
    }

    try {
      setSedangPinjam(item.id);

      const hasil = await pinjamBuku(item.id, anggotaId, tanggalHariIni());

      setJenisPesan(hasil.ok ? "sukses" : "gagal");
      setPesan(hasil.pesan);
    } catch {
      setJenisPesan("gagal");
      setPesan("Terjadi kesalahan saat memproses peminjaman.");
    } finally {
      setSedangPinjam(null);
    }
  }

  return (
    <section id="koleksi" className="py-16 sm:py-20">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-5">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <span className="label-bagian">Katalog Terlengkap</span>

            <h2 className="teks-kedalaman judul-editorial mt-3 text-balance text-3xl tracking-tight sm:text-4xl">
              Koleksi{" "}
              <span className="landing-gradient-text italic">
                Buku Terpopuler
              </span>
            </h2>

            <p className="mt-2 text-xs leading-6 text-[var(--muted)] sm:text-sm">
              Pilihan judul terbaik dari pengarang nasional dan internasional,
              siap dibaca langsung tanpa antrean fisik.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {kategoriTersedia.map((kategori) => (
              <button
                key={kategori}
                type="button"
                onClick={() => setKategoriAktif(kategori)}
                className={`rounded-full border px-3 py-1.5 text-[10px] font-semibold transition sm:px-4 sm:py-2 sm:text-xs ${
                  kategoriAktif === kategori
                    ? "border-[var(--brand-solid)] bg-[var(--brand-solid)] text-white"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:border-[var(--brand)]/45 hover:text-[var(--brand-ink)]"
                }`}
              >
                {kategori}
              </button>
            ))}
          </div>
        </div>

        {pesan && (
          <div
            role="status"
            className={`mt-5 rounded-lg border px-3 py-2.5 text-xs sm:text-sm ${
              jenisPesan === "sukses"
                ? "border-[var(--border)] bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                : jenisPesan === "gagal"
                  ? "border-red-200 bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]"
                  : "border-[var(--border)] bg-[var(--brand-soft)] text-[var(--brand-ink)]"
            }`}
          >
            {pesan}
          </div>
        )}

        {bukuTampil.length > 0 ? (
          <div className="mt-7 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
            {bukuTampil.map((item, index) => {
              const stok = stokTersedia(item.id);
              const tersedia = stok > 0;
              const sedangDiproses = sedangPinjam === item.id;

              return (
                <article key={item.id} className="group flex min-w-0 flex-col">
                  <Link
                    href={`/katalog/${item.id}`}
                    className="block transition duration-300 group-hover:-translate-y-1.5 group-hover:scale-[1.015]"
                  >
                    <CoverBuku
                      buku={item}
                      warna={WARNA_SAMPUL[index % WARNA_SAMPUL.length]}
                    />
                  </Link>

                  <div className="flex flex-1 flex-col pt-3">
                    <span className="text-[9px] font-bold uppercase tracking-wide text-[var(--brand-ink)] sm:text-[10px]">
                      {labelKategori(item.kategori) || "Koleksi"}
                    </span>

                    <Link
                      href={`/katalog/${item.id}`}
                      className="mt-1 line-clamp-2 min-h-9 text-[13px] font-semibold leading-[1.15] text-[var(--foreground)] hover:text-[var(--brand-ink)] sm:text-sm"
                    >
                      {item.judul}
                    </Link>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[10px] text-[var(--muted)]">
                      <span>{stok} tersedia</span>
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          tersedia ? "bg-[#32b07f]" : "bg-[#c25656]"
                        }`}
                      />
                    </div>

                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        className={`flex-1 rounded-full px-2 py-2 text-center text-[10px] font-semibold ${
                          tersedia
                            ? "bg-[#dbf1e6] text-[#0b3a2d]"
                            : "bg-[var(--fill)] text-[var(--muted)]"
                        }`}
                      >
                        {tersedia ? "Tersedia" : "Dipinjam"}
                      </span>
                      <button
                        type="button"
                        disabled={!tersedia || sedangDiproses}
                        onClick={() => void handlePinjam(item)}
                        className={`flex-1 rounded-full px-2 py-2 text-[10px] font-semibold transition ${
                          tersedia
                            ? "bg-[#0b3a2d] text-white hover:bg-[#155743] disabled:cursor-wait disabled:opacity-60"
                            : "cursor-not-allowed bg-[var(--fill)] text-[var(--muted)]"
                        }`}
                      >
                        {sedangDiproses
                          ? "..."
                          : tersedia
                            ? "Pinjam"
                            : "Penuh"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="mt-8 rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)] px-6 py-12 text-center">
            <div className="text-3xl">📚</div>

            <h3 className="mt-3 text-sm font-bold text-[var(--foreground)]">
              Belum ada koleksi buku
            </h3>

            <p className="mt-2 text-xs text-[var(--muted)]">
              Buku yang tersedia akan ditampilkan di bagian ini.
            </p>
          </div>
        )}

        <div className="mt-8 flex justify-center">
          <Link
            href="/katalog"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--brand)]/45 px-5 py-2.5 text-xs font-bold text-[var(--brand-ink)] shadow-[0_10px_24px_-22px_rgba(7,20,18,.5)] transition hover:-translate-y-0.5 hover:border-transparent hover:bg-[var(--brand-solid)] hover:text-white sm:text-sm"
          >
            Lihat Semua Buku
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
