
"use client";

import { useMemo, useState } from "react";
import { Pagination } from "@/components/pagination";
import { AngkaHitung, NaikBertahap } from "@/components/gerak";
import { ConfirmDialog, Modal, useKunciScroll } from "@/components/ui";
import { PratinjauKartuAnggota } from "@/components/kartu-anggota";
import { unduhKartuMassalPdf, unduhKartuPdf } from "@/lib/cetak-kartu";
import type { FormEvent } from "react";
import { useLibrary } from "@/lib/library-context";
import {
  useAuth,
  type Peran,
  type Pengguna,
} from "@/lib/auth";

type AnggotaData = {
  id: string;
  nama: string;
  aktif: boolean;
  email?: string;
  telepon?: string;
  alamat?: string;
  instansi?: string;
  kategori?: string;
  jenis?: string;
  peran?: string;
  nomorAnggota?: string;
  kode?: string;
  nomorIdentitas?: string;
  tanggalBergabung?: string;
  tanggalDaftar?: string;
  createdAt?: string;
  foto?: string | null;
  uidKartu?: string | null;
};

type ModeTampilan = "grid" | "tabel";
type FilterStatus = "Semua" | "Aktif" | "Nonaktif";
type JenisAnggota = "Pelajar" | "Mahasiswa" | "Umum" | "Staf";

function ikon(path: string, size = 20) {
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
      <path d={path} />
    </svg>
  );
}

function nilai(teks?: string | null) {
  return teks?.trim() || "";
}

function tanggalAnggota(a: AnggotaData) {
  const tanggal =
    a.tanggalBergabung || a.tanggalDaftar || a.createdAt;

  if (!tanggal) return "-";

  const d = new Date(tanggal);

  if (Number.isNaN(d.getTime())) return "-";

  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function inisial(nama: string) {
  return (
    nama
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((kata) => kata.charAt(0).toUpperCase())
      .join("") || "?"
  );
}

function nomorKartu(a: AnggotaData) {
  return a.nomorAnggota || a.kode || a.id;
}

function kategoriAnggota(a: AnggotaData) {
  return a.kategori || a.jenis || a.peran || "Umum";
}

/**
 * Jumlah baris/kartu per halaman daftar anggota. 15 kartu = tiga baris penuh
 * pada layar lebar (5 kolom di 2xl), sama seperti daftar katalog.
 */
const PER_HALAMAN = 15;

/** Bentuk data yang dibutuhkan kartu (pratinjau, PDF tunggal, PDF massal). */
function dataKartu(a: AnggotaData) {
  return {
    nama: a.nama,
    nomorAnggota: nomorKartu(a),
    jenis: kategoriAnggota(a),
    bergabungPada: a.tanggalBergabung || a.tanggalDaftar || a.createdAt,
    aktif: a.aktif,
    foto: a.foto ?? null,
  };
}

function labelPeran(peran: Peran) {
  if (peran === "superadmin") return "Super Admin";
  if (peran === "admin") return "Admin";
  return "Anggota";
}

function unduhCSV(anggota: AnggotaData[]) {
  const kolom = [
    "ID Anggota",
    "Nama",
    "Email",
    "Telepon",
    "Instansi",
    "Kategori",
    "Status",
    "Tanggal Bergabung",
  ];

  const kutip = (value: unknown) =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;

  const baris = anggota.map((a) =>
    [
      nomorKartu(a),
      a.nama,
      a.email,
      a.telepon,
      a.instansi,
      kategoriAnggota(a),
      a.aktif ? "Aktif" : "Nonaktif",
      tanggalAnggota(a),
    ]
      .map(kutip)
      .join(",")
  );

  const csv =
    "\uFEFF" +
    [kolom.map(kutip).join(","), ...baris].join("\r\n");

  const blob = new Blob([csv], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "data-anggota-pustakaku.csv";
  link.click();

  URL.revokeObjectURL(url);
}

export default function AnggotaPage() {
  const {
    anggota,
    peminjaman,
    siap,
    tambahAnggota,
    ubahAnggota,
    hapusAnggota,
  } = useLibrary();

  const {
    pengguna,
    sedangMasuk,
    siap: authSiap,
    buatAkun,
    resetSandi,
    ubahPeran,
    hapusAkun,
  } = useAuth();

  const superAdmin = sedangMasuk?.peran === "superadmin";

  const [mode, setMode] = useState<ModeTampilan>("grid");
  const [filter, setFilter] = useState<FilterStatus>("Semua");
  const [pencarian, setPencarian] = useState("");
  const [kategori, setKategori] = useState("Semua Kategori");

  // Modal pilihan pengelolaan.
  const [anggotaPilihan, setAnggotaPilihan] =
    useState<AnggotaData | null>(null);

  // Target anggota yang akan dibuatkan akun.
  const [targetAkunAnggota, setTargetAkunAnggota] =
    useState<AnggotaData | null>(null);

  // Modal edit data anggota.
  const [anggotaEdit, setAnggotaEdit] =
    useState<AnggotaData | null>(null);

  const [formEdit, setFormEdit] = useState({
    nama: "",
    email: "",
    telepon: "",
    uidKartu: "",
    alamat: "",
    jenis: "Umum" as JenisAnggota,
    aktif: true,
  });

  // Modal pengelolaan akun.
  const [modalAkun, setModalAkun] = useState(false);
  const [akunEdit, setAkunEdit] = useState<Pengguna | null>(null);

  const [formAkun, setFormAkun] = useState({
    nama: "",
    email: "",
    sandi: "",
    peran: "user" as Peran,
  });

  const [sandiBaru, setSandiBaru] = useState("");

  const [sedangMenyimpan, setSedangMenyimpan] = useState(false);
  const [sedangMenghapus, setSedangMenghapus] = useState(false);
  const [sedangProsesAkun, setSedangProsesAkun] = useState(false);
  const [notifikasi, setNotifikasi] = useState<{
  judul: string;
  pesan: string;
} | null>(null);

  // Formulir tambah anggota tampil sebagai popup, bukan halaman terpisah.
  const [modalTambah, setModalTambah] = useState(false);
  const [sedangTambah, setSedangTambah] = useState(false);
  const [pesanTambah, setPesanTambah] = useState("");

  const [formTambah, setFormTambah] = useState({
    nama: "",
    email: "",
    telepon: "",
    uidKartu: "",
    alamat: "",
    jenis: "Umum" as JenisAnggota,
    aktif: true,
  });

  // Dialog konfirmasi hapus akun login (pengganti window.confirm).
  const [konfirmasiHapusAkun, setKonfirmasiHapusAkun] = useState(false);

  // Popup hapus data anggota dan popup kartu anggota.
  const [hapusAnggotaTarget, setHapusAnggotaTarget] =
    useState<AnggotaData | null>(null);
  const [kartuAnggota, setKartuAnggota] = useState<AnggotaData | null>(null);
  // Unduh PDF kartu anggota siapa pun dari popup ini (bukan hanya kartu
  // sendiri di /anggota/kartu), supaya admin bisa mencetak kartunya.
  const [kartuPdfProses, setKartuPdfProses] = useState(false);
  const [galatKartu, setGalatKartu] = useState("");

  // Cetak kartu massal: pilihan disimpan sebagai id (bukan indeks) agar tetap
  // valid saat filter/pencarian berubah.
  const [dipilihKartu, setDipilihKartu] = useState<Set<string>>(new Set());
  const [cetakMassalProses, setCetakMassalProses] = useState(false);
  const [galatMassal, setGalatMassal] = useState("");

  // Halaman daftar anggota. Setiap perubahan filter mengembalikannya ke 1
  // (dilakukan di handler, bukan effect) agar tidak mendarat di halaman kosong.
  const [halaman, setHalaman] = useState(1);

  // Tiga modal di halaman ini dibuat mandiri (bukan lewat <Modal>), jadi kunci
  // scroll latar dipasang langsung. Dialog popup tambah anggota & konfirmasi
  // hapus akun sudah terkunci lewat komponen <Modal>.
  useKunciScroll(
    Boolean(anggotaPilihan || anggotaEdit || modalAkun || notifikasi)
  );

  const daftarAnggota = anggota as AnggotaData[];

  // Menghitung jumlah buku yang sedang dipinjam setiap anggota.
  const jumlahDipinjam = useMemo(() => {
    const hasil = new Map<string, number>();

    peminjaman
      .filter((p) => p.status === "Dipinjam")
      .forEach((p) => {
        hasil.set(
          p.anggotaId,
          (hasil.get(p.anggotaId) || 0) + 1
        );
      });

    return hasil;
  }, [peminjaman]);

  // Mencari akun berdasarkan anggotaId.
  function cariAkunAnggota(anggotaId: string) {
    if (!superAdmin) return undefined;

    return pengguna.find(
      (akun) => akun.anggotaId === anggotaId
    );
  }

  // Akun admin yang tidak memiliki kartu anggota.
  const akunTanpaAnggota = superAdmin
    ? pengguna.filter(
        (akun) =>
          akun.peran !== "user" &&
          !akun.anggotaId
      )
    : [];

  const totalAktif = daftarAnggota.filter((a) => a.aktif).length;
  const totalNonaktif = daftarAnggota.length - totalAktif;

  const anggotaMeminjam = daftarAnggota.filter(
    (a) => (jumlahDipinjam.get(a.id) || 0) > 0
  ).length;

  const totalBukuDipinjam = peminjaman.filter(
    (p) => p.status === "Dipinjam"
  ).length;

  const semuaKategori = Array.from(
    new Set(daftarAnggota.map(kategoriAnggota))
  ).sort();

  const anggotaTampil = daftarAnggota.filter((a) => {
    const statusCocok =
      filter === "Semua" ||
      (filter === "Aktif" && a.aktif) ||
      (filter === "Nonaktif" && !a.aktif);

    const kata = pencarian.toLowerCase().trim();

    const pencarianCocok =
      !kata ||
      [
        a.nama,
        a.id,
        a.email,
        a.telepon,
        a.instansi,
        nomorKartu(a),
      ].some((item) =>
        String(item || "").toLowerCase().includes(kata)
      );

    const kategoriCocok =
      kategori === "Semua Kategori" ||
      kategoriAnggota(a) === kategori;

    return statusCocok && pencarianCocok && kategoriCocok;
  });

  // ---- Pagination ---------------------------------------------------------
  // `halamanAman` menjaga tampilan tetap valid saat filter menyusut sebelum
  // efek reset sempat berjalan.
  const totalHalaman = Math.max(1, Math.ceil(anggotaTampil.length / PER_HALAMAN));
  const halamanAman = Math.min(halaman, totalHalaman);
  const mulai = (halamanAman - 1) * PER_HALAMAN;
  const anggotaHalaman = anggotaTampil.slice(mulai, mulai + PER_HALAMAN);

  // ---- Cetak kartu massal --------------------------------------------------
  // Pilihan mengikuti halaman yang sedang tampil; anggota yang sudah dicentang
  // di halaman lain tetap tersimpan.
  const semuaTampilTerpilih =
    anggotaHalaman.length > 0 &&
    anggotaHalaman.every((a) => dipilihKartu.has(a.id));

  function togglePilihKartu(id: string) {
    setGalatMassal("");
    setDipilihKartu((lama) => {
      const baru = new Set(lama);
      if (baru.has(id)) baru.delete(id);
      else baru.add(id);
      return baru;
    });
  }

  function pilihSemuaTampil() {
    setGalatMassal("");
    setDipilihKartu((lama) => {
      const baru = new Set(lama);
      if (semuaTampilTerpilih) anggotaHalaman.forEach((a) => baru.delete(a.id));
      else anggotaHalaman.forEach((a) => baru.add(a.id));
      return baru;
    });
  }

  async function cetakKartuMassal() {
    if (dipilihKartu.size === 0 || cetakMassalProses) return;

    // Ambil dari seluruh daftar, bukan hanya yang tampil: anggota yang
    // terpilih lalu tersaring tetap ikut tercetak.
    const dipilih = daftarAnggota.filter((a) => dipilihKartu.has(a.id));
    if (dipilih.length === 0) return;

    setCetakMassalProses(true);
    setGalatMassal("");
    try {
      const hasil = await unduhKartuMassalPdf(dipilih.map(dataKartu));
      setDipilihKartu(new Set());
      if (hasil.dilewati > 0) {
        setGalatMassal(
          `${hasil.jumlah} kartu dibuat; ${hasil.dilewati} anggota dilewati karena nomor anggotanya bukan AGT-xxxx.`,
        );
      }
    } catch (e) {
      setGalatMassal(
        e instanceof Error ? e.message : "PDF kartu massal gagal dibuat.",
      );
    } finally {
      setCetakMassalProses(false);
    }
  }

  // Membuka pilihan pengelolaan anggota.
  function bukaEdit(a: AnggotaData) {
    setAnggotaPilihan(a);
  }

  // Membuka formulir edit data anggota.
  function bukaEditData(a: AnggotaData) {
    setAnggotaPilihan(null);
    setAnggotaEdit(a);

    setFormEdit({
      nama: a.nama || "",
      email: a.email || "",
      telepon: a.telepon || "",
      uidKartu: a.uidKartu || "",
      alamat: a.alamat || "",
      jenis: (a.jenis || a.kategori || "Umum") as JenisAnggota,
      aktif: a.aktif,
    });
  }

  // Membuka popup tambah anggota dengan formulir kosong.
  function bukaTambahAnggota() {
    setFormTambah({
      nama: "",
      email: "",
      telepon: "",
      uidKartu: "",
      alamat: "",
      jenis: "Umum",
      aktif: true,
    });
    setPesanTambah("");
    setModalTambah(true);
  }

  function tutupTambah() {
    setModalTambah(false);
    setPesanTambah("");
  }

  // Menyimpan anggota baru dari popup tanpa berpindah halaman.
  async function simpanTambah(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (sedangTambah) return;

    setPesanTambah("");

    if (formTambah.nama.trim().length < 3) {
      setPesanTambah("Nama anggota minimal 3 karakter.");
      return;
    }

    if (
      formTambah.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formTambah.email.trim())
    ) {
      setPesanTambah("Format email tidak valid.");
      return;
    }

    setSedangTambah(true);

    try {
      const hasil = await tambahAnggota({
        nama: formTambah.nama.trim(),
        email: formTambah.email.trim().toLowerCase(),
        telepon: formTambah.telepon.trim(),
        // UID kosong disimpan null agar tidak menabrak index unik kartu.
        uidKartu: formTambah.uidKartu.replace(/\s+/g, "").toUpperCase() || null,
        alamat: formTambah.alamat.trim(),
        jenis: formTambah.jenis,
        aktif: formTambah.aktif,
      });

      if (!hasil.ok) {
        setPesanTambah(hasil.pesan || "Gagal menambahkan anggota.");
        return;
      }

      tutupTambah();

      setNotifikasi({
        judul: "Anggota Berhasil Ditambahkan",
        pesan:
          hasil.pesan ||
          `Anggota "${formTambah.nama.trim()}" berhasil ditambahkan.`,
      });
    } catch (error) {
      setPesanTambah(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat menyimpan anggota."
      );
    } finally {
      setSedangTambah(false);
    }
  }

  // Membuka modal kelola akun.
  function bukaKelolaAkun(a: AnggotaData) {
    if (!superAdmin) {
      window.alert(
        "Pengelolaan akun hanya dapat dilakukan oleh Super Admin."
      );
      return;
    }

    const akun = cariAkunAnggota(a.id);

    setTargetAkunAnggota(a);
    setAnggotaPilihan(null);
    setAkunEdit(akun || null);

    setFormAkun({
      nama: akun?.nama || a.nama || "",
      email: akun?.email || a.email || "",
      sandi: "",
      peran: akun?.peran || "user",
    });

    setSandiBaru("");
    setModalAkun(true);
  }

  // Membuka pengelolaan akun tanpa kartu anggota.
  function bukaAkunMandiri(akun: Pengguna) {
    if (!superAdmin) return;

    setTargetAkunAnggota(null);
    setAnggotaPilihan(null);
    setAkunEdit(akun);

    setFormAkun({
      nama: akun.nama,
      email: akun.email,
      sandi: "",
      peran: akun.peran,
    });

    setSandiBaru("");
    setModalAkun(true);
  }

  // Menyimpan perubahan data anggota.
  async function simpanEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!anggotaEdit || sedangMenyimpan) return;

    if (!formEdit.nama.trim()) {
      window.alert("Nama anggota wajib diisi.");
      return;
    }

    setSedangMenyimpan(true);

    try {
      const hasil = await ubahAnggota(anggotaEdit.id, {
        nama: formEdit.nama.trim(),
        email: formEdit.email.trim().toLowerCase(),
        telepon: formEdit.telepon.trim(),
        uidKartu: formEdit.uidKartu.replace(/\s+/g, "").toUpperCase() || null,
        alamat: formEdit.alamat.trim(),
        jenis: formEdit.jenis,
        aktif: formEdit.aktif,
      });

      if (!hasil.ok) {
        window.alert(hasil.pesan || "Gagal memperbarui anggota.");
        return;
      }

      setAnggotaEdit(null);
      window.alert(hasil.pesan || "Data anggota berhasil diperbarui.");
    } catch (error) {
      console.error("Gagal memperbarui anggota:", error);
      window.alert("Terjadi kesalahan saat memperbarui anggota.");
    } finally {
      setSedangMenyimpan(false);
    }
  }

  // Menyimpan akun baru atau perubahan peran akun.
  async function simpanAkun(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();

  if (sedangProsesAkun) return;

  if (!superAdmin) {
    window.alert("Akses hanya untuk Super Admin.");
    return;
  }

  if (!formAkun.nama.trim() || !formAkun.email.trim()) {
    window.alert("Nama dan email wajib diisi.");
    return;
  }

  if (!akunEdit && !targetAkunAnggota) {
    window.alert("Anggota tujuan akun tidak ditemukan.");
    return;
  }

  if (!akunEdit && formAkun.sandi.length < 8) {
    window.alert("Kata sandi minimal 8 karakter.");
    return;
  }

  setSedangProsesAkun(true);

  try {
    let hasil;
    const sedangEdit = Boolean(akunEdit);

    if (akunEdit) {
      hasil = await ubahPeran(akunEdit.id, formAkun.peran);
    } else {
      hasil = await buatAkun({
        nama: formAkun.nama.trim(),
        email: formAkun.email.trim().toLowerCase(),
        sandi: formAkun.sandi,
        peran: "user",
        anggotaId: targetAkunAnggota!.id,
      });
    }

    if (!hasil.ok) {
      window.alert(hasil.pesan || "Gagal menyimpan akun.");
      return;
    }

    setModalAkun(false);
    setAkunEdit(null);
    setTargetAkunAnggota(null);

    setNotifikasi({
      judul: sedangEdit
        ? "Akun Berhasil Diperbarui"
        : "Akun Berhasil Dibuat",
      pesan:
        hasil.pesan ||
        (sedangEdit
          ? "Perubahan akun berhasil disimpan."
          : "Akun anggota berhasil dibuat dan terhubung dengan data anggota."),
    });
  } catch (error) {
    console.error("Gagal menyimpan akun:", error);
    window.alert("Terjadi kesalahan saat menyimpan akun.");
  } finally {
    setSedangProsesAkun(false);
  }
}

  // Reset kata sandi akun.
  async function prosesResetSandi() {
    if (!akunEdit || !superAdmin || sedangProsesAkun) return;

    if (sandiBaru.length < 8) {
      window.alert("Kata sandi minimal 8 karakter.");
      return;
    }

    setSedangProsesAkun(true);

    try {
      const hasil = await resetSandi(akunEdit.id, sandiBaru);

      if (!hasil.ok) {
        window.alert(hasil.pesan || "Gagal mereset kata sandi.");
        return;
      }

      setSandiBaru("");
      window.alert(hasil.pesan || "Kata sandi berhasil diperbarui.");
    } catch (error) {
      console.error("Gagal reset kata sandi:", error);
      window.alert("Terjadi kesalahan saat mereset kata sandi.");
    } finally {
      setSedangProsesAkun(false);
    }
  }

  // Menghapus akun tanpa menghapus data anggota. Dipanggil dari dialog
  // konfirmasi (Batal/Hapus) supaya tidak memakai window.confirm.
  async function prosesHapusAkun() {
    if (!akunEdit || !superAdmin || sedangProsesAkun) return;

    setSedangProsesAkun(true);

    try {
      const hasil = await hapusAkun(akunEdit.id);

      if (!hasil.ok) {
        window.alert(hasil.pesan || "Gagal menghapus akun.");
        return;
      }

      setModalAkun(false);
      setAkunEdit(null);
      setTargetAkunAnggota(null);

      // Pesan sukses memakai teks tetap agar seragam dengan permintaan UI.
      setNotifikasi({
        judul: "Akun Berhasil Dihapus",
        pesan: "Akun berhasil dihapus. Data anggota tetap tersimpan.",
      });
    } catch (error) {
      console.error("Gagal menghapus akun:", error);
      window.alert("Terjadi kesalahan saat menghapus akun.");
    } finally {
      setSedangProsesAkun(false);
    }
  }

  // Membuka/menutup popup kartu. Galat PDF dari anggota sebelumnya dibersihkan
  // agar tidak menempel ke kartu berikutnya.
  function bukaKartu(a: AnggotaData) {
    setGalatKartu("");
    setKartuAnggota(a);
  }

  function tutupKartu() {
    setKartuAnggota(null);
    setGalatKartu("");
  }

  // Unduh PDF kartu anggota yang sedang dibuka di popup. Data kartu di sini
  // berasal dari baris daftar anggota, jadi admin bisa mencetak kartu anggota
  // mana pun — bukan hanya kartu akunnya sendiri.
  async function unduhKartu() {
    if (!kartuAnggota || kartuPdfProses) return;

    setKartuPdfProses(true);
    setGalatKartu("");
    try {
      await unduhKartuPdf(dataKartu(kartuAnggota));
    } catch (e) {
      setGalatKartu(
        e instanceof Error
          ? e.message
          : "PDF kartu gagal dibuat. Coba lagi, atau gunakan tombol Cetak lewat dialog browser.",
      );
    } finally {
      setKartuPdfProses(false);
    }
  }

  // Membuka popup konfirmasi hapus setelah pemeriksaan pinjaman dan akun.
  function mintaHapusAnggota(a: AnggotaData) {
    if (sedangMenghapus) return;

    const jumlahPinjaman = jumlahDipinjam.get(a.id) || 0;

    if (jumlahPinjaman > 0) {
      window.alert(
        `Anggota "${a.nama}" masih memiliki ${jumlahPinjaman} buku yang sedang dipinjam.\n\nNonaktifkan anggota terlebih dahulu setelah transaksi diselesaikan.`
      );
      return;
    }

    if (superAdmin && cariAkunAnggota(a.id)) {
      window.alert(
        "Anggota ini masih memiliki akun login.\n\nKelola atau hapus akun terlebih dahulu sebelum menghapus data anggota."
      );
      return;
    }

    setHapusAnggotaTarget(a);
  }

  // Menghapus data anggota setelah pengguna memilih Hapus di popup.
  async function prosesHapusAnggota() {
    if (!hapusAnggotaTarget || sedangMenghapus) return;

    const nama = hapusAnggotaTarget.nama;

    setSedangMenghapus(true);

    try {
      const hasil = await hapusAnggota(hapusAnggotaTarget.id);

      if (!hasil.ok) {
        window.alert(hasil.pesan || "Gagal menghapus anggota.");
        return;
      }

      setNotifikasi({
        judul: "Anggota Berhasil Dihapus",
        pesan: hasil.pesan || `Data anggota "${nama}" berhasil dihapus.`,
      });
    } catch (error) {
      console.error("Gagal menghapus anggota:", error);
      window.alert("Terjadi kesalahan saat menghapus anggota.");
    } finally {
      setSedangMenghapus(false);
    }
  }

  if (!siap || !authSiap) {
    return (
      <div className="p-6 text-sm text-[var(--muted)]">
        Memuat data manajemen pengguna...
      </div>
    );
  }

  return (
    <main className="min-w-0 space-y-5 pb-8">
      {/* Kepala halaman — label, judul, dan aksi pil seperti referensi. */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <span className="inline-flex rounded-[6px] bg-[var(--nada-green-bg)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--nada-green-ink)]">
            {daftarAnggota.length} anggota
          </span>
          <h1 className="pk-h1 mt-3">Data Anggota</h1>
          <p className="pk-lead">
            Kelola data anggota, informasi keanggotaan, dan akun akses
            PustakaKu dalam satu halaman.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-[var(--kaca-garis)] bg-[var(--surface-soft)] p-1">
            <button
              type="button"
              onClick={() => setMode("grid")}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-[7px] text-[12.5px] font-semibold transition ${
                mode === "grid"
                  ? "bg-[var(--surface)] text-[var(--foreground)] shadow-[0_2px_8px_rgba(14,42,32,0.12)] ring-1 ring-[var(--kaca-garis)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {ikon(
                "M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z",
                15
              )}
              Grid
            </button>

            <button
              type="button"
              onClick={() => setMode("tabel")}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-[7px] text-[12.5px] font-semibold transition ${
                mode === "tabel"
                  ? "bg-[var(--surface)] text-[var(--foreground)] shadow-[0_2px_8px_rgba(14,42,32,0.12)] ring-1 ring-[var(--kaca-garis)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {ikon(
                "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01",
                15
              )}
              Tabel
            </button>
          </div>

          <button
            type="button"
            onClick={() => unduhCSV(anggotaTampil)}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-4 py-2.5 text-[12.5px] font-semibold text-[var(--foreground)] transition hover:-translate-y-0.5 hover:text-[var(--brand-ink)]"
          >
            {ikon(
              "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4 M7 10l5 5 5-5 M12 15V3",
              16
            )}
            Ekspor CSV
          </button>

          <button
            type="button"
            onClick={bukaTambahAnggota}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--brand-solid)] px-5 py-2.5 text-[12.5px] font-bold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:-translate-y-0.5 hover:bg-[var(--brand-solid-hover)]"
          >
            {ikon("M12 5v14 M5 12h14", 16)}
            Tambah Anggota
          </button>
        </div>
      </div>

      {/* Statistik — kartu angka seperti referensi, dengan count-up. */}
      <NaikBertahap className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="flex min-h-[108px] flex-col justify-between rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Total Anggota Terdaftar
            </p>
            <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--nada-teal-bg)] text-[var(--brand-ink)]">
              {ikon(
                "M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M10 11a4 4 0 100-8 4 4 0 000 8 M20 8v6 M23 11h-6",
                18
              )}
            </span>
          </div>
          <div>
            <p className="text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
              <AngkaHitung nilai={daftarAnggota.length} />
            </p>
            <p className="mt-2 text-[11.5px] text-[var(--muted)]">
              Seluruh anggota yang terdaftar
            </p>
          </div>
        </div>

        <div className="flex min-h-[108px] flex-col justify-between rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Status Anggota Aktif
            </p>
            <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]">
              {ikon(
                "M22 11.1V12a10 10 0 11-5.9-9.1 M22 4L12 14.01l-3-3",
                18
              )}
            </span>
          </div>
          <div>
            <p className="text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
              <AngkaHitung nilai={totalAktif} />
            </p>
            <p className="mt-2 text-[11.5px] text-[var(--muted)]">
              {daftarAnggota.length
                ? Math.round((totalAktif / daftarAnggota.length) * 100)
                : 0}
              % dari seluruh anggota
            </p>
          </div>
        </div>

        <div className="flex min-h-[108px] flex-col justify-between rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)] sm:col-span-2 xl:col-span-1">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Sedang Meminjam Buku
            </p>
            <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]">
              {ikon(
                "M4 19.5A2.5 2.5 0 016.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z",
                18
              )}
            </span>
          </div>
          <div>
            <p className="text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
              <AngkaHitung nilai={anggotaMeminjam} />
            </p>
            <p className="mt-2 text-[11.5px] text-[var(--muted)]">
              Total {totalBukuDipinjam} buku sedang dipinjam
            </p>
          </div>
        </div>
      </NaikBertahap>

      {/* Pencarian dan filter */}
      <section className="flex flex-col gap-3 rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-3 shadow-[0_18px_40px_-34px_rgba(14,42,32,0.55)] sm:p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-[var(--kaca-garis)] bg-[var(--surface-soft)] p-1">
          {(
            [
              ["Semua", daftarAnggota.length],
              ["Aktif", totalAktif],
              ["Nonaktif", totalNonaktif],
            ] as [FilterStatus, number][]
          ).map(([status, jumlah]) => (
            <button
              key={status}
              type="button"
              onClick={() => {
                setFilter(status);
                setHalaman(1);
              }}
              className={`whitespace-nowrap rounded-full px-4 py-[7px] text-[12.5px] font-semibold transition ${
                filter === status
                  ? "bg-[var(--surface)] text-[var(--foreground)] shadow-[0_2px_8px_rgba(14,42,32,0.12)] ring-1 ring-[var(--kaca-garis)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {status} ({jumlah})
            </button>
          ))}
        </div>

        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <label className="relative min-w-0 flex-1 sm:w-80">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
              {ikon(
                "M11 19a8 8 0 100-16 8 8 0 000 16z M21 21l-4.35-4.35",
                17
              )}
            </span>
            <input
              type="search"
              value={pencarian}
              onChange={(e) => {
                setPencarian(e.target.value);
                setHalaman(1);
              }}
              placeholder="Cari nama, ID, email, instansi..."
              className="w-full rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] py-2.5 pl-10 pr-4 text-[13px] outline-none transition focus:border-[var(--brand-solid)] focus:ring-4 focus:ring-[var(--brand-soft)]"
            />
          </label>

          <select
            value={kategori}
            onChange={(e) => {
              setKategori(e.target.value);
              setHalaman(1);
            }}
            className="rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-4 py-2.5 text-[13px] font-semibold text-[var(--foreground)] outline-none focus:border-[var(--brand-solid)] focus:ring-4 focus:ring-[var(--brand-soft)]"
            aria-label="Filter kategori anggota"
          >
            <option>Semua Kategori</option>
            {semuaKategori.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Cetak kartu massal: pilih anggota → satu PDF grid A4 siap potong. */}
      <section className="flex flex-col gap-3 rounded-[16px] border border-[var(--brand-light)] bg-[var(--brand-soft)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex items-center gap-2 text-sm font-medium text-[var(--nada-teal-ink)]">
          <input
            type="checkbox"
            checked={semuaTampilTerpilih}
            onChange={pilihSemuaTampil}
            disabled={anggotaHalaman.length === 0}
            className="h-4 w-4 rounded border-[var(--brand-light)] text-[var(--brand-ink)] focus:ring-[var(--brand)]"
          />
          Pilih semua di halaman ini ({anggotaHalaman.length})
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-[var(--brand-ink)]">
            {dipilihKartu.size} anggota dipilih
          </span>
          <button
            type="button"
            onClick={() => void cetakKartuMassal()}
            disabled={dipilihKartu.size === 0 || cetakMassalProses}
            className="rounded-full bg-[var(--brand-solid)] px-4 py-2 text-[12.5px] font-semibold text-white transition hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cetakMassalProses
              ? "Membuat PDF…"
              : `Cetak kartu (${dipilihKartu.size})`}
          </button>
          {dipilihKartu.size > 0 && !cetakMassalProses && (
            <button
              type="button"
              onClick={() => setDipilihKartu(new Set())}
              className="rounded-full border border-[var(--brand-light)] bg-[var(--surface)] px-4 py-2 text-[12.5px] font-semibold text-[var(--brand-ink)] transition hover:bg-[var(--nada-teal-bg)]"
            >
              Bersihkan
            </button>
          )}
        </div>
      </section>

      {galatMassal && (
        <p className="rounded-xl bg-[var(--nada-amber-bg)] p-3 text-sm text-[var(--nada-amber-ink)]" role="alert">
          {galatMassal}
        </p>
      )}

      {/* Daftar anggota - Grid */}
      {mode === "grid" ? (
        anggotaTampil.length > 0 ? (
          <section className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">
            {anggotaHalaman.map((a, index) => {
              const jumlah = jumlahDipinjam.get(a.id) || 0;
              const akun = cariAkunAnggota(a.id);

              // Palet hijau pekat: variasi antar-anggota tetap ada, tetapi
              // semuanya cukup gelap untuk inisial putih di atasnya.
              const warnaAvatar = [
                "bg-[var(--brand-solid)]",
                "bg-teal-700",
                "bg-[var(--brand-solid-hover)]",
                "bg-[var(--brand-solid-hover)]",
                "bg-emerald-800",
                "bg-[var(--brand-solid)]",
              ][(mulai + index) % 6];

              return (
                <article
                  key={a.id}
                  className="group flex h-full min-w-0 flex-col rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)] transition duration-200 hover:-translate-y-0.5 hover:border-[var(--brand-light)] hover:shadow-[0_18px_32px_-26px_rgba(14,42,32,0.6)]"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white ${warnaAvatar}`}
                    >
                      {inisial(a.nama)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h2 className="break-words text-[14px] font-bold leading-snug text-[var(--foreground)]">
                        {a.nama}
                      </h2>
                      <p className="mt-0.5 break-all font-mono text-[10.5px] text-[var(--text-muted)]">
                        {nomorKartu(a)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={dipilihKartu.has(a.id)}
                        onChange={() => togglePilihKartu(a.id)}
                        aria-label={`Pilih kartu ${a.nama}`}
                        title="Pilih untuk cetak massal"
                        className="h-4 w-4 rounded border-[var(--border)] text-[var(--brand-ink)] focus:ring-[var(--brand)]"
                      />
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
                          a.aktif
                            ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                            : "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]"
                        }`}
                      >
                        {a.aktif ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex-1 space-y-2 text-[11.5px] text-[var(--muted)]">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 text-[var(--text-muted)]">
                        {ikon("M4 4h16v16H4z M22 6l-10 7L2 6", 16)}
                      </span>
                      <span className="min-w-0 break-all">
                        {nilai(a.email) || "Email belum tersedia"}
                      </span>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 text-[var(--text-muted)]">
                        {ikon(
                          "M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.79 19.79 0 012.12 4.18 2 2 0 014.11 2h3a2 2 0 012 1.72c.12.96.36 1.9.7 2.8a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.9.34 1.84.58 2.8.7a2 2 0 011.73 2.03z",
                          16
                        )}
                      </span>
                      <span>
                        {nilai(a.telepon) || "Telepon belum tersedia"}
                      </span>
                    </div>

                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 text-[var(--text-muted)]">
                        {ikon(
                          "M3 21h18 M5 21V7l8-4v18 M19 21V11l-6-4 M9 9v.01 M9 12v.01 M9 15v.01 M9 18v.01",
                          16
                        )}
                      </span>
                      <span className="min-w-0 break-words">
                        {nilai(a.instansi) || "Instansi belum tersedia"}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1 text-[10.5px] font-semibold text-[var(--muted)]">
                      {kategoriAnggota(a)}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => bukaKartu(a)}
                        className="rounded-full border border-[var(--kaca-garis)] px-3 py-1 text-[11px] font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-soft)]"
                        title="Lihat kartu anggota"
                      >
                        Kartu
                      </button>

                      <button
                        type="button"
                        onClick={() => bukaEdit(a)}
                        className="rounded-full border border-[var(--kaca-garis)] px-3 py-1 text-[11px] font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-soft)]"
                      >
                        Kelola
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => mintaHapusAnggota(a)}
                    disabled={sedangMenghapus}
                    className="mt-2 w-fit rounded-full bg-[var(--nada-rose-bg)] px-3 py-1 text-[11px] font-semibold text-[var(--nada-rose-ink)] transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Hapus
                  </button>

                  {/* Footer kartu: pinjaman + status akun */}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--kaca-garis)] pt-3 text-[11px] text-[var(--text-muted)]">
                    <p>
                      Pinjaman:{" "}
                      <span className="font-semibold text-[var(--foreground)]">
                        {jumlah} buku
                      </span>
                    </p>
                    <p>
                      {!superAdmin
                        ? "Status akun"
                        : akun
                          ? `Akun terhubung${akun.peran !== "user" ? ` · ${labelPeran(akun.peran)}` : ""}`
                          : "Belum memiliki akun"}
                    </p>
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <section className="rounded-[18px] border border-dashed border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-16 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--fill)] text-[var(--text-muted)]">
              {ikon(
                "M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M10 11a4 4 0 100-8 4 4 0 000 8",
                25
              )}
            </div>
            <h2 className="mt-4 font-bold text-[var(--foreground)]">
              Anggota tidak ditemukan
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Coba ubah kata pencarian atau filter yang dipilih.
            </p>
            <button
              type="button"
              onClick={() => {
                setPencarian("");
                setFilter("Semua");
                setKategori("Semua Kategori");
                setHalaman(1);
              }}
              className="mt-4 rounded-full bg-[var(--brand-solid)] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:bg-[var(--brand-solid-hover)]"
            >
              Reset Filter
            </button>
          </section>
        )
      ) : (
        /* Tampilan Tabel */
        <section className="overflow-hidden rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="bg-[var(--surface-soft)] text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                <tr>
                  <th className="px-5 py-4 font-semibold">Pilih</th>
                  <th className="px-5 py-4 font-semibold">Anggota</th>
                  <th className="px-5 py-4 font-semibold">Kontak</th>
                  <th className="px-5 py-4 font-semibold">Kategori</th>
                  <th className="px-5 py-4 font-semibold">Bergabung</th>
                  <th className="px-5 py-4 font-semibold">Pinjaman</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 font-semibold">Akun</th>
                  <th className="px-5 py-4 font-semibold">Aksi</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--kaca-garis)]">
                {anggotaHalaman.map((a) => {
                  const akun = cariAkunAnggota(a.id);

                  return (
                    <tr key={a.id} className="transition-colors hover:bg-[var(--surface-soft)]">
                      <td className="px-5 py-4">
                        <input
                          type="checkbox"
                          checked={dipilihKartu.has(a.id)}
                          onChange={() => togglePilihKartu(a.id)}
                          aria-label={`Pilih kartu ${a.nama}`}
                          title="Pilih untuk cetak massal"
                          className="h-4 w-4 rounded border-[var(--border)] text-[var(--brand-ink)] focus:ring-[var(--brand)]"
                        />
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--nada-teal-bg)] font-bold text-[var(--brand-ink)]">
                            {inisial(a.nama)}
                          </span>
                          <div>
                            <p className="font-semibold text-[var(--foreground)]">
                              {a.nama}
                            </p>
                            <p className="font-mono text-xs text-[var(--text-muted)]">
                              {nomorKartu(a)}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <p>{a.email || "-"}</p>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {a.telepon || "-"}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        {kategoriAnggota(a)}
                      </td>

                      <td className="px-5 py-4 text-[var(--muted)]">
                        {tanggalAnggota(a)}
                      </td>

                      <td className="px-5 py-4">
                        {jumlahDipinjam.get(a.id) || 0} buku
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            a.aktif
                              ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                              : "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]"
                          }`}
                        >
                          {a.aktif ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        {!superAdmin ? (
                          <span className="text-xs text-[var(--text-muted)]">
                            -
                          </span>
                        ) : akun ? (
                          <div>
                            <span className="font-medium text-[var(--nada-green-ink)]">
                              Terhubung
                            </span>
                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                              {labelPeran(akun.peran)}
                            </p>
                          </div>
                        ) : (
                          <span className="font-medium text-[var(--nada-amber-ink)]">
                            Belum terhubung
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => bukaEdit(a)}
                            title="Kelola pengguna"
                            className="rounded-lg bg-[var(--nada-sky-bg)] p-2 text-[var(--nada-sky-ink)] transition hover:bg-[var(--nada-sky-bg)]"
                          >
                            {ikon(
                              "M12 20h9 M16.5 3.5a2.12 2.12 0 013 3L8 18l-4 1 1-4Z",
                              16
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => mintaHapusAnggota(a)}
                            disabled={sedangMenghapus}
                            title="Hapus anggota"
                            className="rounded-lg bg-[var(--nada-rose-bg)] p-2 text-[var(--nada-rose-ink)] transition hover:bg-[var(--nada-rose-bg)] disabled:opacity-50"
                          >
                            {ikon(
                              "M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6",
                              16
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {anggotaTampil.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-5 py-12 text-center text-[var(--muted)]"
                    >
                      Tidak ada anggota yang sesuai dengan filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Navigasi halaman — komponen yang sama dipakai katalog & sirkulasi. */}
      <Pagination
        halaman={halamanAman}
        totalHalaman={totalHalaman}
        mulai={mulai}
        total={anggotaTampil.length}
        perHalaman={PER_HALAMAN}
        satuan="anggota"
        onPilih={setHalaman}
        label="Navigasi halaman anggota"
      />

      {/* Akun Admin tanpa kartu anggota */}
      {superAdmin && (
        <section className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
          <div className="flex flex-col gap-3 border-b border-[var(--border)] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-bold text-[var(--foreground)]">
                Akun tanpa Kartu Anggota
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Akun pengelola sistem yang tidak terhubung dengan data anggota.
              </p>
            </div>

            <span className="w-fit rounded-full bg-[var(--fill)] px-3 py-1 text-xs font-semibold text-[var(--muted)]">
              {akunTanpaAnggota.length} Akun
            </span>
          </div>

          {akunTanpaAnggota.length > 0 ? (
            <div className="divide-y divide-[var(--border)]">
              {akunTanpaAnggota.map((akun) => (
                <div
                  key={akun.id}
                  className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--fill)] font-bold text-[var(--foreground)]">
                      {inisial(akun.nama)}
                    </div>

                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--foreground)]">
                        {akun.nama}
                      </p>
                      <p className="truncate text-sm text-[var(--muted)]">
                        {akun.email}
                      </p>
                      <span className="mt-1 inline-flex rounded-full bg-[var(--nada-teal-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--brand-ink)]">
                        {labelPeran(akun.peran)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => bukaAkunMandiri(akun)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--fill)]"
                  >
                    {ikon(
                      "M12 20h9 M16.5 3.5a2.12 2.12 0 013 3L8 18l-4 1 1-4Z",
                      16
                    )}
                    Kelola Akun
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-[var(--muted)]">
                Tidak ada akun pengelola tanpa kartu anggota.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Modal pilihan pengelolaan */}
      {anggotaPilihan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center tirai-kaca p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setAnggotaPilihan(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--card)] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-[var(--foreground)]">
                  Data Anggota
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  Pilih bagian yang ingin dikelola.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setAnggotaPilihan(null)}
                className="rounded-xl p-2 text-[var(--text-muted)] transition hover:bg-[var(--fill)]"
                aria-label="Tutup"
              >
                {ikon("M18 6 6 18 M6 6l12 12", 20)}
              </button>
            </div>

            <div className="mt-5 rounded-2xl bg-[var(--fill)] p-4">
              <p className="font-semibold text-[var(--foreground)]">
                {anggotaPilihan.nama}
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--muted)]">
                {nomorKartu(anggotaPilihan)}
              </p>
            </div>

            <div className="mt-5 space-y-3">
              <button
                type="button"
                onClick={() => bukaEditData(anggotaPilihan)}
                className="flex w-full items-center gap-4 rounded-2xl border border-[var(--border)] p-4 text-left transition hover:border-[var(--brand-light)] hover:bg-[var(--nada-teal-bg)]"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-ink)]">
                  {ikon(
                    "M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M10 11a4 4 0 100-8 4 4 0 000 8 M19 8v6 M22 11h-6",
                    21
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-[var(--foreground)]">
                    Data Anggota
                  </span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    Ubah identitas, kontak, kategori, dan status anggota.
                  </span>
                </span>
                {ikon("M9 18l6-6-6-6", 18)}
              </button>

              <button
                type="button"
                disabled={!superAdmin}
                onClick={() => bukaKelolaAkun(anggotaPilihan)}
                className="flex w-full items-center gap-4 rounded-2xl border border-[var(--border)] p-4 text-left transition hover:border-[var(--nada-sky-ink)] hover:bg-[var(--nada-sky-bg)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]">
                  {ikon(
                    "M12 15v2 M8 11V7a4 4 0 118 0v4 M5 11h14v10H5z",
                    21
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-[var(--foreground)]">
                    Kelola Akun
                  </span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    Buat akun login, ubah peran, reset kata sandi, atau hapus akun.
                  </span>
                  {!superAdmin && (
                    <span className="mt-1 block text-xs font-medium text-[var(--nada-amber-ink)]">
                      Khusus Super Admin
                    </span>
                  )}
                </span>
                {ikon("M9 18l6-6-6-6", 18)}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAnggotaPilihan(null)}
              className="mt-5 w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--fill)]"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {/* Modal Edit Data Anggota */}
      {anggotaEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto tirai-kaca p-4"
          onMouseDown={(e) => {
            if (
              e.target === e.currentTarget &&
              !sedangMenyimpan
            ) {
              setAnggotaEdit(null);
            }
          }}
        >
          <div className="my-auto w-full max-w-xl rounded-3xl bg-[var(--card)] p-6 shadow-2xl">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-[var(--foreground)]">
                  Edit Data Anggota
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  Perbarui informasi anggota PustakaKu.
                </p>
              </div>

              <button
                type="button"
                disabled={sedangMenyimpan}
                onClick={() => setAnggotaEdit(null)}
                className="rounded-xl p-2 text-[var(--text-muted)] transition hover:bg-[var(--fill)] hover:text-[var(--foreground)]"
                aria-label="Tutup formulir"
              >
                {ikon("M18 6 6 18 M6 6l12 12", 20)}
              </button>
            </div>

            <div className="mb-5 rounded-2xl bg-[var(--nada-teal-bg)] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-ink)]">
                Nomor Keanggotaan
              </p>
              <p className="mt-1 font-mono font-bold text-[var(--nada-teal-ink)]">
                {nomorKartu(anggotaEdit)}
              </p>
              <p className="mt-1 text-xs text-[var(--brand-ink)]">
                Nomor keanggotaan tidak dapat diubah.
              </p>
            </div>

            <form onSubmit={simpanEdit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                  Nama Lengkap
                </label>
                <input
                  required
                  maxLength={120}
                  value={formEdit.nama}
                  onChange={(e) =>
                    setFormEdit({
                      ...formEdit,
                      nama: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                  Email
                </label>
                <input
                  type="email"
                  value={formEdit.email}
                  onChange={(e) =>
                    setFormEdit({
                      ...formEdit,
                      email: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                  Nomor Telepon
                </label>
                <input
                  maxLength={40}
                  value={formEdit.telepon}
                  onChange={(e) =>
                    setFormEdit({
                      ...formEdit,
                      telepon: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                  UID Kartu RFID
                </label>
                <input
                  maxLength={64}
                  value={formEdit.uidKartu}
                  onChange={(e) =>
                    setFormEdit({
                      ...formEdit,
                      uidKartu: e.target.value,
                    })
                  }
                  placeholder="Contoh: 0008289331"
                  autoComplete="off"
                  className="w-full rounded-xl border border-[var(--border)] px-4 py-3 font-mono text-sm uppercase outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                />
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Tempelkan kartu RFID ke reader untuk mengisi kolom ini. Nomor
                  ini dipakai saat check-in dan peminjaman.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                  Alamat
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={formEdit.alamat}
                  onChange={(e) =>
                    setFormEdit({
                      ...formEdit,
                      alamat: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                    Kategori
                  </label>
                  <select
                    value={formEdit.jenis}
                    onChange={(e) =>
                      setFormEdit({
                        ...formEdit,
                        jenis: e.target.value as JenisAnggota,
                      })
                    }
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)]"
                  >
                    <option value="Pelajar">Pelajar</option>
                    <option value="Mahasiswa">Mahasiswa</option>
                    <option value="Umum">Umum</option>
                    <option value="Staf">Staf</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                    Status Anggota
                  </label>
                  <select
                    value={formEdit.aktif ? "aktif" : "nonaktif"}
                    onChange={(e) =>
                      setFormEdit({
                        ...formEdit,
                        aktif: e.target.value === "aktif",
                      })
                    }
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)]"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-[var(--border)] pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={sedangMenyimpan}
                  onClick={() => setAnggotaEdit(null)}
                  className="rounded-xl border border-[var(--border)] px-5 py-3 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--fill)] disabled:opacity-50"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={sedangMenyimpan}
                  className="rounded-xl bg-[var(--brand-solid)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {sedangMenyimpan
                    ? "Menyimpan..."
                    : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Popup Tambah Anggota — menggantikan halaman /anggota/tambah. */}
      <Modal
        open={modalTambah}
        onClose={() => {
          if (!sedangTambah) tutupTambah();
        }}
        title="Tambah Anggota Baru"
        width="max-w-xl"
      >
        <form onSubmit={simpanTambah} className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Masukkan informasi anggota untuk membuat kartu keanggotaan. Field
            bertanda * wajib diisi.
          </p>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
              Nama Lengkap *
            </label>
            <input
              required
              minLength={3}
              maxLength={120}
              value={formTambah.nama}
              onChange={(e) =>
                setFormTambah({ ...formTambah, nama: e.target.value })
              }
              placeholder="Masukkan nama lengkap"
              className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                Email
              </label>
              <input
                type="email"
                maxLength={200}
                value={formTambah.email}
                onChange={(e) =>
                  setFormTambah({ ...formTambah, email: e.target.value })
                }
                placeholder="nama@email.com"
                className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                Nomor Telepon
              </label>
              <input
                type="tel"
                maxLength={40}
                value={formTambah.telepon}
                onChange={(e) =>
                  setFormTambah({ ...formTambah, telepon: e.target.value })
                }
                placeholder="08xxxxxxxxxx"
                className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                UID Kartu RFID
              </label>
              <input
                maxLength={64}
                value={formTambah.uidKartu}
                onChange={(e) =>
                  setFormTambah({ ...formTambah, uidKartu: e.target.value })
                }
                placeholder="Contoh: 0008289331"
                autoComplete="off"
                className="w-full rounded-xl border border-[var(--border)] px-4 py-3 font-mono text-sm uppercase outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
              />
              <p className="mt-1 text-xs text-[var(--muted)]">
                Opsional. Tempelkan kartu RFID ke reader untuk mengisi otomatis.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                Jenis Anggota *
              </label>
              <select
                value={formTambah.jenis}
                onChange={(e) =>
                  setFormTambah({
                    ...formTambah,
                    jenis: e.target.value as JenisAnggota,
                  })
                }
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)]"
              >
                <option value="Pelajar">Pelajar</option>
                <option value="Mahasiswa">Mahasiswa</option>
                <option value="Umum">Umum</option>
                <option value="Staf">Staf</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                Status Anggota
              </label>
              <select
                value={formTambah.aktif ? "aktif" : "nonaktif"}
                onChange={(e) =>
                  setFormTambah({
                    ...formTambah,
                    aktif: e.target.value === "aktif",
                  })
                }
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)]"
              >
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
              Alamat
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={formTambah.alamat}
              onChange={(e) =>
                setFormTambah({ ...formTambah, alamat: e.target.value })
              }
              placeholder="Masukkan alamat anggota"
              className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
            />
          </div>

          <div className="rounded-xl bg-[var(--nada-teal-bg)] p-4">
            <p className="text-sm font-semibold text-[var(--nada-teal-ink)]">
              Nomor anggota otomatis
            </p>
            <p className="mt-1 text-sm text-[var(--brand-ink)]">
              Nomor kartu dibuat oleh sistem setelah data disimpan. Formulir ini
              tidak membuat akun login Supabase Auth.
            </p>
          </div>

          {pesanTambah && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--nada-rose-bg)] p-4 text-sm text-[var(--nada-rose-ink)]"
            >
              {pesanTambah}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-[var(--border)] pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={sedangTambah}
              onClick={tutupTambah}
              className="rounded-xl border border-[var(--border)] px-5 py-3 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--fill)] disabled:opacity-50"
            >
              Batal
            </button>

            <button
              type="submit"
              disabled={sedangTambah}
              className="rounded-xl bg-[var(--brand-solid)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sedangTambah ? "Menyimpan..." : "Simpan Anggota"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Popup kartu anggota — pratinjau ID-1 langsung dari kartu daftar. */}
      <Modal
        open={Boolean(kartuAnggota)}
        onClose={tutupKartu}
        title="Kartu Anggota"
        width="max-w-2xl"
      >
        {kartuAnggota && (
          <>
            <div className="mx-auto w-full max-w-[520px]">
              <PratinjauKartuAnggota anggota={dataKartu(kartuAnggota)} />
            </div>

            <p className="mt-4 text-center text-xs leading-5 text-[var(--muted)]">
              Kartu berukuran ID-1. QR hanya memuat nomor anggota dan selalu
              divalidasi ulang oleh server saat check-in. Cetak memakai dialog
              browser; unduh PDF menghasilkan berkas ukuran kartu asli.
            </p>

            {galatKartu && (
              <p className="mt-3 rounded-xl bg-[var(--nada-amber-bg)] p-3 text-center text-xs text-[var(--nada-amber-ink)]" role="alert">
                {galatKartu}
              </p>
            )}

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                // Aturan @media print di globals.css menyisakan hanya
                // .membership-card, jadi dialog cetak browser cukup dipanggil
                // langsung tanpa dokumen terpisah.
                onClick={() => window.print()}
                className="rounded-xl border border-[var(--border)] px-5 py-3 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--fill)]"
              >
                Cetak
              </button>

              <button
                type="button"
                disabled={kartuPdfProses}
                onClick={() => void unduhKartu()}
                className="rounded-xl border border-[var(--brand-solid)] px-5 py-3 text-sm font-semibold text-[var(--brand-ink)] transition hover:bg-[var(--nada-teal-bg)] disabled:opacity-60"
              >
                {kartuPdfProses ? "Membuat PDF…" : "Unduh PDF"}
              </button>

              <button
                type="button"
                onClick={tutupKartu}
                className="rounded-xl bg-[var(--brand-solid)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[var(--brand-solid-hover)]"
              >
                Tutup
              </button>
            </div>
          </>
        )}
      </Modal>

      {/* Konfirmasi hapus data anggota: Batal atau Hapus. */}
      <ConfirmDialog
        open={Boolean(hapusAnggotaTarget)}
        onClose={() => setHapusAnggotaTarget(null)}
        onConfirm={() => void prosesHapusAnggota()}
        title="Hapus Data Anggota"
        message={`Data anggota "${hapusAnggotaTarget?.nama ?? ""}" dengan nomor ${
          hapusAnggotaTarget ? nomorKartu(hapusAnggotaTarget) : ""
        } akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Hapus"
      />

      {/* Konfirmasi hapus akun login: Batal atau Hapus. */}
      <ConfirmDialog
        open={konfirmasiHapusAkun}
        onClose={() => setKonfirmasiHapusAkun(false)}
        onConfirm={() => void prosesHapusAkun()}
        title="Hapus Akun"
        message={`Akun ${akunEdit?.email ?? ""} akan dihapus permanen. Kartu anggota yang terhubung tidak ikut terhapus, dan tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Hapus"
      />

      {/* Modal Kelola Akun */}
      {modalAkun && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto tirai-kaca p-4"
          onMouseDown={(e) => {
            if (
              e.target === e.currentTarget &&
              !sedangProsesAkun
            ) {
              setModalAkun(false);
              setAkunEdit(null);
              setTargetAkunAnggota(null);
            }
          }}
        >
          <div className="my-auto w-full max-w-xl rounded-3xl bg-[var(--card)] p-6 shadow-2xl">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-[var(--foreground)]">
                  {akunEdit ? "Kelola Akun" : "Buat Akun Anggota"}
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {akunEdit
                    ? "Atur peran dan keamanan akun pengguna."
                    : "Buat akun login yang terhubung dengan kartu anggota."}
                </p>
              </div>

              <button
                type="button"
                disabled={sedangProsesAkun}
                onClick={() => {
                  setModalAkun(false);
                  setAkunEdit(null);
                  setTargetAkunAnggota(null);
                }}
                className="rounded-xl p-2 text-[var(--text-muted)] transition hover:bg-[var(--fill)]"
                aria-label="Tutup"
              >
                {ikon("M18 6 6 18 M6 6l12 12", 20)}
              </button>
            </div>

            {targetAkunAnggota && (
              <div className="mb-5 rounded-2xl bg-[var(--nada-teal-bg)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-ink)]">
                  Anggota yang terhubung
                </p>
                <p className="mt-1 font-bold text-[var(--nada-teal-ink)]">
                  {targetAkunAnggota.nama}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--brand-ink)]">
                  {nomorKartu(targetAkunAnggota)}
                </p>
              </div>
            )}

            <form onSubmit={simpanAkun} className="space-y-4">
              {!akunEdit ? (
                <>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                      Nama Pengguna
                    </label>
                    <input
                      required
                      maxLength={120}
                      value={formAkun.nama}
                      onChange={(e) =>
                        setFormAkun({
                          ...formAkun,
                          nama: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                      Email Login
                    </label>
                    <input
                      required
                      type="email"
                      value={formAkun.email}
                      onChange={(e) =>
                        setFormAkun({
                          ...formAkun,
                          email: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                      Kata Sandi Awal
                    </label>
                    <input
                      required
                      type="password"
                      minLength={8}
                      autoComplete="new-password"
                      value={formAkun.sandi}
                      onChange={(e) =>
                        setFormAkun({
                          ...formAkun,
                          sandi: e.target.value,
                        })
                      }
                      placeholder="Minimal 8 karakter"
                      className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                    />
                  </div>

                  <div className="rounded-xl border border-[var(--nada-sky-bg)] bg-[var(--nada-sky-bg)] p-3 text-sm text-[var(--nada-sky-ink)]">
                    Akun baru akan dibuat dengan peran <strong>Anggota</strong> dan otomatis dihubungkan dengan data anggota di atas.
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                      Nama Pengguna
                    </label>
                    <input
                      readOnly
                      value={akunEdit.nama}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--fill)] px-4 py-3 text-sm text-[var(--muted)]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                      Email Login
                    </label>
                    <input
                      readOnly
                      value={akunEdit.email}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--fill)] px-4 py-3 text-sm text-[var(--muted)]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[var(--foreground)]">
                      Peran Akun
                    </label>
                    <select
                      value={formAkun.peran}
                      onChange={(e) =>
                        setFormAkun({
                          ...formAkun,
                          peran: e.target.value as Peran,
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)]"
                    >
                      <option value="user">Anggota</option>
                      <option value="admin">Admin</option>
                      <option value="superadmin">Super Admin</option>
                    </select>
                    <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                      Perubahan peran mengikuti aturan keamanan di server.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      sedangProsesAkun ||
                      formAkun.peran === akunEdit.peran
                    }
                    className="w-full rounded-xl bg-[var(--brand-solid)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {sedangProsesAkun
                      ? "Menyimpan..."
                      : "Simpan Perubahan Peran"}
                  </button>

                  <div className="border-t border-[var(--border)] pt-5">
                    <h3 className="font-semibold text-[var(--foreground)]">
                      Reset Kata Sandi
                    </h3>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Atur kata sandi baru untuk akun ini.
                    </p>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="password"
                        minLength={8}
                        autoComplete="new-password"
                        value={sandiBaru}
                        onChange={(e) => setSandiBaru(e.target.value)}
                        placeholder="Kata sandi baru"
                        className="min-w-0 flex-1 rounded-xl border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--brand)]"
                      />

                      <button
                        type="button"
                        onClick={() => void prosesResetSandi()}
                        disabled={
                          sedangProsesAkun || sandiBaru.length < 8
                        }
                        className="rounded-xl border border-[var(--brand-light)] bg-[var(--nada-teal-bg)] px-4 py-3 text-sm font-semibold text-[var(--brand-ink)] transition hover:bg-[var(--brand-soft)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Reset Sandi
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-[var(--nada-rose-bg)] pt-5">
                    <h3 className="font-semibold text-[var(--nada-rose-ink)]">
                      Hapus Akun
                    </h3>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Menghapus akun login. Data anggota yang terhubung tidak ikut dihapus.
                    </p>

                    <button
                      type="button"
                      onClick={() => setKonfirmasiHapusAkun(true)}
                      disabled={sedangProsesAkun}
                      className="mt-3 w-full rounded-xl border border-[var(--nada-rose-bg)] bg-[var(--nada-rose-bg)] px-4 py-3 text-sm font-semibold text-[var(--nada-rose-ink)] transition hover:bg-[var(--nada-rose-bg)] disabled:opacity-50"
                    >
                      Hapus Akun Login
                    </button>
                  </div>
                </>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-[var(--border)] pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={sedangProsesAkun}
                  onClick={() => {
                    setModalAkun(false);
                    setAkunEdit(null);
                    setTargetAkunAnggota(null);
                  }}
                  className="rounded-xl border border-[var(--border)] px-5 py-3 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--fill)] disabled:opacity-50"
                >
                  Tutup
                </button>

                {!akunEdit && (
                  <button
                    type="submit"
                    disabled={sedangProsesAkun}
                    className="rounded-xl bg-[var(--brand-solid)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[var(--brand-solid-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {sedangProsesAkun
                      ? "Membuat Akun..."
                      : "Buat Akun Anggota"}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Popup Notifikasi Keberhasilan */}
{notifikasi && (
  <div
    className="fixed inset-0 z-[100] flex items-center justify-center tirai-kaca p-4"
    onMouseDown={(e) => {
      if (e.target === e.currentTarget) {
        setNotifikasi(null);
      }
    }}
  >
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="judul-notifikasi"
      aria-describedby="pesan-notifikasi"
      className="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--card)] p-7 text-center shadow-2xl"
    >
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]">
        <svg
          width="34"
          height="34"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </div>

      <h2
        id="judul-notifikasi"
        className="mt-5 text-xl font-bold tracking-tight text-[var(--foreground)]"
      >
        {notifikasi.judul}
      </h2>

      <p
        id="pesan-notifikasi"
        className="mt-2 text-sm leading-6 text-[var(--muted)]"
      >
        {notifikasi.pesan}
      </p>

      <button
        type="button"
        autoFocus
        onClick={() => setNotifikasi(null)}
        className="mt-6 w-full rounded-xl bg-[var(--brand-solid)] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--brand-solid-hover)] active:scale-[0.98]"
      >
        Mengerti
      </button>
    </div>
  </div>
)}
    </main>
  );
}
