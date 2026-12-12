// PROTOTIPE login eksternal — langkah 2: callback dari penyedia identitas.
//
// Alur:
//   1. cocokkan state & ambil nonce/verifier dari cookie (anti-CSRF + PKCE)
//   2. tukar authorization code → id_token, verifikasi tanda tangan & klaim
//   3. petakan peran IdP → peran lokal (IDP_ROLE_MAP / IDP_DEFAULT_ROLE)
//   4. pastikan akun & profil SUDAH ada serta perannya cocok — kecuali
//      IDP_ALLOW_PROVISION=1 (lihat src/lib/idp/config.ts). Tanpa izin itu
//      callback menolak dengan 403, bukan membuat akun/mengubah peran diam-diam
//   5. buat SESI Supabase seperti login biasa — sehingga RLS, /api/auth/sesi,
//      dan seluruh halaman tetap utuh
//   6. sinkronkan profiles.peran & nama (hanya bila berubah) dan catat jejak
//
// Mati secara default: tanpa IDP_LOGIN_ENABLED=1 endpoint ini membalas 404.

import { cookies } from "next/headers";
import { GalatApi, jalankan } from "@/lib/supabase/konteks";
import { createSupabaseAdmin, createSupabaseServer } from "@/lib/supabase/server";
import { idpAktif, konfigIdp, type PeranIdp } from "@/lib/idp/config";
import {
  bacaKlaimPeran,
  penemuanOidc,
  tukarKode,
  verifikasiIdToken,
  type KlaimIdToken,
} from "@/lib/idp/oidc";

function tujuanAman(mentah: string | undefined): string {
  if (!mentah) return "/dashboard";
  if (!mentah.startsWith("/") || mentah.startsWith("//")) return "/dashboard";
  return mentah;
}

type KlienAdmin = ReturnType<typeof createSupabaseAdmin>;

/**
 * Cari akun Supabase Auth berdasarkan email TANPA membuatnya.
 *
 * Penting: `admin.auth.admin.generateLink({ type: "magiclink" })` membuat akun
 * baru secara diam-diam bila email belum terdaftar. Karena itu keberadaan akun
 * diperiksa lebih dulu di sini, dan generateLink hanya dipanggil setelah jelas
 * akun boleh ada.
 */
async function cariAkunEmail(admin: KlienAdmin, email: string): Promise<{ id: string } | null> {
  for (let halaman = 1; halaman <= 25; halaman += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page: halaman, perPage: 200 });
    if (error) throw new GalatApi(`Gagal membaca daftar akun: ${error.message}`, 500);
    const ketemu = data.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (ketemu) return { id: ketemu.id };
    if (data.users.length < 200) return null;
  }
  return null;
}

function namaDariKlaim(klaim: KlaimIdToken, email: string): string {
  const nama =
    (typeof klaim.name === "string" && klaim.name.trim()) ||
    (typeof klaim.preferred_username === "string" && klaim.preferred_username.trim()) ||
    email.split("@")[0];
  return nama.slice(0, 120);
}

/** Peran lokal dari klaim IdP; null bila tidak ada yang cocok. */
function petakanPeran(
  klaim: KlaimIdToken,
  roleClaim: string,
  roleMap: Partial<Record<string, PeranIdp>>,
  defaultRole: PeranIdp | null
): { peran: PeranIdp | null; klaimPeran: string[]; dasar: string } {
  const klaimPeran = bacaKlaimPeran(klaim, roleClaim);
  for (const peranIdp of klaimPeran) {
    const lokal = roleMap[peranIdp];
    if (lokal) {
      return { peran: lokal, klaimPeran, dasar: `pemetaan "${peranIdp}"` };
    }
  }
  if (defaultRole) {
    return { peran: defaultRole, klaimPeran, dasar: "IDP_DEFAULT_ROLE" };
  }
  return { peran: null, klaimPeran, dasar: "tidak ada" };
}

/** Apakah permintaan ini navigasi browser (bukan panggilan API)? */
function dariBrowser(request: Request): boolean {
  return (request.headers.get("accept") ?? "").includes("text/html");
}

/**
 * Gagal: browser diarahkan kembali ke /login dengan pesan rapi di ?galat=…,
 * bukan JSON mentah. Klien non-browser tetap menerima JSON seperti sebelumnya.
 * Pesan dipotong 400 karakter agar URL tetap wajar.
 */
async function balikKeLogin(request: Request, hasil: Response): Promise<Response> {
  let pesan = "Login lewat QMS gagal. Coba lagi.";
  try {
    const data = (await hasil.clone().json()) as { pesan?: unknown };
    if (typeof data?.pesan === "string" && data.pesan.trim()) pesan = data.pesan.trim();
  } catch {
    // Badan bukan JSON: pakai pesan umum di atas.
  }
  const balik = new URL("/login", new URL(request.url).origin);
  balik.searchParams.set("galat", pesan.slice(0, 400));
  return Response.redirect(balik.toString(), 303);
}

export async function GET(request: Request) {
  if (!idpAktif()) {
    return Response.json({ pesan: "Login eksternal tidak diaktifkan." }, { status: 404 });
  }

  const hasil = await jalankan(async () => {
    const url = new URL(request.url);
    const k = konfigIdp();
    const simpan = await cookies();

    const stateCookie = simpan.get("idp_state")?.value ?? "";
    const nonce = simpan.get("idp_nonce")?.value ?? "";
    const verifier = simpan.get("idp_verifier")?.value ?? "";
    const next = tujuanAman(simpan.get("idp_next")?.value);

    // Cookie sekali pakai: hapus apa pun hasilnya.
    for (const nama of ["idp_state", "idp_nonce", "idp_verifier", "idp_next"]) {
      simpan.delete(nama);
    }

    const galatPenyedia = url.searchParams.get("error");
    if (galatPenyedia) {
      const rincian = url.searchParams.get("error_description") ?? "";
      throw new GalatApi(
        `Penyedia identitas menolak permintaan (${galatPenyedia})${
          rincian ? `: ${rincian}` : ""
        }.`,
        401
      );
    }

    const kode = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    if (!kode) throw new GalatApi("Callback tidak membawa authorization code.", 400);
    if (!stateCookie || state !== stateCookie) {
      throw new GalatApi("State OIDC tidak cocok — mulai ulang dari /api/auth/idp/mulai.", 400);
    }
    if (!nonce || !verifier) {
      throw new GalatApi("Sesi OIDC kedaluwarsa — mulai ulang dari /api/auth/idp/mulai.", 400);
    }

    const oidc = await penemuanOidc(k.issuer);
    const token = await tukarKode(
      {
        tokenEndpoint: oidc.token_endpoint,
        clientId: k.clientId,
        clientSecret: k.clientSecret,
        redirectUri: k.redirectUri,
        codeVerifier: verifier,
      },
      kode
    );

    const klaim = await verifikasiIdToken(token.idToken, {
      issuer: k.issuer,
      clientId: k.clientId,
      nonce,
      jwksUri: oidc.jwks_uri,
    });

    const email = (typeof klaim.email === "string" ? klaim.email : "").trim().toLowerCase();
    if (!email) {
      throw new GalatApi("Penyedia identitas tidak mengirim email — tidak bisa dipetakan.", 403);
    }
    if (klaim.email_verified === false) {
      throw new GalatApi("Email dari penyedia identitas belum diverifikasi.", 403);
    }

    const { peran, klaimPeran, dasar } = petakanPeran(
      klaim,
      k.roleClaim,
      k.roleMap,
      k.defaultRole
    );
    if (!peran) {
      throw new GalatApi(
        `Akun ${email} tidak punya peran yang dikenali (${
          klaimPeran.length ? klaimPeran.join(", ") : `klaim "${k.roleClaim}" kosong`
        }). Atur IDP_ROLE_MAP atau IDP_DEFAULT_ROLE.`,
        403
      );
    }
    // Modul ini admin-only: peran anggota belum punya halaman.
    if (peran === "user") {
      throw new GalatApi(
        `Akun ${email} dipetakan ke peran "user", sedangkan PustakaKu saat ini hanya untuk staf.`,
        403
      );
    }

    const nama = namaDariKlaim(klaim, email);
    const admin = createSupabaseAdmin();

    // 1) Akun Supabase Auth harus SUDAH ada, kecuali pembuatan akun diizinkan
    //    eksplisit lewat IDP_ALLOW_PROVISION=1. Tanpa gerbang ini, generateLink
    //    akan membuat akun baru diam-diam untuk email yang belum terdaftar.
    let uid: string;
    const akun = await cariAkunEmail(admin, email);
    if (akun) {
      uid = akun.id;
    } else {
      if (!k.izinkanProvision) {
        throw new GalatApi(
          `Akun ${email} belum terdaftar di PustakaKu, dan pembuatan akun lewat ` +
            "penyedia identitas dimatikan (IDP_ALLOW_PROVISION belum diisi 1). " +
            "Minta Super Admin membuat akun ini lebih dulu, atau isi " +
            "IDP_ALLOW_PROVISION=1 bila pendaftaran otomatis memang diinginkan.",
          403
        );
      }
      const buat = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { nama, idp: k.issuer, idp_sub: klaim.sub },
      });
      if (buat.error || !buat.data.user) {
        throw new GalatApi(
          `Gagal membuat akun ${email}: ${buat.error?.message ?? "pengguna tidak terbaca"}`,
          500
        );
      }
      uid = buat.data.user.id;
    }

    // 2) Periksa profil SEBELUM sesi dibuat. Bila peran akan dibuat atau diubah
    //    sedangkan IDP_ALLOW_PROVISION mati, login ditolak tanpa meninggalkan
    //    sesi/cookie apa pun (dan tanpa menyentuh peran yang ada).
    const profil = await admin
      .from("profiles")
      .select("id, nama, peran")
      .eq("id", uid)
      .maybeSingle();
    if (profil.error) {
      throw new GalatApi(`Gagal membaca profil: ${profil.error.message}`, 500);
    }
    if (!profil.data && !k.izinkanProvision) {
      throw new GalatApi(
        `Profil untuk ${email} belum ada di PustakaKu, dan pembuatan profil lewat ` +
          "penyedia identitas dimatikan (IDP_ALLOW_PROVISION belum diisi 1). " +
          "Minta Super Admin menyiapkan profil akun ini lebih dulu.",
        403
      );
    }
    if (profil.data && profil.data.peran !== peran && !k.izinkanProvision) {
      throw new GalatApi(
        `Peran akun ${email} saat ini "${profil.data.peran}", sedangkan penyedia ` +
          `identitas memetakannya ke "${peran}". Perubahan peran otomatis dimatikan ` +
          "(IDP_ALLOW_PROVISION belum diisi 1) — minta Super Admin menyesuaikan " +
          "peran akun ini secara manual.",
        403
      );
    }

    // 3) Tukar token sekali pakai menjadi sesi cookie Supabase — jalur yang sama
    //    dengan login lokal, jadi klien lain tidak perlu tahu asal sesinya.
    const tautan = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const tokenHash = tautan.data?.properties?.hashed_token;
    if (tautan.error || !tokenHash) {
      throw new GalatApi(
        `Gagal membuat tautan sesi untuk ${email}: ${
          tautan.error?.message ?? "hashed_token kosong"
        }`,
        500
      );
    }

    const supabase = await createSupabaseServer();
    const otp = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
    if (otp.error || !otp.data.user) {
      throw new GalatApi(
        `Sesi gagal dibuat: ${otp.error?.message ?? "pengguna tidak terbaca"}`,
        500
      );
    }

    // 4) Tulis profil (service role melewati RLS, dan trigger jaga_profil hanya
    //    aktif untuk token "authenticated"). Sampai di sini peran yang berubah
    //    sudah pasti diizinkan, atau memang tidak ada perubahan.
    if (!profil.data) {
      const sisip = await admin
        .from("profiles")
        .insert({ id: uid, nama, email, peran })
        .select("id")
        .maybeSingle();
      if (sisip.error) {
        throw new GalatApi(`Gagal membuat profil: ${sisip.error.message}`, 500);
      }
    } else {
      const ubah: Record<string, string> = {};
      if (profil.data.peran !== peran) ubah.peran = peran;
      // Akun yang dibuat otomatis oleh generateLink tidak membawa metadata
      // penyedia, sehingga trigger DB mengisi nama dengan bagian depan email.
      // Ganti dengan nama dari penyedia — tetapi jangan menimpa nama yang
      // sudah diubah manual oleh pengguna.
      const namaMasihBawaan =
        !profil.data.nama || profil.data.nama === email.split("@")[0];
      if (namaMasihBawaan && nama && profil.data.nama !== nama) ubah.nama = nama;
      if (Object.keys(ubah).length > 0) {
        const simpanProfil = await admin.from("profiles").update(ubah).eq("id", uid);
        if (simpanProfil.error) {
          throw new GalatApi(`Gagal menyinkronkan peran: ${simpanProfil.error.message}`, 500);
        }
        const cek = await admin.from("profiles").select("peran").eq("id", uid).maybeSingle();
        if (cek.data?.peran !== peran) {
          throw new GalatApi(
            "Peran tidak tersimpan — kemungkinan trigger jaga_profil menolak perubahan. " +
              "Jalankan sinkronisasi dengan sesi Super Admin.",
            500
          );
        }
      }
    }

    // 5) Jejak aktivitas, sama seperti login lokal.
    await admin.from("log_aktivitas").insert({
      jenis: "masuk",
      aksi: "Berhasil masuk lewat penyedia identitas",
      objek: email,
      aktor_id: uid,
      aktor: nama,
      peran,
      detail: `${k.issuer} · peran dari ${dasar}`,
    });

    return Response.redirect(
      new URL(tujuanAman(next), url.origin).toString(),
      302
    );
  });

  // Sukses (302 ke halaman tujuan) diteruskan apa adanya. Hanya kegagalan pada
  // navigasi browser yang dialihkan ke halaman /login — sebelumnya pengguna
  // melihat JSON galat mentah di tab browser. Catatan: `Response.ok` hanya
  // benar untuk 200–299, sedangkan sukses di sini berupa 302, jadi dipakai
  // pemeriksaan status < 400.
  if (hasil.status < 400 || !dariBrowser(request)) return hasil;
  return balikKeLogin(request, hasil);
}
