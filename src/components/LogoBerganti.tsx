"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

// Dua wordmark merek yang tampil bergiliran di sidebar.
const LOGO = [
  { src: "/images/qrion.png", nama: "Qrion", w: 281, h: 84 },
  { src: "/images/pustakaku.png", nama: "PustakaKu", w: 741, h: 111 },
] as const;

/**
 * Logotipe merek yang berganti sendiri: Qrion ⇄ PustakaKu.
 * Kedua gambar ditumpuk di satu sel grid dengan kotak tetap (120×22 px) dan
 * diukur menurut tinggi, jadi tingginya berimbang dan header sidebar tidak
 * bergeser saat logo berganti. Animasinya memakai
 * keyframes .nama-berganti (lihat globals.css); pembaca layar hanya
 * mendapat satu label, dan pengguna yang meminta gerak dikurangi melihat
 * logo pertama tanpa pergantian.
 */
export function LogoBerganti({ jeda = 3200 }: { jeda?: number }) {
  const [aktif, setAktif] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setAktif((v) => (v + 1) % LOGO.length),
      jeda,
    );
    return () => window.clearInterval(timer);
  }, [jeda]);

  return (
    <span
      role="img"
      aria-label="Qrion dan PustakaKu"
      className="relative inline-grid overflow-hidden rounded-[8px] bg-white p-[6px]"
    >
      {LOGO.map((l, i) => (
        <Image
          key={l.src}
          src={l.src}
          alt=""
          aria-hidden
          width={l.w}
          height={l.h}
          priority={i === 0}
          className={`col-start-1 row-start-1 h-[22px] w-[120px] object-contain ${
            i === aktif ? "nama-berganti" : "opacity-0"
          }`}
        />
      ))}
    </span>
  );
}
