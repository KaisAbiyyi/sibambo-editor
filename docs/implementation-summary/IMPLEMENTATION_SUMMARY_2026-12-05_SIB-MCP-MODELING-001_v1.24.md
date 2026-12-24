# IMPLEMENTATION SUMMARY — SIB-MCP-MODELING-001 WP12 review remediation

**Version** 1.24 · **Date** 2026-12-05, Asia/Jakarta · **Status** WP12 review remediation passed local checks. Exact-head hosted CI and independent re-review are tracked in PR #40.

Supersedes the CP12 status in [summary v1.23](IMPLEMENTATION_SUMMARY_2026-12-05_SIB-MCP-MODELING-001_v1.23.md). The previous WP ledger, strict-mode evidence, amended G9, historical E-K1/E-L1 evidence and [User Test Card](IMPLEMENTATION_SUMMARY_2026-12-05_SIB-MCP-MODELING-001_v1.23.md#user-test-card) remain the source for those scopes. Governing [plan v2.3](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-11-15_SIB-MCP-MODELING-001_v2.3.md#test-and-verification-contract), [v2.7](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-12-05_SIB-MCP-MODELING-001_v2.7.md#wp12-interaction-amends-v23-wp12), and [PR #40 review of `6c66946`](https://github.com/KaisAbiyyi/sibambo-editor/pull/40#issuecomment-7434964857).

Version 1.23 reported CP12 passed while listing G10 Chromium as unverified. The browser evidence below closes that gap.

| Finding | Remediation |
| --- | --- |
| P1 · G10 Chromium | Each of G1, G4 and G8 uses two fresh browser authoring workers. The editor opens a fresh empty BOMC seeded with the CP5 fixture UUID, then receives the entire fixture in one relay edit from revision 0 to 1. The test downloads actual Editor Save bytes, decodes them with `readWebBomc`, checks the document ID and sole managed module, verifies the saved mesh against its metadata via `readManaged`, and compares the unmodified `bakedMeshSha256` with the checked-in CP5 pin. |
| P2 · Startup and cleanup | Playwright global setup owns launcher startup and teardown. It uses the repository's existing 120 s production-server startup budget. The browser test timeout stays at 30 s. Missing receipts identify the launcher exit and keep the startup diagnostic visible. The supervisor polls descendant counts for up to 2.5 s before and after forced cleanup. Windows Job Object assignment failure yields unverified counts (`null`) and a failed setup. A missing Node executable has an explicit diagnostic. |
| P2 · Resolver and owner captures | The test reuses `allowAnyDrive`, `defaultLocalDemoPaths` and `resolvePythonInterpreter` from `lib.mjs`, including blank env handling. Capture paths follow the latest task request, `outputs/2026-12-05/mcp-addon-p1/`. GitHub attachment assets are linked in the PR handoff. |

## Verification

Windows C-only, process `SIBAMBO_ALLOW_ANY_DRIVE=1`, Bun 1.4.4, Node 22.22.3, Python 3.13.7, Chromium 149.0.7827.55. Editor integration base `f92f57327f09f8bd2b1c52352672e0eab35f165c`. Builder remained read-only at `01e243f749f67a89f4f0bea40c7b885b17b1420c`.

- `bun x playwright test --config playwright.agent-addon.config.ts` from `apps/editor` passed twice. The final run had **13 pass, 0 fail, 0 skip**, covering T-I1…T-I7 and six G10 samples with zero orphan processes, zero discovery files, launcher exit 0 and no forced stop.
- `bun run check` reported **0 errors and 0 warnings**. The focused `bun test ./unit/launcher` passed **12/12**, with 107 assertions. Full `bun test ./unit` passed **738/738**, with 20,950 assertions across 64 files. These runs used the override. The strict unit result in v1.23 was not repeated.
- Negative startup probe removed Node from the child PATH. It verified exit 1 and both the specific missing-Node and missing-receipt explanations. On Windows, an injected Job Object assignment error preserved that original error and produced `orphans: null`, `remaining: null`, no discovery files and an attempted forced tree stop.
- Each fixture matched its pin twice: G1 `63aac6fd8651c3f9cce3ac22441b91b2ebe0111a29dcb1975dbe85d3813a170b`, G4 `0ec88fe09436ea1c8300ab58d6f8a55bfea680590cdea0b464ecdbe118bbecc0`, G8 `89441c782db90984e7c65d5b59ddde438792b754fb3b041c6780d273237d2b31`. The same pins passed in Bun and Node with CP5 `--compare` in v1.23.
- Owner captures: [G3 room with edges](https://github.com/user-attachments/assets/dcaf1c87-3d18-4ff9-aa38-9f2dcfd3adcd) and [Denah](https://github.com/user-attachments/assets/3e1c7849-39cc-4249-9f01-cedbd0abf3b3).
- The published CI checks on the new head are recorded in PR #40. Hosted workflows omit the launcher suite and Playwright WP12. This browser run exercises a bounded scripted fixture. The POSIX teardown path was not exercised on this Windows host.

## Scope and next action

Changes are limited to Editor test code and this summary: `apps/editor/playwright.agent-addon.config.ts`, `apps/editor/tests/agent-addon.spec.ts`, new `apps/editor/tests/agent-addon.setup.ts`, and `tooling/testing/agent-addon-relay.py`. The extra setup file isolates the production launcher lifecycle from test timeouts. No change to production source, launcher, workflows, Builder or golden pins. The Draft PR remains on `work/mcp-modeling-001/wp12-e2e-publication` for exact-head independent re-review.

WP0–WP11A are already integrated. WP12 is the production-browser proof stage for modeling in the same Editor document with shared Undo and BOMC Save/reopen. The next user-visible deliverable is Kais's observations and session IDs for [O-1…O-8](IMPLEMENTATION_SUMMARY_2026-12-05_SIB-MCP-MODELING-001_v1.23.md#user-test-card), all **PENDING**. Only Kais runs those checks with his own client and model.
