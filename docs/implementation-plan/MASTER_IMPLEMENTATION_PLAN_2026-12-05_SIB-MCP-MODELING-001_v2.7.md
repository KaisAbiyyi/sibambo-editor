# MASTER IMPLEMENTATION PLAN — SIB-MCP-MODELING-001 v2.7 · WP11A: the D: storage rule becomes the owner's opt-out default, not a hard requirement

| Field | Value |
|---|---|
| ID | **SIB-MCP-MODELING-001** (package **WP11A**, inserted before WP12) |
| Version | **2.7** |
| Date | 2026-12-05 01:45, Asia/Jakarta |
| Author | Claude Opus 5.5 (`claude-opus-5-5`), Claude Code desktop session for owner Kais. Eligibility: Claude Opus 5.5 is named in the workspace `AGENTS.md` list of eligible PLAN authors. No subagents. |
| Status | **FROZEN — SAFE FOR LOWER-CAPABILITY EXECUTION** |
| Scope | Local-demo storage guards in Editor `tooling/local-demo/**` and Builder `service/local_demo.py`, `service/recorder.py`; their tests and docs. Nothing else. |
| Amends | v2.3 C17 (launcher path rules), P3 (recorder root), T-L2; v2.3 WP12 suite list (see §WP12 interaction). All other v2.3–v2.6 decisions unchanged. |
| Supersedes | [v2.6](MASTER_IMPLEMENTATION_PLAN_2026-11-28_SIB-MCP-MODELING-001_v2.6.md) as the latest version of this plan ID. v2.6 (WP8A) stays valid and complete. |
| Owner decision | 2026-12-05, Kais: "the D: rule is a rule for me, not something to force on other people." |

**Revision history**
- v2.7 (2026-12-05): adds WP11A. Root cause: a collaborator on a Windows machine with only `C:` could not start WP12, because the launcher exits 2 with `--run-root must not be on C:` before anything runs.

---

## Objective and User-Visible Definition of Done

**Intent.** The `D:` storage rule from the workspace `AGENTS.md` (user directive 2026-10-18) belongs to the owner's machine. Today it is hard-coded in the product, so the local demo cannot start on any Windows machine without a `D:` volume. After WP11A:

1. **Owner machine, nothing set:** behaviour is byte-for-byte the same as today. `C:` paths are refused with exit code 2, exports must be on `D:`, and the recorder disables itself for a non-`D:` root.
2. **Any machine with `SIBAMBO_ALLOW_ANY_DRIVE=1` in the environment, or `--allow-any-drive` on the launcher:** the launcher, Builder service, recorder and `sessions.mjs export` accept any drive. When no path flags are given, the Windows defaults are derived from the workspace folder that contains the Editor checkout, not from a hard-coded `D:\projects\sibambo`.
3. The launcher banner says which storage policy is active.

**Done** when the automated tests in §Test Contract pass on the PR SHAs, hosted CI is green, and manual gate MG-1 is recorded: a collaborator on a `C:`-only Windows machine reaches `LOCAL DEMO READY` with the override. MG-1 may be PENDING at merge (see §Manual Gates).

## Current-State Findings (inspected 2026-12-05 at Editor `6401b83a8849254cbddc5e46322bc48f2ef4c1a6`, Builder `3a312fb1bc96878576329d898fcaeb28ec5733fc`, both branch `work/se-05/full-sync-20261113`)

**Editor `tooling/local-demo/lib.mjs`**
- `DEFAULT_RUN_ROOT_WIN = 'D:\\projects\\sibambo\\scratch\\local-demo-run'`, `DEFAULT_PLAYGROUND_WIN = 'D:\\projects\\sibambo\\playground'`, `DEFAULT_RECORD_ROOT_WIN = 'D:\\projects\\sibambo\\outputs\\mcp-sessions'`, `DEFAULT_PYTHON_WIN = 'D:\\projects\\sibambo\\outputs\\venvs\\builder-v2\\Scripts\\python.exe'`.
- `assertNotCDrive(targetPath, label, platform = process.platform)` (lines 14–28) throws on an empty path. It also throws `"<label> must not be on C: (workspace storage rule): <path>"` when the raw string starts with `c:` on any platform, and on win32 when `path.win32.resolve` starts with `c:`.
- `assertExportPathAllowed(targetPath, label='--out', platform)` (lines 33–45) calls `assertNotCDrive`. It then throws `"<label> must be on D:: <path>"` for any other drive letter, and on win32 for any resolved path not starting with `d:\`.
- `resolvePythonInterpreter({pythonFlag, envPython, existsSync, platform})` (line 47) checks the flag, then `SIBAMBO_PYTHON`, then `DEFAULT_PYTHON_WIN` if it exists on win32, then returns `''`.
- `syncPlayground({playground, clients, python, builder, runRoot, platform})` (line 121) calls `assertNotCDrive` on `playground` and `runRoot` first.
- `exportSession(recordRoot, sessionPrefix, outPath, platform)` (line 177) calls `assertExportPathAllowed(outPath, '--out', platform)`.

**Editor `tooling/local-demo/launch.mjs`**
- The hand-written parser stores `--x` as `true` (a boolean flag) or as the next argument / `=value` (a string). `flag(n)` is `args.get(n) === true`.
- Lines ≈88–106: `noRecord`, then `rawRunRoot`, `rawPlayground`, `rawRecordRoot` default to the `*_WIN` constants on win32 and to `<editorRoot>/.local-demo-run|.local-demo-playground|.local-demo-sessions` elsewhere. The three `assertNotCDrive` calls follow; a failure goes through `fail()`, which prints `LOCAL DEMO: <msg>` and exits 2.
- `resolvePythonInterpreter` is called with no `defaultPython` parameter.
- Line 194: `const base = { ...process.env, TEMP…, TMP…, TMPDIR… }`. The Builder service is spawned with `env: { ...base, … }` (line 237), so an environment variable set on `process.env` before line 194 reaches the Builder service and its recorder.
- The banner is printed around lines 337–348 (`Recorder`, `Sessions`, `Logs` lines).
- `syncPlayground` is called later with the resolved paths.

**Editor `tooling/local-demo/sessions.mjs`**: `defaultRecordRoot` is `DEFAULT_RECORD_ROOT_WIN` on win32. `export` calls `exportSession(recordRoot, session8, outPath)` with the default platform.

**Editor tests** `apps/editor/unit/launcher/launcher-cp11.test.ts` (358 lines)
- `withWorkspaceTmp` creates temp folders under `REPO_ROOT` (the Editor checkout). On a checkout located on `C:`, T-L1, T-L3, T-L4 and T-L5 therefore fail at `syncPlayground`/export. This matches the collaborator's report of 2 pass / 4 fail.
- T-L2 (line 102) asserts the refusals, including spawned `launch.mjs --playground C:\sibambo-pg` and `--record-root c:/sessions` exiting 2, and `assertExportPathAllowed('E:\\out.jsonl','--out','win32')` throwing `/must be on D:/`. The spawned processes inherit the test's environment.
- T-L5 spawns `sessions.mjs export … --out C:\bad.jsonl` and expects a refusal.

**Builder `service/local_demo.py`**
- `_refuse_c_drive(path)` (line 190) raises `SystemExit("run root must not be on C: (workspace storage rule)")` when `os.name == "nt"` and `path.resolve().drive.upper() == "C:"`.
- It is called from `LocalDemo.write_client_files` (line 160) and from `main()` (line 214, where `SystemExit` is caught, printed and returns 2).
- The module docstring line 10 says "on D:". The argparse default `--record-root` is `D:/projects/sibambo/outputs/mcp-sessions`; the launcher always passes `--record-root` or `--no-record`, so this default is never used through the launcher.

**Builder `service/recorder.py`**: `Recorder.__init__` (line 28) sets `self.enabled = False` and prints `Sibambo recorder disabled: recording root must be on D:.` when enabled, `os.name == 'nt'`, and the resolved drive is not `D:`. It is a silent disable, not an error.

**Builder tests**
- `tests/test_recorder.py::test_non_d_windows_root_is_disabled_without_creating_files` patches `service.recorder.os` with `SimpleNamespace(name='nt')`. Any new code in `recorder.py` that reads `os.environ` would raise `AttributeError` under that patch.
- `tests/test_local_demo.py`, `test_addon_isolation.py` and `test_addon_protocol.py` call `write_client_files` on `tempfile` folders, which sit under `TEMP`. On a machine whose `TEMP` is on `C:` they hit `_refuse_c_drive`. There is no existing test of `_refuse_c_drive` itself.
- `service/__init__.py` exists (package import `from service import …` works).

**Other D: checks that are NOT on the local-demo path** (left unchanged, see §Change Surface): `tooling/testing/run-se05.ts:9` (`SE05_OUTPUT_ROOT must be on D:`) and `tooling/testing/se05-acceptance.ps1:12` (both SE-05 acceptance tooling).

## Root Cause / Gap

The owner's workstation rule was implemented as an unconditional product invariant in three places: `assertNotCDrive`/`assertExportPathAllowed` (Editor), `_refuse_c_drive` (Builder) and the recorder drive check (Builder). The Windows defaults are also absolute `D:\projects\sibambo\…` paths. Nothing lets a different machine opt out, so a collaborator without `D:` cannot run the local demo, its tests, or WP12.

## Locked Architecture Decisions

- **L1 — One switch, one name.** Environment variable `SIBAMBO_ALLOW_ANY_DRIVE`.
  - The override is active **only** when its value is exactly the string `1`. Any other value (`true`, `yes`, `0`, empty, unset) means strict.
  - No config file and no second variable.
- **L2 — Default is strict.** With the switch off, every existing check, message prefix, exit code and default path stays as it is today. The only difference is a hint appended to the refusal messages (L6).
- **L3 — The override removes the drive checks entirely**, not just the `C:` check. `assertNotCDrive` still throws on an empty or non-string path. `assertExportPathAllowed` skips both its `C:` and its `D:` checks but keeps the empty-path check. `_refuse_c_drive` returns without raising. The recorder keeps recording on any drive.
- **L4 — The switch is read at call time,** not cached at import, so tests can toggle it.
  - Editor helpers take an explicit `env` parameter that defaults to `process.env`.
  - Builder reads `os.environ` inside a new function `allow_any_drive()` in a new module `service/storage_policy.py`. It must be its own module so that tests patching `service.recorder.os` do not break it.
- **L5 — Launcher flag.**
  - `--allow-any-drive` (boolean, or `--allow-any-drive=1`) is a convenience: before any default or guard is evaluated, it sets `process.env.SIBAMBO_ALLOW_ANY_DRIVE = '1'`.
  - Because `base` copies `process.env`, the Builder service and its recorder inherit it.
  - `sessions.mjs` gets **no** flag; it honours only the environment variable.
- **L6 — Messages.**
  - Strict-mode refusal texts keep their current prefix exactly and gain the suffix ` — set SIBAMBO_ALLOW_ANY_DRIVE=1 (or launcher --allow-any-drive) on a machine where this rule does not apply`. Existing regex assertions (`/must not be on C:/i`, `/must be on D:/i`, stderr contains `C:`) keep matching.
  - The Builder `SystemExit` text becomes `run root must not be on C: (workspace storage rule) — set SIBAMBO_ALLOW_ANY_DRIVE=1 on a machine where this rule does not apply`.
  - The recorder message becomes `Sibambo recorder disabled: recording root must be on D: (set SIBAMBO_ALLOW_ANY_DRIVE=1 to record on another drive).`
- **L7 — Defaults under the override (win32 only).**
  - With the override active and no explicit path flag, defaults come from `workspaceRoot = path.resolve(editorRoot, '..')`: run root `<ws>\scratch\local-demo-run`, playground `<ws>\playground`, record root `<ws>\outputs\mcp-sessions`, python `<ws>\outputs\venvs\builder-v2\Scripts\python.exe`.
  - With the override off, the `*_WIN` constants are used exactly as today, even if the Editor checkout lives elsewhere.
  - Non-win32 defaults (`<editorRoot>/.local-demo-*`) are unchanged in both modes.
  - Explicit flags always win.
- **L8 — Banner.** The launcher prints one new line after `Recorder`: `Storage     owner D: rule (default)` when strict, or `Storage     any drive (SIBAMBO_ALLOW_ANY_DRIVE=1)` when overridden.
- **L9 — No other relaxation.** Loopback-only binding, the owner-token length check, discovery-file DACLs (`_secure_private_path`), secret handling, recorder redaction and size cap are untouched.
- **L10 — Two PRs, one per repo**, each into `work/se-05/full-sync-20261113`, on branch `work/mcp-modeling-001/wp11a-drive-policy` in each repo. They are independent at runtime: strict default on both sides means either merge order keeps the owner's behaviour. Both must be merged before WP12 resumes on a non-`D:` machine.

## Data and Control Flow

**Before:** `launch.mjs` args → defaults (`D:` constants) → `assertNotCDrive` ×3 → exit 2 on `C:`. Otherwise: spawn Builder `local_demo` (`_refuse_c_drive` again) → `Recorder` (disables unless `D:`) → `write_client_files` (`_refuse_c_drive` again) → `syncPlayground` (`assertNotCDrive` ×2) → banner.

**After:**
1. `launch.mjs` computes `allowAny` = flag (true or `'1'`) or `allowAnyDrive(process.env)`. If the flag was given, it sets `process.env.SIBAMBO_ALLOW_ANY_DRIVE='1'`.
2. Defaults come from `defaultLocalDemoPaths({platform, allowAnyDrive: allowAny, editorRoot})`. The guards are called with `process.env` and become no-ops when overridden.
3. `base` copies `process.env`, so the variable reaches the Builder service. `_refuse_c_drive` and `Recorder` call `allow_any_drive()` and skip their drive checks.
4. `syncPlayground` receives `env: process.env`. The banner prints the policy line.
5. `sessions.mjs` reads the same variable for its default record root and export guard.

## Change Surface

**MUST change**
- Editor: `tooling/local-demo/lib.mjs`, `tooling/local-demo/launch.mjs`, `tooling/local-demo/sessions.mjs`, `tooling/local-demo/README.md`, `apps/editor/unit/launcher/launcher-cp11.test.ts`.
- Editor: add `docs/implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-12-05_SIB-MCP-MODELING-001_v2.7.md` (copy of this file) and the WP11A summary.
- Builder: new `service/storage_policy.py`; `service/local_demo.py`; `service/recorder.py`; `tests/test_recorder.py`; new `tests/test_storage_policy.py`.

**MAY change only if a listed check fails without it:** none.

**READ-ONLY references:** `tests/test_local_demo.py`, `test_addon_isolation.py`, `test_addon_protocol.py` (Builder); `apps/editor/unit/mcp/local-demo.test.ts` (Editor).

**MUST NOT change**
- `tooling/testing/run-se05.ts` and `se05-acceptance.ps1`: SE-05 acceptance tooling, not on the local-demo or WP12 path.
- `tooling/local-demo/legacy/**`.
- The `DEFAULT_*_WIN` constant values.
- Builder `local_demo.py` argparse default `--record-root`.
- `bridge.py`, `stdio_bridge.py`, `agent_relay.py`, `app.py`, any `apps/editor/src/**`, schemas, workflows, `packages/**`.
- Any security behaviour listed in L9.
- No new CLI flag on `sessions.mjs` and no flag on the Builder service.

## Implementation Contracts

### E1 — `lib.mjs`
- Add `export function allowAnyDrive(env = process.env) { return env?.SIBAMBO_ALLOW_ANY_DRIVE === '1'; }`.
- `assertNotCDrive(targetPath, label, platform = process.platform, env = process.env)`:
  - keep the non-empty check first;
  - then `if (allowAnyDrive(env)) return;`;
  - then the two existing checks, each with the L6 suffix appended to its message.
- `assertExportPathAllowed(targetPath, label = '--out', platform = process.platform, env = process.env)`:
  - non-empty check (via `assertNotCDrive`);
  - then `if (allowAnyDrive(env)) return;`;
  - existing `C:` and `D:` checks keep their current order, with the L6 suffix on all four messages.
  - Implementation note: call `assertNotCDrive(targetPath, label, platform, env)` first. When it returns under the override, return immediately.
- Add `export function defaultLocalDemoPaths({ platform = process.platform, allowAnyDrive: any = false, editorRoot })`:
  - non-win32: `{ runRoot: path.join(editorRoot,'.local-demo-run'), playground: path.join(editorRoot,'.local-demo-playground'), recordRoot: path.join(editorRoot,'.local-demo-sessions'), python: '' }`;
  - win32 and `!any`: the four `*_WIN` constants;
  - win32 and `any`: with `ws = path.win32.resolve(editorRoot, '..')`, return `{ runRoot: path.win32.join(ws,'scratch','local-demo-run'), playground: path.win32.join(ws,'playground'), recordRoot: path.win32.join(ws,'outputs','mcp-sessions'), python: path.win32.join(ws,'outputs','venvs','builder-v2','Scripts','python.exe') }`.
- `resolvePythonInterpreter({ pythonFlag, envPython, existsSync, platform, defaultPython = DEFAULT_PYTHON_WIN })`: replace the literal `DEFAULT_PYTHON_WIN` in the existence check with `defaultPython`. Order unchanged.
- `syncPlayground({…, platform = process.platform, env = process.env})`: pass `env` to both `assertNotCDrive` calls. Nothing else changes.
- `exportSession(recordRoot, sessionPrefix, outPath, platform = process.platform, env = process.env)`: pass `env` to `assertExportPathAllowed`.

### E2 — `launch.mjs`
1. Import `allowAnyDrive` and `defaultLocalDemoPaths`.
2. Immediately after `const noRecord = flag('no-record');` insert:
   - `const allowAnyRaw = args.get('allow-any-drive');`
   - `const allowAny = allowAnyRaw === true || allowAnyRaw === '1' || allowAnyDrive(process.env);`
   - `if (allowAny) process.env.SIBAMBO_ALLOW_ANY_DRIVE = '1';`
   - `const defaults = defaultLocalDemoPaths({ platform: process.platform, allowAnyDrive: allowAny, editorRoot });`
3. `rawRunRoot = opt('run-root', defaults.runRoot)`, `rawPlayground = opt('playground', defaults.playground)`, `rawRecordRoot = opt('record-root', defaults.recordRoot)`. These replace the inline ternaries; the resulting values are identical in strict mode.
4. The three `assertNotCDrive` calls stay where they are and keep their order; they read `process.env` by default.
5. `resolvePythonInterpreter({ …existing…, defaultPython: defaults.python || DEFAULT_PYTHON_WIN })`.
6. `USAGE` gets the line `  --allow-any-drive      Izinkan drive mana pun (aturan D: hanya untuk mesin owner; sama dengan env SIBAMBO_ALLOW_ANY_DRIVE=1)`. In the three path options, `dilarang C:` becomes `dilarang C: kecuali --allow-any-drive`.
7. Banner: insert the L8 line directly after the `Recorder` line.
8. The header comment gets `[--allow-any-drive]`.

### E3 — `sessions.mjs`
- Import `allowAnyDrive` and `defaultLocalDemoPaths`.
- `defaultRecordRoot = defaultLocalDemoPaths({ platform: process.platform, allowAnyDrive: allowAnyDrive(process.env), editorRoot }).recordRoot`.
- `exportSession` is called without new arguments, so the `process.env` defaults apply.
- `USAGE` text `--out <D:path>` becomes `--out <path; D: kecuali SIBAMBO_ALLOW_ANY_DRIVE=1>`.

### B1 — new `service/storage_policy.py`
```python
"""Owner-machine storage rule switch (SIB-MCP-MODELING-001 v2.7 L1-L4)."""
import os

ENV = 'SIBAMBO_ALLOW_ANY_DRIVE'

def allow_any_drive() -> bool:
    return os.environ.get(ENV) == '1'
```
Nothing else goes in this module.

### B2 — `service/local_demo.py`
- Import `from service.storage_policy import allow_any_drive`. Match the import style already used in the file for sibling modules.
- `_refuse_c_drive`: first line `if allow_any_drive(): return`. Then the existing condition, with the message changed per L6.
- Docstring line 10: replace "on D:" with "on D: unless SIBAMBO_ALLOW_ANY_DRIVE=1".
- No other change.

### B3 — `service/recorder.py`
- Import `allow_any_drive` the same way.
- The condition becomes `if enabled and not allow_any_drive() and os.name == 'nt' and self.root.resolve().drive.upper() != 'D:':`. `allow_any_drive()` is evaluated before `os.name` so that the patched `SimpleNamespace` never needs `environ`.
- Message per L6. No other change.

### Docs — `tooling/local-demo/README.md`
- Replace the "wajib disimpan di drive **D:** (launcher dan `sessions.mjs` menolak path di `C:`)" sentence with two sentences:
  - by default (the owner's machine), local data must be on `D:` and `C:` is refused;
  - on another machine, set `SIBAMBO_ALLOW_ANY_DRIVE=1` or run the launcher with `--allow-any-drive`; defaults then follow the workspace folder.
- Add one example command with `--allow-any-drive`.
- Change the export note "(hanya mengizinkan tujuan di `D:`)" accordingly.

## Invariants
- I1: With the variable unset and no flag, every T-L2 assertion and the existing Builder recorder test pass unmodified in meaning, and the strict refusal message prefixes are unchanged.
- I2: With the override, no guard throws or disables for a `C:` or `E:` path, but an empty or non-string path still throws `must be a non-empty path`.
- I3: The guard decision depends only on the variable's value at call time (toggle test passes in one process).
- I4: Non-win32 default paths are identical in both modes.
- I5: Owner-mode win32 defaults equal the `*_WIN` constants exactly.
- I6: The Builder service receives the variable when the launcher flag is used, because `base` copies `process.env` after the flag has set it.
- I7: Loopback binding, the token check, discovery DACLs and recorder redaction behave identically in both modes.

## Edge Cases and Failure Semantics
- Variable set to `true`, `yes`, ` 1` or `0` → strict, with no warning.
- `--allow-any-drive` followed by a non-`--` argument: the existing parser consumes that argument as the flag's value. Only `true` or `'1'` enable the override. Any other value means strict, and the stray argument is not reported as unexpected. Document in USAGE that the flag takes no value.
- Override on, but the derived `<ws>\outputs\venvs\builder-v2` does not exist → `resolvePythonInterpreter` returns `''` → the existing `fail('give --python …')`. No new fallback.
- Override on with explicit `--run-root D:\x` → used as given.
- Override set in the shell but the strict tests in T-L2 and T-L5 run in the same process: those tests must pass `{}` / a stripped env explicitly (see §Test Contract) so they keep testing strict mode.

## Work Packages

**WP11A-B (Builder; any implementer; Sol review not required; risk low).**
1. Branch `work/mcp-modeling-001/wp11a-drive-policy` from `origin/work/se-05/full-sync-20261113` (expected `3a312fb`; stop if `local_demo.py`/`recorder.py` changed since).
2. B1.
3. B2, B3.
4. Tests (§Test Contract, Builder rows).
5. Full Builder suite.
6. Commit, then Draft PR.

**WP11A-E (Editor; any implementer; Sol review not required; risk low; independent of WP11A-B).**
1. Branch with the same name from `origin/work/se-05/full-sync-20261113` (expected `6401b83`; stop if any `tooling/local-demo/*.mjs` or the launcher test changed since).
2. E1.
3. E2, E3.
4. Tests.
5. README.
6. Copy this plan into `docs/implementation-plan/`.
7. Editor summary `IMPLEMENTATION_SUMMARY_<date>_SIB-MCP-MODELING-001_v1.22.md` covering both PRs (see §WP12 interaction for numbering).
8. Commit, then Draft PR.

**Publication:** per `AGENTS.md`: fetch and compare before push, fast-forward only, Draft PR into `work/se-05/full-sync-20261113`. The implementor never merges; the standing independent reviewer reviews the exact head SHAs and merges.

## WP12 interaction (amends v2.3 WP12)
- WP12 depends on WP11A on any machine without `D:`. On such a machine every WP12 command runs with `SIBAMBO_ALLOW_ANY_DRIVE=1` in its process environment (the launcher may use `--allow-any-drive`). The WP12 summary records which storage policy was used.
- **Summary numbering:** WP11A takes **v1.22**, WP12 takes **v1.23**. A collaborator's uncommitted BLOCKED draft named v1.22 must not be published under that number. Its evidence (launcher exit 2, launcher suite 2 pass / 4 fail on a `C:` checkout) is quoted in the WP11A summary as the motivating failure.
- The WP12 suite list is the one in summary v1.21 §checks plus T-I1…T-I7. `run-se05.ts` and `se05-acceptance.ps1` are not part of it; on a non-`D:` machine they are recorded NOT_RUN with that reason.

## Test and Verification Contract

| # | File | Behaviour | Fixture / action | Expected | Negative assertion | Class |
|---|---|---|---|---|---|---|
| T-D1 | `launcher-cp11.test.ts` (new test `T-D1`) | helper toggles at call time | `assertNotCDrive('C:\\x','--run-root','win32',{})`; then with `{SIBAMBO_ALLOW_ANY_DRIVE:'1'}`; then with `{SIBAMBO_ALLOW_ANY_DRIVE:'true'}` | throws with message containing `must not be on C:` and `SIBAMBO_ALLOW_ANY_DRIVE=1`; returns; throws | `assertNotCDrive('', '--run-root','win32',{SIBAMBO_ALLOW_ANY_DRIVE:'1'})` still throws `non-empty` | UNIT |
| T-D2 | same | export guard | `assertExportPathAllowed('E:\\o.jsonl','--out','win32',{SIBAMBO_ALLOW_ANY_DRIVE:'1'})` and the `C:` variant | both return | with `{}` both still throw (`must be on D:`, `must not be on C:`) | UNIT |
| T-D3 | same | defaults | `defaultLocalDemoPaths` for win32 strict, win32 override with `editorRoot='C:\\Users\\x\\sibambo\\sibambo-editor'`, and linux both modes | strict = four `*_WIN` constants; override = `C:\Users\x\sibambo\scratch\local-demo-run`, `…\playground`, `…\outputs\mcp-sessions`, `…\outputs\venvs\builder-v2\Scripts\python.exe`; linux values equal in both modes | strict result never contains `C:` | UNIT |
| T-D4 | same | CLI end to end, override | spawn `launch.mjs --allow-any-drive --playground C:\sibambo-pg --python <nonexistent D-free path>` with env stripped of the variable | exit 2 with stderr containing `--python` (failure moved past the drive guard) | stderr does **not** contain `must not be on C:` | INTEGRATION |
| T-D5 | same | CLI env override | as T-D4 without the flag but with env `SIBAMBO_ALLOW_ANY_DRIVE=1` | same as T-D4 | same | INTEGRATION |
| T-D6 | same | `--help` | spawn `--help` | stdout contains `--allow-any-drive` | — | INTEGRATION |
| T-L2 (edit) | same | strict mode stays strict regardless of shell | every direct helper call gets explicit `{}` env; every `spawnSync` gets `env` = `process.env` copy with `SIBAMBO_ALLOW_ANY_DRIVE` deleted | all existing expectations unchanged | — | UNIT/INTEGRATION |
| T-L5 (edit) | same | `C:` export refusal under strict | the refusal spawn gets the stripped env | unchanged | — | INTEGRATION |
| T-S1 | Builder `tests/test_storage_policy.py` (new) | switch semantics | `patch.dict(os.environ, …)` with `'1'`, `'true'`, `''`, and key removed | only `'1'` → `True` | — | UNIT |
| T-S2 | same | `_refuse_c_drive` | patch `service.local_demo.os` to `SimpleNamespace(name='nt')`; use a `Path` subclass or `patch.object(Path,'resolve')` returning a path whose `.drive` is `'C:'` (on Linux use `PureWindowsPath('C:/x')` returned by the patched `resolve`) | strict: `SystemExit` with text containing `must not be on C:` and `SIBAMBO_ALLOW_ANY_DRIVE=1`; override: returns `None` | strict: no files created | UNIT |
| T-S3 | Builder `tests/test_recorder.py` | recorder override | new test beside `test_non_d_windows_root_is_disabled_without_creating_files`, same patching, plus `patch.dict(os.environ, {'SIBAMBO_ALLOW_ANY_DRIVE':'1'})` | `recorder.enabled is True`, no stderr line; do **not** call `append` with the `C:` root | the existing test is edited only to remove the variable via `patch.dict` so it stays strict when the shell has it set | UNIT |

**Full suites** (record exact counts):
- Editor: `bun test ./unit` (all), `bun run check` 0/0, `bun run build`.
- Builder: full discovery, as in summaries v1.18–v1.21.
- On a machine whose checkout and `TEMP` are on `C:`, run both full suites a second time with `SIBAMBO_ALLOW_ANY_DRIVE=1` set for the process, and report both results. The strict run may legitimately fail only in tests that write under a `C:` `TEMP` or checkout. List them; this is the known environmental limit, not a regression.

**Hosted CI:** existing Builder and Editor workflows must be green on the PR SHAs. No workflow change is in scope.

## Expected Final Diff
- Editor `lib.mjs` +≈ 45 lines, `launch.mjs` +≈ 15/−6, `sessions.mjs` +≈ 4/−2, README ±≈ 8, test +≈ 70 (T-D1…T-D6 plus env plumbing in T-L2/T-L5), plus the plan copy and summary.
- Builder: `storage_policy.py` ≈ 8 lines, `local_demo.py` +≈ 4, `recorder.py` +≈ 2, `test_storage_policy.py` ≈ 60, `test_recorder.py` +≈ 20.

**Scope-drift indicators:** any change to the `*_WIN` constant values; a second variable or a config file; a change in `bridge.py`/`stdio_bridge.py`/`agent_relay.py`/`app.py`; edits under `apps/editor/src/**`, workflows, `run-se05.ts`, `se05-acceptance.ps1`, `legacy/**`; any change to token, DACL or redaction code; removing or weakening an existing T-L2 assertion; raising a timeout.

## Checkpoints

**CP11A-B** (after the Builder package)
- Must exist: `storage_policy.py`, the B2/B3 edits, T-S1…T-S3.
- Must pass: T-S*, the full Builder suite in strict mode on a `D:` or Linux runner, and hosted Builder CI.
- Must not exist: any Editor change in the Builder PR.
- On failure: stop. Editor work may continue (independent).

**CP11A-E** (after the Editor package)
- Must exist: the E1–E3 edits, T-D1…T-D6, the edited T-L2/T-L5, the README, the plan copy and the summary v1.22.
- Must pass: launcher suite, full `bun test ./unit`, check, build, and hosted Editor CI.
- On failure: stop.

**CP11A** (both PRs merged by the reviewer)
- WP12 may resume on non-`D:` machines.
- MG-1 is recorded as PENDING or PASS.

## Stop Conditions
Stop and report evidence, and do not redesign, if:
- the base tips differ in a MUST-change file;
- a listed symbol is missing or has a different signature (`assertNotCDrive`, `assertExportPathAllowed`, `resolvePythonInterpreter`, `syncPlayground`, `exportSession`, `_refuse_c_drive`, `Recorder.__init__`);
- `base` in `launch.mjs` no longer copies `process.env`, or the Builder service is no longer spawned with `...base`;
- an existing strict assertion would have to be weakened;
- any security behaviour in L9 would have to change;
- a hosted check fails for a reason not explained by this change;
- the remote has unrelated work in these files.

## Manual Gates
- **MG-1 (owner of gate: the collaborator who reported the block; result handed to Kais).** On a Windows machine with no `D:` volume and the workspace on `C:`:
  - create the venv at `<workspace>\outputs\venvs\builder-v2`;
  - run `node tooling/local-demo/launch.mjs --allow-any-drive`.
  - Expected: `LOCAL DEMO READY`; banner line `Storage     any drive (SIBAMBO_ALLOW_ANY_DRIVE=1)`; `Recorder` path under `<workspace>\outputs\mcp-sessions`; Ctrl+C removes discovery and keeps the playground.
  - WP11A may merge with MG-1 PENDING because the automated T-D4/T-D5 cover the guard path. WP12 on that machine is MG-1's real exercise.
- **MG-2 (Kais, optional).** On the owner machine, with nothing set, `node tooling/local-demo/launch.mjs --playground C:\x` still exits 2 with the strict message. T-L2 already covers this; MG-2 only confirms the shell has no stray variable.
- **Workspace instruction (Kais, local only, not pushed).** In the root `AGENTS.md`, after "Windows storage rule (user directive 2026-10-18)", add: "This rule applies to the owner's machine. Other machines set `SIBAMBO_ALLOW_ANY_DRIVE=1` (v2.7 WP11A)." The implementor must not edit the root `AGENTS.md`.

## Executor Completion Report Requirements
Report:
- files changed per repo;
- material deviations (or "none");
- every check with exact command, counts and limits, including both strict and override full-suite runs when executed on a `C:` machine;
- unverified claims (MG-1, MG-2);
- diff versus §Expected Final Diff;
- branch names, commit SHAs, PR numbers and hosted CI links per PR;
- the storage policy active during each run.

## Final adversarial pass (planner)
Ways a literal executor could go wrong, and how this plan prevents them:
- **Relaxing only `C:`, leaving the `D:` export check and the recorder strict** → L3, T-D2, T-S3.
- **Caching the variable at import, so tests cannot toggle it** → L4, T-D1.
- **Reading `os.environ` inside `recorder.py`, which breaks the existing `SimpleNamespace` patch** → B1 is a separate module, and B3 evaluates the switch first.
- **Strict tests silently passing in override mode on a collaborator's shell** → the T-L2/T-L5 env stripping, and the strict-run edit of the existing recorder test.
- **Changing owner defaults to workspace-relative "for consistency"** → L7, I5, T-D3 strict row.
- **Accepting `true`** → L1, T-D1, T-S1.
- **Widening into SE-05 tooling** → the MUST NOT list.
- **Treating a green `C:`-machine strict run as required** → the full-suite rule allows the known environmental failures, but only when listed.
