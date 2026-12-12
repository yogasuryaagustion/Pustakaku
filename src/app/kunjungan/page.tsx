"use client";

import { MonitoringKunjungan } from "@/components/monitoring-kunjungan";

// Halaman penuh tetap tersedia lewat URL /kunjungan, tetapi menunya sudah
// digabung ke "Laporan" (tab Kunjungan & Presensi). Isinya komponen bersama.
export default function MonitoringKunjunganPage() {
  return <MonitoringKunjungan />;
}
