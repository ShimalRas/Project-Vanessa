# Vanessa Hub v0.7.1 · Performance Center and GPU optimization

Implemented 2026-11-16 in the existing project. No native desktop builds, paid/cloud
inference, model downloads or Windows security-policy changes were performed.

## Delivered behavior

**Balanced (8,192 tokens) is now the default**, in base settings and the active
project configuration. Performance preferences persist in
`config/performance-settings.yaml`. Four profiles are available: Eco 4,096,
Balanced 8,192, Advanced 12,288 and Extended 16,384. Inference serializes the actual
selected `options.num_ctx`; the controls do not merely relabel the interface.
Explicit `VANESSA_NUM_CTX` overrides remain supported and the effective context is
shown separately from the preferred profile. Profile preferences also apply to CLI
startup. An environment profile is honored unless an explicit context overrides it.

The new **Performance** navigation item provides actual model residency/placement,
Ollama version, footprint and model VRAM, NVIDIA device-wide dedicated VRAM, system
RAM, backend working set/private bytes, configured and resident contexts, generation
speed, TTFT, request timing, recent inference and context-budget metadata. Missing
readings display unavailable. Cancelled app requests are labeled separately from
the last completed model-call measurements.

Functional controls save the profile/keep-alive, load/unload the verified installed
local model, change HUD visual quality, refresh interval and low-resource mode.
Keep-alive is sent on each inference, defaulting to 300 seconds. Zero releases the
model after each request, including an empty manual load. Profile saves apply on
the next inference or explicit load; a resident-context mismatch is visibly reported.
No control downloads a model or restarts an externally started Ollama process.
Performance history covers instrumented Hub streaming requests; legacy synchronous
CLI/API calls and other Ollama clients do not provide model TTFT/history rows.

## Actual Hub before/after benchmark

The before run used frozen v0.7 backend source/configuration from the checkpoint;
the after run used v0.7.1. Both ran Vanessa's real orchestrator and provider with
streaming, the same installed Qwen3 4B Instruct model, full existing persona,
temperature 0, output cap 96 and disposable SQLite conversations. The three prompts
cover arithmetic, a simple Python function, and Vanessa's identity. Each ran twice;
the table uses the three second-round warm samples, not cold loads.

| Measurement | v0.7 before | v0.7.1 after |
| --- | ---: | ---: |
| Actual context | 16,384 | 8,192 |
| Ollama loaded footprint, decimal GB | 5.39 | 3.88 |
| Model VRAM, decimal GB | 4.27 | 3.88 |
| GPU placement by reported memory | 79.2% | 100.0% |
| Median backend TTFT | 462.17 ms | 195.94 ms |
| Median backend request duration | 1331.04 ms | 488.95 ms |
| Median reported generation speed | 21.28 tokens/s | 39.22 tokens/s |
| Basic quality smoke checks | 6/6 | 6/6 |

Loaded footprint decreased by 28.1% in this observation, with CPU
model offload removed. This is not a claim that all device RAM/GPU readings belong
to Vanessa. Model placement uses Ollama `size_vram / size`, not utilization. NVIDIA
readings include Windows and other GPU applications. TTFT begins at the backend
request, before browser delivery; the provider's persisted TTFT begins at provider
preflight. This distinction is shown in the panel.

This is a short sequential smoke benchmark on a busy laptop, not a statistically
controlled throughput study. Prompt caching, load state, thermal state, other apps
and generation length affect timing. Initial cold requests included model reloads
and were slower. Early measurements that included a follow-up residency lookup in
request time were superseded by the corrected `before-final`/`after-final` runs;
headline timing excludes that diagnostic lookup. Raw final data and method are in
[comparison.json](performance-evidence/comparison.json),
[before](performance-evidence/before-final.json) and
[after](performance-evidence/after-final.json).



All four profiles were also loaded through the actual local provider and checked via `/api/ps`; Balanced was restored afterward.

| Profile | Actual context | Reported footprint | GPU placement |
| --- | ---: | ---: | ---: |
| eco | 4,096 | 3.18 GB | 100.0% |
| balanced | 8,192 | 3.88 GB | 100.0% |
| advanced | 12,288 | 4.76 GB | 90.2% |
| extended | 16,384 | 5.39 GB | 79.2% |

[Real profile-load evidence](performance-evidence/profile-loads.json).

## Flash Attention and KV-cache experiments

The installed **Ollama 0.40.15** was verified through its version endpoint and
version-matched upstream source before using server flags. Experiments ran in a
separate loopback server on port 11435 using the existing trusted installed binary
and local model files. They used `OLLAMA_NUM_PARALLEL=1`,
`OLLAMA_MAX_LOADED_MODELS=1`, cloud disabled, and CUDA-only discovery consistently
for the experiment. The ordinary server's environment was never changed. Each
experimental model was unloaded and its server stopped after the run.

| 8,192-context variant | Loaded footprint | GPU placement | Median warm TTFT | Median tokens/s | Basic checks |
| --- | ---: | ---: | ---: | ---: | ---: |
| flash-off-f16 | 4.00 GB | 100% | 156 ms | 38.6 | 6/6 |
| flash-on-f16 | 3.88 GB | 100% | 156 ms | 42.5 | 6/6 |
| flash-on-q8 | 3.31 GB | 100% | 218 ms | 41.3 | 6/6 |
| flash-on-q4 | 3.01 GB | 100% | 218 ms | 40.5 | 6/6 |

Startup logs prove the requested options reached the runner: `-c 8192 -np 1`,
`--flash-attn on/off`, and `--cache-type-k/v q8_0` or `q4_0` for quantized variants.
Q8 reported a 612 MiB CUDA KV buffer. Server logs also record the loaded-model limit.
Only one model is installed, so a two-model eviction stress test was not performed.
GPU placement reached 100% for all four variants. The experimental timing sample
used the earlier Windows monotonic clock with coarser resolution; the final
before/after benchmark and production TTFT use a high-resolution counter.

**No Q8_0 or Q4_0 default was enabled.** Their six short checks passed, but they do
not establish long-context reasoning quality or extended stability. Q4 changes
cache precision more aggressively; model weight quantization remains Q4_K_M in all
cases. Flash Attention was verified working both ways. The regular runner was
observed with `--flash-attn auto`, `-np 1` and `-c 8192`, with no explicit KV-cache
quantization flag. Existing server defaults were preserved.

The launcher configures single parallel inference and one maximum loaded model
only when it starts its own verified 0.40.15 server. It also passes the selected
default context and keep-alive. It does not mutate a reused server's environment,
kill it, or claim its unknown flags are measured. App-level inference remains
single-request regardless. Other local Ollama clients can resize or unload the
shared model; the panel reports the current state and the next Vanessa inference
reasserts its selected context.

Sources: [version-matched Ollama environment options](https://raw.githubusercontent.com/ollama/ollama/v0.40.15/envconfig/config.go),
[KV-cache precision and parallelism guidance](https://docs.ollama.com/faq),
[actual residency fields](https://docs.ollama.com/api/ps), and
[version-matched truncate/shift controls](https://raw.githubusercontent.com/ollama/ollama/v0.40.15/api/types.go).

## Context and application optimization

The full Vanessa persona, current request, tool safety policy/schemas when needed,
and output-token reserve are protected. Recent whole user/assistant pairs are
selected within the remaining budget, followed by relevant confirmed long-term
memories and project/knowledge references. Lower-priority references are omitted
whole when they do not fit. No historical conversation or persistent memory is
modified or deleted to make room. No extra model calls generate background summaries.
The exact selected counts and estimated budget are inspectable in Performance.

The old one-byte-per-token bound rejected normal prompts under smaller profiles
because the full persona is roughly 6.8 KB. The new estimate accounts for text,
message framing and schemas. It is explicitly an estimate, not an exact tokenizer.
Verified Ollama `truncate:false` and `shift:false` prevent silent persona/history
 eviction if an unusual prompt exceeds the real limit; the request fails visibly
and stored conversations remain intact. Very large or non-English requests may
require a larger profile or shorter prompt. Advanced/Extended intentionally permit
higher memory consumption and possible CPU offload on this GPU.

Optimizations retain the existing HUD design:

- Coalesce only four fixed machine/status GET paths for 500 ms, including shared
  startup health/model reads. The map is bounded and invalidated before and after
  mutations. Private conversation/memory responses are never added to it.
- Skip the redundant initial conversation-list fetch. Load project editor roots,
  conversation associations and memory associations only when the editor is open.
- Collect telemetry only for visible relevant panels; polling remains sequential,
  abortable, visibility-aware and no faster than 30 seconds in low-resource mode.
- Preserve SVG memoization, CSS-only decoration, hidden-page suspension and reduced
  motion; no animation inference or 3D dependency was added.
- Reduce completed-run replay buffers from up to 2,048 events to 256 and clear the
  duplicate completed partial text. Keep the existing 32 request IDs / 15-minute
  idempotency window. Older replay cursors receive authoritative snapshots rather
  than resending an action. Persistent inference metadata stays capped at 100 calls.
- Keep the existing occupied-port refusal/supervisor. No extra permanent backend,
  inference server or background telemetry agent is introduced.
- Use explicit IPv4 loopback by default, avoiding localhost/IPv6 fallback latency
  on this machine. Redirects, proxies and cloud model metadata remain rejected.

Matched Edge observations used frozen/current web builds, identical disposable
backend fixtures, a 1440×960 viewport, reduced motion and 10 seconds idle:

| Browser observation | Before | After |
| --- | ---: | ---: |
| Initial local API requests | 11 | 8 |
| Idle Projects-page API requests | 5 | 1 |
| Main-thread task time over 10 s | 31.47 ms | 22.26 ms |
| Script time over 10 s | 19.99 ms | 3.86 ms |
| JS heap at final sample | 5.16 MiB | 4.38 MiB |

These single observations are not peak browser/process RAM benchmarks and are
sensitive to garbage collection and other activity. No matched backend RSS reduction
is claimed. The panel measured roughly 0.11 GB backend working set and 0.09 GB private
bytes in the real Edge fixture; the model runner and browser are separate processes.
See [UI before](performance-evidence/ui-before.json) and
[UI after](performance-evidence/ui-after.json).

## Preservation, migrations and tests

A source ZIP and consistent SQLite online backup were captured before changes in
`.tmp/performance-v071-20261116T085908Z`. Migration 005 adds nullable timing/context fields to
`hub_inference`; original rows and columns remain unchanged. It was rehearsed on a
copy before live migration. Integrity and foreign-key checks passed. At migration,
8 conversations, 30 messages, 0 pre-existing memory records and 2 tool audit records
were preserved, along with all other existing tables. Existing personality settings,
artwork, tools and native-source archives remain intact. See
[migration proof](performance-evidence/migration.json) and
[identity preservation](performance-evidence/identity-preservation.json).

Release verification:

- Backend regression suite: 246 passed; 4 skipped (three opt-in local live cases,
  subsequently run separately, and one Windows symlink privilege case).
- Actual local Ollama CLI/session persistence, cross-session memory and approved
  read-only tools: 3 passed separately.
- Frontend Vitest: 24 passed.
- Edge production/PWA suite: 11 passed, including actual installation/standalone
  launch and the new profile/load/unload/persistence/low-resource workflow.
- TypeScript/Vite production build, Ruff and Prettier checks passed.
- All four profiles are tested against serialized Ollama inference requests.
  Eco/Balanced residency and controls were tested in the real UI. All four contexts were additionally loaded through the real provider and
  verified against Ollama; the original 16K baseline is an actual Hub inference run.

A pre-existing Starlette/httpx test-client deprecation warning remains. No Windows
policy or symlink privilege was changed to make a skipped test pass.

## Files and operation

Main additions: `core/budget.py`, `hub/performance.py`, migration `v005_performance.py`,
`desktop/src/hub/PerformanceCenter.tsx`, backend/frontend/browser performance tests,
`scripts/benchmark_hub.py`, `benchmark_gpu.py`, `benchmark_ui.py` and
`benchmark_ui.cjs`. Modified settings/provider/orchestrator/tool budgeting,
run replay cleanup, HUD navigation/API client/project editor loading, launcher,
version metadata and documentation. No new runtime dependency was required.

Start normally, then open **Performance** in the left navigation:

```powershell
cd 'C:\Users\shima\Videos\Private AI\Vanessa'
powershell -NoProfile -File .\scripts\start-hub.ps1
```

If an old supervisor is still running, stop it with Ctrl+C before relaunching.
The frontend is already built. The PWA still requires its local services; this
release does not add a native executable or change Windows security protections.

[Performance overview screenshot](screenshots/v071-performance.png) ·
[Metrics and appearance screenshot](screenshots/v071-performance-metrics.png)

Future optional work: longer-context quality evaluation before adopting KV
quantization, repeated randomized latency measurements, and deeper process-memory
profiling. Quantized KV caches are not an automatic recommendation for all workloads.
