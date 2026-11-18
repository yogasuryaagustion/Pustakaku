import { redirect } from "next/navigation";

// Halaman inventaris kini menjadi tab di Katalog & Inventaris. URL lama
// diarahkan ke tab tersebut supaya header dan tab Katalog tetap tampil,
// sehingga petugas bisa berpindah kembali ke Katalog Buku tanpa kehilangan
// konteks halaman.
export default function HalamanInventaris() {
  redirect("/katalog?tab=inventaris");
}
