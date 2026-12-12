// Adapter data akademik generik lewat HTTP.
//
// Dipakai bila sekolah sudah punya API data siswa sendiri (bukan OnCard).
// Kontraknya sama dengan adapter OnCard, jadi route sinkronisasi, RPC, dan
// halaman tidak perlu tahu vendor mana yang aktif — cukup setel
// AKADEMIK_PENYEDIA=http dan isi AKADEMIK_BASE_URL.
//
// Bentuk respons yang diterima sengaja toleran: array polos, atau dibungkus
// { data | siswa | students | anggota }. Nama field juga menerima variasi
// umum (nis/nomor_induk, nama/name, kelas/rombel, uid_kartu/card_uid).
// Bila API sekolah memakai nama lain, ubah pemetaan di `keSiswa`.

import {
  GalatAkademik,
  type HasilTarikAkademik,
  type OpsiTarikAkademik,
  type PenyediaAkademik,
  type SiswaAkademik,
} from "./tipe";

interface KonfigurasiHttp {
  /** Tanpa garis miring di ujung. */
  baseUrl: string;
  endpoint: string;
  kunci: string | null;
  headerKunci: string;
  prefiksKunci: string;
  batasHalaman: number;
  maksHalaman: number;
  timeoutMs: number;
}

function konfigurasiHttp(): KonfigurasiHttp {
  const headerKunci =
    (process.env.AKADEMIK_KEY_HEADER ?? "Authorization").trim() || "Authorization";
  const prefiksBawaan = headerKunci.toLowerCase() === "authorization" ? "Bearer " : "";
  const prefiksEnv = (process.env.AKADEMIK_KEY_PREFIX ?? "").trim();
  const endpoint = (process.env.AKADEMIK_ENDPOINT ?? "/siswa").trim() || "/siswa";

  return {
    baseUrl: (process.env.AKADEMIK_BASE_URL ?? "").trim().replace(/\/+$/, ""),
    endpoint: endpoint.startsWith("/") ? endpoint : `/${endpoint}`,
    kunci: (process.env.AKADEMIK_API_KEY ?? "").trim() || null,
    headerKunci,
    prefiksKunci: prefiksEnv
      ? prefiksEnv.endsWith(" ")
        ? prefiksEnv
        : `${prefiksEnv} `
      : prefiksBawaan,
    batasHalaman: 100,
    maksHalaman: 20,
    timeoutMs: 8000,
  };
}

function teks(nilai: unknown): string {
  return typeof nilai === "string" ? nilai.trim() : "";
}

/** Status/aktif dari berbagai bentuk umum. Nonaktif harus eksplisit. */
function aktifDari(nilai: Record<string, unknown>): boolean {
  if (nilai.aktif === false || nilai.aktif === "false" || nilai.aktif === 0) return false;
  const status = teks(nilai.status ?? nilai.status_siswa ?? nilai.statusSiswa).toLowerCase();
  return !["nonaktif", "tidak aktif", "inactive", "lulus", "keluar", "pindah"].includes(status);
}

/** Satu baris API sekolah → SiswaAkademik (kontrak netral). */
function keSiswa(mentah: Record<string, unknown>): SiswaAkademik | null {
  const nis = teks(mentah.nis) || teks(mentah.nomor_induk) || teks(mentah.nomorInduk);
  const nama = teks(mentah.nama) || teks(mentah.name) || teks(mentah.nama_siswa);
  if (!nama) return null;

  // ID pemetaan: utamakan ID milik sistem sumber; NIS dipakai bila tidak ada.
  // ID ini yang menjadi kunci tabel pemetaan, jadi harus stabil antar-tarikan.
  const id =
    teks(mentah.id) ||
    teks(mentah.siswa_id) ||
    teks(mentah.student_id) ||
    teks(mentah.nomor_induk) ||
    nis;
  if (!id) return null;

  return {
    id,
    nis,
    nama,
    email: teks(mentah.email) || null,
    telepon: teks(mentah.telepon) || teks(mentah.phone) || teks(mentah.no_hp) || null,
    alamat: teks(mentah.alamat) || teks(mentah.address) || null,
    kelas: teks(mentah.kelas) || teks(mentah.rombel) || teks(mentah.class) || null,
    jenis: teks(mentah.jenis) || teks(mentah.peran) || teks(mentah.jabatan) || null,
    foto: teks(mentah.foto) || teks(mentah.foto_url) || teks(mentah.photo) || null,
    uidKartu:
      teks(mentah.uid_kartu) ||
      teks(mentah.uidKartu) ||
      teks(mentah.card_uid) ||
      teks(mentah.rfid) ||
      null,
    aktif: aktifDari(mentah),
    diperbaruiPada:
      teks(mentah.diperbarui_pada) ||
      teks(mentah.updated_at) ||
      teks(mentah.diubah_pada) ||
      null,
  };
}

/** Array siswa dari respons: array polos atau dibungkus kunci umum. */
function bacaHalaman(json: unknown): { siswa: SiswaAkademik[]; adaLagi: boolean } {
  const bungkus = (json ?? {}) as Record<string, unknown>;
  const kandidat = Array.isArray(json)
    ? json
    : Array.isArray(bungkus.data)
      ? bungkus.data
      : Array.isArray(bungkus.siswa)
        ? bungkus.siswa
        : Array.isArray(bungkus.students)
          ? bungkus.students
          : Array.isArray(bungkus.anggota)
            ? bungkus.anggota
            : [];

  const siswa = kandidat
    .filter((b): b is Record<string, unknown> => Boolean(b) && typeof b === "object")
    .map(keSiswa)
    .filter((b): b is SiswaAkademik => b !== null);

  const meta = (bungkus.meta ?? {}) as Record<string, unknown>;
  const adaLagiEksplisit =
    meta.has_more === true ||
    meta.hasMore === true ||
    (meta.next !== undefined && meta.next !== null);

  return { siswa, adaLagi: adaLagiEksplisit };
}

async function mintaJson(url: string, k: KonfigurasiHttp): Promise<unknown> {
  const percobaanMaks = 3;
  let galatTerakhir: Error = new GalatAkademik("Gagal menghubungi API data akademik.");

  for (let percobaan = 1; percobaan <= percobaanMaks; percobaan++) {
    const pembatal = new AbortController();
    const jam = setTimeout(() => pembatal.abort(), k.timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          ...(k.kunci
            ? { [k.headerKunci]: `${k.prefiksKunci}${k.kunci}` }
            : {}),
        },
        signal: pembatal.signal,
        cache: "no-store",
      });

      if (res.ok) return (await res.json()) as unknown;

      if (res.status !== 429 && res.status < 500) {
        throw new GalatAkademik(
          `API data akademik menolak permintaan (${res.status}). Periksa AKADEMIK_API_KEY dan izin aplikasi.`,
          res.status,
        );
      }
      galatTerakhir = new GalatAkademik(`API data akademik membalas ${res.status}.`, 502);
    } catch (e) {
      if (e instanceof GalatAkademik && e.status < 500 && e.status !== 429) throw e;
      galatTerakhir =
        e instanceof Error ? e : new GalatAkademik("Galat jaringan tidak dikenal.");
    } finally {
      clearTimeout(jam);
    }

    if (percobaan < percobaanMaks) {
      await new Promise((selesai) => setTimeout(selesai, 250 * 2 ** (percobaan - 1)));
    }
  }

  throw galatTerakhir;
}

export const penyediaHttp: PenyediaAkademik = {
  nama: "http",

  konfigurasi() {
    const k = konfigurasiHttp();
    return {
      penyedia: "http",
      mock: false,
      baseUrl: k.baseUrl || null,
      punyaKunci: Boolean(k.kunci),
      batasHalaman: k.batasHalaman,
      maksHalaman: k.maksHalaman,
      siap: Boolean(k.baseUrl),
    };
  },

  async tarik(opsi: OpsiTarikAkademik = {}): Promise<HasilTarikAkademik> {
    const k = konfigurasiHttp();
    if (!k.baseUrl) {
      throw new GalatAkademik(
        "Integrasi data akademik (HTTP) belum dikonfigurasi: isi AKADEMIK_BASE_URL " +
          "dan AKADEMIK_API_KEY, lalu setel AKADEMIK_PENYEDIA=http.",
        503,
      );
    }

    const batasHalaman = Math.min(opsi.maksHalaman ?? k.maksHalaman, k.maksHalaman);
    const kumpulan: SiswaAkademik[] = [];
    const catatan: string[] = [];
    let halaman = 0;

    for (let page = 1; page <= batasHalaman; page++) {
      const url = new URL(`${k.baseUrl}${k.endpoint}`);
      url.searchParams.set("page", String(page));
      url.searchParams.set("limit", String(k.batasHalaman));
      if (opsi.updatedSince) url.searchParams.set("updated_since", opsi.updatedSince);

      const hasil = bacaHalaman(await mintaJson(url.toString(), k));
      kumpulan.push(...hasil.siswa);
      halaman = page;

      // Tanpa flag meta, halaman yang tidak penuh dianggap halaman terakhir.
      if (!hasil.adaLagi && hasil.siswa.length < k.batasHalaman) break;
      if (page === batasHalaman) {
        catatan.push(
          `Berhenti di batas ${batasHalaman} halaman — jalankan ulang dengan updated_since untuk sisanya.`,
        );
      }
    }

    catatan.push(
      "Sumber: API data akademik (AKADEMIK_PENYEDIA=http). Field yang tidak dikirim API tidak menimpa data lokal.",
    );

    return { siswa: kumpulan, sumber: "http", halaman, catatan };
  },
};
