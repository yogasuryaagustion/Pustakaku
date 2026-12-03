import Image from "next/image";

/**
 * Lambang merek PustakaKu: huruf Q laut dalam dengan ekor hijau.
 * Berkas public/images/logo-q-ikon.png adalah ikon aplikasi (ubin mint lembut
 * dengan marka Q navy + ekor hijau) dan dipakai bersama oleh headbar dan
 * halaman masuk. Latar ubinnya sudah terang, jadi tetap terbaca di tema gelap.
 */
export function LambangQ({
  ukuran = 38,
  radius = 11,
  className = "",
  prioritas = false,
}: {
  ukuran?: number;
  radius?: number;
  className?: string;
  prioritas?: boolean;
}) {
  return (
    <Image
      src="/images/logo-q-ikon.png"
      alt=""
      aria-hidden="true"
      width={ukuran}
      height={ukuran}
      priority={prioritas}
      className={`shrink-0 object-cover ${className}`}
      style={{ width: ukuran, height: ukuran, borderRadius: radius }}
    />
  );
}
