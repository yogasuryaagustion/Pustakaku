// Konfigurasi login lewat penyedia identitas EKSTERNAL (mis. QMS).
//
// PROTOTIPE — mati secara default.
//   IDP_LOGIN_ENABLED=1  → endpoint /api/auth/idp/* aktif
//   selain itu           → kedua endpoint membalas 404, login lokal tetap
//                          satu-satunya jalan masuk (perilaku lama utuh).
//
// Semua nilai dibaca di server; tidak ada yang berprefix NEXT_PUBLIC_, jadi
// client secret tidak pernah sampai ke browser.

export type PeranIdp = "superadmin" | "admin" | "user";

const PERAN_SAH: PeranIdp[] = ["superadmin", "admin", "user"];

export interface KonfigIdp {
  issuer: string;
  clientId: string;
  clientSecret: string | null;
  redirectUri: string;
  scope: string;
  /** Nama klaim yang berisi peran dari penyedia identitas. */
  roleClaim: string;
  /** Pemetaan peran IdP → peran lokal. */
  roleMap: Partial<Record<string, PeranIdp>>;
  /** Dipakai bila klaim peran tidak ada / tidak cocok. null = tolak. */
  defaultRole: PeranIdp | null;
  /**
   * Izinkan callback MEMBUAT akun Supabase baru dan MENYETEL peran dari klaim
   * IdP. false (bawaan) = akun dan perannya harus sudah disiapkan lebih dulu;
   * callback menolak dengan galat jelas alih-alih berubah diam-diam.
   */
  izinkanProvision: boolean;
}

function env(nama: string): string {
  return (process.env[nama] ?? "").trim();
}

/** Apakah prototipe login eksternal dinyalakan lewat env? */
export function idpAktif(): boolean {
  return env("IDP_LOGIN_ENABLED") === "1";
}

function bacaPeran(nilai: string): PeranIdp {
  const v = nilai.trim() as PeranIdp;
  if (!PERAN_SAH.includes(v)) {
    throw new Error(
      `IDP_ROLE_MAP berisi peran lokal tidak dikenal: "${nilai}". ` +
        `Nilai yang sah: ${PERAN_SAH.join(", ")}.`
    );
  }
  return v;
}

function bacaRoleMap(mentah: string): Partial<Record<string, PeranIdp>> {
  if (!mentah) return {};
  let json: unknown;
  try {
    json = JSON.parse(mentah);
  } catch {
    throw new Error(
      'IDP_ROLE_MAP harus berupa JSON, mis. {"platform-admin":"superadmin","pustakawan":"admin"}.'
    );
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new Error("IDP_ROLE_MAP harus berupa objek JSON.");
  }
  const hasil: Partial<Record<string, PeranIdp>> = {};
  for (const [kunci, nilai] of Object.entries(json as Record<string, unknown>)) {
    if (typeof nilai !== "string") {
      throw new Error(`IDP_ROLE_MAP["${kunci}"] harus berupa string peran lokal.`);
    }
    hasil[kunci] = bacaPeran(nilai);
  }
  return hasil;
}

/**
 * Baca konfigurasi IdP. Melempar Error dengan pesan "belum dikonfigurasi" bila
 * ada yang kurang — `jalankan()` mengubahnya menjadi 503, bukan 500.
 */
export function konfigIdp(): KonfigIdp {
  const issuer = env("IDP_ISSUER").replace(/\/+$/, "");
  const clientId = env("IDP_CLIENT_ID");
  const redirectUri = env("IDP_REDIRECT_URI");

  if (!issuer || !clientId || !redirectUri) {
    throw new Error(
      "Login eksternal belum dikonfigurasi: isi IDP_ISSUER, IDP_CLIENT_ID, dan " +
        "IDP_REDIRECT_URI di .env.local (lihat .env.example)."
    );
  }

  const defaultRoleMentah = env("IDP_DEFAULT_ROLE");

  return {
    issuer,
    clientId,
    clientSecret: env("IDP_CLIENT_SECRET") || null,
    redirectUri,
    scope: env("IDP_SCOPE") || "openid email profile",
    roleClaim: env("IDP_ROLE_CLAIM") || "roles",
    roleMap: bacaRoleMap(env("IDP_ROLE_MAP")),
    defaultRole: defaultRoleMentah ? bacaPeran(defaultRoleMentah) : null,
    izinkanProvision: env("IDP_ALLOW_PROVISION") === "1",
  };
}
