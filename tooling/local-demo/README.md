# Demo Lokal Sibambo: Add-On MCP + Live Editor

Dokumen panduan owner untuk pengujian bebas **SIB-MCP-MODELING-001** (Claude Code & Codex terhubung langsung ke dokumen Editor yang sedang Anda buka).

> **Batas yang jujur.** Service relay, jembatan MCP, dan Editor berjalan lokal pada alamat loopback (`127.0.0.1` / `localhost`). Gunakan mode ini untuk pengujian lokal. *Inferensi model* Claude/Codex tetap menggunakan akun cloud Anda (membutuhkan internet). Secara default, aturan mesin owner menyimpan data lokal di **D:** dan menolak path di `C:`. Pada mesin lain, set `SIBAMBO_ALLOW_ANY_DRIVE=1` atau jalankan launcher dengan `--allow-any-drive` agar drive mana pun diizinkan dan default Windows mengikuti folder workspace.

---

## 1. Prasyarat

- Windows dengan Node `>= 22`, Bun, serta CLI `claude` dan/atau `codex` sudah login.
- Checkout `sibambo-bomc-builder` sejajar dengan repo ini dan environment Python `builder-v2` (default otomatis di Windows bila ada: `D:\projects\sibambo\outputs\venvs\builder-v2\Scripts\python.exe`, atau gunakan `--python <path>` / env `SIBAMBO_PYTHON`).
- Jalankan `node tooling/local-demo/launch.mjs --help` untuk melihat seluruh opsi CLI.

---

## 2. Memulai Layanan & Membuka Editor

Dari root repo `sibambo-editor`:

```powershell
node tooling/local-demo/launch.mjs
```

Untuk Windows tanpa drive `D:`, letakkan venv di `<workspace>\outputs\venvs\builder-v2` lalu jalankan:

```powershell
node tooling/local-demo/launch.mjs --allow-any-drive
```

Atau tentukan interpreter Python / direktori khusus:

```powershell
node tooling/local-demo/launch.mjs --python D:\projects\sibambo\outputs\venvs\builder-v2\Scripts\python.exe --clients claude-code,codex
```

Ketika siap, terminal menampilkan **`LOCAL DEMO READY`**, URL Editor (`http://localhost:5175`), direktori playground (`D:\projects\sibambo\playground`), lokasi rekaman sesi, dan folder brief SILABS (`Brief SILABS: …`, default `D:\projects\sibambo\outputs\silabs-briefs`; ubah dengan `--brief-root <dir>`).

---

## 2a. Onboarding SILABS

Aplikasi onboarding (repo `silabs-generator` di sebelah repo ini) menanyakan cerita rumah, lokasi, dan program ruang, lalu menyimpan brief ke folder brief SILABS. Jalankan di terminal lain:

```powershell
cd ..\silabs-generator; bun install; bun run dev
```

Buka `http://127.0.0.1:5176`. Setelah owner menekan **Mulai desain**, agent membaca brief itu dengan tool `read_brief` (tanpa Editor pun bisa).

---

## 3. Membuat / Membuka Model & **Hubungkan agent**

1. Buka `http://localhost:5175` di browser.
2. Buat model baru (**New**) atau buka file `.bomc` yang ingin dikerjakan dalam mode authoring.
3. Buka menu **Extensions → Agent…**:
   - Pertama kali: tekan **Masuk (demo lokal)** (login loopback tanpa Auth0).
   - Tekan **Hubungkan agent** sampai status **Relay: connected**.
   - Kontrol owner selalu tersedia:
     - **Jeda agent / Lanjutkan agent**: menolak sementara tool tulis agent (tool baca tetap diizinkan).
     - **Aktivitas (50 terakhir)**: log real-time setiap panggilan tool, durasi, serta hasilnya.
     - **Denah**: membuka panel Denah 2D interaktif (bisa dipakai kapan saja, bahkan tanpa agent terhubung), memilih modul, mengubah tinggi potong (`0.10–3.00 m`), dan menekan **Unduh SVG**.
4. **Penyimpanan dokumen adalah hak owner**: agent tidak memiliki tool `save`/`export` — simpan `.bomc` Anda sendiri melalui tombol **Save**. Anda juga selalu bisa menekan **Ctrl+Z** / Push/Pull di Editor.

---

## 4. Registrasi Agent (Sekali Pakai, Tanpa Rahasia)

Launcher membuat file konfigurasi stabil dan bebas rahasia di `D:\projects\sibambo\playground\`:

- **Claude Code:**
  ```powershell
  cd D:\projects\sibambo\playground
  claude
  ```
  Jika Claude Code meminta konfirmasi saat pertama kali dibuka, setujui **project MCP server `sibambo`**. Anda bebas memilih model via `/model`. Launcher juga mencetak perintah opsional `claude mcp add --scope user ...` untuk pendaftaran global secara manual.

  Launcher menulis `.claude/settings.json` di playground agar Claude Code mengizinkan server dan tool `sibambo` tanpa prompt izin per tool. Gunakan `--no-agent-permissions` saat menjalankan launcher untuk melewati penulisan atau pembaruan izin itu.

- **Codex:**
  Salin isi `D:\projects\sibambo\playground\codex-mcp.toml.txt` ke konfigurasi Codex MCP Anda (`slot = "codex"`).

- **Antigravity:**
  Buka folder `D:\projects\sibambo\playground` sebagai workspace di Antigravity. Antigravity membaca `.agents\mcp_config.json` yang ditulis launcher (`slot = "antigravity"`); setujui server **`sibambo`** ketika diminta.

> **Catatan `CLAUDE.md` / `AGENTS.md`:** Playground sengaja **tidak** berisi file prompt `CLAUDE.md` atau `AGENTS.md`. Jika ada di playground, launcher menampilkan peringatan dan **tidak menghapusnya**; sebaiknya pindahkan/hapus agar agent belajar penuh dari MCP `read_guide()`.

---

## 5. Free Testing, Rekaman Sesi & Pelaporan

- **Free testing:** Di terminal Claude Code / Codex, beri instruksi bebas (mis. *"bangun rumah 1 lantai ukuran 6x8m dengan teras, ruang tamu, 2 kamar tidur, lalu periksa hasilnya dengan check_model dan get_floor_plan"*).
- **Lokasi rekaman otomatis:** Semua panggilan tool dicatat ke `D:\projects\sibambo\outputs\mcp-sessions\<YYYY-MM-DD>\<slot>-<HHMMSS>-<session8>.jsonl` (tanpa token/secret; nonaktifkan sementara dengan `--no-record`).
- **Melihat & melaporkan sesi:**
  ```powershell
  node tooling/local-demo/sessions.mjs list
  node tooling/local-demo/sessions.mjs show <session8>
  node tooling/local-demo/sessions.mjs export <session8> --out D:\projects\sibambo\outputs\laporan-sesi.jsonl
  ```
  Kirimkan ID `<session8>` atau file hasil `export` ketika melaporkan temuan. Secara default tujuan export di Windows harus di `D:`. Untuk workspace di drive lain, set `$env:SIBAMBO_ALLOW_ANY_DRIVE = '1'` pada shell yang menjalankan `sessions.mjs`. Flag launcher hanya berlaku pada proses launcher dan turunannya.

Menghentikan launcher (`Ctrl+C`) akan mematikan service/Editor dan menghapus file rahasia sementara (`private/bridge-*.json`), namun **tetap menyimpan** konfigurasi playground di `D:\projects\sibambo\playground\` serta log sesi di `outputs\mcp-sessions\`.

---

## 6. Troubleshooting

| Gejala / Kode | Arti & Tindakan |
|---|---|
| `SERVICE_OFFLINE` | Service relay lokal belum berjalan; jalankan `node tooling/local-demo/launch.mjs`. |
| `EDITOR_OFFLINE` | Belum ada tab Editor yang menekan **Hubungkan agent**; buka Editor dan hubungkan ulang. |
| `NO_EDITABLE_DOCUMENT` | Editor masih kosong atau dalam mode viewer-only; buat model baru (**New**) atau buka `.bomc` authoring. |
| `PAUSED_BY_OWNER` | Anda sedang menekan **Jeda agent** di panel Agent; klik **Lanjutkan agent** jika ingin mengizinkan edit lagi. |
| `MODULE_DETACHED` | Anda mengubah mesh di dalam grup terkelola secara manual; tekan Undo pada edit tersebut bila ingin agent mengedit modul arsitektur itu lagi, atau biarkan sebagai freeform. |
| Port `8765` atau `5175` sibuk | Tutup proses lama, atau pakai `--replace-task-owned` bila berasal dari launcher sebelumnya. |
| Peringatan `CLAUDE.md` / `AGENTS.md` | Hapus atau pindahkan file tersebut dari `D:\projects\sibambo\playground` supaya perilaku agent murni dipandu oleh `read_guide()`. |

*(Skrip lama v1.6 dipindahkan ke `tooling/local-demo/legacy/` sebagai arsip historis dan bukan gate v2.x.)*
