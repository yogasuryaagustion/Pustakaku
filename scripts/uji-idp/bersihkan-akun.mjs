// Bersihkan akun uji hasil uji login eksternal.
//
//   node --env-file=.env.local scripts/uji-idp/bersihkan-akun.mjs <email>
//
// Menghapus: baris log_aktivitas milik akun, baris profiles (bila ada), lalu
// akun Supabase Auth. Aman dijalankan berulang — akun yang tidak ditemukan
// dilaporkan, bukan dianggap gagal.
//
// Membutuhkan NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.

import { createClient } from "@supabase/supabase-js";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!email) {
  console.error("Pakai: node --env-file=.env.local scripts/uji-idp/bersihkan-akun.mjs <email>");
  process.exit(2);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const kunci = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
if (!url || !kunci) {
  console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum tersedia.");
  process.exit(2);
}

const admin = createClient(url, kunci, { auth: { persistSession: false } });

/** Cari akun berdasarkan email (listUsers dipaginasi). */
async function cariAkun() {
  for (let halaman = 1; halaman <= 50; halaman += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page: halaman, perPage: 200 });
    if (error) throw new Error(`listUsers gagal: ${error.message}`);
    const ketemu = data.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (ketemu) return ketemu;
    if (data.users.length < 200) return null;
  }
  return null;
}

const akun = await cariAkun();
if (!akun) {
  console.log(`[bersih] Tidak ada akun ${email} — tidak ada yang dihapus.`);
  process.exit(0);
}

const { error: errLog } = await admin.from("log_aktivitas").delete().eq("aktor_id", akun.id);
if (errLog) throw new Error(`hapus log_aktivitas gagal: ${errLog.message}`);

const { error: errProfil } = await admin.from("profiles").delete().eq("id", akun.id);
if (errProfil) throw new Error(`hapus profiles gagal: ${errProfil.message}`);

const { error: errHapus } = await admin.auth.admin.deleteUser(akun.id);
if (errHapus) throw new Error(`hapus akun gagal: ${errHapus.message}`);

console.log(`[bersih] Akun uji ${email} (${akun.id}) beserta profil & log-nya dihapus.`);
