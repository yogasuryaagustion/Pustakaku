"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

import { useLibrary, useHelper } from "@/lib/library-context";
import { useAuth, useBoleh } from "@/lib/auth";
import { useSistem } from "@/lib/sistem";
import { KATEGORI_LIST, type Buku, type Kategori } from "@/lib/types";
import { apiFetch } from "@/lib/api";
import { ambilEksemplarAwal, ambilRekonsiliasiAwal } from "@/lib/awal-katalog";

import {
  Modal,
  ConfirmDialog,
  EmptyState,
  SampulBuku,
  tanggalPanjang,
} from "@/components/ui";
import { Pagination } from "@/components/pagination";
import { AngkaHitung, NaikBertahap } from "@/components/gerak";

import { useToast } from "@/components/toast";
import { CetakLabel } from "@/components/cetak-label";
import {
  BadgeKondisi,
  BadgeStatus,
  pesanGalat,
} from "@/components/inventaris-ui";

interface HasilImpor {
  ditambahkan: number;
  dilewati: number;
  galat: Array<{ baris: number; pesan: string }>;
  total_galat: number;
}

interface RingkasanJudul {
  buku_id: string;
  judul: string;
  rak: string;
  total_eksemplar: number;
  tersedia: number;
  dipinjam: number;
  rusak: number;
  hilang: number;
  selisih: number;
}

interface RingkasanKatalog {
  ringkasan: RingkasanJudul[];
  total_judul: number;
  total_eksemplar: number;
  total_tersedia: number;
  total_dipinjam: number;
  total_rusak: number;
  total_hilang: number;
  perlu_diperbaiki: number;
}

interface SalinanDetail {
  id: string;
  buku_id: string;
  nomor_inventaris: string;
  status: string;
  kondisi_fisik: string;
  tanggal_pengadaan: string;
  keterangan: string | null;
}

const KOSONG_FORM = {
  judul: "",
  penulis: "",
  penerbit: "",
  tahun: new Date().getFullYear().toString(),
  isbn: "",
  kategori: "Fiksi" as Kategori,
  rak: "",
  stok: "1",
  deskripsi: "",
  harga: "",
  gambar: "",
};

/** Inisial dua huruf dari judul untuk avatar tabel katalog. */
function inisialJudul(judul: string): string {
  return judul
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((kata) => kata[0]?.toUpperCase() ?? "")
    .join("");
}

/** Kelompok isian formulir buku: label bagian kapital di atas isiannya. */
function Bagian({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <p className="text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--text-muted)]">
        {label}
      </p>
      {children}
    </section>
  );
}

type HasilPencarianBuku = {
  googleBooksId: string;
  judul: string;
  penulis: string;
  penerbit: string;
  tahun: string;
  isbn: string;
  deskripsi: string;
  bahasa: string;
  kategori: string;
  sampul: string;
  sumber: string;
};

type ResponsPencarianBuku = {
  sukses: boolean;
  total: number;
  pesan: string;
  sumber: string[];
  buku: HasilPencarianBuku[];
};

/** Baris daftar arsip — buku yang dihapus tapi masih punya riwayat pinjaman. */
type BukuArsip = {
  id: string;
  judul: string;
  penulis: string;
  kategori: string;
  rak: string;
  stok: number;
  dihapusPada: string | null;
};

const IKON = {
  cari: "m21 21-4.35-4.35 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z",
  buku: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z",
  tambah: "M12 5v14M5 12h14",
  cek: "m5 12 4 4L19 6",
  panah: "m9 18 6-6-6-6",
  edit: "M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4Z",
  hapus: "M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 11v5 M14 11v5",
  bukuTerbuka:
    "M12 7v14 M3 18V5a2 2 0 0 1 2-2h3a4 4 0 0 1 4 4 4 4 0 0 1 4-4h3a2 2 0 0 1 2 2v13 M3 18h5a4 4 0 0 1 4 3 4 4 0 0 1 4-3h5",
  arsip: "M3 7h18v3H3z M5 10v10h14V10 M9 14h6",
  cetak:
    "M6 9V3h12v6 M6 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1 M7 14h10v7H7z",
  impor: "M12 3v12 M7 10l5 5 5-5 M4 21h16",
  kategori: "M4 5h7v7H4z M13 5h7v7h-7z M4 14h7v7H4z M13 14h7v7h-7z",
  peringatan:
    "M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
};

function Ikon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

function angka(nilai: number) {
  return new Intl.NumberFormat("id-ID").format(nilai);
}

// Ukuran halaman katalog dihitung dari kisi yang sedang tampil: jumlah kolom ×
// jumlah baris yang muat di jendela. Setiap halaman jadi berisi baris penuh,
// berapa pun lebar perangkat, sebelum pindah ke halaman berikutnya.
// Minimal 4 baris: di ponsel kartu katalog tinggi (±330 px) sehingga hitungan
// "muat di layar" hanya 2 baris — terlalu sedikit untuk 22 judul.
const BARIS_KARTU_MIN = 4;
const BARIS_KARTU_MAKS = 5;
// Perkiraan ruang untuk kepala halaman, paginasi, dan napas di bawah kisi.
const RUANG_LAYAR_KARTU = 150;
// 12 = kelipatan 1, 2, 3, dan 4 kolom, jadi aman sebagai nilai awal sebelum
// pengukuran pertama selesai.
const KARTU_HALAMAN_AWAL = 12;
// Tampilan tabel memakai jumlah baris tetap seperti sebelumnya.
const BARIS_TABEL_HALAMAN = 15;

function KatalogKonten() {
  const {
    buku,
    siap,
    tambahBuku,
    ubahBuku,
    hapusBuku,
    arsipkanBuku,
    pinjamBuku,
    muatUlang,
  } = useLibrary();

  const { stokTersedia } = useHelper();
  const { sedangMasuk } = useAuth();
  const sistem = useSistem();
  const toast = useToast();
  const params = useSearchParams();

  const bolehKelolaBuku = useBoleh("katalog.kelola");
  const bolehPinjam = useBoleh("katalog.pinjam");

  const anggotaIdUser = sedangMasuk?.anggotaId;

  // Tampilan katalog: kartu (grid) atau tabel ringkas.
  const [tampilan, setTampilan] = useState<"grid" | "tabel">("grid");
  const [q, setQ] = useState(() => params.get("q") ?? "");

  // Halaman daftar buku; dikembalikan ke 1 setiap filter berubah.
  const [halaman, setHalaman] = useState(1);
  const [filterKategori, setFilterKategori] = useState<string>(() => {
    const kategori = params.get("kategori");

    return kategori && KATEGORI_LIST.includes(kategori as Kategori)
      ? kategori
      : "Semua";
  });

  const [filterStok, setFilterStok] = useState<"Semua" | "Tersedia" | "Habis">(
    "Semua",
  );

  const [openForm, setOpenForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...KOSONG_FORM });

  // Detail salinan awal ikut di form judul — satu kali isi, tidak perlu buka
  // form tambah eksemplar lagi setelah judul tersimpan.
  const [kondisiSalinan, setKondisiSalinan] = useState<
    "layak" | "rusak_ringan" | "rusak_beda" | "hilang"
  >("layak");
  const [tanggalSalinan, setTanggalSalinan] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [keteranganSalinan, setKeteranganSalinan] = useState("");
  const [nomorSalinan, setNomorSalinan] = useState("");

  // Pencarian metadata buku dari Google Books dan Open Library.
  const [kataKunciBuku, setKataKunciBuku] = useState("");
  const [hasilPencarianBuku, setHasilPencarianBuku] = useState<
    HasilPencarianBuku[]
  >([]);
  const [sedangMencariBuku, setSedangMencariBuku] = useState(false);
  const [pesanPencarianBuku, setPesanPencarianBuku] = useState("");

  const [detailTarget, setDetailTarget] = useState<Buku | null>(null);
  // Salinan fisik tiap judul, tampil di kartu katalog dan Detail Buku.
  const [petaSalinanMentah, setPetaSalinan] = useState<{
    data: Map<string, SalinanDetail[]>;
    generasi: number;
  } | null>(null);
  const [segarSalinan, setSegarSalinan] = useState(0);

  // Ringkasan inventaris untuk kartu statistik di atas katalog.
  const [ringkasanMentah, setRingkasanKatalog] =
    useState<RingkasanKatalog | null>(null);

  // Data inventaris hanya bermakna bila peran berhak mengelolanya. Nilainya
  // diturunkan saat render, bukan dikosongkan lewat efek, supaya efek pemuat
  // di bawah tidak memanggil setState secara sinkron.
  const petaSalinan: Map<string, SalinanDetail[]> = bolehKelolaBuku
    ? (petaSalinanMentah?.data ?? new Map())
    : new Map();
  const ringkasanKatalog = bolehKelolaBuku ? ringkasanMentah : null;
  // Data dianggap masih dimuat selama yang tersimpan berasal dari generasi
  // segar yang lebih lama; dihitung saat render supaya efek tidak perlu
  // menyalakan penanda muat secara sinkron.
  const memuatSalinan =
    bolehKelolaBuku && petaSalinanMentah?.generasi !== segarSalinan;

  // Impor CSV massal dan perbaikan selisih stok, dibuka dari kepala halaman.
  const [imporBuka, setImporBuka] = useState(false);
  const [csvTeks, setCsvTeks] = useState("");
  const [namaBerkas, setNamaBerkas] = useState("");
  const [mengimpor, setMengimpor] = useState(false);
  const [galatImpor, setGalatImpor] = useState("");
  const [hasilImpor, setHasilImpor] = useState<HasilImpor | null>(null);
  const [memperbaiki, setMemperbaiki] = useState(false);
  const [labelTerbuka, setLabelTerbuka] = useState(false);
  // Menu "Lainnya" di kepala halaman: wadah alat inventaris yang jarang dipakai
  // agar kepala halaman hanya menonjolkan satu aksi utama.
  const [menuAlat, setMenuAlat] = useState(false);
  // Penanda judul yang sedang ditambah salinannya dari kartu.
  const [menambahSalinan, setMenambahSalinan] = useState<string | null>(null);

  const [hapusTarget, setHapusTarget] = useState<Buku | null>(null);
  const [pinjamTarget, setPinjamTarget] = useState<Buku | null>(null);

  // Arsip: buku yang dihapus namun riwayatnya dipertahankan. Daftarnya dibaca
  // saat modal dibuka agar katalog tidak menambah satu request di setiap muat.
  const [bukaArsip, setBukaArsip] = useState(false);
  const [arsip, setArsip] = useState<BukuArsip[]>([]);
  // Jumlah arsip belum diketahui sebelum daftarnya pernah dibaca; lencana di
  // menu hanya tampil setelah itu supaya tidak menampilkan angka palsu.
  const [arsipTerbaca, setArsipTerbaca] = useState(false);
  const [memuatArsip, setMemuatArsip] = useState(false);
  const [memulihkan, setMemulihkan] = useState<string | null>(null);

  const [tanggalPinjam, setTanggalPinjam] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );

  const daftarKategori = useMemo(() => {
    return ["Semua", ...KATEGORI_LIST];
  }, []);

  const [perHalamanKartu, setPerHalamanKartu] = useState(KARTU_HALAMAN_AWAL);
  const kisiRef = useRef<HTMLDivElement | null>(null);
  const perHalaman =
    tampilan === "grid" ? perHalamanKartu : BARIS_TABEL_HALAMAN;

  const hasil = useMemo(() => {
    const kata = q.trim().toLocaleLowerCase("id-ID");

    return buku.filter((item) => {
      const cocokKata =
        !kata ||
        [item.judul, item.penulis, item.isbn, item.penerbit].some((nilai) =>
          String(nilai ?? "")
            .toLocaleLowerCase("id-ID")
            .includes(kata),
        );

      const cocokKategori =
        filterKategori === "Semua" || item.kategori === filterKategori;

      const stok = stokTersedia(item.id);

      const cocokStok =
        filterStok === "Semua" ||
        (filterStok === "Tersedia" && stok > 0) ||
        (filterStok === "Habis" && stok <= 0);

      return cocokKata && cocokKategori && cocokStok;
    });
  }, [buku, q, filterKategori, filterStok, stokTersedia]);

  const totalHalaman = Math.max(1, Math.ceil(hasil.length / perHalaman));
  const halamanAman = Math.min(halaman, totalHalaman);
  const mulai = (halamanAman - 1) * perHalaman;
  const hasilHalaman = hasil.slice(mulai, mulai + perHalaman);

  // Jumlah kolom dibaca dari grid-template-columns, tinggi kartu dari kartu
  // pertama, lalu baris yang muat dihitung dari tinggi jendela. Pengukuran
  // dijalankan sekali setelah lukis dan setiap kisi berubah ukuran.
  useEffect(() => {
    if (tampilan !== "grid") return;

    const pembungkus = kisiRef.current;
    if (!pembungkus) return;

    let bingkai = 0;

    const hitung = () => {
      const kisi = pembungkus.firstElementChild as HTMLElement | null;
      const kartu = kisi?.firstElementChild as HTMLElement | null;
      if (!kisi || !kartu) return;

      const gaya = getComputedStyle(kisi);
      const kolom =
        gaya.gridTemplateColumns.split(/\s+/).filter(Boolean).length || 1;
      const jarak = parseFloat(gaya.rowGap) || 16;
      const tinggi = kartu.getBoundingClientRect().height;
      if (!tinggi) return;

      const muat = Math.round(
        (window.innerHeight - RUANG_LAYAR_KARTU) / (tinggi + jarak),
      );
      const baris = Math.min(
        BARIS_KARTU_MAKS,
        Math.max(BARIS_KARTU_MIN, muat),
      );

      setPerHalamanKartu(kolom * baris);
    };

    const jadwalkan = () => {
      cancelAnimationFrame(bingkai);
      bingkai = requestAnimationFrame(hitung);
    };

    jadwalkan();
    const pengamat = new ResizeObserver(jadwalkan);
    pengamat.observe(pembungkus);
    window.addEventListener("resize", jadwalkan);

    return () => {
      cancelAnimationFrame(bingkai);
      pengamat.disconnect();
      window.removeEventListener("resize", jadwalkan);
    };
  }, [tampilan, hasil.length]);

  const jatuhTempo = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalPinjam)) {
      return "";
    }

    const tanggal = new Date(`${tanggalPinjam}T00:00:00`);
    tanggal.setDate(tanggal.getDate() + sistem.lamaPinjam);

    return tanggal.toISOString().slice(0, 10);
  }, [tanggalPinjam, sistem.lamaPinjam]);

  // Tautan lama (#alat-opname) digulirkan ke bagiannya setelah isi terpasang.
  useEffect(() => {
    if (!siap) return;
    const id = window.location.hash.replace("#", "");
    if (!id) return;
    const el = document.getElementById(id);
    if (!el) return;

    // Data inventaris dimuat bertahap dan menggeser posisi bagian, jadi gulir
    // diulang beberapa kali sampai tata letak stabil.
    let percobaan = 0;
    let timer = 0;

    const gulir = () => {
      const target = document.getElementById(id);
      target?.scrollIntoView({
        behavior: percobaan === 0 ? "smooth" : "auto",
        block: "start",
      });

      percobaan += 1;
      if (percobaan < 4) {
        timer = window.setTimeout(gulir, 800);
      }
    };

    timer = window.setTimeout(gulir, 500);

      return () => window.clearTimeout(timer);
  }, [siap]);

  // Inventaris per judul dimuat sekali untuk seluruh katalog.
  useEffect(() => {
    if (!bolehKelolaBuku) return;

    let batal = false;
    const generasi = segarSalinan;

    ambilEksemplarAwal<{ eksemplar: SalinanDetail[] }>(generasi)
      .then((res) => {
        if (batal) return;
        const peta = new Map<string, SalinanDetail[]>();
        for (const e of Array.isArray(res.eksemplar) ? res.eksemplar : []) {
          const daftar = peta.get(e.buku_id) ?? [];
          daftar.push(e);
          peta.set(e.buku_id, daftar);
        }
        setPetaSalinan({ data: peta, generasi });
      })
      .catch(() => {
        if (!batal) setPetaSalinan({ data: new Map(), generasi });
      });

    return () => {
      batal = true;
    };
  }, [bolehKelolaBuku, segarSalinan]);

  const salinanDetail = detailTarget
    ? (petaSalinan.get(detailTarget.id) ?? [])
    : [];

  // Salinan judul yang sedang diedit, ditampilkan di tab "Eksemplar".
  const bukuEdit = editId ? (buku.find((b) => b.id === editId) ?? null) : null;
  const salinanEdit = editId ? (petaSalinan.get(editId) ?? []) : [];

  // Angka ringkasan salinan fisik: total, komposisi status, dan judul yang
  // perlu diperbaiki karena selisih stok.
  const daftarJudul = ringkasanKatalog?.ringkasan ?? [];
  const ringkasanPerBuku = new Map(
    daftarJudul.map((r) => [r.buku_id, r]),
  );
  const totalSalinan = ringkasanKatalog?.total_eksemplar ?? 0;
  const jumlahTersedia = ringkasanKatalog?.total_tersedia ?? 0;
  const jumlahDipinjam = ringkasanKatalog?.total_dipinjam ?? 0;
  const jumlahBermasalah =
    (ringkasanKatalog?.total_rusak ?? 0) + (ringkasanKatalog?.total_hilang ?? 0);
  const judulSelisih = ringkasanKatalog?.perlu_diperbaiki ?? 0;
  // Persentase untuk keterangan dan bilah tipis di kartu ringkasan.
  const persenBulat = (n: number, total: number) =>
    total > 0 ? Math.round((n / total) * 100) : 0;

  const bukaImpor = () => {
    setCsvTeks("");
    setNamaBerkas("");
    setGalatImpor("");
    setHasilImpor(null);
    setImporBuka(true);
  };

  const pilihBerkas = async (berkas: File | null | undefined) => {
    if (!berkas) return;
    setGalatImpor("");
    setHasilImpor(null);
    try {
      setCsvTeks(await berkas.text());
      setNamaBerkas(berkas.name);
    } catch {
      setGalatImpor("Berkas tidak bisa dibaca.");
    }
  };

  const jalankanImpor = async () => {
    if (!csvTeks.trim()) {
      setGalatImpor("Pilih berkas CSV terlebih dahulu.");
      return;
    }

    setMengimpor(true);
    setGalatImpor("");
    try {
      const res = await apiFetch<HasilImpor>("/api/eksemplar/impor", {
        method: "POST",
        body: { csv: csvTeks },
      });
      setHasilImpor(res);
      setSegarSalinan((s) => s + 1);
      if (res.ditambahkan > 0) {
        toast.sukses(`${res.ditambahkan} eksemplar berhasil diimpor.`);
      } else {
        toast.info("Tidak ada eksemplar baru yang ditambahkan.");
      }
    } catch (e) {
      setGalatImpor(pesanGalat(e));
    } finally {
      setMengimpor(false);
    }
  };

  const perbaikiSelisih = async () => {
    const banyak = ringkasanKatalog?.perlu_diperbaiki ?? 0;

    if (banyak > 0) {
      const yakin = window.confirm(
        `Perbaiki ${banyak} judul? Salinan yang ditandai hilang akan dihapus dari koleksi ` +
          "agar stok katalog sama dengan barang yang benar-benar ada. Tindakan ini tercatat di riwayat.",
      );
      if (!yakin) return;
    }

    setMemperbaiki(true);
    try {
      const res = await apiFetch<{ diperbaiki: number }>(
        "/api/eksemplar/rekonsiliasi",
        { method: "POST" },
      );
      toast.sukses(
        res.diperbaiki > 0
          ? `${res.diperbaiki} salinan hilang ditulis habis; stok disamakan.`
          : "Tidak ada salinan hilang — stok sudah sesuai.",
      );
      setSegarSalinan((s) => s + 1);
    } catch (e) {
      toast.gagal(pesanGalat(e));
    } finally {
      setMemperbaiki(false);
    }
  };

  useEffect(() => {
    if (!bolehKelolaBuku) return;

    let batal = false;

    ambilRekonsiliasiAwal<RingkasanKatalog>(segarSalinan)
      .then((res) => {
        if (!batal) setRingkasanKatalog(res);
      })
      .catch(() => {
        if (!batal) setRingkasanKatalog(null);
      });

    return () => {
      batal = true;
    };
  }, [bolehKelolaBuku, segarSalinan]);

  function resetFilter() {
    setQ("");
    setFilterKategori("Semua");
    setFilterStok("Semua");
    setHalaman(1);
  }

  function bukaTambah() {
    setEditId(null);
    setForm({ ...KOSONG_FORM });
    setKondisiSalinan("layak");
    setTanggalSalinan(new Date().toISOString().slice(0, 10));
    setKeteranganSalinan("");
    setNomorSalinan("");
    setKataKunciBuku("");
    setHasilPencarianBuku([]);
    setPesanPencarianBuku("");
    setOpenForm(true);
  }

  async function cariDataBuku() {
    const kataKunci = kataKunciBuku.trim();

    if (!kataKunci) {
      setPesanPencarianBuku(
        "Masukkan judul buku, ISBN, atau kata kunci terlebih dahulu.",
      );
      setHasilPencarianBuku([]);
      return;
    }

    setSedangMencariBuku(true);
    setPesanPencarianBuku("");
    setHasilPencarianBuku([]);

    try {
      const response = await fetch(
        `/api/buku/search?q=${encodeURIComponent(kataKunci)}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          cache: "no-store",
        },
      );

      const hasil = (await response.json()) as ResponsPencarianBuku;

      if (!response.ok || !hasil.sukses) {
        throw new Error(hasil.pesan || "Pencarian data buku gagal.");
      }

      setHasilPencarianBuku(Array.isArray(hasil.buku) ? hasil.buku : []);
      setPesanPencarianBuku(
        hasil.buku?.length
          ? `Ditemukan ${hasil.buku.length} data buku. Pilih data yang sesuai.`
          : hasil.pesan || "Buku tidak ditemukan. Coba judul atau ISBN lain.",
      );
    } catch (error) {
      setPesanPencarianBuku(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat mencari data buku.",
      );
    } finally {
      setSedangMencariBuku(false);
    }
  }

  function gunakanDataBuku(item: HasilPencarianBuku) {
    const kategoriCocok = KATEGORI_LIST.find(
      (kategori) =>
        kategori.toLocaleLowerCase("id-ID") ===
        (item.kategori || "").toLocaleLowerCase("id-ID"),
    );

    setForm((sebelumnya) => ({
      ...sebelumnya,
      judul: item.judul || sebelumnya.judul,
      penulis: item.penulis || sebelumnya.penulis,
      penerbit: item.penerbit || sebelumnya.penerbit,
      tahun: item.tahun || sebelumnya.tahun,
      isbn: item.isbn || sebelumnya.isbn,
      deskripsi: item.deskripsi || sebelumnya.deskripsi,
      gambar: item.sampul || sebelumnya.gambar,
      // Kategori, rak, dan stok tetap bisa ditentukan pengelola.
      kategori: kategoriCocok || sebelumnya.kategori,
    }));

    setPesanPencarianBuku(
      `Data "${item.judul}" sudah dimasukkan ke formulir. Periksa kembali sebelum menyimpan.`,
    );
  }

  async function muatArsip() {
    setMemuatArsip(true);
    try {
      const hasil = await apiFetch<{ buku: BukuArsip[] }>("/api/buku/arsip");
      setArsip(hasil.buku ?? []);
      setArsipTerbaca(true);
    } catch (error) {
      toast.gagal(
        error instanceof Error ? error.message : "Gagal memuat buku diarsipkan.",
      );
    } finally {
      setMemuatArsip(false);
    }
  }

  async function pulihkanBuku(item: BukuArsip) {
    setMemulihkan(item.id);
    try {
      await apiFetch(`/api/buku/${item.id}/pulihkan`, { method: "POST" });
      toast.sukses(`Buku "${item.judul}" dikembalikan ke katalog.`);
      setArsip((sebelumnya) => sebelumnya.filter((b) => b.id !== item.id));
      // Katalog memuat ulang agar buku hasil pemulihan langsung tampil.
      muatUlang(["buku"]);
    } catch (error) {
      toast.gagal(
        error instanceof Error ? error.message : "Buku gagal dipulihkan.",
      );
    } finally {
      setMemulihkan(null);
    }
  }

  function bukaEdit(item: Buku) {
    setEditId(item.id);

    setKataKunciBuku("");
    setHasilPencarianBuku([]);
    setPesanPencarianBuku("");

    setForm({
      judul: item.judul,
      penulis: item.penulis,
      penerbit: item.penerbit,
      tahun: String(item.tahun),
      isbn: item.isbn,
      kategori: item.kategori,
      rak: item.rak,
      stok: String(item.stok),
      deskripsi: item.deskripsi,
      harga: item.harga ? String(item.harga) : "",
      gambar: item.gambar ?? "",
    });

    setOpenForm(true);
  }

  async function simpan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const data = {
      judul: form.judul.trim(),
      penulis: form.penulis.trim(),
      penerbit: form.penerbit.trim(),
      tahun: Number(form.tahun) || new Date().getFullYear(),
      isbn: form.isbn.trim(),
      kategori: form.kategori,
      rak: form.rak.trim(),
      deskripsi: form.deskripsi.trim(),
      harga: Math.max(0, Number(form.harga) || 0),
      gambar: form.gambar.trim() || null,
    };

    if (!data.judul) {
      toast.gagal("Judul buku wajib diisi.");
      return;
    }

    // Stok tidak pernah dikirim dari formulir: saat menambah judul, jumlah
    // salinan yang membuat eksemplar sekaligus; saat mengubah judul, stok
    // dibiarkan mengikuti salinan yang sudah ada (trigger database).
    const hasilSimpan = editId
      ? await ubahBuku(editId, data)
      : await tambahBuku(
          { ...data, stok: 0 },
          Math.max(0, Number(form.stok) || 0),
          {
            kondisi: kondisiSalinan,
            tanggal: tanggalSalinan || undefined,
            keterangan: keteranganSalinan.trim() || undefined,
            nomor: nomorSalinan.trim() || undefined,
          },
        );

    if (!hasilSimpan.ok) {
      toast.gagal(hasilSimpan.pesan);
      return;
    }

    toast.sukses(hasilSimpan.pesan);

    setOpenForm(false);
  }

  /** Tambah satu salinan fisik langsung dari kartu judul. */
  async function tambahSalinan(item: Buku) {
    setMenambahSalinan(item.id);

    try {
      await apiFetch("/api/eksemplar", {
        method: "POST",
        body: { buku_id: item.id, jumlah: 1 },
      });
      toast.sukses(`1 salinan “${item.judul}” ditambahkan.`);
      muatUlang(["buku"]);
      setSegarSalinan((s) => s + 1);
    } catch (error) {
      toast.gagal(
        error instanceof Error ? error.message : "Gagal menambah salinan.",
      );
    } finally {
      setMenambahSalinan(null);
    }
  }

  async function konfirmasiPinjam() {
    if (!pinjamTarget || !anggotaIdUser) return;

    const hasilPinjam = await pinjamBuku(
      pinjamTarget.id,
      anggotaIdUser,
      tanggalPinjam,
    );

    if (hasilPinjam.ok) {
      toast.sukses(hasilPinjam.pesan);
    } else {
      toast.gagal(hasilPinjam.pesan);
    }

    setPinjamTarget(null);
    setTanggalPinjam(new Date().toISOString().slice(0, 10));
  }

  if (!siap) {
    return (
      <div className="grid min-h-64 place-items-center">
        <div className="text-center">
          <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-4 border-[var(--fill-strong)] border-t-[var(--brand-solid)]" />
          <p className="text-sm text-[var(--muted)]">Memuat katalog buku...</p>
        </div>
      </div>
    );
  }

  // Panel pencarian metadata dipakai formulir tambah yang ringkas, sama
  // seperti tampilan sebelumnya. Formulir edit tidak menampilkannya.
  const panelCariBuku = (
    <details className="group rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] p-3 sm:col-span-2 lg:col-span-3">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <div>
          <h3 className="text-sm font-bold text-[var(--foreground)]">
            Cari Data Buku Otomatis
          </h3>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
            Cari berdasarkan judul atau ISBN. Data yang ditemukan dapat
            digunakan untuk mengisi formulir, termasuk URL sampul.
          </p>
        </div>

        <span className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--brand-ink)] group-open:hidden">
          Buka
        </span>
        <span className="hidden shrink-0 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--brand-ink)] group-open:inline">
          Tutup
        </span>
      </summary>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          className="input min-w-0 flex-1"
          value={kataKunciBuku}
          onChange={(e) => setKataKunciBuku(e.target.value)}
          placeholder="Contoh: Hujan Tere Liye atau ISBN"
          aria-label="Cari data buku dari sumber eksternal"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void cariDataBuku();
            }
          }}
        />
        <button
          type="button"
          onClick={() => void cariDataBuku()}
          disabled={sedangMencariBuku || !kataKunciBuku.trim()}
          className="btn btn-primary shrink-0 disabled:cursor-not-allowed"
        >
          {sedangMencariBuku ? "Mencari..." : "Cari Buku"}
        </button>
      </div>

      {pesanPencarianBuku && (
        <p
          className="mt-3 text-xs leading-5 text-[var(--brand-ink)]"
          role="status"
        >
          {pesanPencarianBuku}
        </p>
      )}

      {hasilPencarianBuku.length > 0 && (
        /* data-lenis-prevent: roda mouse di atas daftar hasil menggulir daftar
           ini, bukan isi dialog (Lenis memegang roda mouse di dalam Modal). */
        <div
          className="mt-3 max-h-56 space-y-2 overflow-y-auto overscroll-contain"
          data-lenis-prevent
        >
          {hasilPencarianBuku.map((item, index) => (
            <article
              key={`${item.googleBooksId || item.isbn || item.judul}-${index}`}
              className="flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3"
            >
              <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--fill)]">
                {item.sampul ? (
                  // URL sampul berasal dari API pencarian eksternal.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.sampul}
                    alt={`Sampul ${item.judul}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="grid h-full place-items-center text-[10px] text-[var(--muted)]">
                    Tanpa sampul
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h4 className="line-clamp-2 text-sm font-bold text-[var(--foreground)]">
                  {item.judul || "Judul tidak tersedia"}
                </h4>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {item.penulis || "Penulis tidak diketahui"}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {[item.penerbit, item.tahun]
                    .filter(Boolean)
                    .join(" · ") || "Penerbit/tahun tidak tersedia"}
                </p>
                {item.isbn && (
                  <p className="mt-1 break-all text-[11px] text-[var(--muted)]">
                    ISBN: {item.isbn}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-[var(--nada-teal-bg)] px-2 py-1 text-[10px] font-semibold text-[var(--nada-teal-ink)]">
                    {item.sumber || "Sumber eksternal"}
                  </span>
                  <button
                    type="button"
                    onClick={() => gunakanDataBuku(item)}
                    className="rounded-lg bg-[var(--brand-solid)] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[var(--brand-solid-hover)]"
                  >
                    Gunakan Buku Ini
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </details>
  );

  return (
    <div className="min-w-0 space-y-5 pb-8">
      {/* KEPALA HALAMAN — label, judul, dan aksi pil seperti referensi. */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <span className="inline-flex rounded-[6px] bg-[var(--nada-teal-bg)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--brand-ink)]">
            Koleksi perpustakaan
          </span>
          <h1 className="pk-h1 mt-3">
            {bolehKelolaBuku ? "Manajemen Buku" : "Katalog Buku"}
          </h1>
          <p className="pk-lead">
            {bolehKelolaBuku
              ? "Kelola judul, stok, dan salinan fisik koleksi perpustakaan dalam satu tempat."
              : "Jelajahi koleksi buku yang tersedia di perpustakaan."}
          </p>
        </div>

        {/* Satu halaman untuk judul dan salinannya. Hanya "Tambah judul" yang
            tampil sebagai aksi; alat inventaris lain (label, impor, hitung
            fisik, arsip) dilipat ke menu "Lainnya" di sebelahnya. */}
        {bolehKelolaBuku && sedangMasuk && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
            <button
              type="button"
              onClick={bukaTambah}
              className="pil-utama inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[14.5px] transition hover:-translate-y-0.5 focus:outline-none focus:ring-4 focus:ring-[var(--brand-soft)] sm:w-auto"
            >
              <Ikon d={IKON.tambah} size={17} />
              Tambah judul
            </button>

            <div className="relative w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setMenuAlat((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuAlat}
                className="pil-putih inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[14.5px] transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--brand-soft)] sm:w-auto"
              >
                Lainnya
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className={`text-[var(--muted)] transition-transform ${menuAlat ? "rotate-180" : ""}`}
                  aria-hidden
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>

              {menuAlat && (
                <>
                  {/* Klik di mana pun menutup menu, termasuk saat halaman
                      digulir tanpa sengaja mengenai menunya. */}
                  <div
                    aria-hidden
                    className="fixed inset-0 z-40"
                    onClick={() => setMenuAlat(false)}
                  />
                  <div
                    role="menu"
                    className="absolute inset-x-0 top-full z-50 mt-2 min-w-[15.5rem] rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--card)] p-1.5 shadow-[0_24px_50px_-24px_rgba(14,42,32,0.34),0_2px_8px_-4px_rgba(14,42,32,0.14)] sm:inset-x-auto sm:right-0"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuAlat(false);
                        setLabelTerbuka(true);
                      }}
                      className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-[13.5px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--fill)]"
                    >
                      <Ikon d={IKON.cetak} size={17} />
                      Cetak label
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuAlat(false);
                        bukaImpor();
                      }}
                      className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-[13.5px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--fill)]"
                    >
                      <Ikon d={IKON.impor} size={17} />
                      Impor CSV
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuAlat(false);
                        void perbaikiSelisih();
                      }}
                      disabled={memperbaiki}
                      className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-[13.5px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--fill)] disabled:opacity-50"
                    >
                      <Ikon d={IKON.cek} size={17} />
                      {memperbaiki ? "Memperbaiki…" : "Perbaiki selisih"}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuAlat(false);
                        setBukaArsip(true);
                        void muatArsip();
                      }}
                      className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-[13.5px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--fill)]"
                    >
                      <Ikon d={IKON.arsip} size={17} />
                      <span className="flex-1">Buku diarsipkan</span>
                      {arsipTerbaca && (
                        <span className="rounded-full bg-[var(--fill)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-secondary)]">
                          {angka(arsip.length)}
                        </span>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {bolehKelolaBuku && sedangMasuk && (
        <section
          aria-label="Ringkasan salinan fisik"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
        >
          {/* Total contoh: seluruh baris inventaris. */}
          <article className="kpi-garis kpi-garis-sky flex flex-col gap-3 rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 pb-4 pt-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <p className="whitespace-nowrap pt-1 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--muted)]">
                Total eksemplar
              </p>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-[linear-gradient(145deg,#5b4bb5,#3a2f83)] text-white">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M12 2.8 20 7.2v9.6L12 21.2 4 16.8V7.2l8-4.4Z" />
                </svg>
              </span>
            </div>

            <div>
              <p className="text-[30px] font-extrabold leading-none tracking-[-0.03em]">
                {ringkasanKatalog ? totalSalinan : "—"}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-tight text-[var(--muted)]">
                di {ringkasanKatalog ? ringkasanKatalog.total_judul : "—"} judul
              </p>
            </div>

            <div
              role="img"
              aria-label="Seluruh baris inventaris"
              className="mt-auto h-1 w-full overflow-hidden rounded-full bg-[var(--fill)]"
            >
              <div className="h-full w-full rounded-full bg-[linear-gradient(90deg,#7b6bd4,#3a2f83)]" />
            </div>
          </article>

          <article className="kpi-garis kpi-garis-teal flex flex-col gap-3 rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 pb-4 pt-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <p className="whitespace-nowrap pt-1 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--muted)]">
                Tersedia
              </p>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-[#2ebd8b] text-white">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
            </div>

            <div>
              <p className="text-[30px] font-extrabold leading-none tracking-[-0.03em]">
                {ringkasanKatalog ? jumlahTersedia : "—"}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-tight text-[var(--muted)]">
                {persenBulat(jumlahTersedia, totalSalinan)}% siap dipinjam
              </p>
            </div>

            <div
              role="img"
              aria-label={`${persenBulat(jumlahTersedia, totalSalinan)} persen salinan siap dipinjam`}
              className="mt-auto h-1 w-full overflow-hidden rounded-full bg-[var(--fill)]"
            >
              <div
                className="h-full rounded-full bg-[#34c78a]"
                style={{ width: `${persenBulat(jumlahTersedia, totalSalinan)}%` }}
              />
            </div>
          </article>

          <article className="kpi-garis kpi-garis-amber flex flex-col gap-3 rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 pb-4 pt-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <p className="whitespace-nowrap pt-1 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--muted)]">
                Dipinjam
              </p>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-[#f5a623] text-white">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M4 8h13l-3.5-3.5M17 8l-3.5 3.5M20 16H7l3.5-3.5M7 16l3.5 3.5" />
                </svg>
              </span>
            </div>

            <div>
              <p className="text-[30px] font-extrabold leading-none tracking-[-0.03em]">
                {ringkasanKatalog ? jumlahDipinjam : "—"}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-tight text-[var(--muted)]">
                {persenBulat(jumlahDipinjam, totalSalinan)}% sedang di luar
              </p>
            </div>

            <div
              role="img"
              aria-label={`${persenBulat(jumlahDipinjam, totalSalinan)} persen salinan sedang dipinjam`}
              className="mt-auto h-1 w-full overflow-hidden rounded-full bg-[var(--fill)]"
            >
              <div
                className="h-full rounded-full bg-[#f5a623]"
                style={{ width: `${persenBulat(jumlahDipinjam, totalSalinan)}%` }}
              />
            </div>
          </article>

          <article className="kpi-garis kpi-garis-rose flex flex-col gap-3 rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 pb-4 pt-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <p className="whitespace-nowrap pt-1 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--muted)]">
                Rusak / hilang
              </p>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-[#ef4d7a] text-white">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                </svg>
              </span>
            </div>

            <div>
              <p className="text-[30px] font-extrabold leading-none tracking-[-0.03em]">
                {ringkasanKatalog ? jumlahBermasalah : "—"}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-tight text-[var(--muted)]">
                {(ringkasanKatalog?.total_rusak ?? 0)} rusak ·{" "}
                {(ringkasanKatalog?.total_hilang ?? 0)} hilang
              </p>
            </div>

            <div
              role="img"
              aria-label={`${jumlahBermasalah} salinan rusak atau hilang`}
              className="mt-auto h-1 w-full overflow-hidden rounded-full bg-[var(--fill)]"
            >
              <div
                className="h-full rounded-full bg-[#ef4d7a]"
                style={{ width: `${persenBulat(jumlahBermasalah, totalSalinan)}%` }}
              />
            </div>
          </article>

          <article className="kpi-garis kpi-garis-amber flex flex-col gap-3 rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 pb-4 pt-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <p className="whitespace-nowrap pt-1 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--muted)]">
                Perlu diperbaiki
              </p>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-[#f5a623] text-white">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                </svg>
              </span>
            </div>

            <div>
              <p className="text-[30px] font-extrabold leading-none tracking-[-0.03em]">
                {ringkasanKatalog ? judulSelisih : "—"}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-tight text-[var(--muted)]">
                judul dengan selisih stok
              </p>
            </div>

            <div
              role="img"
              aria-label={`${judulSelisih} judul perlu diperbaiki`}
              className="mt-auto h-1 w-full overflow-hidden rounded-full bg-[var(--fill)]"
            >
              <div
                className="h-full rounded-full bg-[#f5a623]"
                style={{
                  width: `${persenBulat(judulSelisih, ringkasanKatalog?.total_judul ?? 0)}%`,
                }}
              />
            </div>
          </article>
        </section>
      )}

      {/* PENCARIAN DAN FILTER — langsung di atas latar, tanpa kartu putih. */}
      <section className="flex flex-col">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <label className="pil-terapung cincin-ganda relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
              <Ikon d={IKON.cari} size={17} />
            </span>

            <input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setHalaman(1);
              }}
              placeholder="Cari judul buku, penulis, ISBN, atau penerbit..."
              aria-label="Cari buku"
              className="pil-putih tanpa-kotak-fokus h-10 w-full rounded-full pl-10 pr-4 text-[13px] outline-none transition placeholder:text-[var(--text-muted)]"
            />
          </label>

          <label className="pil-terapung cincin-ganda relative shrink-0 rounded-full">
            <span className="sr-only">Filter stok</span>
            <select
              value={filterStok}
              onChange={(e) => {
                setHalaman(1);
                setFilterStok(
                  e.target.value as "Semua" | "Tersedia" | "Habis",
                );
              }}
              className="pil-putih tanpa-kotak-fokus h-10 w-full rounded-full px-4 text-[13px] outline-none transition sm:w-[190px]"
            >
              <option value="Semua">Semua stok</option>
              <option value="Tersedia">Tersedia</option>
              <option value="Habis">Stok habis</option>
            </select>
          </label>
        </div>

        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1.5 text-[12.5px] font-semibold text-[var(--text-secondary)]">
              Kategori
            </span>

            {daftarKategori.map((kategori) => {
              const aktif = filterKategori === kategori;

              return (
                <button
                  key={kategori}
                  type="button"
                  onClick={() => {
                    setFilterKategori(kategori);
                    setHalaman(1);
                  }}
                  className={`rounded-full px-4 py-2 text-[12.5px] font-bold transition ${
                    aktif
                      ? "bg-[linear-gradient(180deg,#34c78a,#1f9d68)] text-white shadow-[0_8px_16px_-10px_rgba(31,154,100,0.95)]"
                      : "pil-putih text-[var(--foreground)] hover:text-[var(--brand-ink)]"
                  }`}
                >
                  {kategori}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={resetFilter}
            className="shrink-0 self-start text-xs font-semibold text-[var(--brand-ink)] transition hover:opacity-75 hover:underline sm:self-center"
          >
            Reset filter
          </button>
        </div>
      </section>

      {/* JUDUL HASIL */}
      <section id="katalog" className="scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-extrabold tracking-tight text-[var(--foreground)]">
              Koleksi Perpustakaan
            </h2>
            <p className="mt-1 text-[13px] text-[var(--muted)]">
              <span className="font-semibold text-[var(--foreground)]">
                <AngkaHitung nilai={hasil.length} />
              </span>{" "}
              {hasil.length === buku.length ? (
                "judul buku"
              ) : (
                <>
                  dari <AngkaHitung nilai={buku.length} /> judul buku
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Tampilan katalog"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-soft)] p-1"
            >
              <button
                type="button"
                aria-pressed={tampilan === "grid"}
                onClick={() => setTampilan("grid")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition ${
                  tampilan === "grid"
                    ? "bg-[var(--surface)] text-[var(--brand-ink)] shadow-[0_2px_6px_-2px_rgba(14,42,32,0.25)]"
                    : "text-[var(--muted)] hover:text-[var(--brand-ink)]"
                }`}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                </svg>
                Grid
              </button>
              <button
                type="button"
                aria-pressed={tampilan === "tabel"}
                onClick={() => setTampilan("tabel")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition ${
                  tampilan === "tabel"
                    ? "bg-[var(--surface)] text-[var(--brand-ink)] shadow-[0_2px_6px_-2px_rgba(14,42,32,0.25)]"
                    : "text-[var(--muted)] hover:text-[var(--brand-ink)]"
                }`}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                </svg>
                Tabel
              </button>
            </div>

            <div className="flex items-center gap-1.5 rounded-full bg-[var(--nada-green-bg)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--nada-green-ink)]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Katalog aktif
            </div>
          </div>
        </div>

        {/* KARTU KOLEKSI */}
        {hasil.length === 0 ? (
          <div className="pk-kaca-kartu rounded-[22px] border border-dashed px-5 py-12 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-ink)]">
              <Ikon d={IKON.cari} size={26} />
            </div>

            <h3 className="mt-4 text-base font-bold">Buku tidak ditemukan</h3>

            <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-[var(--muted)]">
              Tidak ada koleksi yang cocok dengan pencarian atau filter yang
              dipilih. Coba kata kunci atau kategori lainnya.
            </p>

            <button
              type="button"
              onClick={resetFilter}
              className="mt-4 rounded-full bg-[var(--brand-solid)] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:bg-[var(--brand-solid-hover)]"
            >
              Tampilkan Semua Buku
            </button>
          </div>
        ) : tampilan === "grid" ? (
          <div ref={kisiRef}>
          <NaikBertahap className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {hasilHalaman.map((item) => {
              const stok = Math.max(0, Number(stokTersedia(item.id)) || 0);
              const tersedia = stok > 0;

              return (
                <article
                  key={item.id}
                  className="group flex h-full min-w-0 flex-col rounded-[20px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-4 shadow-[0_10px_30px_-26px_rgba(14,42,32,0.5)] transition duration-[var(--durasi-cepat)] hover:-translate-y-0.5 hover:border-[var(--brand-light)] hover:shadow-[0_20px_36px_-26px_rgba(14,42,32,0.55)]"
                >
                  {/* SAMPUL + INFORMASI — sampul tegak di kiri, teks di kanan. */}
                  <div className="flex min-w-0 gap-3">
                    <button
                      type="button"
                      onClick={() => setDetailTarget(item)}
                      aria-label={`Lihat detail buku ${item.judul}`}
                      className="w-[92px] shrink-0 self-start overflow-hidden rounded-[12px] bg-[var(--surface-soft)] shadow-[0_14px_22px_-16px_rgba(14,42,32,0.7)] ring-1 ring-[var(--kaca-garis)] transition focus:outline-none focus:ring-4 focus:ring-[var(--brand-soft)]"
                    >
                      <span className="block aspect-[3/4] w-full transition duration-300 group-hover:scale-[1.03]">
                        <SampulBuku
                          buku={item}
                          className="h-full w-full"
                          rounded=""
                        />
                      </span>
                    </button>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="w-fit max-w-full truncate rounded-full bg-[var(--nada-green-bg)] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.09em] text-[var(--nada-green-ink)]">
                        {item.kategori || "Umum"}
                      </span>

                      <h3
                        className="mt-2 line-clamp-2 text-[16.5px] font-extrabold leading-[1.22] tracking-tight text-[var(--foreground)] transition group-hover:text-[var(--brand-ink)]"
                        title={item.judul}
                      >
                        {item.judul}
                      </h3>

                      <p
                        className="mt-1.5 truncate text-[12.5px] text-[var(--muted)]"
                        title={item.penulis}
                      >
                        {item.penulis || "Penulis tidak diketahui"}
                      </p>

                      <p className="mt-1 line-clamp-2 text-[12px] leading-[1.45] text-[var(--text-muted)]">
                        {item.penerbit
                          ? `${item.penerbit}${item.tahun ? ` · ${item.tahun}` : ""}`
                          : item.tahun || "Penerbit belum tersedia"}
                      </p>
                    </div>
                  </div>

                  {/* STOK — satu strip memanjang: status di kiri, total di kanan. */}
                  <div className="mt-auto flex items-center justify-between gap-2 rounded-[12px] bg-[var(--nada-green-bg)] px-3 py-2.5">
                    <span
                      className={`inline-flex shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold ${
                        tersedia
                          ? "bg-[var(--surface)] text-[var(--nada-green-ink)]"
                          : "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]"
                      }`}
                    >
                      {tersedia ? `${angka(stok)} tersedia` : "0 tersedia"}
                    </span>

                    <span className="truncate text-[12.5px] font-semibold text-[var(--foreground)]">
                      Total {angka(item.stok)} eksemplar
                    </span>
                  </div>

                  {/* AKSI — Detail lebar, lalu edit & hapus berbentuk ikon bulat. */}
                  <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailTarget(item)}
                        className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--kaca-garis)] text-[13.5px] font-semibold text-[var(--foreground)] transition hover:border-[var(--brand-light)] hover:bg-[var(--surface-soft)] hover:text-[var(--brand-ink)]"
                        aria-label={`Lihat detail buku ${item.judul}`}
                      >
                        Detail
                        <Ikon d={IKON.panah} size={12} />
                      </button>

                      {sedangMasuk && bolehKelolaBuku && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => bukaEdit(item)}
                            title="Edit buku"
                            aria-label={`Edit ${item.judul}`}
                            className="grid h-11 w-11 place-items-center rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] text-[var(--foreground)] transition hover:border-[var(--brand-light)] hover:text-[var(--brand-ink)]"
                          >
                            <Ikon d={IKON.edit} size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setHapusTarget(item)}
                            title="Hapus buku"
                            aria-label={`Hapus ${item.judul}`}
                            className="grid h-11 w-11 place-items-center rounded-full bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)] transition hover:brightness-95"
                          >
                            <Ikon d={IKON.hapus} size={14} />
                          </button>
                        </div>
                      )}

                      {sedangMasuk &&
                        !bolehKelolaBuku &&
                        anggotaIdUser &&
                        bolehPinjam && (
                          <button
                            type="button"
                            disabled={!tersedia}
                            onClick={() => {
                              setPinjamTarget(item);
                              setTanggalPinjam(
                                new Date().toISOString().slice(0, 10),
                              );
                            }}
                            className="ml-auto rounded-full bg-[var(--brand-solid)] px-3.5 py-1.5 text-[11.5px] font-bold text-white transition hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:bg-[var(--fill)] disabled:text-[var(--muted)]"
                          >
                            {tersedia ? "Pinjam" : "Stok habis"}
                          </button>
                        )}
                  </div>
                </article>
              );
            })}
          </NaikBertahap>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <table className="w-full min-w-[980px] table-fixed border-collapse text-left">
              <colgroup>
                <col />
                <col className="w-[112px]" />
                <col className="w-[104px]" />
                <col className="w-[134px]" />
                <col className="w-[80px]" />
                <col className="w-[152px]" />
                <col className="w-[170px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border)]">
                  {[
                    "Judul",
                    "Kategori",
                    "Rak",
                    "Tersedia",
                    "Dipinjam",
                    "Status",
                  ].map((judul) => (
                    <th
                      key={judul}
                      className="px-3.5 py-2.5 text-[10px] font-extrabold uppercase tracking-[0.09em] text-[var(--muted)] first:pl-5"
                    >
                      {judul}
                    </th>
                  ))}
                  <th className="py-2.5 pl-3.5 pr-4" />
                </tr>
              </thead>
              <tbody>
                {hasilHalaman.map((item, index) => {
                  const info = ringkasanPerBuku.get(item.id);
                  const stok = Math.max(
                    0,
                    Number(stokTersedia(item.id)) || 0,
                  );
                  const tersedia = stok > 0;
                  const jumlahSalinan = (petaSalinan.get(item.id) ?? []).length;
                  const totalFisik = info
                    ? Number(info.total_eksemplar) || 0
                    : jumlahSalinan || Number(item.stok) || 0;
                  const tersediaN = info ? Number(info.tersedia) || 0 : stok;
                  const dipinjamN = info ? Number(info.dipinjam) || 0 : 0;
                  const rusakHilang = info
                    ? (Number(info.rusak) || 0) + (Number(info.hilang) || 0)
                    : 0;
                  const selisih = info ? Number(info.selisih) || 0 : 0;
                  const persenTersedia =
                    totalFisik > 0
                      ? Math.min(100, (tersediaN / totalFisik) * 100)
                      : 0;

                  const warnaAvatar = [
                    "#4f46e5",
                    "#f0a020",
                    "#ef476f",
                    "#1fbf8f",
                    "#7c3aed",
                    "#22a06b",
                  ][(mulai + index) % 6];

                  return (
                    <tr
                      key={item.id}
                      className="border-b border-[var(--border)] transition last:border-0 hover:bg-[var(--surface-soft)]"
                    >
                      <td className="py-2.5 pl-5 pr-3.5">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(item)}
                          aria-label={`Lihat detail buku ${item.judul}`}
                          className="flex w-full items-center gap-3 text-left"
                        >
                          <span
                            className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[9px] text-[11.5px] font-bold text-white"
                            style={{ backgroundColor: warnaAvatar }}
                          >
                            {inisialJudul(item.judul)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[12.5px] font-bold leading-snug text-[var(--foreground)]">
                              {item.judul}
                            </span>
                            <span className="mt-0.5 block truncate text-[10.5px] text-[var(--muted)]">
                              {item.penulis || "Penulis tidak diketahui"}
                            </span>
                          </span>
                        </button>
                      </td>

                      <td className="truncate px-3.5 py-2.5 text-[12px] text-[var(--foreground)]">
                        {item.kategori || "—"}
                      </td>

                      <td className="px-3.5 py-2.5">
                        {item.rak ? (
                          <span className="text-[12px] text-[var(--foreground)]">
                            {item.rak}
                          </span>
                        ) : (
                          <span className="inline-flex h-[22px] items-center rounded-full bg-[var(--nada-slate-bg)] px-2.5 text-[10.5px] font-semibold leading-none text-[var(--nada-slate-ink)]">
                            Tanpa rak
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5">
                        <div className="w-[88px]">
                          <p className="text-[12.5px] font-bold tabular-nums text-[var(--foreground)]">
                            {tersediaN}{" "}
                            <span className="font-semibold text-[var(--muted)]">
                              / {totalFisik}
                            </span>
                          </p>
                          <span className="mt-1.5 block h-1 w-full overflow-hidden rounded-full bg-[var(--fill)]">
                            <span
                              className="block h-full rounded-full bg-[linear-gradient(90deg,#34c78a,#12a06a)]"
                              style={{ width: `${persenTersedia}%` }}
                            />
                          </span>
                        </div>
                      </td>

                      <td className="px-3.5 py-2.5 text-[12.5px] font-semibold tabular-nums text-[var(--foreground)]">
                        {dipinjamN}
                      </td>

                      <td className="px-3.5 py-2.5">
                        {totalFisik === 0 ? (
                          <span className="inline-flex h-[22px] items-center rounded-full bg-[var(--nada-slate-bg)] px-2.5 text-[10.5px] font-semibold leading-none text-[var(--nada-slate-ink)]">
                            Belum ada eksemplar
                          </span>
                        ) : rusakHilang > 0 ? (
                          <span className="inline-flex h-[22px] items-center rounded-full bg-[var(--nada-rose-bg)] px-2.5 text-[10.5px] font-semibold leading-none text-[var(--nada-rose-ink)]">
                            {rusakHilang} rusak/hilang
                          </span>
                        ) : selisih !== 0 ? (
                          <span className="inline-flex items-center gap-2">
                            <span className="inline-flex h-[22px] items-center rounded-full bg-[var(--nada-amber-bg)] px-2.5 text-[10.5px] font-semibold leading-none text-[var(--nada-amber-ink)]">
                              Selisih {selisih > 0 ? `+${selisih}` : selisih}
                            </span>
                            <button
                              type="button"
                              onClick={() => void perbaikiSelisih()}
                              className="text-[11px] font-semibold text-[var(--brand-ink)] hover:underline"
                            >
                              Perbaiki
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex h-[22px] items-center rounded-full bg-[var(--nada-green-bg)] px-2.5 text-[10.5px] font-semibold leading-none text-[var(--nada-green-ink)]">
                            Sesuai
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 pl-3.5 pr-4">
                        <div className="flex items-center justify-end gap-2">
                          {bolehKelolaBuku ? (
                            <>
                              <details className="group relative">
                                <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--foreground)] transition hover:border-[var(--brand-light)] hover:text-[var(--brand-ink)] [&::-webkit-details-marker]:hidden">
                                  Salinan
                                  <svg
                                    width="12"
                                    height="12"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2.4"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden
                                    className="transition group-open:rotate-180"
                                  >
                                    <path d="m6 9 6 6 6-6" />
                                  </svg>
                                </summary>

                                <div className="absolute right-0 top-full z-20 mt-1 w-44 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[0_18px_40px_-24px_rgba(14,42,32,0.55)]">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.currentTarget
                                        .closest("details")
                                        ?.removeAttribute("open");
                                      setDetailTarget(item);
                                    }}
                                    className="block w-full rounded-lg px-3 py-2 text-left text-[12px] font-medium text-[var(--foreground)] transition hover:bg-[var(--surface-soft)]"
                                  >
                                    Lihat salinan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.currentTarget
                                        .closest("details")
                                        ?.removeAttribute("open");
                                      void tambahSalinan(item);
                                    }}
                                    className="block w-full rounded-lg px-3 py-2 text-left text-[12px] font-medium text-[var(--foreground)] transition hover:bg-[var(--surface-soft)]"
                                  >
                                    Tambah salinan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.currentTarget
                                        .closest("details")
                                        ?.removeAttribute("open");
                                      setLabelTerbuka(true);
                                    }}
                                    className="block w-full rounded-lg px-3 py-2 text-left text-[12px] font-medium text-[var(--foreground)] transition hover:bg-[var(--surface-soft)]"
                                  >
                                    Cetak label
                                  </button>
                                </div>
                              </details>

                              <button
                                type="button"
                                onClick={() => bukaEdit(item)}
                                aria-label={`Edit ${item.judul}`}
                                title="Edit buku"
                                className="grid h-8 w-8 place-items-center rounded-full border border-[var(--kaca-garis)] text-[var(--muted)] transition hover:border-[var(--brand-light)] hover:text-[var(--brand-ink)]"
                              >
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.9"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden
                                >
                                  <path d="M12 20h9" />
                                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                </svg>
                              </button>

                              <button
                                type="button"
                                onClick={() => setHapusTarget(item)}
                                aria-label={`Hapus ${item.judul}`}
                                title="Hapus buku"
                                className="grid h-8 w-8 place-items-center rounded-full bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)] transition hover:brightness-95"
                              >
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.9"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden
                                >
                                  <path d="M3 6h18 M8 6V4h8v2 M6 6l1 14h10l1-14 M10 11v6 M14 11v6" />
                                </svg>
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setDetailTarget(item)}
                                className="rounded-full border border-[var(--kaca-garis)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--foreground)] transition hover:border-[var(--brand-light)] hover:text-[var(--brand-ink)]"
                              >
                                Detail
                              </button>

                              {sedangMasuk &&
                                anggotaIdUser &&
                                bolehPinjam && (
                                  <button
                                    type="button"
                                    disabled={!tersedia}
                                    onClick={() => {
                                      setPinjamTarget(item);
                                      setTanggalPinjam(
                                        new Date().toISOString().slice(0, 10),
                                      );
                                    }}
                                    className="rounded-full bg-[var(--brand-solid)] px-3.5 py-1.5 text-[11.5px] font-bold text-white transition hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:bg-[var(--fill)] disabled:text-[var(--muted)]"
                                  >
                                    {tersedia ? "Pinjam" : "Habis"}
                                  </button>
                                )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          halaman={halamanAman}
          totalHalaman={totalHalaman}
          mulai={mulai}
          total={hasil.length}
          perHalaman={perHalaman}
          satuan="judul buku"
          onPilih={setHalaman}
          label="Navigasi halaman katalog"
          className="mt-6"
        />
      </section>

      {/* FOOTER KATALOG */}
      <footer className="flex flex-col justify-between gap-2 border-t border-[var(--kaca-garis)] pt-4 text-xs text-[var(--muted)] sm:flex-row sm:items-center">
        <p>Katalog PustakaKu · Data mengikuti koleksi perpustakaan.</p>

        <p className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Katalog siap digunakan
        </p>
      </footer>

      {/* MODAL DETAIL BUKU */}
    {/* MODAL DETAIL BUKU */}
<Modal
  open={!!detailTarget}
  onClose={() => setDetailTarget(null)}
  title="Detail Buku"
  width="max-w-2xl"
>
  {detailTarget && (
    <div className="space-y-3">

      {/* INFORMASI UTAMA */}
      <div className="flex items-start gap-4">
        {/* SAMPUL */}
        <div className="w-24 shrink-0 sm:w-28">
          <div className="aspect-[3/4] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <SampulBuku
              buku={detailTarget}
              className="h-full w-full"
              rounded=""
            />
          </div>
        </div>

        {/* JUDUL DAN STATUS */}
        <div className="min-w-0 flex-1">
          <span className="inline-flex rounded-full bg-[var(--nada-teal-bg)] px-3 py-1 text-xs font-semibold text-[var(--nada-teal-ink)]">
            {detailTarget.kategori || "Umum"}
          </span>

          <h2 className="mt-2 text-lg font-bold leading-snug text-[var(--foreground)]">
            {detailTarget.judul}
          </h2>

          <p className="mt-1 text-sm text-[var(--muted)]">
            Oleh {detailTarget.penulis || "Penulis tidak diketahui"}
          </p>

          <div className="mt-3">
            {stokTersedia(detailTarget.id) > 0 ? (
              <span className="inline-flex rounded-full bg-[var(--nada-green-bg)] px-3 py-1 text-xs font-semibold text-[var(--nada-green-ink)]">
                Tersedia
              </span>
            ) : (
              <span className="inline-flex rounded-full bg-[var(--nada-rose-bg)] px-3 py-1 text-xs font-semibold text-[var(--nada-rose-ink)]">
                Stok Habis
              </span>
            )}
          </div>

          <p className="mt-2 text-xs text-[var(--muted)]">
            {detailTarget.penerbit || "Penerbit tidak tersedia"}
            {detailTarget.tahun ? ` · ${detailTarget.tahun}` : ""}
          </p>
        </div>
      </div>

      {/* INFORMASI BUKU */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <h3 className="mb-2 text-sm font-bold text-[var(--foreground)]">
          Informasi Buku
        </h3>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <p className="text-xs text-[var(--muted)]">ISBN</p>
            <p className="mt-1 break-all text-sm font-medium text-[var(--foreground)]">
              {detailTarget.isbn || "-"}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--muted)]">Tahun Terbit</p>
            <p className="mt-1 text-sm font-medium text-[var(--foreground)]">
              {detailTarget.tahun || "-"}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--muted)]">Penerbit</p>
            <p className="mt-1 text-sm font-medium text-[var(--foreground)]">
              {detailTarget.penerbit || "-"}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--muted)]">Lokasi Rak</p>
            <p className="mt-1 text-sm font-medium text-[var(--foreground)]">
              {detailTarget.rak || "-"}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--muted)]">Kategori</p>
            <p className="mt-1 text-sm font-medium text-[var(--foreground)]">
              {detailTarget.kategori || "Umum"}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--muted)]">Stok Tersedia</p>
            <p className="mt-1 text-sm font-semibold text-[var(--nada-green-ink)]">
              {angka(
                Math.max(0, Number(stokTersedia(detailTarget.id)) || 0)
              )} eksemplar
            </p>
          </div>
        </div>
      </div>

      {/* SALINAN FISIK — inventaris judul ini tampil langsung di katalog. */}
      {bolehKelolaBuku && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              Salinan Fisik
              {!memuatSalinan && ` (${salinanDetail.length})`}
            </h3>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void tambahSalinan(detailTarget)}
                disabled={menambahSalinan === detailTarget.id}
              >
                {menambahSalinan === detailTarget.id
                  ? "Menambah…"
                  : "Tambah Salinan"}
              </button>
            </div>
          </div>

          {memuatSalinan ? (
            <p className="py-2 text-sm text-[var(--muted)]">Memuat salinan…</p>
          ) : salinanDetail.length === 0 ? (
            <p className="py-2 text-sm text-[var(--muted)]">
              Belum ada salinan fisik untuk judul ini. Tambahkan salinan agar
              bisa dipinjam dan dilabeli.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {salinanDetail.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                      {s.nomor_inventaris}
                    </span>
                    <BadgeStatus status={s.status} />
                    <BadgeKondisi kondisi={s.kondisi_fisik} />
                  </div>

                  <span className="text-xs text-[var(--muted)]">
                    {tanggalPanjang(s.tanggal_pengadaan)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <Link
            href="/inventaris/eksemplar"
            className="mt-2 inline-block text-xs font-semibold text-[var(--brand-ink)] hover:underline"
          >
            Kelola salinan lengkap
          </Link>
        </div>
      )}

      {/* DESKRIPSI */}
      <div>
        <h3 className="mb-1 text-sm font-bold text-[var(--foreground)]">
          Deskripsi Buku
        </h3>

        <p className="line-clamp-3 whitespace-pre-line text-sm leading-6 text-[var(--muted)]">
          {detailTarget.deskripsi?.trim() ||
            "Belum ada deskripsi untuk buku ini."}
        </p>
      </div>

      {/* TOMBOL AKSI */}
      <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
        <button
          type="button"
          onClick={() => setDetailTarget(null)}
          className="btn btn-ghost"
        >
          Tutup
        </button>

        {sedangMasuk &&
          !bolehKelolaBuku &&
          anggotaIdUser &&
          bolehPinjam && (
            <button
              type="button"
              disabled={stokTersedia(detailTarget.id) <= 0}
              onClick={() => {
                setPinjamTarget(detailTarget);
                setTanggalPinjam(
                  new Date().toISOString().slice(0, 10)
                );
                setDetailTarget(null);
              }}
              className="btn btn-primary disabled:cursor-not-allowed"
            >
              {stokTersedia(detailTarget.id) > 0
                ? "Pinjam Buku"
                : "Stok Habis"}
            </button>
          )}
      </div>

    </div>
  )}
</Modal>

      {/* MODAL TAMBAH DAN EDIT BUKU */}
      <Modal
        open={openForm}
        onClose={() => setOpenForm(false)}
        title={editId ? "Edit Buku" : "Tambah Judul Baru"}
        width="max-w-2xl"
        footer={editId ? (
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost h-9 px-4 text-[12.5px]"
              onClick={() => setOpenForm(false)}
            >
              Batal
            </button>
            <button
              type="submit"
              form="form-buku"
              className="btn btn-primary h-9 px-4 text-[12.5px]"
            >
              {editId ? "Simpan perubahan" : "Tambah Buku"}
            </button>
          </div>
        ) : undefined}
      >
        {!editId ? (
          <form
            onSubmit={simpan}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {panelCariBuku}

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label">Judul Buku *</label>
              <input
                className="input"
                value={form.judul}
                onChange={(e) => setForm({ ...form, judul: e.target.value })}
                placeholder="Masukkan judul buku"
                required
                autoFocus
              />
            </div>

            <div>
              <label className="label">Penulis</label>
              <input
                className="input"
                value={form.penulis}
                onChange={(e) => setForm({ ...form, penulis: e.target.value })}
                placeholder="Nama penulis"
              />
            </div>

            <div>
              <label className="label">Penerbit</label>
              <input
                className="input"
                value={form.penerbit}
                onChange={(e) => setForm({ ...form, penerbit: e.target.value })}
                placeholder="Nama penerbit"
              />
            </div>

            <div>
              <label className="label">Tahun Terbit</label>
              <input
                className="input"
                type="number"
                min="0"
                value={form.tahun}
                onChange={(e) => setForm({ ...form, tahun: e.target.value })}
              />
            </div>

            <div>
              <label className="label">ISBN</label>
              <input
                className="input"
                value={form.isbn}
                onChange={(e) => setForm({ ...form, isbn: e.target.value })}
                placeholder="Nomor ISBN"
              />
            </div>

            <div>
              <label className="label">Kategori</label>
              <select
                className="input"
                value={form.kategori}
                onChange={(e) =>
                  setForm({
                    ...form,
                    kategori: e.target.value as Kategori,
                  })
                }
              >
                {KATEGORI_LIST.map((kategori) => (
                  <option key={kategori} value={kategori}>
                    {kategori}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Lokasi Rak</label>
              <input
                className="input"
                value={form.rak}
                onChange={(e) => setForm({ ...form, rak: e.target.value })}
                placeholder="Contoh: A-1"
              />
            </div>

            <div>
              <label className="label">Jumlah Stok</label>
              <input
                className="input"
                type="number"
                min="0"
                value={form.stok}
                onChange={(e) => setForm({ ...form, stok: e.target.value })}
              />
            </div>

            <div>
              <label className="label">Harga Buku (Rp)</label>
              <input
                className="input"
                type="number"
                min="0"
                step="1000"
                value={form.harga}
                onChange={(e) => setForm({ ...form, harga: e.target.value })}
                placeholder="Kosongkan bila belum diketahui"
              />
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Dipakai sebagai denda penggantian bila salinan dinyatakan hilang
                saat pengembalian.
              </p>
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label className="label">Deskripsi Buku</label>
              <textarea
                className="input"
                rows={2}
                value={form.deskripsi}
                onChange={(e) =>
                  setForm({ ...form, deskripsi: e.target.value })
                }
                placeholder="Deskripsi singkat tentang buku"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label">URL Gambar Sampul</label>

              <div className="flex items-start gap-3">
                <SampulBuku
                  buku={{
                    judul: form.judul || "Judul buku",
                    penulis: form.penulis,
                    gambar: form.gambar,
                  }}
                  className="h-20 w-[56px] shrink-0"
                  tampilkanJudul={false}
                />

                <div className="min-w-0 flex-1">
                  <input
                    className="input"
                    type="url"
                    value={form.gambar}
                    onChange={(e) =>
                      setForm({ ...form, gambar: e.target.value })
                    }
                    placeholder="https://contoh.com/sampul.jpg"
                  />

                  <p className="mt-1.5 text-xs leading-5 text-[var(--muted)]">
                    Kosongkan untuk memakai sampul otomatis. Jika menggunakan
                    URL, pastikan gambar dapat diakses.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3 sm:col-span-2 lg:col-span-3">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setOpenForm(false)}
              >
                Batal
              </button>

              <button type="submit" className="btn btn-primary">
                Tambah Buku
              </button>
            </div>
          </form>
        ) : (
        <form id="form-buku" onSubmit={simpan} className="form-judul flex flex-col gap-3.5">
          {!editId && (
            <details className="group rounded-2xl border border-[var(--border)] bg-[var(--brand-soft)] px-3.5 py-3">
              <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--brand)_18%,transparent)] text-[var(--brand-ink)]">
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
                    <path d="M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15z" />
                  </svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-extrabold leading-[1.35] text-[var(--foreground)]">
                    Isi otomatis dari judul atau ISBN
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-[1.45] text-[var(--text-secondary)]">
                    Data yang ditemukan bisa mengisi formulir, termasuk URL
                    sampul.
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-[11.5px] font-bold text-[var(--foreground)] shadow-[0_1px_2px_rgba(14,42,32,0.06)] group-open:hidden">
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    aria-hidden
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="M20 20l-3.5-3.5" />
                  </svg>
                  Cari data
                </span>
                <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-[11.5px] font-bold text-[var(--foreground)] group-open:inline-flex">
                  Tutup
                </span>
              </summary>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                {/* Enter di kolom ini mencari data, bukan mengirim formulir. */}
                <input
                  className="input min-w-0 flex-1"
                  value={kataKunciBuku}
                  onChange={(e) => setKataKunciBuku(e.target.value)}
                  placeholder="Contoh: Hujan Tere Liye atau ISBN"
                  aria-label="Cari data buku dari sumber eksternal"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void cariDataBuku();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => void cariDataBuku()}
                  disabled={sedangMencariBuku || !kataKunciBuku.trim()}
                  className="btn btn-primary shrink-0 disabled:cursor-not-allowed"
                >
                  {sedangMencariBuku ? "Mencari..." : "Cari Buku"}
                </button>
              </div>

              {pesanPencarianBuku && (
                <p
                  className="mt-3 text-xs leading-5 text-[var(--brand-ink)]"
                  role="status"
                >
                  {pesanPencarianBuku}
                </p>
              )}

              {hasilPencarianBuku.length > 0 && (
                /* data-lenis-prevent: roda mouse di atas daftar hasil
                   menggulir daftar ini, bukan isi dialog. */
                <div
                  className="mt-3 max-h-56 space-y-2 overflow-y-auto overscroll-contain"
                  data-lenis-prevent
                >
                  {hasilPencarianBuku.map((item, index) => (
                    <article
                      key={`${item.googleBooksId || item.isbn || item.judul}-${index}`}
                      className="flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3"
                    >
                      <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--fill)]">
                        {item.sampul ? (
                          // URL sampul berasal dari API pencarian eksternal.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.sampul}
                            alt={`Sampul ${item.judul}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="grid h-full place-items-center text-[10px] text-[var(--muted)]">
                            Tanpa sampul
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <h4 className="line-clamp-2 text-sm font-bold text-[var(--foreground)]">
                          {item.judul || "Judul tidak tersedia"}
                        </h4>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {item.penulis || "Penulis tidak diketahui"}
                        </p>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {[item.penerbit, item.tahun]
                            .filter(Boolean)
                            .join(" · ") || "Penerbit/tahun tidak tersedia"}
                        </p>
                        {item.isbn && (
                          <p className="mt-1 break-all text-[11px] text-[var(--muted)]">
                            ISBN: {item.isbn}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full bg-[var(--nada-teal-bg)] px-2 py-1 text-[10px] font-semibold text-[var(--nada-teal-ink)]">
                            {item.sumber || "Sumber eksternal"}
                          </span>
                          <button
                            type="button"
                            onClick={() => gunakanDataBuku(item)}
                            className="rounded-lg bg-[var(--brand-solid)] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[var(--brand-solid-hover)]"
                          >
                            Gunakan Buku Ini
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </details>
          )}

          <Bagian label="Informasi utama">
            <div>
              <label className="label" htmlFor="f-judul">
                Judul buku *
              </label>
              <input
                id="f-judul"
                autoFocus
                className="input"
                value={form.judul}
                onChange={(e) => setForm({ ...form, judul: e.target.value })}
                placeholder="Contoh: Laskar Pelangi"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="label">Penulis</label>
            <input
              className="input"
              value={form.penulis}
              onChange={(e) => setForm({ ...form, penulis: e.target.value })}
              placeholder="Nama penulis"
            />
          </div>

          <div>
            <label className="label">Penerbit</label>
            <input
              className="input"
              value={form.penerbit}
              onChange={(e) => setForm({ ...form, penerbit: e.target.value })}
              placeholder="Nama penerbit"
            />
          </div>

          <div>
            <label className="label">Tahun terbit</label>
            <input
              className="input"
              type="number"
              min="0"
              value={form.tahun}
              onChange={(e) => setForm({ ...form, tahun: e.target.value })}
            />
          </div>
            </div>
          </Bagian>

          <Bagian label="Katalog">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="label">ISBN</label>
            <input
              className="input"
              value={form.isbn}
              onChange={(e) => setForm({ ...form, isbn: e.target.value })}
              placeholder="Nomor ISBN"
            />
          </div>

          <div>
            <label className="label">Kategori</label>
            <select
              className="input"
              value={form.kategori}
              onChange={(e) =>
                setForm({
                  ...form,
                  kategori: e.target.value as Kategori,
                })
              }
            >
              {KATEGORI_LIST.map((kategori) => (
                <option key={kategori} value={kategori}>
                  {kategori}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Lokasi rak</label>
            <input
              className="input"
              value={form.rak}
              onChange={(e) => setForm({ ...form, rak: e.target.value })}
              placeholder="Contoh: A-1"
            />
          </div>
            </div>
          </Bagian>

          <Bagian label="Harga buku">
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12.5px] font-semibold text-[var(--text-secondary)]">
                Rp
              </span>
              <input
                className="input input-rp pl-9"
                type="number"
                min="0"
                step="1000"
                aria-label="Harga buku dalam rupiah"
                value={form.harga}
                onChange={(e) => setForm({ ...form, harga: e.target.value })}
                placeholder="Opsional"
              />
            </div>
            <p className="mt-1.5 text-[10.5px] leading-[1.5] text-[var(--text-muted)]">
              Dipakai sebagai denda penggantian bila salinan dinyatakan hilang
              saat pengembalian.
            </p>
          </Bagian>

          <Bagian label="Deskripsi dan sampul">
            <div>
              <label className="label">Deskripsi buku</label>
              <textarea
                className="input"
                rows={3}
                value={form.deskripsi}
                onChange={(e) =>
                  setForm({ ...form, deskripsi: e.target.value })
                }
                placeholder="Deskripsi singkat tentang buku"
              />
            </div>

            <div>
              <label className="label">URL gambar sampul</label>
              <div className="flex items-start gap-3">
                <div className="h-[74px] w-[52px] shrink-0 overflow-hidden rounded-[10px]">
                  {form.gambar ? (
                    <SampulBuku
                      buku={{
                        judul: form.judul || "Judul buku",
                        penulis: form.penulis,
                        gambar: form.gambar,
                      }}
                      className="h-full w-full"
                      tampilkanJudul={false}
                    />
                  ) : (
                    <div className="grid h-full w-full place-items-center bg-[linear-gradient(155deg,#63d6a6_0%,#2fae7c_58%,#1f9a6b_100%)] text-white">
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <rect x="3" y="4" width="18" height="16" rx="3" />
                        <circle cx="9" cy="10" r="1.6" />
                        <path d="M4 18l5-4.5 3.5 3L16 13l4 4" />
                      </svg>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <input
                    className="input"
                    type="url"
                    value={form.gambar}
                    onChange={(e) => setForm({ ...form, gambar: e.target.value })}
                    placeholder="https://contoh.com/sampul.jpg"
                  />

                  <p className="mt-1.5 text-[10.5px] leading-[1.5] text-[var(--text-muted)]">
                    Kosongkan untuk memakai sampul otomatis. Jika memakai URL,
                    pastikan gambar bisa diakses.
                  </p>
                </div>
              </div>
            </div>
          </Bagian>

          {editId ? (
              <Bagian label="Salinan fisik">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12.5px] leading-[1.5] text-[var(--text-secondary)]">
                    {salinanEdit.length} salinan terdaftar. Stok katalog
                    mengikuti jumlah salinan.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary h-9 px-4 text-[12.5px]"
                    onClick={() => bukuEdit && void tambahSalinan(bukuEdit)}
                    disabled={!bukuEdit || menambahSalinan === editId}
                  >
                    {menambahSalinan === editId ? "Menambah…" : "Tambah Salinan"}
                  </button>
                </div>

                {salinanEdit.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">
                    Belum ada salinan fisik untuk judul ini. Tambahkan salinan
                    agar bisa dipinjam dan dilabeli.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {salinanEdit.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                            {s.nomor_inventaris}
                          </span>
                          <BadgeStatus status={s.status} />
                          <BadgeKondisi kondisi={s.kondisi_fisik} />
                        </div>
                        <span className="text-xs text-[var(--muted)]">
                          {tanggalPanjang(s.tanggal_pengadaan)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <Link
                  href="/inventaris/eksemplar"
                  className="text-xs font-semibold text-[var(--brand-ink)] hover:underline"
                >
                  Kelola salinan lengkap
                </Link>
              </Bagian>
            ) : (
              <Bagian label="Jumlah salinan awal">
                <input
                  className="input"
                  type="number"
                  min="0"
                  value={form.stok}
                  onChange={(e) => setForm({ ...form, stok: e.target.value })}
                  aria-label="Jumlah salinan"
                />
                <p className="mt-1.5 text-[10.5px] leading-[1.5] text-[var(--text-muted)]">
                  Stok katalog otomatis mengikuti jumlah salinan; nomor
                  inventaris dibuat berurutan.
                </p>
              </Bagian>
            )}
        </form>
        )}
      </Modal>

      {/* MODAL PEMINJAMAN */}
      <Modal
        open={!!pinjamTarget}
        onClose={() => setPinjamTarget(null)}
        title="Ajukan Peminjaman"
        width="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-ink)]">
              Buku yang dipilih
            </p>
            <p className="mt-1 font-bold text-[var(--foreground)]">
              {pinjamTarget?.judul}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {pinjamTarget?.penulis || "Penulis tidak diketahui"}
            </p>
          </div>

          <p className="leading-6 text-[var(--muted)]">
            Lama peminjaman adalah{" "}
            <span className="font-semibold text-[var(--foreground)]">
              {sistem.lamaPinjam} hari
            </span>
            .
          </p>

          <div>
            <label className="label">Tanggal Peminjaman</label>
            <input
              className="input"
              type="date"
              value={tanggalPinjam}
              onChange={(e) => setTanggalPinjam(e.target.value)}
            />
          </div>

          {jatuhTempo && (
            <div className="rounded-xl bg-[var(--fill)] p-3">
              <p className="text-xs text-[var(--muted)]">Tanggal jatuh tempo</p>
              <p className="mt-1 font-semibold text-[var(--foreground)]">
                {tanggalPanjang(jatuhTempo)}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPinjamTarget(null)}
            >
              Batal
            </button>

            <button
              type="button"
              className="btn btn-primary"
              disabled={!tanggalPinjam}
              onClick={konfirmasiPinjam}
            >
              Ajukan Pinjaman
            </button>
          </div>
        </div>
      </Modal>

      {/* ARSIP BUKU — buku yang dihapus namun riwayatnya dipertahankan. */}
      <Modal
        open={bukaArsip}
        onClose={() => setBukaArsip(false)}
        title="Buku Diarsipkan"
        width="max-w-2xl"
      >
        <p className="text-sm text-[var(--muted)]">
          Buku di sini sudah tidak tampil di katalog tetapi riwayat
          peminjamannya masih tersimpan, sehingga barisnya tidak dibuang
          permanen. Pulihkan bila buku ingin dipinjamkan lagi.
        </p>

        {memuatArsip ? (
          <p className="mt-4 text-sm text-[var(--muted)]">Memuat arsip...</p>
        ) : arsip.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              kartu={false}
              pesan="Tidak ada buku diarsipkan"
              sub="Buku yang dihapus tanpa riwayat peminjaman langsung hilang permanen dan tidak tampil di sini."
            />
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--border)]">
            {arsip.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">
                    {item.judul}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--muted)]">
                    {[
                      item.penulis || "Penulis tidak diketahui",
                      item.kategori,
                      item.rak ? `Rak ${item.rak}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    {" · Diarsipkan "}
                    {tanggalPanjang(item.dihapusPada ?? "")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => pulihkanBuku(item)}
                  disabled={memulihkan === item.id}
                  className="btn btn-primary disabled:cursor-not-allowed"
                >
                  {memulihkan === item.id ? "Memulihkan..." : "Pulihkan"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* IMPOR CSV — tambah salinan massal langsung dari katalog. */}
      <Modal
        open={imporBuka}
        onClose={() => setImporBuka(false)}
        title="Impor Eksemplar dari CSV"
        width="max-w-lg"
      >
        <div className="space-y-4 text-sm">
          <p className="leading-6 text-[var(--muted)]">
            Setiap baris mewakili satu salinan fisik. Unduh template berisi semua
            judul (satu baris per salinan sesuai stok), isi kolom{" "}
            <code className="rounded bg-[var(--fill)] px-1">
              nomor_inventaris
            </code>
            , lalu unggah kembali. Baris yang nomornya sudah terdaftar akan
            dilewati.
          </p>

          <a className="btn btn-ghost w-fit" href="/api/eksemplar/impor" download>
            Unduh Template CSV
          </a>

          <div>
            <label className="label" htmlFor="katalog-f-berkas">
              Berkas CSV
            </label>
            <input
              id="katalog-f-berkas"
              type="file"
              accept=".csv,text/csv"
              className="input file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold"
              onChange={(e) => void pilihBerkas(e.target.files?.[0])}
            />
            {namaBerkas && (
              <p className="mt-1 text-xs text-[var(--muted)]">
                {namaBerkas} ·{" "}
                {csvTeks.split(/\r?\n/).filter((b) => b.trim()).length - 1}{" "}
                baris data
              </p>
            )}
          </div>

          {galatImpor && (
            <p
              role="alert"
              className="rounded-lg bg-[var(--nada-rose-bg)] px-3 py-2 text-[var(--nada-rose-ink)]"
            >
              {galatImpor}
            </p>
          )}

          {hasilImpor && (
            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--fill)] px-3 py-2">
              <p className="font-semibold text-[var(--foreground)]">
                {hasilImpor.ditambahkan} eksemplar ditambahkan ·{" "}
                {hasilImpor.dilewati} dilewati
                {hasilImpor.total_galat > 0
                  ? ` · ${hasilImpor.total_galat} baris bermasalah`
                  : ""}
              </p>
              {hasilImpor.galat.length > 0 && (
                <ul className="max-h-32 space-y-1 overflow-y-auto text-xs text-[var(--nada-rose-ink)]">
                  {hasilImpor.galat.map((g) => (
                    <li key={`${g.baris}-${g.pesan}`}>
                      Baris {g.baris}: {g.pesan}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setImporBuka(false)}
            >
              Tutup
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void jalankanImpor()}
              disabled={mengimpor || !csvTeks.trim()}
            >
              {mengimpor ? "Mengimpor…" : "Impor Sekarang"}
            </button>
          </div>
        </div>
      </Modal>

      {/* CETAK LABEL — dibuka dari Detail Buku maupun bagian Salinan Buku. */}
      <CetakLabel
        terbuka={labelTerbuka}
        onTutup={() => setLabelTerbuka(false)}
      />

      {/* KONFIRMASI HAPUS / ARSIP */}
      <ConfirmDialog
        open={!!hapusTarget}
        onClose={() => setHapusTarget(null)}
        onConfirm={async () => {
          if (!hapusTarget) return;

          const target = hapusTarget;
          const hasilHapus = await hapusBuku(target.id);

          if (hasilHapus.ok) {
            toast.sukses(`Buku "${target.judul}" dihapus permanen dari katalog.`);
          } else {
            toast.gagal(hasilHapus.pesan);
          }

          setHapusTarget(null);
        }}
        secondaryLabel="Arsipkan"
        onSecondary={async () => {
          if (!hapusTarget) return;

          const target = hapusTarget;
          const hasilArsip = await arsipkanBuku(target.id);

          if (hasilArsip.ok) {
            toast.sukses(
              `Buku "${target.judul}" diarsipkan — riwayat peminjamannya tetap tersimpan.`,
            );
          } else {
            toast.gagal(hasilArsip.pesan);
          }

          setHapusTarget(null);
        }}
        title="Hapus atau Arsipkan Buku"
        message={`Buku "${hapusTarget?.judul}" beserta seluruh salinan fisiknya akan dihapus permanen dari katalog. Buku yang sudah punya riwayat peminjaman tidak bisa dihapus permanen — untuk buku itu, pilih Arsipkan agar buku hilang dari katalog tetapi riwayatnya tetap tersimpan.`}
      />
    </div>
  );
}

export default function KatalogPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[var(--muted)]">Memuat katalog...</div>
      }
    >
      <KatalogKonten />
    </Suspense>
  );
}
