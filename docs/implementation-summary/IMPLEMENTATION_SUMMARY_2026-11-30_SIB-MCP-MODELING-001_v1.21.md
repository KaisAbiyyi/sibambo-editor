# IMPLEMENTATION SUMMARY — SIB-MCP-MODELING-001 WP11 Launcher, Playground, Sessions & README

ID **SIB-MCP-MODELING-001** · Version **1.21** · Date **2026-11-30 (Asia/Jakarta)** · Status **WP11 IMPLEMENTED · LOCAL VERIFICATION PASS (732/732) · DRAFT PR OPENED FOR INDEPENDENT REVIEW · PR not merged, not self-approved · WP12 not started**.

- **Governing plan:** [v2.3](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-11-15_SIB-MCP-MODELING-001_v2.3.md) (§C17, §P3–P6, §Invariants 11–12, §WP11, T-L1…T-L5) alongside [v1.0](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-11-14_SIB-MCP-MODELING-001_v1.0.md) (§C18 & §Manual Gates).
- **Supersedes:** [v1.20](IMPLEMENTATION_SUMMARY_2026-11-30_SIB-MCP-MODELING-001_v1.20.md) for current WP11 implementation state.
- **Implementor:** Nazar (Antigravity session for owner Kais). **Independent reviewer: Claude Sonnet 5.5 (High) / owner-designated reviewer. The implementor does not approve or merge.**

## 1. Identity

| Item | Value |
|---|---|
| Base | `abacf3906bfdf6c85983a3856663adac85baaf35` (tip of `origin/work/se-05/full-sync-20261113`, including WP9 #34 and WP10 #35/#36) |
| Branch | `work/mcp-modeling-001/wp11-launcher-sessions` |
| Implementation commit | `9dc3971100a9cd5500b6cc6c459c663dc3525bb8` (`9dc3971`) |
| Publication HEAD | The docs-only commit adding this file (recorded on Draft PR) |
| Deployment / Builder | None (`sibambo-bomc-builder/**` untouched) |

## 2. Work package status

| WP | Status |
|---|---|
| **WP11** | **Review — Ready for Independent Review** (Draft PR against `work/se-05/full-sync-20261113`) |
| **WP12** | **Not started** |

## 3. Changed files

| File | Change |
|---|---|
| `tooling/local-demo/lib.mjs` (new) | Modular helper library for path validation (`C:` refusal & `D:` export guard), default Windows `builder-v2` Python lookup, secret-free playground registration (`syncPlayground` writing `.mcp.json` & `codex-mcp.toml.txt` only on diff; `CLAUDE.md`/`AGENTS.md` non-destructive warning), stop cleanup (`cleanupDiscoveryOnStop`), and JSONL session reading/formatting (`discoverSessions`, `findSession`, `formatSessionList`, `formatSessionShow`, `exportSession`) |
| `tooling/local-demo/launch.mjs` | Updated for WP11 C17: `--python` default (`D:\projects\sibambo\outputs\venvs\builder-v2\Scripts\python.exe` if present), `--playground` (default `D:\projects\sibambo\playground`), `--record-root` (default `D:\projects\sibambo\outputs\mcp-sessions`), `--no-record`, `--clients` (`claude-code,codex,other`), `--help`; passes `--clients` & `--record-root`/`--no-record` to `service.local_demo`; removes discovery secrets on stop while preserving playground |
| `tooling/local-demo/sessions.mjs` (new) | Read-only CLI `list [--date YYYY-MM-DD]`, `show <session8>` (with findings totals), and `export <session8> --out <D:path>` (refuses `C:` / non-`D:` on Windows) |
| `tooling/local-demo/README.md` | Rewritten in Indonesian covering loopback limits, start command, model create/open & **Hubungkan agent** + **Denah**, one-time Claude Code / Codex registration (no playground `CLAUDE.md`/`AGENTS.md`), free testing, session reporting (`sessions.mjs`), Save ownership, troubleshooting, and `legacy/` note |
| `tooling/local-demo/legacy/{run-agent,live-acceptance,restart-check}.mjs` + `legacy/README.md` | Moved legacy v1.6 harnesses via `git mv` with `"Historical v1.6 harness, not a v2.x gate."` header |
| `apps/editor/unit/launcher/launcher-cp11.test.ts` (new) | Automated tests `T-L1…T-L5` + `launch.mjs --help`, legacy move, and Indonesian README checks |

Unchanged: `apps/editor/src/**`, `packages/**`, schemas/validators, `.github/workflows/**`, `sibambo-bomc-builder/**`.

## 4. Qualification evidence (`9dc3971`)

Environment: Windows 11 · `TEMP`/`TMP` on `d:\Project tim\Sibambo\tmp` · Bun `1.4.4` · Node `v22.20.0`.

1. **CLI smoke checks (`--help`):** `node tooling/local-demo/launch.mjs --help` and `node tooling/local-demo/sessions.mjs --help` exit `0` with documented options.
2. **SvelteKit sync & typecheck (`bun run check`):** PASS (`svelte-check found 0 errors and 0 warnings`).
3. **Validator check (`bun ../../tooling/testing/generate-arch-validators.ts --check`):** PASS.
4. **Full unit test suite (`bun test ./unit`):** **732 pass, 0 fail, 20 930 expect() calls across 64 files** (including all `T-L1…T-L5` tests in `unit/launcher/launcher-cp11.test.ts`).
5. **Production build (`bun run build`):** PASS (`@sveltejs/adapter-node ✔ done`).
6. **CP4 & CP5 golden determinism (`verify-g10.ts` & `verify-g10-cp5.ts --compare`):** PASS across Bun `1.4.4` and Node `v22.20.0` (`peerOk: true`).
7. **Manual Owner Gates (`O-1…O-8`) & Notion Sync:** `PENDING` / `NOT_RUN` (implementor never runs an LLM client or claims OWNER rows; Notion MCP not installed).

## 5. User Test Card (for Owner Free Testing)

1. **Start:** `node tooling/local-demo/launch.mjs` (or pass `--python <path>` if venv is elsewhere), wait for `LOCAL DEMO READY`.
2. **Editor:** Open `http://localhost:5175` → **New** or open authoring `.bomc` → **Extensions → Agent…** → **Masuk (demo lokal)** → **Hubungkan agent**. Verify **Denah** button also opens the 2D view.
3. **Agent CLI (once in terminal):** `cd D:\projects\sibambo\playground && claude` (approve project MCP `sibambo`; select any model via `/model`), or copy `D:\projects\sibambo\playground\codex-mcp.toml.txt`.
4. **Test freely & report:** Ask the agent to model/check/floor-plan without manual guides, edit/undo alongside it in the Editor, and list/export recorded logs with `node tooling/local-demo/sessions.mjs list` / `show <session8>`.
