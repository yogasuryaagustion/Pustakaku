"use client";

import { useEffect, useRef, useState } from "react";
import { STATUS_BELUM_SELESAI, type Anggota, type Peminjaman } from "@/lib/types";
import { useLibrary, useHelper } from "@/lib/library-context";
import { useSistem } from "@/lib/sistem";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { Modal, rupiah, tanggalPanjang } from "@/components/ui";
import { cetakHTML, eskapHTML } from "@/lib/cetak";
import { Stepper, type TahapStepper } from "@/components/stepper";
import { totalDendaTertunggak } from "@/lib/denda";
import {
  cariSiswa,
  cocokPindaiSiswa,
  normalisasiKode,
} from "@/lib/akademik/cari";

type LangkahTransaksi = "anggota" | "buku" | "ringkasan" | "bukti";

// Empat tahap form pinjam; dipakai Stepper di atas isi modal agar status
// langkah (selesai / aktif / belum) terbaca seragam.
const TAHAPAN: Array<TahapStepper<LangkahTransaksi>> = [
  { id: "anggota", label: "Anggota" },
  { id: "buku", label: "Buku" },
  { id: "ringkasan", label: "Ringkasan" },
  { id: "bukti", label: "Bukti" },
];

type Item = {
  eksemplarId: string;
  nomorInventaris: string;
  bukuId: string;
  judul: string;
  /** Kode rak judul; ditampilkan saat ringkasan agar buku mudah diambil. */
  rak?: string;
};

/** Satu hasil pencarian siswa dari server (bentuk ringkas /api/siswa). */
type SaranSiswa = {
  id: string;
  nama: string;
  nis?: string;
  kelas?: string;
  nomorAnggota?: string;
  aktif: boolean;
  statusSiswa?: string;
};

type Pesan = {
  nada: "ok" | "galat";
  teks: string;
  /** Judul & nomor salinan untuk pesan sukses pindai buku. */
  judul?: string;
  nomor?: string;
};

type Receipt = {
  kode: string;
  judul: string;
  nomor: string | null;
  kembali: string;
};

const LABEL_STATUS_PINJAM: Record<Peminjaman["status"], string> = {
  "Menunggu Konfirmasi": "Menunggu konfirmasi",
  Dipinjam: "Dipinjam",
  "Menunggu Verifikasi Pengembalian": "Menunggu verifikasi kembali",
  Dikembalikan: "Dikembalikan",
  Terlambat: "Terlambat",
};

const LABEL_STATUS_SISWA: Record<string, string> = {
  aktif: "Aktif",
  nonaktif: "Nonaktif",
  lulus: "Lulus",
  keluar: "Keluar",
  pindah: "Pindah",
};

/** Jatuh tempo sudah lewat (akhir hari). */
function lewatTempo(iso: string): boolean {
  const t = new Date(`${iso}T23:59:59`);
  return !Number.isNaN(t.getTime()) && t.getTime() < Date.now();
}

function pesanApi(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && typeof (e as Error).message === "string") {
    return (e as Error).message;
  }
  return "Tidak bisa terhubung ke server. Periksa koneksi Anda.";
}

export function PeminjamanBarcode({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { anggota: daftarAnggota, buku, peminjaman, segarkanData } =
    useLibrary();
  const { cariAnggota } = useHelper();
  const sistem = useSistem();
  const toast = useToast();

  const [langkah, setLangkah] = useState<LangkahTransaksi>("anggota");
    const [kodeKartu, setKodeKartu] = useState("");
  // Kata kunci daftar saran, terpisah dari isi kolom pindai. Kolom pindai
  // selalu dikosongkan setelah Enter, sehingga sisa teks dari pindai yang
  // gagal tidak pernah tersambung ke pindai berikutnya.
  const [kataSiswa, setKataSiswa] = useState("");

  const [anggota, setAnggota] = useState<Anggota | null>(null);
  const [pesanAnggota, setPesanAnggota] = useState<Pesan | null>(null);
  // Kode kartu/NIS yang tidak cocok dengan data lokal. Ditampilkan sebagai
  // panel "Data siswa tidak tersedia" + tombol Cari manual, bukan sekadar
  // pesan galat kecil di bawah kolom.
  const [kodeTidakDikenal, setKodeTidakDikenal] = useState<string | null>(null);
  const inputAnggotaRef = useRef<HTMLInputElement>(null);
  // Hasil pencarian dari server; null berarti masih memakai saran lokal.
  const [saranServer, setSaranServer] = useState<SaranSiswa[] | null>(null);
  const [mencariSiswa, setMencariSiswa] = useState(false);
  const [galatCari, setGalatCari] = useState<string | null>(null);
  const [cart, setCart] = useState<Item[]>([]);
  const [kodeBuku, setKodeBuku] = useState("");
  const [pesanBuku, setPesanBuku] = useState<Pesan | null>(null);
  const [sedangScanBuku, setSedangScanBuku] = useState(false);
  const [kameraBuka, setKameraBuka] = useState(false);
  const [kameraAnggota, setKameraAnggota] = useState(false);
  const [lamaPinjam, setLamaPinjam] = useState(sistem.lamaPinjam);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<Receipt[]>([]);
  const [errorSubmit, setErrorSubmit] = useState<string | null>(null);

  // Validasi anggota saat dipilih. Nilai balik dipakai pemindai kartu untuk
  // langsung maju ke langkah Buku hanya bila kartu benar-benar sah.
  function pilihAnggota(id: string): boolean {
    setPesanAnggota(null);
    const a = cariAnggota(id);
    if (!a) {
      setAnggota(null);
      return false;
    }
    if (!a.aktif) {
      setAnggota(null);
      setPesanAnggota({
        nada: "galat",
        teks: `Anggota ${a.nama} (${a.nomorAnggota}) nonaktif — peminjaman tidak bisa dicatat.`,
      });
      return false;
    }
    const tertunggak = totalDendaTertunggak(peminjaman, a.id);
    if (tertunggak > 0) {
      setAnggota(null);
      setPesanAnggota({
        nada: "galat",
        teks: `Anggota ini masih memiliki denda tertunggak ${rupiah(tertunggak)}. Lunasi denda terlebih dahulu.`,
      });
      return false;
    }
    setAnggota(a);
    setKodeTidakDikenal(null);
    setPesanAnggota({ nada: "ok", teks: `${a.nama} · ${a.nomorAnggota}` });
    return true;
  }

  /** Lanjut mencari dengan kata kunci yang tadi dipindai (mode ketik). */
  function cariManual() {
    const kode = kodeTidakDikenal ?? "";
    // Kode tetap di kolom agar petugas bisa memperbaiki sebagian ketikan,
    // bukan mengetik ulang dari kosong.
    setKodeKartu(kode);
    setKataSiswa(kode);
    setKodeTidakDikenal(null);
    setPesanAnggota(null);
    window.setTimeout(() => {
      const input = inputAnggotaRef.current;
      input?.focus();
      input?.setSelectionRange(kode.length, kode.length);
    }, 50);
  }

  // Satu kolom untuk semua cara menemukan siswa:
  //   * pindai kartu → nomor anggota / UID RFID cocok persis
  //   * pindai NIS lengkap → NIS cocok persis
  //   * ketik nama atau NIS sebagian → saran siswa muncul di bawah kolom
  // Bila hanya satu siswa yang cocok, ia langsung dipilih; lebih dari satu
  // diserahkan ke petugas (tidak pernah menebak orang).
  async function pindaiKartu(kodeInput?: string) {
    const masukan = (kodeInput ?? kodeKartu).trim();
    if (!masukan) return;

    // Kolom pindai dikosongkan di SEMUA jalur (berhasil maupun gagal) supaya
    // pindai berikutnya selalu mulai dari kolom bersih. Kata kuncinya dipindah
    // ke `kataSiswa` bila perlu menampilkan daftar saran.
    setKodeKartu("");

    const kartu = daftarAnggota.find((a) => cocokPindaiSiswa(a, masukan));
    if (kartu) {
      // Kartu/NIS sah → langsung ke tahap buku tanpa klik "Lanjut ke Buku".
      if (pilihAnggota(kartu.id)) setLangkah("buku");
      setKataSiswa("");
      return;
    }

    const hasil = cariSiswa(daftarAnggota, masukan, 6);
    if (hasil.length === 1) {
      if (pilihAnggota(hasil[0].id)) setLangkah("buku");
      setKataSiswa("");
      return;
    }

    setAnggota(null);
    setKataSiswa(masukan);

    // Data lokal belum menemukan kandidat: tanya server sebelum menyatakan
    // kartu tidak dikenal (daftar di layar bisa tertinggal dari database).
    if (hasil.length === 0) {
      try {
        const res = await fetch(
          `/api/siswa?q=${encodeURIComponent(masukan)}&limit=6`,
          { headers: { Accept: "application/json" }, cache: "no-store" },
        );
        const data = (await res.json().catch(() => null)) as {
          siswa?: SaranSiswa[];
        } | null;

        if (res.ok && Array.isArray(data?.siswa) && data.siswa.length > 0) {
          setSaranServer(data.siswa);
          setKodeTidakDikenal(null);

          if (data.siswa.length === 1) {
            if (pilihAnggota(data.siswa[0].id)) setLangkah("buku");
            setKataSiswa("");
            setSaranServer(null);
            return;
          }

          setPesanAnggota({
            nada: "galat",
            teks: `${data.siswa.length} siswa cocok — pilih satu dari daftar di bawah.`,
          });
          return;
        }
      } catch {
        // Jaringan/server gagal: panel data tidak tersedia tetap ditampilkan
        // dengan tombol Cari manual agar alur tidak buntu.
      }

      setKodeTidakDikenal(masukan);
      setPesanAnggota(null);
      return;
    }

    setKodeTidakDikenal(null);
    setPesanAnggota({
      nada: "galat",
      teks: `${hasil.length} siswa cocok — pilih satu dari daftar di bawah.`,
    });
  }

  // Pindai barcode eksemplar.
  async function pindaiBuku(kodeRaw?: string) {
    const kode = (kodeRaw ?? kodeBuku).trim().toUpperCase();
    if (!kode || sedangScanBuku) return;
    setSedangScanBuku(true);
    setPesanBuku(null);
    try {
      const hasil = await apiFetch<{
        eksemplar: {
          id: string;
          bukuId: string;
          nomorInventaris: string;
          status: string;
          kondisiFisik: string;
        };
        buku: { id: string; judul: string; rak?: string };
      }>(`/api/eksemplar/cari?kode=${encodeURIComponent(kode)}`);

      if (
        hasil.eksemplar.status !== "tersedia" ||
        hasil.eksemplar.kondisiFisik === "hilang"
      ) {
        setPesanBuku({
          nada: "galat",
          teks: `Salinan ${hasil.eksemplar.nomorInventaris} berstatus ${hasil.eksemplar.status} — tidak bisa dipinjam.`,
        });
        // Kosongkan kolom agar kode yang gagal tidak tertinggal/terpindai ulang.
        setKodeBuku("");
        return;
      }

      if (cart.some((c) => c.eksemplarId === hasil.eksemplar.id)) {
        setPesanBuku({
          nada: "galat",
          teks: `Salinan ${hasil.eksemplar.nomorInventaris} sudah ada di daftar peminjaman.`,
        });
        setKodeBuku("");
        return;
      }

      setCart((prev) => [
        ...prev,
        {
          eksemplarId: hasil.eksemplar.id,
          nomorInventaris: hasil.eksemplar.nomorInventaris,
          bukuId: hasil.buku.id,
          judul: hasil.buku.judul,
          rak: hasil.buku.rak ?? "",
        },
      ]);
      setKodeBuku("");
      // Judul disimpan terpisah supaya panel sukses bisa menonjolkannya.
      setPesanBuku({
        nada: "ok",
        teks: "Masuk daftar pinjaman sementara.",
        judul: hasil.buku.judul,
        nomor: hasil.eksemplar.nomorInventaris,
      });
      // Barcode sah → otomatis lanjut ke Ringkasan tanpa klik tombol.
      setLangkah("ringkasan");
    } catch (error) {
      setPesanBuku({
        nada: "galat",
        teks: error instanceof Error ? error.message : "Barcode gagal dibaca.",
      });
      // Barcode salah/tidak terdaftar: kosongkan kolom supaya petugas bisa
      // langsung memindai salinan berikutnya.
      setKodeBuku("");
    } finally {
      setSedangScanBuku(false);
    }
    return;
  }

  // Hitung pinjaman aktif anggota (termasuk pengajuan yang menunggu
  // konfirmasi/verifikasi) agar batas pinjaman sama dengan hitungan server.
  const aktifAnggota = anggota
    ? peminjaman.filter(
        (p) =>
          p.anggotaId === anggota.id && STATUS_BELUM_SELESAI.includes(p.status),
      ).length
    : 0;
  // Pinjaman yang belum selesai dipakai untuk kartu siswa: judul, tahap, dan
  // jatuh temponya tampil sebelum petugas memindai buku berikutnya.
  const pinjamanAktif = anggota
    ? peminjaman.filter(
        (p) =>
          p.anggotaId === anggota.id && STATUS_BELUM_SELESAI.includes(p.status),
      )
    : [];

  const statusSiswa = anggota
    ? (anggota.statusSiswa ?? (anggota.aktif ? "aktif" : "nonaktif"))
    : "aktif";
  const nadaStatusSiswa =
    statusSiswa === "aktif"
      ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
      : statusSiswa === "lulus"
        ? "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]"
        : "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]";

  const maksPinjam = sistem.maksPinjaman ?? 3;
  const melebihiBatas = anggota
    ? aktifAnggota + cart.length > maksPinjam
    : false;

  // Cetak struk bukti peminjaman (ukuran kertas struk 80 mm) dari data bukti
  // yang sudah tersimpan pada respons server.
  function cetakStruk() {
    if (!anggota || receipt.length === 0) return;

    const baris = receipt
      .map(
        (r, i) =>
          `<tr><td>${i + 1}</td><td>${eskapHTML(r.judul)}</td><td>${eskapHTML(
            r.nomor ?? "-",
          )}</td><td>${eskapHTML(r.kode)}</td><td>${eskapHTML(
            tanggalPanjang(r.kembali),
          )}</td></tr>`,
      )
      .join("");

    const dicetak = new Date().toLocaleString("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
    });

    const html = `
      <h1>Bukti Peminjaman</h1>
      <div class="meta" style="text-align:center">
        <strong>${eskapHTML(sistem.nama)}</strong><br/>
        Dicetak: ${eskapHTML(dicetak)}
      </div>
      <div class="meta">
        Anggota: <strong>${eskapHTML(anggota.nama)}</strong><br/>
        Nomor: ${eskapHTML(anggota.nomorAnggota)}<br/>
        Jumlah: ${receipt.length} buku<br/>
        Lama pinjam: ${lamaPinjam} hari
      </div>
      <table>
        <thead>
          <tr><th>#</th><th>Judul</th><th>No. Inventaris</th><th>Kode Pinjam</th><th>Jatuh Tempo</th></tr>
        </thead>
        <tbody>${baris}</tbody>
      </table>
      <div class="meta">
        Denda keterlambatan: <strong>${eskapHTML(
          rupiah(sistem.dendaPerHari),
        )}/hari</strong> per buku.<br/>
        Simpan struk ini sebagai bukti peminjaman.
      </div>
      <div class="kaki" style="text-align:center">
        ${eskapHTML(sistem.nama)} · terima kasih
      </div>`;

    cetakHTML(
      html,
      `Bukti Peminjaman - ${anggota.nama}`,
      `
      @page { size: 80mm auto; margin: 4mm; }
      body { font-size: 9px; }
      h1 { font-size: 14px; text-align: center; margin-bottom: 6px; }
      .meta { font-size: 9px; margin-bottom: 6px; }
      table { font-size: 8px; margin-bottom: 6px; }
      th, td { padding: 3px 4px; }
      .kaki { margin-top: 8px; font-size: 8px; }
      `,
    );
  }

  async function konfirmasi() {
    if (!anggota || cart.length === 0) return;
    if (melebihiBatas) {
      toast.gagal(
        `Batas pinjaman ${maksPinjam} buku akan terlampaui (${aktifAnggota} aktif + ${cart.length} baru).`,
      );
      return;
    }
    setSubmitting(true);
    setErrorSubmit(null);
    const hasil: Receipt[] = [];
    const errors: string[] = [];
    for (const item of cart) {
      try {
        const res = await apiFetch<{ peminjaman: Peminjaman }>(
          "/api/peminjaman",
          {
            method: "POST",
            body: {
              bukuId: item.bukuId,
              anggotaId: anggota.id,
              lamaHari: lamaPinjam,
              eksemplarId: item.eksemplarId,
            },
          },
        );
        const p = res.peminjaman;
        hasil.push({
          kode: p.kodePinjam,
          judul: item.judul,
          nomor: item.nomorInventaris,
          kembali: p.tanggalKembali,
        });
      } catch (e) {
        errors.push(`${item.judul} (${item.nomorInventaris}): ${pesanApi(e)}`);
      }
    }
    setReceipt(hasil);
    if (errors.length > 0) {
      setErrorSubmit(errors.join("\n"));
      // Tanpa satu pun yang tersimpan, modal tetap di Ringkasan dan langkah
      // Bukti tidak pernah dibuka — tampilkan alasannya lewat toast supaya
      // tombol konfirmasi tidak terlihat seperti tidak bereaksi.
      if (hasil.length === 0) toast.gagal(`Gagal menyimpan: ${errors[0]}`);
    }
    setSubmitting(false);
    // Segarkan di latar belakang: memakai muatUlang akan mengosongkan cache,
    // halaman induk menampilkan layar memuat, dan modal (beserta bukti pinjam)
    // ikut hilang sebelum petugas membacanya.
    segarkanData(["buku", "peminjaman"]);
    if (hasil.length > 0) setLangkah("bukti");
  }

  const jatuhTempo = (() => {
    const tanggal = new Date();
    tanggal.setDate(tanggal.getDate() + (lamaPinjam || 0));
    return tanggal.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  })();

  // Pencarian siswa dijalankan di server dengan debounce 350 ms. Selama
  // menunggu, saran lokal langsung tampil agar petugas tidak melihat kolom
  // kosong; hasil server menggantikannya (termasuk NIS/kelas terbaru).
  const kataCari = !anggota ? kataSiswa.trim() : "";
  // Pencarian hanya aktif bila kata kunci cukup panjang. Dipakai efek di
  // bawah sekaligus tampilan, agar efek tidak perlu mengosongkan state.
  const cariSiswaAktif = normalisasiKode(kataCari).length >= 2;

  useEffect(() => {
    if (!cariSiswaAktif) return;

    const kontrol = new AbortController();
    const jam = window.setTimeout(async () => {
      setMencariSiswa(true);
      try {
        const res = await fetch(
          `/api/siswa?q=${encodeURIComponent(kataCari)}&limit=8`,
          {
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: kontrol.signal,
          },
        );
        const data = (await res.json().catch(() => null)) as {
          siswa?: SaranSiswa[];
          pesan?: string;
        } | null;

        if (!res.ok) {
          throw new Error(data?.pesan ?? `Pencarian gagal (HTTP ${res.status}).`);
        }

        setSaranServer(Array.isArray(data?.siswa) ? data.siswa : []);
        setGalatCari(null);
      } catch (e) {
        if (kontrol.signal.aborted) return;
        setSaranServer(null);
        setGalatCari(
          e instanceof Error && e.message
            ? `${e.message} Menampilkan data lokal.`
            : "Pencarian server tidak tersedia — menampilkan data lokal.",
        );
      } finally {
        if (!kontrol.signal.aborted) setMencariSiswa(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(jam);
      kontrol.abort();
    };
  }, [kataCari, cariSiswaAktif]);

  // Saran muncul saat belum ada siswa terpilih dan kata kunci sudah cukup
  // panjang (2 karakter) agar daftar tidak berkedip di setiap ketukan.
  // Sumbernya `kataSiswa`, bukan isi kolom pindai, sehingga daftar tetap
  // tampil walau kolom pindai sudah dikosongkan.
  const saranSiswa: SaranSiswa[] =
    !anggota && normalisasiKode(kataSiswa).length >= 2
      ? (saranServer ?? cariSiswa(daftarAnggota, kataSiswa, 6))
      : [];
  const belumAdaHasil =
    !anggota &&
    cariSiswaAktif &&
    !mencariSiswa &&
    saranServer !== null &&
    saranSiswa.length === 0 &&
    !kodeTidakDikenal;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Transaksi Peminjaman"
      width="max-w-2xl"
      bentuk="pil"
    >
      {/* Tahapan transaksi memakai komponen bersama: satu sumber status
          langkah, lengkap dengan garis progres dan penanda aria-current.
          Barisan langkah duduk di dalam pil mengambang agar terpisah dari isi
          formulir di bawahnya. */}
      <div className="mb-4 rounded-full border border-[var(--kaca-garis)] bg-[var(--fill)] px-3 py-2 shadow-[0_14px_30px_-26px_rgba(14,42,32,0.5)]">
        <Stepper
          tahap={TAHAPAN}
          aktif={langkah}
          bolehPilih={(id) =>
            id === "anggota" ||
            (id === "buku" && Boolean(anggota)) ||
            (id === "ringkasan" && Boolean(anggota) && cart.length > 0)
          }
          onPilih={(id) => setLangkah(id)}
        />
      </div>

      {langkah === "anggota" && (
        <div className="space-y-4">
          {/* Kartu pindai: pil mengambang dengan bayangan lembut, bukan kotak
              rata di atas permukaan dialog. */}
          <div className="rounded-[26px] border border-[var(--brand)]/20 bg-[var(--brand-soft)]/55 p-4 shadow-[0_18px_36px_-30px_rgba(14,42,32,0.55)]">
            <label className="label" htmlFor="scan-kartu-anggota-barcode">
              Scan kartu atau cari siswa
            </label>
            <div className="flex gap-2">
              <input
                id="scan-kartu-anggota-barcode"
                ref={inputAnggotaRef}
                className="input input-pil w-full font-mono uppercase"
                value={kodeKartu}
                onChange={(e) => {
                  setKodeKartu(e.target.value);
                  // Mengetik juga menyetel kata kunci saran, agar daftar
                  // mengikuti ketikan terbaru dan bukan sisa pindai lama.
                  setKataSiswa(e.target.value);
                  setKodeTidakDikenal(null);
                  // Tampilkan saran lokal segera; hasil server menyusul.
                  setSaranServer(null);
                  setGalatCari(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void pindaiKartu(e.currentTarget.value);
                  }
                }}
                placeholder="Kartu, NIS, atau nama siswa"
                autoComplete="off"
                autoFocus
              />
              <button
                type="button"
                className="btn btn-ghost shrink-0"
                onClick={() => void pindaiKartu()}
              >
                Scan
              </button>
            </div>
            <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
              Tempelkan kartu RFID, pindai barcode kartu atau NIS, atau ketik
              nama/NIS (boleh sebagian). Kamera browser juga bisa dipakai.
            </p>

            {cariSiswaAktif && mencariSiswa && (
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Mencari siswa di server…
              </p>
            )}
            {cariSiswaAktif && galatCari && (
              <p className="mt-1 text-[11px] text-[var(--nada-amber-ink)]">
                {galatCari}
              </p>
            )}
            {belumAdaHasil && (
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Tidak ada siswa yang cocok dengan “{kataSiswa.trim()}”. Periksa
                ejaan nama atau NIS.
              </p>
            )}

            {saranSiswa.length > 0 && (
              <ul className="mt-2 overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--card)]">
                {saranSiswa.map((s) => {
                  const status =
                    s.statusSiswa ?? (s.aktif ? "aktif" : "nonaktif");
                  const nada =
                    status === "aktif"
                      ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                      : status === "lulus"
                        ? "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]"
                        : "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]";

                  return (
                    <li
                      key={s.id}
                      className="border-b border-[var(--border)] last:border-b-0"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (pilihAnggota(s.id)) setLangkah("buku");
                          setKodeKartu("");
                          setKataSiswa("");
                          setSaranServer(null);
                          setGalatCari(null);
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-[var(--fill)]"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-[var(--foreground)]">
                            {s.nama}
                          </span>
                          <span className="block truncate text-[11px] text-[var(--muted)]">
                            {s.nis ? `NIS ${s.nis}` : "NIS belum ada"}
                            {s.kelas ? ` · ${s.kelas}` : ""}
                            {s.nomorAnggota ? ` · ${s.nomorAnggota}` : ""}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${nada}`}
                        >
                          {LABEL_STATUS_SISWA[status] ?? status}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="btn btn-ghost min-h-9 px-4 text-xs"
                onClick={() => setKameraAnggota((v) => !v)}
              >
                {kameraAnggota ? "Tutup Kamera" : "Gunakan Kamera"}
              </button>
            </div>
            {kameraAnggota && (
              <PemindaiKamera onDeteksi={(kode) => void pindaiKartu(kode)} />
            )}
          </div>

          {kodeTidakDikenal && (
            <div
              role="alert"
              className="rounded-xl border border-[color-mix(in_srgb,var(--nada-amber-ink)_28%,transparent)] bg-[var(--nada-amber-bg)] p-3"
            >
              <p className="text-sm font-bold text-[var(--nada-amber-ink)]">
                Data siswa tidak tersedia
              </p>
              <p className="mt-1 text-xs leading-5 text-[var(--nada-amber-ink)]">
                Kartu/NIS{" "}
                <span className="font-mono font-semibold">{kodeTidakDikenal}</span>{" "}
                tidak cocok dengan data anggota tersimpan. Periksa kartu, atau
                cari dengan nama/NIS secara manual.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-primary text-xs"
                  onClick={cariManual}
                >
                  Cari manual
                </button>
                <button
                  type="button"
                  className="btn btn-ghost text-xs"
                  onClick={() => {
                    setKodeTidakDikenal(null);
                    setKataSiswa("");
                  }}
                >
                  Tutup
                </button>
              </div>
            </div>
          )}

          {pesanAnggota?.nada === "galat" && (
            <p
              role="status"
              className="rounded-lg bg-[var(--nada-rose-bg)] px-3 py-2 text-xs font-semibold text-[var(--nada-rose-ink)]"
            >
              {pesanAnggota.teks}
            </p>
          )}

          {anggota && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] p-3">
              <div className="flex items-start gap-3">
                {anggota.foto ? (
                  // Foto anggota tersimpan sebagai data URL di database.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={anggota.foto}
                    alt={`Foto ${anggota.nama}`}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-[var(--brand-solid)] text-lg font-bold text-white">
                    {anggota.nama.slice(0, 1).toUpperCase()}
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-bold text-[var(--brand-ink)]">
                      {anggota.nama}
                    </p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${nadaStatusSiswa}`}
                    >
                      {LABEL_STATUS_SISWA[statusSiswa] ?? statusSiswa}
                    </span>
                  </div>

                  <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[var(--brand-ink)]">
                    <div>
                      <dt className="text-[var(--text-secondary)]">NIS</dt>
                      <dd className="font-semibold">
                        {anggota.nis || "Belum terdaftar"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-secondary)]">Kelas</dt>
                      <dd className="font-semibold">{anggota.kelas || "-"}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-secondary)]">
                        Nomor anggota
                      </dt>
                      <dd className="font-semibold">{anggota.nomorAnggota}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-secondary)]">Jenis</dt>
                      <dd className="font-semibold">{anggota.jenis}</dd>
                    </div>
                  </dl>
                </div>
              </div>

              {!anggota.nis && (
                <p className="mt-2 rounded-lg bg-[var(--card)] px-2.5 py-2 text-[11px] leading-[1.5] text-[var(--text-secondary)]">
                  Data akademik (NIS/kelas) belum ada untuk anggota ini.
                  Jalankan sinkronisasi di Admin → Integrasi agar identitas
                  siswa lengkap.
                </p>
              )}

              <div className="mt-3 border-t border-[var(--border)] pt-2">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  Pinjaman aktif ({pinjamanAktif.length})
                </p>

                {pinjamanAktif.length === 0 ? (
                  <p className="mt-1 text-xs text-[var(--brand-ink)]">
                    Tidak ada buku yang sedang dipinjam.
                  </p>
                ) : (
                  <ul className="mt-1 divide-y divide-[var(--border)]">
                    {pinjamanAktif.map((p) => {
                      const judul =
                        buku.find((b) => b.id === p.bukuId)?.judul ??
                        "Judul tidak ditemukan";
                      const lewat = lewatTempo(p.tanggalKembali);

                      return (
                        <li
                          key={p.id}
                          className="flex items-start justify-between gap-2 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[var(--foreground)]">
                              {judul}
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              {LABEL_STATUS_PINJAM[p.status]} · jatuh tempo{" "}
                              {tanggalPanjang(p.tanggalKembali)}
                            </p>
                          </div>
                          {lewat && (
                            <span className="shrink-0 rounded-full bg-[var(--nada-rose-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--nada-rose-ink)]">
                              Lewat tempo
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!anggota}
              onClick={() => setLangkah("buku")}
            >
              Lanjut ke Buku
            </button>
          </div>
        </div>
      )}

      {langkah === "buku" && (
        <div className="space-y-4">
          <div className="rounded-[26px] border border-[var(--brand)]/20 bg-[var(--brand-soft)]/55 p-4 shadow-[0_18px_36px_-30px_rgba(14,42,32,0.55)]">
            <label className="label" htmlFor="scan-barcode-buku-barcode">
              Scan barcode buku
            </label>
            <div className="flex gap-2">
              <input
                id="scan-barcode-buku-barcode"
                className="input input-pil w-full font-mono uppercase"
                value={kodeBuku}
                onChange={(e) => setKodeBuku(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void pindaiBuku(e.currentTarget.value);
                  }
                }}
                placeholder="INV-2026-0001"
                autoComplete="off"
                autoFocus
              />
              <button
                type="button"
                className="btn btn-ghost shrink-0"
                onClick={() => void pindaiBuku()}
                disabled={sedangScanBuku}
              >
                {sedangScanBuku ? "..." : "Scan"}
              </button>
            </div>
            <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
              Arahkan scanner USB ke label nomor inventaris, atau gunakan kamera
              browser.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="btn btn-ghost min-h-9 px-4 text-xs"
                onClick={() => setKameraBuka((v) => !v)}
              >
                {kameraBuka ? "Tutup Kamera" : "Gunakan Kamera"}
              </button>
            </div>
            {kameraBuka && (
              <PemindaiKamera onDeteksi={(kode) => void pindaiBuku(kode)} />
            )}
          </div>

          {pesanBuku &&
            (pesanBuku.nada === "ok" ? (
              // Panel sukses: judul buku yang baru dipindai ditampilkan besar
              // agar petugas bisa memastikan buku yang masuk daftar pinjaman.
              <div
                role="status"
                className="rounded-lg border border-[var(--border)] bg-[var(--nada-green-bg)] px-3 py-2 text-[var(--nada-green-ink)]"
              >
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--nada-green-ink)]">
                  Buku berhasil dipindai
                </p>
                <p className="mt-0.5 truncate text-sm font-bold text-[var(--nada-green-ink)]">
                  {pesanBuku.judul ?? pesanBuku.teks}
                </p>
                {pesanBuku.nomor && (
                  <p className="font-mono text-[11px] text-[var(--nada-green-ink)]">
                    {pesanBuku.nomor} · {pesanBuku.teks}
                  </p>
                )}
              </div>
            ) : (
              <p
                role="status"
                className="rounded-lg bg-[var(--nada-rose-bg)] px-3 py-2 text-xs font-semibold text-[var(--nada-rose-ink)]"
              >
                {pesanBuku.teks}
              </p>
            ))}

          <div>
            <p className="mb-2 text-sm font-semibold text-[var(--foreground)]">
              Daftar peminjaman sementara ({cart.length})
            </p>
            {cart.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                Belum ada buku. Pindai barcode untuk menambahkan.
              </p>
            ) : (
              <ul className="space-y-2">
                {cart.map((c, i) => (
                  <li
                    key={c.eksemplarId}
                    className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--foreground)]">
                        {c.judul}
                      </p>
                      <p className="font-mono text-xs text-[var(--muted)]">
                        {c.nomorInventaris}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="text-xs font-semibold text-[var(--nada-rose-ink)] hover:underline"
                      onClick={() =>
                        setCart((prev) => prev.filter((_, idx) => idx !== i))
                      }
                    >
                      Hapus
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setLangkah("anggota")}
            >
              Kembali
            </button>
            <div className="flex gap-2">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={cart.length === 0}
                onClick={() => setLangkah("ringkasan")}
              >
                Ringkasan
              </button>
            </div>
          </div>
        </div>
      )}

      {langkah === "ringkasan" && anggota && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--fill)] p-3 text-sm">
            <p className="font-semibold text-[var(--foreground)]">{anggota.nama}</p>
            <p className="text-xs text-[var(--muted)]">
              {anggota.nomorAnggota} · {aktifAnggota} buku aktif · batas{" "}
              {maksPinjam}
            </p>
          </div>

          <div>
            <label className="label" htmlFor="lama-pinjam-barcode">
              Lama pinjam (hari)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="lama-pinjam-barcode"
                type="number"
                className="input"
                min={1}
                max={90}
                step={1}
                required
                value={lamaPinjam}
                onChange={(e) => {
                  const nilai = Number(e.target.value);
                  setLamaPinjam(Number.isFinite(nilai) ? nilai : 0);
                }}
              />
              <div className="flex shrink-0 gap-1">
                {[7, 14, 30].map((hari) => (
                  <button
                    key={hari}
                    type="button"
                    className="btn btn-ghost px-2.5 py-1.5 text-xs"
                    onClick={() => setLamaPinjam(hari)}
                  >
                    {hari} hr
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Standar dari pengaturan: {sistem.lamaPinjam} hari. Jatuh tempo:{" "}
              <strong>{jatuhTempo}</strong>
            </p>
          </div>

          <div>
            <p className="mb-1 text-sm font-semibold text-[var(--foreground)]">
              Buku yang dipinjam ({cart.length} judul)
            </p>
            {/* Judul ditampilkan di sini, bukan hanya jumlah, supaya petugas
                bisa mencocokkan ringkasan dengan fisik buku sebelum konfirmasi. */}
            <p className="mb-2 text-xs text-[var(--muted)]">
              Periksa kembali judul dan nomor salinan di bawah ini.
            </p>
            <ul className="space-y-2">
              {cart.map((c, i) => (
                <li
                  key={c.eksemplarId}
                  className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] font-mono text-xs font-bold text-[var(--brand-ink)]">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[var(--foreground)]">
                      {c.judul}
                    </p>
                    <p className="font-mono text-xs text-[var(--muted)]">
                      {c.nomorInventaris}
                    </p>
                    {c.rak && (
                      <p className="text-xs font-semibold text-[var(--brand-ink)]">
                        Rak {c.rak}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {melebihiBatas && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] p-3 text-sm text-[var(--nada-rose-ink)]">
              Batas pinjaman {maksPinjam} buku akan terlampaui (
              {aktifAnggota} aktif + {cart.length} baru).
            </div>
          )}

          <div className="rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] p-3 text-sm text-[var(--brand-ink)]">
            <p>
              Jatuh tempo: <strong>{jatuhTempo}</strong>
            </p>
            <p className="mt-1">
              Denda keterlambatan:{" "}
              <strong>{rupiah(sistem.dendaPerHari)}/hari</strong>
            </p>
          </div>

          {errorSubmit && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] p-3 text-sm text-[var(--nada-rose-ink)]">
              <p className="font-semibold">Peminjaman gagal disimpan:</p>
              <pre className="mt-1 whitespace-pre-wrap text-xs">{errorSubmit}</pre>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setLangkah("buku")}
              disabled={submitting}
            >
              Kembali
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClose}
                disabled={submitting}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void konfirmasi()}
                disabled={submitting || melebihiBatas || cart.length === 0}
              >
                {submitting ? "Menyimpan..." : "Konfirmasi Peminjaman"}
              </button>
            </div>
          </div>
        </div>
      )}

      {langkah === "bukti" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--nada-green-bg)] p-3 text-sm text-[var(--nada-green-ink)]">
            <p className="font-semibold">Transaksi berhasil dicatat.</p>
            <p className="mt-1 text-xs">
              Simpan bukti ini untuk anggota. Tanggal pengembalian berlaku
              untuk setiap buku yang dipinjam.
            </p>
          </div>

          <ul className="space-y-2">
            {receipt.map((r) => (
              <li
                key={r.kode}
                className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-xs font-semibold text-[var(--foreground)]">
                    {r.kode}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    Kembali: {tanggalPanjang(r.kembali)}
                  </p>
                </div>
                <p className="mt-1 truncate font-semibold text-[var(--foreground)]">
                  {r.judul}
                </p>
                {r.nomor && (
                  <p className="font-mono text-xs text-[var(--muted)]">
                    Inv. {r.nomor}
                  </p>
                )}
              </li>
            ))}
          </ul>

          {errorSubmit && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] p-3 text-sm text-[var(--nada-rose-ink)]">
              <p className="font-semibold">Sebagian transaksi gagal:</p>
              <pre className="mt-1 whitespace-pre-wrap text-xs">{errorSubmit}</pre>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            {/* Struk dicetak dari data bukti di layar; tombol Selesai tetap
                jadi langkah terakhir setelah petugas selesai mencetak. */}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={cetakStruk}
              disabled={receipt.length === 0}
            >
              Cetak Struk
            </button>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Selesai
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// === Kamera browser (BarcodeDetector) ===
function PemindaiKamera({ onDeteksi }: { onDeteksi: (kode: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [didukung, setDidukung] = useState(true);
  const terakhirRef = useRef<{ kode: string; waktu: number } | null>(null);

  useEffect(() => {
    let batal = false;
    let berjalan = true;
    let stream: MediaStream | null = null;

    async function mulai() {
      if (!("BarcodeDetector" in window)) {
        setDidukung(false);
        setGalat(
          "Browser ini tidak mendukung pemindai kamera. Gunakan scanner USB atau input manual.",
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (batal) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector: new (o: { formats: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<
                Array<{ rawValue: string }>
              >;
            };
          }
        ).BarcodeDetector;
        const detector = new BarcodeDetectorCtor({
          formats: ["code_128", "qr_code", "ean_13", "code_39", "upc_a"],
        });
        const loop = async () => {
          if (!berjalan || batal) return;
          try {
            if (videoRef.current && videoRef.current.readyState >= 2) {
              const barcodes = await detector.detect(videoRef.current);
              if (barcodes && barcodes.length > 0) {
                const kode = String(barcodes[0].rawValue ?? "").trim();
                if (kode) {
                  const now = Date.now();
                  const terakhir = terakhirRef.current;
                  if (
                    !terakhir ||
                    terakhir.kode !== kode ||
                    now - terakhir.waktu > 2000
                  ) {
                    terakhirRef.current = { kode, waktu: now };
                    onDeteksi(kode);
                  }
                }
              }
            }
          } catch {
            // Abaikan error deteksi per-frame.
          }
          if (berjalan) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      } catch (e) {
        setGalat(
          "Tidak bisa mengakses kamera: " +
            (e instanceof Error ? e.message : String(e)),
        );
      }
    }

    void mulai();

    return () => {
      batal = true;
      berjalan = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDeteksi]);

  if (!didukung) {
    return (
      <p className="mt-2 rounded-lg bg-[var(--nada-amber-bg)] px-3 py-2 text-xs text-[var(--nada-amber-ink)]">
        {galat}
      </p>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-black">
        <video ref={videoRef} className="h-48 w-full object-cover" playsInline muted />
      </div>
      {galat && (
        <p className="rounded-lg bg-[var(--nada-rose-bg)] px-3 py-2 text-xs text-[var(--nada-rose-ink)]">
          {galat}
        </p>
      )}
      <p className="text-xs text-[var(--text-secondary)]">
        Arahkan kamera ke barcode/QR pada label buku.
      </p>
    </div>
  );
}
