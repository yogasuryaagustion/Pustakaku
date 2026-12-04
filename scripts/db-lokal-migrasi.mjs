#!/usr/bin/env node
// Menjalankan seluruh migrasi supabase/migrations/ ke Postgres lokal
// (docker-compose.yml) tanpa perlu menyalin loop bash.
//
//   npm run db:lokal:migrasi             # nyalakan container, tunggu sehat, migrasi
//   npm run db:lokal:migrasi -- --bersih # hapus volume dulu, lalu mulai dari nol
//
// Perilaku:
//   - container dinyalakan lewat `docker compose up -d` bila belum jalan;
//   - skrip menunggu healthcheck container, bukan sekadar port terbuka;
//   - berkas migrasi dikirim APA ADANYA ke psql lewat stdin, urut nama;
//   - berhenti pada galat pertama (psql dijalankan dengan ON_ERROR_STOP=1);
//   - ringkasan jumlah berhasil/gagal dan durasi dicetak di akhir.
//
// Isi berkas migrasi tidak diubah sama sekali.

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AKAR = dirname(dirname(fileURLToPath(import.meta.url)));
const FOLDER_MIGRASI = join(AKAR, "supabase", "migrations");
const SERVICE = "db";
const BATAS_TUNGGU_MS = 120_000;

const argumen = new Set(process.argv.slice(2));
const modeBersih = argumen.has("--bersih") || argumen.has("--reset");

/** Menjalankan docker dan mengembalikan stdout. */
function docker(args, { bawaan = "", abaikanGalat = false } = {}) {
  try {
    return execFileSync("docker", args, {
      cwd: AKAR,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (galat) {
    if (abaikanGalat) return bawaan;
    const pesan = galat.stderr?.toString().trim() || galat.message;
    throw new Error(`docker ${args.join(" ")} gagal:\n${pesan}`);
  }
}

function tidur(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function idContainer() {
  return docker(["compose", "ps", "-q", SERVICE], { abaikanGalat: true }).trim();
}

function statusSehat(id) {
  return docker(
    ["inspect", "--format", "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}", id],
    { abaikanGalat: true },
  ).trim();
}

function cekDocker() {
  try {
    execFileSync("docker", ["--version"], { stdio: "ignore" });
  } catch {
    console.error("[x] docker tidak ditemukan di PATH.");
    console.error("    Pastikan Docker Desktop terpasang lebih dulu.");
    process.exit(1);
  }

  // Engine sering dimatikan untuk menghemat RAM; beri pesan jelas, bukan galat pipe.
  try {
    execFileSync("docker", ["info"], { stdio: "ignore" });
  } catch {
    console.error("[x] engine Docker belum menyala.");
    console.error("    Jalankan `docker desktop start`, tunggu ikon tray stabil, lalu ulangi.");
    process.exit(1);
  }
}

function tungguSehat() {
  const mulai = Date.now();
  let terakhir = "";

  while (Date.now() - mulai < BATAS_TUNGGU_MS) {
    const id = idContainer();
    if (id) {
      terakhir = statusSehat(id);
      if (terakhir === "healthy") return id;
      if (terakhir === "unhealthy") {
        throw new Error(
          "container berstatus unhealthy. Periksa: docker compose logs db",
        );
      }
    }
    process.stdout.write(".");
    tidur(2_000);
  }

  throw new Error(
    `container belum sehat setelah ${BATAS_TUNGGU_MS / 1000} detik (status terakhir: ${terakhir || "tidak ada"}).\n` +
      "Periksa: docker compose logs db",
  );
}

/** Nilai POSTGRES_USER/POSTGRES_DB yang benar-benar dipakai container. */
function kredensialContainer(id) {
  const ambil = (nama) =>
    docker(["exec", id, "printenv", nama], { abaikanGalat: true }).trim();
  return {
    pengguna: ambil("POSTGRES_USER") || "postgres",
    basisdata: ambil("POSTGRES_DB") || "pustakaku",
  };
}

function daftarMigrasi() {
  return readdirSync(FOLDER_MIGRASI)
    .filter((nama) => nama.toLowerCase().endsWith(".sql"))
    .sort();
}

function main() {
  cekDocker();
  const mulai = Date.now();

  if (modeBersih) {
    console.log("[..] menghapus container dan volume (--bersih)");
    docker(["compose", "down", "-v"], { abaikanGalat: true });
  }

  console.log("[..] menyalakan container Postgres lokal");
  execFileSync("docker", ["compose", "up", "-d"], { cwd: AKAR, stdio: "inherit" });

  process.stdout.write("[..] menunggu container sehat ");
  const id = tungguSehat();
  console.log(`\n[ok] container sehat (${id.slice(0, 12)})`);

  const { pengguna, basisdata } = kredensialContainer(id);
  const migrasi = daftarMigrasi();

  if (migrasi.length === 0) {
    console.error(`[x] tidak ada berkas .sql di ${FOLDER_MIGRASI}`);
    process.exit(1);
  }

  console.log(`[..] ${migrasi.length} migrasi, urut nama, berhenti pada galat pertama`);
  console.log(`[..] psql sebagai ${pengguna} pada basis data ${basisdata}\n`);

  const lebarNomor = String(migrasi.length).length;
  let berhasil = 0;

  for (let i = 0; i < migrasi.length; i += 1) {
    const nama = migrasi[i];
    const nomor = String(i + 1).padStart(lebarNomor, " ");
    const isi = readFileSync(join(FOLDER_MIGRASI, nama));

    try {
      execFileSync(
        "docker",
        [
          "exec", "-i", id,
          "psql", "-U", pengguna, "-d", basisdata,
          "-v", "ON_ERROR_STOP=1", "-q", "-f", "-",
        ],
        { cwd: AKAR, input: isi, stdio: ["pipe", "pipe", "pipe"] },
      );
      berhasil += 1;
      console.log(`  ${nomor}/${migrasi.length} ${nama}  ok`);
    } catch (galat) {
      const keluaran = (galat.stderr?.toString() || galat.message).trim();
      console.log(`  ${nomor}/${migrasi.length} ${nama}  GALAT`);
      console.error(`\n[x] berhenti di ${nama}`);
      console.error(keluaran);
      console.error(
        `\n    ${berhasil} dari ${migrasi.length} migrasi berhasil sebelum galat ini.` +
          "\n    Bila galatnya 'already exists', volume sudah termigrasi:" +
          "\n    jalankan ulang dengan --bersih untuk mulai dari nol.",
      );
      process.exit(1);
    }
  }

  const detik = ((Date.now() - mulai) / 1000).toFixed(1);
  console.log(`\n[ok] ${berhasil}/${migrasi.length} migrasi selesai dalam ${detik} detik`);
  console.log("     Matikan bila tidak dipakai: docker compose down");
}

main();
