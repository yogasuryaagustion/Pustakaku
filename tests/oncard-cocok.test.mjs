// Uji aturan pencocokan OnCard → anggota lokal dan aturan penyalinan identitas.
//
// Yang dijaga di sini adalah keputusan yang sulit terlihat dari UI:
//   - kunci pencocokan berurutan: ID OnCard → NIS → email → anggota baru;
//   - NIS/email yang sudah dipakai kartu lain tidak boleh memindahkan pemetaan;
//   - `jenis` hanya disalin bila OnCard menyebutnya;
//   - `aktif` hanya untuk pengaktifan, bukan penonaktifan.
//
// Jalankan: npm test

import { test } from "node:test";
import assert from "node:assert/strict";

import { cocokkanAnggota, fieldIdentitasDisalin } from "../src/lib/oncard/cocok.ts";

/** Baris anggota lokal dengan nilai bawaan yang wajar. */
function anggota(ubah = {}) {
  return {
    id: "a1",
    nomor_anggota: "AGT-0001",
    nama: "Aisyah Nur",
    email: "aisyah@contoh.sch.id",
    telepon: "081200000001",
    alamat: "Jl. Sekolah 1",
    jenis: "Pelajar",
    aktif: true,
    foto: null,
    updated_at: "2026-01-01T00:00:00Z",
    ...ubah,
  };
}

/** Baris tabel anggota_oncard. */
function pemetaan(ubah = {}) {
  return {
    oncard_id: "OC-1",
    anggota_id: "a1",
    nis: "1001",
    uid_kartu: "RF-1",
    aktif: true,
    ...ubah,
  };
}

/** Satu baris dari API OnCard. */
function oncard(ubah = {}) {
  return {
    id: "OC-1",
    nis: "1001",
    nama: "Aisyah Nur",
    email: "aisyah@contoh.sch.id",
    telepon: "081200000001",
    alamat: "Jl. Sekolah 1",
    kelas: "X",
    jenis: "Pelajar",
    aktif: true,
    ...ubah,
  };
}

/** Parameter resolver; semua peta kosong kecuali yang diisi uji. */
function parameter(ubah = {}) {
  return {
    oncardId: "OC-1",
    nis: "1001",
    email: "aisyah@contoh.sch.id",
    lokal: new Map(),
    petaOncard: new Map(),
    petaNis: new Map(),
    petaAnggota: new Map(),
    indeksEmail: new Map(),
    ...ubah,
  };
}

// ---- Urutan pencocokan -------------------------------------------------------

test("ID OnCard menang walau NIS dan email menunjuk anggota lain", () => {
  const a1 = anggota();
  const a2 = anggota({ id: "a2", nomor_anggota: "AGT-0002", email: "lain@contoh.sch.id" });

  const hasil = cocokkanAnggota(
    parameter({
      lokal: new Map([[a1.id, a1], [a2.id, a2]]),
      petaOncard: new Map([["OC-1", pemetaan({ anggota_id: a1.id })]]),
      petaNis: new Map([["1001", pemetaan({ oncard_id: "OC-9", anggota_id: a2.id })]]),
      indeksEmail: new Map([[a2.email, a2]]),
    }),
  );

  assert.equal(hasil.jenis, "pemetaan");
  assert.equal(hasil.anggota.id, "a1");
});

test("pemetaan ID OnCard yang anggotanya sudah dihapus dilaporkan hilang", () => {
  const a2 = anggota({ id: "a2" });

  const hasil = cocokkanAnggota(
    parameter({
      lokal: new Map([[a2.id, a2]]),
      petaOncard: new Map([["OC-1", pemetaan({ anggota_id: "sudah-dihapus" })]]),
      indeksEmail: new Map([[a2.email, a2]]),
    }),
  );

  // Email yang cocok tidak boleh dipakai sebagai penyelamat: petugas harus
  // memilih pengganti agar tidak ada dua arti untuk satu ID OnCard.
  assert.equal(hasil.jenis, "pemetaan-hilang");
});

test("NIS yang sudah terhubung kartu lain menjadi bentrok, bukan pindah pemetaan", () => {
  const a2 = anggota({ id: "a2" });
  const a3 = anggota({ id: "a3" });

  const hasil = cocokkanAnggota(
    parameter({
      lokal: new Map([[a2.id, a2], [a3.id, a3]]),
      petaNis: new Map([["1001", pemetaan({ oncard_id: "OC-9", anggota_id: a2.id })]]),
      indeksEmail: new Map([[a3.email, a3]]),
    }),
  );

  assert.equal(hasil.jenis, "nis-bentrok");
  assert.equal(hasil.pemetaan.oncard_id, "OC-9");
  assert.equal(hasil.anggota.id, "a2");
});

test("NIS yang terhubung ke anggota terhapus tetap bentrok tanpa anggota", () => {
  const hasil = cocokkanAnggota(
    parameter({
      petaNis: new Map([["1001", pemetaan({ oncard_id: "OC-9", anggota_id: "hilang" })]]),
    }),
  );

  assert.equal(hasil.jenis, "nis-bentrok");
  assert.equal(hasil.anggota, undefined);
});

test("email dipakai hanya saat ID OnCard dan NIS tidak cocok", () => {
  const a2 = anggota({ id: "a2", nomor_anggota: "AGT-0002" });

  const hasil = cocokkanAnggota(
    parameter({
      lokal: new Map([[a2.id, a2]]),
      indeksEmail: new Map([[a2.email, a2]]),
    }),
  );

  assert.equal(hasil.jenis, "email");
  assert.equal(hasil.anggota.id, "a2");
});

test("email anggota yang sudah memakai kartu lain menjadi bentrok", () => {
  const a2 = anggota({ id: "a2" });

  const hasil = cocokkanAnggota(
    parameter({
      lokal: new Map([[a2.id, a2]]),
      petaAnggota: new Map([[a2.id, pemetaan({ oncard_id: "OC-9", anggota_id: a2.id })]]),
      indeksEmail: new Map([[a2.email, a2]]),
    }),
  );

  assert.equal(hasil.jenis, "email-bentrok");
  assert.equal(hasil.pemetaan.oncard_id, "OC-9");
  assert.equal(hasil.anggota.id, "a2");
});

test("pemetaan email yang menunjuk kartu ini tetap dianggap cocok", () => {
  const a2 = anggota({ id: "a2" });

  const hasil = cocokkanAnggota(
    parameter({
      lokal: new Map([[a2.id, a2]]),
      petaAnggota: new Map([[a2.id, pemetaan({ oncard_id: "OC-1", anggota_id: a2.id })]]),
      indeksEmail: new Map([[a2.email, a2]]),
    }),
  );

  assert.equal(hasil.jenis, "email");
});

test("tanpa kunci yang cocok hasilnya anggota baru", () => {
  assert.equal(cocokkanAnggota(parameter()).jenis, "baru");
});

test("email kosong tidak mencari indeks email", () => {
  const a2 = anggota({ id: "a2", email: "" });

  const hasil = cocokkanAnggota(
    parameter({
      email: "",
      indeksEmail: new Map([["", a2]]),
    }),
  );

  assert.equal(hasil.jenis, "baru");
});

// ---- Field identitas yang disalin ------------------------------------------

test("nama, telepon, dan alamat disalin; email dan nomor anggota tidak", () => {
  const lokal = anggota({ nama: "Nama Lama", telepon: "0800", alamat: "Alamat lama" });
  const ubah = fieldIdentitasDisalin(
    lokal,
    oncard({ nama: "Nama Baru", telepon: "0899", alamat: "Alamat baru", email: "baru@contoh.sch.id" }),
  );

  assert.deepEqual(ubah, ["nama", "telepon", "alamat"]);
  assert.ok(!ubah.includes("email"));
  assert.ok(!ubah.includes("nomor_anggota"));
});

test("perbedaan hanya spasi tidak dianggap perubahan", () => {
  const lokal = anggota({ nama: "Aisyah Nur" });
  const ubah = fieldIdentitasDisalin(lokal, oncard({ nama: "  Aisyah   Nur  " }));

  assert.deepEqual(ubah, []);
});

test("jenis tidak disalin bila OnCard tidak menyebutnya", () => {
  const lokal = anggota({ jenis: "Staf" });

  for (const jenis of [null, undefined, "", "   "]) {
    const ubah = fieldIdentitasDisalin(lokal, oncard({ jenis }));
    assert.ok(!ubah.includes("jenis"), `jenis ${JSON.stringify(jenis)} tidak boleh disalin`);
  }
});

test("jenis disalin bila OnCard menyebut dan hasil pemetaannya berbeda", () => {
  const lokal = anggota({ jenis: "Pelajar" });
  const ubah = fieldIdentitasDisalin(lokal, oncard({ jenis: "Guru" }));

  // "Guru" dipetakan ke "Staf", jadi perbedaannya nyata.
  assert.ok(ubah.includes("jenis"));
});

test("jenis yang sama setelah pemetaan tidak dianggap perubahan", () => {
  const lokal = anggota({ jenis: "Pelajar" });
  const ubah = fieldIdentitasDisalin(lokal, oncard({ jenis: "Siswa", kelas: "X" }));

  assert.deepEqual(ubah, []);
});

test("aktif hanya disalin saat vendor mengaktifkan anggota", () => {
  const nonaktif = anggota({ aktif: false });
  const aktif = anggota({ aktif: true });

  assert.ok(fieldIdentitasDisalin(nonaktif, oncard({ aktif: true })).includes("aktif"));

  // Penonaktifan dari vendor sengaja tidak disalin agar tidak memblokir
  // peminjaman hanya karena data sekolah belum diperbarui.
  assert.ok(!fieldIdentitasDisalin(aktif, oncard({ aktif: false })).includes("aktif"));
  assert.deepEqual(fieldIdentitasDisalin(aktif, oncard({ aktif: true })), []);
});

test("kombinasi perubahan mengembalikan semua field yang relevan", () => {
  const lokal = anggota({
    nama: "Nama Lama",
    alamat: "Alamat lama",
    jenis: "Pelajar",
    aktif: false,
  });
  const ubah = fieldIdentitasDisalin(
    lokal,
    oncard({ nama: "Nama Baru", alamat: "Alamat baru", jenis: "Guru", aktif: true }),
  );

  assert.deepEqual(ubah, ["nama", "alamat", "jenis", "aktif"]);
});
