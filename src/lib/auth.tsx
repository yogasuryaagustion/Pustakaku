"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import { apiFetch } from "./api";
import { cekIzin, peranEfektif } from "./akses";
import { ambilKebijakan, useKebijakan } from "./kebijakan";
import { lupakanBootstrap, muatBootstrap } from "./bootstrap";

// === Autentikasi: Supabase Auth =============================================
// Kata sandi dikelola sepenuhnya oleh Supabase Auth (bcrypt di server mereka).
// Hash SHA-256 buatan aplikasi lama TIDAK dibawa ke database — akun lama
// dibuat ulang lewat halaman /admin/migrasi dengan sandi sementara.
//
// Sesi disimpan sebagai cookie oleh @supabase/ssr; klien di sini hanya membaca
// hasil /api/auth/* sehingga tidak ada token yang disimpan di JavaScript.

// Peran aplikasi (nilainya identik dengan kolom profiles.peran di database).
// Super Admin = pengelola sistem; Admin = petugas operasional; user = anggota.
export type Peran = "admin" | "user" | "superadmin";

export interface Pengguna {
  id: string;
  nama: string;
  email: string;
  /** Selalu kosong — Supabase Auth tidak mengekspos sandi/hash ke aplikasi. */
  sandiHash: string;
  peran: Peran;
  anggotaId?: string;
  dibuatPada: string;
}

export type HasilAuth = { ok: boolean; pesan: string };

// Penanda keluar yang disengaja pengguna. AppShell memakainya agar setelah
// keluar tidak menyisipkan ?dari=<halaman terakhir> ke /login — tanpa ini,
// masuk berikutnya akan kembali ke halaman terakhir (mis. /panel/profil)
// alih-alih ke beranda peran (dashboard).
let keluarDisengaja = false;

export function tandaiKeluarDisengaja() {
  keluarDisengaja = true;
}

/** Baca sekaligus bersihkan penanda keluar. */
export function ambilKeluarDisengaja() {
  const nilai = keluarDisengaja;
  keluarDisengaja = false;
  return nilai;
}

export interface InputKartu {
  nama?: string;
  email?: string;
  telepon?: string;
  alamat?: string;
  jenis?: string;
  foto?: string | null;
}

interface Snapshot {
  pengguna: Pengguna | null;
  /** Daftar semua akun — hanya diisi untuk sesi admin (halaman Kelola Akun). */
  daftar: Pengguna[];
  siap: boolean;
}

const SNAPSHOT_SERVER: Snapshot = { pengguna: null, daftar: [], siap: false };

let snapshot: Snapshot = SNAPSHOT_SERVER;
let diminta = false;
const pendengar = new Set<() => void>();

function beritahu() {
  pendengar.forEach((fn) => fn());
}

function pesanApi(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && typeof (e as Error).message === "string") {
    return (e as Error).message;
  }
  return "Tidak bisa terhubung ke server. Periksa koneksi Anda.";
}

async function muatSesi(): Promise<void> {
  // Sesi ikut dikirim /api/bootstrap, jadi halaman tidak perlu request
  // terpisah hanya untuk mengetahui siapa yang sedang masuk.
  try {
    const { pengguna } = await muatBootstrap();
    snapshot = { ...snapshot, pengguna: pengguna ?? null, siap: true };
    // Daftar akun hanya untuk Super Admin — /api/akun menolak peran lain.
    if (pengguna?.peran === "superadmin") await muatDaftar();
    else snapshot = { ...snapshot, daftar: [] };
  } catch {
    // Bootstrap gagal total: pakai endpoint sesi tunggal seperti sebelumnya.
    try {
      const { pengguna } = await apiFetch<{ pengguna: Pengguna | null }>("/api/auth/sesi");
      snapshot = { ...snapshot, pengguna: pengguna ?? null, siap: true };
      if (pengguna?.peran === "superadmin") await muatDaftar();
      else snapshot = { ...snapshot, daftar: [] };
    } catch (e) {
      snapshot = { ...snapshot, pengguna: null, siap: true };
      console.warn("[auth] sesi gagal dimuat:", pesanApi(e));
    }
  }
  beritahu();
}

async function muatDaftar(): Promise<void> {
  try {
    const { akun } = await apiFetch<{ akun: Pengguna[] }>("/api/akun");
    snapshot = { ...snapshot, daftar: Array.isArray(akun) ? akun : [] };
  } catch (e) {
    console.warn("[auth] daftar akun gagal dimuat:", pesanApi(e));
  }
  beritahu();
}

function langganan(kembali: () => void): () => void {
  pendengar.add(kembali);
  if (!diminta) {
    diminta = true;
    void muatSesi();
  }
  return () => {
    pendengar.delete(kembali);
  };
}

function ambilSnapshot(): Snapshot {
  return snapshot;
}

function setPengguna(p: Pengguna | null, daftar?: Pengguna[]) {
  // Identitas berubah: hasil bootstrap lama (dibaca dengan sesi sebelumnya)
  // tidak boleh dipakai ulang.
  lupakanBootstrap();
  snapshot = {
    pengguna: p,
    daftar: daftar ?? (p?.peran === "superadmin" ? snapshot.daftar : []),
    siap: true,
  };
  beritahu();
}

// Aktor untuk jejak aktivitas: pengguna yang sedang masuk, dibaca langsung dari
// snapshot sesi sehingga bisa dipakai di mana saja tanpa menerima konteks.
export function aktorSesi(): { nama: string; peran: string; anggotaId?: string } {
  const s = snapshot;
  const u = s.pengguna;
  return { nama: u?.nama ?? "Tamu", peran: u?.peran ?? "-", anggotaId: u?.anggotaId };
}

interface AuthState {
  pengguna: Pengguna[];
  sedangMasuk: Pengguna | null;
  siap: boolean;
  daftar: (input: {
    nama: string;
    email: string;
    sandi: string;
    anggota?: InputKartu;
    setuju?: boolean;
  }) => Promise<HasilAuth & { pengguna?: Pengguna | null }>;
  masuk: (email: string, sandi: string) => Promise<HasilAuth & { pengguna?: Pengguna }>;
  keluar: () => void;
  ubahProfil: (patch: { nama?: string; email?: string }) => Promise<HasilAuth>;
  gantiSandi: (sandiLama: string, sandiBaru: string, ulangiSandi: string) => Promise<HasilAuth>;

  // Manajemen akun — khusus dipanggil dari panel admin.
  buatAkun: (input: {
    nama: string;
    email: string;
    sandi: string;
    peran: Peran;
    anggotaId?: string;
  }) => Promise<HasilAuth>;
  resetSandi: (id: string, sandiBaru: string) => Promise<HasilAuth>;
  /** Ganti peran akun yang sudah ada (Super Admin / Admin / Anggota). */
  ubahPeran: (id: string, peran: Peran) => Promise<HasilAuth>;
  hapusAkun: (id: string) => Promise<HasilAuth>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const s = useSyncExternalStore(langganan, ambilSnapshot, () => SNAPSHOT_SERVER);

  const daftar = useCallback<AuthState["daftar"]>(async (input) => {
    try {
      const res = await apiFetch<{ ok: boolean; pesan: string; pengguna?: Pengguna | null }>(
        "/api/auth/daftar",
        { method: "POST", body: input }
      );
      if (res.pengguna) setPengguna(res.pengguna);
      return {
        ok: true,
        pesan: res.pesan || "Pendaftaran berhasil.",
        pengguna: res.pengguna ?? null,
      };
    } catch (e) {
      return { ok: false, pesan: pesanApi(e) };
    }
  }, []);

  const masuk = useCallback<AuthState["masuk"]>(async (email, sandi) => {
    try {
      const res = await apiFetch<{ pengguna: Pengguna; pesan: string }>("/api/auth/masuk", {
        method: "POST",
        body: { email, sandi },
      });
      setPengguna(res.pengguna);
      if (res.pengguna.peran === "superadmin") void muatDaftar();
      return {
        ok: true,
        pesan: res.pesan || `Selamat datang, ${res.pengguna.nama}.`,
        pengguna: res.pengguna,
      };
    } catch (e) {
      return { ok: false, pesan: pesanApi(e) };
    }
  }, []);

  const keluar = useCallback(() => {
    // Tandai keluar yang disengaja: setelah ini /login dibuka tanpa ?dari,
    // sehingga login berikutnya menuju beranda peran, bukan halaman terakhir.
    tandaiKeluarDisengaja();
    // Bersihkan sesi lokal lebih dulu agar UI langsung berpindah,
    // lalu akhiri sesi cookie di server (bila jaringan putus, sesi kedaluwarsa
    // sendiri lewat cookie).
    setPengguna(null, []);
    void apiFetch("/api/auth/keluar", { method: "POST" }).catch(() => undefined);
  }, []);

  const ubahProfil = useCallback<AuthState["ubahProfil"]>(async (patch) => {
    try {
      const res = await apiFetch<{ pengguna: Pengguna; pesan: string }>("/api/profil", {
        method: "PATCH",
        body: patch,
      });
      setPengguna(res.pengguna, res.pengguna.peran === "superadmin" ? snapshot.daftar : []);
      return { ok: true, pesan: res.pesan || "Profil diperbarui." };
    } catch (e) {
      return { ok: false, pesan: pesanApi(e) };
    }
  }, []);

  const gantiSandi = useCallback<AuthState["gantiSandi"]>(async (sandiLama, sandiBaru, ulangiSandi) => {
    try {
      const res = await apiFetch<{ ok: boolean; pesan: string }>("/api/profil/sandi", {
        method: "PATCH",
        body: { sandiLama, sandiBaru, ulangiSandi },
      });
      return { ok: true, pesan: res.pesan || "Kata sandi berhasil diperbarui." };
    } catch (e) {
      return { ok: false, pesan: pesanApi(e) };
    }
  }, []);

  const buatAkun = useCallback<AuthState["buatAkun"]>(async (input) => {
    try {
      const res = await apiFetch<{ akun: Pengguna; pesan: string }>("/api/akun", {
        method: "POST",
        body: input,
      });
      await muatDaftar();
      return { ok: true, pesan: res.pesan || "Akun dibuat." };
    } catch (e) {
      return { ok: false, pesan: pesanApi(e) };
    }
  }, []);

  const resetSandi = useCallback<AuthState["resetSandi"]>(async (id, sandiBaru) => {
    try {
      const res = await apiFetch<{ ok: boolean; pesan: string }>(`/api/akun/${id}`, {
        method: "PATCH",
        body: { sandiBaru },
      });
      return { ok: true, pesan: res.pesan || "Kata sandi diperbarui." };
    } catch (e) {
      return { ok: false, pesan: pesanApi(e) };
    }
  }, []);

  const ubahPeran = useCallback<AuthState["ubahPeran"]>(async (id, peran) => {
    try {
      const res = await apiFetch<{ ok: boolean; pesan: string }>(`/api/akun/${id}`, {
        method: "PATCH",
        body: { peran },
      });
      // Muat ulang daftar akun supaya tabel, hitungan peran, dan filter
      // langsung mencerminkan peran baru.
      await muatDaftar();
      return { ok: true, pesan: res.pesan || "Peran akun diperbarui." };
    } catch (e) {
      return { ok: false, pesan: pesanApi(e) };
    }
  }, []);

  const hapusAkun = useCallback<AuthState["hapusAkun"]>(async (id) => {
    try {
      const res = await apiFetch<{ ok: boolean; pesan: string }>(`/api/akun/${id}`, {
        method: "DELETE",
      });
      snapshot = { ...snapshot, daftar: snapshot.daftar.filter((x) => x.id !== id) };
      beritahu();
      return { ok: true, pesan: res.pesan || "Akun dihapus." };
    } catch (e) {
      return { ok: false, pesan: pesanApi(e) };
    }
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      pengguna: s.daftar,
      sedangMasuk: s.pengguna,
      siap: s.siap,
      daftar,
      masuk,
      keluar,
      ubahProfil,
      gantiSandi,
      buatAkun,
      resetSandi,
      ubahPeran,
      hapusAkun,
    }),
    [s, daftar, masuk, keluar, ubahProfil, gantiSandi, buatAkun, resetSandi, ubahPeran, hapusAkun]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth harus dipakai di dalam AuthProvider");
  return ctx;
}

/**
 * Izin untuk peran sesi berjalan (tamu bila tidak ada sesi), mengikuti kebijakan
 * yang disimpan lewat /admin/akses. Dipakai untuk menampilkan/menyembunyikan
 * tombol & fitur; mutasi data tetap dijaga guard di server + RLS.
 */
export function useBoleh(izinId: string): boolean {
  const { sedangMasuk } = useAuth();
  const kebijakan = useKebijakan();
  return cekIzin(kebijakan, peranEfektif(sedangMasuk?.peran), izinId);
}

export { ambilKebijakan };
