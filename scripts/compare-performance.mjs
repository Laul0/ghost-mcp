import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const classic = JSON.parse(readFileSync(new URL("../benchmarks/classic.json", import.meta.url), "utf8"));
const codemode = JSON.parse(readFileSync(new URL("../benchmarks/codemode.json", import.meta.url), "utf8"));
assert.equal(classic.runtime, codemode.runtime, "Use the same Node runtime for both measurements");
assert.equal(classic.platform, codemode.platform, "Use the same platform for both measurements");
assert.equal(classic.repetitions, codemode.repetitions);
assert.equal(classic.tokenizer, codemode.tokenizer);
assert.deepEqual(classic.cases.map(test => test.id), codemode.cases.map(test => test.id));
const change = (before, after) => before === 0 ? null : 100 * (after - before) / before;
const comparison = {
    generatedAt: new Date().toISOString(),
    measurement: "Synthetic in-memory MCP; fixed scripted operations, no model inference",
    modelTokensPerSecond: null,
    modelLatencyMs: null,
    schema: {
        classicTools: classic.toolCount,
        codemodeTools: codemode.toolCount,
        classicReferenceTokens: classic.schemaReferenceTokens,
        codemodeReferenceTokens: codemode.schemaReferenceTokens,
        changePercent: change(classic.schemaReferenceTokens, codemode.schemaReferenceTokens),
    },
    cases: classic.cases.map(before => {
        const after = codemode.cases.find(test => test.id === before.id);
        assert.ok(after);
        assert.equal(before.outcome, "pass");
        assert.equal(after.outcome, "pass");
        assert.equal(before.backendCalls, after.backendCalls, `${before.id}: backend work must match`);
        return {
            id: before.id,
            classicMedianMs: before.medianMs,
            codemodeMedianMs: after.medianMs,
            durationChangePercent: change(before.medianMs, after.medianMs),
            classicReferenceTokens: before.schemaPlusExchangeReferenceTokens,
            codemodeReferenceTokens: after.schemaPlusExchangeReferenceTokens,
            tokenChangePercent: change(before.schemaPlusExchangeReferenceTokens, after.schemaPlusExchangeReferenceTokens),
            classicExchangeReferenceTokens: before.exchangeReferenceTokens,
            codemodeExchangeReferenceTokens: after.exchangeReferenceTokens,
            classicMcpCalls: before.mcpCalls,
            codemodeMcpCalls: after.mcpCalls,
            backendCalls: before.backendCalls,
        };
    }),
};
comparison.totals = {
    classicMedianMs: comparison.cases.reduce((sum, row) => sum + row.classicMedianMs, 0),
    codemodeMedianMs: comparison.cases.reduce((sum, row) => sum + row.codemodeMedianMs, 0),
    classicReferenceTokens: comparison.cases.reduce((sum, row) => sum + row.classicReferenceTokens, 0),
    codemodeReferenceTokens: comparison.cases.reduce((sum, row) => sum + row.codemodeReferenceTokens, 0),
};
comparison.totals.tokenChangePercent = change(comparison.totals.classicReferenceTokens, comparison.totals.codemodeReferenceTokens);
writeFileSync(new URL("../benchmarks/comparison.json", import.meta.url), JSON.stringify(comparison, null, 2) + "\n");
const lines = [
    `Measured ${classic.measuredAt} (classic) and ${codemode.measuredAt} (Code Mode).`,
    `Both variants: ${classic.repetitions} repetitions per case; ${classic.runtime}, ${classic.platform}.`,
    "",
    `Top-level tools: **${classic.toolCount} -> ${codemode.toolCount}**. Reference schema tokens:`,
    `**${classic.schemaReferenceTokens.toLocaleString("en-US")} -> ${codemode.schemaReferenceTokens.toLocaleString("en-US")} (${comparison.schema.changePercent.toFixed(1)}%)**.`,
    "",
    "| Case | Classic median ms | Code Mode median ms | Classic ref tokens | Code Mode ref tokens | Token change |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
];
for (const row of comparison.cases) {
    lines.push(`| ${row.id} | ${row.classicMedianMs.toFixed(3)} | ${row.codemodeMedianMs.toFixed(3)} | ${row.classicReferenceTokens} | ${row.codemodeReferenceTokens} | ${row.tokenChangePercent.toFixed(1)}% |`);
}
const totals = comparison.totals;
lines.push(`| **TOTAL** | **${totals.classicMedianMs.toFixed(3)}** | **${totals.codemodeMedianMs.toFixed(3)}** | **${totals.classicReferenceTokens}** | **${totals.codemodeReferenceTokens}** | **${totals.tokenChangePercent.toFixed(1)}%** |`);
lines.push("", `TOTAL sums ${comparison.cases.length} independent cases and their unrounded medians, not a measured`,
    "session duration. The token total charges one catalog per case, as in each row;",
    "it is not a shared-session token total.",
    "",
    "Reference tokens include one complete catalog plus the case's exchanges, including",
    "Code Mode operation discovery. They are **not actual model usage**.",
    "Model generation tokens/second: **unavailable for both variants**.", "",
    "Raw samples and p95 timings: [classic](benchmarks/classic.json),",
    "[Code Mode](benchmarks/codemode.json), [comparison](benchmarks/comparison.json).");
const documentUrl = new URL("../tests-performances.md", import.meta.url);
const document = readFileSync(documentUrl, "utf8");
const section = /<!-- benchmark-results:start -->[\s\S]*?<!-- benchmark-results:end -->/;
assert.ok(section.test(document), "Missing measured-results markers");
writeFileSync(documentUrl, document.replace(section, `<!-- benchmark-results:start -->\n${lines.join("\n")}\n<!-- benchmark-results:end -->`));
console.log(lines.join("\n"));
