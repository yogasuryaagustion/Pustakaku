"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

// Dua wordmark merek yang tampil bergiliran di sidebar. Keduanya berasal dari
// lukisan merek terbaru (latar transparan) dan sudah diberi margin ±2% di
// sekeliling gambar: tanpa margin, tepi huruf Q dan ujung ekor hijau menempel
// ke batas berkas sehingga tampak terpotong saat dicetak kecil. Qrion
// 1536×449 px dan PustakaKu 1579×257 px — jauh di atas ukuran tampil, jadi
// optimizer selalu mengecilkan dan tidak pernah membesarkan.
// w/h adalah ukuran kotak tampil (bukan ukuran berkas): logo selalu dipasang
// dengan object-contain setinggi 26 px, jadi srcset cukup 1x/2x dari 131 px.
const LOGO = [
  { src: "/images/qrion-wordmark.png", nama: "Qrion", w: 131, h: 28 },
  { src: "/images/pustakaku-wordmark.png", nama: "PustakaKu", w: 131, h: 28 },
] as const;

/**
 * Logotipe merek yang berganti sendiri: Qrion ⇄ PustakaKu.
 * Kedua gambar ditumpuk di satu sel grid dengan kotak selebar header sidebar
 * dan tinggi tetap (28 px) sehingga tingginya berimbang dan header sidebar
 * tidak bergeser saat logo berganti. Animasinya memakai
 * keyframes .nama-berganti (lihat globals.css); pembaca layar hanya
 * mendapat satu label, dan pengguna yang meminta gerak dikurangi melihat
 * logo pertama tanpa pergantian.
 *
 * Sumbernya lukisan merek 1476/1519 px, jadi optimizer Next selalu
 * mengecilkan — tidak pernah membesarkan seperti dulu (281 px → 640 px) yang
 * membuat tepi wordmark kabur. Kualitas gambar dinaikkan ke 100 agar tepi
 * tetap bersih setelah dikompres.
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
    /* Tanpa overflow-hidden dan tanpa tinggi tetap yang pas-pasan: kotak ini
       hanya perlu memuat gambar, jadi tidak ada yang bisa memotong tepi
       wordmark (dulu animasi menggeser logo 8,8 px di dalam kotak 40 px yang
       memotong, membuat huruf tampak terpangkas setiap kali berganti). */
    <span
      role="img"
      aria-label="Qrion dan PustakaKu"
      className="relative grid w-full items-center rounded-[8px] bg-white p-1"
    >
      {LOGO.map((l, i) => (
        <Image
          key={l.src}
          src={l.src}
          alt=""
          aria-hidden
          width={l.w}
          height={l.h}
          /* Kedua logo wajib siap sebelum giliran berganti supaya tidak ada
             kedipan kosong saat animasinya berputar. */
          loading="eager"
          quality={100}
          className={`col-start-1 row-start-1 h-[26px] w-full object-contain ${
            i === aktif ? "nama-berganti" : "opacity-0"
          }`}
        />
      ))}
    </span>
  );
}
