// Preferensi tema terang/gelap PustakaKu.
//
// Nilai disimpan di localStorage dan diterapkan sebagai [data-theme] pada
// <html>. Script kecil di layout menjalankan aturan yang sama SEBELUM paint
// agar tidak ada kedipan tema saat muat ulang; modul ini dipakai tombol tema
// di AppShell.
//
// PENTING: key dan fallback di sini harus sinkron dengan INIT_TEMA di
// src/app/layout.tsx.

export const KEY_TEMA = "pustakaku-tema";

export type Tema = "light" | "dark";

// Event lokal: toggle di satu tempat membuat semua tombol tema lain ikut
// memperbarui ikonnya. "storage" menangani tab lain yang mengubah tema.
const EVENT = "pustakaku:tema";

/** Tema yang sedang aktif pada <html> (atribut sudah dipasang pra-paint). */
export function temaAktif(): Tema {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** Terapkan tema, simpan pilihan, lalu beri tahu pelanggan. */
export function terapkanTema(t: Tema): void {
  document.documentElement.dataset.theme = t;
  try {
    window.localStorage.setItem(KEY_TEMA, t);
  } catch {
    // Mode privat / penyimpanan penuh: tema tetap berlaku untuk sesi ini.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Langganan perubahan tema (toggle lokal maupun tab lain). */
export function langgananTema(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
