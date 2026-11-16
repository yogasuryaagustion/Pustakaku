// Aturan pencocokan anggota OnCard → anggota lokal, plus field identitas yang
// boleh disalin. Dipisah dari route supaya bisa diuji tanpa Supabase.
//
// Urutan pencocokan bersifat mengikat:
//   1. ID OnCard yang sudah punya pemetaan (kunci utama lintas sistem)
//   2. NIS yang sudah dipetakan → dianggap bentrok, bukan pindah pemetaan
//   3. Email anggota yang belum punya pemetaan (cadangan)
//   4. Tidak ada kunci yang cocok → anggota baru
//
// Route hanya menerjemahkan hasil ini menjadi status tampilan; mengubah urutan
// di sini berarti mengubah siapa yang dicocokkan lebih dulu.

// Ekstensi .ts eksplisit supaya berkas ini bisa diimpor langsung oleh
// `node --test` (type stripping tidak menebak ekstensi).
import {
  bandingkan,
  normalisasiTeks,
  type AnggotaDibandingkan,
} from "./peta.ts";
import type { AnggotaOnCard } from "./tipe";

/** Kolom anggota yang dibutuhkan pencocokan & penyalinan identitas. */
export interface AnggotaLokalOnCard {
  id: string;
  nomor_anggota: string;
  nama: string;
  email: string;
  telepon: string;
  alamat: string;
  jenis: string;
  aktif: boolean;
  foto: string | null;
  updated_at: string;
}

/** Satu baris tabel anggota_oncard. */
export interface PemetaanOnCard {
  oncard_id: string;
  anggota_id: string;
  nis: string;
  uid_kartu: string | null;
  aktif: boolean;
}

export type HasilCocok =
  | { jenis: "pemetaan"; pemetaan: PemetaanOnCard; anggota: AnggotaLokalOnCard }
  | { jenis: "pemetaan-hilang" }
  | {
      jenis: "nis-bentrok";
      pemetaan: PemetaanOnCard;
      anggota?: AnggotaLokalOnCard;
    }
  | { jenis: "email"; anggota: AnggotaLokalOnCard }
  | {
      jenis: "email-bentrok";
      anggota: AnggotaLokalOnCard;
      pemetaan: PemetaanOnCard;
    }
  | { jenis: "baru" };

export interface ParameterCocok {
  oncardId: string;
  nis: string;
  email: string;
  lokal: Map<string, AnggotaLokalOnCard>;
  petaOncard: Map<string, PemetaanOnCard>;
  petaNis: Map<string, PemetaanOnCard>;
  petaAnggota: Map<string, PemetaanOnCard>;
  indeksEmail: Map<string, AnggotaLokalOnCard>;
}

export function cocokkanAnggota(p: ParameterCocok): HasilCocok {
  // 1) Pemetaan ID OnCard selalu menang, bahkan bila NIS kini dipakai kartu lain.
  const pemetaan = p.petaOncard.get(p.oncardId);
  if (pemetaan) {
    const anggota = p.lokal.get(pemetaan.anggota_id);
    if (!anggota) return { jenis: "pemetaan-hilang" };
    return { jenis: "pemetaan", pemetaan, anggota };
  }

  // 2) NIS yang sudah dipetakan bukan alasan memindahkan pemetaan: petugas
  //    yang memutuskan, jadi baris ini dilaporkan sebagai bentrok.
  const pemetaanNis = p.petaNis.get(p.nis);
  if (pemetaanNis) {
    return {
      jenis: "nis-bentrok",
      pemetaan: pemetaanNis,
      anggota: p.lokal.get(pemetaanNis.anggota_id),
    };
  }

  // 3) Email hanya cadangan, dan hanya untuk anggota yang belum punya kartu.
  if (p.email) {
    const cocok = p.indeksEmail.get(p.email);
    if (cocok) {
      const pemetaanEmail = p.petaAnggota.get(cocok.id);
      if (pemetaanEmail && pemetaanEmail.oncard_id !== p.oncardId) {
        return { jenis: "email-bentrok", anggota: cocok, pemetaan: pemetaanEmail };
      }
      return { jenis: "email", anggota: cocok };
    }
  }

  return { jenis: "baru" };
}

/**
 * Field identitas yang benar-benar disalin ke tabel anggota. `email` sengaja
 * dibuang (kunci login & indeks unik); `jenis` hanya dipakai bila OnCard
 * menyebut jenisnya (tanpa itu `petakanJenis` menebak "Pelajar" dan menimpa
 * kategori petugas); `aktif` hanya untuk pengaktifan — penonaktifan oleh
 * vendor tidak boleh memblokir peminjaman, jadi tidak dijanjikan di pratinjau.
 */
const FIELD_SALIN = new Set(["nama", "telepon", "alamat", "jenis", "aktif"]);

export function fieldIdentitasDisalin(
  lokal: AnggotaLokalOnCard,
  a: AnggotaOnCard,
): string[] {
  // `jenis` di kolom database bertipe teks; isinya sudah dibatasi constraint
  // anggota_jenis_check, jadi cast ini aman.
  const banding: AnggotaDibandingkan = {
    ...lokal,
    jenis: lokal.jenis as AnggotaDibandingkan["jenis"],
  };

  return bandingkan(banding, a).filter(
    (f) =>
      FIELD_SALIN.has(f) &&
      (f !== "jenis" || Boolean(normalisasiTeks(a.jenis))) &&
      (f !== "aktif" || a.aktif !== false),
  );
}
