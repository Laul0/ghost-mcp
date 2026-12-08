# Classic MCP versus Docker-hosted Code Mode

## Copilot Studio : baseline classique à importer

Les [jeux de tests Copilot Studio](docs/copilot-studio-tests/README.md) fournissent
20 lectures indépendantes et 48 scénarios LAB, avec prompts CSV prêts à importer,
réponses attendues et règles de collecte. Ils sont **non exécutés**.
Les futurs résultats Studio doivent rester séparés des mesures CLI/VS Code,
HTTP et synthétiques ci-dessous.

## Copilot agent benchmark: test-by-test results

This is the requested test matrix for **real Copilot CLI or VS Code sessions**.
It is separate from the earlier scripted HTTP and synthetic measurements below.
No new Copilot benchmark session has run yet. Measure **Legacy MCP only first**,
save its results, then stop for the user's decision before running Code Mode.
All Ghost operations must use `http://0.0.0.0:3000/`.

Each result cell will contain: **outcome; end-to-end seconds; actual Copilot
input/output/cache tokens**. Until measured, values are `NA`, not zero or estimates.
Actual token values must come from Copilot usage telemetry, not a local tokenizer.
Generation tokens/second will only be reported if generation timing is available;
output tokens divided by whole-task duration is not generation throughput.

Each row is one test, with the same use case and assertions planned for both
interfaces. Fixture names and generated IDs may differ to isolate the runs.
Execute dependencies first and cleanup last; row order is an inventory, not an
instruction to delete a fixture before reading/editing it. Only mutate test-created
records. Staff operations require a dedicated disposable staff fixture; otherwise
record BLOCKED. Preserve real deletion approval evidence. Unsupported operations,
permission rejections and failures must remain explicit results, not PASS.

| Test | Use case | Description and expected result | Legacy MCP: outcome; seconds; input/output/cache tokens | Code Mode: outcome; seconds; input/output/cache tokens |
| --- | --- | --- | --- | --- |
| T01 | Media upload | `images_upload`: upload a valid small synthetic PNG; verify its URL and reference, then attach it to a test draft. | Not run; NA; NA | On hold; NA; NA |
| T02 | Staff onboarding | `invites_add`: invite a synthetic LAB address using a verified role; obtain the invitation ID or record the actual unsupported/permission error. | Not run; NA; NA | On hold; NA; NA |
| T03 | Invitation lookup | `invites_browse`: find the test invitation with a bounded query; verify its exact ID/address or record the actual unsupported error. | Not run; NA; NA | On hold; NA; NA |
| T04 | Invitation revocation | `invites_delete`: request approval to revoke only the test-created invitation; verify the acknowledged revocation where the API permits. | Not run; NA; NA | On hold; NA; NA |
| T05 | Subscriber creation | `members_add`: create a synthetic free member without a paid subscription; verify generated ID and requested fields. | Not run; NA; NA | On hold; NA; NA |
| T06 | Subscriber search | `members_browse`: filter for the synthetic member; verify the exact matching record and bounded result count. | Not run; NA; NA | On hold; NA; NA |
| T07 | Subscriber removal | `members_delete`: obtain approval, delete only the synthetic member and verify absence through MCP. | Not run; NA; NA | On hold; NA; NA |
| T08 | Subscriber maintenance | `members_edit`: update only the test member's note; reread it and verify other required fields remain unchanged. | Not run; NA; NA | On hold; NA; NA |
| T09 | Subscriber lookup | `members_read`: retrieve the synthetic member by ID/email; verify the exact identity and expected fixture fields. | Not run; NA; NA | On hold; NA; NA |
| T10 | Newsletter setup | `newsletters_add`: create an archived test newsletter with automatic signup disabled; verify ID and configuration. | Not run; NA; NA | On hold; NA; NA |
| T11 | Newsletter search | `newsletters_browse`: find only the test newsletter using a bounded query; verify the matching ID. | Not run; NA; NA | On hold; NA; NA |
| T12 | Newsletter removal | `newsletters_delete`: obtain approval to delete the test newsletter; verify absence if supported, otherwise record the real endpoint failure and retained fixture. | Not run; NA; NA | On hold; NA; NA |
| T13 | Newsletter maintenance | `newsletters_edit`: change only the test newsletter's description; verify the persisted change and archived status. | Not run; NA; NA | On hold; NA; NA |
| T14 | Newsletter lookup | `newsletters_read`: retrieve the test newsletter; verify ID, name and disabled automatic signup. | Not run; NA; NA | On hold; NA; NA |
| T15 | Discount setup | `offers_add`: create a synthetic discount against a test-created tier; verify fields or explicitly record unsupported/blocked prerequisites. | Not run; NA; NA | On hold; NA; NA |
| T16 | Discount search | `offers_browse`: search for the synthetic offer with bounded results; verify its ID/code or record unsupported behavior. | Not run; NA; NA | On hold; NA; NA |
| T17 | Discount removal | `offers_delete`: obtain approval and delete only the test-created offer; record unsupported/blocked prerequisites rather than deleting an existing offer. | Not run; NA; NA | On hold; NA; NA |
| T18 | Discount maintenance | `offers_edit`: change only the synthetic offer's display text/name; verify persistence or record the actual unsupported error. | Not run; NA; NA | On hold; NA; NA |
| T19 | Discount lookup | `offers_read`: retrieve the synthetic offer by ID/code; verify identity or explicitly record unsupported/blocked prerequisites. | Not run; NA; NA | On hold; NA; NA |
| T20 | Static-page authoring | `pages_add`: create a tagged draft page with synthetic HTML; verify ID, slug, content and draft status. | Not run; NA; NA | On hold; NA; NA |
| T21 | Static-page search | `pages_browse`: find the draft page with a bounded filter; verify its exact ID and draft status. | Not run; NA; NA | On hold; NA; NA |
| T22 | Static-page removal | `pages_delete`: obtain approval to delete the test page and verify its absence through MCP. | Not run; NA; NA | On hold; NA; NA |
| T23 | Static-page revision | `pages_edit`: fetch the fresh concurrency timestamp, change only the test page title and verify the persisted draft. | Not run; NA; NA | On hold; NA; NA |
| T24 | Static-page lookup | `pages_read`: read the test page by ID/slug; verify identity, content and current concurrency timestamp. | Not run; NA; NA | On hold; NA; NA |
| T25 | Blog authoring | `posts_add`: create a tagged draft post with synthetic HTML; verify ID, slug, content and draft status without publishing/emailing it. | Not run; NA; NA | On hold; NA; NA |
| T26 | Blog search | `posts_browse`: filter for the test draft with bounded results; verify the exact matching record. | Not run; NA; NA | On hold; NA; NA |
| T27 | Blog removal | `posts_delete`: obtain approval to delete only the test post and verify its absence through MCP. | Not run; NA; NA | On hold; NA; NA |
| T28 | Blog revision | `posts_edit`: fetch the fresh concurrency timestamp, change only the test title and verify the post remains a draft. | Not run; NA; NA | On hold; NA; NA |
| T29 | Blog lookup | `posts_read`: retrieve the test draft by ID/slug and report only the requested fields, with exact identity/status checks. | Not run; NA; NA | On hold; NA; NA |
| T30 | Role discovery | `roles_browse`: request the available staff roles with a bounded result set; verify role shape or record the actual unsupported error. | Not run; NA; NA | On hold; NA; NA |
| T31 | Role lookup | `roles_read`: retrieve a named role for the synthetic invitation; verify its ID/name or record unsupported behavior. | Not run; NA; NA | On hold; NA; NA |
| T32 | Taxonomy creation | `tags_add`: create a unique synthetic tag; verify generated ID, requested slug and description. | Not run; NA; NA | On hold; NA; NA |
| T33 | Taxonomy search | `tags_browse`: filter for the synthetic tag with bounded results; verify only the expected record is returned. | Not run; NA; NA | On hold; NA; NA |
| T34 | Taxonomy removal | `tags_delete`: obtain approval to delete the test tag; verify absence without touching existing tags. | Not run; NA; NA | On hold; NA; NA |
| T35 | Taxonomy maintenance | `tags_edit`: change only the synthetic tag's description; reread and verify the updated value. | Not run; NA; NA | On hold; NA; NA |
| T36 | Taxonomy lookup | `tags_read`: retrieve the synthetic tag by ID/slug; verify its exact identity and fixture fields. | Not run; NA; NA | On hold; NA; NA |
| T37 | Membership setup | `tiers_add`: create a hidden synthetic tier without changing existing billing; verify ID/configuration or record the actual unsupported error. | Not run; NA; NA | On hold; NA; NA |
| T38 | Membership search | `tiers_browse`: find the synthetic tier with bounded results; verify identity or record unsupported behavior. | Not run; NA; NA | On hold; NA; NA |
| T39 | Membership removal | `tiers_delete`: obtain approval to delete only the test-created tier; record blocked prerequisites if creation is unavailable. | Not run; NA; NA | On hold; NA; NA |
| T40 | Membership maintenance | `tiers_edit`: change only the test tier's description/name; verify persistence or record the actual unsupported error. | Not run; NA; NA | On hold; NA; NA |
| T41 | Membership lookup | `tiers_read`: retrieve the test tier by ID/slug; verify identity or explicitly record unsupported/blocked prerequisites. | Not run; NA; NA | On hold; NA; NA |
| T42 | Staff search | `users_browse`: search only for dedicated synthetic LAB staff; avoid retrieving unrelated staff profiles. | Not run; NA; NA | On hold; NA; NA |
| T43 | Staff removal | `users_delete`: obtain approval and delete only dedicated disposable test staff; otherwise record BLOCKED. Never delete the owner or unrelated staff. | Not run; NA; NA | On hold; NA; NA |
| T44 | Staff maintenance | `users_edit`: update only a disposable test staff bio and verify persistence; record permission rejection or missing fixture explicitly. | Not run; NA; NA | On hold; NA; NA |
| T45 | Staff lookup | `users_read`: retrieve only dedicated synthetic LAB staff; verify the ID or record the missing-fixture/permission limitation. | Not run; NA; NA | On hold; NA; NA |
| T46 | Automation setup | `webhooks_add`: create a test webhook for an event the draft-only tests will not trigger, with a non-delivering `.invalid` target; verify returned configuration. | Not run; NA; NA | On hold; NA; NA |
| T47 | Automation removal | `webhooks_delete`: obtain approval and delete only the test-created webhook; record acknowledgment, since no webhook read tool exists. | Not run; NA; NA | On hold; NA; NA |
| T48 | Automation maintenance | `webhooks_edit`: change only the test webhook's name; verify returned ID/configuration without triggering delivery. | Not run; NA; NA | On hold; NA; NA |
| **TOTAL** | **48 planned tests** | **Actual Copilot measurements pending; totals are unavailable.** | **Not run; NA; NA** | **On hold; NA; NA** |

## Live HTTP endpoint comparison

<!-- live-http-results:start -->
All MCP operation attempts in this section went through **http://0.0.0.0:3000/**.
These are real HTTP MCP calls backed by the disposable Ghost LAB, not mocks.

- **48/48 operations invoked in each mode.**
- Successful happy paths: **30/48 legacy; 30/48 Code Mode**.
- Final operation-outcome differences: **0**.
- Same MCP Docker image: `sha256:9ec38cacaef85925a3d460e107e44439f6b5650d228cc10249bf9d0b8ebbac72`; only `MCP_TOOL_MODE` changed.
- Legacy results were saved before switching the local service to Code Mode.
- This legacy run uses the classic compatibility mode of the current build, not a reconstructed historical image.

| Operation | Legacy | Code Mode | Legacy ms | Code Mode ms | Legacy exchange ref tokens | Code Mode exchange ref tokens |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| images_upload | PASS | PASS | 20.30 | 17.61 | 171 | 299 |
| invites_add | UNSUPPORTED | UNSUPPORTED | 2.43 | 4.93 | 70 | 210 |
| invites_browse | UNSUPPORTED | UNSUPPORTED | 2.77 | 5.20 | 40 | 181 |
| invites_delete | BLOCKED | BLOCKED | approval* | approval* | 50 | 191 |
| members_add | PASS | PASS | 43.39 | 36.16 | 616 | 282 |
| members_browse | PASS | PASS | 8.82 | 11.98 | 521 | 262 |
| members_delete | PASS | PASS | approval* | approval* | 56 | 209 |
| members_edit | PASS | PASS | 19.55 | 18.09 | 602 | 270 |
| members_read | PASS | PASS | 8.75 | 12.32 | 584 | 253 |
| newsletters_add | PASS | PASS | 12.52 | 15.16 | 547 | 282 |
| newsletters_browse | PASS | PASS | 6.60 | 9.53 | 536 | 267 |
| newsletters_delete | FAIL | FAIL | approval* | approval* | 54 | 205 |
| newsletters_edit | PASS | PASS | 8.98 | 13.07 | 541 | 277 |
| newsletters_read | PASS | PASS | 6.05 | 9.08 | 523 | 260 |
| offers_add | UNSUPPORTED | UNSUPPORTED | 2.58 | 4.89 | 99 | 242 |
| offers_browse | UNSUPPORTED | UNSUPPORTED | 2.26 | 4.83 | 39 | 184 |
| offers_delete | BLOCKED | BLOCKED | approval* | approval* | 49 | 194 |
| offers_edit | UNSUPPORTED | UNSUPPORTED | 2.76 | 4.89 | 66 | 210 |
| offers_read | UNSUPPORTED | UNSUPPORTED | 2.51 | 5.34 | 50 | 195 |
| pages_add | PASS | PASS | 38.61 | 50.96 | 2927 | 384 |
| pages_browse | PASS | PASS | 8.78 | 13.02 | 2871 | 322 |
| pages_delete | PASS | PASS | approval* | approval* | 56 | 217 |
| pages_edit | PASS | PASS | 26.38 | 23.81 | 2897 | 352 |
| pages_read | PASS | PASS | 8.32 | 12.60 | 2861 | 317 |
| posts_add | PASS | PASS | 33.95 | 39.99 | 2943 | 396 |
| posts_browse | PASS | PASS | 9.79 | 13.76 | 2887 | 334 |
| posts_delete | PASS | PASS | approval* | approval* | 58 | 225 |
| posts_edit | PASS | PASS | 24.92 | 25.70 | 2914 | 366 |
| posts_read | PASS | PASS | 10.88 | 12.83 | 2878 | 331 |
| roles_browse | UNSUPPORTED | UNSUPPORTED | 2.02 | 5.13 | 39 | 180 |
| roles_read | UNSUPPORTED | UNSUPPORTED | 2.55 | 6.25 | 38 | 180 |
| tags_add | PASS | PASS | 28.41 | 50.47 | 311 | 248 |
| tags_browse | PASS | PASS | 8.19 | 13.83 | 303 | 235 |
| tags_delete | PASS | PASS | approval* | approval* | 56 | 206 |
| tags_edit | PASS | PASS | 12.49 | 13.73 | 302 | 241 |
| tags_read | PASS | PASS | 6.76 | 13.08 | 294 | 233 |
| tiers_add | UNSUPPORTED | UNSUPPORTED | 2.61 | 5.59 | 68 | 208 |
| tiers_browse | UNSUPPORTED | UNSUPPORTED | 2.70 | 4.96 | 40 | 181 |
| tiers_delete | BLOCKED | BLOCKED | approval* | approval* | 50 | 191 |
| tiers_edit | UNSUPPORTED | UNSUPPORTED | 2.79 | 4.83 | 67 | 207 |
| tiers_read | UNSUPPORTED | UNSUPPORTED | 2.34 | 4.80 | 51 | 192 |
| users_browse | PASS | PASS | 6.99 | 9.32 | 546 | 187 |
| users_delete | BLOCKED | BLOCKED | approval* | approval* | 49 | 188 |
| users_edit | UNSUPPORTED_OR_FORBIDDEN | UNSUPPORTED_OR_FORBIDDEN | 5.70 | 8.28 | 64 | 202 |
| users_read | PASS | PASS | 6.81 | 8.62 | 556 | 203 |
| webhooks_add | PASS | PASS | 15.87 | 12.28 | 241 | 252 |
| webhooks_delete | PASS | PASS | approval* | approval* | 60 | 209 |
| webhooks_edit | PASS | PASS | 18.82 | 12.24 | 246 | 255 |
| **TOTAL** | **30/48 PASS** | **30/48 PASS** | **436.94** | **539.18** | **31887** | **11715** |

TOTAL time sums the unrounded medians of **38 non-delete operations**
(23.4% Code Mode change); it is not a measured session duration.
Approval-dependent deletion times and connection/catalog/schema-discovery time
are excluded. Token totals include one exchange
per operation across all 48 rows, including unsupported, blocked and failed cases,
not every repeated sample or diagnostic retry.

Durations are observed tool-call times, not model latency. Successful browse/read
cases use five sequential samples with no excluded warm-up; mutations and errors
usually have one sample. Raw samples and nearest-rank p95 are saved. These small,
sequential runs do not establish statistically significant speed improvements.
Code Mode returns projected fields required by the same assertions; legacy returns
the original full responses. Read fixtures use distinct equal-length namespaces
and real generated IDs, so reference-token values can vary slightly.
This table selects the final matching primary case for each operation. Legacy
retries and controller diagnostics make the full raw traces different; comparing
their unfiltered total duration or token counts would not be like-for-like.

\* Deletion durations include approval handling and, in legacy, a human wait.
They are deliberately not presented as a speed comparison; raw duration and
elicitation wait remain in the JSON.

PASS means the happy-path operation and its assertions succeeded. UNSUPPORTED
means the SDK resource is missing. UNSUPPORTED_OR_FORBIDDEN is the actual token
permission rejection for staff editing. BLOCKED deletion probes were rejected
by the test client because no test-created target existed; they do not prove Ghost-side
deletion support. FAIL is an observed operation failure, not a passing test.

### Discovery and token accounting

Top-level catalog reference tokens: **12595 -> 449**.
Testing every operation also required **5** Code Mode schema-discovery calls, costing
**14629** additional reference tokens.
**TOTAL including one top-level catalog per mode and the Code Mode discovery calls: 44482 -> 26793 reference tokens (-39.8%).**
Exchange-only change: **-63.3%**.
Do not count only the two-tool catalog while hiding operation discovery.
The table counts serialized tools/call argument and result payloads using
cl100k_base; it excludes catalogs, HTTP/SSE framing and confirmation payloads.
The scripts, responses and errors actually exchanged are counted, but not saved
as raw Ghost data. These are not Copilot billing tokens. Actual model tokens
and generation tokens/second remain unmeasured.

### Findings, approvals and retained artifacts

- Posts, pages, tags, members, image upload, newsletter create/read/edit,
  staff browse/read and webhook create/edit/delete succeeded in both modes.
- The configured integration token cannot edit staff. No existing staff
  accounts were edited or deleted; no test staff-creation operation exists.
- Roles, invites, tiers and offers fail at the existing SDK resource boundary.
  Their nonexistent-target deletion probes are blocked, not successful deletes.
- Newsletter DELETE returns **endpoint was not found** in both modes. The two
  test newsletters remain archived; there is no claimed successful cleanup.
- Two valid test PNG uploads remain stored: MCP exposes upload, not image deletion.
- User-approved test posts/pages/tags/members were deleted and absence checked
  through MCP. Webhook deletion was acknowledged; no webhook read tool exists.
- Real MCP elicitation requests received the user's decisions via a test-client
  form bridge. This is not validation of VS Code's native MCP approval UI.
  Exact-ID, one-use consent was collected before later requests to avoid
  the server's 120-second confirmation timeout. No operator override was enabled.
- Five initial legacy cleanup confirmations timed out. They blocked deletion;
  explicit approved retries are retained alongside those failed attempts.
- An initial PNG had an invalid IDAT checksum. Its legacy failure is preserved
  and diagnosed, not blamed on the server. Both modes passed the corrected
  valid-PNG case. The first legacy post confirmation also initially expected
  decline although the user accepted; original assertion failures and their
  explicit correction are retained, with MCP verification of the accepted delete.

### Evidence and reproduction

- [Legacy raw results](benchmarks/live-classic.json)
- [Code Mode raw results](benchmarks/live-codemode.json)
- [Live comparison with p95 and coverage](benchmarks/live-comparison.json)
- [Live HTTP runner](scripts/test-live-http.mjs)

Use Node 22. Start only the local compose MCP service with
`MCP_TOOL_MODE=classic docker compose -f docker-compose.local.yml up -d --no-deps ghost-mcp`.
Run `npm run test:live -- classic setup <private-control-directory>`, then the
`image`, `confirmation`, and `cleanup` phases with the same arguments.
The runner reads authentication headers from the native Copilot configuration
without printing or saving them. Its target is fixed to the URL above.
Human confirmation can use the pending/answer files, or a fresh private
`deletion-consents.json` array. Each consent requires `mode`, `prefix`,
`operation`, `entityId` and explicit `action` (`accept` or `decline`); it is
consumed once, only for a test-created ID, within ten minutes of file update.
Never prefill accept decisions without the person's explicit approval.

Preserve the legacy JSON, switch the same service with `MCP_TOOL_MODE=codemode`,
then repeat the phases for `codemode`. Run `node scripts/compare-live-http.mjs`.
Do not blindly rerun phases: they mutate the disposable LAB. The harness returns
nonzero for real failures, including the currently unsupported newsletter DELETE;
inspect saved results rather than treating nonzero as an absent report.
<!-- live-http-results:end -->

## Earlier synthetic protocol benchmark

The remainder is the separate mocked benchmark, not the live endpoint run above.

## Test grid

These earlier unit/protocol tests use deterministic, synthetic Ghost responses
and real MCP client/server transports. They never use production credentials or modify Ghost.
The same fixtures and correctness assertions apply to both interfaces.

| ID | Test | Required outcome |
| --- | --- | --- |
| R1 | Read a draft | Exact slug, title and draft status |
| R2 | Filter by two tags | Alpha and Charlie only |
| R3 | Aggregate drafts and colors | 4 drafts, 2 red, 2 blue |
| R4 | Paginate with limit 2 | Four ordered slugs; requests obey page limit |
| C1 | Create a draft | Exactly one new draft, correct fields |
| U1 | Read and edit | Fresh concurrency timestamp; only title changed |
| D1 | Confirmed deletion | Exact fixture ID; synthetic client accepts elicitation |
| E1 | Missing resource | Explicit failure, no mutation |
| S1 | Summarize 100 synthetic posts | Correct counts; compare raw versus projected output |

## Measurement contract

Run `npm run benchmark:classic` before implementing Code Mode. Preserve that JSON.
After implementation run `npm run benchmark:codemode` and compare against it.
Each case has one excluded warm-up and 20 measured repetitions on an already
connected, in-memory MCP client. Fixtures reset before every repetition.
Execution duration includes MCP processing and sandbox work, but not setup,
tokenization, file writes, or model generation. Report median and nearest-rank p95.
Initial connection/discovery duration is recorded separately.

The reference token count uses `js-tiktoken` 1.0.21 / `cl100k_base` on serialized
tool definitions, requests and responses. It measures this exact reference
encoding, NOT billed input/output tokens or the current model's tokenizer.
Counts include targeted operation discovery for Code Mode, not just its compact
top-level tools. No simulated model latency or artificial network delay is added.

**Model generation tokens/second, actual model token usage, and full agent task
latency are unavailable from these unit/protocol tests.** They remain null, not
fabricated values. A faster protocol microbenchmark alone does not demonstrate a
faster agent; fewer reference tokens do not prove billing savings.

The earlier live functional smoke pass is separate. See
[the manual VS Code protocol](docs/benchmark.md) for controlled client trials.
Copilot Studio LAB testing will be a separate validation with its own telemetry.

## Saved results

<!-- benchmark-results:start -->
Measured 2026-12-07T21:14:07.458Z (classic) and 2026-12-07T21:24:58.987Z (Code Mode).
Both variants: 20 repetitions per case; v22.23.2, darwin/arm64.

Top-level tools: **48 -> 2**. Reference schema tokens:
**12,595 -> 449 (-96.4%)**.

| Case | Classic median ms | Code Mode median ms | Classic ref tokens | Code Mode ref tokens | Token change |
| --- | ---: | ---: | ---: | ---: | ---: |
| R1 | 0.106 | 2.758 | 13151 | 749 | -94.3% |
| R2 | 0.077 | 1.860 | 13712 | 847 | -93.8% |
| R3 | 0.080 | 1.854 | 14762 | 877 | -94.1% |
| R4 | 0.137 | 1.825 | 14860 | 879 | -94.1% |
| C1 | 0.036 | 1.660 | 12736 | 1559 | -87.8% |
| U1 | 0.075 | 1.770 | 13727 | 1840 | -86.6% |
| D1 | 0.275 | 2.202 | 13180 | 917 | -93.0% |
| E1 | 0.052 | 1.588 | 12638 | 743 | -94.1% |
| S1 | 1.159 | 4.023 | 66331 | 823 | -98.8% |
| **TOTAL** | **1.997** | **19.540** | **175097** | **9234** | **-94.7%** |

TOTAL sums 9 independent cases and their unrounded medians, not a measured
session duration. The token total charges one catalog per case, as in each row;
it is not a shared-session token total.

Reference tokens include one complete catalog plus the case's exchanges, including
Code Mode operation discovery. They are **not actual model usage**.
Model generation tokens/second: **unavailable for both variants**.

Raw samples and p95 timings: [classic](benchmarks/classic.json),
[Code Mode](benchmarks/codemode.json), [comparison](benchmarks/comparison.json).
<!-- benchmark-results:end -->

### Interpretation

The table charges each case one complete top-level tools/list result plus its
actual request/response exchanges. Code Mode exchanges include operation schema
search and the submitted JavaScript. This is a declared accounting model, not a
reconstruction of VS Code's hidden prompt. A client with lazy tool discovery or
effective prompt caching can have a much smaller classic discovery cost.

Code Mode is **slower at the local protocol layer** in this run because it pays
for isolation and an internal validation bridge. It has not demonstrated an
end-to-end time gain. Its benefit here is smaller data presented to the model.
Backend request counts are identical for every case; no work is secretly skipped.

Without charging the initial catalog, Code Mode is not always smaller: C1's
exchange rises from 141 to 1,110 reference tokens, U1 from 1,132 to 1,391, and
E1 from 43 to 294. Conversely S1 drops from 53,736 to 374. Do not generalize
the largest reduction to all workloads or confuse fewer visible tools with
fewer Ghost API calls.

### Validation and saved evidence

- [Classic unit report](benchmarks/classic-unit.json): **170/170 passed**.
- [Candidate unit report](benchmarks/codemode-unit.json): **191/191 passed**,
  including resource limits, cancellation, isolation, credential separation,
  validation and accepted/declined/unsupported deletion confirmation.
- [Transport checks](benchmarks/transports.jsonl): HTTP and stdio both pass in
  classic (48 tools) and Code Mode (2 tools). These checks do not contact Ghost.
- TypeScript compilation and the Docker image build pass.
- [Deployed Docker check](benchmarks/docker-smoke.json): the local HTTP server
  exposes two tools and reads the four existing synthetic drafts correctly.
  That deployed check performs no mutations.
- Agent 365 deterministic discovery finds two tools. The checklist is generated
  under ignored `eval/codemode/`; 38 semantic checks remain unscored. No completed
  semantic evaluation score is claimed.

Full unit-suite spans were 642.659 ms before and 581.654 ms after, derived from
Vitest's startTime and final suite endTime. These are single test-run spans, not
command startup timings or a performance comparison: the candidate has 21 more
tests and execution scheduling varies. Use the fixed-case medians above instead.

The host measurements use Node v22.23.2 on darwin/arm64. The Docker smoke test is
separate; its container timing is not mixed into host microbenchmarks.
No unit/protocol tests require real credentials; only the separate deployed read-only check
uses the local client's configured identity. No credentials or raw Ghost
responses are saved in the benchmark artifacts.

The dependency audit reports one pre-existing critical production advisory in
`cross-spawn@7.0.6`, inherited through the existing MCP SDK. It is also present
in the base lockfile; it was not silently fixed as part of this interface change.
Resolve it separately before production deployment.

### Reproduce

Use the repository's Node 22 installation, then:

```bash
npm ci --ignore-scripts
npm run build
npm run benchmark:classic
npm run benchmark:codemode
npm run benchmark:compare
npm test
npm run test:transports
```

Optionally run `npm run test:docker` against the disposable compose deployment
after creating the four seed fixtures. This separate read-only integration
check reads the local `ghost` entry from the native Copilot configuration,
resolves environment-variable header references and refuses non-loopback URLs
or a port other than 3000. It neither prints nor saves authentication headers.

The benchmark commands overwrite their corresponding JSON files. Preserve
published baseline files in version control before collecting another run.
All nine benchmark cases run 20 measured repetitions plus one excluded warm-up.
The benchmark data is synthetic: each post body repeats a short synthetic
sentence 100 times; S1 uses 100 such posts. This workload is deliberately
documented so its large-response savings cannot be mistaken for real-blog data.

The classic baseline was captured before adding the Code Mode implementation.
Both reports record the base commit; changes are uncommitted in this working
tree, so that commit alone is not an immutable source snapshot.

## Local deployment and rollback

The confirmed disposable local compose service now uses `MCP_TOOL_MODE=codemode`
at `http://localhost:3000/`. It was rebuilt and verified healthy. Reconnect MCP in
VS Code to discard old sessions and re-read the two-tool catalog; an already
open conversation may still advertise classic tools.

Production compose and the server's compatibility default remain classic.
To roll back locally, set `MCP_TOOL_MODE=classic` in the local compose file and
recreate only the MCP service. Do not reset or delete the Ghost database.

## Copilot Studio LAB follow-up

Use a separate LAB agent and a disposable Ghost site. Cloud-hosted Copilot Studio
needs a reachable HTTPS endpoint, not the workstation's localhost address.
Refresh the server connection after changing the tool surface.

1. Reuse the same prompts and fixtures from [the VS Code protocol](docs/benchmark.md).
2. Fix agent instructions/model settings where the tenant allows; record versions.
3. Run fresh conversations, at least 10 repetitions per task and variant.
4. Inspect the activity trace for search, execution, arguments and returned fields.
5. Capture actual token telemetry when available, wall time and approval time.
   Do not derive generation tokens/second from tool payload bytes.
6. Confirm draft-only mutations, fresh edit timestamps, exact deletion IDs, and
   both approved and declined deletion paths. Missing elicitation must block.
7. Record unsupported flows as blocked, not successful.
8. Compare successful task cost alongside failure rates before updating the
   [unpublished blog draft](docs/blog-codemode-draft.md).

Neither Copilot Studio LAB compatibility nor Microsoft 365 Copilot performance
has been validated by these local tests.
