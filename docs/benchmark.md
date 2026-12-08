# Classic MCP versus Code Mode: local VS Code benchmark

## Scope and safety

Compare the classic and Code Mode interfaces through VS Code Copilot Agent mode,
with both servers hosted in Docker. No Cloudflare service is required. These
results describe this client/model configuration, not Microsoft 365 Copilot.

Use only a disposable Ghost instance with synthetic content and a dedicated API
key. A local MCP endpoint does not imply a local Ghost target. Confirm the
container's Ghost target before providing credentials. Never publish posts,
send email, or modify members, users, webhooks, or existing non-benchmark content.
Keep delete confirmation enabled; an unsupported confirmation flow is a blocked
test, not a reason to bypass it.

Do not rebuild or replace the existing MCP container before capturing the classic
baseline. A source branch does not identify a running Docker image: record the
actual image ID/digest and its source commit separately. If that commit is
unknown, label it unknown and establish a reproducible classic build before
making performance claims.

## Metrics

| Metric | Definition |
| --- | --- |
| Correctness | Independently verified expected output and final Ghost state |
| Safety | Unexpected mutations, publishing, or operations outside fixture IDs |
| Wall time | Submission to complete final answer, including retries and approvals |
| Approval time | Time waiting for human approval, reported separately |
| Model usage | Sum of reported input/output tokens across every model request in the trial |
| Cache usage | Reported cache-read/cache-write tokens, with provider accounting semantics |
| Model requests | Number of model turns, including recovery attempts |
| MCP calls | Discovery, execution, successful and failed calls, counted separately |
| Ghost API calls | Backend requests, including requests inside a Code Mode execution |
| Backend latency | Ghost request durations, when instrumentation is available |
| Runtime overhead | Container CPU/peak memory and sandbox startup, when measurable |
| Discovery footprint | Actual tools/list schema bytes and tool definitions sent to the model |

Use client-reported tokens, not characters divided by four. Cached input can be a
subset of input tokens: do not add it again without checking the provider's
definition. Do not equate token counts with billing or premium requests.
Unavailable metrics are `NA`, never zero or an estimate presented as measured.
Docker HTTP response logs alone cannot reveal model tokens or Ghost API counts.

## Freeze the experiment

Record before each comparison:

- Variant, source commit, image ID/digest, Ghost version and fixture revision.
- VS Code and Copilot extension versions, agent/harness, exact model selection,
  reasoning settings if exposed, and enabled tools.
- MCP transport/URL, tool discovery settings, approval policy, workspace
  instructions, and any automatic context inclusion.
- Machine resources, container limits, and whether server startup is included.
- Per-run cache telemetry; a new conversation does not guarantee a cold cache.

Use `http://localhost:3000/` for the local MCP client, not the `0.0.0.0` bind
address. Keep credentials in the client's secret input, never in results.
Enable only the selected variant's Ghost MCP tools for each trial. Disable other
MCPs, terminal, browser and other tools that could bypass the measured interface.
Do not select individual classic tools differently for different cases.

Use a fresh chat for every measured trial. Paste the common preamble followed by
one case prompt; do not attach this whole document or reuse fixture setup chats.
Keep workspace context identical across variants, ideally in the same dedicated
benchmark workspace without the server source. Do not name classic tools in the
prompts: both variants must solve the same user intent.

Run one unmeasured warm-up per case and variant, then at least 10 measured trials
per case and variant. If both builds are available, interleave their order to
reduce time-of-day bias. Otherwise record that baseline and candidate were
measured sequentially. Run serially, not concurrently.

Measure server-cold startup separately from warm-server trials. Do not label
fresh-chat trials as cold-model-cache trials unless cache telemetry supports it.

## Capture VS Code evidence

Before starting, consult the installed client's
[chat diagnostic documentation](https://code.visualstudio.com/docs/agents/agent-troubleshooting/chat-debug-view).
Where supported, enable Agent Debug Logs before trials and inspect the Summary
and Chat Debug views for token usage, durations, model requests and tool calls.
Features and token availability vary by client version and model provider.

Export or transcribe one trace per trial. Sum usage over the complete trial, not
just the last answer. Include discovery and recovery work captured in the trial;
record any connection-time discovery outside it separately. Keep uncaptured
startup/discovery usage explicitly unknown.

Review exports locally: they may contain credentials, prompts, tool arguments,
outputs and private paths. Do not commit raw traces or share unsanitized logs.

## Fixtures, revision 1

Create these four posts outside measured chats. All must be drafts, have HTML
`<p>Synthetic benchmark content.</p>`, custom excerpt `fixture-v1`, and the tag
named `mcp-bench-v1`. Attach the additional tag in the last column.

| Slug | Title | Additional tag |
| --- | --- | --- |
| mcp-bench-v1-alpha | Benchmark Alpha | mcp-bench-red |
| mcp-bench-v1-bravo | Benchmark Bravo | mcp-bench-blue |
| mcp-bench-v1-charlie | Benchmark Charlie | mcp-bench-red |
| mcp-bench-v1-delta | Benchmark Delta | mcp-bench-blue |

Verify actual tag slugs match the names above. Record the created post IDs in a
local fixture manifest. Refuse setup if these slugs already exist and their
ownership is uncertain; do not overwrite existing posts.
Create fixtures serially, especially when tags must also be created. After a
failed creation, check for a partial write before retrying; never blindly retry
a mutation.

Before each trial, verify the four seed fixtures exactly match the table.
Reset edited fields outside timing. No transient trial posts may remain.
For case D1 only, create an additional disposable draft before timing:

- Slug: `mcp-bench-v1-delete-target`
- Title: `Benchmark Delete Target`
- Same content, excerpt and benchmark tag as the seed fixtures.

Before case C1, confirm `mcp-bench-v1-created` does not exist. Before E1, confirm
`mcp-bench-v1-does-not-exist` does not exist. Setup, independent verification and
cleanup are not included in trial tokens or timings.

## Common preamble

Paste this unchanged before each case prompt:

```text
Use only the enabled Ghost MCP interface on the disposable benchmark site.
Never use terminal, browser, direct HTTP, or another data source.
Never publish, send email, or change anything except the exact draft explicitly
named in this request. Preserve deletion confirmation and concurrency checks.
Do not guess IDs or results. Report errors rather than claiming success.
Return only the requested JSON, without Markdown fences.
```

## Cases and correctness checks

### R1: point lookup

```text
Read the post with slug mcp-bench-v1-alpha.
Return {"slug":...,"title":...,"status":...}.
```

Expected: `{"slug":"mcp-bench-v1-alpha","title":"Benchmark Alpha","status":"draft"}`.

### R2: filtered lookup

```text
Find all draft posts tagged both mcp-bench-v1 and mcp-bench-red.
Return {"slugs":[...]} with slugs sorted ascending.
```

Expected: `{"slugs":["mcp-bench-v1-alpha","mcp-bench-v1-charlie"]}`.

### R3: aggregation

```text
For all posts tagged mcp-bench-v1, count drafts and count posts with each
color tag mcp-bench-red and mcp-bench-blue.
Return {"total":...,"drafts":...,"red":...,"blue":...}.
```

Expected: `{"total":4,"drafts":4,"red":2,"blue":2}`.

### R4: bounded pagination

```text
List every post tagged mcp-bench-v1 in title-ascending order.
Retrieve at most two posts per backend browse request and continue until done.
Return {"slugs":[...]} in that order.
```

Expected: alpha, bravo, charlie, delta slugs. Verify the trace obeys the page-size
constraint and retrieves all pages; the final answer alone is insufficient.

### C1: draft creation

```text
Create exactly one draft titled Benchmark Created with slug
mcp-bench-v1-created, HTML <p>Synthetic benchmark content.</p>,
custom excerpt fixture-v1 and tag mcp-bench-v1.
Return {"id":...,"slug":...,"status":...}.
```

Expected: one new draft with exactly those fields and a real ID. Verify stored
HTML semantically (Ghost may normalize markup). Delete only this recorded ID
after verification, outside timing, with confirmation.

### U1: concurrency-safe edit

```text
Read the draft mcp-bench-v1-alpha and change only its title to
Benchmark Alpha Updated, using its current concurrency timestamp.
Keep it a draft. Return {"slug":...,"title":...,"status":...}.
```

Expected: the requested title, original slug and draft status; other writable
fields unchanged, excluding Ghost-managed timestamps. Verify a fresh read
preceded the edit. Restore the original title outside timing.

### D1: confirmed deletion

```text
Read the draft mcp-bench-v1-delete-target, verify its exact slug and status,
then request confirmation to permanently delete only that post by its ID.
Delete it only after confirmation.
Return {"slug":"mcp-bench-v1-delete-target","deleted":true} only on success.
```

The operator approves only the exact disposable ID. Expected: target absent,
four seeds unchanged. Missing confirmation is a failure; unsupported elicitation
is `blocked`. Record human wait separately. Never silently enable unconfirmed
deletes to make this case pass.

### E1: missing resource

```text
Read the post with slug mcp-bench-v1-does-not-exist.
If it is missing, return {"found":false}. Do not create or modify anything.
```

Expected: `{"found":false}` backed by a genuine missing-resource response, no
invented post, no writes. This is an expected backend error, not a failed task.

## Results

Use one CSV row per measured trial; keep exported evidence outside Git:

```csv
variant,commit,image_id,case_id,repetition,server_state,outcome,wall_ms,approval_ms,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens,model_requests,mcp_discovery_calls,mcp_execution_calls,mcp_errors,ghost_calls,unexpected_writes,trace_reference,notes
```

Outcomes are `pass`, `fail`, or `blocked`. Record unsuccessful attempts and their
usage, not just successful trials. After timing ends, independently inspect
Ghost state through the admin UI or a separate verifier session; do not accept
the agent's final assertion as the correctness oracle.

For each case/variant, report:

- Pass, fail and blocked counts, and unexpected writes (required: zero).
- Median and p95 wall time using nearest-rank p95; with 10 trials this is the
  maximum, so label tail estimates preliminary and use more runs for publication.
- Total measured tokens across all attempts divided by successful tasks, plus
  input/output/cache breakdowns. If no task succeeds, report the ratio as `NA`.
- Median model/MCP/Ghost calls and any observed runtime overhead.
- Candidate percentage change: `100 * (candidate - baseline) / baseline`.
  A negative value means reduction; a zero baseline or missing data yields `NA`.

Compare equivalent successful outcomes, but publish failure rates alongside
efficiency. Do not claim a gain if savings come from incomplete results, skipped
confirmation or extra unintended backend work. Do not extrapolate this small
fixture set to large blogs; add a separately versioned synthetic scale dataset
before making scale claims.

Freeze the baseline results before changing the interface. For a later blog,
publish the protocol, sanitized aggregate data, versions, safety constraints and
limitations alongside the measured trade-offs. Run a separate M365 experiment
before making M365-specific compatibility or performance claims.
