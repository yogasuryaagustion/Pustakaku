// Mock penyedia identitas OIDC untuk MENGUJI jalur sukses login eksternal.
//
// Bukan untuk produksi: kunci RSA dibuat ulang setiap kali proses hidup dan
// semua authorization code disimpan di memori.
//
//   node scripts/uji-idp/mock-oidc.mjs
//   → http://127.0.0.1:4444  (issuer)
//
// Endpoint:
//   GET  /.well-known/openid-configuration
//   GET  /jwks                 kunci publik RS256 (kid: uji-1)
//   GET  /authorize            langsung membalas 302 + code ke redirect_uri
//   POST /token                menukar code (memverifikasi PKCE S256)
//
// Klaim id_token diatur lewat env:
//   MOCK_EMAIL (default uji-idp@example.com)
//   MOCK_NAME  (default "Petugas Uji IdP")
//   MOCK_SUB   (default "mock-user-1")
//   MOCK_ROLES (default "pustakawan"; pisahkan koma untuk beberapa peran)
//   MOCK_PORT  (default 4444)

import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_PORT ?? 4444);
const ISSUER = `http://127.0.0.1:${PORT}`;
const KID = "uji-1";

const EMAIL = process.env.MOCK_EMAIL ?? "uji-idp@example.com";
const NAME = process.env.MOCK_NAME ?? "Petugas Uji IdP";
const SUB = process.env.MOCK_SUB ?? "mock-user-1";
const ROLES = (process.env.MOCK_ROLES ?? "pustakawan")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const JWK = { ...publicKey.export({ format: "jwk" }), kid: KID, use: "sig", alg: "RS256" };

/** code → { nonce, challenge, redirectUri, clientId } */
const kode = new Map();

const b64url = (buf) => Buffer.from(buf).toString("base64url");
const sha256 = (teks) => b64url(createHash("sha256").update(teks).digest());

function idToken(nonce) {
  const sekarang = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: KID };
  const klaim = {
    iss: ISSUER,
    sub: SUB,
    aud: "pustakaku-uji",
    exp: sekarang + 300,
    iat: sekarang,
    nonce,
    email: EMAIL,
    email_verified: true,
    name: NAME,
    roles: ROLES,
  };
  const isi = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(klaim))}`;
  const tanda = sign("RSA-SHA256", Buffer.from(isi), privateKey);
  return `${isi}.${b64url(tanda)}`;
}

function kirimJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(body);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, ISSUER);

  if (url.pathname === "/.well-known/openid-configuration") {
    return kirimJson(res, 200, {
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/token`,
      jwks_uri: `${ISSUER}/jwks`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: ["openid", "email", "profile"],
    });
  }

  if (url.pathname === "/jwks") {
    return kirimJson(res, 200, { keys: [JWK] });
  }

  if (url.pathname === "/authorize" && req.method === "GET") {
    const p = url.searchParams;
    const redirectUri = p.get("redirect_uri") ?? "";
    const state = p.get("state") ?? "";
    const nonce = p.get("nonce") ?? "";
    const challenge = p.get("code_challenge") ?? "";

    if (p.get("response_type") !== "code") {
      return kirimJson(res, 400, { error: "unsupported_response_type" });
    }
    if (!redirectUri.startsWith("http://127.0.0.1:") && !redirectUri.startsWith("http://localhost:")) {
      return kirimJson(res, 400, { error: "invalid_redirect_uri" });
    }
    if (!nonce || !challenge || p.get("code_challenge_method") !== "S256") {
      return kirimJson(res, 400, { error: "invalid_request", error_description: "nonce/PKCE S256 wajib" });
    }

    const code = randomUUID();
    kode.set(code, {
      nonce,
      challenge,
      redirectUri,
      clientId: p.get("client_id") ?? "",
      dibuang: false,
    });

    const balik = new URL(redirectUri);
    balik.searchParams.set("code", code);
    balik.searchParams.set("state", state);
    console.log(`[mock-oidc] authorize → code ${code.slice(0, 8)}… untuk ${EMAIL} ${ROLES.join("|")}`);
    res.writeHead(302, { location: balik.toString(), "cache-control": "no-store" });
    return res.end();
  }

  if (url.pathname === "/token" && req.method === "POST") {
    let mentah = "";
    req.on("data", (c) => (mentah += c));
    req.on("end", () => {
      const p = new URLSearchParams(mentah);
      const code = p.get("code") ?? "";
      const verifier = p.get("code_verifier") ?? "";
      const catatan = kode.get(code);

      if (!catatan) return kirimJson(res, 400, { error: "invalid_grant" });
      if (catatan.dibuang) return kirimJson(res, 400, { error: "invalid_grant", error_description: "code sudah dipakai" });
      if (p.get("grant_type") !== "authorization_code") return kirimJson(res, 400, { error: "unsupported_grant_type" });
      if (p.get("redirect_uri") !== catatan.redirectUri) return kirimJson(res, 400, { error: "invalid_grant", error_description: "redirect_uri beda" });
      if (sha256(verifier) !== catatan.challenge) return kirimJson(res, 400, { error: "invalid_grant", error_description: "PKCE gagal" });

      catatan.dibuang = true;
      kode.delete(code);
      const token = idToken(catatan.nonce);
      console.log(`[mock-oidc] token → id_token RS256 untuk ${EMAIL}`);
      return kirimJson(res, 200, {
        access_token: `mock-access-${randomUUID()}`,
        token_type: "Bearer",
        expires_in: 300,
        id_token: token,
      });
    });
    return;
  }

  kirimJson(res, 404, { error: "not_found" });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[mock-oidc] issuer ${ISSUER}`);
  console.log(`[mock-oidc] subjek ${EMAIL} / peran IdP: ${ROLES.join(", ")}`);
});
