import type { Metadata } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import AppShell from "@/components/AppShell";

// Plus Jakarta Sans adalah font antarmuka PustakaKu Glass (400–800).
// Mono tetap Geist Mono untuk nomor inventaris, barcode, dan kode.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SIPERPU — Sistem Perpustakaan",
  description:
    "Sistem informasi perpustakaan: katalog buku, sirkulasi peminjaman, data anggota, dan laporan.",
};

export const dynamic = "force-dynamic";

// Dijalankan sebagai elemen pertama <body>, sebelum konten digambar: pilihan
// tersimpan (atau preferensi sistem) dipasang ke <html data-theme> agar tidak
// ada kedipan terang→gelap saat muat ulang. Key harus sama dengan KEY_TEMA di
// src/lib/tema.ts.
const INIT_TEMA = `(function(){try{var t=localStorage.getItem('pustakaku-tema');if(t!=='light'&&t!=='dark'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.dataset.theme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id" data-scroll-behavior="smooth"
      className={`${jakarta.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        <script dangerouslySetInnerHTML={{ __html: INIT_TEMA }} />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
