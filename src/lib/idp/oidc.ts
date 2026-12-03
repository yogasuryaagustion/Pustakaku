// Alur OIDC minimal untuk prototipe login eksternal: PKCE, penemuan endpoint,
// penukaran kode, dan verifikasi id_token (RS256) dengan JWKS milik penyedia.
//
// Sengaja tanpa dependensi baru: verifikasi tanda tangan memakai `node:crypto`.
// Algoritma selain RS256 ditolak dengan pesan jelas (mayoritas penyedia —
// Google, Auth0, Keycloak — memakai RS256).

import { createHash, createPublicKey, randomBytes, verify as verifikasi } from "node:crypto";

const TTL_PENEMUAN_MS = 10 * 60_000;
const TTL_JWKS_MS = 10 * 60_000;
const TOLERANSI_WAKTU_DETIK = 60;

export interface PenemuanOidc {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

interface KunciJwks {
  kty: string;
  kid?: string;
  use?: string;
  alg?: string;
  n?: string;
  e?: string;
}

const cachePenemuan = new Map<string, { nilai: PenemuanOidc; kedaluwarsa: number }>();
const cacheJwks = new Map<string, { nilai: KunciJwks[]; kedaluwarsa: number }>();

function dasar64url(bufer: Buffer): string {
  return bufer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function dariBase64url(teks: string): Buffer {
  return Buffer.from(teks.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/** String acak aman untuk state/nonce/verifier PKCE. */
export function acakPanjang(byte = 32): string {
  return dasar64url(randomBytes(byte));
}

export function buatPkce(): { verifier: string; challenge: string } {
  const verifier = acakPanjang(32);
  const challenge = dasar64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

async function ambilJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) {
    throw new Error(`Penyedia identitas menolak permintaan (${res.status}) pada ${url}.`);
  }
  return res.json();
}

/** Metadata OIDC (authorization/token/jwks) dengan cache 10 menit. */
export async function penemuanOidc(issuer: string): Promise<PenemuanOidc> {
  const kini = Date.now();
  const tersimpan = cachePenemuan.get(issuer);
  if (tersimpan && tersimpan.kedaluwarsa > kini) return tersimpan.nilai;

  const data = (await ambilJson(`${issuer}/.well-known/openid-configuration`)) as PenemuanOidc;
  if (!data?.authorization_endpoint || !data?.token_endpoint || !data?.jwks_uri) {
    throw new Error("Metadata OIDC penyedia tidak lengkap (authorization/token/jwks).");
  }
  cachePenemuan.set(issuer, { nilai: data, kedaluwarsa: kini + TTL_PENEMUAN_MS });
  return data;
}

async function kunciJwks(uri: string): Promise<KunciJwks[]> {
  const kini = Date.now();
  const tersimpan = cacheJwks.get(uri);
  if (tersimpan && tersimpan.kedaluwarsa > kini) return tersimpan.nilai;

  const data = (await ambilJson(uri)) as { keys?: KunciJwks[] };
  const kunci = Array.isArray(data?.keys) ? data.keys : [];
  if (kunci.length === 0) throw new Error("JWKS penyedia identitas kosong.");
  cacheJwks.set(uri, { nilai: kunci, kedaluwarsa: kini + TTL_JWKS_MS });
  return kunci;
}

export interface KlaimIdToken {
  iss: string;
  aud: string | string[];
  sub: string;
  exp: number;
  iat?: number;
  nbf?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  preferred_username?: string;
  [kunci: string]: unknown;
}

export interface OpsiVerifikasi {
  issuer: string;
  clientId: string;
  /** Nonce yang dikirim saat authorize; wajib cocok. */
  nonce: string;
  jwksUri: string;
}

/**
 * Verifikasi id_token: tanda tangan RS256 + iss/aud/exp/nonce.
 * Melempar Error berbahasa Indonesia bila ada yang tidak cocok.
 */
export async function verifikasiIdToken(
  idToken: string,
  opsi: OpsiVerifikasi
): Promise<KlaimIdToken> {
  const bagian = idToken.split(".");
  if (bagian.length !== 3) throw new Error("id_token tidak berformat JWT.");

  let header: { alg?: string; kid?: string };
  let klaim: KlaimIdToken;
  try {
    header = JSON.parse(dariBase64url(bagian[0]).toString("utf8"));
    klaim = JSON.parse(dariBase64url(bagian[1]).toString("utf8"));
  } catch {
    throw new Error("id_token tidak bisa dibaca.");
  }

  if (header.alg !== "RS256") {
    throw new Error(
      `Algoritma id_token "${header.alg ?? "tidak dikenal"}" belum didukung prototipe (hanya RS256).`
    );
  }

  const daftar = await kunciJwks(opsi.jwksUri);
  const jwk =
    daftar.find((k) => k.kid === header.kid && k.kty === "RSA") ??
    daftar.find((k) => k.kty === "RSA" && k.use !== "enc");
  if (!jwk) throw new Error("Kunci publik untuk id_token tidak ditemukan di JWKS.");

  const kunciPublik = createPublicKey({ key: jwk as unknown as Record<string, unknown>, format: "jwk" });
  const sah = verifikasi(
    "RSA-SHA256",
    Buffer.from(`${bagian[0]}.${bagian[1]}`),
    kunciPublik,
    dariBase64url(bagian[2])
  );
  if (!sah) throw new Error("Tanda tangan id_token tidak sah.");

  if (klaim.iss !== opsi.issuer) {
    throw new Error(`Issuer id_token tidak cocok (${klaim.iss ?? "kosong"}).`);
  }

  const aud = Array.isArray(klaim.aud) ? klaim.aud : [klaim.aud];
  if (!aud.includes(opsi.clientId)) {
    throw new Error("Audience id_token bukan client PustakaKu.");
  }

  const sekarang = Math.floor(Date.now() / 1000);
  if (typeof klaim.exp !== "number" || klaim.exp + TOLERANSI_WAKTU_DETIK < sekarang) {
    throw new Error("id_token sudah kedaluwarsa.");
  }
  if (typeof klaim.iat === "number" && klaim.iat - TOLERANSI_WAKTU_DETIK > sekarang) {
    throw new Error("Waktu terbit id_token tidak wajar.");
  }
  if (typeof klaim.nbf === "number" && klaim.nbf - TOLERANSI_WAKTU_DETIK > sekarang) {
    throw new Error("id_token belum berlaku.");
  }
  if (!klaim.nonce || klaim.nonce !== opsi.nonce) {
    throw new Error("Nonce id_token tidak cocok — kemungkinan token dipakai ulang.");
  }

  return klaim;
}

export interface TokenIdp {
  idToken: string;
  accessToken?: string;
}

/** Tukar authorization code menjadi token di token_endpoint. */
export async function tukarKode(
  opsi: {
    tokenEndpoint: string;
    clientId: string;
    clientSecret: string | null;
    redirectUri: string;
    codeVerifier: string;
  },
  kode: string
): Promise<TokenIdp> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: kode,
    redirect_uri: opsi.redirectUri,
    client_id: opsi.clientId,
    code_verifier: opsi.codeVerifier,
  });
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
    accept: "application/json",
  };
  // Penyedia yang mewajibkan autentikasi klien memakai HTTP Basic.
  if (opsi.clientSecret) {
    headers.authorization =
      "Basic " + Buffer.from(`${opsi.clientId}:${opsi.clientSecret}`).toString("base64");
  }

  const res = await fetch(opsi.tokenEndpoint, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const rincian = typeof data.error === "string" ? ` (${data.error})` : "";
    throw new Error(`Penukaran kode gagal${rincian}.`);
  }
  const idToken = typeof data.id_token === "string" ? data.id_token : "";
  if (!idToken) throw new Error("Penyedia identitas tidak mengirim id_token.");
  return {
    idToken,
    accessToken: typeof data.access_token === "string" ? data.access_token : undefined,
  };
}

/**
 * Ambil peran dari klaim sesuai IDP_ROLE_CLAIM. Mendukung:
 *   "roles": ["a","b"]  |  "roles": "a b"  |  "realm_access": { roles: [...] }
 */
export function bacaKlaimPeran(klaim: KlaimIdToken, namaKlaim: string): string[] {
  const mentah = klaim[namaKlaim];
  if (typeof mentah === "string") {
    return mentah
      .split(/[\s,]+/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  if (Array.isArray(mentah)) {
    return mentah.filter((v): v is string => typeof v === "string").map((v) => v.trim());
  }
  if (mentah && typeof mentah === "object") {
    const roles = (mentah as { roles?: unknown }).roles;
    if (Array.isArray(roles)) {
      return roles.filter((v): v is string => typeof v === "string").map((v) => v.trim());
    }
  }
  return [];
}
