import { Suspense } from "react";
import { idpAktif } from "@/lib/idp/config";
import TombolSso from "./tombol-sso";

// Halaman masuk: hanya tombol SSO ke QMS. Form email/sandi sudah dihapus,
// karena identitas staf kini dikelola QMS. Endpoint /api/auth/keluar, sesi
// Supabase, peran, dan panel anggota tidak berubah.
//
// `idpAktif()` dibaca di server (IDP_LOGIN_ENABLED bukan NEXT_PUBLIC), supaya
// tombol bisa dinonaktifkan dengan pesan jelas saat SSO belum dikonfigurasi.

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[var(--background)]" />}>
      <TombolSso ssoAktif={idpAktif()} />
    </Suspense>
  );
}
