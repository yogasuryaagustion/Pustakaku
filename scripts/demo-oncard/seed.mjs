#!/usr/bin/env node
// Seed / reset anggota demo untuk integrasi OnCard.
//
// Memakai Supabase REST dengan SUPABASE_SERVICE_ROLE_KEY dari .env.local, jadi
// tidak butuh psql maupun password database. Skrip ini TIDAK menyentuh skema:
// tabel anggota_oncard tetap harus dibuat lewat migrasi 202611130001.
//
// Pakai:
//   node scripts/demo-oncard/seed.mjs              # buat/segarkan anggota demo
//   node scripts/demo-oncard/seed.mjs --reset      # hapus anggota demo saja
//   node scripts/demo-oncard/seed.mjs --ulang      # reset lalu seed lagi
//
// Penghapusan anggota otomatis menghapus baris anggota_oncard miliknya
// (foreign key on delete cascade), jadi demo bisa diulang dari nol tanpa
// menyentuh data perpustakaan lain. Peminjaman memakai on delete restrict,
// jadi pinjaman demo ditutup lebih dulu: salinan dikembalikan ke status
// tersedia, lalu baris peminjaman demo dihapus.
//
// Catatan: identitas anggota demo yang disalin OnCard (nama, telepon, alamat,
// jenis, aktif) ikut berubah setelah sinkronisasi; `--ulang` mengembalikannya
// ke nilai awal di data.mjs.

import { existsSync, readFileSync } from "node:fs";
import { DEMO_ANGGOTA, DEMO_ONCARD } from "./data.mjs";

const argumen = new Set(process.argv.slice(2));
const resetSaja = argumen.has("--reset");
const resetDulu = argumen.has("--ulang");
const bantuan = argumen.has("--help") || argumen.has("-h");

function bacaEnv() {
  const env = {};
  const jalur = new URL("../../.env.local", import.meta.url);
  if (!existsSync(jalur)) return env;

  for (const baris of readFileSync(jalur, "utf8").split(/\r?\n/)) {
    const cocok = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(baris);
    if (!cocok) continue;
    let nilai = cocok[2].trim();
    if (
      (nilai.startsWith('"') && nilai.endsWith('"')) ||
      (nilai.startsWith("'") && nilai.endsWith("'"))
    ) {
      nilai = nilai.slice(1, -1);
    }
    env[cocok[1]] = nilai;
  }
  return env;
}

if (bantuan) {
  console.log(`Seed anggota demo integrasi OnCard.

  node scripts/demo-oncard/seed.mjs            seed / segarkan anggota demo
  node scripts/demo-oncard/seed.mjs --reset    hapus anggota demo
  node scripts/demo-oncard/seed.mjs --ulang    reset lalu seed lagi

Butuh NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di .env.local.`);
  process.exit(0);
}

const env = { ...bacaEnv(), ...process.env };
const base = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const kunci = (env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

if (!base || !kunci) {
  console.error(
    "NEXT_PUBLIC_SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY tidak ditemukan di .env.local.",
  );
  process.exit(1);
}

const headers = {
  apikey: kunci,
  Authorization: `Bearer ${kunci}`,
  "Content-Type": "application/json",
};

async function panggil(jalur, opsi = {}) {
  const res = await fetch(`${base}${jalur}`, { ...opsi, headers: { ...headers, ...(opsi.headers ?? {}) } });
  const teks = await res.text();
  if (!res.ok) {
    throw new Error(`${opsi.method ?? "GET"} ${jalur} → HTTP ${res.status}: ${teks.slice(0, 300)}`);
  }
  return teks ? JSON.parse(teks) : null;
}

const ids = DEMO_ANGGOTA.map((a) => a.id);

/**
 * Anggota yang dibuat OTOMATIS dari data demo (mis. Budi) tidak punya ID
 * tetap di data.mjs, jadi ditemukan lewat pemetaan OnCard-nya. Tabel pemetaan
 * hanya ada setelah migrasi; sebelum itu daftar ini kosong.
 */
async function idsDariPemetaan() {
  try {
    const oncardIds = DEMO_ONCARD.map((o) => o.id);
    const baris = await panggil(
      `/rest/v1/anggota_oncard?select=anggota_id&oncard_id=in.(${oncardIds.join(",")})`,
    );
    return (baris ?? []).map((b) => b.anggota_id).filter(Boolean);
  } catch {
    // PGRST205/404: migrasi anggota_oncard belum dijalankan.
    return [];
  }
}

async function reset() {
  const idTarget = [...new Set([...ids, ...(await idsDariPemetaan())])];

  // Peminjaman demo harus dibersihkan sebelum anggotanya: foreign key
  // peminjaman.anggota_id memakai ON DELETE RESTRICT.
  const pinjaman = await panggil(
    `/rest/v1/peminjaman?select=id,kode_pinjam,eksemplar_id&anggota_id=in.(${idTarget.join(",")})`,
  );

  const salinan = (pinjaman ?? []).map((p) => p.eksemplar_id).filter(Boolean);
  if (salinan.length > 0) {
    // Kembalikan salinan yang masih berstatus dipinjam agar bisa dipakai lagi
    // (stok buku menghitung seluruh salinan, jadi tidak perlu diubah).
    await panggil(
      `/rest/v1/eksemplar_buku?id=in.(${salinan.join(",")})&status=eq.dipinjam`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "tersedia" }),
      },
    );
  }

  if ((pinjaman ?? []).length > 0) {
    await panggil(`/rest/v1/peminjaman?anggota_id=in.(${idTarget.join(",")})`, {
      method: "DELETE",
    });
  }
  console.log(`- ${(pinjaman ?? []).length} peminjaman demo dibatalkan, ${salinan.length} salinan dikembalikan.`);

  await panggil(`/rest/v1/anggota?id=in.(${idTarget.join(",")})`, { method: "DELETE" });
  const tambahan = idTarget.length - ids.length;
  console.log(
    `- ${idTarget.length} anggota demo dihapus (${tambahan} hasil pembuatan otomatis); pemetaan OnCard ikut terhapus lewat cascade.`,
  );
}

async function seed() {
  // Semua kolom (termasuk telepon/alamat kosong) ikut dikirim agar seed
  // mengembalikan nilai awal setelah sinkronisasi pernah mengisinya.
  await panggil("/rest/v1/anggota?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(DEMO_ANGGOTA),
  });

  console.log(`- ${DEMO_ANGGOTA.length} anggota demo siap:`);
  for (const a of DEMO_ANGGOTA) console.log(`  ${a.nomor_anggota}  ${a.email}  (${a.nama})`);
}

try {
  if (resetSaja || resetDulu) await reset();
  if (!resetSaja) await seed();

  console.log("");
  console.log("Langkah demo:");
  console.log("  1. Pastikan migrasi 202611130001_anggota_oncard.sql sudah dijalankan.");
  console.log("  2. node scripts/demo-oncard/server.mjs");
  console.log("  3. .env.local → ONCARD_BASE_URL=http://localhost:4020, ONCARD_API_KEY=demo-123, ONCARD_MOCK=");
  console.log("  4. restart `npm run dev`, buka /admin/integrasi, lalu Pratinjau → Tulis.");
  console.log("  5. Ulangi dari nol: node scripts/demo-oncard/seed.mjs --ulang");
} catch (e) {
  console.error(`Gagal: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
