# IMPLEMENTATION SUMMARY — SIB-MCP-DEPTH-001 WP-16 (WP-31 step 2) v1.0

2026-12-22, Asia/Jakarta. Audit/test delivery. Engineering evidence collected; pending review/merge.

Parent objective: agent and owner can access the same modeling capabilities, with measured and visible limits. The 22 December [handoff v1.1](https://github.com/KaisAbiyyi/silabs-generator/blob/633bdcc6b5b626a2dc073e8e13311476c3855a11/docs/sibambo-workspace/implementation-plan/HANDOFF_PROMPT_2026-12-22_SIB-MCP-DEPTH-001-ALVIN_v1.1.md) supersedes WP-16 as WP-31 step 2 under the [proposed umbrella plan](https://github.com/KaisAbiyyi/silabs-generator/blob/633bdcc6b5b626a2dc073e8e13311476c3855a11/docs/sibambo-workspace/implementation-plan/MASTER_IMPLEMENTATION_PLAN_2026-12-22_SIB-EDITOR-REMAKE-001_v1.0.md). This audit is input to WP-21. No production budget or algorithm changes.

Identity: Editor SE-05 761b44e3d350b569b042c217a8375afffa9d7f36; Builder SE-05 1b4af7cc28eec6b72caad6678e733d2b8e218f12; SILABS docs 633bdcc6b5b626a2dc073e8e13311476c3855a11. Editor #46 remains a separate reviewed PR; its proposed behavior is excluded from the baseline.

## Prioritized limits

Locations below use Editor `apps/editor/src/lib/` (E), Builder `service/` (B); schema paths under E/arch/schemas. Reasons are inferred from the implementation's protection boundary unless explicitly documented. M = measured in the synthetic house below; N = not measured at a higher hard limit. No hard cap was raised, because the governing handoff v1.1 expressly prohibits changing legacy limits. Every N row needs an isolated equivalent-core experiment in WP-21 before selection of a new value. Input, accepted count, maximum and recovery must be surfaced even when the proper recovery is owner approval.

| Priority | Obstacle / code anchor | Present value or missing capability | Rationale / failure visibility | Measurement / proposal |
| --- | --- | --- | --- | --- |
| P0 | E/arch/patch.ts + edit-model.schema.json, edit_model | 64 changes per call | bounded transaction; says max but omits attempted count | M: 193 rejected in 15 ms (33,093 B); 32-change calls worked. Automatically partition only across explicitly agreed transaction boundaries; preserve atomic Undo. |
| P0 | E/arch/patch.ts, arch-module-v2 schema | 128 elements/module | metadata and rebake; generic split-call guidance does not solve document cap | M: 128 accepted, 160 rejected at 22 ms. Six 32-element zones support 192 elements. Design independently editable partitions with stable topology/joins in new core; disclose actual and max. |
| P0 | E/arch/model-ops.ts + model-ops.schema.json | 32 ops/call | bounded sequential geometry; says max, omits requested count | M: 33 refused in 1 ms at 3,553 B; 32 accepted in 10,347 ms, then 1 in 438 ms. Optimize incremental work before considering higher cap; preserve one Undo. |
| P0 | E/arch/model-ops.ts managed preflight, E/arch/managed.ts | MANAGED_MODULE blocks generic operations on architectural modules and indirect aliases | preserves managed source vs baked geometry; edit_model recovery only for supported architectural edits | N: CP7 tests prove refusal and rollback. New core must support shared operations and a safe explicit conversion; keep guard until then. |
| P0 | B/addon_tools.py TOOLS; E/authoring/protocol.ts; viewport renderer-host.ts capturePng | 0 agent RGB image or camera tools, A19 phase-1 restriction, human can see/inspect 3D | text/schematic view lacks lighting, composition, visibility and material context | N: WP-26 render_view under explicitly approved local-only contract, owner camera immutable; measured pixel/memory/latency and recording required. |
| P0 | E/authoring/protocol.ts ModelAction; E/arch/patch.ts & kernel.ts | no general boolean solids, intersect faces, terrain or arbitrary surface editing; manifold kernel limited to architectural evaluator | lack of shared topological operations, not an error limit | N: WP-24 new core; union/subtract/intersect with valid, invalid, touching/nonmanifold cases. |
| P0 | E/authoring/protocol.ts, material model in E/authoring/model.ts | no image texture, UV positioning or texture scale; color/opacity only | limited supported editable material; color is not texture | N: WP-25 owner; preserve texture bytes and UV round-trip. |
| P0 | E/authoring/protocol.ts, E/authoring/model.ts | no hide/lock face or edge, soften/smooth edge, entity locks; instance visibility and tags only | no per-face editable ownership/state representation | N: WP-23/25; same kernel + UI + MCP, retain existing owner controls. |
| P1 | E/arch/bake.ts | baked positions 8192, faces 4096, triangles 20,000, ring vertices 256, materials in document 512 | bounded mesh generation; named reason only, no numeric actual/max; ring schema allows 1024 then bake rejects >256 | N: house hit element cap first; benchmark curved/holed and detailed mesh, maintain memory accounting and consistent schema. |
| P1 | E/arch/walls.ts MAX_WALL_SEGMENTS | 256 raw/split wall segments | bounded junction solver; reason WALL_SEGMENTS omits values | N: 32 rooms × 4 limbs = 128 before split additional geometry. Measure high-valence intersections; localized solve and expose values. |
| P1 | E/arch/schema.ts, patch.ts, bake.ts, metadata.ts | 64 KiB canonical module JSON, 512 KiB architecture metadata, 64 modules | validated synchronized metadata + bounded serialization; per-call splitting cannot fix total cap | N: partitioned 6 modules, 41,041 B BOMC (compressed whole file, not metadata size). Keep compatibility; WP-21 derive storage quotas from raw metadata and streaming. |
| P1 | E/authoring/model.ts validateAuthoringDocument/modelOccurrences; organization.ts | path depth 32, occurrences 10,000, definitions 10,000; outliner/assets checks use >10,000 (boundary inconsistency); document 512 materials | cycle/memory guard; generic hierarchy/material errors | N: benchmark repeat-component deep/wide corpus; keep cycle prohibition; consistent counts and lazy traversal. |
| P1 | E/authoring/model.ts modelMetadata | combined guides + loose edges 20,000 | metadata size guard, generic primitive budget error | N: stress dense linework/guide geometry; chunk storage, show counts. |
| P1 | E/authoring/organization.ts | 128 tags, 256 assets, 10,000 assignments, names 1–128 chars | bounded metadata; generic Organization budget exceeded | N: build large reusable library case; paginate, stable IDs, report specific offending count. |
| P1 | E/arch/model-ops.ts, patch.ts, read-args.ts; B/agent_relay.py, bridge.py | request 256 KiB, with bridge envelope also included | memory/bounded IPC; Editor bytes visible, transport limits may reject first | M: 193 changes 33,093 B and 33 ops 3,553 B hit count first. Size benchmark with detailed polygons, advertise exact serialized envelope + split at safe boundaries. |
| P1 | E/arch/read-args.ts; E/agent/agent-link.ts; B/agent_relay.py, bridge.py | result 4 MiB, read guard reserves 64 KiB; inbound Editor/legacy bridge frame 1 MiB | bounded relay; committed oversized reply compacted to max 100 IDs <=256 chars; may return zero IDs, lost detail cannot be retrieved via receipt | N: region max reply 21,545 B. Add cursor/receipt lookup and stream reads; committed state/code preserved. |
| P1 | E/arch/perception.ts selectionRows, elementParameters, detail, instanceSummary | 50 selection, 32 path/ring points, 16 loop text vertices, 20 findings, 50 children | bounded output; selection and detail caps may obscure data. Some counts visible, no page for every clipped dimension | N: add full paginated selection/ring/children and query by exact ID; never silently clip. |
| P1 | E/arch/perception.ts parseSceneArgs | 50 default, 500 max per list, query max 256 chars; no cursor | bounded overview, hidden counts, narrowing by query | M: raising supported default 50→500 gave 10,476 B both; 104→72 ms (single run, no speed conclusion). Cursor rather than arbitrary fixed maximum. |
| P1 | E/arch/perception.ts parseElementArgs | IDs 1–20, each <=512 chars; page 0..1,000,000, pageSize 1..400 default 100 | result bounds; actual pages visible for detailed faces/edges | N: benchmark large entity; keep paging, actual/maximum on reject. |
| P1 | E/arch/perception.ts parseRegionArgs; checks.ts parseCheckArgs | 100 default, 1000 max; query region include types elements/instances/faces/edges; check severity filter | bounded lists, hidden counts; no offset cursor | M: same region default hid 92 of 192 rows, 11,274 B/69 ms; max returned all 192, 21,545 B/65 ms. Check max 8,279 B/64 ms. Cursor + caller-selectable page; prioritize region. |
| P1 | E/arch/plan.ts freeform cut solver | 250,000 raw crossings, 20,000 merged cut segments, summary first 10 findings | bounded floor-plan computation; crossing error incorrectly cites segment cap 20,000 when raw crossing exceeded 250,000 | N: floor plan high-crossing stress; fix metric name/actual/max in new implementation; clip/paginate with visible counts. |
| P1 | E/arch/findings.ts | 10 newly added / 10 resolved findings per receipt | bounded receipt; totals are available but full per-write evidence requires follow-up | N: use receipt page and stable issue keys. |
| P1 | E/authoring/bomc-authoring.worker.ts | 20,000 forward or inverse document edits per composite | protects transaction, history memory; over-limit actual edits in detail | N: use incremental changes plus one atomic journal transaction in core. |
| P1 | E/arch/errors.ts / B/errors.py | BUDGET_EXCEEDED generic split-call nextAction; INVALID_COMMAND/geometry often generic; owner gates and timeout have useful instructions | uniform catalogue but local restrictions need distinct recovery | M: module cap guidance is misleading even when split calls already used. Add named structured budget fields (current, requested, maximum, unit, recovery) and validate responses. |
| P1 | E/authoring/protocol.ts, B/addon_tools.py | agent undo own entries only, max 10 per call; no redo, no save/open/export/tool for result into SILABS | intentional owner authority/history safety, not missing kernel alone | N: preserve owner gates; WP-22/31 explicit consent, save/download eligibility and result identity; never undo owner entries. |
| P1 | E/arch/model-ops.schema.json + E/authoring/model.ts, curves.ts | selection 4096, array count 100, face loop 256, curve segments 3..256, follow-me edges 256, path depth 32 | bounded complexity, input range; UI model shares some maxima; Follow Me also refuses sharp/reversing path | N: stress high-detail repeated patterns; avoid tessellation imposed by caller, explicit chunking; preserve invalid/infinite geometry checks. |
| P1 | E/arch/schemas/edit-model + arch-module-v2 | wall path 256, ring 1024, holes 32, material list 128 and numerical ranges per appendix | schema/geometry compatibility; some narrower effective bake caps | N: measure detail and precision with real large models, schema linked to capabilities. |
| P2 | E/authoring/bomc-authoring-client.ts & worker.ts | queue max 32 each, response cache 32; old request IDs refused | bounded worker queue/replay; BUSY omits queue usage | N: record queued/running duration with backpressure; do not increase concurrency until measured. |
| P2 | B/agent_relay.py, bridge.py; E/agent/agent-host.ts | read 30 s, write 120 s, socket 130 s, future 135 s; owner busy wait 5 s, poll 50 ms, lease 60 s | protects owner and prevents hangs; timeout may still commit, nextAction asks describe_scene; lease retryAfterMs present | M: 32 detail ops took 10.347 s on worker only. Queue/transport/UI time excluded. Keep guard; add progress/cancel and receipt lookup; no timeout increase. |
| P2 | E/agent/agent-link.ts | reconnect 1,2,4,8,16,30 s max; call ID 1..128 chars, tool <=64, session <=128 | transport validation; malformed frames discarded, no sender detail | N: structured protocol rejection before dispatch where authenticated, preserve credential boundary. |
| P2 | B/recorder.py, E/agent/agent-host.ts | 50 MiB session recorder stops with truncated marker, 50 recent activity rows | disk/history bounded; subsequent events not retained | N: rotating logs/receipt index with owner opt-in and visible truncation. |
| P2 | B/brief_reader.py, SILABS storage.ts | narrative 64 KiB; JSON 256 KiB; PNG 2 MiB; active pointer 4 KiB | bounded offline brief reads; error lacks observed size and max; story compiler truncates from end | M: CP1 actual narrative 5680 B, byte-identical. Page larger detail explicitly, make truncation visible, preserve local isolation. |
| P2 | B/auth.py, B/app.py | ticket length 32..512, TTL <=300 s, owner request 16 KiB; lease/pause | credential isolation/owner safety | N: retain; expose actionable expiration/owner renewal without returning credential. |
| P2 | B/draft_ws.py | draft path (separate from add-on) queue 64 events / 4 MiB, replay 128 events / 8 MiB, send deadline 5 s | backpressure/replay memory | N: distinct draft transport; measure when WP-30 migrates it, preserve replay semantics. |
| P2 | packages/bomc-document/src/binary.ts, document.ts | uint32 file/section offsets (4,294,967,295), safe integer counters | format contract, no change authorized | N: no large allocation test; streaming and Rust proof in WP-21/22; preserve file format until contract approved. |
| P2 | E/authoring/ModelingPanel.svelte; B/guide/addon/freeform.md | flip via negative scale, rotate with copy false and radial pivot (guide only demonstrates radial array); material sample, asset details & tags not fully discoverable | exposed operation fields but incomplete worked examples. Existing guide does explain radial arrays and instance hide | N: add tested flip/rotate examples after Builder write access; list operation result IDs and guide manifest. |

## Missing capabilities and parity

The pinned [623-feature inventory v2.0](https://github.com/KaisAbiyyi/silabs-generator/blob/633bdcc6b5b626a2dc073e8e13311476c3855a11/docs/sibambo-workspace/research/SKETCHUP_FEATURE_INVENTORY_2026-12-22_v2.0.csv) supplies per-feature ID, code basis, priority and target WP for the larger SketchUp gap. Counted directly: 49 ADA, 82 SEBAGIAN, 492 BELUM. It is a source inventory, not proof of browser/MCP parity. Missing/partial counts by target: WP-22 14/8; WP-23 48/43; WP-24 69/4; WP-25 53/14; WP-26 69/4; WP-28 65/1; WP-29 47/0; WP-30 29/6; WP-31 4/2; NANTI 94/0. Further measurement needs a feature-specific implementation contract.

| Editor action (actual entry point) | MCP operation | Current parity / gap |
| --- | --- | --- |
| Rectangle, closed loop via line, push/pull (authoring/tools.ts submit) | model_ops raw CREATE_RECTANGLE / CREATE_FACE_LOOP / PUSH_PULL_FACE; historical EXTRUDE_RECTANGLE | same flat commands; standalone unclosed line is not a general MCP raw command. |
| Select / enter context / outliner / box | model_ops selection/path, describe_scene | agent can choose operands by ID, no action to change owner selection/edit context; read selection capped 50. Owner context remains owner-controlled. |
| Make Group / Component; unique/explode; erase | group / unique / explode / erase | shared ModelAction, managed exclusion. |
| Move, copy, linear and radial array, Rotate | transform | shared action, count 100; rotate not fully documented. |
| Scale and Flip | scale | shared action, negative factors accepted; guide incomplete. |
| Offset/inset; circle/polygon/arc; follow-me | offset / curve / follow-me | shared action; geometry guards and schema ranges. |
| Paint; sample selected material | paint / describe_element | color/opacity only; sampling is a UI read, text read is partial. |
| Tags add/assign/show | tag-create / tag-assign / tag-visibility | shared action, instance based; managed indirect refusal. |
| Entity rename/show; asset create/insert/delete | entity-info / asset-create / asset-insert / asset-delete | shared action; no explicit full asset library metadata/statistics read tool. |
| Guide line/point, delete guides | guide / clear-guides | shared action; explicit guide/loose-edge metadata read incomplete. |
| Tape measure | measure | operands supported, UI gestures and agent forms differ; data values unit-tested. |
| Managed wall, opening, slab, space (agent architecture) | edit_model create_module, add, update, remove, set_module, remove_module, set_material, remove_material | MCP structured semantics only. UI generic modifications may detach the managed module, no equivalent parametric creation/update form. Jarwo WP-22/24 shared registry. |
| Floor plan panel / diagnostics | get_floor_plan, check_model, query_region | plan and diagnostics available; exact UI control of camera/visibility absent. |
| Owner undo, redo | undo(steps) | agent own-only, no redo; preserve owner history ownership. |
| New/open/save/save-as, preview, close | none | owner-only file gate; bridge output to SILABS future WP-31. |
| Orbit, pan, zoom extents, preset/scene, style/shadows, viewport PNG | none | no agent view; central WP-26 design. |
| Solid intersection, textured materials/UV, smooth/soft edge, face/edge hide/lock, section, dimensions/text, cross-document clipboard, purge/statistics | absent or partial both sides | inventory routes WP-23–29; no feature added here. |

The new parity test compares the actual ModelAction discriminants, JSON schema action consts, and literal sender call sites in the current ModelingController/ModelingPanel; flat raw command submit sites match schema except historical extrusion shorthand. It fails if a newly added action in these entry points appears on only one side. Existing semantic gaps above remain open. Static coverage cannot discover a new UI-only feature implemented outside this path or a field-level mismatch within a shared action. WP-31 step 3 command registry must make those actions enumerable and use a common corpus to prove runtime geometry equivalence.

## Reproducible measurement

Run from `apps/editor` with Bun 1.4.4, workspace TEMP/TMP, no open owner document or LLM:
```
bun run unit/agent/wp16-house-probe.ts
bun test unit/agent/wp16-parity.test.ts unit/arch/model-ops-cp7.test.ts unit/arch/edit-model-cp6.test.ts unit/arch/perception-cp8.test.ts
bun run check
```
Synthetic 48-room grid (4 × 3 m room each, separated by 1 m aisle), each room a closed wall, door, slab, space. Calls go to the actual AuthoringWorkerDispatcher and use real BOMC write/ACK, with no relay, GPU or UI timing. Used same house geometry for single-module and partitioned variants. RSS is whole Bun process at sample points, includes both retained workers in this run and is not peak allocation. Windows i5-12450H, 12 logical CPUs. One run, no claim of statistical hardware comparison.

| Case | Request B / result B | elapsed ms; RSS after | Result |
| --- | --- | --- | --- |
| 193 changes | 33,093 / 198 | 15; 62,922,752 B | refused, rev 0→0 |
| 32 rooms/128 elements | 5,555 / 780 (last batch) | 490; 203,481,088 B | accepted, rev 4→5 |
| next 8 rooms | 5,555 / 229 | 22; 204,021,760 B | rejected at 128 elements; rev 5→5 |
| last successful monolith | BOMC 36,451 | 56; 211,177,472 B | save |
| 6 zones × 8 rooms | max 5,626 / max 777 | per call 75–325; 243,466,240 B last | 48 rooms, 192 elements |
| partitioned save | BOMC 41,041 | 61; 274,526,208 B | save |
| query region 100 / 1000 | result 11,274 / 21,545 | 69 / 65; 275,230,720 / 277,671,936 B | hidden 92 / 0 |
| 33 freeform detail ops | 3,553 / 193 | 1; 275,152,896 B | rejected, rev 6→6 |
| 32 then 1 ops | 3,445 / 1,780; 117 / 171 | 10,347 + 438; 337,580,032 B | accepted, rev 6→8 |
| final BOMC | 42,153 | 52; 341,057,536 B | save |

No experimental cap override. A larger supported caller default (region 100→1000, scene 50→500) is measured; partitioning shows the actual legacy workaround. The rest of the numbers remain N and must be measured in the new core before choosing hard maxima. In particular, a 128-element module cannot be fixed by only splitting calls.

Raw compact JSONL (24 rows, local artifact): `<WORKSPACE>/outputs/agent-depth/wp16-house-probe.jsonl`, SHA256 `8b0283cde19741cef02a69a308c3de692361a3835a16f6852caea8868532425e`. No raw benchmark geometry committed.

## Sandbox scripting research — decision input only

A restricted browser worker could express patterns/parameters, run bulk deterministic operations and return detailed logs; if it feeds the same validated shared command protocol, it can eliminate repetitive agent calls without bypassing Undo. Risks include arbitrary JS access to document/network/storage/context, denial-of-service through infinite loops or allocations, hidden non-determinism, injection from model strings, and invalid geometry or partially applied changes. A potential decision contract: separate opaque-origin worker, no DOM/credential/storage/network/host APIs; narrow typed command data and explicit capabilities (no arbitrary object access); deterministic inputs, bounded instruction count, memory, output size and wall time; terminate worker on breach, collect validated commands without mutation, commit atomically via canonical command registry only after whole script validates; return IDs, trace/hash, exact budget and errors; owner opt-in, reviewable script and session record. No eval/runtime implemented, no credentials changed, no external model transfer. Kais must approve a new PLAN after CP-B before any implementation.

## Checks, diff scope, status

- Focused CP6/CP7/CP8 plus new parity: 62 passed, 0 failed, 2889 assertions, four files. New parity alone 2 passed.
- `bun run check`: zero errors/warnings. Earlier probe failed malformed CREATE name; corrected the test to actual 'Untitled' contract. Final probe completed, recorded expected budget failures.
- Changes: this summary, `apps/editor/unit/agent/wp16-house-probe.ts`, `apps/editor/unit/agent/wp16-parity.test.ts`. No code in production, Builder, SILABS, schema or format. The schema numeric inventory below is derived from pinned read-only schemas.
- WP-07: separate SILABS PR #3 awaiting review/merge. WP-10 #2 awaits WP-07 merge before rebase. Builder write permission unavailable, access requested on #104; no fork. Guide flip/rotate documentation is pending access.
- WP-16/WP-31 step 2 local evidence complete for named sample; hosted CI, owner/reviewer acceptance and comprehensive high-limit experiments pending. WP-21, WP-23, WP-24, WP-26, WP-31 step 3–4 remain unstarted, pending Kais-approved plan and CP-B. No legacy WP-17/18 implementation.

## Exact schema range appendix

Each row gives a JSON pointer to the pinned constraint. These bounds exist to validate request/metadata size, representation and supported domain geometry. Higher hard limits were not exercised. WP-21 must measure actual complexity and WP-31 must expose the relevant range in errors. Keep representational/validity bounds until a new contract is approved.

| Schema | Pointer | Bounds |
| --- | --- | --- |
| arch-module-v2.schema.json | `#/$defs/coord` | minimum=-10000, maximum=10000 |
| arch-module-v2.schema.json | `#/$defs/vec2` | minItems=2, maxItems=2 |
| arch-module-v2.schema.json | `#/$defs/ring` | minItems=3, maxItems=1024 |
| arch-module-v2.schema.json | `#/$defs/transform` | minItems=16, maxItems=16 |
| arch-module-v2.schema.json | `#/$defs/transform/items` | minimum=-1000000, maximum=1000000 |
| arch-module-v2.schema.json | `#/$defs/material/properties/rgba` | minItems=4, maxItems=4 |
| arch-module-v2.schema.json | `#/$defs/material/properties/rgba/items` | minimum=0, maximum=255 |
| arch-module-v2.schema.json | `#/$defs/material/properties/opacity` | minimum=0, maximum=1 |
| arch-module-v2.schema.json | `#/$defs/wall/properties/path` | minItems=2, maxItems=256 |
| arch-module-v2.schema.json | `#/$defs/wall/properties/thickness` | minimum=0.01, maximum=2 |
| arch-module-v2.schema.json | `#/$defs/wall/properties/height` | minimum=0.01, maximum=100 |
| arch-module-v2.schema.json | `#/$defs/slab/properties/holes` | maxItems=32 |
| arch-module-v2.schema.json | `#/$defs/slab/properties/thickness` | minimum=0.01, maximum=5 |
| arch-module-v2.schema.json | `#/$defs/opening/properties/along` | minimum=0, maximum=100000 |
| arch-module-v2.schema.json | `#/$defs/opening/properties/width` | exclusiveMinimum=0, maximum=100 |
| arch-module-v2.schema.json | `#/$defs/opening/properties/height` | exclusiveMinimum=0, maximum=100 |
| arch-module-v2.schema.json | `#/$defs/opening/properties/sillHeight` | minimum=0, maximum=100 |
| arch-module-v2.schema.json | `#/$defs/space/properties/name` | minLength=1, maxLength=64 |
| arch-module-v2.schema.json | `#/$defs/module/properties/moduleId` | maxLength=180 |
| arch-module-v2.schema.json | `#/$defs/module/properties/revision` | minimum=1, maximum=4294967295 |
| arch-module-v2.schema.json | `#/$defs/module/properties/name` | maxLength=80 |
| arch-module-v2.schema.json | `#/$defs/module/properties/materials` | maxItems=128 |
| arch-module-v2.schema.json | `#/$defs/module/properties/elements` | maxItems=128 |
| edit-model.schema.json | `#/properties/changes` | minItems=1, maxItems=64 |
| edit-model.schema.json | `#/properties/baseRevision` | minimum=0, maximum=4294967295 |
| edit-model.schema.json | `#/$defs/coord` | minimum=-10000, maximum=10000 |
| edit-model.schema.json | `#/$defs/vec2` | minItems=2, maxItems=2 |
| edit-model.schema.json | `#/$defs/ring` | minItems=3, maxItems=1024 |
| edit-model.schema.json | `#/$defs/moduleId` | maxLength=180 |
| edit-model.schema.json | `#/$defs/transform` | minItems=16, maxItems=16 |
| edit-model.schema.json | `#/$defs/transform/items` | minimum=-1000000, maximum=1000000 |
| edit-model.schema.json | `#/$defs/material/properties/rgba` | minItems=4, maxItems=4 |
| edit-model.schema.json | `#/$defs/material/properties/rgba/items` | minimum=0, maximum=255 |
| edit-model.schema.json | `#/$defs/material/properties/opacity` | minimum=0, maximum=1 |
| edit-model.schema.json | `#/$defs/wall/properties/path` | minItems=2, maxItems=256 |
| edit-model.schema.json | `#/$defs/wall/properties/thickness` | minimum=0.01, maximum=2 |
| edit-model.schema.json | `#/$defs/wall/properties/height` | minimum=0.01, maximum=100 |
| edit-model.schema.json | `#/$defs/slab/properties/holes` | maxItems=32 |
| edit-model.schema.json | `#/$defs/slab/properties/thickness` | minimum=0.01, maximum=5 |
| edit-model.schema.json | `#/$defs/opening/properties/along` | minimum=0, maximum=100000 |
| edit-model.schema.json | `#/$defs/opening/properties/width` | exclusiveMinimum=0, maximum=100 |
| edit-model.schema.json | `#/$defs/opening/properties/height` | exclusiveMinimum=0, maximum=100 |
| edit-model.schema.json | `#/$defs/opening/properties/sillHeight` | minimum=0, maximum=100 |
| edit-model.schema.json | `#/$defs/space/properties/name` | minLength=1, maxLength=64 |
| edit-model.schema.json | `#/$defs/create_module/properties/name` | maxLength=80 |
| edit-model.schema.json | `#/$defs/create_module/properties/materials` | maxItems=128 |
| edit-model.schema.json | `#/$defs/set_module/properties/name` | maxLength=80 |
| edit-model.schema.json | `#/$defs/remove_material/properties/materialId` | minLength=1, maxLength=64 |
| model-ops.schema.json | `#/properties/ops` | minItems=1, maxItems=32 |
| model-ops.schema.json | `#/properties/baseRevision` | minimum=0, maximum=4294967295 |
| model-ops.schema.json | `#/$defs/coord` | minimum=-1000000, maximum=1000000 |
| model-ops.schema.json | `#/$defs/point` | minItems=3, maxItems=3 |
| model-ops.schema.json | `#/$defs/path` | maxItems=32 |
| model-ops.schema.json | `#/$defs/path/items` | minLength=1, maxLength=180 |
| model-ops.schema.json | `#/$defs/selectionItem/oneOf/0/properties/id` | minLength=1 |
| model-ops.schema.json | `#/$defs/selectionItem/oneOf/1/properties/id` | minLength=1 |
| model-ops.schema.json | `#/$defs/selection` | minItems=1, maxItems=4096 |
| model-ops.schema.json | `#/$defs/flatCommand/oneOf/1/properties/points` | minItems=4, maxItems=4 |
| model-ops.schema.json | `#/$defs/flatCommand/oneOf/2/properties/points` | minItems=3, maxItems=256 |
| model-ops.schema.json | `#/$defs/flatCommand/oneOf/3/properties/faceId` | minLength=1 |
| model-ops.schema.json | `#/$defs/flatCommand/oneOf/3/properties/distance` | minimum=-1000000, maximum=1000000 |
| model-ops.schema.json | `#/$defs/flatCommand/oneOf/4/properties/entityId` | minLength=1 |
| model-ops.schema.json | `#/$defs/flatCommand/oneOf/4/properties/distance` | minimum=-1000000, maximum=1000000 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/1/properties/name` | minLength=1, maxLength=128 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/3/properties/count` | minimum=1, maximum=100 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/3/properties/radial/oneOf/1/properties/angleDegrees` | minimum=-360000, maximum=360000 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/5/properties/instanceId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/6/properties/instanceId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/7/properties/faceId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/7/properties/distance` | minimum=-1000000, maximum=1000000 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/8/properties/segments` | minimum=3, maximum=256 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/8/properties/sweepDegrees` | minimum=-360000, maximum=360000 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/9/properties/faceId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/9/properties/edges` | minItems=1, maxItems=256 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/10/properties/name` | minLength=1, maxLength=128 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/11/properties/tagId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/12/properties/instanceIds` | minItems=1, maxItems=4096 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/12/properties/instanceIds/items` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/12/properties/tagId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/13/properties/instanceId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/13/properties/name` | minLength=1, maxLength=128 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/14/properties/instanceId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/14/properties/name` | minLength=1, maxLength=128 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/15/properties/assetId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/16/properties/assetId` | minLength=1 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/17/properties/name` | minLength=1, maxLength=128 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/17/properties/rgba` | minItems=4, maxItems=4 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/17/properties/rgba/items` | minimum=0, maximum=255 |
| model-ops.schema.json | `#/$defs/modelAction/oneOf/17/properties/opacityU16` | minimum=0, maximum=65535 |

## User Test Card

Kais: the audit adds no production feature or user-facing control. To reproduce on your machine, use the three commands in Reproducible measurement in a fresh Editor checkout at the PR head, with the same Bun version. Observe BUDGET_EXCEEDED on 193 changes, on the attempt to exceed 128 elements in one module, and on 33 freeform ops. Confirm the six-zone model saves and the 1000-row region request exposes all 192 matching items. For future owner tests, use your own agent only after Kais-approved new core contracts. Report exact branch SHA, script stdout, machine specs, and any different first limit; if a real session reveals a missing operation, supply session ID, tool and error. No owner test has been run by the implementer.
