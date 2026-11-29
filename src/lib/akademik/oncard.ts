// Adapter OnCard untuk kontrak PenyediaAkademik.
//
// Semua detail vendor (URL, kunci, bentuk respons, mode mock, batas halaman)
// tetap di src/lib/oncard/*. Modul ini hanya membungkusnya agar route
// sinkronisasi tidak bergantung langsung pada satu vendor dan penyedia lain
// bisa ditambahkan tanpa menyentuh route.

import { konfigurasiOnCard, tarikAnggotaOnCard } from "../oncard/klien";
import type {
  HasilTarikAkademik,
  KonfigurasiAkademik,
  OpsiTarikAkademik,
  PenyediaAkademik,
} from "./tipe";

export const penyediaOnCard: PenyediaAkademik = {
  nama: "oncard",

  konfigurasi(): KonfigurasiAkademik {
    const k = konfigurasiOnCard();
    return {
      penyedia: "oncard",
      mock: k.mock,
      baseUrl: k.baseUrl || null,
      punyaKunci: Boolean(k.kunci),
      batasHalaman: k.batasHalaman,
      maksHalaman: k.maksHalaman,
      siap: k.mock || Boolean(k.baseUrl && k.kunci),
    };
  },

  async tarik(opsi: OpsiTarikAkademik = {}): Promise<HasilTarikAkademik> {
    const hasil = await tarikAnggotaOnCard(konfigurasiOnCard(), opsi);
    return {
      siswa: hasil.anggota,
      sumber: hasil.sumber,
      halaman: hasil.halaman,
      catatan: hasil.catatan,
    };
  },
};
