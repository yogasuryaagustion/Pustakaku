"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useBoleh } from "@/lib/auth";
import { useToast } from "@/components/toast";
import { EmptyState } from "@/components/ui";
import { KepalaHalaman } from "@/components/kepala-halaman";
import {
  BadgeKondisi,
  BadgeStatus,
  NavigasiInventaris,
  pesanGalat,
  useMuatApi,
} from "@/components/inventaris-ui";
import {
  KONDISI_EKSEMPLAR,
  LABEL_KONDISI,
  LABEL_STATUS,
  STATUS_EKSEMPLAR,
} from "@/lib/supabase/inventaris";

// Stock Opname — cocokkan eksemplar fisik satu judul dengan catatan sistem.
// Tiap baris ditandai ditemukan/tidak ditemukan, boleh sekaligus memperbarui
// status & kondisi. Simpan akan membuat sesi opname (riwayat) sekaligus
// menerapkan perubahan ke eksemplar terkait.

interface BarisRingkas {
  buku_id: string;
  judul: string;
  stok: number;
  total_eksemplar: number;
}

interface Pemeriksaan {
  id: string;
  nomor_inventaris: string;
  status: string;
  kondisi_fisik: string;
  tanggal_pengadaan: string;
  keterangan: string;
}

interface BarisCek {
  id: string;
  nomor_inventaris: string;
  statusSistem: string;
  kondisiSistem: string;
  ditemukan: boolean;
  status: string;
  kondisi: string;
  keterangan: string;
}

export default function HalamanStockOpname() {
  const toast = useToast();
  const bolehKelola = useBoleh("katalog.kelola");
  const params = useSearchParams();
  const bukuAwal = params.get("buku") ?? "";

  const [buku, setBuku] = useState(bukuAwal);
  const [baris, setBaris] = useState<BarisCek[]>([]);
  const [komentar, setKomentar] = useState("");
  const [memuatBaris, setMemuatBaris] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [galat, setGalat] = useState("");
  const [segar, setSegar] = useState(0);

  // Scan-first: pindai nomor inventaris, baris yang cocok langsung tercentang.
  const [kodeScan, setKodeScan] = useState("");
  const [sedangScan, setSedangScan] = useState(false);
  const [pesanScan, setPesanScan] = useState<{
    nada: "ok" | "galat";
    teks: string;
  } | null>(null);
  // Salinan yang menunggu ditandai setelah judulnya selesai dimuat. Disimpan
  // di ref supaya pemuatan ulang tidak memicu permintaan kedua yang mengulang
  // penandaan (dan menghapus tanda "belum disimpan").
  const pindaiTertunda = useRef<string | null>(null);
  // Ada centang/status yang belum disimpan — mencegah pindah judul tanpa sengaja.
  const [kotor, setKotor] = useState(false);
  // Baris hasil pindai terakhir: digulir ke tampilan dan disorot sebentar agar
  // petugas tidak kehilangan jejak saat daftar salinan panjang.
  const [sorot, setSorot] = useState<string | null>(null);
  const barisRef = useRef<Record<string, HTMLTableRowElement | null>>({});

  const { data: dataRingkasan, memuat, galat: galatRingkasan } = useMuatApi<{
    ringkasan: BarisRingkas[];
  }>("/api/eksemplar", segar);

  const ringkasan = useMemo(
    () => (Array.isArray(dataRingkasan?.ringkasan) ? dataRingkasan.ringkasan : []),
    [dataRingkasan],
  );

  // Daftar eksemplar dimuat ulang setiap judul berganti atau setelah menyimpan.
  useEffect(() => {
    if (!buku) return;
    let batal = false;
    apiFetch<{ eksemplar: Pemeriksaan[] }>(`/api/eksemplar/${buku}/pemeriksaan`)
      .then((res) => {
        if (batal) return;
        const daftar = (res.eksemplar ?? []).map((e) => ({
          id: e.id,
          nomor_inventaris: e.nomor_inventaris,
          statusSistem: e.status,
          kondisiSistem: e.kondisi_fisik,
          // Salinan yang tercatat hilang mulai sebagai "tidak ditemukan" —
          // petugas tinggal mencentang bila ternyata ada di rak.
          ditemukan: e.status !== "hilang",
          status: e.status,
          kondisi: e.kondisi_fisik,
          keterangan: e.keterangan ?? "",
        }));

        // Salinan hasil pindai ditandai begitu daftar judulnya termuat.
        let ditandai = false;
        const tertunda = pindaiTertunda.current;
        if (tertunda) {
          const cocok = daftar.find(
            (b) => b.nomor_inventaris.trim().toUpperCase() === tertunda,
          );
          if (cocok) {
            cocok.ditemukan = true;
            if (cocok.status === "hilang") cocok.status = "tersedia";
            if (cocok.kondisi === "hilang") cocok.kondisi = "layak";
            ditandai = true;
            setSorot(cocok.id);
            setPesanScan({
              nada: "ok",
              teks: `${cocok.nomor_inventaris} ditandai ditemukan.`,
            });
          } else {
            setPesanScan({
              nada: "galat",
              teks: `Salinan ${tertunda} tidak ditemukan pada daftar eksemplar judul ini.`,
            });
          }
          pindaiTertunda.current = null;
          setKodeScan("");
        }

        setBaris(daftar);
        setGalat("");
        // Judul yang baru dimuat belum punya perubahan tersimpan; penandaan
        // hasil pindai di atas justru menandai perlunya simpan.
        setKotor(ditandai);
      })
      .catch((e: unknown) => {
        if (batal) return;
        setBaris([]);
        setGalat(pesanGalat(e));
      })
      .finally(() => {
        if (!batal) setMemuatBaris(false);
      });
    return () => {
      batal = true;
    };
  }, [buku, segar]);

  // Gulir ke baris yang baru dipindai. Baris baru benar-benar ada di DOM setelah
  // daftar selesai dimuat (memuatBaris false), jadi efek ikut menunggu perubahan
  // itu — bukan hanya saat id sorotan berubah.
  const sudahDigulir = useRef<string | null>(null);
  useEffect(() => {
    if (!sorot || sudahDigulir.current === sorot) return;
    const el = barisRef.current[sorot];
    if (!el) return;
    sudahDigulir.current = sorot;
    // "instant", bukan "smooth": html memakai scroll-behavior smooth dan
    // animasi gulir panjang bisa berhenti di tengah saat daftar baru selesai
    // ditata, sehingga baris hasil pindai tidak pernah sampai ke layar.
    el.scrollIntoView({ block: "center", behavior: "instant" });
  }, [sorot, baris, memuatBaris]);

  // Lepas sorotan setelah sebentar. Hanya menyentuh tampilan — alur simpan dan
  // perpindahan judul tidak berubah.
  useEffect(() => {
    if (!sorot) return;
    const id = window.setTimeout(() => setSorot(null), 2200);
    return () => window.clearTimeout(id);
  }, [sorot]);

  const pesanGalatTampil = galatRingkasan || galat;

  const judul = useMemo(
    () => ringkasan.find((r) => r.buku_id === buku)?.judul ?? "",
    [ringkasan, buku],
  );

  const statistik = useMemo(() => {
    const ditemukan = baris.filter((b) => b.ditemukan).length;
    const berubah = baris.filter(
      (b) => b.status !== b.statusSistem || b.kondisi !== b.kondisiSistem,
    ).length;
    return { total: baris.length, ditemukan, tidak: baris.length - ditemukan, berubah };
  }, [baris]);

  const ubah = (id: string, patch: Partial<BarisCek>) => {
    setKotor(true);
    setBaris((l) => l.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  /** Tandai satu salinan ditemukan / tidak ditemukan (dipakai scan & checkbox). */
  const tandai = (id: string, ditemukan: boolean) => {
    const barisLama = baris.find((b) => b.id === id);
    if (!barisLama) return;
    // Salinan yang sebelumnya hilang dan kini ditemukan tidak boleh tersimpan
    // sebagai "hilang" lagi.
    ubah(id, {
      ditemukan,
      status: ditemukan && barisLama.status === "hilang" ? "tersedia" : barisLama.status,
      kondisi: ditemukan && barisLama.kondisi === "hilang" ? "layak" : barisLama.kondisi,
    });
  };

  /**
   * Pindai nomor inventaris: centang baris pada judul yang sedang dibuka, atau
   * buka judul pemilik salinan itu lewat API eksemplar yang sudah ada.
   */
  async function pindai(kodeRaw?: string) {
    const kode = (kodeRaw ?? kodeScan).trim().toUpperCase();
    if (!kode || sedangScan) return;
    setPesanScan(null);

    const diJudulIni = baris.find(
      (b) => b.nomor_inventaris.trim().toUpperCase() === kode,
    );
    if (diJudulIni) {
      if (!diJudulIni.ditemukan) tandai(diJudulIni.id, true);
      setSorot(diJudulIni.id);
      setPesanScan({
        nada: "ok",
        teks: diJudulIni.ditemukan
          ? `${diJudulIni.nomor_inventaris} sudah ditandai ditemukan.`
          : `${diJudulIni.nomor_inventaris} ditandai ditemukan.`,
      });
      setKodeScan("");
      return;
    }

    setSedangScan(true);
    try {
      const hasil = await apiFetch<{
        eksemplar: { id: string; nomorInventaris: string };
        buku: { id: string; judul: string };
      }>(`/api/eksemplar/cari?kode=${encodeURIComponent(kode)}`);

      if (kotor) {
        setPesanScan({
          nada: "galat",
          teks: `Salinan ini milik judul "${hasil.buku.judul}". Simpan dulu hasil hitung judul yang sedang dibuka sebelum berpindah judul.`,
        });
        setKodeScan("");
        return;
      }

      // Judul pemilik salinan dibuka otomatis; penandaan dilakukan setelah
      // daftar eksemplarnya termuat.
      pindaiTertunda.current = kode;
      setMemuatBaris(true);
      setBaris([]);
      if (buku === hasil.buku.id) setSegar((s) => s + 1);
      else setBuku(hasil.buku.id);
      setPesanScan({
        nada: "ok",
        teks: `Membuka judul "${hasil.buku.judul}" untuk salinan ${kode}…`,
      });
    } catch (e) {
      setPesanScan({ nada: "galat", teks: pesanGalat(e) });
      setKodeScan("");
    } finally {
      setSedangScan(false);
    }
  }

  const simpan = async () => {
    if (!bolehKelola) return;
    if (!buku) return setGalat("Pilih dulu judul buku yang akan dihitung.");
    if (baris.length === 0) return setGalat("Judul ini belum punya eksemplar untuk diperiksa.");

    setMenyimpan(true);
    setGalat("");
    try {
      await apiFetch("/api/opname", {
        method: "POST",
        body: {
          komentar: komentar.trim() || null,
          baris: baris.map((b) => ({
            id: b.id,
            buku_id: buku,
            nomor_inventaris: b.nomor_inventaris,
            status: b.ditemukan ? b.status : "hilang",
            kondisi_fisik: b.ditemukan ? b.kondisi : "hilang",
            keterangan: b.keterangan.trim() || null,
            jumlah_fisik: b.ditemukan ? 1 : 0,
            tidak_ditemukan: b.ditemukan ? 0 : 1,
          })),
        },
      });
      toast.sukses("Hasil hitung fisik tersimpan dan data salinan diperbarui.");
      setKomentar("");
      setSegar((s) => s + 1);
    } catch (e) {
      setGalat(pesanGalat(e));
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <div className="space-y-6">
      <KepalaHalaman
        deskripsi="Periksa barang fisik satu judul, tandai yang tidak ditemukan, lalu simpan. Hasilnya tersimpan sebagai riwayat dan langsung memperbarui status eksemplar."
      />

      <NavigasiInventaris />

      {pesanGalatTampil && (
        <div role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] px-4 py-3 text-sm text-[var(--nada-rose-ink)]">
          {pesanGalatTampil}
        </div>
      )}

      {/* Scan-first: pindai nomor inventaris, baris yang cocok langsung
          tercentang. Checkbox di tabel tetap tersedia sebagai cadangan. */}
      <section className="card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <label className="label" htmlFor="scan-opname">
              Scan nomor inventaris
            </label>
            <p className="text-xs leading-5 text-[var(--muted)]">
              Tempelkan scanner ke label buku. Salinan dari judul lain akan
              membuka judulnya otomatis, selama hasil judul sebelumnya sudah
              disimpan.
            </p>
          </div>

          <div className="shrink-0 rounded-xl bg-[var(--fill)] px-4 py-2 text-center">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
              Ditemukan
            </p>
            <p className="text-base font-bold tabular-nums text-[var(--foreground)]">
              {buku ? `${statistik.ditemukan}/${statistik.total}` : "—"}
            </p>
          </div>
        </div>

        <div className="mt-3 flex gap-2">
          <input
            id="scan-opname"
            className="input w-full font-mono uppercase"
            value={kodeScan}
            onChange={(e) => setKodeScan(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void pindai(e.currentTarget.value);
              }
            }}
            placeholder="INV-2026-0001"
            autoComplete="off"
            disabled={sedangScan}
          />
          <button
            type="button"
            className="btn btn-primary shrink-0"
            onClick={() => void pindai()}
            disabled={sedangScan}
          >
            {sedangScan ? "…" : "Scan"}
          </button>
        </div>

        {pesanScan && (
          <p
            role="status"
            className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${
              pesanScan.nada === "ok"
                ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                : "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]"
            }`}
          >
            {pesanScan.teks}
          </p>
        )}
      </section>

      <section className="card p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="opname-buku">
              Judul yang diperiksa
            </label>
            <select
              id="opname-buku"
              className="input"
              value={buku}
              onChange={(e) => {
                setBaris([]);
                setMemuatBaris(true);
                setBuku(e.target.value);
              }}
              disabled={memuat}
            >
              <option value="">Pilih judul…</option>
              {ringkasan.map((r) => (
                <option key={r.buku_id} value={r.buku_id}>
                  {r.judul} ({Number(r.total_eksemplar) || 0} eksemplar)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="opname-komentar">
              Catatan sesi (opsional)
            </label>
            <input
              id="opname-komentar"
              className="input"
              placeholder="mis. hitung rutin rak A"
              value={komentar}
              onChange={(e) => setKomentar(e.target.value)}
            />
          </div>
        </div>
      </section>

      {buku && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="card p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Total Eksemplar
            </div>
            <div className="mt-1 text-2xl font-bold">{statistik.total}</div>
            <div className="mt-1 text-xs text-[var(--muted)]">salinan pada judul ini</div>
          </div>
          <div className="card p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Ditemukan
            </div>
            <div className="mt-1 text-2xl font-bold text-[var(--nada-green-ink)]">{statistik.ditemukan}</div>
            <div className="mt-1 text-xs text-[var(--muted)]">dicentang ada di rak</div>
          </div>
          <div className="card p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Tidak Ditemukan
            </div>
            <div className="mt-1 text-2xl font-bold text-[var(--nada-rose-ink)]">{statistik.tidak}</div>
            <div className="mt-1 text-xs text-[var(--muted)]">
              {statistik.berubah === 0
                ? "belum ada perubahan status/kondisi"
                : `${statistik.berubah} perubahan status/kondisi`}
            </div>
          </div>
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div>
            <h2 className="font-bold">{judul || "Belum ada judul dipilih"}</h2>
            <p className="text-xs text-[var(--muted)]">
              {buku ? "Tandai salinan yang benar-benar ada di rak." : "Pilih judul untuk mulai menghitung."}
            </p>
          </div>
          {bolehKelola && buku && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void simpan()}
              disabled={menyimpan || memuatBaris || baris.length === 0}
            >
              {menyimpan ? "Menyimpan…" : "Simpan Hasil Hitung"}
            </button>
          )}
        </div>

        {!buku ? (
          <EmptyState
            kartu={false}
            pesan="Pilih judul terlebih dahulu"
            sub="Daftar eksemplar akan muncul di sini."
          />
        ) : memuatBaris ? (
          <div className="p-10 text-center text-sm text-[var(--muted)]">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--brand)]" />
            Memuat eksemplar…
          </div>
        ) : baris.length === 0 ? (
          <EmptyState
            kartu={false}
            pesan="Judul ini belum punya eksemplar"
            sub="Tambahkan eksemplar lewat halaman Data Eksemplar."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Ditemukan</th>
                  <th>Nomor Inventaris</th>
                  <th>Status Sistem</th>
                  <th>Status Fisik</th>
                  <th>Kondisi Fisik</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {baris.map((b) => (
                  <tr
                    key={b.id}
                    ref={(el) => {
                      barisRef.current[b.id] = el;
                    }}
                    className={`transition-colors duration-300 ${
                      b.ditemukan ? "" : "bg-[var(--nada-rose-bg)]"
                    } ${
                      sorot === b.id
                        ? "bg-[var(--brand-soft)] shadow-[inset_0_0_0_2px_var(--brand-solid)]"
                        : ""
                    }`}
                  >
                    <td>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--brand)]"
                        checked={b.ditemukan}
                        onChange={(e) => tandai(b.id, e.target.checked)}
                        aria-label={`Tandai ${b.nomor_inventaris} ditemukan`}
                      />
                    </td>
                    <td className="font-mono text-xs font-semibold text-[var(--foreground)]">
                      {b.nomor_inventaris}
                    </td>
                    <td>
                      <BadgeStatus status={b.statusSistem} />
                      <div className="mt-1">
                        <BadgeKondisi kondisi={b.kondisiSistem} />
                      </div>
                    </td>
                    <td>
                      <select
                        className="input w-auto"
                        value={b.ditemukan ? b.status : "hilang"}
                        onChange={(e) => ubah(b.id, { status: e.target.value })}
                        disabled={!b.ditemukan}
                        aria-label={`Status fisik ${b.nomor_inventaris}`}
                      >
                        {STATUS_EKSEMPLAR.map((s) => (
                          <option key={s} value={s}>
                            {LABEL_STATUS[s] ?? s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="input w-auto"
                        value={b.ditemukan ? b.kondisi : "hilang"}
                        onChange={(e) => ubah(b.id, { kondisi: e.target.value })}
                        disabled={!b.ditemukan}
                        aria-label={`Kondisi fisik ${b.nomor_inventaris}`}
                      >
                        {KONDISI_EKSEMPLAR.map((k) => (
                          <option key={k} value={k}>
                            {LABEL_KONDISI[k] ?? k}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        className="input"
                        placeholder="Catatan pemeriksaan…"
                        value={b.keterangan}
                        onChange={(e) => ubah(b.id, { keterangan: e.target.value })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
