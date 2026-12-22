# MASTER IMPLEMENTATION PLAN — SIB-EDITOR-DETAIL-001 v1.1 · Fondasi Metadata `arch` v3 (Katalog Material, Tipe Rakitan, Batas Terukur, dan Kontrak Lintas-Tim)

| Field | Value |
|---|---|
| ID | **SIB-EDITOR-DETAIL-001** |
| Version | **1.1** |
| Date | 2026-12-22 11:25, Asia/Jakarta |
| Author | **Gemini 4 Neon (High)** (`Antigravity`). Eligibility: flagship Gemini 4 reasoning model, memenuhi lantai kapabilitas penulis PLAN di `AGENTS.md` ("GPT-6 Sol… Gemini 4, Claude Opus 5.5…"). Tanpa subagent. |
| Status | **PROPOSED — MENUNGGU PERSETUJUAN OWNER (KAIS) SEBELUM DIBEKUKAN DAN DIKODING.** Setelah disetujui Kais, status WP-04A/WP-04B menjadi **FROZEN — SAFE FOR LOWER-CAPABILITY EXECUTION**; WP-13…WP-15 tetap memiliki sub-PLAN/kontrak elemen masing-masing setelah fondasi v3 merged. |
| Scope | Fondasi data `sibambo-arch-v3` pada `sibambo-editor` (`apps/editor/src/lib/arch/**`, generator validator AJV, unit & golden tests), batas terukur & terlihat (`BUDGET_EXCEEDED` terstruktur), migrasi v2 → v3 saat simpan/edit v3, kontrak antarmuka untuk Alvin (MCP/Builder) dan Nazar (Panel Properti UI), serta urutan roadmap WP-13…WP-15. |
| Supersedes | [MASTER_IMPLEMENTATION_PLAN_2026-12-09_SIB-EDITOR-DETAIL-001_v1.0.md](../../silabs-generator/docs/sibambo-workspace/implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-12-09_SIB-EDITOR-DETAIL-001_v1.0.md) (WP1 & WP2 v1.0 sudah selesai dan merged via Editor PR #42 & Builder PR #102; dokumen ini membuka blokir WP3/WP-04 dari v1.0). |
| Inputs | [IMPLEMENTATION_SUMMARY_2026-12-09_SIB-EDITOR-DETAIL-001_v1.0.md](../../silabs-generator/docs/sibambo-workspace/implementation-summary/IMPLEMENTATION_SUMMARY_2026-12-09_SIB-EDITOR-DETAIL-001_v1.0.md) (EV1–EV3), [HANDOFF_PROMPT_2026-12-21_SIB-EDITOR-DETAIL-001-JARWO_v1.0.md](../../silabs-generator/docs/sibambo-workspace/implementation-plan/HANDOFF_PROMPT_2026-12-21_SIB-EDITOR-DETAIL-001-JARWO_v1.0.md), [Riset Fondasi Data v1.0](../../silabs-generator/docs/sibambo-workspace/research/SIB-EDITOR-DETAIL-001_RISET_FONDASI_DATA_2026-12-09_v1.0.md), serta receipt benchmark baru `outputs/editor-detail-evidence/2026-12-22/ev4-face-vs-instancing.json` dan `ev5-v3-metadata-sizing.json`. |

**Revision history**
- v1.0 (2026-12-09, Claude Opus 5.5): WP1 pintu 3D tertutup + WP2 probe bukti EV1–EV3; WP3 diblokir menunggu data.
- v1.1 (2026-12-22, Gemini 4 Neon High): membekukan (usulan) skema 3-lapis `sibambo-arch-v3`, tempat penyimpanan, batas baru berbasis data EV1–EV5, strategi keluar dari batas face (naikkan batas 4× + component instancing tahap 2), aturan migrasi v2 → v3, serta kontrak eksplisit untuk Alvin dan Nazar.

---

## Objective and User-Visible Definition of Done

**Intent.** Membangun fondasi data tiga lapis (**katalog material → tipe rakitan → elemen**) pada dokumen `.bomc` Editor agar arsitek dan agent MCP dapat mendefinisikan, membaca, dan mengubah spesifikasi bangunan sedetail LOD 300/350 secara setara, tanpa membuang detail secara diam-diam, tanpa merusak dokumen v2 lama, dan tanpa memutus kompatibilitas konsumen lama (`sibambo-rooms`, `sibambo-benchmark`).

**Observable Definition of Done (WP-04A & WP-04B):**
1. Dokumen baru atau dokumen yang diedit memakai fitur katalog/tipe tersimpan sebagai `arch.schema = "sibambo-arch-v3"` dengan `library: { materials, types }` sekali per dokumen; elemen cukup merujuk `typeId` (plus pengecualian opsional per elemen).
2. Dokumen `sibambo-arch-v2` lama tetap terbuka **editable** tanpa auto-migrasi paksa saat dibuka, tetap mempertahankan hash golden **G1**, **G4**, dan **G8** identik bit-per-bit di Bun, Node, dan Chromium. Migrasi v2 → v3 terjadi deterministik saat disimpan dalam format v3 atau saat operasi katalog/tipe dijalankan.
3. Mengganti satu definisi material atau tipe rakitan (mis. mengubah ketebalan plester atau warna kusen di tipe `T-KUSEN-AL4`) secara atomik memperbarui semua elemen/modul yang merujuknya dalam satu commit + satu entry Undo.
4. Setiap penolakan batas (`BUDGET_EXCEEDED`) selalu menyebut **nama batas (`limitName`), nilai sekarang (`current`), nilai maksimum (`max`), dan jalan keluar (`remediation`)** — tidak ada detail yang dipotong diam-diam.
5. `sibambo-rooms` dan `sibambo-benchmark` tetap membuka file `.bomc` `sibambo-arch-v3` dan merender geometri 3D identik tanpa error.
6. Kontrak fungsi untuk Alvin (MCP tools/ops) dan Nazar (selector data panel properti UI) tersedia dan teruji secara otomatis.

**Not in this plan (dikontrak di WP berikutnya setelah v1.1 disetujui & fondasi merged):**
- Geometri detail dinding multi-lapis dan profil kusen/panel/handle 3D (`WP-13`),
- Jenis elemen baru: atap miring/pelana/perisai, tangga, plafon drop ceiling, skylight/clerestory, kanopi, pagar, gerbang, planter (`WP-14`),
- Elemen struktur: kolom, balok, sloof, ring balk, pondasi (`WP-15`),
- Perubahan UI Svelte Editor (`WP-19` & Nazar setelah `WP-19` merged),
- Perubahan kode konsumen (`sibambo-rooms`, `sibambo-benchmark`, `bom_engine_plugin`).

---

## Current-State Findings

Diperiksa langsung pada 2026-12-22 terhadap `sibambo-editor` `origin/work/se-05/full-sync-20261113` (`75aabff`, sudah mencakup PR #42) dan `sibambo-bomc-builder` `origin/work/se-05/full-sync-20261113` (`54f50da`, sudah mencakup PR #102):

1. **Root metadata & validasi**
   - `apps/editor/src/lib/authoring/model.ts::modelMetadata(graph)` (baris 60–82) mem-parse `rootInstance.label` sebagai JSON `sibambo-editor-model-v1` dan mendelegasikan seluruh validasi field `metadata.arch` ke `validateArchMetadata(metadata.arch, graph)` di `apps/editor/src/lib/arch/metadata.ts`. `model.ts` **tidak** memeriksa versi `arch.schema` atau batas byte `arch`.
   - `apps/editor/src/lib/authoring/model.ts::validateAuthoringDocument(graph)` (baris 219) membatasi `graph.materials.length <= 512`, tetapi **tidak** memiliki batas jumlah face, vertex, atau segitiga per mesh (`validateTopologyEditableSubset` di `apps/editor/src/lib/authoring/geometry.ts:2013-2091` hanya membatasi panjang ring `<= 256` vertex).
   - `apps/editor/src/lib/authoring/model.ts::validateAuthoringDocument` (baris 242) dan `modelOccurrences` (baris 176–197) **sudah mendukung** hierarki `group` berisi child `component` instances (dengan `kind === 'component'`, hingga 10.000 occurrence dan kedalaman 32).
2. **Batas `arch` v2 saat ini**
   - `apps/editor/src/lib/arch/metadata.ts`: `ARCH_SCHEMA = 'sibambo-arch-v2'`, `MAX_ARCH_MODULES = 64`, `MAX_ARCH_BYTES = 512 * 1024` (512 KiB). Menolak `exactKeys(value, 'modules,schema')` untuk key lain (fail-closed).
   - `apps/editor/src/lib/arch/schema.ts`: `BUILT_IN_MATERIAL_IDS = ['sib-default', 'sib-frame', 'sib-glass', 'sib-door']`, `MAX_MODULE_CANONICAL_BYTES = 64 * 1024`, `ArchModule.schemaVersion = '2.0.0'`, `materials` disimpan **per modul** (hanya `{materialId, rgba, opacity}`), `ArchElement.kind` hanya `'wall' | 'slab' | 'opening' | 'space'`.
   - `apps/editor/src/lib/arch/schemas/arch-module-v2.schema.json`: `elements.maxItems = 128`, `materials.maxItems = 128`. Validator standalone dihasilkan lewat `tooling/testing/generate-arch-validators.ts --write` (CSP-safe, tanpa `eval`).
   - `apps/editor/src/lib/arch/patch.ts`: `MAX_REQUEST_BYTES = 256 * 1024`, `MAX_ELEMENTS_PER_MODULE = 128`, `changes.maxItems = 64`.
   - `apps/editor/src/lib/arch/bake.ts` (baris 24–28): `MAX_BAKED_POSITIONS = 8192`, `MAX_BAKED_FACES = 4096`, `MAX_BAKED_TRIANGLES = 20000`, `MAX_RING_VERTICES = 256`, `MAX_DOCUMENT_MATERIALS = 512`. Error `budgetExceeded(reason, elementId)` (`arch/errors.ts:40`) saat ini hanya membawa `{ reason, elementId }` — **belum** membawa `{ limitName, current, max, remediation }`.
   - `packages/bomc-document/src/binary.ts`: `WEB_SECTION_TYPES = new Set([1, 2, 3, 5, 6, 7, 8, 9, 11, 12, 13, 14, 17, 20, 241])` bersifat **tertutup**; reader akan menolak section baru dengan `UNSUPPORTED_FEATURE`.
3. **Bukti Terukur EV1–EV5 (Dasar Keputusan)**
   - **EV1 (`ev1.json`, 2026-12-09):** String-table BOMC round-trip label root hingga **4.0 MiB** secara byte-identical dalam **156.4 ms tulis / 50.4 ms buka ulang / 7.6 KB terkompresi**. Kebuntuan `512 KiB` saat ini murni konstanta kebijakan `MAX_ARCH_BYTES`.
   - **EV2 (`ev2-consumers.md`, 2026-12-09):** `sibambo-rooms` (`e15f5c39`) dan `sibambo-benchmark` (`e75df88e`) membuka `.bomc` dengan `arch` berbentuk v3 di root label dengan **0 error** dan hasil render/deteksi ruang identik. Editor v2 menolak fail-closed ke viewer-only. `model-viewer` tidak membaca `.bomc`.
   - **EV3 (`ev3.json`, 2026-12-09):** Satu pintu profesional = **100 pos / 64 face / 180 tri**; satu jendela profesional = **104 pos / 63 face / 200 tri**. Di batas `4096` face saat ini, satu modul hanya muat **63 pintu detail** (`faces` habis duluan).
   - **EV4 (`outputs/editor-detail-evidence/2026-12-22/ev4-face-vs-instancing.json`, Node v25.2.1, pipeline nyata `validateAuthoringDocument` + `BomcWriter` + `readWebBomc`):**

     | Skenario | Unique Meshes / Instances | Unique Faces / Pos / Tris | `validateMs` | `writeMs` | `reopenMs` | `fileBytes` | `editable` & `reopen` |
     |---|---:|---:|---:|---:|---:|---:|---|
     | `single-mesh-4092f` (batas sekarang) | 1 / 1 | 4,092 / 5,456 / 8,184 | 196.8 ms | 553.6 ms | 385.2 ms | 77.0 KB | `true` |
     | `single-mesh-8184f` (2×) | 1 / 1 | 8,184 / 10,912 / 16,368 | 378.6 ms | 849.6 ms | 488.6 ms | 152.6 KB | `true` |
     | `single-mesh-16368f` (4×) | 1 / 1 | 16,368 / 21,824 / 32,736 | 599.1 ms | 1,464.3 ms | 1,027.3 ms | 302.6 KB | `true` |
     | `split-4x4092f-16368f` (auto-split 4 modul) | 4 / 4 | 16,368 / 21,824 / 32,736 | 496.8 ms | 1,305.7 ms | 1,031.7 ms | 258.2 KB | `true` |
     | `70-openings-inline-4476f` (tanpa instance) | 1 / 1 | 4,476 / 5,968 / 8,952 | 143.3 ms | 520.1 ms | 258.9 ms | 83.8 KB | `true` |
     | **`70-openings-3types-instanced`** (3 komponen × 20/20/30) | **3 / 71** | **198 / 264 / 396** | **7.6 ms** (18.8×) | **36.3 ms** (14.3×) | **26.7 ms** (9.7×) | **6.1 KB** (13.8×) | **`true`** |

   - **EV5 (`outputs/editor-detail-evidence/2026-12-22/ev5-v3-metadata-sizing.json`, Node v25.2.1):**

     | Skenario `arch` v3 | Library KiB | Per-Modul KiB | Total `arch` KiB | JSON RT | `writeMs` | `reopenMs` | `fileBytes` | `equal` |
     |---|---:|---:|---:|---:|---:|---:|---:|---|
     | Rumah tipikal (60 mat / 40 tipe / 16 mod × 64 el) | 35.7 KiB | 9.0 KiB | 182.3 KiB | 9.3 ms | 46.2 ms | 46.4 ms | 3.9 KB | `true` |
     | Rumah besar (200 mat / 120 tipe / 32 mod × 128 el) | 112.4 KiB | 18.0 KiB | 692.8 KiB | 25.5 ms | 60.4 ms | 22.9 ms | 10.2 KB | `true` |
     | Batas stres (256 mat / 256 tipe / 64 mod × 128 el) | 194.9 KiB | 18.0 KiB | 1,355.7 KiB | 49.9 ms | 54.9 ms | 42.7 ms | 16.9 KB | `true` |

---

## Root Cause / Gap

1. **Tidak ada katalog dokumen-level:** `ArchModule.materials` hanya menyimpan `{rgba, opacity}` per modul (bukan spesifikasi fisik, bukan sekali per dokumen), dan tidak ada konsep `assemblyType` (LayerSet / ConstituentSet / ProfileSet) sehingga spesifikasi tidak bisa dibagikan atau diubah serentak oleh agent maupun manusia.
2. **Batas ukuran & geometri terlalu sempit untuk LOD 300/350:** `MAX_ARCH_BYTES = 512 KiB` gagal pada rumah besar (`692.8 KiB` di EV5); `MAX_BAKED_FACES = 4096` habis pada ~63 pintu detail (EV3); error `BUDGET_EXCEEDED` belum menampilkan `limitName`, `current`, `max`, dan `remediation`.
3. **Skema `metadata.ts` kaku hanya menerima v2:** `validateArchMetadata` mewajibkan `schema === 'sibambo-arch-v2'` dan tepat 2 key (`modules,schema`), sehingga belum ada jalur koeksistensi v2 (baca/edit lama) + v3 (katalog & tipe baru).

---

## Locked Architecture Decisions

> **Catatan untuk Kais:** Keputusan **D1–D12** di bawah ini adalah usulan lengkap berbasis bukti EV1–EV5 untuk dibekukan. Implementasi kode dimulai setelah Kais menyetujui keputusan ini.

| # | Keputusan | Bukti & Alasan | Alternatif Ditolak |
|---|---|---|---|
| **D1** | **Tempat penyimpanan `arch` v3:** tetap di root instance label (`modelMetadata(graph).arch`) dengan `schema: "sibambo-arch-v3"`, bentuk tepat 3 key: `{ schema: "sibambo-arch-v3", library: ArchLibrary, modules: ArchEntry[] }`. | EV2 membuktikan `sibambo-rooms` dan `sibambo-benchmark` membuka file v3 di root label dengan **0 error**; EV1 & EV5 membuktikan codec string-table round-trip 1.36–4.0 MiB dalam ~43–156 ms (~17 KB deflate). | Section BOMC baru (`WEB_SECTION_TYPES` tertutup; memecahkan semua konsumen lama). |
| **D2** | **Tiga lapis data (IFC-aligned):**<br>1. `library.materials[]` (`ArchLibraryMaterial`): `materialId`, `name`, `category` (`masonry\|concrete\|mortar\|finish\|wood\|metal\|glass\|insulation\|roofing\|landscape\|generic`), `rgba`, `opacity`, atribut fisik opsional bertipe `MeasuredValue` (`{ value, unit, source, confidence }`), `notes?`.<br>2. `library.types[]` (`ArchAssemblyType`): `typeId`, `name`, `elementKind` (`wall\|slab\|opening\|ceiling\|roof\|stair\|structure\|site`), `setKind` (`layer-set\|constituent-set\|profile-set`), payload spesifik set (`layers` / `constituents` / `profile`), `source`, `confidence`, `notes?`.<br>3. `element` di `module.elements[]`: tetap ringkas, membawa `typeId?` dan `overrides?` (pengecualian per elemen seperti `exteriorMaterialId`, `interiorMaterialId`, `glazingMaterialId`, `frameMaterialId`, `openAngle`). | Selaras IFC (`IfcMaterialLayerSet`, `IfcMaterialConstituentSet`, `IfcMaterialProfileSet`), mencegah duplikasi di modul (EV5: 128 elemen/modul hanya 18 KiB), memungkinkan 1 perintah mengubah semua elemen bertipe sama, dan setiap angka spesifikasi wajib membawa `source` + `confidence` (tidak ada angka SNI karangan). | Menyalin daftar lapisan/komponen ke setiap elemen (meledakkan batas modul dan menyulitkan edit massal). |
| **D3** | **Batas ukuran & geometri baru berbasis EV1, EV3, EV4, EV5:**<br>- `MAX_ARCH_BYTES`: `512 KiB` → **`2 MiB` (`2_097_152 B`)** (EV5 stress 1.36 MiB → 47% headroom; 2× di bawah EV1 4 MiB)<br>- `MAX_LIBRARY_BYTES`: **`512 KiB` (`524_288 B`)**; `MAX_LIBRARY_MATERIALS = 256`; `MAX_LIBRARY_TYPES = 256` (EV5: 256+256 = 194.9 KiB)<br>- `MAX_MODULE_CANONICAL_BYTES`: `64 KiB` → **`128 KiB` (`131_072 B`)**; `MAX_ELEMENTS_PER_MODULE`: `128` → **`256`**<br>- `MAX_ARCH_MODULES`: tetap **`64`**; `MAX_DOCUMENT_MATERIALS`: tetap **`512`** (menjaga `authoring/model.ts` tidak perlu berubah)<br>- Per-modul single-mesh bake limits: `MAX_BAKED_POSITIONS`: `8192` → **`32768`**, `MAX_BAKED_FACES`: `4096` → **`16384`**, `MAX_BAKED_TRIANGLES`: `20000` → **`65536`** (EV4: 16,368 face = 599 ms validate, 302.6 KB, `editable: true`). | Setiap batas terukur waktu, memori, dan ukuran file di EV1/EV4/EV5 (Aturan #3). | Menebak batas tanpa benchmark; atau menaikkan `MAX_DOCUMENT_MATERIALS` di atas 512 (memerlukan perubahan di file Alvin `authoring/model.ts`). |
| **D4** | **Strategi keluar dari batas face (pilihan berbasis EV4):** **Hybrid 2 tahap — (1) naikkan batas single-mesh 4× di WP-04A + (2) component instancing deterministik untuk rakitan berulang di WP-13B.**<br>- Tahap 1 (WP-04A) langsung memberi ruang ~250 pintu/jendela detail atau shell kompleks per modul tanpa memecah hash A5/A21.<br>- Tahap 2 (WP-13B) menempatkan bukaan/kolom/railing berulang sebagai child `kind: 'component'` instances di dalam container group modul (EV4: **18.8× lebih cepat validate, 14.3× lebih cepat write, 13.8× lebih kecil** pada 70 bukaan 3 tipe; sudah lolos `validateAuthoringDocument`). | EV4 membuktikan auto-split modul adalah opsi terburuk (nyaris tidak menghemat waktu/byte, merusak sambungan dinding T/L, merusak flood-fill `space`, dan memecah stabilitas ID modul). | **Ditolak:** memecah modul otomatis (*auto-split*). |
| **D5** | **Migrasi v2 → v3 (kompatibilitas & determinisme):**<br>- **Saat buka (read):** `validateArchMetadata` menerima **keduanya**: `sibambo-arch-v2` (dengan `module.schemaVersion: "2.0.0"`) DAN `sibambo-arch-v3` (dengan `library` + `module.schemaVersion: "3.0.0"`). Dokumen v2 **tidak** dimigrasi saat dibuka (mempertahankan M2 dan golden G1/G4/G8).<br>- **Saat edit:**<br>  - Edit yang hanya memakai op v2 pada dokumen v2 **tetap menjaga** dokumen di v2 (sehingga seluruh tes & golden G1/G4/G8 tetap byte-identical!).<br>  - Edit yang menyentuh katalog/tipe (`set_library_material`, `set_assembly_type`, `apply_type`, `element.typeId`) pada dokumen v2 **meng-upgrade secara deterministik dalam transaksi yang sama** ke `sibambo-arch-v3`: memindahkan `module.materials` non-duplikat ke `library.materials` (sorted by `materialId`), mengosongkan `module.materials = []`, menaikkan `module.schemaVersion` ke `"3.0.0"`, lalu menerapkan edit (dengan Undo atomik kembali ke v2!).<br>- **Saat simpan (Save BOMC):** fungsi eksplisit `upgradeArchV2ToV3(graph)` dapat dipanggil pada jalur simpan kanonik jika owner memilih menyimpan v3 (atau secara otomatis pada dokumen yang sudah memiliki `arch` saat Save BOMC bila disetujui Kais — lihat Daftar Keputusan #2). | Memenuhi syarat prompt ("migrasi v2 → v3 saat disimpan; dokumen v2 harus tetap terbuka") sekaligus melindungi invariant golden G1/G4/G8 dan tes lama. | Auto-migrasi paksa pada `readWebBomc` / open (melanggar M2 & mengubah dokumen read-only). |
| **D6** | **Batas terlihat (Aturan #2):** Perluas `ArchErrorDetail` dan `budgetExceeded(...)` di `arch/errors.ts` agar **setiap** `BUDGET_EXCEEDED` membawa `{ limitName, current, max, remediation, moduleId?, elementId? }` serta pesan teks human-readable `BUDGET_EXCEEDED <limitName>: <current> > <max>. <remediation>`. | Mematuhi Aturan #2 ("menyebut nama batas, nilai sekarang, nilai maksimum, dan jalan keluarnya") dan tanpa pemotongan diam-diam. | Mengembalikan hanya `{ reason: 'BAKED_FACES_LIMIT' }` tanpa angka `current`/`max` dan solusi. |
| **D7** | **Resolusi material bertingkat:** Urutan resolusi warna/material saat bake:<br>1. `element.overrides.<part>MaterialId` (jika ada),<br>2. `typeId` → material dari `library.types[typeId]` (core/finish/frame/glazing/leaf),<br>3. `element.materialId` (kompatibilitas v2),<br>4. `BUILT_IN_MATERIAL_IDS` (`sib-default` / `sib-frame` / `sib-glass` / `sib-door`).<br>Material katalog di-bake ke `graph.materials` dengan ID deterministik `${documentId}:material:op:arch-${materialId}` (sama seperti A7, menjaga `validateAuthoringDocument` tetap utuh). | Backward-compatible penuh dengan v2 dan tidak mengubah format material BOMC 1.2. | Namespace material baru yang memutus kompatibilitas `isAuthoredMaterial`. |
| **D8** | **Provenance spesifikasi (`source` & `confidence`):** Setiap angka properti bangunan di `library.materials` dan `library.types` menggunakan struktur `{ value: number, unit: string, source: string, confidence: 'verified' \| 'medium' \| 'proposal' }`. Nilai `source` tidak boleh kosong (contoh: `"proposal:user"`, `"proposal:pupr-rlh-2024"`, `"manufacturer:datasheet"`). Dilarang keras mengarang nomor pasal/angka SNI. | Memenuhi syarat prompt WP-15 & Riset Fondasi Data Q5. | Angka polos tanpa asal-usul (berisiko disalahpahami sebagai hitungan sipil resmi). |
| **D9** | **Operasi MCP melalui `edit_model` (tanpa menambah jumlah top-level tool di tahap fondasi):** Menambah 5 `op` baru pada `edit_model.changes`:<br>- `set_library_material` (`{ op, material }`)<br>- `remove_library_material` (`{ op, materialId }`)<br>- `set_assembly_type` (`{ op, assemblyType }`)<br>- `remove_assembly_type` (`{ op, typeId }`)<br>- `apply_type` (`{ op, typeId, target: { moduleId?, elementIds?, kind?, floor? }, dryRun?: boolean }`)<br>Ditambah mode baca `query` / `includeLibrary` pada `describe_scene` dan detail `type` + `resolvedMaterials` pada `describe_element`, plus aturan `check_model` untuk `TYPE_THICKNESS_MISMATCH`, `TYPE_UNVERIFIED_PROPOSAL`, `ORPHAN_TYPE_REF`. | Menjaga kontrak 11 tool MCP tetap stabil (tidak mematahkan `agent-addon.spec.ts` dan relay Builder), tetap satu transaksi atomik + satu Undo, dan mendukung edit massal 1 perintah ("ubah profil semua kusen lantai 1"). | Menambah 5 tool top-level baru yang memaksa perubahan `addon_tools.py`, `protocol.ts`, dan `agent-addon.spec.ts` secara serentak. |
| **D10** | **Kontrak Read-Only UI untuk Nazar (`arch/inspector.ts`):** Menyediakan modul murni `apps/editor/src/lib/arch/inspector.ts` (tanpa impor kernel/WASM, aman di main thread) yang mengekspor selector deterministik: `inspectArchLibrary(graph)`, `inspectElementProperties(graph, moduleId, elementId)`, dan `buildPropertyEditPlan(...)` agar Panel Properti Nazar dapat membaca dan mengedit material/tipe memakai jalur yang **identik** dengan MCP (Aturan #1: Setara). | Menjamin paritas 100% antara UI Editor dan MCP tanpa menggandakan logika validasi/migrasi di komponen Svelte. | Membaca raw JSON `root.label` langsung di komponen Svelte. |
| **D11** | **Urutan WP yang disarankan (penyesuaian dari prompt):**<br>1. **WP-19** (Fondasi UI Editor — setelah PR #46 & #41 merged) — membuka blokir Nazar & Alvin.<br>2. **WP-04A** (Fondasi `arch` v3: skema, katalog material & tipe, batas 4× terukur + error terstruktur, migrasi v2→v3, `edit_model` ops, `describe_*` & `check_model`, `inspector.ts`) — **sejajar/segera setelah PLAN v1.1 disetujui Kais**.<br>3. **WP-13** (Dinding berlapis + bukaan detail dengan kusen/daun/kaca/engsel/handle/jenis buka + **component instancing** tahap 2 untuk rakitan berulang + panduan Builder `walls`/`openings`).<br>4. **WP-14** (Atap pelana/perisai/miring + overstek/lisplang/talang, skylight/clerestory, tangga + bordes/railing, plafon + drop ceiling, elemen luar: kanopi/pagar/gerbang/planter + denah 2D + panduan Builder).<br>5. **WP-15** (Struktur: kolom, balok, sloof, ring balk, pondasi dengan `source` & `confidence` wajib + aturan `check_model` + panduan Builder). | Urutan ini menjaga paralelisme dengan Nazar (WP-19 lebih awal), membekukan fondasi data v3 sebelum menambah geometri detail (WP-04A → WP-13), dan menempatkan component instancing tepat saat geometri bukaan detail mulai menghabiskan face budget (WP-13). | Memasukkan elemen detail atau struktur sebelum katalog v3 dan batas baru siap. |
| **D12** | **Penentuan `dryRun` pada `apply_type`:** Bila `changes` memuat `apply_type` dengan `dryRun: true` (hanya boleh sebagai satu-satunya op dalam panggilan, atau ditolak `INVALID_REQUEST`), worker tidak men-stage commit (`builders: []`) dan mengembalikan receipt `{ dryRun: true, affectedElements: [{moduleId, elementId, previousTypeId, nextTypeId}], estimatedFaceDelta }`. | Agent dapat memverifikasi dampak perubahan massal sebelum mengubah model, tanpa memajukan `revision` atau mengotori stack Undo. | Menerapkan lalu meng-undo diam-diam. |

---

## Data and Control Flow

### Before (`sibambo-arch-v2`)
```
root.label = { schema: "sibambo-editor-model-v1", guides, looseEdges, arch: {
  schema: "sibambo-arch-v2",
  modules: [{ instanceId, bakedMeshSha256, module: { schemaVersion: "2.0.0", materials: [{materialId,rgba,opacity}], elements } }]
}}
edit_model ─► patch.ts (v2 ops only, 64 KiB/mod, 128 el) ─► evaluate.ts ─► bake.ts (4096 face cap, bare reason error) ─► root.label (512 KiB cap)
```

### After (`sibambo-arch-v3` with v2 read/compat)
```
root.label = { schema: "sibambo-editor-model-v1", guides, looseEdges, arch: {
  schema: "sibambo-arch-v3",
  library: {
    materials: [{ materialId, name, category, rgba, opacity, physical?, notes? }],
    types: [{ typeId, name, elementKind, setKind, layers?|constituents?|profile?, source, confidence, notes? }]
  },
  modules: [{ instanceId, bakedMeshSha256, module: { schemaVersion: "3.0.0", materials: [], elements: [{ ..., typeId?, overrides? }] } }]
}}

Open v2 file ─► readWebBomc ─► validateAuthoringDocument ─► validateArchMetadata (accepts v2 OR v3) ─► stays v2 in memory (G1/G4/G8 unchanged)
Edit v2 op only on v2 doc ─► stays v2
Edit v3 op (library/type/typeId) OR Save-as-v3 ─► migrateArchV2ToV3 (pure, deterministic, reversible via Undo) ─►
  patch.ts (128 KiB/mod, 256 el) ─► evaluate.ts (resolves typeId -> library -> material) ─►
  bake.ts (16384 face / 32768 pos / 65536 tri; structured BUDGET_EXCEEDED; 2 MiB root arch cap) ─► root.label
Read path:
  MCP: describe_scene / describe_element / check_model ─► read-model.ts (reads library + resolves typeId)
  UI (Nazar): inspector.ts (pure main-thread selector, no WASM) ─► Property Panel & Material/Type Browser
```

---

## Change Surface

### FILES THAT MUST CHANGE (Wilayah Jarwo)
- `apps/editor/src/lib/arch/library.ts` *(baru)*: tipe & helper murni untuk `ArchLibrary`, `ArchLibraryMaterial`, `ArchAssemblyType`, `MeasuredValue`, resolusi material/tipe, dan `migrateArchV2ToV3`.
- `apps/editor/src/lib/arch/schemas/arch-library-v3.schema.json` *(baru)* & `apps/editor/src/lib/arch/schemas/arch-module-v3.schema.json` *(baru)* + generated validators (`arch-library-v3.validator.generated.js`, `arch-module-v3.validator.generated.js`).
- `apps/editor/src/lib/arch/schemas/edit-model.schema.json` + regenerated `edit-model.validator.generated.js`: menambah 5 op library/type dan field opsional `typeId`/`overrides` pada `wall`, `slab`, `opening`.
- `tooling/testing/generate-arch-validators.ts`: menambah 2 target schema v3 ke `TARGETS`.
- `apps/editor/src/lib/arch/schema.ts`: ekspor konstanta batas v3 (`MAX_MODULE_CANONICAL_BYTES_V3 = 128 * 1024`), dukungan `validateArchModule` untuk v2 (`2.0.0`) dan v3 (`3.0.0`) dengan context opsional `library?: ArchLibrary`.
- `apps/editor/src/lib/arch/metadata.ts`: dukungan `ARCH_SCHEMA_V2 = 'sibambo-arch-v2'` dan `ARCH_SCHEMA_V3 = 'sibambo-arch-v3'`, `MAX_ARCH_BYTES_V3 = 2 * 1024 * 1024`, `MAX_LIBRARY_BYTES = 512 * 1024`, validasi lintas-referensi `element.typeId` → `library.types` dan `layer/constituent.materialId` → `library.materials | BUILT_IN_MATERIAL_IDS`.
- `apps/editor/src/lib/arch/errors.ts`: perluas `ArchErrorDetail` & `budgetExceeded(...)` dengan `{ limitName, current, max, remediation }`.
- `apps/editor/src/lib/arch/bake.ts`: naikkan `MAX_BAKED_POSITIONS/FACES/TRIANGLES` (32768/16384/65536), dukung resolusi material dari `library.materials` (D7), pertahankan v2 untuk dokumen v2 dan tulis v3 untuk dokumen v3, terapkan error batas terstruktur (D6).
- `apps/editor/src/lib/arch/evaluate.ts`: terima parameter opsional `library?: ArchLibrary` (termasuk di cache key via `libraryHash`), teruskan resolusi material dari `typeId`/`overrides` ke `walls`/`slabs`/`openings`.
- `apps/editor/src/lib/arch/patch.ts`: implementasi 5 op baru (`set_library_material`, `remove_library_material`, `set_assembly_type`, `remove_assembly_type`, `apply_type` incl. `dryRun`), migrasi v2 → v3 atomik saat op v3 menyentuh dokumen v2, dan re-bake otomatis semua modul yang merujuk material/tipe yang diubah.
- `apps/editor/src/lib/arch/read-model.ts`, `perception.ts`, `findings.ts`, `checks.ts`: baca `arch.library`, tampilkan ringkasan material/tipe di `describe_scene` & detail `typeId`/layers/constituents di `describe_element`, tambah finding `TYPE_THICKNESS_MISMATCH` (`WARNING`), `ORPHAN_TYPE_REF` (`ERROR`), `TYPE_PROPOSAL_UNVERIFIED` (`INFO`).
- `apps/editor/src/lib/arch/inspector.ts` *(baru)*: kontrak read-only & command builder untuk Nazar (UI panel properti).
- Unit tests baru: `apps/editor/unit/arch/arch-v3-library.test.ts`, `apps/editor/unit/arch/arch-v3-migration.test.ts`, `apps/editor/unit/arch/arch-v3-limits.test.ts`, `apps/editor/unit/arch/inspector.test.ts`.
- Builder guide (wilayah Jarwo): tambah topik `materials.md` (≤ 8 KiB) + 1 baris di `service/guide/addon/index.md` + perbarui contoh di `recipes.md` / `walls.md` / `openings.md` setelah WP-04A & WP-13 siap (disinkronkan dengan `guide-examples.test.ts`).

### FILES THAT MAY CHANGE ONLY IF REQUIRED BY A SPECIFIED CONDITION
- `apps/editor/src/lib/arch/tools.ts` *(milik Alvin — JANGAN diedit Jarwo!)*: hanya perlu diubah oleh Alvin jika `apply_type` dengan `dryRun: true` perlu bypass `builders.length === 0` pada `stageAndCommit` (lihat **Kontrak untuk Alvin** di bawah).
- `apps/editor/src/lib/authoring/bomc-authoring.worker.ts` *(milik Alvin — JANGAN diedit Jarwo!)*: hanya jika Save BOMC diputuskan memanggil `upgradeArchV2ToV3(graph)` secara otomatis saat menyimpan dokumen v2 (lihat Daftar Keputusan #2 & Kontrak untuk Alvin).

### READ-ONLY REFERENCE FILES
- `apps/editor/src/lib/arch/schemas/arch-module-v2.schema.json` (TIDAK BOLEH diubah; tetap memvalidasi dokumen v2).
- `apps/editor/unit/arch/golden/g10-cp5-bake-hashes.json` & `g10-export-hashes.json` (G1, G4, G8 **TIDAK BOLEH** berubah!).
- `apps/editor/unit/evidence/ev1-arch-size.test.ts`, `ev2-consumers.test.ts`, `ev3-detail-triangles.test.ts`.

### FILES / SUBSYSTEMS THAT MUST NOT CHANGE
- `packages/bomc-document/**`: format biner BOMC 1.2 dan `WEB_SECTION_TYPES` **dilarang** diubah agar konsumen lama tetap kompatibel.
- `apps/editor/src/lib/authoring/**`, `apps/editor/src/lib/agent/*.ts`, `packages/viewport/**` (milik Alvin; perubahan apapun harus lewat kontrak PR).
- `apps/editor/src/routes/+page.svelte` dan `apps/editor/src/lib/ui/**` (di luar lingkup WP-04; disentuh hanya pada WP-19 oleh Jarwo, lalu milik Nazar).
- `sibambo-rooms`, `sibambo-benchmark`, `model-viewer`, `bom_engine_plugin`.

---

## Implementation Contracts

### Contract 1 · `apps/editor/src/lib/arch/library.ts` (Baru, Murni, Tanpa Kernel)
- **Tanggung jawab:** Definisi tipe TypeScript `arch` v3, validasi semantik library, resolusi material/tipe untuk elemen, dan migrasi deterministik `migrateArchV2ToV3`.
- **Simbol yang diekspor:**
  - `MAX_LIBRARY_BYTES = 512 * 1024`, `MAX_LIBRARY_MATERIALS = 256`, `MAX_LIBRARY_TYPES = 256`
  - `type ConfidenceLevel = 'verified' | 'medium' | 'proposal'`
  - `type MeasuredValue = { value: number; unit: string; source: string; confidence: ConfidenceLevel }`
  - `type ArchLibraryMaterial = { materialId: string; name: string; category: MaterialCategory; rgba: [number, number, number, number]; opacity: number; densityKgM3?: MeasuredValue; thermalWmk?: MeasuredValue; notes?: string }`
  - `type ArchLayer = { role: 'finish-ext' | 'plaster-ext' | 'core' | 'insulation' | 'plaster-int' | 'finish-int' | 'substrate' | 'membrane'; materialId: string; thickness: number }`
  - `type ArchAssemblyType = { typeId: string; name: string; elementKind: 'wall' | 'slab' | 'opening' | 'ceiling' | 'roof' | 'stair' | 'structure' | 'site'; setKind: 'layer-set' | 'constituent-set' | 'profile-set'; layers?: ArchLayer[]; constituents?: OpeningConstituents; profile?: ProfileSpec; source: string; confidence: ConfidenceLevel; notes?: string }`
  - `type ArchLibrary = { materials: ArchLibraryMaterial[]; types: ArchAssemblyType[] }`
  - `emptyLibrary(): ArchLibrary` → `{ materials: [], types: [] }`
  - `validateArchLibrary(library: unknown): asserts library is ArchLibrary`:
    1. Validasi AJV `validateArchLibraryV3Schema(library)`.
    2. Cek ukuran kanonik `utf8Bytes(canonicalJson(library)) <= MAX_LIBRARY_BYTES` (jika lebih → lempar `budgetExceeded` dengan `limitName: 'ARCH_LIBRARY_BYTES'`, `current`, `max`, `remediation`).
    3. Cek tidak ada duplikat `materialId` dan tidak ada yang berawalan `sib-`; wajib terurut ascending code-unit berdasarkan `materialId`.
    4. Cek tidak ada duplikat `typeId`; wajib terurut ascending code-unit berdasarkan `typeId`.
    5. Cek setiap `materialId` yang dirujuk di `layers[]` / `constituents` / `profile` ada di `library.materials` atau `BUILT_IN_MATERIAL_IDS`.
    6. Cek `layers` memiliki `thickness > 0` dan total ketebalan `<= 2.0 m` (untuk wall) / `<= 5.0 m` (untuk slab).
  - `resolveElementMaterial(element, partRole, library, moduleMaterials): string`: menerapkan urutan D7 (override → type → `element.materialId` → built-in).
  - `migrateArchV2ToV3(v2: ArchMetadataV2): ArchMetadataV3`:
    1. Kumpulkan semua `module.materials` dari `v2.modules` (dalam urutan `moduleId`).
    2. Jika dua modul punya `materialId` sama dengan RGBA/opacity berbeda → lempar `ArchError('INVALID_GEOMETRY', { reason: 'MATERIAL_COLLISION', elementId: matId })` (fail-closed, tidak menimpa diam-diam).
    3. Bangun `library.materials` terurut ascending by `materialId` dengan `name: materialId`, `category: 'generic'`.
    4. Untuk setiap entry, salin `module` dengan `schemaVersion: '3.0.0'` dan `materials: []` (pertahankan `moduleId`, `revision`, `transform`, `elements`, `instanceId`, `bakedMeshSha256` identik).
    5. Kembalikan `{ schema: 'sibambo-arch-v3', library: { materials, types: [] }, modules }`.

### Contract 2 · `apps/editor/src/lib/arch/errors.ts` (Batas Terlihat — Aturan #2)
- **Simbol diubah:** `ArchErrorDetail`, `budgetExceeded`.
- **Perubahan perilaku:**
  ```ts
  export type BudgetLimitDetail = {
    limitName: string;
    current: number;
    max: number;
    remediation: string;
  };
  export type ArchErrorDetail = {
    moduleId?: string;
    elementId?: string;
    reason: string;
    at?: readonly [number, number];
    limitName?: string;
    current?: number;
    max?: number;
    remediation?: string;
  };
  export function budgetExceeded(
    reason: string,
    elementId?: string,
    limit?: BudgetLimitDetail
  ): ArchError
  ```
- Jika `limit` diberikan, pesan error wajib menyertakan: `BUDGET_EXCEEDED ${limit.limitName} (${limit.current} > ${limit.max}): ${limit.remediation}` dan `detail` membawa keempat field tersebut.
- Di `toAgentToolFailure`: jika `error.code === 'BUDGET_EXCEEDED'` dan `error.detail.remediation` tersedia, gunakan `error.detail.remediation` sebagai `nextAction` pada `AgentToolFailure` (menggantikan kalimat generik).

### Contract 3 · `apps/editor/src/lib/arch/metadata.ts` (Koeksistensi v2 & v3)
- **Simbol diubah:** `ARCH_SCHEMA` (tetap diekspor sebagai `'sibambo-arch-v2'` untuk kompatibilitas impor lama), tambah `ARCH_SCHEMA_V3 = 'sibambo-arch-v3'`, `MAX_ARCH_BYTES_V3 = 2 * 1024 * 1024`, union type `ArchMetadata = ArchMetadataV2 | ArchMetadataV3`.
- **Alur `validateArchMetadata(value, graph)`:**
  1. Jika `value.schema === 'sibambo-arch-v2'` dan `exactKeys(value, 'modules,schema')` → jalankan jalur validasi v2 persis seperti sekarang (`MAX_ARCH_BYTES = 512 KiB`, `validateArchModule(entry.module)` versi 2.0.0).
  2. Jika `value.schema === 'sibambo-arch-v3'` dan `exactKeys(value, 'library,modules,schema')`:
     - Validasi `validateArchLibrary(value.library)`.
     - Validasi `modules.length <= MAX_ARCH_MODULES` (64), sorted by `moduleId`, unik `instanceId` & `moduleId`.
     - Validasi setiap `entry.module` sebagai `ArchModuleV3` (`schemaVersion === '3.0.0'`) dengan konteks `value.library`: setiap `element.typeId` wajib ada di `value.library.types` dengan `elementKind` cocok (`wall|slab|opening`); setiap `materialId` di elemen atau `overrides` wajib ada di `value.library.materials`, `module.materials`, atau `BUILT_IN_MATERIAL_IDS`.
     - Cek `utf8Bytes(JSON.stringify(value)) <= MAX_ARCH_BYTES_V3` (2 MiB).
     - Cek setiap `entry.instanceId` yang ada di `graph.instances` adalah `kind === 'group'`.
  3. Selain kedua skema di atas → `reject('expected sibambo-arch-v2 or sibambo-arch-v3.')`.

### Contract 4 · `apps/editor/src/lib/arch/bake.ts` & `evaluate.ts`
- **`bake.ts`:**
  - Konstanta baru (D3): `MAX_BAKED_POSITIONS = 32768`, `MAX_BAKED_FACES = 16384`, `MAX_BAKED_TRIANGLES = 65536`.
  - Setiap `throw budgetExceeded(...)` di `bake.ts` wajib menyertakan `{ limitName, current, max, remediation }` (mis. `BAKED_FACES_LIMIT`, `current: faceSpecs.length + 1`, `max: 16384`, `remediation: 'Split into a second module or reuse an assembly type.'`).
  - `buildBakedMaterial(documentId, materialId, module, library?)`: cari di `BUILT_IN_MATERIAL_IDS`, lalu `library?.materials`, lalu `module.materials`.
  - `bakeModule` menerima `library?: ArchLibrary` di `BakeEntryInput` (opsional; jika tidak diberikan dan `currentArch.schema === 'sibambo-arch-v3'`, pakai `currentArch.library`).
  - Saat `currentArch.schema === 'sibambo-arch-v2'` dan `module.schemaVersion === '2.0.0'` dan `library` tidak diberikan → menulis `sibambo-arch-v2` (menjaga G1/G4/G8 byte-identical!).
  - Saat `module.schemaVersion === '3.0.0'` atau `library` diberikan → menulis `sibambo-arch-v3` dengan batas `MAX_ARCH_BYTES_V3` (2 MiB).
- **`evaluate.ts`:**
  - `EvaluateOptions` mendapat `library?: ArchLibrary`.
  - Cache key menjadi `${hash}:${libraryHash}:${policy}` (jika `library` absent, `libraryHash = ''`, sehingga perilaku v2 tidak berubah).
  - Resolusi material `wall`/`slab`/`opening` memakai `resolveElementMaterial(...)`.

### Contract 5 · `apps/editor/src/lib/arch/patch.ts` (`edit_model` v3 ops)
- Tambah 5 op di `EditChange`:
  1. `set_library_material`: upsert ke `workingLibrary.materials` (sorted by `materialId`); tandai semua modul yang elemen/tipenya merujuk `materialId` tersebut sebagai `touched = true` agar ter-rebake otomatis!
  2. `remove_library_material`: tolak `INVALID_ELEMENT` bila `materialId` masih dirujuk oleh `workingLibrary.types` atau oleh elemen mana pun di modul mana pun (sebutkan daftar rujukan pertama di `detail`).
  3. `set_assembly_type`: validasi semua `materialId` di dalam `assemblyType` ada di `workingLibrary.materials | BUILT_IN_MATERIAL_IDS`; upsert ke `workingLibrary.types` (sorted); tandai semua modul yang memiliki elemen dengan `typeId` tersebut sebagai `touched = true`.
  4. `remove_assembly_type`: tolak `INVALID_ELEMENT` bila masih ada elemen yang merujuk `typeId` tersebut.
  5. `apply_type`: validasi `typeId` ada dan `elementKind` cocok dengan elemen target; filter elemen di modul berstatus `ok` berdasarkan `target` (`moduleId?`, `elementIds?`, `kind?`); jika `dryRun: true` (harus satu-satunya op), kembalikan plan tanpa builder dengan receipt `affectedElements`; jika `false`/absent, set `element.typeId = typeId` (dan bila `wall` dengan `layers` total tebal berbeda dan `syncThickness: true`, perbarui `element.thickness` = total tebal lapisan), tandai modul `touched = true`.
- **Aturan migrasi atomik di `patch.ts`:** bila dokumen awal adalah `sibambo-arch-v2` dan panggilan memuat minimal satu op v3 (atau `add`/`update` yang menyetel `typeId`/`overrides`), jalankan `migrateArchV2ToV3` pada state kerja di awal transaksi. Bila dokumen awal v2 dan semua op adalah op v2 murni, tetap tulis `sibambo-arch-v2`.
- **Re-bake multi-modul:** ketika `set_library_material` atau `set_assembly_type` menyentuh beberapa modul, seluruh modul terdampak dievaluasi dan di-bake dalam satu batch `builders[]` (terurut by `moduleId`) sehingga Undo mengembalikan library + seluruh modul sekaligus secara atomik!
- Jika tidak ada modul yang terdampak oleh `set_library_material` / `set_assembly_type` (mis. baru mendaftarkan katalog sebelum dipakai elemen), tetap buat 1 builder `put-instance` pada `rootInstance` dengan `arch.library` terbaru dan `inverse` yang mengembalikan `rootInstance` lama!

### Contract 6 · Kontrak untuk Alvin (MCP & Worker)
Jarwo **tidak** mengedit file milik Alvin. Kontrak yang diminta dari Alvin setelah WP-04A siap:
1. **`apps/editor/src/lib/arch/tools.ts` (`runTool`, baris 143–160):**
   - **Input/Output:** `planEditModel` dapat mengembalikan `builders: []` ketika `apply_type` dipanggil dengan `dryRun: true`.
   - **Permintaan kontrak:** jika `plan.builders.length === 0`, kembalikan `{ kind: 'result', toolResult: { ok: true, result: plan.receipt({ changed: false, entityIds: [], revision: ctx.revision }) } }` tanpa memanggil `stageAndCommit` (sehingga `revision` tidak naik dan tidak masuk stack Undo).
2. **`apps/editor/src/lib/authoring/bomc-authoring.worker.ts` (Save BOMC — opsional sesuai Keputusan Kais #2):**
   - Jika Kais memilih *auto-upgrade v2 → v3 pada Save BOMC*, sebelum menulis bytes `BomcWriter` (hanya jika `modelMetadata(graph).arch?.schema === 'sibambo-arch-v2'`), panggil fungsi murni `upgradeGraphArchV2ToV3(graph): BomcGraph` yang diekspor dari `apps/editor/src/lib/arch/library.ts`.
3. **`sibambo-bomc-builder/service/addon_tools.py`:**
   - Tidak perlu menambah tool baru di tahap WP-04A (semua operasi katalog & tipe berjalan lewat `edit_model` yang sudah ada). Hanya perbarui teks deskripsi `TOOLS['edit_model']` dan `TOOLS['describe_scene']` agar menyebut `library` / `typeId` / `apply_type`.

### Contract 7 · Kontrak untuk Nazar (`apps/editor/src/lib/arch/inspector.ts`)
Jarwo mengekspor kontrak TypeScript murni (tanpa WASM/kernel, aman di main thread Svelte) untuk Panel Properti Editor setelah WP-19 merged:
```ts
export type PropertyFieldOrigin = 'override' | 'type' | 'element' | 'builtin';

export type InspectedMaterial = {
  materialId: string;
  name: string;
  category: string;
  rgba: readonly [number, number, number, number];
  opacity: number;
  builtIn: boolean;
  usedByTypeIds: string[];
  usedByElementCount: number;
  physical: Record<string, MeasuredValue>;
  notes: string | null;
};

export type InspectedAssemblyType = {
  typeId: string;
  name: string;
  elementKind: string;
  setKind: 'layer-set' | 'constituent-set' | 'profile-set';
  totalThicknessM: number | null;
  layers?: readonly { role: string; materialId: string; materialName: string; thicknessM: number; rgba: readonly [number, number, number, number] }[];
  constituents?: OpeningConstituents;
  profile?: ProfileSpec;
  source: string;
  confidence: ConfidenceLevel;
  usedByElements: { moduleId: string; elementId: string }[];
  notes: string | null;
};

export type InspectedElementProperties = {
  moduleId: string;
  elementId: string;
  kind: ArchElement['kind'];
  schemaMode: 'v2' | 'v3';
  typeId: string | null;
  typeName: string | null;
  assemblyType: InspectedAssemblyType | null;
  resolvedMaterials: Record<string, { materialId: string; name: string; rgba: readonly [number, number, number, number]; origin: PropertyFieldOrigin }>;
  overrides: Record<string, unknown>;
  dimensions: Record<string, number>;
  findings: readonly { code: string; severity: 'ERROR' | 'WARNING' | 'INFO'; message: string }[];
};

export function inspectArchLibrary(graph: BomcGraph): { schemaMode: 'none' | 'v2' | 'v3'; materials: InspectedMaterial[]; types: InspectedAssemblyType[] };
export function inspectElementProperties(graph: BomcGraph, moduleId: string, elementId: string): InspectedElementProperties | null;
/** Mengembalikan payload `changes[]` siap kirim ke worker `edit_model` sehingga edit UI 100% setara MCP. */
export function buildAssignTypeChanges(moduleId: string, elementIds: readonly string[], typeId: string | null): EditChange[];
export function buildSetMaterialChanges(material: ArchLibraryMaterial): EditChange[];
export function buildSetAssemblyTypeChanges(assemblyType: ArchAssemblyType): EditChange[];
```

---

## Invariants

1. **Kompatibilitas v2 tanpa perubahan paksa:** Setiap dokumen `sibambo-arch-v2` tetap lolos `validateAuthoringDocument` (`editable: true`), tidak berubah bytes-nya saat hanya dibuka, dan edit v2 murni tetap mempertahankan `schema: "sibambo-arch-v2"`.
2. **Golden determinism:** Digest SHA-256 pada `g10-cp5-bake-hashes.json` dan `g10-export-hashes.json` untuk **G1, G4, dan G8** tetap **identik bit-per-bit** di Bun, Node, dan Chromium.
3. **Kompatibilitas konsumen lama:** File `.bomc` hasil `sibambo-arch-v3` tetap dibuka dengan **0 error** oleh `sibambo-rooms` dan `sibambo-benchmark` tanpa mengubah kode konsumen; `WEB_SECTION_TYPES` tidak berubah.
4. **Batas selalu terlihat:** Tidak ada `BUDGET_EXCEEDED` di `arch/**` yang dilempar tanpa `{ limitName, current, max, remediation }`; tidak ada elemen, lapisan, atau properti yang dibuang diam-diam.
5. **Atomicity & Undo:** Kegagalan validasi atau bake di tengah batch multi-modul (termasuk saat `set_assembly_type` mere-bake banyak modul) membatalkan seluruh perubahan (0 perubahan tersisa); Undo setelah commit v3 (termasuk migrasi v2 → v3) mengembalikan graph identik ke state sebelum panggilan.
6. **Provenance wajib:** Tidak ada `ArchAssemblyType` atau `MeasuredValue` valid tanpa `source` non-kosong dan `confidence ∈ {'verified','medium','proposal'}`.
7. **Paritas UI ↔ MCP:** Semua edit properti UI melalui helper `inspector.ts` menghasilkan payload `edit_model` yang melewati validator, bake, dan Undo yang sama persis dengan agent MCP.

---

## Edge Cases and Failure Semantics

| Edge Case | Perilaku Wajib |
|---|---|
| Dokumen v2 dengan dua modul punya `materialId` sama tapi RGBA berbeda dimigrasi ke v3 | Fail-closed: `INVALID_GEOMETRY` (`reason: 'MATERIAL_COLLISION'`), tidak ada perubahan yang ditulis, sebutkan kedua `moduleId` di pesan. |
| `remove_library_material` pada material yang dipakai oleh `type` atau `element` | Tolak `INVALID_ELEMENT` dengan `detail.referencedBy` (daftar sampai 10 ID). |
| `remove_assembly_type` pada tipe yang masih dipakai elemen | Tolak `INVALID_ELEMENT` dengan `detail.referencedBy`. |
| `apply_type` dengan `typeId` wall diterapkan ke elemen `opening` | Tolak `INVALID_ELEMENT` (`elementKind` tidak cocok). |
| `set_assembly_type` mengubah tipe yang dipakai modul `detached` | Tolak `MODULE_DETACHED` (tidak memutus/menimpa edit manual owner secara diam-diam); sebutkan `moduleId` yang detached. |
| `apply_type` dengan `dryRun: true` digabung dengan op tulis lain di array `changes` | Tolak `INVALID_REQUEST` (`dryRun` hanya boleh menjadi satu-satunya op). |
| Total ketebalan `layers` pada tipe dinding ≠ `wall.thickness` (selisih > 1 mm) | Tidak memblokir baca; `check_model` melaporkan `WARNING` `TYPE_THICKNESS_MISMATCH` dengan saran nilai ketebalan total lapisan. |
| Batas `MAX_BAKED_FACES` (16,384) atau `MAX_ARCH_BYTES_V3` (2 MiB) terlampaui | Tolak `BUDGET_EXCEEDED` dengan `{ limitName, current, max, remediation }`; graph tidak berubah. |
| Dokumen v3 dibuka di Editor versi lama (v2) | Editor lama menolak fail-closed ke viewer-only (terbukti di EV2); geometri tetap tampil utuh. |

---

## Work Packages

Urutan eksekusi ketat lintas-WP (memperhatikan ketergantungan Nazar, Alvin, dan PR terbuka):

| WP | Judul | Ketergantungan | Risiko | Implementer / Review | Ringkasan Deliverable |
|---|---|---|---|---|---|
| **WP-19** | Rapikan fondasi UI Editor (`+page.svelte` → 6 komponen + command registry) | **PR #46 & PR #41 merged** | Sedang | Jarwo (setelah PR #46/#41 merged) · Review independen | Tampilan tidak berubah; semua tes Playwright lulus; tambah 1 tool dummy hanya sentuh registry + file tool. Setelah merged, file tampilan jadi milik Nazar. |
| **WP-04A** | Fondasi `arch` v3 (katalog material & tipe, migrasi v2→v3, batas 4× + error terstruktur, `edit_model` ops, `inspector.ts`) | **PLAN v1.1 disetujui Kais** (independen dari WP-19!) | Tinggi | Jarwo · Review independen (model setara Sol/Neon/Opus) | Implementasi Contract 1–5 & 7 di `apps/editor/src/lib/arch/**`; kontrak PR ke Alvin untuk `tools.ts` (`dryRun`). |
| **WP-04B** | Panduan Builder `materials.md` + tes lintas-repo + bukti EV2 ulang untuk `.bomc` v3 nyata | WP-04A merged | Rendah | Jarwo + Alvin (untuk `addon_tools.py` deskripsi) | Topik `materials` di Builder guide (dijalankan `guide-examples.test.ts`), uji baca `sibambo-rooms` & `sibambo-benchmark` pada `.bomc` v3 nyata. |
| **WP-13** | Dinding berlapis + bukaan detail (kusen berprofil, daun berpanel, kaca bertebal nyata, engsel, handle, jenis buka) + **Component Instancing Tahap 2** | WP-04A merged + sub-PLAN WP-13 disetujui Kais | Tinggi | Jarwo (geometri/arch) + kontrak kecil Alvin jika perlu | 1 perintah ubah kaca 1 jendela atau semua kusen lantai 1; 70+ bukaan detail sebagai component instances; denah 2D tetap sinkron; pintu tetap tertutup di 3D. |
| **WP-14** | Atap (pelana/perisai/miring + overstek/lisplang/talang), skylight/clerestory, tangga (+ bordes/railing), plafon (+ drop ceiling), elemen luar (kanopi, pagar, gerbang, planter) | WP-13 merged + sub-PLAN WP-14 disetujui Kais | Tinggi | Jarwo | Semua elemen baru memenuhi 6 kriteria "Selesai kalau" (CRUD `edit_model`/`describe_element`, sambungan tanpa celah, denah 2D, round-trip + golden parity, `check_model`, panduan teruji). |
| **WP-15** | Struktur (kolom, balok, sloof, ring balk, pondasi) | WP-14 merged (atau sejajar setelah WP-04A jika disetujui) + sub-PLAN WP-15 disetujui Kais | Sedang | Jarwo | Geometri prisma + atribut usulan dengan `source` & `confidence` wajib (bukan hitungan struktur; tanpa angka SNI karangan) + `check_model` rules. |

---

## Test and Verification Contract

| ID | Kategori | File Tes | Input / Aksi | Hasil Teramati yang Diharapkan | Negative Assertion |
|---|---|---|---|---|---|
| **V1** | STATIC | `bun tooling/testing/generate-arch-validators.ts --check` + `bun run check` | Semua schema JSON v2 & v3 | 0 error, 0 warning, validator sinkron dengan SHA-256 schema | Tidak ada `eval`/`new Function`/`require` di validator |
| **V2** | UNIT | `unit/arch/arch-v3-library.test.ts` | Buat 10 material + 5 tipe rakitan (`layer-set`, `constituent-set`), pasang `typeId` pada 4 dinding & 2 pintu, ubah 1 tipe lalu Undo | Semua elemen tersinkronisasi; `describe_element` menampilkan layers & `source`/`confidence`; Undo mengembalikan state awal byte-identical | `remove_library_material` / `remove_assembly_type` yang sedang dipakai gagal `INVALID_ELEMENT`; angka tanpa `source` ditolak |
| **V3** | UNIT | `unit/arch/arch-v3-migration.test.ts` | Buka dokumen v2 (G1, G4, G8); lakukan edit v2 murni; lalu lakukan edit v3 (`set_library_material`), lalu Undo; lalu Save+Reopen via `BomcWriter`/`readWebBomc` | Edit v2 tetap `sibambo-arch-v2`; edit v3 upgrade ke `sibambo-arch-v3` dengan `module.materials === []`; Undo kembali ke v2; Save+Reopen identik | Konflik `materialId` lintas modul saat migrasi gagal `MATERIAL_COLLISION` tanpa mutasi |
| **V4** | UNIT | `unit/arch/arch-v3-limits.test.ts` | Picu setiap batas (`ARCH_BYTES`, `ARCH_LIBRARY_BYTES`, `ARCH_MODULE_BYTES`, `ELEMENTS_PER_MODULE`, `BAKED_FACES_LIMIT`, `BAKED_POSITIONS_LIMIT`, `BAKED_TRIANGLES_LIMIT`) | Semua mengembalikan `BUDGET_EXCEEDED` dengan `detail.{limitName, current, max, remediation}` lengkap dan `current > max` | Tidak ada penolakan batas yang kosong `limitName`/`max`/`remediation` |
| **V5** | UNIT | `unit/arch/bake-managed-cp5.test.ts` & `golden-cp4.test.ts` (eksisting, tidak diubah) | G1, G4, G8 di Bun & Node | Semua lulus 100%, hash G1/G4/G8 tidak berubah, Bun = Node | Perubahan 1 bit pun pada G1/G4/G8 = FAIL |
| **V6** | UNIT | `unit/arch/inspector.test.ts` | `inspectArchLibrary`, `inspectElementProperties`, `buildAssignTypeChanges` pada dokumen kosong, v2, dan v3 dengan override | Origin (`override`/`type`/`element`/`builtin`) akurat; `changes` yang dihasilkan diterima `planEditModel` | `inspector.ts` tidak pernah mengimpor `kernel.ts` / WASM |
| **V7** | INTEGRATION | `unit/evidence/ev2-consumers.test.ts` (atau test consumer v3) | Ekspor `.bomc` v3 nyata berisi katalog + tipe + dinding + pintu, buka di `sibambo-rooms` & `sibambo-benchmark` | Kedua konsumen membuka dan merender dengan 0 error | Tidak ada perubahan di repo konsumen |
| **V8** | PERFORMANCE | Benchmark terukur (re-run EV4/EV5 pada implementasi nyata) | Modul v3 dengan 16K face & dokumen 256 mat/256 tipe | Validasi & write tetap dalam amplop EV4/EV5 (validasi < 1s, write < 2s) | Tidak ada regresi > 2× dibanding baseline EV4/EV5 |

---

## Expected Final Diff (WP-04A)

- **Editor (`sibambo-editor`):**
  - Baru: `src/lib/arch/library.ts`, `src/lib/arch/inspector.ts`, `src/lib/arch/schemas/arch-library-v3.schema.json`, `src/lib/arch/schemas/arch-module-v3.schema.json`, 2 file `*.validator.generated.js`, 4 file unit test baru di `unit/arch/`.
  - Diubah: `src/lib/arch/{schema,metadata,errors,bake,evaluate,patch,read-model,perception,findings,checks}.ts`, `src/lib/arch/schemas/edit-model.schema.json` + validatornya, `tooling/testing/generate-arch-validators.ts`.
- **Indikator scope drift (HARUS DITOLAK):**
  - Perubahan apa pun di `packages/bomc-document/**`, `src/lib/authoring/**`, `src/lib/agent/**`, `src/routes/+page.svelte`, `src/lib/arch/schemas/arch-module-v2.schema.json`, atau perubahan hash di `g10-cp5-bake-hashes.json` / `g10-export-hashes.json`.

---

## Checkpoints

- **CP1 (Schema & Library):** `library.ts`, schema v3, validator generated, `metadata.ts`, `errors.ts` selesai → V1, V4 (metadata limits) lulus; seluruh tes v2 eksisting masih 100% hijau.
- **CP2 (Evaluate, Bake, Patch & Migration):** `evaluate.ts`, `bake.ts`, `patch.ts` selesai → V2, V3, V4, V5 lulus; G1/G4/G8 identik di Bun & Node.
- **CP3 (Read, Checks, Inspector & Contracts):** `read-model.ts`, `perception.ts`, `findings.ts`, `checks.ts`, `inspector.ts` selesai → V6 lulus; full `bun test unit --timeout 30000` & `bun run check` 0 error; diff sesuai Expected Final Diff.
- **CP4 (Consumer Proof & Guide — WP-04B):** V7 (Rooms & Benchmark buka `.bomc` v3 nyata) + V8 lulus + `guide-examples.test.ts` lulus dengan topik `materials`.

---

## Stop Conditions

- **S1:** Hash golden **G1**, **G4**, atau **G8** berubah setelah implementasi WP-04A → **STOP**, jangan re-pin; cari penyebab kebocoran v3 ke jalur v2.
- **S2:** Dokumen `sibambo-arch-v2` lama gagal dibuka atau berubah menjadi read-only → **STOP**.
- **S3:** `sibambo-rooms` atau `sibambo-benchmark` gagal membuka file `.bomc` v3 nyata → **STOP**, laporkan bukti error.
- **S4:** Implementasi ternyata memaksa perubahan pada file milik Alvin (`authoring/model.ts`, `tools.ts`, `bomc-authoring.worker.ts`) di luar kontrak tertulis → **STOP**, tulis kontrak eksplisit untuk Alvin, jangan edit sendiri.
- **S5:** Validasi dokumen v3 di ceiling 2 MiB melebihi 2 detik atau menyebabkan lonjakan memori tidak wajar pada uji nyata → **STOP**, laporkan hasil ukur ke REVIEW/PLAN.
- **S6:** Branch `work/se-05/full-sync-20261113` bergerak dan menimbulkan konflik pada `arch/**` → **STOP**, laporkan.

---

## Manual Gates

| ID | Pemilik | Langkah | Hasil Diharapkan |
|---|---|---|---|
| **M-V3-1** | Kais | Buka file `.bomc` v2 lama di Editor v3, pastikan masih editable dan tampilan identik; simpan ulang / jalankan 1 edit material katalog via MCP/UI, lalu buka file `.bomc` v3 hasil simpan di Editor, Rooms, dan Benchmark. | v2 terbuka utuh; v3 terbuka & editable di Editor, dan tampil 3D identik tanpa error di Rooms & Benchmark. |
| **M-V3-2** | Kais | Uji perilaku agent nyata (dengan klien & model pilihan Kais) mengubah 1 tipe rakitan untuk mengganti material beberapa elemen sekaligus, lalu tekan Undo di Editor. | Semua elemen bertipe sama berubah serentak; 1× Undo mengembalikan semuanya bersih. |
| **M-V3-3** | Alvin & Nazar | Review tanda tangan kontrak `Contract 6` (Alvin: `dryRun` & deskripsi `addon_tools.py`) dan `Contract 7` (Nazar: `inspector.ts` untuk Panel Properti). | Kedua pemilik mengonfirmasi kontrak cocok dengan kebutuhan WP-07/MCP dan desain UI Editor. |

---

## Executor Completion Report Requirements

Tutup WP-04A dan WP-04B dengan `IMPLEMENTATION_SUMMARY_YYYY-MM-DD_SIB-EDITOR-DETAIL-001_v2.0.md` yang wajib memuat:
1. Daftar exact file berubah + SHA commit + link PR (tidak merge sendiri).
2. Penyimpangan material dari PLAN (bila ada).
3. Semua tes yang dijalankan (V1–V8) + angka hasil exact + keterbatasan (tanpa LLM test).
4. Perbandingan diff aktual vs Expected Final Diff.
5. Klaim yang belum terverifikasi (termasuk M-V3-1…M-V3-3).
6. **User Test Card** di bagian akhir (apa yang berubah, cara menyalakan, apa yang dilihat, cara melapor).

---

## Final Quality Gate for the Planner

### Adversarial Self-Review
1. *Bisakah implementer lemah tanpa sengaja memigrasi dokumen v2 saat dibuka sehingga merusak M2 atau G1/G4/G8?* → Ditutup oleh **D5**, **Contract 3**, **Contract 4**, **Invariant 1 & 2**, dan **Stop Condition S1/S2**.
2. *Bisakah implementer menaruh `arch` v3 di BOMC section baru karena mengira root label terbatas 512 KiB?* → Ditutup eksplisit oleh **D1**, **Forbidden `packages/bomc-document/**`**, dan bukti **EV1/EV2/EV5**.
3. *Bisakah implementer tetap melempar `budgetExceeded('BAKED_FACES_LIMIT')` tanpa `current`/`max`/`remediation`?* → Ditutup oleh **D6**, **Contract 2**, dan tes **V4** yang memeriksa semua 7 batas.
4. *Bisakah `inspector.ts` secara tidak sengaja menarik `manifold-3d` WASM ke bundle main thread?* → Ditutup oleh **Contract 7** dan negative assertion **V6**.
5. *Bisakah `set_assembly_type` merusak modul yang sedang `detached`?* → Ditutup eksplisit di **Edge Cases** (tolak `MODULE_DETACHED`).
6. *Bisakah implementer mengedit file milik Alvin (`tools.ts` / `model.ts`)?* → Ditutup oleh **Change Surface** + **Contract 6** + **Stop Condition S4** (dan batas `MAX_DOCUMENT_MATERIALS = 512` sengaja dijaga agar `authoring/model.ts` tidak perlu disentuh).

### Status Kelayakan Delegasi
- **WP-04A & WP-04B:** siap dibekukan sebagai **FROZEN — SAFE FOR LOWER-CAPABILITY EXECUTION** *segera setelah* Kais menyetujui 5 keputusan di bawah.
- **WP-13, WP-14, WP-15:** **BELUM FROZEN** (butuh sub-PLAN per WP untuk geometri detail, denah 2D, dan katalog spesifikasi terverifikasi setelah WP-04A merged).

---

## Daftar Keputusan yang Perlu Disetujui Kais

Mohon persetujuan atau koreksi Kais atas 5 keputusan berikut agar PLAN v1.1 dapat dibekukan (`FROZEN`) dan WP-04A mulai dikoding:

1. **Tempat penyimpanan & batas baru (D1, D3):** Tetap di root instance label (`sibambo-arch-v3`) tanpa menambah section BOMC baru, dengan batas baru terukur: `MAX_ARCH_BYTES = 2 MiB`, `MAX_LIBRARY_BYTES = 512 KiB` (256 material, 256 tipe), `MAX_MODULE_CANONICAL_BYTES = 128 KiB` (256 elemen/modul), `MAX_BAKED_POSITIONS/FACES/TRIANGLES = 32768 / 16384 / 65536`. **Setuju?**
2. **Waktu migrasi v2 → v3 saat Save BOMC (D5):**
   - **Opsi A (Disarankan):** Dokumen v2 tetap v2 saat dibuka dan saat edit v2 biasa; upgrade otomatis ke v3 saat pengguna/agent memakai fitur katalog/tipe (`edit_model` op v3) **DAN** opsional upgrade ke v3 saat Save BOMC (memerlukan 1 baris pemanggilan `upgradeGraphArchV2ToV3` oleh Alvin di `bomc-authoring.worker.ts`).
   - **Opsi B:** Hanya upgrade saat memakai fitur v3 (Save BOMC pada dokumen v2 murni tetap menyimpan v2).
   - Mana yang Kais pilih?
3. **Strategi batas face (D4):** Kombinasi 2 tahap — naikkan batas single-mesh 4× di WP-04A (`16,384` face, 599 ms validate di ceiling) **+** component instancing untuk rakitan berulang di WP-13 (`18.8×` lebih cepat & `13.8×` lebih kecil pada 70 bukaan), **menolak** auto-split modul. **Setuju?**
4. **Permukaan MCP (D9):** Menambah 5 op baru di dalam `edit_model` (`set_library_material`, `remove_library_material`, `set_assembly_type`, `remove_assembly_type`, `apply_type` dengan `dryRun`) + memperluas `describe_scene`/`describe_element`/`check_model`, **tanpa** menambah top-level tool baru di tahap WP-04A. **Setuju?**
5. **Urutan WP (D11):** `WP-19` (segera setelah PR #46 & #41 merged) → `WP-04A/B` (fondasi v3, dapat berjalan sejajar begitu PLAN disetujui) → `WP-13` (dinding berlapis, bukaan detail + instancing) → `WP-14` (atap, tangga, plafon, elemen luar) → `WP-15` (struktur). **Setuju?**
