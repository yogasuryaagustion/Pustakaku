// PROTOTIPE login eksternal — langkah 1: arahkan pengguna ke penyedia identitas.
//
// GET /api/auth/idp/mulai            → halaman masuk penyedia
// GET /api/auth/idp/mulai?next=/katalog → kembali ke path itu setelah berhasil
//
// Mati secara default: tanpa IDP_LOGIN_ENABLED=1 endpoint ini membalas 404,
// sehingga /login lokal tetap satu-satunya jalan masuk.

import { cookies } from "next/headers";
import { galat, jalankan } from "@/lib/supabase/konteks";
import { idpAktif, konfigIdp } from "@/lib/idp/config";
import { acakPanjang, buatPkce, penemuanOidc } from "@/lib/idp/oidc";

const UMUR_COOKIE = 10 * 60; // detik — cukup untuk bolak-balik ke penyedia

function originAman(request: Request): URL {
  return new URL(request.url);
}

/** Hanya path internal yang boleh dipakai sebagai tujuan setelah masuk. */
function tujuanAman(mentah: string | null): string {
  if (!mentah) return "/dashboard";
  if (!mentah.startsWith("/") || mentah.startsWith("//")) return "/dashboard";
  return mentah;
}

export async function GET(request: Request) {
  if (!idpAktif()) {
    return galat("Login eksternal tidak diaktifkan.", 404);
  }

  return jalankan(async () => {
    const k = konfigIdp();
    const oidc = await penemuanOidc(k.issuer);

    const state = acakPanjang(32);
    const nonce = acakPanjang(32);
    const { verifier, challenge } = buatPkce();
    const next = tujuanAman(originAman(request).searchParams.get("next"));

    const aman = originAman(request).protocol === "https:";
    const simpan = await cookies();
    const opsi = {
      httpOnly: true,
      sameSite: "lax" as const,
      path: "/",
      maxAge: UMUR_COOKIE,
      secure: aman,
    };
    simpan.set("idp_state", state, opsi);
    simpan.set("idp_nonce", nonce, opsi);
    simpan.set("idp_verifier", verifier, opsi);
    simpan.set("idp_next", next, opsi);

    const url = new URL(oidc.authorization_endpoint);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", k.clientId);
    url.searchParams.set("redirect_uri", k.redirectUri);
    url.searchParams.set("scope", k.scope);
    url.searchParams.set("state", state);
    url.searchParams.set("nonce", nonce);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");

    return Response.redirect(url.toString(), 302);
  });
}
