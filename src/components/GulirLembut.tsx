"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ReactLenis, useLenis } from "lenis/react";

// === Gulir halus (Lenis) ====================================================
// Lenis memuluskan roda mouse & trackpad pada scroll jendela. Beberapa aturan
// supaya tidak bentrok dengan perilaku aplikasi:
//
// * `respectReducedMotion` (bawaan Lenis) mematikan inersia saat pengguna
//   menyetel "kurangi gerak" di sistem.
// * `html { scroll-behavior }` di globals.css harus `auto` — kalau tetap
//   `smooth`, browser dan Lenis sama-sama menganimasikan posisi gulir.
// * Dialog memanggil `lenis.stop()` lewat useKunciScroll (src/components/ui.tsx)
//   sehingga roda mouse tidak menggulir latar di belakang modal.
// * Wadah bergulir sendiri (sidebar) diberi `data-lenis-prevent` agar roda
//   mouse di atasnya menggulir wadah itu, bukan halaman.
// * `syncTouch: false` membiarkan sentuhan memakai gulir asli ponsel — lebih
//   andal daripada inersia buatan pada layar kecil.

/** Hitung ulang batas gulir setelah pindah halaman (tinggi konten berubah). */
function SelaraskanRute() {
  const lenis = useLenis();
  const pathname = usePathname();

  useEffect(() => {
    lenis?.resize();
  }, [lenis, pathname]);

  return null;
}

export default function GulirLembut({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ReactLenis
      root
      options={{
        lerp: 0.1,
        wheelMultiplier: 1,
        smoothWheel: true,
        syncTouch: false,
        stopInertiaOnNavigate: true,
      }}
    >
      <SelaraskanRute />
      {children}
    </ReactLenis>
  );
}
