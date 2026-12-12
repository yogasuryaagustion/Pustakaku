// URL netral untuk penjadwal akademik.
//
// Handler sama dengan /api/integrasi/oncard/sync (termasuk dukungan Bearer
// AKADEMIK_SYNC_TOKEN), tetapi namanya tidak menyebut vendor supaya cron tidak
// perlu diubah saat penyedia diganti (AKADEMIK_PENYEDIA=oncard|http).

export { GET, POST } from "../../oncard/sync/route";
