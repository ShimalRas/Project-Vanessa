# Vanessa development requirements

- All initial development releases default to LOCAL-ONLY inference through the
  installed Ollama model `qwen3:4b-instruct` on loopback.
- Do not invoke OpenAI, Anthropic, Gemini, or any other paid cloud inference API
  for application development, tests, normal operation, errors, or fallback.
- Optional provider interfaces may exist, but adding credentials must never
  activate a provider. A future cloud feature requires separate, explicit user
  configuration and enablement, plus permission for the transmitted context.
- Never introduce automatic paid/cloud fallback. Local failures must report an
  error while preserving local-only policy.
- After dependency/model download, normal operation must work without internet.
  Keep conversation and future memory persistence local. Do not add background
  downloads, model pulls, external telemetry, or remote storage to runtime paths.
- Keep provider mode, model, and disabled cloud/fallback status visible in the
  terminal and local API. Regressions must be covered by tests that trap outbound
  requests and prove private conversation data never reaches a cloud service.
- A loopback Ollama URL alone does not establish local inference: reject remote
  model metadata before sending conversation text to Ollama.
