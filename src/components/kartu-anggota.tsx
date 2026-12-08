"use client";

import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui";
import { payloadQrAnggota, statusAnggota } from "@/lib/kartu";
import { svgCode128 } from "@/lib/barcode-kartu";

/** Data minimal yang dibutuhkan pratinjau kartu keanggotaan. */
export type DataKartuAnggota = {
  nama: string;
  nomorAnggota: string;
  jenis: string;
  bergabungPada?: string;
  aktif: boolean;
  foto?: string | null;
  /** Identitas akademik: tampil sebagai pil hijau di bawah nomor anggota. */
  nis?: string | null;
  /** Sekolah/instansi asal anggota; pil kedua di baris yang sama. */
  instansi?: string | null;
};

const FORMAT_TANGGAL = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function tanggal(iso?: string): string {
  if (!iso) return "—";

  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);

  return Number.isNaN(date.getTime()) ? iso : FORMAT_TANGGAL.format(date);
}

type PilKartu = { label: string; nilai: string };

/**
 * Pratinjau kartu identitas anggota berukuran ID-1, dipakai popup kelola
 * anggota. Satu-satunya kode pada kartu adalah barcode Code 128 berisi nomor
 * anggota — dibaca barcode gun di meja sirkulasi maupun kios check-in.
 */
export function PratinjauKartuAnggota({
  anggota,
  namaPerpustakaan = "PustakaKu",
}: {
  anggota: DataKartuAnggota;
  namaPerpustakaan?: string;
}) {
  // Barcode disimpan bersama nomor asalnya: kartu yang nomornya berganti tidak
  // sempat menampilkan barcode anggota lain sebelum yang baru selesai dibuat,
  // dan tidak perlu setState sinkron di dalam effect.
  const [barcode, setBarcode] = useState<{ nomor: string; svg: string } | null>(
    null
  );

  let nomorAktif: string | null = null;

  try {
    nomorAktif = payloadQrAnggota(anggota.nomorAnggota);
  } catch {
    // Nomor belum berformat AGT-xxxx (mis. masih berupa id): tampilkan
    // placeholder, bukan galat halaman.
    nomorAktif = null;
  }

  const gambarBarcode =
    nomorAktif && barcode?.nomor === nomorAktif ? barcode.svg : null;

  // Pil identitas akademik lebih dulu; tanpa NIS/instansi, kartu memakai data
  // yang selalu ada agar barisnya tidak kosong.
  const pilIdentitas: PilKartu[] = [];
  if (anggota.nis) {
    pilIdentitas.push({ label: "NIS", nilai: anggota.nis });
  }
  if (anggota.instansi) {
    pilIdentitas.push({ label: "INSTANSI", nilai: anggota.instansi });
  }
  const pilKartu: PilKartu[] = pilIdentitas.length
    ? pilIdentitas
    : [
        { label: "JENIS", nilai: anggota.jenis },
        { label: "BERGABUNG", nilai: tanggal(anggota.bergabungPada) },
      ];

  useEffect(() => {
    // Anggota nonaktif tidak diberi kode aktif — kartunya ditandai bukan kartu valid.
    if (!anggota.aktif) return;

    let nomor: string;

    try {
      nomor = payloadQrAnggota(anggota.nomorAnggota);
    } catch {
      return;
    }

    let aktif = true;

    svgCode128(nomor)
      .then((svg) => {
        if (aktif) setBarcode({ nomor, svg });
      })
      .catch(() => {
        // Gagal membuat barcode: placeholder tetap tampil.
      });

    return () => {
      aktif = false;
    };
  }, [anggota.nomorAnggota, anggota.aktif]);

  return (
    <article
      className={`membership-card ${anggota.aktif ? "" : "membership-card-inactive"}`}
      aria-label={`Kartu keanggotaan ${anggota.nama}`}
    >
      {!anggota.aktif && (
        <div className="membership-inactive-banner" role="status">
          NONAKTIF — BUKAN KARTU VALID
        </div>
      )}

      <div className="membership-card-head">
        <div className="membership-logo" aria-hidden="true">
          <span className="membership-logo-q">Q</span>
        </div>

        <div className="min-w-0">
          <div className="membership-library-name">{namaPerpustakaan}</div>
          <div className="membership-caption">KARTU KEANGGOTAAN</div>
        </div>

        <span
          className={`membership-status ${anggota.aktif ? "" : "membership-status-inactive"}`}
        >
          {statusAnggota(anggota)}
        </span>
      </div>

      <div className="membership-card-body">
        <Avatar
          nama={anggota.nama}
          foto={anggota.foto}
          className="membership-avatar"
        />

        <div className="membership-details">
          <div className="membership-name">{anggota.nama}</div>
          <div className="membership-label">NOMOR ANGGOTA</div>
          <div className="membership-number">{anggota.nomorAnggota}</div>

          {/* Pil identitas seperti pada kartu fisik: NIS di kiri, instansi di
              kanan. Bila keduanya belum ada, baris yang sama diisi data
              keanggotaan (jenis & tanggal bergabung) supaya tidak tersisa
              lubang kosong di bawah nomor anggota — kartu tetap rapi tanpa
              mengubah tampilan saat NIS/instansi tersedia. */}
          <div className="membership-pills">
            {pilKartu.map((pil) => (
              <span className="membership-pill" key={pil.label}>
                <span className="membership-pill-label">{pil.label}</span>
                <span className="membership-pill-value">{pil.nilai}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="membership-card-foot">
        {gambarBarcode ? (
          <span
            className="membership-barcode"
            role="img"
            aria-label={`Barcode nomor anggota ${anggota.nomorAnggota}`}
            dangerouslySetInnerHTML={{ __html: gambarBarcode }}
          />
        ) : (
          <span className="membership-barcode membership-barcode-kosong">
            {anggota.aktif ? "Membuat barcode…" : "Barcode dinonaktifkan"}
          </span>
        )}

        <span className="membership-foot-note">
          Pindai barcode untuk melayani anggota. Check-in tetap divalidasi oleh
          server.
        </span>
      </div>
    </article>
  );
}
