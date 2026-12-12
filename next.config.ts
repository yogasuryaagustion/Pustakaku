import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Mode admin-only: PustakaKu hanya berisi halaman pengelola perpustakaan.
  // Akar situs dialihkan ke /login karena halaman publik sudah tidak ada.
  async redirects() {
    return [{ source: "/", destination: "/login", permanent: false }];
  },

  /* config options here */
  // cacheComponents dimatikan karena route memakai render dinamis
  // (perhitungan denda bergantung waktu sekarang).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // Kualitas 100 dipakai logo merek (lihat LogoBerganti/LambangQ/LogoMerek)
    // supaya tepinya tetap bersih setelah optimizer mengecilkan master 4K.
    qualities: [75, 100],
    // Sampul buku berasal dari Open Library dan arsip Internet Archive. Host
    // itu harus terdaftar agar next/image boleh mengoptimasi (resize + format
    // modern) sampulnya; tanpa ini optimizer menolak URL luar tersebut.
    remotePatterns: [
      { protocol: "https", hostname: "covers.openlibrary.org" },
      { protocol: "https", hostname: "archive.org" },
      { protocol: "https", hostname: "**.archive.org" },
    ],
  },
};

export default nextConfig;
