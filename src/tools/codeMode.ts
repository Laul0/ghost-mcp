import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema, ElicitRequestSchema, Tool } from "@modelcontextprotocol/sdk/types.js";
import { CODE_LIMITS, executeCode } from "../codeRuntime";
import { registerClassicTools } from "../registerTools";
import { getGhostRequestContext, runWithGhostRequestContext } from "../requestContext";

let catalog: Promise<Tool[]> | undefined;

async function connectOperations(
    outer: McpServer,
    signal: AbortSignal,
    requestId: string | number,
) {
    const internal = new McpServer({ name: "ghost-operations", version: "1.0.0" });
    registerClassicTools(internal);
    const elicitation = outer.server.getClientCapabilities()?.elicitation;
    const supportsForm = elicitation && (elicitation.form || Object.keys(elicitation).length === 0);
    const client = new Client({ name: "ghost-code-bridge", version: "1.0.0" }, {
        capabilities: supportsForm ? { elicitation: { form: {} } } : {},
    });
    if (supportsForm) {
        client.setRequestHandler(ElicitRequestSchema, (request, bridgeExtra) => {
            if (request.params.mode === "url") throw new Error("Only form confirmation is supported.");
            return outer.server.elicitInput(request.params, {
                signal: AbortSignal.any([signal, bridgeExtra.signal]),
                relatedRequestId: requestId,
                timeout: 120_000,
            });
        });
    }
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
        await Promise.all([internal.connect(serverTransport), client.connect(clientTransport)]);
    } catch (error) {
        await Promise.all([internal.close(), client.close()]);
        throw error;
    }
    return { client, close: () => Promise.all([client.close(), internal.close()]) };
}

export function registerCodeModeTools(server: McpServer): void {
    server.registerTool("ghost_search", {
        description: "Discover Ghost operations before execution. Search operation names or descriptions; comma-separated terms are alternatives. Returns matching names, descriptions and full input schemas with pagination. Read-only. Example: query='posts_read,posts_edit'.",
        inputSchema: z.object({
            query: z.string().min(1).max(100).describe("Name or description search; comma-separated terms are alternatives, e.g. posts_read,posts_edit."),
            limit: z.number().int().min(1).max(10).default(5).describe("Maximum operation definitions returned per page (1-10)."),
            offset: z.number().int().min(0).max(1000).default(0).describe("Matching-operation offset; follow nextOffset when present."),
        }).strict(),
        annotations: { readOnlyHint: true, destructiveHint: false },
    }, async ({ query, limit, offset }, extra) => {
        if (!catalog) {
            const loading = (async () => {
                const operations = await connectOperations(server, extra.signal, extra.requestId);
                try {
                    return (await operations.client.listTools()).tools;
                } finally {
                    await operations.close();
                }
            })();
            catalog = loading;
            void loading.catch(() => { if (catalog === loading) catalog = undefined; });
        }
        const terms = query.toLowerCase().split(",").map(term => term.trim()).filter(Boolean);
        if (!terms.length) throw new Error("Provide at least one non-empty search term.");
        const tools = await catalog;
        const exactNames = new Set(tools.map(tool => tool.name));
        const matches = tools.filter(tool => terms.some(term => exactNames.has(term)
            ? tool.name === term
            : `${tool.name} ${tool.description ?? ""}`.toLowerCase().includes(term)));
        const operations = matches.slice(offset, offset + limit);
        return {
            content: [{ type: "text", text: JSON.stringify({ operations, totalMatches: matches.length, nextOffset: offset + limit < matches.length ? offset + limit : null }) }],
        };
    });

    server.registerTool("ghost_execute", {
        description: "Execute a JavaScript async function body in an isolated Ghost-only runtime. Discover schemas with ghost_search first. Use await ghost.call(name,args); return only the JSON fields needed. No process, filesystem, network or imports. Can CREATE, EDIT, PUBLISH or DELETE via existing operations; deletion confirmation and edit timestamps still apply. Not transactional: completed writes are not rolled back on failure. Limits: 32 operations, 100ms JS CPU, 150s wall time, 64KiB output. Example: const p=await ghost.call('posts_read',{slug:'hello'}); return {title:p.title};",
        inputSchema: z.object({
            code: z.string().min(1).max(CODE_LIMITS.sourceChars).describe("Async JavaScript function body; await every ghost.call and explicitly return a compact JSON value. Writes are real and not rolled back."),
        }).strict(),
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    }, async ({ code }, extra) => {
        const context = getGhostRequestContext();
        const operations = await connectOperations(server, extra.signal, extra.requestId);
        try {
            const tools = (await operations.client.listTools()).tools;
            const names = new Set(tools.map(tool => tool.name));
            const value = await executeCode(code, async (name, args, signal) => {
                if (!names.has(name)) throw new Error("Unknown Ghost operation. Discover available names with ghost_search.");
                return runWithGhostRequestContext(context ?? {}, async () => {
                    const result = CallToolResultSchema.parse(await operations.client.callTool(
                        { name, arguments: args }, CallToolResultSchema, { signal, timeout: 140_000 },
                    ));
                    const text = result.content.find(item => item.type === "text");
                    if (result.isError) throw new Error(text?.type === "text" ? text.text : "Ghost operation failed.");
                    if (text?.type !== "text") throw new Error("Ghost operation returned no supported content.");
                    if (name.endsWith("_delete")) return { message: text.text };
                    return JSON.parse(text.text);
                });
            }, extra.signal);
            return { content: [{ type: "text", text: JSON.stringify(value) }] };
        } finally {
            await operations.close();
        }
    });
}
