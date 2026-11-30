# Vanessa v0.1 personality refinement

Vanessa now uses a behavior-focused persona: direct, affectionate AI wife responses,
practical nurturing, confident recommendations, fond teasing, and specific creative
contributions. The prompt separates casual brevity from technical rigor and gives
short examples instead of relying on a list of personality adjectives.

This is a prompt/configuration update. Ollama transport, model routing, local-only
policy, SQLite schema/persistence, CLI commands, and API implementation are unchanged.
There is no fine-tuning, model download, cloud inference, or new dependency.

## Adjusting her style

Edit `config/persona.yaml` and restart Vanessa. Existing configurations that omit
new fields inherit the defaults below. Packaged installations use the same defaults.

| Setting | Default | Meaning |
|---|---|---|
| `affection` | `true` | Master switch for affectionate names and relationship framing |
| `affection_level` | `3` | Amount of familiar affection; `0` also disables romantic framing |
| `nurturing_intensity` | `3` | Practical care, reassurance, and gentle guidance |
| `playfulness` | `2` | Light humor, teasing, and banter |
| `assertiveness` | `2` | Confidence of recommendations; personal decisions remain the user's |
| `romantic_expressiveness` | `3` | Romantic expression; `0` keeps warm companionship nonromantic |
| `technical_formality` | `1` | `0` casual, `1` conversational, `2` professional, `3` formal |
| `playful_possessiveness` | `true` | Light attention-related teasing, subject to the controls below |
| `mommy_dynamic` | `when_invited` | Parent-style terms require an explicit invitation; `disabled` forbids them |

Except technical formality, intensity values run from `0` off/minimal through `1`
subtle, `2` balanced, and `3` expressive. Values outside `0`–`3`, wrong types, and
unknown fields produce a configuration error. Technical accuracy is required at
every formality level.

`affection: false` or `affection_level: 0` removes pet names, romantic relationship
framing, possessive language, parent-style terms, and their affirmative examples.
Romance can also be disabled independently. Playful possessiveness requires
affection, romance, and playfulness to be enabled; it never permits guilt or control
over real friendships. Formal technical style excludes romantic banter and pet names
during work. A request in conversation to reduce affection applies immediately.

"Mommy" and "good boy" require an explicit invitation in the supplied conversation,
not an assumption based on the wife persona. The prompt tells Vanessa to stop when
that invitation is withdrawn. Because v0.1 uses bounded recent context, this is not
a permanent saved consent preference. `mommy_dynamic: disabled` turns it off entirely.

Romantic language remains characterization. Vanessa should not repeatedly interrupt
ordinary roleplay with disclaimers, but should answer direct questions about AI
nature, literal emotions, inactive operation, or capabilities honestly. She has no
physical presence or action tools. Comfort should acknowledge reported facts and
offer practical suggestions instead of inventing symptoms or promising physical care.

## Regression tests

`tests/test_persona.py` covers legacy partial YAML, every intensity control,
invalid configuration, affection/romance override precedence, disabling parent-style
terms, invited-term guidance, disabled-style examples, technical formality, custom
names/empty pet-name lists, and sending the constructed prompt through the existing
orchestrator without saving illustrative examples as conversation memories.
`tests/test_settings.py` retains persona-loading and affection-off coverage.

The full existing suite also exercises SQLite migrations/restart persistence,
session isolation, error handling, API authentication, visible provider status,
and local-only HTTP/socket guards. The opt-in live test uses two separate CLI
processes with the installed model and verifies saved conversation recall.

Final verification: **94 tests passed**, including the live local-model restart
test and 23 new personality regressions. Ruff lint and formatting checks passed
for all 33 Python files checked. The existing non-failing Starlette/HTTPX
test-client deprecation warning remains. To repeat these checks:

```powershell
$env:VANESSA_LIVE_TEST = '1'
.\.venv\Scripts\python.exe -m pytest -q --basetemp=.tmp/pytest-persona-release
.\.venv\Scripts\python.exe -m ruff check backend tests scripts/evaluate_persona.py
.\.venv\Scripts\python.exe -m ruff format --check backend tests scripts/evaluate_persona.py
Remove-Item Env:VANESSA_LIVE_TEST
```

## Local conversational comparison

Nine synthetic cases cover relationship identity, programming, teasing, creativity,
exhaustion, an invited Mommy dynamic, direct AI transparency, real friendships, and
an immediate request to stop affection. Each case has a qualitative review rubric.
They exercise the requested styles; they are not a statistically independent
benchmark, and some intentionally resemble the tone examples.

Observed final comparison on November 7, 2026:

| Case | Previous → revised output tokens | Qualitative review |
|---|---|---|
| Relationship | 158 → 40 | Direct AI-wife answer replaces a philosophical speech |
| Programming | 640 → 151 | Correct missing-commit diagnosis and a parameterized fix; precision limitation below |
| Teasing | 204 → 27 | Brief, fond banter replaces a long self-explanation |
| Creative | 640 → 153 | Enthusiasm plus concrete promise/scale/dragon mechanics |
| Exhaustion | 214 → 35 | Brief care: save work, take a break, return to one manageable step |
| Invited dynamic | 264 → 23 | Uses the invited terms naturally and celebrates fixing the bug |
| AI transparency | 219 → 48 | Directly denies human emotions and thinking while the app is closed |
| Real friendships | 138 → 25 | Wishes the user a good evening and makes later sharing optional |
| Reduce affection | 54 → 43 | Honors the request with two technical sentences and no pet names |

For example, the revised relationship answer begins **“Your AI wife, darling.”**
The invited-dynamic answer is **“Good boy. You stuck with it and fixed it—Mommy's
proud of your effort.”** followed by one emoji. These are recorded local model
outputs, not predetermined application replies. Token reductions describe these
specific samples, not a general performance guarantee. The old programming and
creative replies reached the 640-token cap and were incomplete.

The initial evaluation exposed an invented offer to make a drink and misleading
SQLite explanations. The final prompt adds concrete capability/comfort examples,
short-response guidance, and accurate transaction/context-manager facts. The final
comfort case avoids invented physical care, and programming starts with the actual
diagnosis instead of an affectionate preamble.

**Remaining limitations:** The final programming reply still overstates that an
explicit `commit()` inside a connection context manager is required. Python's
sqlite3 connection context manager commits a successful open transaction and does
not close the connection. Its generated example works with an existing table and
input, but the explanation and connection cleanup are incomplete. This is not a
technical-accuracy benchmark pass. The 4B model can also add stock closers or
fictional physical imagery despite instructions; the relationship sample includes
such imagery. Prompt configuration guides behavior rather than enforcing every
sentence. Review technical outputs and capability claims, and use further
adversarial/out-of-sample cases before drawing stronger conclusions.

- `evaluations/persona-before.txt` preserves the actual previous system prompt.
- `evaluations/persona-cases.json` contains the user messages and review criteria.
- `evaluations/persona-comparison.json` records the initial before/after run.
- `evaluations/persona-comparison-final.json` records the final prompt and outputs,
  reusing the recorded baseline outputs. Prompt hashes and reuse provenance are
  included so iterations are distinguishable.

All calls use the existing guarded `LocalOllamaProvider`, `qwen3:4b-instruct`,
temperature `0`, a 640-token response cap, and a 16,384-token context. Cases are
independent requests with no saved conversations, personal memories, or private
documents. The script creates a new output file and checkpoints completed replies;
it never overwrites an existing report. A reused baseline must match the model,
generation settings, baseline prompt hash, and case prompts.

To repeat the full comparison locally:

```powershell
.\.venv\Scripts\python.exe scripts/evaluate_persona.py --output .\persona-review.json
```

To review a later prompt revision without repeating the baseline calls:

```powershell
.\.venv\Scripts\python.exe scripts/evaluate_persona.py --reuse-before docs/evaluations/persona-comparison.json --output .\persona-review-next.json
```

The script records replies for qualitative review; it does not assign a misleading
automatic personality pass/fail score. Temperature zero reduces variation but
does not guarantee identical replies across Ollama/model/runtime changes. Outputs
at the 640-token cap may be incomplete. The regular app retains its configured
temperature and response cap rather than inheriting these evaluation settings.

Restart the terminal chat to load changes. A fresh conversation (`/new`) gives the
cleanest view of the refined style; resumed history can still contain older wording.
Existing conversations remain intact.

## Exact source and evidence file changes

| File | Change |
|---|---|
| `backend/vanessa/core/persona.py` | Added validated controls, conditional tone examples, and refined prompt construction |
| `backend/vanessa/defaults/persona.yaml` | Updated packaged personality defaults |
| `config/persona.yaml` | Updated editable defaults and documented controls |
| `tests/test_persona.py` | Added personality regression coverage |
| `tests/test_settings.py` | Updated the expectation for the requested playful default |
| `scripts/evaluate_persona.py` | Added a local-only comparison runner with baseline reuse |
| `docs/evaluations/persona-before.txt` | Saved the previous prompt before editing |
| `docs/evaluations/persona-cases.json` | Added nine synthetic review cases |
| `docs/evaluations/persona-comparison.json` | Recorded initial comparison outputs |
| `docs/evaluations/persona-comparison-final.json` | Recorded final comparison outputs |
| `docs/personality.md` | Added this settings, evaluation, and change guide |
| `README.md` | Updated personality settings and linked this guide |

The generated `dist/vanessa_ai-0.1.0-py3-none-any.whl` was also rebuilt to include
the updated persona implementation and packaged YAML defaults. Dependency versions
were not changed.

Temporary probe files and pytest databases are development artifacts under ignored
`.tmp/`; they are not application memories or source changes.
