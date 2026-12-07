// Pengajuan pengembalian anggota. GET dipakai bersama oleh panel anggota
// (melihat pengajuannya sendiri) dan /sirkulasi (antrean validasi petugas);
// RLS yang menentukan baris mana yang terlihat tiap peran.

import { jalankan, json, konteksPublik } from "@/lib/supabase/konteks";
import { muatPengembalian } from "@/lib/supabase/muat";

export async function GET() {
  return jalankan(async () => {
    const k = await konteksPublik();
    return json({ pengembalian: await muatPengembalian(k.supabase) });
  });
}
