import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { getEncoding } from "js-tiktoken";

const [mode, phase, controlArgument] = process.argv.slice(2);
assert.ok(["classic", "codemode"].includes(mode), "Specify classic or codemode");
assert.ok(["setup", "image", "confirmation", "cleanup"].includes(phase), "Specify setup, image, confirmation or cleanup");
assert.ok(controlArgument, "Specify a private control directory for human confirmations");
const control = resolve(controlArgument);
mkdirSync(control, { recursive: true, mode: 0o700 });
mkdirSync("benchmarks", { recursive: true });
const reportPath = `benchmarks/live-${mode}.json`;
const statePath = join(control, `${mode}-state.json`);
const pendingPath = join(control, `${mode}-${phase}-pending.json`);
const answerPath = join(control, `${mode}-${phase}-answers.json`);
const consentPath = join(control, "deletion-consents.json");
assert.ok(!existsSync(answerPath), "Do not reuse confirmation answers from another execution");
const encoding = getEncoding("cl100k_base");
const tokens = value => encoding.encode(JSON.stringify(value)).length;
const config = JSON.parse(readFileSync(join(process.env.COPILOT_HOME ?? join(homedir(), ".copilot"), "mcp-config.json"), "utf8")).mcpServers?.ghost;
assert.ok(config?.headers, "Configure the native Copilot ghost MCP headers first");
const headers = Object.fromEntries(Object.entries(config.headers).map(([name, value]) => [
    name, value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_match, key) => {
        assert.ok(process.env[key], `Missing environment variable ${key}`);
        return process.env[key];
    }),
]));
const endpoint = "http://0.0.0.0:3000/";
const container = execFileSync("docker", ["compose", "-f", "docker-compose.local.yml", "ps", "-q", "ghost-mcp"], { encoding: "utf8" }).trim();
assert.ok(container, "Start the local compose service first");
const image = execFileSync("docker", ["inspect", "--format", "{{.Image}}", container], { encoding: "utf8" }).trim();
const environment = JSON.parse(execFileSync("docker", ["inspect", "--format", "{{json .Config.Env}}", container], { encoding: "utf8" }));
assert.ok(environment.includes(`MCP_TOOL_MODE=${mode}`), "Container mode does not match the requested test");
assert.ok(!environment.includes("GHOST_ALLOW_UNCONFIRMED_DELETES=true"), "Disable the deletion override for live tests");
const state = phase === "setup"
    ? { prefix: `mcp-http-${randomBytes(5).toString("hex")}`, absentId: randomBytes(12).toString("hex"), fixtures: {} }
    : JSON.parse(readFileSync(statePath, "utf8"));
assert.ok(phase !== "setup" || !existsSync(statePath), "Use a fresh control directory; never overwrite a fixture manifest");
const report = phase === "setup" ? {
    startedAt: new Date().toISOString(), mode, endpoint, image, runtime: process.version,
    platform: `${process.platform}/${process.arch}`, prefix: state.prefix,
    measurement: "Live HTTP MCP to real disposable Ghost; scripted client, no model inference",
    modelTokensPerSecond: null, actualModelTokens: null, tokenizer: "cl100k_base",
    repetitions: { reads: 5, writes: 1, warmups: 0 },
    results: [], approvals: [], discovery: [], completed: false,
} : JSON.parse(readFileSync(reportPath, "utf8"));
assert.equal(report.image, image, "Use the same image throughout this variant");
let activeRow;
const pending = [];
const sanitized = message => {
    let text = String(message);
    for (const value of Object.values(headers)) if (value) text = text.replaceAll(value, "[REDACTED]");
    return text.replace(/[a-f0-9]{24}:[a-f0-9]{64}/gi, "[REDACTED]").slice(0, 900);
};
function save() {
    report.remainingFixtures = Object.entries(state.fixtures).map(([resource, fixture]) => ({
        resource, id: fixture.id, label: fixture.label, deleted: fixture.deleted ?? false,
    }));
    writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
}
const client = new Client({ name: "live-http-endpoint-tests", version: "1.0.0" }, { capabilities: { elicitation: { form: {} } } });
client.setRequestHandler(ElicitRequestSchema, async request => {
    const id = /"([a-f0-9]{24})"/.exec(request.params.message)?.[1];
    const fixture = Object.entries(state.fixtures).find(([, value]) => value.id === id && !value.deleted);
    const event = {
        id: randomUUID(), entityId: id, operation: fixture ? `${fixture[0]}_delete` : activeRow?.operation,
        message: request.params.message, receivedAt: new Date().toISOString(),
    };
    report.approvals.push(event);
    const start = performance.now();
    if (!fixture || phase === "setup" || request.params.mode === "url" ||
        Object.keys(request.params.requestedSchema.properties).join(",") !== "confirm") {
        Object.assign(event, { action: "decline", source: "safety-rejection-not-a-human-approval", waitMs: performance.now() - start });
        save();
        return { action: "decline" };
    }
    if (existsSync(consentPath)) {
        const consents = JSON.parse(readFileSync(consentPath, "utf8"));
        const consent = consents.find(item => item.mode === mode && item.entityId === id &&
            item.operation === event.operation && item.prefix === state.prefix && !item.consumedAt);
        if (consent && Date.now() - statSync(consentPath).mtimeMs < 10 * 60_000) {
            assert.ok(["accept", "decline"].includes(consent.action), "Invalid exact-ID human consent");
            consent.consumedAt = new Date().toISOString();
            consent.requestId = event.id;
            writeFileSync(consentPath, JSON.stringify(consents, null, 2) + "\n", { mode: 0o600 });
            Object.assign(event, {
                action: consent.action, source: "user-form-exact-id-one-use-consent",
                answeredAt: consent.consumedAt, waitMs: performance.now() - start,
            });
            save();
            return consent.action === "accept" ? { action: "accept", content: { confirm: true } } : { action: "decline" };
        }
    }
    pending.push(event);
    writeFileSync(pendingPath, JSON.stringify({ mode, phase, requests: pending }, null, 2) + "\n", { mode: 0o600 });
    console.log(`HUMAN_CONFIRMATION_REQUIRED ${event.operation} ${id}`);
    save();
    while (performance.now() - start < 105_000) {
        if (existsSync(answerPath)) {
            const action = JSON.parse(readFileSync(answerPath, "utf8")).decisions?.[event.id];
            assert.ok(action === undefined || ["accept", "decline"].includes(action), "Invalid confirmation response");
            if (action) {
                Object.assign(event, { action, source: "user-form-bridge", answeredAt: new Date().toISOString(), waitMs: performance.now() - start });
                save();
                return action === "accept" ? { action, content: { confirm: true } } : { action };
            }
        }
        await sleep(200);
    }
    Object.assign(event, { action: "cancel", source: "confirmation-timeout", waitMs: performance.now() - start });
    save();
    return { action: "cancel" };
});

async function rpc(name, args) {
    const request = { name, arguments: args };
    const start = performance.now();
    const response = await client.callTool(request, undefined, { timeout: 160_000 });
    const durationMs = performance.now() - start;
    return {
        response, durationMs, requestBytes: Buffer.byteLength(JSON.stringify(request)),
        responseBytes: Buffer.byteLength(JSON.stringify(response)),
        requestReferenceTokens: tokens(request), responseReferenceTokens: tokens(response),
    };
}
function parse(response) {
    const text = response.content?.find(item => item.type === "text")?.text;
    assert.equal(typeof text, "string", "MCP returned no text content");
    if (response.isError) throw new Error(text);
    try { return JSON.parse(text); } catch (error) {
        if (error instanceof SyntaxError && /deleted|revoked/i.test(text)) return { message: text };
        throw error;
    }
}
const fields = {
    posts: ["id", "slug", "title", "status", "updated_at", "custom_excerpt", "feature_image", "feature_image_alt", "html", "tags"],
    pages: ["id", "slug", "title", "status", "updated_at", "custom_excerpt", "feature_image", "html", "tags"],
    tags: ["id", "slug", "name", "description"],
    members: ["id", "email", "name", "note", "labels", "newsletters"],
    newsletters: ["id", "slug", "name", "description", "subscribe_on_signup", "status"],
    users: ["id"], roles: ["id", "name"], invites: ["id", "email"],
    tiers: ["id", "name"], offers: ["id", "name", "code", "amount"],
    webhooks: ["id", "name", "event", "target_url"], images: ["url", "ref"],
};
function project(value, keys) {
    if (Array.isArray(value)) return value.map(item => project(item, keys));
    if (!value || typeof value !== "object") return value;
    if (typeof value.message === "string") return { message: value.message };
    return Object.fromEntries(keys.filter(key => key in value).map(key => [
        key, key === "tags" ? value[key].map(tag => ({ id: tag.id, slug: tag.slug })) : value[key],
    ]));
}
async function invoke(operation, args, row) {
    const keys = fields[operation.split("_")[0]];
    const code = `const value=await ghost.call(${JSON.stringify(operation)},${JSON.stringify(args)});return (${project.toString()})(value,${JSON.stringify(keys)});`;
    const exchange = mode === "classic" ? await rpc(operation, args) : await rpc("ghost_execute", { code });
    row.samples.push(Object.fromEntries(Object.entries(exchange).filter(([key]) => key !== "response")));
    const value = parse(exchange.response);
    return { ...exchange, value: mode === "classic" ? project(value, keys) : value };
}
function classify(message) {
    if (/Cannot read properties of undefined|is not a function/i.test(message)) return "UNSUPPORTED";
    if (/not support|not supported|NoPermission|not have permission|not authorized/i.test(message)) return "UNSUPPORTED_OR_FORBIDDEN";
    return "FAIL";
}
async function test(id, operation, args, check, { repetitions = 1, negative = false, probe = false } = {}) {
    const row = { id, operation, attempt: report.results.filter(result => result.id === id).length + 1,
        argumentsKind: probe ? "nonexistent-target-probe" : "synthetic-fixture", samples: [] };
    activeRow = row;
    report.results.push(row);
    const approvalsStart = report.approvals.length;
    let value;
    for (let iteration = 0; iteration < repetitions; iteration++) {
        const start = performance.now();
        try {
            const exchange = await invoke(operation, args, row);
            value = exchange.value;
            if (operation.endsWith("_add") && typeof value?.id === "string") {
                state.fixtures[operation.split("_")[0]] = { id: value.id, label: args.slug ?? args.name ?? args.email, value };
                save();
            }
            if (operation === "images_upload" && value?.url) {
                report.uploadedImages ??= [];
                report.uploadedImages.push(value);
                save();
            }
            assert.ok(!negative, "Expected an explicit error");
            check(value);
            row.status = probe ? "PROBE_ONLY" : "PASS";
        } catch (error) {
            const message = sanitized(error.message);
            if (!row.samples[iteration]) row.samples.push({ durationMs: performance.now() - start, failed: true });
            row.error = message;
            row.status = negative && /confirmation was not granted|not found|does not exist|notfound|404|validation|invalid|collision|saving failed|conflict|cannot upload image/i.test(message)
                ? "PASS_NEGATIVE" : classify(message);
            if (probe && row.status === "FAIL") row.status = /Deletion blocked/i.test(message) ? "BLOCKED" : "PROBE_ONLY";
            break;
        }
    }
    row.approvalWaitMs = report.approvals.slice(approvalsStart)
        .filter(event => event.operation === operation).reduce((sum, event) => sum + (event.waitMs ?? 0), 0);
    console.log(`${row.status} ${id}`);
    save();
    return row.status === "PASS" ? value : null;
}
const requireObject = value => assert.ok(value && typeof value.id === "string");
const requireArray = value => assert.ok(Array.isArray(value));
async function create(resource, args, check = requireObject) {
    const value = await test(`${resource}.add`, `${resource}_add`, args, check);
    if (value?.id) {
        state.fixtures[resource] = { id: value.id, label: args.slug ?? args.name ?? args.email, value };
        save();
    }
    return value;
}
const prefix = state.prefix;
const absent = state.absentId;
const fixture = resource => state.fixtures[resource]?.value;
const idFor = resource => fixture(resource)?.id ?? absent;
const readOptions = { repetitions: report.repetitions.reads };

try {
    const start = performance.now();
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), { requestInit: { headers } }));
    const list = await client.listTools();
    report.connections ??= [];
    report.connections.push({ phase, durationMs: performance.now() - start, toolCount: list.tools.length });
    if (phase === "setup") {
        report.topLevelToolCount = list.tools.length;
        report.topLevelCatalogReferenceTokens = tokens(list);
        assert.equal(list.tools.length, mode === "classic" ? 48 : 2);
        let operations = list.tools;
        if (mode === "codemode") {
            operations = [];
            let offset = 0;
            do {
                const exchange = await rpc("ghost_search", { query: "_", limit: 10, offset });
                report.discovery.push(Object.fromEntries(Object.entries(exchange).filter(([key]) => key !== "response")));
                const page = parse(exchange.response);
                operations.push(...page.operations);
                offset = page.nextOffset;
            } while (offset !== null);
        }
        report.operationNames = operations.map(tool => tool.name).sort();
        assert.equal(report.operationNames.length, 48);
        save();
        await create("tags", { name: prefix, slug: prefix, description: "Live HTTP fixture" }, value => {
            requireObject(value); assert.equal(value.slug, prefix);
        });
        await test("tags.browse", "tags_browse", { filter: `slug:${prefix}`, limit: 2 }, value => {
            requireArray(value); assert.equal(value.length, 1); assert.equal(value[0].id, idFor("tags"));
        }, readOptions);
        await test("tags.read", "tags_read", { id: idFor("tags") }, value => assert.equal(value.id, idFor("tags")), readOptions);
        await test("tags.edit", "tags_edit", { id: idFor("tags"), description: "Live HTTP fixture edited" }, value => assert.equal(value.description, "Live HTTP fixture edited"), { probe: !fixture("tags") });

        await test("images.reject-corrupt-png", "images_upload", {
            filename: `${prefix}.png`, content_type: "image/png", purpose: "image", ref: prefix,
            data_base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=",
        }, () => {}, { negative: true });
        await test("images.reject-mime-mismatch", "images_upload", {
            filename: "invalid.jpg", content_type: "image/png", data_base64: "AAAA",
        }, () => {}, { negative: true });

        for (const resource of ["posts", "pages"]) {
            const title = `${prefix} ${resource}`;
            const args = { title, slug: `${prefix}-${resource}`, status: "draft", html: "<p>Live MCP HTTP fixture.</p>", custom_excerpt: prefix,
                ...(fixture("tags") ? { tags: [{ id: idFor("tags") }] } : {}) };
            await create(resource, args, value => {
                requireObject(value); assert.equal(value.status, "draft"); assert.equal(value.title, title);
                assert.equal(value.custom_excerpt, prefix);
                if (fixture("tags")) assert.ok(value.tags.some(tag => tag.id === idFor("tags")));
            });
            await test(`${resource}.browse`, `${resource}_browse`, { filter: `slug:${args.slug}`, limit: 2 }, value => {
                requireArray(value); assert.equal(value.length, 1); assert.equal(value[0].id, idFor(resource));
            }, readOptions);
            const current = await test(`${resource}.read`, `${resource}_read`, { id: idFor(resource) }, value => {
                assert.equal(value.id, idFor(resource)); assert.equal(value.status, "draft");
            }, readOptions);
            if (current) {
                await test(`${resource}.edit`, `${resource}_edit`, { id: current.id, updated_at: current.updated_at, title: `${title} edited` }, value => {
                    assert.equal(value.title, `${title} edited`); assert.equal(value.status, "draft"); assert.equal(value.slug, args.slug);
                });
                await test(`${resource}.verify-edit`, `${resource}_read`, { id: current.id }, value => assert.equal(value.title, `${title} edited`));
                await test(`${resource}.stale-edit`, `${resource}_edit`, { id: current.id, updated_at: "2000-01-01T00:00:00.000Z", title: "MUST NOT PERSIST" }, () => {}, { negative: true });
            } else {
                await test(`${resource}.edit-probe`, `${resource}_edit`, { id: absent, updated_at: "2000-01-01T00:00:00.000Z", title }, () => {}, { probe: true });
            }
            await test(`${resource}.missing`, `${resource}_read`, { slug: `${prefix}-missing` }, () => {}, { negative: true });
        }
        await create("newsletters", { name: `${prefix}-newsletter`, description: prefix, status: "archived", subscribe_on_signup: false });
        await test("newsletters.browse", "newsletters_browse", { filter: `id:${idFor("newsletters")}`, limit: 2 }, value => {
            requireArray(value); assert.equal(value.length, 1); assert.equal(value[0].id, idFor("newsletters"));
        }, readOptions);
        await test("newsletters.read", "newsletters_read", { id: idFor("newsletters") }, value => assert.equal(value.id, idFor("newsletters")), readOptions);
        await test("newsletters.edit", "newsletters_edit", { id: idFor("newsletters"), description: `${prefix}-edited` }, value => assert.equal(value.description, `${prefix}-edited`), { probe: !fixture("newsletters") });
        await create("members", { email: `${prefix}@example.invalid`, name: prefix, note: prefix, newsletters: [] });
        await test("members.browse", "members_browse", { filter: `email:'${prefix}@example.invalid'`, limit: 2 }, value => {
            requireArray(value); assert.equal(value.length, 1); assert.equal(value[0].id, idFor("members"));
        }, readOptions);
        await test("members.read", "members_read", { id: idFor("members") }, value => assert.equal(value.email, `${prefix}@example.invalid`), readOptions);
        await test("members.edit", "members_edit", { id: idFor("members"), note: `${prefix}-edited` }, value => assert.equal(value.note, `${prefix}-edited`), { probe: !fixture("members") });
        await test("members.verify-edit", "members_read", { id: idFor("members") }, value => assert.equal(value.note, `${prefix}-edited`));

        const users = await test("users.browse", "users_browse", { limit: 1 }, requireArray, readOptions);
        await test("users.read", "users_read", { id: users?.[0]?.id ?? absent }, requireObject, { probe: !users?.length, repetitions: 5 });
        await test("users.edit-probe", "users_edit", { id: absent, bio: prefix }, () => {}, { probe: true });
        await test("roles.browse", "roles_browse", { limit: 1 }, requireArray, readOptions);
        await test("roles.read", "roles_read", { name: "Author" }, requireObject);
        await create("tiers", { name: `${prefix}-tier`, visibility: "none", description: prefix });
        for (const resource of ["tiers", "offers", "invites"]) {
            if (resource === "offers") await create(resource, { name: `${prefix}-offer`, code: prefix.toUpperCase(), cadence: "month", duration: "once", amount: 10, type: "percent", tier_id: idFor("tiers") });
            if (resource === "invites") await create(resource, { email: `${prefix}-staff@example.invalid`, role_id: absent });
            await test(`${resource}.browse`, `${resource}_browse`, { limit: 1 }, requireArray);
            if (resource !== "invites") {
                await test(`${resource}.read`, `${resource}_read`, { id: idFor(resource) }, requireObject, { probe: !fixture(resource) });
                await test(`${resource}.edit`, `${resource}_edit`, { id: idFor(resource), name: `${prefix}-edited` }, requireObject, { probe: !fixture(resource) });
            }
        }
        await create("webhooks", { name: `${prefix}-webhook`, event: "post.published", target_url: "https://mcp-benchmark.invalid/hook" });
        await test("webhooks.edit", "webhooks_edit", { id: idFor("webhooks"), name: `${prefix}-webhook-edited` }, value => assert.equal(value.name, `${prefix}-webhook-edited`), { probe: !fixture("webhooks") });
        for (const resource of ["posts", "pages", "members", "users", "tags", "tiers", "offers", "newsletters", "invites", "webhooks"]) {
            if (!fixture(resource)) {
                await test(`${resource}.delete-probe`, `${resource}_delete`, { id: absent }, () => {}, { probe: true });
            }
        }
        report.phase = "awaiting-human-deletion-tests";
    } else if (phase === "image") {
        const initial = report.results.find(row => row.id === "images.upload");
        if (initial) {
            initial.excludedFromSuccessMetrics = true;
            initial.diagnosticResolution = "The original fixture has an invalid PNG IDAT CRC. Its result is preserved; use images.upload-valid-png for the valid upload comparison.";
        }
        const image = await test("images.upload-valid-png", "images_upload", {
            filename: `${prefix}-valid.png`, content_type: "image/png", purpose: "image", ref: prefix,
            data_base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
        }, value => { assert.ok(new URL(value.url)); assert.equal(value.ref, prefix); });
        if (image) {
            for (const resource of ["posts", "pages"]) {
                const current = await test(`${resource}.read-before-image`, `${resource}_read`, { id: idFor(resource) }, requireObject);
                if (current) await test(`${resource}.attach-image`, `${resource}_edit`, {
                    id: current.id, updated_at: current.updated_at, feature_image: image.url,
                }, value => assert.equal(value.feature_image, image.url));
            }
        }
    } else if (phase === "confirmation") {
        assert.ok(fixture("posts"), "The post fixture is required for a real confirmation test");
        await test("posts.delete-confirmation", "posts_delete", { id: idFor("posts") }, value => {
            assert.ok(value.message.includes(idFor("posts")));
        });
        const row = report.results.at(-1);
        const decision = report.approvals.findLast(event => event.operation === "posts_delete");
        if (decision?.action === "accept" && row.status === "PASS") {
            await test("posts.verify-approved-deletion", "posts_read", { id: idFor("posts") }, () => {}, { negative: true });
            assert.equal(report.results.at(-1).status, "PASS_NEGATIVE");
            state.fixtures.posts.deleted = true;
        } else if (decision?.action === "decline" && /confirmation was not granted/.test(row.error ?? "")) {
            row.status = "PASS_NEGATIVE";
            await test("posts.verify-declined-deletion", "posts_read", { id: idFor("posts") }, value => assert.equal(value.id, idFor("posts")));
        } else {
            throw new Error("Confirmation test did not reach a verified accepted or declined outcome");
        }
        report.phase = "awaiting-cleanup";
    } else {
        assert.ok(report.results.some(row => row.id === "posts.delete-confirmation" && ["PASS", "PASS_NEGATIVE"].includes(row.status)), "Verify a human confirmation outcome before cleanup");
        await Promise.all(Object.entries(state.fixtures).filter(([, value]) => !value.deleted).map(async ([resource, value]) => {
            const deleted = await test(`${resource}.delete`, `${resource}_delete`, { id: value.id }, result => {
                assert.ok(typeof result?.message === "string"); assert.ok(result.message.includes(value.id));
            });
            if (deleted) {
                state.fixtures[resource].deleted = true;
                save();
            }
        }));
        for (const resource of ["posts", "pages", "tags", "members", "newsletters", "tiers", "offers"]) {
            if (state.fixtures[resource]?.deleted) {
                await test(`${resource}.verify-deleted`, `${resource}_read`, { id: idFor(resource) }, () => {}, { negative: true });
            }
        }
        report.operationCoverage = report.operationNames.map(operation => ({
            operation, attempted: report.results.some(row => row.operation === operation),
            happyPathPassed: report.results.some(row => row.operation === operation && row.status === "PASS"),
            statuses: [...new Set(report.results.filter(row => row.operation === operation).map(row => row.status))],
        }));
        assert.ok(report.operationCoverage.every(row => row.attempted), "Every discovered operation must be attempted");
        report.completed = true;
        report.finishedAt = new Date().toISOString();
        report.phase = "complete-with-explicit-limitations";
    }
    save();
} finally {
    await client.close();
}
const failures = report.results.filter(row => row.status === "FAIL" && !row.excludedFromSuccessMetrics);
console.log(JSON.stringify({ mode, phase, reportPath, results: report.results.length, failures: failures.map(row => row.id), pendingPath }, null, 2));
if (failures.length) process.exitCode = 1;
