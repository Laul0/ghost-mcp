import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

const load = name => JSON.parse(readFileSync(new URL(`../benchmarks/live-${name}.json`, import.meta.url), "utf8"));
const classic = load("classic");
const codemode = load("codemode");
assert.ok(classic.completed && codemode.completed, "Complete both live runs first");
for (const key of ["endpoint", "image", "runtime", "platform", "tokenizer"]) {
    assert.equal(classic[key], codemode[key], `${key} must match`);
}
assert.deepEqual(classic.operationNames, codemode.operationNames);
assert.equal(classic.endpoint, "http://0.0.0.0:3000/");
function selected(report, operation) {
    const [resource, action] = operation.split("_");
    const id = operation === "images_upload" ? "images.upload-valid-png"
        : operation === "posts_delete" ? "posts.delete-confirmation"
            : `${resource}.${action}`;
    const rows = report.results.filter(row => row.operation === operation && !row.excludedFromSuccessMetrics);
    return rows.findLast(row => row.id === id) ?? rows.at(-1);
}
function statistics(row) {
    assert.ok(row, "Every operation must have an executed case");
    const durations = row.samples.map(sample => sample.durationMs).sort((a, b) => a - b);
    const middle = Math.floor(durations.length / 2);
    return {
        caseId: row.id, status: row.status, samples: durations.length,
        medianMs: durations.length % 2 ? durations[middle] : (durations[middle - 1] + durations[middle]) / 2,
        p95Ms: durations[Math.ceil(durations.length * 0.95) - 1],
        requestReferenceTokens: row.samples[0]?.requestReferenceTokens ?? null,
        responseReferenceTokens: row.samples[0]?.responseReferenceTokens ?? null,
        approvalWaitMs: row.approvalWaitMs ?? 0,
        error: row.error ?? null,
    };
}
const comparison = {
    generatedAt: new Date().toISOString(), endpoint: classic.endpoint, image: classic.image,
    runtime: classic.runtime, platform: classic.platform,
    measurement: "Live HTTP MCP with real Ghost, fixed scripted cases and projected Code Mode responses; no model inference",
    modelTokensPerSecond: null, actualModelTokens: null,
    metadata: {
        classicStartedAt: classic.startedAt, classicFinishedAt: classic.finishedAt,
        codemodeStartedAt: codemode.startedAt, codemodeFinishedAt: codemode.finishedAt,
        topLevelTools: { classic: classic.topLevelToolCount, codemode: codemode.topLevelToolCount },
        topLevelCatalogReferenceTokens: { classic: classic.topLevelCatalogReferenceTokens, codemode: codemode.topLevelCatalogReferenceTokens },
        codemodeOperationDiscovery: {
            calls: codemode.discovery.length,
            durationMs: codemode.discovery.reduce((sum, item) => sum + item.durationMs, 0),
            requestReferenceTokens: codemode.discovery.reduce((sum, item) => sum + item.requestReferenceTokens, 0),
            responseReferenceTokens: codemode.discovery.reduce((sum, item) => sum + item.responseReferenceTokens, 0),
        },
    },
    operations: classic.operationNames.map(operation => ({
        operation, classic: statistics(selected(classic, operation)), codemode: statistics(selected(codemode, operation)),
    })),
    rawCaseRowCounts: { classic: classic.results.length, codemode: codemode.results.length },
    approvalEvents: {
        classic: classic.approvals.map(({ operation, entityId, action, source, waitMs }) => ({ operation, entityId, action, source, waitMs })),
        codemode: codemode.approvals.map(({ operation, entityId, action, source, waitMs }) => ({ operation, entityId, action, source, waitMs })),
    },
    remainingFixtures: { classic: classic.remainingFixtures.filter(item => !item.deleted), codemode: codemode.remainingFixtures.filter(item => !item.deleted) },
    retainedImages: { classic: classic.uploadedImages ?? [], codemode: codemode.uploadedImages ?? [] },
};
comparison.summary = {
    attemptedPerVariant: comparison.operations.length,
    classicHappyPathPassed: comparison.operations.filter(item => item.classic.status === "PASS").length,
    codemodeHappyPathPassed: comparison.operations.filter(item => item.codemode.status === "PASS").length,
    outcomeDifferences: comparison.operations.filter(item => item.classic.status !== item.codemode.status).map(item => item.operation),
    statusCounts: Object.fromEntries(["classic", "codemode"].map(mode => [
        mode, comparison.operations.reduce((counts, item) => {
            counts[item[mode].status] = (counts[item[mode].status] ?? 0) + 1;
            return counts;
        }, {}),
    ])),
    comparableReadOperations: comparison.operations.filter(item =>
        /_(read|browse)$/.test(item.operation) && item.classic.status === "PASS" && item.codemode.status === "PASS" &&
        item.classic.samples === 5 && item.codemode.samples === 5).map(item => item.operation),
};
for (const operation of comparison.operations) {
    assert.equal(operation.classic.caseId, operation.codemode.caseId, `${operation.operation}: compare matching case definitions`);
    assert.equal(operation.classic.samples, operation.codemode.samples, `${operation.operation}: compare equal sample counts`);
}
const exchangeTokens = value => value.requestReferenceTokens === null || value.responseReferenceTokens === null
    ? null : value.requestReferenceTokens + value.responseReferenceTokens;
const nonDeleteOperations = comparison.operations.filter(item => !item.operation.endsWith("_delete"));
comparison.summary.totals = Object.fromEntries(["classic", "codemode"].map(mode => {
    const exchanges = comparison.operations.map(item => exchangeTokens(item[mode]));
    const exchangeReferenceTokens = exchanges.includes(null) ? null : exchanges.reduce((sum, value) => sum + value, 0);
    const discovery = comparison.metadata.codemodeOperationDiscovery;
    const catalogAndDiscoveryReferenceTokens = comparison.metadata.topLevelCatalogReferenceTokens[mode] +
        (mode === "codemode" ? discovery.requestReferenceTokens + discovery.responseReferenceTokens : 0);
    return [mode, {
        nonDeleteOperations: nonDeleteOperations.length,
        sumNonDeleteMedianMs: nonDeleteOperations.reduce((sum, item) => sum + item[mode].medianMs, 0),
        exchangeReferenceTokens,
        catalogAndDiscoveryReferenceTokens,
        totalReferenceTokens: exchangeReferenceTokens === null ? null : exchangeReferenceTokens + catalogAndDiscoveryReferenceTokens,
    }];
}));
assert.ok(classic.operationCoverage.every(item => item.attempted));
assert.ok(codemode.operationCoverage.every(item => item.attempted));
writeFileSync(new URL("../benchmarks/live-comparison.json", import.meta.url), JSON.stringify(comparison, null, 2) + "\n");
const lines = [
    "All MCP operation attempts in this section went through **http://0.0.0.0:3000/**.",
    "These are real HTTP MCP calls backed by the disposable Ghost LAB, not mocks.",
    "",
    `- **${comparison.summary.attemptedPerVariant}/48 operations invoked in each mode.**`,
    `- Successful happy paths: **${comparison.summary.classicHappyPathPassed}/48 legacy; ${comparison.summary.codemodeHappyPathPassed}/48 Code Mode**.`,
    `- Final operation-outcome differences: **${comparison.summary.outcomeDifferences.length}**.`,
    `- Same MCP Docker image: \`${comparison.image}\`; only \`MCP_TOOL_MODE\` changed.`,
    "- Legacy results were saved before switching the local service to Code Mode.",
    "- This legacy run uses the classic compatibility mode of the current build, not a reconstructed historical image.",
    "",
    "| Operation | Legacy | Code Mode | Legacy ms | Code Mode ms | Legacy exchange ref tokens | Code Mode exchange ref tokens |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: |",
];
for (const { operation, classic: before, codemode: after } of comparison.operations) {
    const duration = value => operation.endsWith("_delete") ? "approval*" : value.medianMs.toFixed(2);
    const exchange = value => exchangeTokens(value) ?? "NA";
    lines.push(`| ${operation} | ${before.status} | ${after.status} | ${duration(before)} | ${duration(after)} | ${exchange(before)} | ${exchange(after)} |`);
}
const beforeTotals = comparison.summary.totals.classic;
const afterTotals = comparison.summary.totals.codemode;
const percentChange = (before, after) => before === null || after === null || before === 0
    ? "NA" : `${(100 * (after - before) / before).toFixed(1)}%`;
lines.push(`| **TOTAL** | **${comparison.summary.classicHappyPathPassed}/${comparison.operations.length} PASS** | **${comparison.summary.codemodeHappyPathPassed}/${comparison.operations.length} PASS** | **${beforeTotals.sumNonDeleteMedianMs.toFixed(2)}** | **${afterTotals.sumNonDeleteMedianMs.toFixed(2)}** | **${beforeTotals.exchangeReferenceTokens ?? "NA"}** | **${afterTotals.exchangeReferenceTokens ?? "NA"}** |`);
lines.push(
    "",
    `TOTAL time sums the unrounded medians of **${nonDeleteOperations.length} non-delete operations**`,
    `(${percentChange(beforeTotals.sumNonDeleteMedianMs, afterTotals.sumNonDeleteMedianMs)} Code Mode change); it is not a measured session duration.`,
    "Approval-dependent deletion times and connection/catalog/schema-discovery time",
    "are excluded. Token totals include one exchange",
    "per operation across all 48 rows, including unsupported, blocked and failed cases,",
    "not every repeated sample or diagnostic retry.",
    "",
    "Durations are observed tool-call times, not model latency. Successful browse/read",
    "cases use five sequential samples with no excluded warm-up; mutations and errors",
    "usually have one sample. Raw samples and nearest-rank p95 are saved. These small,",
    "sequential runs do not establish statistically significant speed improvements.",
    "Code Mode returns projected fields required by the same assertions; legacy returns",
    "the original full responses. Read fixtures use distinct equal-length namespaces",
    "and real generated IDs, so reference-token values can vary slightly.",
    "This table selects the final matching primary case for each operation. Legacy",
    "retries and controller diagnostics make the full raw traces different; comparing",
    "their unfiltered total duration or token counts would not be like-for-like.",
    "",
    "\\* Deletion durations include approval handling and, in legacy, a human wait.",
    "They are deliberately not presented as a speed comparison; raw duration and",
    "elicitation wait remain in the JSON.",
    "",
    "PASS means the happy-path operation and its assertions succeeded. UNSUPPORTED",
    "means the SDK resource is missing. UNSUPPORTED_OR_FORBIDDEN is the actual token",
    "permission rejection for staff editing. BLOCKED deletion probes were rejected",
    "by the test client because no test-created target existed; they do not prove Ghost-side",
    "deletion support. FAIL is an observed operation failure, not a passing test.",
    "",
    "### Discovery and token accounting",
    "",
    `Top-level catalog reference tokens: **${classic.topLevelCatalogReferenceTokens} -> ${codemode.topLevelCatalogReferenceTokens}**.`,
    `Testing every operation also required **${codemode.discovery.length}** Code Mode schema-discovery calls, costing`,
    `**${comparison.metadata.codemodeOperationDiscovery.requestReferenceTokens + comparison.metadata.codemodeOperationDiscovery.responseReferenceTokens}** additional reference tokens.`,
    `**TOTAL including one top-level catalog per mode and the Code Mode discovery calls: ${beforeTotals.totalReferenceTokens ?? "NA"} -> ${afterTotals.totalReferenceTokens ?? "NA"} reference tokens (${percentChange(beforeTotals.totalReferenceTokens, afterTotals.totalReferenceTokens)}).**`,
    `Exchange-only change: **${percentChange(beforeTotals.exchangeReferenceTokens, afterTotals.exchangeReferenceTokens)}**.`,
    "Do not count only the two-tool catalog while hiding operation discovery.",
    "The table counts serialized tools/call argument and result payloads using",
    "cl100k_base; it excludes catalogs, HTTP/SSE framing and confirmation payloads.",
    "The scripts, responses and errors actually exchanged are counted, but not saved",
    "as raw Ghost data. These are not Copilot billing tokens. Actual model tokens",
    "and generation tokens/second remain unmeasured.",
    "",
    "### Findings, approvals and retained artifacts",
    "",
    "- Posts, pages, tags, members, image upload, newsletter create/read/edit,",
    "  staff browse/read and webhook create/edit/delete succeeded in both modes.",
    "- The configured integration token cannot edit staff. No existing staff",
    "  accounts were edited or deleted; no test staff-creation operation exists.",
    "- Roles, invites, tiers and offers fail at the existing SDK resource boundary.",
    "  Their nonexistent-target deletion probes are blocked, not successful deletes.",
    "- Newsletter DELETE returns **endpoint was not found** in both modes. The two",
    "  test newsletters remain archived; there is no claimed successful cleanup.",
    "- Two valid test PNG uploads remain stored: MCP exposes upload, not image deletion.",
    "- User-approved test posts/pages/tags/members were deleted and absence checked",
    "  through MCP. Webhook deletion was acknowledged; no webhook read tool exists.",
    "- Real MCP elicitation requests received the user's decisions via a test-client",
    "  form bridge. This is not validation of VS Code's native MCP approval UI.",
    "  Exact-ID, one-use consent was collected before later requests to avoid",
    "  the server's 120-second confirmation timeout. No operator override was enabled.",
    "- Five initial legacy cleanup confirmations timed out. They blocked deletion;",
    "  explicit approved retries are retained alongside those failed attempts.",
    "- An initial PNG had an invalid IDAT checksum. Its legacy failure is preserved",
    "  and diagnosed, not blamed on the server. Both modes passed the corrected",
    "  valid-PNG case. The first legacy post confirmation also initially expected",
    "  decline although the user accepted; original assertion failures and their",
    "  explicit correction are retained, with MCP verification of the accepted delete.",
    "",
    "### Evidence and reproduction",
    "",
    "- [Legacy raw results](benchmarks/live-classic.json)",
    "- [Code Mode raw results](benchmarks/live-codemode.json)",
    "- [Live comparison with p95 and coverage](benchmarks/live-comparison.json)",
    "- [Live HTTP runner](scripts/test-live-http.mjs)",
    "",
    "Use Node 22. Start only the local compose MCP service with",
    "`MCP_TOOL_MODE=classic docker compose -f docker-compose.local.yml up -d --no-deps ghost-mcp`.",
    "Run `npm run test:live -- classic setup <private-control-directory>`, then the",
    "`image`, `confirmation`, and `cleanup` phases with the same arguments.",
    "The runner reads authentication headers from the native Copilot configuration",
    "without printing or saving them. Its target is fixed to the URL above.",
    "Human confirmation can use the pending/answer files, or a fresh private",
    "`deletion-consents.json` array. Each consent requires `mode`, `prefix`,",
    "`operation`, `entityId` and explicit `action` (`accept` or `decline`); it is",
    "consumed once, only for a test-created ID, within ten minutes of file update.",
    "Never prefill accept decisions without the person's explicit approval.",
    "",
    "Preserve the legacy JSON, switch the same service with `MCP_TOOL_MODE=codemode`,",
    "then repeat the phases for `codemode`. Run `node scripts/compare-live-http.mjs`.",
    "Do not blindly rerun phases: they mutate the disposable LAB. The harness returns",
    "nonzero for real failures, including the currently unsupported newsletter DELETE;",
    "inspect saved results rather than treating nonzero as an absent report.",
);
const path = new URL("../tests-performances.md", import.meta.url);
const document = readFileSync(path, "utf8");
const section = /<!-- live-http-results:start -->[\s\S]*?<!-- live-http-results:end -->/;
assert.ok(section.test(document), "Add the live HTTP results markers first");
writeFileSync(path, document.replace(section, `<!-- live-http-results:start -->\n${lines.join("\n")}\n<!-- live-http-results:end -->`));
console.log(JSON.stringify(comparison.summary, null, 2));
