"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LogoMerek } from "@/components/LogoMerek";

// Halaman masuk hanya menawarkan satu jalan: SSO ke QMS lewat
// /api/auth/idp/mulai. Sesi Supabase, peran, dan RLS tetap dibuat oleh
// /api/auth/idp/callback, jadi tidak ada yang berubah di sisi server.

const IKON = {
  masuk: "M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4 M10 17l5-5-5-5 M15 12H3",
  perisai: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  orang: "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M12 11a4 4 0 100-8 4 4 0 000 8z",
  buku: "M4 19.5A2.5 2.5 0 016.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z",
  daun: "M11 20A7 7 0 019.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z M2 21c0-3 1.85-5.36 5.08-6",
};

function Ikon({ path, size = 20 }: { path: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

/** Hanya path internal yang boleh menjadi tujuan setelah masuk. */
function tujuanAman(mentah: string | null): string {
  if (!mentah) return "";
  if (!mentah.startsWith("/") || mentah.startsWith("//")) return "";
  if (mentah === "/login" || mentah.startsWith("/login?")) return "";
  return mentah;
}

export default function TombolSso({ ssoAktif }: { ssoAktif: boolean }) {
  const params = useSearchParams();
  // AppShell memakai ?dari=, sedangkan detail katalog memakai ?redirect=.
  const next =
    tujuanAman(params.get("dari")) || tujuanAman(params.get("redirect"));
  // Callback SSO yang gagal mengalihkan ke sini dengan ?galat=<pesan>.
  const galat = (params.get("galat") ?? "").trim().slice(0, 400);
  const href =
    "/api/auth/idp/mulai" + (next ? `?next=${encodeURIComponent(next)}` : "");

  const statistik = [
    { ikon: IKON.buku, angka: "4", label: "Modul inti" },
    { ikon: IKON.orang, angka: "24/7", label: "Akses online" },
    { ikon: IKON.perisai, angka: "100%", label: "Data terjaga" },
  ];

  return (
    <main className="auth-hijau app-kaca relative flex min-h-dvh items-center justify-center overflow-hidden bg-[var(--background)] px-3 py-4 sm:px-6 sm:py-6">
      <div
        aria-hidden
        className="pointer-events-none absolute -left-32 -top-32 h-80 w-80 rounded-full bg-[var(--brand-soft)] blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 -right-20 h-96 w-96 rounded-full bg-[var(--nada-green-bg)] blur-3xl"
      />

      <section className="relative z-10 grid w-full max-w-[1040px] overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--card)] shadow-[0_30px_70px_-45px_rgba(7,20,18,.45)] lg:min-h-[640px] lg:grid-cols-2">
        {/* Panel informasi kiri */}
        <aside className="relative flex min-h-[300px] flex-col overflow-hidden bg-[#3cbe89] p-6 text-white sm:p-9 lg:min-h-0 lg:p-10">
          <div
            aria-hidden
            className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-24 -right-16 h-80 w-80 rounded-full bg-slate-900/15 blur-3xl"
          />
          <svg
            aria-hidden
            className="pointer-events-none absolute -bottom-12 -left-10 h-56 w-56 rotate-12 text-white/10"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d={IKON.daun} />
          </svg>

          <Link
            href="/katalog"
            className="relative flex w-fit flex-col gap-2 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            <LogoMerek ukuran="besar" terang />
          </Link>

          <div className="relative my-8 flex-1 sm:my-10 lg:my-0 lg:flex lg:flex-col lg:justify-center">
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/[0.06] px-3 py-1.5 text-[11px] font-semibold">
              <Ikon path={IKON.daun} size={13} />
              Sistem perpustakaan terpadu
            </span>

            <h1 className="mt-5 max-w-xl text-[28px] font-bold leading-[1.25] tracking-tight sm:text-[32px]">
              Selamat datang kembali
              <span className="block text-white/95">di sistem perpustakaan</span>
            </h1>

            <p className="mt-4 max-w-md text-[13px] leading-6 text-white/90 sm:text-sm sm:leading-6">
              Masuk sekali lewat QMS untuk mengelola katalog, sirkulasi, dan
              laporan.
            </p>

            <div className="mt-7 flex flex-wrap gap-x-8 gap-y-4 sm:mt-8">
              {statistik.map((item) => (
                <div key={item.label} className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/10">
                    <Ikon path={item.ikon} size={16} />
                  </span>
                  <span className="leading-tight">
                    <span className="block text-lg font-bold">{item.angka}</span>
                    <span className="block text-[11px] text-white/85">
                      {item.label}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="relative flex items-center gap-3 text-[11px] text-white/85 sm:text-xs">
            <span aria-hidden className="h-px w-6 bg-white/40" />
            Membaca hari ini, membangun masa depan
          </div>
        </aside>

        {/* Panel masuk kanan */}
        <section className="relative flex items-center justify-center overflow-hidden border-l border-[var(--border)] bg-[var(--card)] px-5 py-8 sm:px-10 sm:py-10 lg:px-12">
          <div className="relative w-full max-w-[380px]">
            <div className="mb-7">
              <LogoMerek />
            </div>

            <h2 className="text-[26px] font-bold leading-tight tracking-tight text-[var(--foreground)]">
              Masuk ke akun Anda
            </h2>

            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              Akun perpustakaan memakai akun QMS Anda. Sandi tidak diisi di
              halaman ini.
            </p>

            {galat && (
              <div
                className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] px-3.5 py-3 text-sm font-medium text-[var(--nada-rose-ink)]"
                role="alert"
                data-uji="galat-sso"
              >
                <span className="mt-0.5 shrink-0">
                  <Ikon
                    path="M12 8v4m0 4h.01M22 12a10 10 0 11-20 0 10 10 0 0120 0z"
                    size={17}
                  />
                </span>
                <span>{galat}</span>
              </div>
            )}

            {ssoAktif ? (
              <a
                href={href}
                className="btn btn-primary mt-6 flex w-full items-center justify-center gap-2 !py-3"
                data-uji="masuk-qms"
              >
                <Ikon path={IKON.masuk} size={17} />
                {galat ? "Coba lagi" : "Masuk lewat QMS"}
              </a>
            ) : (
              <>
                <button
                  type="button"
                  disabled
                  className="btn btn-primary mt-6 flex w-full items-center justify-center gap-2 !py-3 disabled:opacity-60"
                  data-uji="masuk-qms"
                >
                  <Ikon path={IKON.masuk} size={17} />
                  Masuk lewat QMS
                </button>

                <div
                  className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] px-3.5 py-3 text-sm font-medium text-[var(--nada-rose-ink)]"
                  role="alert"
                >
                  Masuk lewat QMS belum diaktifkan. Hubungi Super Admin.
                </div>
              </>
            )}

            <div className="my-5 h-px bg-[var(--border)]" />

            <p className="text-center text-sm text-[var(--muted)]">
              Akun staf dan anggota dikelola di QMS.
            </p>

            <p className="mt-3 text-center text-sm text-[var(--muted)]">
              <Link href="/katalog" className="font-semibold underline">
                Lihat katalog tanpa masuk
              </Link>
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}
