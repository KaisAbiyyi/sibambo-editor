# IMPLEMENTATION SUMMARY — SIB-MCP-MODELING-001 WP12

**Version** 1.23 · **Date** 2026-12-05, Asia/Jakarta · **Status** CP12 local checks passed in override mode. Strict C-drive fixture failures are documented below. Exact-head hosted CI and independent review are recorded in the Draft PR.

- Governing [plan v2.3](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-11-15_SIB-MCP-MODELING-001_v2.3.md), with [v2.4 G9](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-11-15_SIB-MCP-MODELING-001_v2.4.md), [v2.5](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-11-15_SIB-MCP-MODELING-001_v2.5.md), [v2.6 WP8A](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-11-28_SIB-MCP-MODELING-001_v2.6.md) and [v2.7 WP12 interaction](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-12-05_SIB-MCP-MODELING-001_v2.7.md#wp12-interaction-amends-v23-wp12).
- Continues [WP11 summary v1.21](IMPLEMENTATION_SUMMARY_2026-11-30_SIB-MCP-MODELING-001_v1.21.md) and [WP11A summary v1.22](IMPLEMENTATION_SUMMARY_2026-12-05_SIB-MCP-MODELING-001_v1.22.md). The earlier WP12 blocked draft remains a local receipt.
- Implementor Codex on Windows. Both fetched integration tips matched the handoff. Editor branch `work/mcp-modeling-001/wp12-e2e-publication` started at `f92f57327f09f8bd2b1c52352672e0eab35f165c`. Read-only Builder ran detached at `01e243f749f67a89f4f0bea40c7b885b17b1420c`.

## Work packages

The historical identities below come from the integrated history and prior summaries.

| Package | Status | Commit or PR |
| --- | --- | --- |
| WP0 Process and plan | Done | Editor `9965b3a` |
| WP1 Kernel and encoding evidence | Done | Editor `1315b0b`. E-K1 passed and E-L1 documented the old encoding rejection. |
| WP1A Admission-compatible encoding | Done | Editor `5ec4e47`. E-L2 passed. |
| WP2 Relay and recorder | Done | Builder [#95](https://github.com/KaisAbiyyi/sibambo-bomc-builder/pull/95), `02b4749` |
| WP3 Editor bridge and worker | Done | Editor #25, `5606f26` |
| WP4 Architectural kernel | Done | Editor #26, `7dac5bd` |
| WP5 Topology and bake | Done | Editor #27, `13b0fc8` |
| WP6 Edit and undo | Done | Editor #28, `1b3bf09` |
| WP7 Freeform operations | Done | Editor #29, `33645ae` |
| WP8 Perception and checks | Done | Editor #30, `1e8c828` |
| WP8A Slab tolerance | Done | Editor #33, `0844a76` |
| WP9 Denah | Done | Editor #34, `cee506a` |
| WP10 Guide and examples | Done | Editor #35/#36, `091b194`/`abacf39`. Builder #98/#99, `44d4160`/`3a312fb`. |
| WP11 Launcher and session tools | Done | Editor #37, `6401b83` |
| WP11A Drive policy | Done | Editor #39, `f92f57327f09f8bd2b1c52352672e0eab35f165c`. Builder #101, `01e243f749f67a89f4f0bea40c7b885b17b1420c`. |
| WP12 Browser evidence, owner card and handoff | Local qualification passed | Editor publication SHA and hosted verdict recorded in the Draft PR. |

## Checks and receipts

Windows C-only, Bun **1.4.4**, Node **22.22.3**, Python **3.13.7**, headless Playwright Chromium **149.0.7827.55**. The process opt-in was exactly `SIBAMBO_ALLOW_ANY_DRIVE=1` except for the explicitly strict unit run. The spec inherits the setting. Its launcher run root, playground and recorder go under a separate `<workspace>/scratch/wp12/local-demo-*` directory for each invocation. Process TEMP/TMP and the browser install were placed under `scratch/wp12`.

| Check | Mode | Result |
| --- | --- | --- |
| Builder venv `import mcp, uvicorn, jwt, jsonschema` and Editor `bun install --frozen-lockfile` | Override | Exit 0 on both, existing locked dependencies. |
| `bun test ./unit/launcher` | Override | **12 pass, 0 fail, 0 skip**, 107 assertions. |
| `bun test ./unit` | Override | Runs 1 and 2 each had **737 pass, 1 fail, 0 skip**, with a different M4 build-identity case exceeding the existing Windows timeout on each run. Final run **738 pass, 0 fail, 0 skip**, 20,950 assertions in 64 files. |
| `bun test ./unit` | Strict | First run **733 pass, 5 fail, 0 skip**. Final run **734 pass, 4 fail, 0 skip**, 20,914 assertions in 64 files. Only T-L1/T-L3/T-L4/T-L5 were affected, by their intentionally strict C-drive fixture paths. |
| `bun test ./unit/editor/build-identity.test.ts` | Override and strict | **3 pass, 0 fail, 0 skip** in each focused retry, unchanged timeout. |
| `bun run check` and `bun run build` | Override | **0 errors / 0 warnings** from Svelte check. Successful Node adapter production build. Vite emitted existing bundle advisories. |
| `bun ../../tooling/testing/generate-arch-validators.ts --check` | Override | Three validator hashes matched. |
| `bun unit/arch/fixtures/verify-g10.ts` and its existing Node bundle recipe | Override | G1/G4/G8 all match their pins and each other. |
| `bun unit/arch/fixtures/verify-g10-cp5.ts` and the Node bundle with `--compare <Bun JSON>` | Override | G1/G4/G8 baked mesh hashes matched, `peerOk: true`. Both Node runners were created by `bun build --target=node --external manifold-3d`. |
| `bun x playwright test --config playwright.agent-addon.config.ts` | Override | First run **5 pass, 1 fail, 1 did not run**. Final run **7 pass, 0 fail, 0 skip**. Both used a fresh production build via the launcher. |
| `run-se05.ts`, `se05-acceptance.ps1` | NOT_RUN | Out of the WP12 suite per v2.7 and retain D-drive requirements on Windows. |

Bun/Node G10 digests, pinned and identical:

| Fixture | Export | CP5 bake |
| --- | --- | --- |
| G1 | `efff22ffc92b11d2b0df3a940104136466bcd4c29bbb8ff35a244b17ff9a04e0` | `63aac6fd8651c3f9cce3ac22441b91b2ebe0111a29dcb1975dbe85d3813a170b` |
| G4 | `7e4508b59ad46cdf18ff0da2d4bad5db641ee2bf7bc7875587578addf6844e8b` | `0ec88fe09436ea1c8300ab58d6f8a55bfea680590cdea0b464ecdbe118bbecc0` |
| G8 | `f4cf6e13f35f246f5daa95ba62fce86d4556760d24b6bb62399e74bb9e5615ec` | `89441c782db90984e7c65d5b59ddde438792b754fb3b041c6780d273237d2b31` |

## Browser evidence

| Case | Production observation |
| --- | --- |
| T-I1 | Local one-click sign-in, New BOMC in authoring mode and `Relay: connected`. The real Python SDK spawned the Builder stdio bridge and listed the ten expected tools. |
| T-I2 | Actual discovery-backed `edit_model` advanced revision 0→1. G3 reported one managed group with one occurrence, 10 faces and 24 hard edges. |
| T-I3 | The door advanced revision 1→2, with one managed group and 72 hard edges. |
| T-I4 | Owner Ctrl+Z advanced revision 2→3, restored 24 hard edges and brought the opening count back to zero. The scene description matched the original room after excluding document revision. |
| T-I5 | With the door restored, Denah showed one wall `path.poche`, the exact `12.00 m²` area, and one door arc with radius 0.825 m. |
| T-I6 | Downloaded bytes reopened as a writable BOMC. The scene text was identical excluding only the document revision in the first line. The observed reopened revision was 4. |
| T-I7 | The old tab showed `Relay: superseded`. The old tab then reloaded, reopened the saved file and reconnected. The second tab was superseded and the relay read one managed group with one occurrence and zero freeform groups. |

**Test-side retry.** The first T-I6 attempt assumed OPEN reset the document number to 0. The production BWEB reader restores the saved revision from section 241, and the observed reopened value was 4. The retry replaced the unrequested zero assertion with a numeric revision check and preserved the full normalized text comparison. No timeout changed. There were no deviations from the frozen acceptance criteria.

Both runs ended with **0 observed orphan processes**, **0 active launcher-tree processes**, **0 discovery files**, launcher exit 0 and no forced stop. The launcher subtree was counted via a Windows Job Object. Browser reports and cleanup receipts stay in `<workspace>/scratch/wp12/`. The owner screenshots are `<workspace>/outputs/2026-12-05/mcp-addon-p1/g3-room-edges.png` and `g3-denah.png`. Visual acceptance remains with the owner. T-B5 in the unit suite verifies the projected edge vertices.

## Historical engineering evidence

**G9, amended.** Shortening the north wall 0.02 m at the east end permits the write. Wall solids still overlap, so `enclosed:true`. The centrelines end 0.02 m apart, beyond JOIN_TOL, so `authoredEnclosed:false`. The exported mesh is byte-identical to the evaluation without the space. CP8 reports `WALL_GAP` with fix `(4.000,3.000)`. [Plan v2.4 A1](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-11-15_SIB-MCP-MODELING-001_v2.4.md#a1--g9-replaces-the-g9-line-of-golden-geometry)

- **E-K1 historical PASS.** `manifold-3d@3.5.5` uses `Module()/setup()`, `CrossSection.ofPolygons/union/area/toPolygons`, `Manifold.extrude/translate/union/difference/asOriginal`, `getMesh` run attribution, `slice` and `delete`. `warpBatch` returned Float64 positions in Float32 mesh vertex order. Runtime WASM was 542,744 B (208.7 kB gzip) and the Vite worker chunk was 47.2 kB. Two Bun runs and four Chromium workers agreed on Float32 position, triangle-index and snapped Float64 position hashes. Receipt SHA prefixes are `58f44f7b`, `76363e24`, `86d3fa89`. The room/door case was 41 vertices, 82 triangles and 5.386500215 m³. Median was 3.4–3.8 ms in Bun and 2.8–3.2 ms in Chromium. The historical run used a standalone full-CSP Vite harness. [Summary v1.0](IMPLEMENTATION_SUMMARY_2026-11-15_SIB-MCP-MODELING-001_v1.0.md)
- **E-L1 historical rejection and E-L2 resolution.** BOMC round-tripped a 65,536 B label in a 67,464 B file. Editor authoring admission rejected v2.0 encoding at material, container, face and extra root-key boundaries. Convention **B1** uses module-local Z-up and a column-major `CONVENTION × transform` instance matrix, mapping `(x,y,z)` to `(x,z,−y)` in Editor. E-L1 receipt SHA prefix is `dc593b5e`. E-L2 passed with the admitted container/material/face encoding and validated `arch` key. The 64-module, 466,280 B validation took a median 8.27 ms in Bun. [Summary v1.0](IMPLEMENTATION_SUMMARY_2026-11-15_SIB-MCP-MODELING-001_v1.0.md) · [Summary v1.1](IMPLEMENTATION_SUMMARY_2026-11-15_SIB-MCP-MODELING-001_v1.1.md)

## User Test Card

**Owner Kais.** Run `node tooling/local-demo/launch.mjs` from Editor. On a non-D machine use `node tooling/local-demo/launch.mjs --allow-any-drive`. At **LOCAL DEMO READY**, open `http://localhost:5175`. Create a BOMC or open one in authoring mode, then choose **Extensions → Agent… → Masuk (demo lokal) → Hubungkan agent**.

Use the playground path shown in the launcher. Approve the project MCP server `sibambo` in your chosen client or follow the generated `codex-mcp.toml.txt` instructions. Use your own model and instructions. Keep the Editor tab open and Save from the Editor. [Launcher guide](../../tooling/local-demo/README.md)

| Gate | Owner | Expected result | Status |
| --- | --- | --- | --- |
| O-1 | Kais | Own MCP client and model connect to the open authoring document. | PENDING |
| O-2 | Kais | The agent builds a free-form model in that document. | PENDING |
| O-3 | Kais | Corners and T-junctions join where intended. | PENDING |
| O-4 | Kais | Hard edges look as expected in the viewport. | PENDING |
| O-5 | Kais | Push/Pull, Undo, Save and reopen work on the agent-built geometry. | PENDING |
| O-6 | Kais | Denah agrees with the 3D model. | PENDING |
| O-7 | Kais | The agent accurately describes the scene, checks and current selection. | PENDING |
| O-8 | Kais | The recorded session can be retrieved and handed back via `sessions.mjs`. | PENDING |

Report the session ID and observations using `node tooling/local-demo/sessions.mjs list` and `show <session8>`. On non-D machines set `SIBAMBO_ALLOW_ANY_DRIVE=1` in that shell for the workspace defaults and export. Include `--record-root <dir>` when using custom paths. Joins stay within one module. Phase 1 does not provide scripting or a general roof, stair or ornament library.

## Scope, publication and remaining gates

- Editor diff matches WP12's expected test-only surface. The four additions are `apps/editor/tests/agent-addon.spec.ts`, `apps/editor/playwright.agent-addon.config.ts`, `tooling/testing/agent-addon-relay.py` and this summary. Builder ran from the pinned detached tip with a clean tree. There were no production, launcher, workflow, schema, BOMC format, or global client config edits. WP11 follow-ups M1 and M2 were outside scope.
- The Draft PR targets `work/se-05/full-sync-20261113`. Hosted exact-head results belong in the PR. The existing hosted jobs omit both `unit/launcher` and the WP12 Playwright spec. Notion was unavailable in this session.
- The parent objective is agent modeling in the owner's Editor document with shared Undo and writable BOMC Save/reopen. WP0–WP11A landed. WP12 provides local scripted proof for the G3/door flow and a handoff for independent review and owner acceptance. The next user-visible deliverable is Kais's observations for O-1…O-8, with session IDs where applicable.
- Unverified here are actual LLM and owner usability, subjective edge/Denah fidelity, production deployment behavior, Chromium G1/G4/G8 digest equivalence, native SketchUp and certification. The browser suite uses a scripted client and a bounded synthetic room fixture.
