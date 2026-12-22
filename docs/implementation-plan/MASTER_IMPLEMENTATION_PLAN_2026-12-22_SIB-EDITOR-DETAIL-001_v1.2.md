# MASTER IMPLEMENTATION PLAN — SIB-EDITOR-DETAIL-001 v1.2 · Fondasi Metadata `arch` v3 (Revisi Pasca Tanggapan Kais di Issue #48)

| Field | Value |
|---|---|
| ID | **SIB-EDITOR-DETAIL-001** |
| Version | **1.2** |
| Date | 2026-12-22 13:05, Asia/Jakarta |
| Author | **Gemini 4 Neon (High)** (`Antigravity`). Eligibility: flagship Gemini 4 reasoning model, memenuhi lantai kapabilitas penulis PLAN di `AGENTS.md` ("GPT-6 Sol… Gemini 4, Claude Opus 5.5…"). Tanpa subagent. |
| Status | **PROPOSED — MENUNGGU PERSETUJUAN FINAL KAIS (DAN KONFIRMASI KONTRAK ALVIN & NAZAR) SEBELUM DIBEKUKAN DAN DIKODING.** Tidak ada kode WP-04A yang ditulis sebelum persetujuan final. |
| Scope | Fondasi data `sibambo-arch-v3` pada `sibambo-editor` (`apps/editor/src/lib/arch/**`, generator validator AJV, unit & golden tests), batas baru yang diturunkan berdasarkan ukur nyata Poin 1 & 3, error `BUDGET_EXCEEDED` terstruktur (termasuk kontrak koordinasi Alvin), migrasi v2 → v3 **Opsi B**, kontrak **tulis & baca** MCP lengkap + kontrak Panel Properti Nazar, serta pemecahan WP-13 menjadi **WP-13A** (dinding berlapis) & **WP-13B** (bukaan detail). |
| Supersedes | [MASTER_IMPLEMENTATION_PLAN_2026-12-22_SIB-EDITOR-DETAIL-001_v1.1.md](MASTER_IMPLEMENTATION_PLAN_2026-12-22_SIB-EDITOR-DETAIL-001_v1.1.md) (v1.1 disimpan utuh sebagai riwayat; seluruh perubahan v1.2 merespons poin 1–5 pada [sibambo-editor#48](https://github.com/KaisAbiyyi/sibambo-editor/issues/48)). |
| Governing Owner Feedback | [sibambo-editor#48](https://github.com/KaisAbiyyi/sibambo-editor/issues/48) (Kais, 2026-12-22): (1) root label disetujui, angka batas diukur pada dokumen v3 asli & diturunkan bila berat, tambah kontrak Alvin untuk `BUDGET_EXCEEDED`; (2) **Opsi B** untuk migrasi v2 → v3 (mengubah kalimat handoff 21 Desember); (3) auto-split ditolak, batas face diukur nyata, component instancing **jangan dikunci sekarang**; (4) 5 op tulis `edit_model` disetujui + wajib tambah **kontrak baca** katalog/lapisan/pemakai & detail penolakan `remove_*`; (5) urutan WP disetujui, **pecah WP-13 menjadi 2 WP (1 PR per WP)**. |
| Inputs & Receipts | EV1–EV3 ([summary v1.0](../../silabs-generator/docs/sibambo-workspace/implementation-summary/IMPLEMENTATION_SUMMARY_2026-12-09_SIB-EDITOR-DETAIL-001_v1.0.md)), plus pengukuran nyata baru: `outputs/editor-detail-evidence/2026-12-22/issue48-p1-real-arch-v3.json` dan `issue48-p3-bake-ceilings.json`. |

**Revision history**
- v1.0 (2026-12-09, Claude Opus 5.5): WP1 pintu 3D tertutup + WP2 probe EV1–EV3; WP3 diblokir menunggu data.
- v1.1 (2026-12-22, Gemini 4 Neon High): usulan pertama fondasi `arch` v3, 5 keputusan untuk Kais.
- **v1.2 (2026-12-22, Gemini 4 Neon High):** revisi menyeluruh sesuai [sibambo-editor#48](https://github.com/KaisAbiyyi/sibambo-editor/issues/48):
  1. Menurunkan batas `MAX_ARCH_BYTES_V3` dari `2 MiB` → **`1 MiB`**, `MAX_LIBRARY_BYTES` dari `512 KiB` → **`256 KiB`**, dan batas single-mesh bake dari 4× (`16384` face) → **2× (`8192` face / `16384` pos / `40000` tri)** berdasarkan bukti ukur nyata Poin 1 & 3; menambahkan kontrak koordinasi `BUDGET_EXCEEDED` pada 3 file Alvin (`model-ops.ts`, `agent-link.ts`, `bomc-authoring.worker.ts`).
  2. Mengunci migrasi v2 → v3 ke **Opsi B** (v2 murni tetap disimpan sebagai v2; upgrade hanya saat edit memakai fitur v3, Undo mengembalikan ke v2) dan mencatat perubahan atas arahan handoff 21 Desember.
  3. Membuka kembali (tidak mengunci) keputusan **component instancing** agar diputuskan berbasis data di PLAN **WP-13B** (karena menyentuh kontrak single-mesh `bakedMeshSha256` di `managed.ts`).
  4. Menambahkan **kontrak BACA lengkap** (`describe_scene` + `describe_element` untuk daftar material & tipe, detail lapisan/komponen, dan elemen pemakainya) serta detail `referencedBy` wajib pada `remove_library_material` & `remove_assembly_type`.
  5. Memecah WP-13 menjadi **WP-13A** (dinding berlapis, 1 PR) dan **WP-13B** (bukaan detail, 1 PR).

---

## Objective and User-Visible Definition of Done

**Intent.** Membangun fondasi data tiga lapis (**katalog material → tipe rakitan → elemen**) di `sibambo-editor` dengan batas yang terukur dan responsif per edit, kompatibilitas penuh v2 (Opsi B), pesan batas terlihat di seluruh jalur arsitektur, serta kontrak tulis & baca lengkap untuk Alvin (MCP) dan Nazar (Panel Properti UI).

**Observable Definition of Done (WP-04A & WP-04B):**
1. Dokumen `sibambo-arch-v2` lama tetap terbuka **editable**, tetap disimpan sebagai v2 bila hanya mengalami edit v2 murni (tetap dapat dibuka & diedit di Editor versi sebelumnya), dan mempertahankan hash golden **G1**, **G4**, dan **G8** identik bit-per-bit di Bun, Node, dan Chromium.
2. Saat edit memakai fitur v3 (katalog material, tipe rakitan, `typeId`/`overrides`, atau jenis elemen baru di WP mendatang), dokumen naik atomik ke `arch.schema = "sibambo-arch-v3"` dengan `library: { materials, types }` disimpan sekali per dokumen; 1× Undo mengembalikan dokumen secara utuh ke `sibambo-arch-v2`.
3. Agent (via MCP `edit_model`, `describe_scene`, `describe_element`) dan manusia (via `inspector.ts` untuk panel properti Nazar) dapat secara setara: membuat/mengubah/menghapus material katalog & tipe rakitan, memasang tipe ke elemen (termasuk `dryRun`), membaca daftar material & tipe, membaca detail lapisan/komponen, dan melihat seluruh elemen yang memakai suatu material atau tipe.
4. `remove_library_material` dan `remove_assembly_type` menolak dengan `INVALID_ELEMENT` bila masih dipakai, dengan respons yang **menyebutkan secara eksplisit** tipe dan/atau elemen pemakainya.
5. Setiap `BUDGET_EXCEEDED` pada `arch/**` selalu membawa `{ limitName, current, max, remediation }` (dan kontrak untuk 3 file Alvin disepakati agar seragam di seluruh sistem).
6. `sibambo-rooms` dan `sibambo-benchmark` membuka file `.bomc` `sibambo-arch-v3` nyata dengan 0 error dan geometri 3D identik.

**Not in this plan:** implementasi geometri dinding berlapis (`WP-13A`), bukaan detail & keputusan component instancing (`WP-13B`), atap/tangga/plafon/elemen luar (`WP-14`), struktur (`WP-15`), perubahan UI Svelte (`WP-19` & Nazar), atau perubahan kode konsumen (`sibambo-rooms`, `sibambo-benchmark`, `bom_engine_plugin`).

---

## Current-State Findings (Diperbarui dengan Pengukuran Nyata Issue #48)

Diperiksa pada `sibambo-editor` `origin/work/se-05/full-sync-20261113` (`75aabff`) dan `sibambo-bomc-builder` (`54f50da`), 2026-12-22:

### 1. Temuan Kode untuk Validasi Poin 1–4 Issue #48
- **`authoring/bomc-authoring.worker.ts::write()`** (dikonfirmasi cocok 100% dengan catatan Kais di Poin 2): mengunci `before = this.document!.snapshot()`, menjalankan `writer.write(...)`, dan melempar `INTERNAL_ERROR` bila `result.revision !== before.revision || this.document!.snapshot().revision !== before.revision`. Karena itu **Opsi B** adalah pilihan yang bersih tanpa menyentuh `write()`.
- **Seluruh lokasi `BUDGET_EXCEEDED` di `apps/editor/src/`** (dikonfirmasi cocok 100% dengan catatan Kais di Poin 1):
  - *Milik Jarwo:* `arch/errors.ts:41`, `arch/bake.ts` (7 titik batas), `arch/patch.ts:109,119,461,470,475`, `arch/plan.ts:545,557`, `arch/read-args.ts:25,60`.
  - *Milik Alvin (wajib kontrak, JANGAN diedit Jarwo):*
    - `apps/editor/src/lib/arch/model-ops.ts:63` (`MAX_REQUEST_BYTES = 256 KiB`), `model-ops.ts:73` (`32 ops per call`)
    - `apps/editor/src/lib/agent/agent-link.ts:94` (`4 MiB` uncompressed uncommitted result)
    - `apps/editor/src/lib/authoring/bomc-authoring.worker.ts:360` (`AGENT_COMPOSITE_EDIT_LIMIT = 20000`)
- **Kontrak single-mesh `managed.ts` & `metadata.ts`** (dikonfirmasi cocok 100% dengan catatan Kais di Poin 3): `ArchEntry.bakedMeshSha256` meng-hash satu mesh per modul (`currentMeshSha256(mesh)`) untuk menentukan `ok` vs `detached`. Karena itu component instancing **tidak dikunci** di v1.2 dan dipindahkan ke PLAN **WP-13B**.
- **Kontrak baca `perception.ts`**: `parseSceneArgs` menerima `['query', 'limit', 'format']`; `parseElementArgs` menerima `['ids', 'detail', 'page', 'pageSize', 'format']` (`ids`: 1..20 string, `pageSize`: 1..400). Memperluas `describe_scene` dengan arg opsional `includeLibrary` dan memperluas `describe_element` dengan ID `library:materials`, `library:types`, `library:material:<id>`, `library:type:<id>` menjaga jumlah 11 tool MCP dan seluruh golden v2 tetap utuh.

### 2. Hasil Pengukuran Nyata — Poin 1 (Dokumen `arch` v3 Asli: 0.42 MiB / 1.03 MiB / 2.34 MiB)
Receipt: `D:\PROJECT\sibambo\outputs\editor-detail-evidence\2026-12-22\issue48-p1-real-arch-v3.json` (Node v25.2.1; menggunakan `manifold-3d` WASM nyata, `Ajv2020` v3 nyata, `validateEditableSubset` pada seluruh mesh modul seperti `authoring/model.ts::validateAuthoringDocument`, `BomcWriter`, dan `readWebBomc`):

| Kasus (`arch` v3 asli) | Modul / Elemen / Total Face Mesh | Ukuran `arch` (`library`) | `validateArchJson` (parse+AJV) | `validateMeshes` (`EditableSubset`) | **`totalValidateDoc`** | **1× Edit Total** (eval+bake+validate) | **Save (`BomcWriter`)** | **Reopen (baca+validate)** | **Ukuran `.bomc`** | **Memori (Heap / RSS)** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `v3-0.5MiB` | 16 / 1,744 / 7,280 | 425.6 KiB (66.2 KiB) | 29.2 ms | 452.8 ms | 482.0 ms | 1,011 ms | 458 ms | 1,160 ms | 111.4 KiB | 63.1 / 231.4 MiB |
| **`v3-1.0MiB`** | **32 / 4,768 / 15,840** | **1,056.7 KiB (104.6 KiB)** | **52.9 ms** | **602.1 ms** | **655.0 ms** | **1,534 ms** | **722 ms** | **1,950 ms** | **228.5 KiB** | **120.3 / 301.0 MiB** |
| `v3-2.0MiB` | 64 / 11,456 / 31,680 | 2,391.7 KiB (154.3 KiB) | 132.2 ms | 1,198.4 ms | **1,330.5 ms** | **2,622 ms** | 1,441 ms | **3,757 ms** | 515.6 KiB | 214.4 / 391.0 MiB |

**Kesimpulan terukur Poin 1:**
- Dugaan linear Kais sangat akurat: pada ~2.3 MiB, `totalValidateDoc` menyentuh **1.33 detik** (edit total **2.62 detik**, buka ulang **3.76 detik**, RSS **391 MiB**). **2 MiB terlalu berat** untuk batas interaktif saat ini.
- Menariknya, **90% waktu `validateAuthoringDocument`** bukan berasal dari JSON/AJV `arch` (yang hanya 53 ms di 1.03 MiB dan 132 ms di 2.34 MiB), melainkan dari `validateEditableSubset` yang memvalidasi ulang seluruh mesh di semua modul pada setiap edit.
- **Keputusan berbasis data:** turunkan `MAX_ARCH_BYTES_V3` dari `2 MiB` → **`1 MiB` (`1_048_576 B`)** dan `MAX_LIBRARY_BYTES` dari `512 KiB` → **`256 KiB` (`262_144 B`)** (cukup untuk 256 material + 256 tipe = 194.9 KiB pada EV5, dengan ~768 KiB tersisa untuk 32–64 modul).

### 3. Hasil Pengukuran Nyata — Poin 3 (Satu Modul di Batas Bake Baru: 63 / 127 / 255 Pintu Profesional EV3)
Receipt: `D:\PROJECT\sibambo\outputs\editor-detail-evidence\2026-12-22\issue48-p3-bake-ceilings.json` (Node v25.2.1; CSG nyata `manifold-3d` membangun 63 / 127 / 255 pintu profesional EV3 [64 face / 100 pos / 180 tri per pintu] + ruang 4 dinding G3, `extractPartTopology`, `faceFromRing`, `validateAuthoringDocument`, `BomcWriter`, `readWebBomc`):

| Batas Uji | Jumlah Pintu Pro | Pos / Face / Segitiga | `eval+topoMs` (CSG) | `faceFromRingMs` | `validateDocMs` | **1× Edit Total** | **Save** | **Reopen** | **Ukuran `.bomc`** | **Memori (Heap / RSS)** | `editable` |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Sekarang (4,096 f) | 63 | 6,316 / 4,042 / 11,372 | 912 ms | 71 ms | 224 ms | **1.21 s** | 313 ms | 561 ms | 89.4 KiB | 62.7 / 144.7 MiB | `true` |
| **2× (8,192 f)** | **127** | **12,716 / 8,138 / 22,892** | **1,377 ms** | **111 ms** | **332 ms** | **1.82 s** | **459 ms** | **932 ms** | **176.5 KiB** | **87.1 / 251.4 MiB** | **`true`** |
| 4× (16,384 f) | 255 | 25,516 / 16,330 / 45,932 | 2,573 ms | 175 ms | 606 ms | **3.35 s** | 757 ms | **1,849 ms** | 351.6 KiB | 122.4 / 331.9 MiB | `true` |

**Kesimpulan terukur Poin 3:**
- Di batas 4× (`16,384` face / 255 pintu pro), **1× edit memakan 3.35 detik** (CSG 2.57 s + validasi 0.61 s), buka ulang **1.85 detik**, dan RSS **332 MiB** — terasa berat untuk sesi edit interaktif.
- Di batas **2× (`8,192` face / `16,384` pos / `40,000` tri / 127 pintu pro)**: **1× edit = 1.82 s**, Save = **459 ms**, Reopen = **932 ms** (< 1 detik!), ukuran file = **176.5 KiB**, Heap = **87.1 MiB**. Untuk satu lantai rumah tinggal dengan 30–60 bukaan detail + dinding berlapis + atap/tangga/plafon, 8,192 face memberi ruang nyaman tanpa membuat edit > 3 detik.
- **Keputusan berbasis data (diusulkan ke Kais):** turunkan kenaikan batas bake di WP-04A dari 4× ke **2× (`16,384` pos / `8,192` face / `40,000` tri)** (bila Kais tetap menginginkan 4× meski ceiling edit 3.35 s, angka 4× juga sudah terukur dan siap di-override). Component instancing **tidak dikunci** di sini dan diputuskan di PLAN **WP-13B**.

---

## Root Cause / Gap

1. Tidak ada katalog material atau tipe rakitan tingkat dokumen (`library`), sehingga spesifikasi bangunan tidak dapat dipakai ulang atau diedit massal.
2. Batas v2 (`512 KiB` arch, `64 KiB` modul, `4,096` face) terlalu sempit untuk rumah detail, dan pesan `BUDGET_EXCEEDED` belum menampilkan nama batas, nilai sekarang, nilai maksimum, dan solusi.
3. `describe_scene` dan `describe_element` belum dapat membaca katalog material/tipe, lapisan rakitan, maupun daftar elemen yang memakai material/tipe tertentu.

---

## Locked Architecture Decisions (Usulan Final v1.2 untuk Persetujuan Kais)

| # | Keputusan | Bukti & Status | Alternatif Ditolak |
|---|---|---|---|
| **D1** | **Penyimpanan `arch` v3:** tetap di root instance label (`modelMetadata(graph).arch`) dengan `schema: "sibambo-arch-v3"` dan tepat 3 key `{ schema, library, modules }`. `WEB_SECTION_TYPES` tidak berubah. | **Disetujui Kais (#48 Poin 1).** EV2 membuktikan Rooms & Benchmark 0 error. | Section BOMC baru. |
| **D2** | **Tiga lapis data:** `library.materials[]` (`ArchLibraryMaterial`), `library.types[]` (`ArchAssemblyType` dengan `layer-set \| constituent-set \| profile-set`), dan `module.elements[]` merujuk `typeId?` + `overrides?`. Setiap angka properti membawa `{ value, unit, source, confidence }`; dilarang mengarang angka SNI. | **Disetujui Kais.** EV5: 128 elemen/mod hanya ~18 KiB. | Duplikasi spesifikasi ke setiap elemen. |
| **D3** | **Batas baru yang diturunkan berbasis ukur nyata Poin 1 & Poin 3:**<br>- `MAX_ARCH_BYTES_V3` = **`1 MiB` (`1_048_576 B`)** *(turun dari 2 MiB; diukur di 1.03 MiB: 655 ms validate, 1.53 s edit, 722 ms save, 1.95 s reopen, 228.5 KiB file, 120 MiB heap)*<br>- `MAX_LIBRARY_BYTES` = **`256 KiB` (`262_144 B`)**; `MAX_LIBRARY_MATERIALS = 256`; `MAX_LIBRARY_TYPES = 256` *(EV5: 256+256 = 194.9 KiB)*<br>- `MAX_MODULE_CANONICAL_BYTES_V3` = **`128 KiB`**; `MAX_ELEMENTS_PER_MODULE` = **`256`**; `MAX_ARCH_MODULES` = **`64`**; `MAX_DOCUMENT_MATERIALS` = **`512`**<br>- Bake single-mesh per modul (naik **2×**, turun dari usulan 4×): `MAX_BAKED_POSITIONS` = **`16384`**, `MAX_BAKED_FACES` = **`8192`**, `MAX_BAKED_TRIANGLES` = **`40000`** *(diukur pada 127 pintu pro EV3: 1.82 s edit, 459 ms save, 932 ms reopen, 176.5 KiB file, 87 MiB heap — dibandingkan 4× yang mencapai 3.35 s edit & 1.85 s reopen)*. | **Berbasis data `issue48-p1-real-arch-v3.json` & `issue48-p3-bake-ceilings.json`.** Menunggu konfirmasi akhir Kais atas angka yang diturunkan. | 2 MiB (`2.62 s` edit, `3.76 s` reopen, `391 MiB` RSS) dan 4× bake (`3.35 s` edit, `332 MiB` RSS). |
| **D4** | **Strategi batas face:** Auto-split modul **DITOLAK** (disetujui Kais #48 Poin 3). Tahap WP-04A memakai kenaikan batas single-mesh 2× terukur (D3). **Component instancing TIDAK dikunci sekarang** — diputuskan berbasis data pada PLAN **WP-13B** karena menyentuh kontrak single-mesh `bakedMeshSha256` di `managed.ts`. | **Sesuai arahan Kais (#48 Poin 3).** | Auto-split modul; mengunci instancing di WP-04A. |
| **D5** | **Migrasi v2 → v3 — Opsi B (mengubah kalimat handoff 21 Desember):**<br>- **Buka (open):** menerima `sibambo-arch-v2` dan `sibambo-arch-v3`; dokumen v2 **tidak** dimigrasi saat dibuka.<br>- **Edit v2 murni & Save BOMC:** dokumen v2 murni **tetap disimpan sebagai `sibambo-arch-v2`** (tetap editable di Editor lama; `bomc-authoring.worker.ts::write()` tidak disentuh; golden G1/G4/G8 byte-identical).<br>- **Edit memakai fitur v3** (op katalog/tipe, `typeId`/`overrides`, atau jenis elemen baru di WP-14/WP-15): migrasi deterministik atomik v2 → v3 di dalam transaksi edit yang sama (`module.materials` dipindah ke `library.materials`, `schemaVersion` → `"3.0.0"`). **1× Undo mengembalikan dokumen utuh ke `sibambo-arch-v2`.**<br>- *Catatan perubahan arahan:* keputusan ini secara eksplisit menggantikan frasa handoff 21 Desember ("migrasi v2 → v3 saat disimpan") sesuai keputusan Kais di [sibambo-editor#48](https://github.com/KaisAbiyyi/sibambo-editor/issues/48) Poin 2. | **Disetujui & dikunci Kais (#48 Poin 2).** | Opsi A (upgrade otomatis saat Save BOMC, membuat file read-only di Editor lama tanpa manfaat dan bentrok dengan snapshot lock di `worker.ts::write()`). |
| **D6** | **Batas terlihat (`BUDGET_EXCEEDED`):** Setiap penolakan batas di `arch/**` wajib membawa `detail: { limitName, current, max, remediation, moduleId?, elementId? }` dan menyalin `remediation` ke `nextAction`. Koordinasi kontrak untuk 3 file Alvin (`model-ops.ts`, `agent-link.ts`, `bomc-authoring.worker.ts`) masuk Contract 6. | **Disetujui Kais (#48 Poin 1).** | Error batas tanpa nilai `current`/`max`/solusi. |
| **D7** | **Resolusi material bertingkat:** `element.overrides.<part>MaterialId` → `library.types[typeId]` → `element.materialId` (v2) → `BUILT_IN_MATERIAL_IDS`. Di-bake dengan ID `${documentId}:material:op:arch-${materialId}`. | Kompatibel penuh dengan `isAuthoredMaterial` & `validateAuthoringDocument`. | Namespace material baru. |
| **D8** | **Provenance spesifikasi wajib:** Setiap angka properti bangunan & `ArchAssemblyType` membawa `source` (non-kosong) dan `confidence ∈ {'verified','medium','proposal'}`. | Mencegah angka SNI karangan. | Angka tanpa sumber. |
| **D9** | **Permukaan MCP Tulis & Baca (tetap 11 tool, tanpa tool top-level baru):**<br>- **Tulis (`edit_model`):** 5 op baru: `set_library_material`, `remove_library_material`, `set_assembly_type`, `remove_assembly_type`, `apply_type` (`dryRun?: boolean`). `remove_*` **wajib menolak** bila masih dipakai dengan daftar pemakai eksplisit (`referencedByTypes`, `referencedByElements`, `totalReferences`, `truncated`).<br>- **Baca (`describe_scene` & `describe_element`):** lihat **Contract 5B** di bawah (daftar material & tipe, detail lapisan/komponen, dan daftar elemen pemakainya). | **Disetujui Kais (#48 Poin 4) dengan kontrak baca ditambahkan.** | Tool top-level baru; menghapus material/tipe yang sedang dipakai; hanya menyediakan op tulis tanpa jalur baca. |
| **D10** | **Kontrak UI Panel Properti untuk Nazar (`arch/inspector.ts`):** Modul murni tanpa WASM/kernel untuk membaca katalog, properti elemen terpilih (dengan asal nilai `override\|type\|element\|builtin`), daftar pemakai, serta membentuk payload `edit_model` yang 100% setara MCP. | **Perlu konfirmasi Nazar (#48 Poin 4).** | Membaca JSON mentah `root.label` di Svelte. |
| **D11** | **Urutan WP (WP-13 dipecah menjadi 2 WP, 1 PR per WP):**<br>1. **WP-19** (Fondasi UI Editor — menunggu PR #46 & #41 merged).<br>2. **WP-04A** (Fondasi `arch` v3 — **boleh sejajar dengan WP-19** setelah PLAN v1.2 disetujui Kais + kontrak disetujui Alvin & Nazar; 1 PR Editor) → **WP-04B** (Panduan `materials.md` + bukti baca Rooms/Benchmark pada `.bomc` v3 nyata).<br>3. **WP-13A** (Dinding berlapis: bata/plester/aci/cat per sisi, sambungan sudut/T, denah, `check_model` — 1 PR tersendiri).<br>4. **WP-13B** (Bukaan detail: kusen berprofil, daun berpanel, kaca bertebal nyata, engsel, handle, jenis buka casement/sliding/jungkit/mati/lipat; 1 perintah ubah kaca 1 jendela atau semua kusen lantai 1 + **keputusan component instancing berbasis data** — 1 PR tersendiri).<br>5. **WP-14** (Atap, skylight/clerestory, tangga, plafon, elemen luar).<br>6. **WP-15** (Struktur: kolom, balok, sloof, ring balk, pondasi dengan `source` & `confidence`). | **Sesuai arahan Kais (#48 Poin 5).** | Menggabungkan dinding berlapis & bukaan detail dalam 1 PR besar. |

---

## Data and Control Flow

```
Open v2 .bomc ─► readWebBomc ─► validateArchMetadata (v2 | v3) ─► stays v2 in memory
  ├── v2-only edit & Save BOMC ─► stays v2 (Opsi B; readable/editable in older Editor; G1/G4/G8 identical)
  └── v3 edit (set_library_material | set_assembly_type | apply_type | typeId/overrides)
        ─► atomic migrateArchV2ToV3 inside edit_model transaction (Undo restores exact v2!)
        ─► validateArchLibrary (<= 256 KiB) + validateArchModuleV3 (<= 128 KiB, <= 256 el)
        ─► evaluateModule (resolves overrides -> type -> element -> built-in)
        ─► bakeModule (<= 16,384 pos / 8,192 faces / 40,000 tris; structured BUDGET_EXCEEDED)
        ─► root.label sibambo-arch-v3 (<= 1 MiB)

Read path (MCP + UI):
  MCP describe_scene(includeLibrary: true) ─► summary counts + library material/type index
  MCP describe_element(['library:materials' | 'library:types' | 'library:material:<id>' | 'library:type:<id>' | '<mod>:<el>'])
      ─► full layers/constituents, source/confidence, resolvedMaterials, usedByTypes, usedByElements (paged)
  UI (Nazar) ─► arch/inspector.ts (pure, main-thread, no WASM) ─► Property Panel & Catalogue Browser
```

---

## Change Surface

### FILES THAT MUST CHANGE (Wilayah Jarwo — WP-04A)
- Baru: `apps/editor/src/lib/arch/library.ts`, `apps/editor/src/lib/arch/inspector.ts`, `apps/editor/src/lib/arch/schemas/arch-library-v3.schema.json`, `apps/editor/src/lib/arch/schemas/arch-module-v3.schema.json`, `arch-library-v3.validator.generated.js`, `arch-module-v3.validator.generated.js`.
- Diubah: `apps/editor/src/lib/arch/{schema,metadata,errors,bake,evaluate,patch,read-args,read-model,perception,plan,findings,checks}.ts`, `apps/editor/src/lib/arch/schemas/edit-model.schema.json` + validatornya, `tooling/testing/generate-arch-validators.ts`.
- Tes baru: `apps/editor/unit/arch/{arch-v3-library,arch-v3-migration,arch-v3-limits,arch-v3-read,inspector}.test.ts`.
- WP-04B (Builder panduan, wilayah Jarwo): `service/guide/addon/materials.md` (baru) + 1 baris di `service/guide/addon/index.md` + update `apps/editor/unit/guide/guide-examples.test.ts`.

### FILES THAT REQUIRE ALVIN CONTRACT (Wilayah Alvin — JANGAN diedit Jarwo!)
- `apps/editor/src/lib/arch/tools.ts` (`runTool`: handle `plan.builders.length === 0` untuk `apply_type { dryRun: true }` tanpa `stageAndCommit`).
- `apps/editor/src/lib/arch/model-ops.ts` (baris 63 & 73: format `BUDGET_EXCEEDED` terstruktur `{ limitName, current, max, remediation }`).
- `apps/editor/src/lib/agent/agent-link.ts` (baris 94: format `BUDGET_EXCEEDED` terstruktur).
- `apps/editor/src/lib/authoring/bomc-authoring.worker.ts` (baris 360: format `BUDGET_EXCEEDED` terstruktur; **TIDAK perlu perubahan di `write()`** karena Opsi B!).
- `sibambo-bomc-builder/service/addon_tools.py` (update deskripsi `TOOLS['edit_model']`, `TOOLS['describe_scene']`, `TOOLS['describe_element']` di WP-04B).

### READ-ONLY / FORBIDDEN
- `packages/bomc-document/**` (DILARANG ubah format biner / `WEB_SECTION_TYPES`).
- `apps/editor/src/lib/arch/schemas/arch-module-v2.schema.json` (DILARANG ubah).
- `apps/editor/unit/arch/golden/g10-cp5-bake-hashes.json`, `g10-export-hashes.json`, dan seluruh golden v2 `t-p*.txt` (G1, G4, G8 & teks v2 **TIDAK BOLEH** berubah).
- `apps/editor/src/routes/+page.svelte`, `apps/editor/src/lib/ui/**` (di luar lingkup WP-04A).
- `sibambo-rooms`, `sibambo-benchmark`, `model-viewer`, `bom_engine_plugin`.

---

## Implementation Contracts

### Contract 1 · `apps/editor/src/lib/arch/library.ts` (Baru, Murni, Tanpa Kernel)
- Konstanta: `MAX_LIBRARY_BYTES = 256 * 1024`, `MAX_LIBRARY_MATERIALS = 256`, `MAX_LIBRARY_TYPES = 256`.
- Tipe: `ConfidenceLevel`, `MeasuredValue`, `ArchLibraryMaterial`, `ArchLayer`, `OpeningConstituents`, `ProfileSpec`, `ArchAssemblyType`, `ArchLibrary`.
- `validateArchLibrary(library)`: validasi AJV + `utf8Bytes(canonicalJson(library)) <= MAX_LIBRARY_BYTES` (lempar `budgetExceeded` terstruktur bila lebih) + unik & terurut ascending code-unit + semua `materialId` dalam `layers`/`constituents`/`profile` tervalidasi ada di `library.materials | BUILT_IN_MATERIAL_IDS`.
- `findMaterialReferences(arch, materialId)` → `{ referencedByTypes: string[], referencedByElements: string[] }` (sorted ascending; format elemen `moduleId:elementId`).
- `findTypeReferences(arch, typeId)` → `{ referencedByElements: string[] }` (sorted ascending).
- `resolveElementMaterial(element, partRole, library, moduleMaterials)` → menerapkan urutan D7.
- `migrateArchV2ToV3(v2)`: fail-closed pada `MATERIAL_COLLISION` antar modul, memindah `module.materials` ke `library.materials` (sorted), mengosongkan `module.materials = []`, menaikkan `module.schemaVersion` ke `'3.0.0'`, mempertahankan `instanceId` & `bakedMeshSha256`.

### Contract 2 · `apps/editor/src/lib/arch/errors.ts` & Seluruh Titik `BUDGET_EXCEEDED` Jarwo
- Tambah `BudgetLimitDetail = { limitName: string; current: number; max: number; remediation: string }` pada `ArchErrorDetail` dan `budgetExceeded(reason, elementId?, limit?)`.
- Helper baru `budgetExceededFailure(limit: BudgetLimitDetail, extra?: Record<string, unknown>): AgentToolFailure` untuk dipakai langsung di `patch.ts`, `plan.ts`, `read-args.ts` (mengembalikan `code: 'BUDGET_EXCEEDED'`, `message: "BUDGET_EXCEEDED <limitName> (<current> > <max>): <remediation>"`, `detail: { ...limit, ...extra }`, `nextAction: limit.remediation`).
- Semua 14 titik `BUDGET_EXCEEDED` milik Jarwo (`bake.ts` ×7, `patch.ts` ×5, `plan.ts` ×2, `read-args.ts` ×2) wajib memakai format terstruktur ini.

### Contract 3 · `apps/editor/src/lib/arch/metadata.ts` & `schema.ts`
- `ARCH_SCHEMA = 'sibambo-arch-v2'` (dipertahankan), `ARCH_SCHEMA_V3 = 'sibambo-arch-v3'`, `MAX_ARCH_BYTES = 512 * 1024` (v2), `MAX_ARCH_BYTES_V3 = 1024 * 1024` (1 MiB, v3), `MAX_MODULE_CANONICAL_BYTES = 64 * 1024` (v2), `MAX_MODULE_CANONICAL_BYTES_V3 = 128 * 1024` (v3).
- `validateArchMetadata(value, graph)` menerima v2 (`exactKeys 'modules,schema'`, `512 KiB`) **ATAU** v3 (`exactKeys 'library,modules,schema'`, `1 MiB`, validasi `library` + lintas-referensi `typeId`/`materialId`).

### Contract 4 · `apps/editor/src/lib/arch/bake.ts` & `evaluate.ts`
- `bake.ts`: `MAX_BAKED_POSITIONS = 16384`, `MAX_BAKED_FACES = 8192`, `MAX_BAKED_TRIANGLES = 40000` (naik 2× berbasis bukti `issue48-p3-bake-ceilings.json`).
- Semua `budgetExceeded` di `bake.ts` mengisi `{ limitName, current, max, remediation }`.
- Jalur v2 murni tetap menulis `sibambo-arch-v2` (G1/G4/G8 byte-identical); jalur v3 menulis `sibambo-arch-v3` (batas `1 MiB`).
- `evaluate.ts`: menerima `library?: ArchLibrary` di `EvaluateOptions`, memasukkan `libraryHash` ke cache key, meresolusi material melalui `resolveElementMaterial`.

### Contract 5A · `apps/editor/src/lib/arch/patch.ts` (Kontrak TULIS MCP — `edit_model`)
- 5 op baru:
  1. `set_library_material { op, material }`: upsert ke `library.materials` (sorted); re-bake seluruh modul berstatus `ok` yang elemen/tipenya merujuk `materialId`; bila ada modul `detached` yang merujuknya → tolak `MODULE_DETACHED`.
  2. `remove_library_material { op, materialId }`: tolak `INVALID_ELEMENT` bila `materialId` berawalan `sib-`, atau bila `findMaterialReferences` tidak kosong — wajib mengembalikan:
     ```ts
     detail: {
       materialId,
       referencedByTypes: refs.referencedByTypes.slice(0, 25),
       referencedByElements: refs.referencedByElements.slice(0, 25),
       totalReferences: refs.referencedByTypes.length + refs.referencedByElements.length,
       truncated: refs.referencedByTypes.length > 25 || refs.referencedByElements.length > 25,
       pointer
     }
     ```
     dengan `message` menyebut minimal 3 pemakai pertama.
  3. `set_assembly_type { op, assemblyType }`: validasi seluruh `materialId` di dalam `layers`/`constituents`/`profile` ada di `library.materials | BUILT_IN_MATERIAL_IDS`; upsert ke `library.types` (sorted); re-bake seluruh modul berstatus `ok` yang punya elemen dengan `typeId` ini; tolak `MODULE_DETACHED` bila dipakai modul detached.
  4. `remove_assembly_type { op, typeId }`: tolak `INVALID_ELEMENT` bila `findTypeReferences` tidak kosong — wajib mengembalikan `detail: { typeId, referencedByElements: refs.referencedByElements.slice(0, 25), totalReferences, truncated, pointer }` dan `message` menyebut pemakai pertamanya.
  5. `apply_type { op, typeId, target: { moduleId?, elementIds?, kind? }, syncThickness?: boolean, dryRun?: boolean }`: validasi `typeId` ada dan `elementKind` cocok dengan target; bila `dryRun: true` (wajib menjadi satu-satunya op di `changes`, selain itu `INVALID_REQUEST`), kembalikan `{ builders: [], receipt: () => ({ dryRun: true, typeId, affectedElements: [{ moduleId, elementId, previousTypeId, nextTypeId }] }) }`.
- **Migrasi Opsi B di `patch.ts`:** jika dokumen awal v2 dan panggilan memuat minimal 1 op v3 atau menyetel `typeId`/`overrides`, jalankan `migrateArchV2ToV3` pada awal transaksi (1× Undo mengembalikan dokumen utuh ke v2). Jika panggilan hanya memakai op v2 pada dokumen v2, dokumen tetap v2.

### Contract 5B · `apps/editor/src/lib/arch/read-model.ts`, `perception.ts`, `findings.ts`, `checks.ts` (Kontrak BACA MCP — Ditambahkan Sesuai #48 Poin 4)
1. **`ReadScene` (`read-model.ts`):** menambah `archSchema: 'none' | 'sibambo-arch-v2' | 'sibambo-arch-v3'` dan `library: ArchLibrary | null` (dari `modelMetadata(graph).arch`).
2. **`describe_scene` (`perception.ts`):**
   - `parseSceneArgs`: menambah arg opsional `includeLibrary?: boolean` (default `false`).
   - Pada dokumen v2 atau bila `includeLibrary === false`: output teks dan JSON **tetap identik dengan golden v2 yang ada** (hanya pada dokumen v3 ditambahkan ringkasan 1 baris `Library: M materials · T types` dan key JSON `library: { materialCount, typeCount }`).
   - Bila `includeLibrary === true`: menyertakan daftar terurut `materials: [{ materialId, name, category, rgba, opacity, usedByTypes, usedByElementCount }]` dan `types: [{ typeId, name, elementKind, setKind, totalThicknessM, source, confidence, usedByElementCount }]` (terkena filter `query` & batas `limit` yang sama).
3. **`describe_element` (`perception.ts`):**
   - **ID baru untuk baca katalog & pemakainya (memakai `ids`, `page`, `pageSize`, `format` yang sudah ada — tanpa tool baru):**
     - `library:materials` → daftar terpaginasi seluruh `library.materials` beserta `usedByTypes[]` & `usedByElementCount`.
     - `library:types` → daftar terpaginasi seluruh `library.types` beserta `elementKind`, `setKind`, `totalThicknessM`, `source`, `confidence`, `usedByElementCount`.
     - `library:material:<materialId>` → detail lengkap 1 material (termasuk `physical` / `MeasuredValue` dengan `source` & `confidence`, `notes`) + daftar terpaginasi `usedByTypes[]` dan `usedByElements[]` (`moduleId:elementId`).
     - `library:type:<typeId>` → detail lengkap 1 tipe rakitan (seluruh `layers[]` dengan `role`, `materialId`, `materialName`, `thicknessM`, ATAU `constituents` / `profile`, plus `source`, `confidence`, `notes`) + daftar terpaginasi `usedByElements[]` (`moduleId:elementId`).
   - **Elemen `<moduleId>:<elementId>` pada dokumen v3:** `elementSummary(...)` menambahkan `typeId`, `typeName`, `assemblyType` (ringkasan `setKind`, `layers`/`constituents`, `source`, `confidence`), `resolvedMaterials` (tiap role → `{ materialId, name, rgba, origin }`), dan `overrides`. (Pada dokumen v2, bentuk output `elementSummary` tidak berubah sama sekali.)
4. **`check_model` & `findings.ts`:** menambah 3 aturan v3:
   - `TYPE_THICKNESS_MISMATCH` (`WARNING`): total ketebalan `layers` pada tipe dinding ≠ `wall.thickness` (selisih > 1 mm), disertai `fix: { thickness: totalLayerThickness }`.
   - `ORPHAN_TYPE_REF` (`ERROR`): elemen merujuk `typeId` yang hilang.
   - `TYPE_PROPOSAL_UNVERIFIED` (`INFO`): elemen memakai tipe ber-`confidence: 'proposal'` (transparansi bagi owner/arsitek).

### Contract 6 · Kontrak untuk Alvin (MCP, Worker & `BUDGET_EXCEEDED` — Perlu Persetujuan Alvin)
Jarwo **tidak** menyentuh file milik Alvin. Kontrak yang diajukan ke Alvin:
1. **`apps/editor/src/lib/arch/tools.ts::runTool` (baris 143–160):** bila `planEditModel` mengembalikan `plan.builders.length === 0` (dari `apply_type { dryRun: true }`), kembalikan `{ kind: 'result', toolResult: { ok: true, result: plan.receipt({ changed: false, entityIds: [], revision: ctx.revision }) } }` tanpa memanggil `stageAndCommit`.
2. **Penyeragaman format `BUDGET_EXCEEDED` (Poin 1 Issue #48):** gunakan helper `budgetExceededFailure` (diekspor dari `apps/editor/src/lib/arch/errors.ts`) atau struktur detail identik `{ limitName, current, max, remediation }` pada 4 titik milik Alvin:
   - `apps/editor/src/lib/arch/model-ops.ts:63` → `limitName: 'MODEL_OPS_REQUEST_BYTES'`, `current: bytes`, `max: 262144`, `remediation: 'Split model_ops into smaller calls under 256 KiB.'`
   - `apps/editor/src/lib/arch/model-ops.ts:73` → `limitName: 'MODEL_OPS_PER_CALL'`, `current: ops.length`, `max: 32`, `remediation: 'Send at most 32 operations per model_ops call.'`
   - `apps/editor/src/lib/agent/agent-link.ts:94` → `limitName: 'TOOL_RESULT_BYTES'`, `current: resultBytes`, `max: 4194304`, `remediation: 'Ask for fewer ids, a smaller pageSize, or a smaller limit.'`
   - `apps/editor/src/lib/authoring/bomc-authoring.worker.ts:360` → `limitName: 'AGENT_COMPOSITE_EDIT_LIMIT'`, `current: Math.max(forward.length, inverse.length)`, `max: 20000`, `remediation: 'Split the batch into smaller edit_model/model_ops calls.'`
3. **`sibambo-bomc-builder/service/addon_tools.py` (WP-04B):** perbarui teks deskripsi `TOOLS['edit_model']`, `TOOLS['describe_scene']`, dan `TOOLS['describe_element']` agar menyebut `library`, `typeId`, `apply_type`, `includeLibrary`, dan `library:materials`/`library:types`/`library:type:<id>`.
4. **`bomc-authoring.worker.ts::write()`:** **TIDAK ada perubahan** (Opsi B).

### Contract 7 · Kontrak untuk Nazar (`apps/editor/src/lib/arch/inspector.ts` — Perlu Persetujuan Nazar)
Modul murni tanpa WASM/kernel di main thread, mengekspor:
- `inspectArchLibrary(graph)` → `{ schemaMode: 'none' | 'v2' | 'v3', materials: InspectedMaterial[], types: InspectedAssemblyType[] }` (setiap item menyertakan `usedByTypes[]`, `usedByElements[]`, `layers[]`/`constituents`, `source`, `confidence`).
- `inspectElementProperties(graph, moduleId, elementId)` → `InspectedElementProperties | null` (`typeId`, `typeName`, `assemblyType`, `resolvedMaterials` dengan `origin: 'override'|'type'|'element'|'builtin'`, `overrides`, `dimensions`, `findings`).
- `buildAssignTypeChanges(moduleId, elementIds, typeId)` / `buildSetMaterialChanges(material)` / `buildSetAssemblyTypeChanges(assemblyType)` / `buildRemoveMaterialChanges(materialId)` / `buildRemoveAssemblyTypeChanges(typeId)` → mengembalikan `EditChange[]` siap kirim ke `edit_model` (paritas 100% UI ↔ MCP).

---

## Invariants

1. **Opsi B / Kompatibilitas v2 murni:** Dokumen `sibambo-arch-v2` tetap terbuka editable, tetap disimpan sebagai `sibambo-arch-v2` selama tidak ada fitur v3 dipakai, dan edit v3 pertama dapat di-Undo atomik kembali ke `sibambo-arch-v2`.
2. **Golden determinism:** Hash SHA-256 **G1, G4, dan G8** pada `g10-cp5-bake-hashes.json` & `g10-export-hashes.json`, serta golden teks v2 `t-p*.txt`, tetap **identik bit-per-bit** di Bun, Node, dan Chromium.
3. **Kompatibilitas konsumen lama:** File `.bomc` `sibambo-arch-v3` dibuka dengan 0 error dan render identik di `sibambo-rooms` & `sibambo-benchmark`; `WEB_SECTION_TYPES` tetap utuh.
4. **Batas terlihat di seluruh `arch/**`:** Setiap `BUDGET_EXCEEDED` membawa `{ limitName, current, max, remediation }` dengan `current > max`; tidak ada pemotongan diam-diam.
5. **Integritas referensi katalog:** Tidak ada `remove_library_material` atau `remove_assembly_type` yang berhasil bila masih dirujuk; penolakan selalu menyebut daftar pemakainya.
6. **Provenance wajib:** Semua `ArchAssemblyType` dan `MeasuredValue` wajib membawa `source` non-kosong dan `confidence`.
7. **Paritas UI ↔ MCP:** `inspector.ts` tidak pernah mengimpor `kernel.ts`/WASM dan selalu menghasilkan payload `edit_model` kanonik.

---

## Edge Cases and Failure Semantics

| Edge Case | Perilaku Wajib |
|---|---|
| Buka & Save dokumen v2 murni tanpa edit v3 | Tetap `sibambo-arch-v2` (Opsi B), dapat dibuka & diedit di Editor lama. |
| Edit v3 pertama pada dokumen v2 lalu tekan Undo | Dokumen kembali utuh ke `sibambo-arch-v2` (`module.materials` pulih, `library` hilang, `schemaVersion: '2.0.0'`). |
| Migrasi v2 → v3 pada dokumen dengan 2 modul punya `materialId` sama tapi RGBA berbeda | Fail-closed `INVALID_GEOMETRY` (`MATERIAL_COLLISION`), menyebut kedua `moduleId`, 0 mutasi. |
| `remove_library_material` / `remove_assembly_type` saat masih dipakai | Tolak `INVALID_ELEMENT` dengan `detail.{referencedByTypes, referencedByElements, totalReferences, truncated}` dan nama pemakai di `message`. |
| `describe_element(['library:type:tidak-ada'])` | Mengembalikan entry `{ id, found: false }` / `NOT_FOUND` sesuai pola `describe_element` yang ada. |
| `set_assembly_type` menyentuh modul yang berstatus `detached` | Tolak `MODULE_DETACHED` (menyebut `moduleId`), tidak menimpa edit manual owner. |
| `apply_type { dryRun: true }` digabung op tulis lain | Tolak `INVALID_REQUEST`. |
| Batas `1 MiB` arch / `256 KiB` library / `8,192` face terlampaui | Tolak `BUDGET_EXCEEDED` terstruktur `{ limitName, current, max, remediation }`, 0 mutasi. |

---

## Work Packages (Diperbarui Sesuai #48 Poin 5 — 1 PR per WP)

| WP | Judul | Ketergantungan | PR | Status Saat Ini |
|---|---|---|---|---|
| **WP-19** | Fondasi UI Editor (`+page.svelte` → 6 komponen + command registry) | PR #46 & PR #41 merged | 1 PR Editor | Menunggu PR #46 & #41 merged (PLAN siap: `SIB-EDITOR-UI-WP19 v1.0`). |
| **WP-04A** | Fondasi `arch` v3 (katalog, tipe, batas terukur 1 MiB / 8,192 face, Opsi B, tulis+baca MCP, `inspector.ts`, `BUDGET_EXCEEDED` terstruktur) | **PLAN v1.2 disetujui Kais + kontrak disetujui Alvin & Nazar** (boleh sejajar WP-19) | 1 PR Editor | **DIBLOKIR — belum disetujui Kais.** |
| **WP-04B** | Panduan Builder `materials.md` + update deskripsi `addon_tools.py` (Alvin) + bukti Rooms/Benchmark pada `.bomc` v3 nyata | WP-04A merged | 1 PR Builder + 1 PR Editor guide test | Belum mulai. |
| **WP-13A** | **Dinding berlapis** (bata, plester, aci, cat per sisi; sambungan corner/T tanpa celah; denah 2D; `check_model`; panduan `walls.md`) | WP-04A merged + sub-PLAN WP-13A disetujui Kais | **1 PR tersendiri** | Belum mulai. |
| **WP-13B** | **Bukaan detail** (kusen berprofil, daun berpanel, kaca bertebal nyata, engsel, handle, casement/sliding/jungkit/mati/lipat; 1 perintah ubah kaca 1 jendela atau semua kusen lantai 1; **keputusan component instancing berbasis data**; panduan `openings.md`) | WP-13A merged + sub-PLAN WP-13B disetujui Kais | **1 PR tersendiri** | Belum mulai. |
| **WP-14** | Atap (pelana/perisai/miring + overstek/lisplang/talang), skylight/clerestory, tangga (+ bordes/railing), plafon (+ drop ceiling), elemen luar (kanopi/pagar/gerbang/planter) | WP-13B merged + sub-PLAN WP-14 disetujui Kais | 1+ PR (dapat dipecah per kelompok elemen di sub-PLAN) | Belum mulai. |
| **WP-15** | Struktur (kolom, balok, sloof, ring balk, pondasi — atribut usulan dengan `source` & `confidence`, tanpa angka SNI karangan) | WP-14 merged + sub-PLAN WP-15 disetujui Kais | 1 PR | Belum mulai. |

---

## Test and Verification Contract (WP-04A & WP-04B)

| ID | Kategori | File Tes | Input / Aksi | Hasil Diharapkan | Negative Assertion |
|---|---|---|---|---|---|
| **V1** | STATIC | `bun tooling/testing/generate-arch-validators.ts --check` + `bun run check` | Semua schema v2 & v3 | 0 error, 0 warning, SHA-256 cocok | Tanpa `eval`/`new Function` |
| **V2** | UNIT | `unit/arch/arch-v3-library.test.ts` | CRUD material + tipe (`layer-set`, `constituent-set`), `apply_type` (normal & `dryRun`), ubah tipe serentak, Undo | Semua elemen sinkron; `dryRun` tidak naikkan revision; Undo mengembalikan byte-identical | `remove_library_material` & `remove_assembly_type` yang masih dipakai gagal `INVALID_ELEMENT` dengan `referencedBy*` terisi; angka tanpa `source` ditolak |
| **V3** | UNIT | `unit/arch/arch-v3-migration.test.ts` | Buka v2 (G1, G4, G8) → edit v2 + Save+Reopen → edit v3 → Undo → edit v3 + Save+Reopen | Edit v2 & Save tetap `sibambo-arch-v2` (Opsi B); edit v3 naik ke v3; Undo kembali utuh ke v2; Save+Reopen v3 identik | Konflik material lintas modul gagal `MATERIAL_COLLISION` tanpa mutasi |
| **V4** | UNIT | `unit/arch/arch-v3-read.test.ts` | `describe_scene(includeLibrary: true)`, `describe_element(['library:materials', 'library:types', 'library:material:<id>', 'library:type:<id>', '<mod>:<el>'])` | Daftar material/tipe, detail lapisan/komponen, `source`/`confidence`, `resolvedMaterials`, dan `usedByElements` akurat & terpaginasi | `describe_scene` / `describe_element` pada dokumen v2 tetap identik dengan golden `t-p*.txt` |
| **V5** | UNIT | `unit/arch/arch-v3-limits.test.ts` | Picu setiap batas Jarwo (`1 MiB` arch, `256 KiB` library, `128 KiB` mod, `256` el, `8,192` face, `16,384` pos, `40,000` tri, `plan.ts`, `read-args.ts`) | Semua mengembalikan `BUDGET_EXCEEDED` dengan `{ limitName, current, max, remediation }` dan `current > max` | 0 penolakan batas tanpa 4 field wajib |
| **V6** | UNIT | `unit/arch/bake-managed-cp5.test.ts`, `golden-cp4.test.ts`, `perception-cp8.test.ts` (tidak diubah) | G1, G4, G8 di Bun & Node | 100% lulus, hash G1/G4/G8 identik, Bun = Node | Perubahan 1 bit pun = FAIL |
| **V7** | UNIT | `unit/arch/inspector.test.ts` | `inspectArchLibrary`, `inspectElementProperties`, `build*Changes` | Origin & daftar pemakai akurat; `changes` lulus `planEditModel` | `inspector.ts` bebas impor `kernel.ts`/WASM |
| **V8** | INTEGRATION | Uji baca `.bomc` v3 nyata di `sibambo-rooms` & `sibambo-benchmark` (WP-04B) | Ekspor `.bomc` v3 nyata | Kedua konsumen membuka & merender dengan 0 error | 0 perubahan di repo konsumen |

---

## Expected Final Diff (WP-04A)

- Hanya di wilayah Jarwo (`apps/editor/src/lib/arch/**` kecuali `tools.ts` & `model-ops.ts`, `tooling/testing/generate-arch-validators.ts`, dan `apps/editor/unit/arch/**`).
- Scope drift: perubahan pada `packages/bomc-document/**`, `apps/editor/src/lib/authoring/**`, `apps/editor/src/lib/agent/**`, `apps/editor/src/routes/+page.svelte`, `arch-module-v2.schema.json`, atau file golden `g10-*` / `t-p*.txt`.

---

## Checkpoints

- **CP1 (Schema & Library):** `library.ts`, schema v3 + validators, `metadata.ts`, `errors.ts` → V1 & seluruh tes v2 hijau.
- **CP2 (Evaluate, Bake, Patch, Opsi B Migration):** `evaluate.ts`, `bake.ts`, `patch.ts` → V2, V3, V5, V6 hijau (G1/G4/G8 identik Bun=Node).
- **CP3 (Read Contract, Checks & Inspector):** `read-model.ts`, `perception.ts`, `findings.ts`, `checks.ts`, `inspector.ts` → V4, V7 hijau; full `bun test unit --timeout 30000` & `bun run check` 0 error.
- **CP4 (WP-04B Consumer & Guide):** V8 (Rooms & Benchmark buka `.bomc` v3 nyata) + `guide-examples.test.ts` hijau dengan `materials.md`.

---

## Stop Conditions

- **S1:** Hash golden G1/G4/G8 atau teks golden v2 berubah → **STOP**.
- **S2:** Dokumen v2 lama gagal dibuka, gagal disimpan tetap sebagai v2 (Opsi B), atau gagal kembali ke v2 setelah Undo → **STOP**.
- **S3:** `sibambo-rooms` atau `sibambo-benchmark` gagal membuka `.bomc` v3 nyata → **STOP**.
- **S4:** Kebutuhan tak terduga menyentuh file Alvin/Nazar di luar Contract 6/7 → **STOP**, tulis kontrak, jangan edit sendiri.
- **S5:** Branch `work/se-05/full-sync-20261113` bergerak konflik pada `arch/**` → **STOP**, laporkan.

---

## Manual Gates

| ID | Pemilik | Langkah | Harapan |
|---|---|---|---|
| **M-V3-1** | Kais | Buka `.bomc` v2 lama → Save tanpa edit v3 → pastikan masih v2 & editable di Editor lama. Lalu edit 1 material/tipe v3 → Undo (kembali v2) → Redo → Save v3 → buka di Editor, Rooms, Benchmark. | v2 tetap v2; Undo kembali v2; v3 terbuka & render identik di Editor, Rooms, dan Benchmark. |
| **M-V3-2** | Kais | Uji perilaku agent nyata (model pilihan Kais) membaca katalog (`describe_scene`/`describe_element`), mengubah 1 tipe rakitan, lalu verifikasi Undo. | Agent dapat membaca daftar material/tipe/lapisan/pemakai dan mengubah serentak dengan 1 perintah. |
| **M-V3-3** | Alvin & Nazar | Konfirmasi tanda tangan **Contract 6** (Alvin: `tools.ts` `dryRun` + 4 titik `BUDGET_EXCEEDED` + deskripsi `addon_tools.py`) dan **Contract 7** (Nazar: `inspector.ts` untuk Panel Properti). | Disetujui kedua pemilik sebelum WP-04A dibekukan. |

---

## Executor Completion Report Requirements

Tutup WP-04A/WP-04B dengan `IMPLEMENTATION_SUMMARY_YYYY-MM-DD_SIB-EDITOR-DETAIL-001_v2.0.md` memuat: daftar file berubah + SHA commit + PR link (jangan merge sendiri), penyimpangan material (bila ada), hasil semua tes V1–V8 (tanpa LLM test), perbandingan diff aktual vs Expected Final Diff, klaim belum terverifikasi, dan **User Test Card**.

---

## Final Quality Gate for the Planner

### Adversarial Self-Review (v1.2)
1. *Apakah 1 MiB / 8,192 face cukup cepat di setiap edit?* → Ya, terukur nyata (`issue48-p1-real-arch-v3.json`: 655 ms validate / 1.53 s edit / 120 MiB heap di 1.03 MiB; `issue48-p3-bake-ceilings.json`: 1.82 s edit / 932 ms reopen / 87 MiB heap di 127 pintu pro = 8,138 face), turun signifikan dari 2 MiB (`2.62 s` edit, `3.76 s` reopen) dan 4× (`3.35 s` edit).
2. *Apakah Opsi B benar-benar nol perubahan pada `bomc-authoring.worker.ts::write()`?* → Ya, dikonfirmasi langsung pada `write()` di `75aabff`.
3. *Apakah kontrak baca MCP menutup seluruh permintaan Kais (daftar material/tipe, detail lapisan, elemen pemakainya) tanpa menambah tool baru dan tanpa merusak golden v2?* → Ya, lewat `describe_scene(includeLibrary: true)` + `describe_element(['library:materials' | 'library:types' | 'library:material:<id>' | 'library:type:<id>' | '<mod>:<el>'])`, dengan output v2 dibiarkan byte-identical.
4. *Apakah instancing tidak sengaja terkunci di WP-04A?* → Ya, D4 secara eksplisit memindahkan keputusan instancing (dan dampak hash `bakedMeshSha256` di `managed.ts`) ke PLAN **WP-13B**.
5. *Apakah WP-13 sudah dipecah menjadi 1 PR dinding berlapis + 1 PR bukaan detail?* → Ya (`WP-13A` dan `WP-13B`).

### Klasifikasi Delegasi
- **WP-04A & WP-04B:** siap menjadi **FROZEN — SAFE FOR LOWER-CAPABILITY EXECUTION** begitu Kais menyetujui angka batas yang diturunkan (1 MiB arch / 256 KiB library / 8,192 face) dan Alvin/Nazar mengonfirmasi Contract 6 & 7.
- **WP-13A, WP-13B, WP-14, WP-15:** membutuhkan sub-PLAN masing-masing setelah WP-04A merged.
