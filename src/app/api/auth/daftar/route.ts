// Pembuatan akun anggota oleh STAF (mode admin-only).
//
// Pendaftaran mandiri sudah ditutup: permintaan tanpa sesi admin/superadmin
// ditolak 403 sebelum body dibaca, sehingga panggilan langsung ke endpoint ini
// tidak bisa lagi membuat akun peran 'user'. Halaman /register juga dialihkan
// ke /login lewat next.config.ts.
//
// PERAN SELALU 'user' — pemicu saat_akun_dibuat() di database juga memaksa
// peran 'user', sehingga metadata yang dikirim klien tidak bisa dipakai untuk
// menaikkan hak. Kata sandi lama (hash SHA-256 buatan aplikasi) TIDAK dibawa.

import {
  bacaBody,
  GalatApi,
  jalankan,
  json,
  konteksRoute,
} from "@/lib/supabase/konteks";
import { createSupabaseAnon } from "@/lib/supabase/server";
import { emailSah, sahkanSandi } from "@/lib/supabase/validasi";

interface KartuMasuk {
  nama?: string;
  email?: string;
  telepon?: string;
  alamat?: string;
  jenis?: string;
  foto?: string | null;
}

export async function POST(request: Request) {
  return jalankan(async () => {
    const k = await konteksRoute();
    const pengguna = k.pengguna;

    // Mode admin-only: pendaftaran mandiri DITUTUP di sisi server. Endpoint ini
    // hanya boleh dipanggil sesi staf; tamu dan akun anggota selalu ditolak,
    // berapa pun izin "akun.daftar" pada kebijakan akses.
    if (
      !pengguna ||
      (pengguna.peran !== "admin" && pengguna.peran !== "superadmin")
    ) {
      throw new GalatApi(
        "Pendaftaran mandiri ditutup. Akun hanya dapat dibuat oleh admin perpustakaan.",
        403
      );
    }

    const panjang = Number(request.headers.get("content-length") ?? 0);
    if (panjang > 600_000) throw new GalatApi("Ukuran data pendaftaran terlalu besar.", 413);
    const body = (await bacaBody(request)) as Record<string, unknown> | null;
    const nama = typeof body?.nama === "string" ? body.nama.trim() : "";
    const email = emailSah(body?.email, { wajib: true });
    const sandi = sahkanSandi(body?.sandi);
    if (email.length > 200) throw new GalatApi("Email maksimal 200 karakter.");
    if (nama.length < 3 || nama.length > 120) throw new GalatApi("Nama harus berisi 3–120 karakter.");
    if (body?.setuju !== true) throw new GalatApi("Persetujuan syarat keanggotaan dan privasi wajib diberikan.");

    const kartuMasuk = (body?.anggota && typeof body.anggota === "object"
      ? body.anggota
      : {}) as KartuMasuk;
    if (typeof kartuMasuk.telepon !== "string" || !kartuMasuk.telepon.trim()) throw new GalatApi("Nomor telepon wajib diisi.");
    if (kartuMasuk.telepon.length > 40) throw new GalatApi("Nomor telepon maksimal 40 karakter.");
    if (kartuMasuk.foto !== undefined && kartuMasuk.foto !== null &&
      (typeof kartuMasuk.foto !== "string" || !/^data:image\/(jpeg|png|webp);base64,/i.test(kartuMasuk.foto) || kartuMasuk.foto.length > 400_000)) {
      throw new GalatApi("Format atau ukuran foto tidak valid.");
    }
    if (!(["Pelajar", "Mahasiswa", "Umum"].includes(kartuMasuk.jenis ?? ""))) throw new GalatApi("Jenis anggota tidak valid.");
    if (typeof kartuMasuk.alamat === "string" && kartuMasuk.alamat.length > 500) {
      throw new GalatApi("Alamat maksimal 500 karakter.");
    }

    // 1) Buat akun Auth lewat klien ANON agar cookie sesi admin tidak tertimpa.
    const anon = createSupabaseAnon();
    const { data: hasil, error } = await anon.auth.signUp({
      email,
      password: sandi,
      options: {
        data: {
          nama,
          telepon: kartuMasuk.telepon.trim(),
          alamat: kartuMasuk.alamat?.trim() ?? "",
          jenis: kartuMasuk.jenis,
          foto: kartuMasuk.foto ?? null,
          setuju: true,
        },
      },
    });
    if (error) {
      const pesan = error.message ?? "";
      if (/over_email_send_rate_limit|email rate limit/i.test(error.code ?? "")) {
        throw new GalatApi("Terlalu banyak email dikirim. Tunggu sebelum mencoba lagi.", 429);
      }
      if (/already|registered|exists/i.test(pesan)) {
        throw new GalatApi("Email sudah terdaftar.", 409);
      }
      if (/password/i.test(pesan)) throw new GalatApi("Kata sandi terlalu lemah — minimal 6 karakter.");
      if (/rate limit/i.test(pesan)) throw new GalatApi("Terlalu banyak percobaan. Coba lagi beberapa saat.", 429);
      throw new GalatApi(pesan || "Pendaftaran gagal.");
    }
    if (!hasil.user) throw new GalatApi("Akun gagal dibuat.");

    // Sesi staf TIDAK boleh tertimpa sesi akun baru: tidak ada signInWithPassword
    // di sini. Kartu anggota dibuat oleh trigger (atau dilengkapi otomatis saat
    // email dikonfirmasi) — sama seperti alur lama.
    await k.supabase.from("log_aktivitas").insert({
      jenis: "akun",
      aksi: "Pembuatan akun anggota oleh staf",
      objek: email,
      detail: "pendaftaran mandiri ditutup",
      aktor_id: pengguna.id,
      aktor: pengguna.nama,
      peran: pengguna.peran,
    });

    return json(
      {
        ok: true,
        pesan: Boolean(hasil.session)
          ? "Akun berhasil dibuat. Sampaikan kata sandi awal kepada anggota."
          : "Akun berhasil dibuat. Anggota perlu mengonfirmasi email sebelum masuk.",
      },
      201
    );
  });
}
