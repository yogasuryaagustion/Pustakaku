// Sinkronisasi anggota dari OnCard — pemetaan + penyalinan identitas.
//
// Alur satu permintaan:
//   1. Tarik data OnCard (atau data contoh saat ONCARD_MOCK=1).
//   2. Cocokkan tiap baris dengan anggota lokal memakai tabel pemetaan
//      `anggota_oncard` (urutan kunci: ID OnCard → NIS → email), bukan email
//      saja — pelajar tanpa email kini tetap punya jalur pencocokan.
//   3. Baris yang punya anggota tujuan dikirim ke RPC `sinkron_anggota_oncard`
//      (satu-satunya jalur tulis; RLS menolak DML langsung ke tabel).
//   4. Kembalikan ringkasan per status: baru / diperbarui / sama / bentrok /
//      gagal, plus angka hasil RPC di `ditulis`.
//
//   5. Field yang tercantum di `ubah` ikut dikirim ke RPC untuk disalin ke
//      tabel anggota (nama, telepon, alamat, jenis, aktif) dengan aturan
//      konflik di sisi database. Email & nomor anggota tidak pernah diubah.
//
//   6. Baris OnCard yang tidak punya anggota lokal tidak lagi sekadar
//      "bentrok": saat penulisan, RPC `buat_anggota_oncard` membuat anggota +
//      pemetaannya sekaligus (nomor kartu AGT-xxxx dari database). Inilah yang
//      membuat admin tidak perlu mengetik ulang identitas siswa. Pratinjau
//      hanya menandai baris itu `dibuat` tanpa menulis.
//
// Gerbang akses: izin `integrasi.kelola` dari matriks kebijakan (bukan peran
// semata); RPC di database memeriksa izin yang sama.

import {
  GalatApi,
  dariSupabase,
  jalankan,
  json,
  konteksRoute,
} from "@/lib/supabase/konteks";
import { GalatOnCard } from "@/lib/oncard/klien";
// Adapter akademik: route bekerja dengan kontrak PenyediaAkademik, bukan
// langsung dengan satu vendor (OnCard atau API HTTP generik).
import {
  GalatAkademik,
  penyediaAkademik,
  statusSiswaDariAktif,
} from "@/lib/akademik";
import {
  konteksLayanan,
  tokenTerjadwalSah,
} from "@/lib/akademik/terjadwal";
import {
  keCalonAnggota,
  normalisasiEmail,
  normalisasiTeks,
} from "@/lib/oncard/peta";
import {
  cocokkanAnggota,
  fieldIdentitasDisalin,
  type AnggotaLokalOnCard,
  type PemetaanOnCard,
} from "@/lib/oncard/cocok";
import type {
  AnggotaOnCard,
  BarisPratinjau,
  HasilIdentitas,
  RingkasanAkademik,
  RingkasanSinkron,
  RingkasanTulis,
  StatusSinkron,
} from "@/lib/oncard/tipe";
/** Batas baris pada respons: halaman admin harus tetap ringan. */
const BATAS_BARIS = 200;

/** Batas baris per panggilan RPC (fungsi database membatasi 500). */
const BATAS_RPC = 200;

/** Urutan tampil: yang butuh keputusan petugas lebih dulu. */
const URUTAN: Record<StatusSinkron, number> = {
  baru: 0,
  bentrok: 1,
  gagal: 2,
  diperbarui: 3,
  sama: 4,
};

type BarisAnggotaLokal = AnggotaLokalOnCard;
type BarisPemetaan = PemetaanOnCard;

interface HasilRpc {
  total?: number;
  baru?: number;
  diperbarui?: number;
  sama?: number;
  gagal?: number;
  identitas?: { diterapkan?: number; dilewati?: number };
  baris?: {
    oncard_id: string;
    anggota_id?: string | null;
    status: StatusSinkron;
    alasan?: string;
    identitas?: HasilIdentitas;
  }[];
}

/**
 * UID kartu diseragamkan seperti di RPC: spasi dibuang, huruf kapital.
 * `sah` false berarti formatnya tidak dikenal (mis. terlalu pendek) sehingga
 * baris ditolak sebelum dikirim, bukan gagal di tengah transaksi.
 */
function bacaUid(nilai?: string | null): { uid: string | null; sah: boolean } {
  const bersih = (nilai ?? "").replace(/\s/g, "").toUpperCase();
  if (!bersih) return { uid: null, sah: true };
  return { uid: bersih, sah: /^[A-Z0-9:_-]{4,64}$/.test(bersih) };
}

/**
 * Payload RPC: satu baris pemetaan + nilai identitas untuk field di `ubah`.
 * `lokal.updated_at` adalah versi baris anggota saat snapshot; RPC menolak
 * menerapkan identitas bila baris itu sudah berubah (diedit petugas di tengah
 * proses), sehingga `ubah` yang basi tidak menimpa tulisan yang lebih baru.
 */
function payloadSinkron(
  a: AnggotaOnCard,
  calon: ReturnType<typeof keCalonAnggota>,
  lokal: BarisAnggotaLokal,
  oncardId: string,
  nis: string,
  uid: string | null,
  aktif: boolean,
  ubah: string[],
): Record<string, unknown> {
  return {
    oncard_id: oncardId,
    anggota_id: lokal.id,
    nis,
    uid_kartu: uid,
    aktif,
    diperbarui_pada: a.diperbaruiPada ?? null,
    ubah,
    nama: calon.nama,
    telepon: calon.telepon,
    alamat: calon.alamat,
    jenis: normalisasiTeks(a.jenis) ? calon.jenis : null,
    lokal: { updated_at: lokal.updated_at },
  };
}

/** Apakah pemetaan lama sudah persis sama dengan data OnCard terbaru? */
function pemetaanSama(
  lama: BarisPemetaan | undefined,
  anggotaId: string,
  nis: string,
  uid: string | null,
  aktif: boolean,
): boolean {
  if (!lama) return false;
  return (
    lama.anggota_id === anggotaId &&
    lama.nis === nis &&
    (lama.uid_kartu ?? null) === uid &&
    lama.aktif === aktif
  );
}

const PESAN_PEMETAAN_HILANG =
  "Tabel pemetaan anggota_oncard belum ada — jalankan migrasi 202611130001_anggota_oncard.sql lebih dulu.";

/**
 * Galat Supabase saat tabel pemetaan belum dibuat (migrasi Fase 1 belum
 * dijalankan) diterjemahkan menjadi 503 dengan instruksi, bukan pesan mentah
 * "Could not find the table ... in the schema cache" yang membingungkan.
 */
function pastikanPemetaanAda(err: { code?: string; message?: string } | null): void {
  if (!err) return;
  if (err.code === "PGRST205" || /anggota_oncard/i.test(err.message ?? "")) {
    throw new GalatApi(PESAN_PEMETAAN_HILANG, 503);
  }
  throw dariSupabase(err);
}

/** GET — status konfigurasi + ringkasan pemetaan; tidak memanggil OnCard. */
export async function GET() {
  return jalankan(async () => {
    // Akses ditentukan matriks kebijakan (`integrasi.kelola`), bukan gerbang
    // peran Super Admin: superadmin hanya pemegang izin ini karena nilai
    // bawaan/ migrasi, dan admin lain bisa diberi izin tanpa naik peran.
    const k = await konteksRoute({ wajibMasuk: true, wajibIzin: "integrasi.kelola" });
    const konf = penyediaAkademik().konfigurasi();

    const { count, error: galatHitung } = await k.supabase
      .from("anggota_oncard")
      .select("oncard_id", { count: "exact", head: true });
    pastikanPemetaanAda(galatHitung);

    const { data: terakhir, error: galatTerakhir } = await k.supabase
      .from("anggota_oncard")
      .select("disinkron_pada")
      .order("disinkron_pada", { ascending: false })
      .limit(1)
      .maybeSingle();
    pastikanPemetaanAda(galatTerakhir);

    const siap = konf.siap;

    return json({
      integrasi: {
        penyedia: konf.penyedia,
        mock: konf.mock,
        siap,
        baseUrl: konf.baseUrl || null,
        punyaKunci: konf.punyaKunci,
        batasHalaman: konf.batasHalaman,
        maksHalaman: konf.maksHalaman,
        // Data contoh tidak pernah ditulis ke database sungguhan.
        bolehMenulis: siap && !konf.mock,
        jumlahPemetaan: count ?? 0,
        terakhirSinkron:
          (terakhir as { disinkron_pada?: string } | null)?.disinkron_pada ?? null,
      },
    });
  });
}

/**
 * POST — tarik data akademik, cocokkan lewat pemetaan, lalu tulis pemetaan.
 *
 * Dua jalur akses:
 *   * sesi pengguna dengan izin `integrasi.kelola` (tombol di halaman admin);
 *   * Bearer AKADEMIK_SYNC_TOKEN untuk penjadwal tanpa cookie. Token hanya
 *     berlaku bila env itu diisi; RPC sudah mengizinkan peran service_role.
 */
export async function POST(request: Request) {
  return jalankan(async () => {
    // Jalur penjadwal memakai service role; jalur pengguna tetap tunduk pada
    // matriks kebijakan (`integrasi.kelola`), bukan sekadar peran Super Admin.
    const k = tokenTerjadwalSah(request)
      ? konteksLayanan()
      : await konteksRoute({ wajibMasuk: true, wajibIzin: "integrasi.kelola" });
    const penyedia = penyediaAkademik();
    const konf = penyedia.konfigurasi();

    const isi = (await request.json().catch(() => ({}))) as {
      maksHalaman?: unknown;
      updatedSince?: unknown;
      tulis?: unknown;
      buatAnggota?: unknown;
    };

    // Pembuatan anggota otomatis adalah bawaan alur ini (tujuan integrasi:
    // admin tidak input ulang). Bisa dimatikan eksplisit dengan
    // `buatAnggota: false` bila petugas ingin meninjau manual lebih dulu.
    const buatAnggota = isi.buatAnggota !== false;

    const diminta = Number(isi.maksHalaman);
    const maksHalaman = Number.isFinite(diminta) && diminta > 0
      ? Math.min(Math.trunc(diminta), konf.maksHalaman)
      : undefined;
    const updatedSince =
      typeof isi.updatedSince === "string" && isi.updatedSince.trim()
        ? isi.updatedSince.trim()
        : undefined;

    // `tulis: false` mempertahankan mode pratinjau untuk UI; data contoh
    // (ONCARD_MOCK) selalu pratinjau karena ID-nya bukan data sungguhan.
    const bolehTulis = isi.tulis !== false && !konf.mock;

    const { data: dataLokal, error: galatLokal } = await k.supabase
      .from("anggota")
      .select(
        "id, nomor_anggota, nama, email, telepon, alamat, jenis, aktif, foto, updated_at",
      );
    if (galatLokal) throw dariSupabase(galatLokal);
    const lokal = (dataLokal ?? []) as BarisAnggotaLokal[];
    const petaLokal = new Map(lokal.map((b) => [b.id, b]));

    const { data: dataPemetaan, error: galatPemetaan } = await k.supabase
      .from("anggota_oncard")
      .select("oncard_id, anggota_id, nis, uid_kartu, aktif");
    pastikanPemetaanAda(galatPemetaan);
    const pemetaan = (dataPemetaan ?? []) as BarisPemetaan[];

    // Tiga indeks pemetaan: kunci utama ID OnCard, lalu NIS, lalu anggota.
    const petaOncard = new Map<string, BarisPemetaan>();
    const petaNis = new Map<string, BarisPemetaan>();
    const petaAnggota = new Map<string, BarisPemetaan>();
    for (const p of pemetaan) {
      petaOncard.set(p.oncard_id, p);
      if (p.nis) petaNis.set(p.nis, p);
      petaAnggota.set(p.anggota_id, p);
    }

    const indeksEmail = new Map<string, BarisAnggotaLokal>();
    for (const b of lokal) {
      const email = normalisasiEmail(b.email);
      if (email && !indeksEmail.has(email)) indeksEmail.set(email, b);
    }

    let tarikan;
    try {
      tarikan = await penyedia.tarik({ maksHalaman, updatedSince });
    } catch (e) {
      if (e instanceof GalatOnCard || e instanceof GalatAkademik) {
        throw new GalatApi(e.message, e.status);
      }
      throw e;
    }

    // NIS ganda di OnCard: dua kartu untuk satu nomor induk. Tidak boleh
    // dipilih otomatis — petugas yang memutuskan kartu mana yang berlaku.
    const hitungNis = new Map<string, number>();
    const hitungId = new Map<string, number>();
    for (const a of tarikan.siswa) {
      const nis = normalisasiTeks(a.nis);
      if (nis) hitungNis.set(nis, (hitungNis.get(nis) ?? 0) + 1);
      const id = normalisasiTeks(a.id);
      if (id) hitungId.set(id, (hitungId.get(id) ?? 0) + 1);
    }

    const baris: BarisPratinjau[] = [];
    const catatan = [...tarikan.catatan];
    /** Indeks baris yang siap ditulis + payload untuk RPC pemetaan. */
    const antrean: { indeks: number; payload: Record<string, unknown> }[] = [];
    /** Baris tanpa anggota lokal: dibuatkan anggota lewat RPC terpisah. */
    const antreanBuat: { indeks: number; payload: Record<string, unknown> }[] = [];

    const periksa = (a: AnggotaOnCard): void => {
      const calon = keCalonAnggota(a);
      const oncardId = normalisasiTeks(a.id);
      const nis = normalisasiTeks(a.nis);
      const email = normalisasiEmail(a.email);
      const { uid, sah: uidSah } = bacaUid(a.uidKartu);
      const aktif = a.aktif !== false;

      const tambah = (
        status: StatusSinkron,
        alasan?: string,
        cocok?: BarisAnggotaLokal,
        ubah?: string[],
        dibuat?: boolean,
      ): void => {
        baris.push({
          oncardId,
          nis,
          nama: calon.nama || normalisasiTeks(a.nama),
          status,
          anggotaId: cocok?.id ?? null,
          nomorAnggota: cocok?.nomor_anggota ?? null,
          ubah,
          dibuat,
          alasan,
        });
      };

      if (!oncardId) {
        tambah("gagal", "ID OnCard kosong; pemetaan tidak punya kunci.");
        return;
      }
      if ((hitungId.get(oncardId) ?? 0) > 1) {
        tambah("bentrok", `ID OnCard ${oncardId} muncul lebih dari sekali dalam tarikan ini.`);
        return;
      }
      if (calon.nama.length < 3) {
        tambah("gagal", "Nama kurang dari 3 karakter — ditolak skema anggota.");
        return;
      }
      if (!nis) {
        tambah("gagal", "NIS kosong; NIS dipakai sebagai kunci pencocokan kedua.");
        return;
      }
      if ((hitungNis.get(nis) ?? 0) > 1) {
        tambah("bentrok", `NIS ${nis} muncul lebih dari sekali di data OnCard.`);
        return;
      }
      if (!uidSah) {
        tambah("gagal", "Format UID kartu tidak valid (4–64 huruf/angka).");
        return;
      }

      // Urutan pencocokan ada di lib/oncard/cocok.ts (diuji terpisah); route
      // hanya menerjemahkan hasilnya menjadi status tampilan.
      const hasilCocok = cocokkanAnggota({
        oncardId,
        nis,
        email,
        lokal: petaLokal,
        petaOncard,
        petaNis,
        petaAnggota,
        indeksEmail,
      });

      switch (hasilCocok.jenis) {
        // Pemetaan menunjuk anggota yang sudah dihapus.
        case "pemetaan-hilang":
          tambah(
            "bentrok",
            "Pemetaan menunjuk anggota yang sudah dihapus; pilih anggota pengganti.",
          );
          return;

        // 1) Sudah punya pemetaan untuk ID OnCard ini → perbarui bila berubah.
        case "pemetaan": {
          const anggota = hasilCocok.anggota;
          const ubah = fieldIdentitasDisalin(anggota, a);
          const sama = pemetaanSama(hasilCocok.pemetaan, anggota.id, nis, uid, aktif);

          antrean.push({
            indeks: baris.length,
            payload: payloadSinkron(
              a, calon, anggota, oncardId, nis, uid, aktif, ubah,
            ),
          });

          tambah(sama ? "sama" : "diperbarui", undefined, anggota, ubah);
          return;
        }

        // 2) NIS sudah dipetakan → kartu ini tidak boleh menimpa pemetaan lain.
        case "nis-bentrok": {
          const anggotaNis = hasilCocok.anggota;
          tambah(
            "bentrok",
            anggotaNis
              ? `NIS ${nis} sudah terhubung ke ID OnCard ${hasilCocok.pemetaan.oncard_id} (${anggotaNis.nomor_anggota}).`
              : `NIS ${nis} terhubung ke anggota yang sudah dihapus.`,
            anggotaNis,
          );
          return;
        }

        // 3) Email milik anggota yang sudah memakai kartu lain → bentrok.
        case "email-bentrok": {
          const anggotaEmail = hasilCocok.anggota;
          tambah(
            "bentrok",
            `Anggota ${anggotaEmail.nomor_anggota} sudah terhubung ke ID OnCard ${hasilCocok.pemetaan.oncard_id}.`,
            anggotaEmail,
          );
          return;
        }

        // 3) Cadangan email: hanya untuk anggota yang belum punya pemetaan.
        case "email": {
          const anggotaEmail = hasilCocok.anggota;
          const ubah = fieldIdentitasDisalin(anggotaEmail, a);

          antrean.push({
            indeks: baris.length,
            payload: payloadSinkron(
              a, calon, anggotaEmail, oncardId, nis, uid, aktif, ubah,
            ),
          });

          tambah("baru", undefined, anggotaEmail, ubah);
          return;
        }

        // 4) Tidak ada kunci yang cocok.
        //    Bawaan: anggaplah siswa baru dari OnCard — anggota perpustakaan
        //    dibuat otomatis saat ditulis (nomor kartu dari database), jadi
        //    admin tidak perlu mengetik identitas. `buatAnggota: false`
        //    mengembalikan perilaku lama (bentrok, hubungkan manual).
        case "baru": {
          if (!buatAnggota) {
            tambah(
              "bentrok",
              email
                ? "Belum ada anggota lokal dengan email itu; hubungkan secara manual."
                : "Email kosong dan NIS belum dipetakan; hubungkan secara manual.",
            );
            return;
          }

          antreanBuat.push({
            indeks: baris.length,
            payload: {
              oncard_id: oncardId,
              nis,
              nama: calon.nama,
              email,
              telepon: calon.telepon,
              alamat: calon.alamat,
              jenis: calon.jenis,
              uid_kartu: uid,
              diperbarui_pada: a.diperbaruiPada ?? null,
            },
          });

          tambah(
            "baru",
            email
              ? `Anggota baru akan dibuat dari OnCard (email ${email}).`
              : "Anggota baru akan dibuat dari OnCard (NIS belum terdaftar).",
            undefined,
            undefined,
            true,
          );
        }
      }
    };

    for (const a of tarikan.siswa) periksa(a);

    // ---- Penulisan pemetaan -------------------------------------------------
    let ditulis: RingkasanTulis | null = null;
    let akademik: RingkasanAkademik | null = null;

    if (bolehTulis && (antrean.length > 0 || antreanBuat.length > 0)) {
      const total: RingkasanTulis = {
        baru: 0,
        diperbarui: 0,
        sama: 0,
        gagal: 0,
        dibuat: 0,
        identitas: { diterapkan: 0, dilewati: 0 },
      };

      for (let mulai = 0; mulai < antrean.length; mulai += BATAS_RPC) {
        const potongan = antrean.slice(mulai, mulai + BATAS_RPC);
        const { data, error } = await k.supabase.rpc("sinkron_anggota_oncard", {
          p_baris: potongan.map((x) => x.payload),
        });
        if (error) throw dariSupabase(error);

        const hasil = (data ?? {}) as HasilRpc;
        const perStatus = new Map<
          string,
          { status: StatusSinkron; alasan?: string; identitas?: HasilIdentitas }
        >();
        for (const b of hasil.baris ?? []) {
          perStatus.set(b.oncard_id, {
            status: b.status,
            alasan: b.alasan,
            identitas: b.identitas,
          });
        }

        total.identitas.diterapkan += hasil.identitas?.diterapkan ?? 0;
        total.identitas.dilewati += hasil.identitas?.dilewati ?? 0;

        potongan.forEach((x, i) => {
          const kembalian =
            perStatus.get(String(x.payload.oncard_id)) ??
            (hasil.baris ?? [])[i];

          if (!kembalian || !kembalian.status) {
            total.gagal += 1;
            baris[x.indeks] = {
              ...baris[x.indeks],
              status: "gagal",
              alasan: "RPC tidak mengembalikan status untuk baris ini.",
            };
            return;
          }

          // RPC hanya mengembalikan empat status tulis; "bentrok" tidak
          // mungkin datang dari sana, tetapi tetap dipetakan ke gagal agar
          // tipe RingkasanTulis utuh.
          const status: StatusSinkron =
            kembalian.status === "bentrok" ? "gagal" : kembalian.status;
          const kunci: "baru" | "diperbarui" | "sama" | "gagal" =
            status === "baru" || status === "diperbarui" || status === "sama"
              ? status
              : "gagal";

          total[kunci] += 1;
          baris[x.indeks] = {
            ...baris[x.indeks],
            status,
            alasan: kembalian.alasan ?? baris[x.indeks].alasan,
            identitas: kembalian.identitas ?? null,
          };
        });
      }

      // Baris tanpa anggota lokal: satu panggilan RPC per baris (masing-masing
      // satu transaksi). Fungsi ini membuat anggota + pemetaan sekaligus, jadi
      // kegagalan di tengah tidak meninggalkan anggota tanpa kartu.
      for (const x of antreanBuat) {
        const { data, error } = await k.supabase.rpc("buat_anggota_oncard", {
          p_baris: x.payload,
        });
        if (error) {
          // Tabel pemetaan hilang → instruksi migrasi, bukan pesan mentah.
          pastikanPemetaanAda(error);
          total.gagal += 1;
          baris[x.indeks] = {
            ...baris[x.indeks],
            status: "gagal",
            dibuat: false,
            alasan: error.message,
          };
          continue;
        }

        const hasil = (data ?? {}) as {
          status?: StatusSinkron;
          anggota_id?: string | null;
          nomor_anggota?: string | null;
          dibuat?: boolean;
          alasan?: string;
        };

        if (hasil.status === "baru") {
          total.baru += 1;
          total.dibuat += 1;
          baris[x.indeks] = {
            ...baris[x.indeks],
            status: "baru",
            dibuat: true,
            anggotaId: hasil.anggota_id ?? null,
            nomorAnggota: hasil.nomor_anggota ?? null,
            alasan: hasil.nomor_anggota
              ? `Anggota baru dibuat dengan kartu ${hasil.nomor_anggota}.`
              : "Anggota baru dibuat dari data OnCard.",
          };
        } else {
          total.gagal += 1;
          baris[x.indeks] = {
            ...baris[x.indeks],
            status: "gagal",
            dibuat: false,
            alasan: hasil.alasan ?? "Anggota baru gagal dibuat.",
          };
        }
      }

      // ---- Kolom akademik: NIS, kelas, status siswa ----------------------
      // Pemetaan sudah tersimpan; sekarang segarkan kolom denormalisasi di
      // tabel anggota supaya pencarian NIS & halaman anggota tidak perlu
      // membaca tabel pemetaan. Hanya baris yang benar-benar punya anggota.
      const siswaPerId = new Map<string, AnggotaOnCard>();
      for (const a of tarikan.siswa) siswaPerId.set(normalisasiTeks(a.id), a);

      const antreanAkademik: {
        anggota_id: string;
        nis: string;
        kelas: string;
        status_siswa: string;
      }[] = [];

      for (const b of baris) {
        if (!b.anggotaId || b.status === "gagal" || b.status === "bentrok") continue;
        const a = siswaPerId.get(b.oncardId);
        antreanAkademik.push({
          anggota_id: b.anggotaId,
          nis: normalisasiTeks(a?.nis),
          kelas: normalisasiTeks(a?.kelas),
          status_siswa: statusSiswaDariAktif(a?.aktif !== false),
        });
      }

      if (antreanAkademik.length > 0) {
        const angka: RingkasanAkademik = { diperbarui: 0, dilewati: 0, gagal: 0 };

        for (let mulai = 0; mulai < antreanAkademik.length; mulai += BATAS_RPC) {
          const potongan = antreanAkademik.slice(mulai, mulai + BATAS_RPC);
          const { data, error } = await k.supabase.rpc(
            "perbarui_akademik_anggota",
            { p_baris: potongan },
          );

          if (error) {
            // Kolom akademik belum ada (migrasi belum dijalankan): pemetaan
            // tetap tersimpan, jadi jangan gagalkan seluruh permintaan.
            angka.gagal += potongan.length;
            catatan.push(
              `NIS/kelas belum disimpan: ${error.message} Jalankan migrasi 202611280001_anggota_akademik.sql lebih dulu.`,
            );
            break;
          }

          const hasil = (data ?? {}) as {
            diperbarui?: number;
            dilewati?: number;
            gagal?: number;
          };
          angka.diperbarui += hasil.diperbarui ?? 0;
          angka.dilewati += hasil.dilewati ?? 0;
          angka.gagal += hasil.gagal ?? 0;
        }

        akademik = angka;
        if (angka.diperbarui > 0) {
          catatan.push(
            `Data akademik: ${angka.diperbarui} anggota disegarkan (NIS, kelas, status siswa).`,
          );
        }
      }

      ditulis = total;
    }

    if (!bolehTulis) {
      catatan.push(
        konf.mock
          ? "Data contoh (ONCARD_MOCK): pemetaan tidak ditulis ke database."
          : "Mode pratinjau: pemetaan tidak ditulis ke database.",
      );
    }

    catatan.push(
      "Identitas: email & nomor anggota tidak pernah diubah; nilai kosong dari OnCard tidak menghapus data lokal; jenis hanya diisi bila OnCard menyebutnya; status nonaktif dari OnCard tidak menonaktifkan anggota (hanya pengaktifan yang diikuti); perubahan anggota oleh petugas selama proses tidak ditimpa.",
    );

    if (buatAnggota) {
      catatan.push(
        "Siswa OnCard yang belum terdaftar dibuatkan anggota perpustakaan otomatis (nomor kartu AGT-xxxx dari database, status aktif) beserta pemetaan kartunya.",
      );
    }

    baris.sort(
      (x, y) => URUTAN[x.status] - URUTAN[y.status] || x.nama.localeCompare(y.nama),
    );

    const ringkasan: Record<StatusSinkron, number> = {
      baru: 0,
      diperbarui: 0,
      sama: 0,
      bentrok: 0,
      gagal: 0,
    };
    for (const b of baris) ringkasan[b.status] += 1;

    const terpotong = baris.length > BATAS_BARIS;
    if (terpotong) {
      catatan.push(
        `Respons dipotong ke ${BATAS_BARIS} baris pertama dari total ${baris.length}.`,
      );
    }

    const hasil: RingkasanSinkron = {
      pratinjau: !bolehTulis,
      sumber: tarikan.sumber,
      diambilPada: new Date().toISOString(),
      total: tarikan.siswa.length,
      terpotong,
      ringkasan,
      ditulis,
      akademik,
      baris: baris.slice(0, BATAS_BARIS),
      catatan,
    };

    return json(hasil);
  });
}
