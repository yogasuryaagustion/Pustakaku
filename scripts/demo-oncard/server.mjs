#!/usr/bin/env node
// Server tiruan OnCard untuk demo /admin/integrasi.
//
// Berbeda dari ONCARD_MOCK=1 (data di memori, route selalu pratinjau), server
// ini berbicara lewat HTTP seperti vendor sungguhan sehingga route berjalan di
// mode normal dan tombol "Tulis ke database" benar-benar menulis pemetaan.
//
// Pakai:
//   node scripts/demo-oncard/seed.mjs          # siapkan anggota demo
//   node scripts/demo-oncard/server.mjs        # jalankan server tiruan (:4020)
//
//   # .env.local
//   ONCARD_BASE_URL=http://localhost:4020
//   ONCARD_API_KEY=demo-123        (opsional; harus sama dengan DEMO_ONCARD_KEY)
//   ONCARD_MOCK=                   (kosongkan agar mode HTTP)
//
// Lalu restart `npm run dev`, buka /admin/integrasi → Pratinjau → Tulis.

import { createServer } from "node:http";
import { DEMO_ONCARD } from "./data.mjs";

const PORT = Number(process.env.DEMO_ONCARD_PORT ?? 4020);
const KUNCI = (process.env.DEMO_ONCARD_KEY ?? "").trim();
const SEKARANG = new Date().toISOString();

function kirim(res, status, isi) {
  const badan = JSON.stringify(isi);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(badan),
  });
  res.end(badan);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  console.log(`${req.method} ${url.pathname}${url.search}`);

  if (url.pathname === "/health") {
    return kirim(res, 200, { ok: true, jumlah: DEMO_ONCARD.length, waktu: SEKARANG });
  }

  if (url.pathname !== "/v1/members") {
    return kirim(res, 404, { pesan: "Endpoint tidak ada di server demo." });
  }

  if (KUNCI) {
    const header = req.headers.authorization ?? "";
    if (header !== `Bearer ${KUNCI}`) {
      return kirim(res, 401, { pesan: "Kunci API salah." });
    }
  }

  const halaman = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const batas = Math.max(1, Math.min(500, Number(url.searchParams.get("limit") ?? 100) || 100));
  const sejak = url.searchParams.get("updated_since");

  // Baris tanpa updated_at dianggap berubah (sama seperti banyak API nyata).
  const tersaring = sejak
    ? DEMO_ONCARD.filter((d) => !d.diperbarui_pada || d.diperbarui_pada >= sejak)
    : DEMO_ONCARD;

  const mulai = (halaman - 1) * batas;
  const potong = tersaring.slice(mulai, mulai + batas);

  return kirim(res, 200, {
    data: potong,
    meta: {
      total: tersaring.length,
      has_more: mulai + potong.length < tersaring.length,
      page: halaman,
    },
  });
});

server.listen(PORT, () => {
  console.log(`Server demo OnCard berjalan di http://localhost:${PORT}`);
  console.log(`  GET /health`);
  console.log(`  GET /v1/members?page=1&limit=100${KUNCI ? " (butuh Bearer)" : ""}`);
  console.log("");
  console.log("Isi .env.local:");
  console.log(`  ONCARD_BASE_URL=http://localhost:${PORT}`);
  console.log(`  ONCARD_API_KEY=${KUNCI || "demo-123"}`);
  console.log("  ONCARD_MOCK=");
  console.log("");
  console.log("Hentikan dengan Ctrl+C.");
});
