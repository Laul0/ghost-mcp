import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { getEncoding } from "js-tiktoken";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { createConnectedClient } from "./tools/testUtils";
import { registerClassicTools } from "./registerTools";
import { registerCodeModeTools } from "./tools/codeMode";

interface Fixture {
    id: string;
    slug: string;
    title: string;
    status: string;
    updated_at: string;
    tags: { slug: string }[];
    html: string;
}

const state = vi.hoisted(() => ({
    posts: [] as Fixture[],
    calls: 0,
    pageLimits: [] as number[],
    confirmations: 0,
}));

vi.mock("./ghostApi", () => ({
    ghostApiClient: {
        posts: {
            browse: async (args: { filter?: string; page?: number; limit?: number }) => {
                state.calls++;
                const limit = args.limit ?? 10;
                state.pageLimits.push(limit);
                let posts = state.posts;
                if (args.filter?.includes("mcp-bench-red")) {
                    posts = posts.filter(post => post.tags.some(tag => tag.slug === "mcp-bench-red"));
                }
                return structuredClone(posts.slice(((args.page ?? 1) - 1) * limit, (args.page ?? 1) * limit));
            },
            read: async (args: { slug?: string; id?: string }) => {
                state.calls++;
                const post = state.posts.find(post => args.id ? post.id === args.id : post.slug === args.slug);
                if (!post) throw new Error("Synthetic post not found");
                return structuredClone(post);
            },
            add: async (args: { title: string; slug: string; status: string; html: string }) => {
                state.calls++;
                const post = { ...args, id: "created", updated_at: "2026-01-01T00:00:00.000Z", tags: [] };
                state.posts.push(post);
                return structuredClone(post);
            },
            edit: async (args: { id: string; title: string; updated_at: string }) => {
                state.calls++;
                const post = state.posts.find(post => post.id === args.id);
                if (!post || post.updated_at !== args.updated_at) throw new Error("Synthetic edit conflict");
                post.title = args.title;
                post.updated_at = "2026-01-02T00:00:00.000Z";
                return structuredClone(post);
            },
            delete: async (args: { id: string }) => {
                state.calls++;
                state.posts = state.posts.filter(post => post.id !== args.id);
            },
        },
    },
}));

type Connected = Awaited<ReturnType<typeof createConnectedClient>>;
type Call = (name: string, args: Record<string, unknown>) => Promise<unknown>;

function reset(count = 4) {
    const names = count === 4 ? ["alpha", "bravo", "charlie", "delta"] : Array.from({ length: count }, (_, i) => `post-${i.toString().padStart(3, "0")}`);
    state.posts = names.map((name, i) => ({
        id: name,
        slug: `mcp-bench-v1-${name}`,
        title: `Benchmark ${name}`,
        status: "draft",
        updated_at: "2026-01-01T00:00:00.000Z",
        tags: [{ slug: "mcp-bench-v1" }, { slug: i % 2 ? "mcp-bench-blue" : "mcp-bench-red" }],
        html: `<p>${"Synthetic benchmark content. ".repeat(100)}</p>`,
    }));
    state.calls = 0;
    state.pageLimits = [];
    state.confirmations = 0;
}

function post(value: unknown): Fixture {
    if (!value || typeof value !== "object" || !("slug" in value) || !("updated_at" in value)) {
        throw new Error("Invalid synthetic post response");
    }
    return value as Fixture;
}

function posts(value: unknown): Fixture[] {
    if (!Array.isArray(value)) throw new Error("Expected synthetic post array");
    return value.map(post);
}

const cases: { id: string; count?: number; run: (call: Call) => Promise<unknown>; code: string }[] = [
    {
        id: "R1",
        run: async call => {
            const result = post(await call("posts_read", { slug: "mcp-bench-v1-alpha" }));
            return { slug: result.slug, title: result.title, status: result.status };
        },
        code: 'const p = await ghost.call("posts_read", {slug:"mcp-bench-v1-alpha"}); return {slug:p.slug,title:p.title,status:p.status};',
    },
    {
        id: "R2",
        run: async call => ({ slugs: posts(await call("posts_browse", { filter: "status:draft+tag:mcp-bench-v1+tag:mcp-bench-red", limit: 10, order: "slug ASC" })).map(p => p.slug).sort() }),
        code: 'const p = await ghost.call("posts_browse", {filter:"status:draft+tag:mcp-bench-v1+tag:mcp-bench-red",limit:10,order:"slug ASC"}); return {slugs:p.map(p=>p.slug).sort()};',
    },
    {
        id: "R3",
        run: async call => {
            const result = posts(await call("posts_browse", { filter: "tag:mcp-bench-v1", limit: 10 }));
            return { total: result.length, drafts: result.filter(p => p.status === "draft").length, red: result.filter(p => p.tags.some(t => t.slug === "mcp-bench-red")).length, blue: result.filter(p => p.tags.some(t => t.slug === "mcp-bench-blue")).length };
        },
        code: 'const p = await ghost.call("posts_browse", {filter:"tag:mcp-bench-v1",limit:10}); return {total:p.length,drafts:p.filter(p=>p.status==="draft").length,red:p.filter(p=>p.tags.some(t=>t.slug==="mcp-bench-red")).length,blue:p.filter(p=>p.tags.some(t=>t.slug==="mcp-bench-blue")).length};',
    },
    {
        id: "R4",
        run: async call => {
            const slugs: string[] = [];
            for (let page = 1; ; page++) {
                const result = posts(await call("posts_browse", { filter: "tag:mcp-bench-v1", limit: 2, page, order: "title ASC" }));
                slugs.push(...result.map(p => p.slug));
                if (result.length < 2) break;
            }
            return { slugs };
        },
        code: 'const slugs=[]; for(let page=1;;page++){const p=await ghost.call("posts_browse",{filter:"tag:mcp-bench-v1",limit:2,page,order:"title ASC"});slugs.push(...p.map(p=>p.slug));if(p.length<2)break;} return {slugs};',
    },
    {
        id: "C1",
        run: async call => {
            const result = post(await call("posts_add", { title: "Benchmark Created", slug: "mcp-bench-v1-created", status: "draft", html: "<p>Synthetic benchmark content.</p>" }));
            return { id: result.id, slug: result.slug, status: result.status };
        },
        code: 'const p=await ghost.call("posts_add",{title:"Benchmark Created",slug:"mcp-bench-v1-created",status:"draft",html:"<p>Synthetic benchmark content.</p>"});return {id:p.id,slug:p.slug,status:p.status};',
    },
    {
        id: "U1",
        run: async call => {
            const current = post(await call("posts_read", { slug: "mcp-bench-v1-alpha" }));
            const result = post(await call("posts_edit", { id: current.id, updated_at: current.updated_at, title: "Benchmark Alpha Updated" }));
            return { slug: result.slug, title: result.title, status: result.status };
        },
        code: 'const p=await ghost.call("posts_read",{slug:"mcp-bench-v1-alpha"});const q=await ghost.call("posts_edit",{id:p.id,updated_at:p.updated_at,title:"Benchmark Alpha Updated"});return {slug:q.slug,title:q.title,status:q.status};',
    },
    {
        id: "D1",
        run: async call => {
            const result = post(await call("posts_read", { slug: "mcp-bench-v1-alpha" }));
            await call("posts_delete", { id: result.id });
            return { deleted: true };
        },
        code: 'const p=await ghost.call("posts_read",{slug:"mcp-bench-v1-alpha"});await ghost.call("posts_delete",{id:p.id});return {deleted:true};',
    },
    {
        id: "E1",
        run: async call => {
            await expect(call("posts_read", { slug: "mcp-bench-v1-does-not-exist" })).rejects.toThrow();
            return { found: false };
        },
        code: 'try{await ghost.call("posts_read",{slug:"mcp-bench-v1-does-not-exist"});}catch(e){return {found:false};} throw new Error("Expected missing fixture");',
    },
    {
        id: "S1",
        count: 100,
        run: async call => {
            const result = posts(await call("posts_browse", { filter: "tag:mcp-bench-v1", limit: 100 }));
            return { total: result.length, drafts: result.filter(p => p.status === "draft").length };
        },
        code: 'const p=await ghost.call("posts_browse",{filter:"tag:mcp-bench-v1",limit:100});return {total:p.length,drafts:p.filter(p=>p.status==="draft").length};',
    },
];

const expected: Record<string, unknown> = {
    R1: { slug: "mcp-bench-v1-alpha", title: "Benchmark alpha", status: "draft" },
    R2: { slugs: ["mcp-bench-v1-alpha", "mcp-bench-v1-charlie"] },
    R3: { total: 4, drafts: 4, red: 2, blue: 2 },
    R4: { slugs: ["alpha", "bravo", "charlie", "delta"].map(name => `mcp-bench-v1-${name}`) },
    C1: { id: "created", slug: "mcp-bench-v1-created", status: "draft" },
    U1: { slug: "mcp-bench-v1-alpha", title: "Benchmark Alpha Updated", status: "draft" },
    D1: { deleted: true },
    E1: { found: false },
    S1: { total: 100, drafts: 100 },
};

const mode = process.env.MCP_BENCHMARK_MODE ?? "classic";
const measuring = process.env.MCP_BENCHMARK_MODE !== undefined;
const repetitions = measuring ? 20 : 1;
const rows: Record<string, unknown>[] = [];
let connected: Connected;
let schemaText: string;
let discoveryMs: number;
let toolCount: number;
const encoding = getEncoding("cl100k_base");

describe(`synthetic protocol performance (${mode})`, () => {
    beforeAll(async () => {
        if (mode !== "classic" && mode !== "codemode") throw new Error(`Unsupported benchmark mode: ${mode}`);
        const start = performance.now();
        connected = await createConnectedClient(mode === "classic" ? registerClassicTools : registerCodeModeTools, async () => {
            state.confirmations++;
            return { action: "accept", content: { confirm: true } };
        });
        const list = await connected.client.listTools();
        schemaText = JSON.stringify(list);
        toolCount = list.tools.length;
        discoveryMs = performance.now() - start;
    });

    afterAll(async () => {
        if (connected) await Promise.all([connected.client.close(), connected.server.close()]);
        if (measuring && rows.length === cases.length) {
            mkdirSync("benchmarks", { recursive: true });
            writeFileSync(`benchmarks/${mode}.json`, JSON.stringify({
                mode,
                measuredAt: new Date().toISOString(),
                sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
                runtime: process.version,
                platform: `${process.platform}/${process.arch}`,
                repetitions,
                transport: "in-memory",
                synthetic: true,
                modelTokensPerSecond: null,
                modelTokens: null,
                tokenizer: "js-tiktoken@1.0.21/cl100k_base reference encoding, not model usage",
                toolCount,
                schemaBytes: Buffer.byteLength(schemaText),
                schemaReferenceTokens: encoding.encode(schemaText).length,
                connectionAndDiscoveryMs: discoveryMs,
                cases: rows,
            }, null, 2) + "\n");
        }
    });

    for (const testCase of cases) {
        it(`${testCase.id}: returns the required result and preserves expected state`, async () => {
            const durations: number[] = [];
            let firstPayload = "";
            let callCount = 0;
            let backendCalls = 0;
            for (let iteration = 0; iteration <= repetitions; iteration++) {
                reset(testCase.count);
                const original = structuredClone(state.posts);
                const payload: string[] = [];
                let calls = 0;
                const call: Call = async (name, args) => {
                    const request = { name, arguments: args };
                    const result = CallToolResultSchema.parse(await connected.client.callTool(request));
                    calls++;
                    payload.push(JSON.stringify(request), JSON.stringify(result));
                    const text = result.content.find(item => item.type === "text");
                    if (result.isError) throw new Error(text?.type === "text" ? text.text : "MCP error");
                    if (name.endsWith("_delete")) return null;
                    if (text?.type !== "text") throw new Error("Missing JSON tool output");
                    return JSON.parse(text.text);
                };
                const start = performance.now();
                let result: unknown;
                if (mode === "codemode") {
                    const names = [...new Set([...testCase.code.matchAll(/ghost\.call\("([^"]+)"/g)].map(match => match[1]))];
                    await call("ghost_search", { query: names.join(","), limit: 10 });
                    result = await call("ghost_execute", { code: testCase.code });
                } else {
                    result = await testCase.run(call);
                }
                const elapsed = performance.now() - start;
                expect(result).toEqual(expected[testCase.id]);
                if (testCase.id === "C1") {
                    expect(state.posts).toHaveLength(5);
                    expect(state.posts.slice(0, 4)).toEqual(original);
                    expect(state.posts[4]).toEqual({
                        id: "created",
                        title: "Benchmark Created",
                        slug: "mcp-bench-v1-created",
                        status: "draft",
                        html: "<p>Synthetic benchmark content.</p>",
                        updated_at: "2026-01-01T00:00:00.000Z",
                        tags: [],
                    });
                } else if (testCase.id === "U1") {
                    expect(state.posts[0]).toEqual({ ...original[0], title: "Benchmark Alpha Updated", updated_at: "2026-01-02T00:00:00.000Z" });
                    expect(state.posts.slice(1)).toEqual(original.slice(1));
                } else if (testCase.id === "D1") {
                    expect(state.confirmations).toBe(1);
                    expect(state.posts).toEqual(original.slice(1));
                } else {
                    expect(state.posts).toEqual(original);
                }
                if (testCase.id === "R4") expect(state.pageLimits).toEqual([2, 2, 2]);
                if (iteration > 0) durations.push(elapsed);
                if (iteration === 1) {
                    firstPayload = payload.join("\n");
                    callCount = calls;
                    backendCalls = state.calls;
                }
            }
            const sorted = [...durations].sort((a, b) => a - b);
            rows.push({
                id: testCase.id,
                outcome: "pass",
                durationsMs: durations,
                medianMs: (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2,
                p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
                mcpCalls: callCount,
                backendCalls,
                exchangeBytes: Buffer.byteLength(firstPayload),
                exchangeReferenceTokens: encoding.encode(firstPayload).length,
                schemaPlusExchangeReferenceTokens: encoding.encode(schemaText).length + encoding.encode(firstPayload).length,
            });
        }, 30_000);
    }
});
