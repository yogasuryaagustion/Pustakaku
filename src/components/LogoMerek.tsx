"use client";

import { useSistem } from "@/lib/sistem";

/**
 * Logo merek PustakaKu — satu sumber untuk sidebar dan halaman masuk/daftar.
 * Ubin Q memakai gradien yang sama dengan logo sidebar; ukuran "besar" dipakai
 * di panel branding auth, sedangkan "kecil" untuk header form dan sidebar.
 */
export function LogoMerek({
  ukuran = "kecil",
  terang = false,
  garisPutih = false,
  className = "",
}: {
  ukuran?: "kecil" | "besar";
  terang?: boolean;
  /** Garis tepi putih pada ubin Q — dipakai di halaman masuk dan daftar. */
  garisPutih?: boolean;
  className?: string;
}) {
  const sistem = useSistem();
  const besar = ukuran === "besar";

  return (
    <div className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <span
        aria-hidden="true"
        className={`grid shrink-0 place-items-center rounded-[9px] bg-[linear-gradient(160deg,#5BDBA4,#1F9A64)] font-extrabold text-white shadow-[0_8px_16px_-8px_rgba(31,154,100,0.7)] ${
          garisPutih ? "border-2 border-white" : ""
        } ${besar ? "h-10 w-10 text-[18px]" : "h-8 w-8 text-[15px]"}`}
      >
        Q
      </span>

      <div className="min-w-0 leading-tight">
        <div
          className={`truncate font-extrabold uppercase ${
            besar
              ? "text-[15px] tracking-[0.16em]"
              : "text-[13px] tracking-[0.18em]"
          } ${terang ? "text-white" : "text-[var(--foreground)]"}`}
        >
          {sistem.nama}
        </div>
        <div
          className={`mt-1 truncate ${
            besar ? "text-[11px]" : "text-[10.5px]"
          } ${terang ? "text-white/75" : "text-[var(--text-secondary)]"}`}
        >
          {sistem.tagline}
        </div>
      </div>
    </div>
  );
}
