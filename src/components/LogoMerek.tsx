"use client";

import Image from "next/image";
import { useSistem } from "@/lib/sistem";
import { LambangQ } from "@/components/LambangQ";

/**
 * Logo merek di halaman masuk.
 * - Panel hijau (`terang`): wordmark Qrion putih (dibalik lewat filter),
 *   memakai berkas /images/qrion-wordmark.png yang sama dengan sidebar.
 * - Header form (latar terang): lambang Q diikuti nama sistem "PustakaKu".
 */
export function LogoMerek({
  ukuran = "kecil",
  terang = false,
  className = "",
}: {
  ukuran?: "kecil" | "besar";
  terang?: boolean;
  className?: string;
}) {
  const sistem = useSistem();
  const besar = ukuran === "besar";

  if (terang) {
    return (
      <Image
        src="/images/qrion-wordmark.png"
        alt="Qrion"
        width={1536}
        height={449}
        priority={besar}
        /* Berkas wordmark yang sama dengan sidebar (1536 px dengan margin),
           jadi optimizer hanya mengecilkan ke ukuran tampil. */
        quality={100}
        /* Di panel hijau wordmark dijadikan putih lewat filter agar kontras. */
        className={`h-auto shrink-0 object-contain brightness-0 invert ${
          besar ? "w-[180px]" : "w-[132px]"
        } ${className}`}
      />
    );
  }

  return (
    <div className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <LambangQ
        ukuran={besar ? 40 : 38}
        radius={besar ? 11 : 10}
        className="shadow-[0_8px_16px_-10px_rgba(20,30,60,0.45)]"
      />
      <span
        className={`truncate font-extrabold tracking-[-0.01em] text-[var(--foreground)] ${
          besar ? "text-[19px]" : "text-[18px]"
        }`}
      >
        {sistem.nama}
      </span>
    </div>
  );
}
