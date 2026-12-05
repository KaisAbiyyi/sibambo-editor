# IMPLEMENTATION SUMMARY — SIB-MCP-MODELING-001 WP11A

**Version** 1.22 · **Date** 2026-12-05, Asia/Jakarta · **Status** local qualification passed with the override. Strict Windows fixture failures are documented below. Hosted CI and independent review remain separate gates.

- Governing [plan v2.7](../implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-12-05_SIB-MCP-MODELING-001_v2.7.md), WP11A-B and WP11A-E.
- [Summary v1.21](IMPLEMENTATION_SUMMARY_2026-11-30_SIB-MCP-MODELING-001_v1.21.md) remains the WP11 ledger.
- The interrupted WP12 run on the C-only host stopped with exit 2 and `--run-root must not be on C:`. Its WP11 launcher run had 2 pass / 4 fail on C-drive fixtures. The local blocked record was preserved outside the Editor checkout. WP11A takes v1.22 and WP12 takes v1.23.

## Scope and repository identities

Both local branches are `work/mcp-modeling-001/wp11a-drive-policy`, based on `work/se-05/full-sync-20261113`. The fetched bases matched the plan. Editor was `6401b83a8849254cbddc5e46322bc48f2ef4c1a6` and Builder was `3a312fb1bc96878576329d898fcaeb28ec5733fc`.

| Package | Files changed | Result |
| --- | --- | --- |
| WP11A-B | `service/storage_policy.py`, `service/local_demo.py`, `service/recorder.py`, `tests/test_storage_policy.py`, `tests/test_recorder.py` | Read the exact override value at call time, skip the drive restrictions when enabled, and keep strict-mode tests independent of the shell setting. |
| WP11A-E | `tooling/local-demo/{lib.mjs,launch.mjs,sessions.mjs,README.md}`, `apps/editor/unit/launcher/launcher-cp11.test.ts`, the plan copy, and this summary | Wire the opt-in through launcher, Builder subprocess and session export. Derive override defaults from the Windows workspace and retain the strict and non-Windows defaults. Add the policy banner and T-D1…T-D6. |

The diff is within the plan’s Expected Final Diff. The helper module and its tests cover the Builder paths. Editor changes are confined to launcher and session tooling, their tests, and documentation. The diff adds no workflow, application runtime, protocol, schema, token, DACL, redaction, timeout, or SE-05 changes.

No deviations from the implementation contracts. The native-console MG-1 repeat below changed the signal delivery method only.

## Local qualification

Environment was Windows with the workspace on its only drive, `C:`, Bun 1.4.4, Node 22.22.3, and CPython 3.13.7. The process temp location for test runs was `scratch\wp11a-drive-policy` under the workspace. Strict means `SIBAMBO_ALLOW_ANY_DRIVE` was unset. Override means it was exactly `1`; the MG-1 run set it using the launcher flag.

| Repository and command | Strict | Override |
| --- | --- | --- |
| Editor, from `apps/editor`, `bun test ./unit` | **734 pass, 4 fail, 0 skip**, 20,914 assertions, 64 files. T-L1, T-L3 and T-L4 hit the C playground guard. T-L5 hit the C export guard. T-L2 and T-D1…T-D6 passed. | **738 pass, 0 fail, 0 skip**, 20,950 assertions, 64 files. |
| Editor, `bun test ./unit/launcher` | Covered by full run above. | **12 pass, 0 fail, 0 skip**, 107 assertions. |
| Editor, `bun run check` | Exit 0, **0 errors / 0 warnings**. | Exit 0, **0 errors / 0 warnings**. |
| Editor, `bun run build` | Exit 0, Node adapter built. | Exit 0, Node adapter built. |
| Builder, `python -m unittest discover -s tests -v` | **820 pass, 1 failed assertion, 6 errors, 6 skips**, 833 tests. The seven non-passes came from C-drive fixtures under the strict storage rule. | **827 pass, 0 failed assertions, 0 errors, 6 skips**, 833 tests. |

- `bun install --frozen-lockfile` exited 0 using Bun 1.4.4. The existing venv at `outputs\venvs\builder-v2` passed `python -m pip install --require-hashes -r service/requirements.lock` and `import mcp, uvicorn, jwt, jsonschema`.
- Builder's focused `python -m unittest tests.test_storage_policy tests.test_recorder.RecorderTests.test_t_s3_override_keeps_non_d_windows_root_enabled -v` passed **3/3**.
- Builder's override smoke for `tests.test_addon_isolation tests.test_addon_protocol tests.test_local_demo tests.test_recorder tests.test_storage_policy` passed **31/31**.
- The supplied plan copy matched the source file SHA-256 `87b3617f91df00e48e0899392710df86f6a6c9f2c3d8b9ac79b3445c45c7bd42`.

Builder strict-mode non-passes:

- The C run-root guard rejected fixtures in `test_broad_existing_permissions_are_removed_before_new_secret_is_published`, `test_permission_failure_never_publishes_or_writes_credentials`, `test_permissive_umask_cannot_expose_folder_temp_or_published_credential`, `test_official_client_exact_inventory_roundtrip_and_offline_guide`, and `test_secret_file_works_and_failures_are_uniform_and_leak_nothing`.
- The recorder's strict D-only default disabled the C fixture in `test_cap_emits_one_marker_and_then_stops` and `test_nested_secrets_are_redacted_and_sessions_have_independent_sequences`. Both passed with the override. The frozen plan allows strict failures traced to writes under C-drive temporary paths.

## Manual gates

- **MG-1, local collaborator — PASS.** `node tooling/local-demo/launch.mjs --allow-any-drive` reached `LOCAL DEMO READY`. The banner displayed `Storage     any drive (SIBAMBO_ALLOW_ANY_DRIVE=1)` and the Recorder pointed to `<workspace>\outputs\mcp-sessions`. The first terminal-tool interrupt ended the process tree with exit 1 and left three discovery files. Repeating the same command in a dedicated Windows console and delivering its native Ctrl+C event produced exit 0 and the graceful-stop marker. Discovery went from 3 files to 0 and the playground registration remained. No LLM client ran.
- **MG-2, Kais, optional — PENDING.** On the owner machine, with the variable unset, run `node tooling/local-demo/launch.mjs --playground C:\x`. Expect exit 2 with the strict C-drive refusal. The automated T-L2 check covers the rule in an explicitly strict subprocess.
- Owner modeling tests O-1…O-8 remain pending for Kais. MG-1 proves launcher startup and cleanup, with no conclusion about modeling, browser outcomes or actual session recording.

## Publication and next phase

Builder implementation commit `dcb400dd3cd642ca066e33d15979d00dc1b9f548`. The connected account has read access to upstream Builder, so its Draft PR uses the public contributor fork as the head. Both Draft PRs target the upstream integration branch. Exact publication SHAs and hosted check results are tracked in the PRs. The implementor leaves review and merge to the standing independent reviewer.

The parent objective is agent modeling in the owner's Editor document with shared Undo and BOMC Save/reopen. WP0–WP11 landed previously. WP11A qualifies the local-demo path for C-only Windows. After both WP11A PRs merge, resume WP12 here with `SIBAMBO_ALLOW_ANY_DRIVE=1`, deliver T-I1…T-I7 plus the required full suites and owner screenshots, and publish the WP12 evidence as v1.23.
