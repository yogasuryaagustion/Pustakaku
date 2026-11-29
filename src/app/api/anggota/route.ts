// Data anggota: daftar sesuai izin.
//
// Penambahan anggota manual sudah dihapus. Identitas siswa masuk lewat
// sinkronisasi akademik (OnCard) di /api/integrasi/oncard/sync, dan anggota
// perpustakaan dibuat otomatis oleh RPC buat_anggota_oncard. Dengan satu jalur
// itu, setiap kartu baru selalu membawa NIS, kelas, dan status siswa — tidak
// ada lagi anggota tanpa identitas akademik yang membuat pencarian NIS gagal.

import {
  dariSupabase,
  jalankan,
  json,
  konteksPublik,
} from "@/lib/supabase/konteks";
import { keAnggota, type BarisAnggota } from "@/lib/supabase/peta";

export async function GET() {
  return jalankan(async () => {
    // RLS: admin melihat semua kartu; anggota biasa hanya kartu miliknya
    // (dibutuhkan panel & halaman profil); tamu tidak melihat apa pun.
    // GET ini tidak membaca k.pengguna → konteksPublik tanpa validasi sesi.
    const k = await konteksPublik();
    const { data, error } = await k.supabase
      .from("anggota")
      .select("*")
      .order("created_at", { ascending: false })
      .order("bergabung_pada", { ascending: true })
      .order("nomor_anggota", { ascending: true });
    if (error) throw dariSupabase(error);
    return json({ anggota: ((data ?? []) as BarisAnggota[]).map(keAnggota) });
  });
}
