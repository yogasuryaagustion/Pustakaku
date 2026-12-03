import { redirect } from "next/navigation";

// Katalog dan inventaris kini benar-benar satu halaman di /katalog.
export default function HalamanInventaris() {
  redirect("/katalog");
}
