import { describe, expect, it, vi } from "vitest";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { createConnectedClient } from "./testUtils";
import { registerCodeModeTools } from "./codeMode";
import { getGhostRequestContext, runWithGhostRequestContext } from "../requestContext";

const mock = vi.hoisted(() => ({
    read: vi.fn(),
    add: vi.fn(),
    edit: vi.fn(),
    delete: vi.fn(),
}));
vi.mock("../ghostApi", () => ({ ghostApiClient: { posts: mock } }));

async function withClient(
    run: (client: Awaited<ReturnType<typeof createConnectedClient>>["client"]) => Promise<void>,
    decision?: "accept" | "decline",
) {
    const connected = await createConnectedClient(registerCodeModeTools, decision ? async () => ({
        action: decision, content: { confirm: decision === "accept" },
    }) : undefined);
    try { await run(connected.client); }
    finally { await Promise.all([connected.client.close(), connected.server.close()]); }
}

describe("Code Mode MCP tools", () => {
    it("exposes only two tools and discovers selected complete schemas", async () => {
        await withClient(async client => {
            expect((await client.listTools()).tools.map(tool => tool.name).sort()).toEqual(["ghost_execute", "ghost_search"]);
            const result = CallToolResultSchema.parse(await client.callTool({ name: "ghost_search", arguments: { query: "posts_edit", limit: 1 } }));
            const text = result.content[0];
            expect(text.type).toBe("text");
            if (text.type !== "text") throw new Error("Missing search content");
            const data = JSON.parse(text.text);
            expect(data.operations[0].name).toBe("posts_edit");
            expect(data.operations[0].inputSchema.required).toEqual(expect.arrayContaining(["id", "updated_at"]));
        });
    });

    it("preserves existing required-field validation without calling Ghost", async () => {
        mock.add.mockClear();
        await withClient(async client => {
            const result = await client.callTool({ name: "ghost_execute", arguments: { code: 'return await ghost.call("posts_add",{});' } });
            expect(result.isError).toBe(true);
            expect(mock.add).not.toHaveBeenCalled();
        });
    });

    it("does not permit recursive execution or unknown operations", async () => {
        await withClient(async client => {
            const result = await client.callTool({ name: "ghost_execute", arguments: { code: 'return await ghost.call("ghost_execute",{code:"return 1"});' } });
            expect(result.isError).toBe(true);
        });
    });

    it("forwards credentials per execution without cross-user leakage", async () => {
        mock.read.mockImplementation(async () => ({ key: getGhostRequestContext()?.adminApiKey }));
        await withClient(async client => {
            const invoke = (key: string) => runWithGhostRequestContext({ adminApiKey: key }, async () => {
                const result = CallToolResultSchema.parse(await client.callTool({ name: "ghost_execute", arguments: { code: 'return await ghost.call("posts_read",{id:"synthetic"});' } }));
                return result.content;
            });
            const [a, b] = await Promise.all([invoke("synthetic-a"), invoke("synthetic-b")]);
            expect(a).toEqual([{ type: "text", text: '{"key":"synthetic-a"}' }]);
            expect(b).toEqual([{ type: "text", text: '{"key":"synthetic-b"}' }]);
        });
    });

    it("forwards accepted deletion confirmation", async () => {
        mock.delete.mockClear();
        mock.delete.mockResolvedValue(undefined);
        await withClient(async client => {
            const result = await client.callTool({ name: "ghost_execute", arguments: { code: 'await ghost.call("posts_delete",{id:"synthetic"});return true;' } });
            expect(result.isError).toBeFalsy();
            expect(mock.delete).toHaveBeenCalledWith({ id: "synthetic" });
        }, "accept");
    });

    it("blocks deletion when confirmation is declined", async () => {
        mock.delete.mockClear();
        await withClient(async client => {
            const result = await client.callTool({ name: "ghost_execute", arguments: { code: 'await ghost.call("posts_delete",{id:"synthetic"});return true;' } });
            expect(result.isError).toBe(true);
            expect(mock.delete).not.toHaveBeenCalled();
        }, "decline");
    });

    it("blocks deletion when the caller cannot confirm", async () => {
        mock.delete.mockClear();
        await withClient(async client => {
            const result = await client.callTool({ name: "ghost_execute", arguments: { code: 'await ghost.call("posts_delete",{id:"synthetic"});return true;' } });
            expect(result.isError).toBe(true);
            expect(mock.delete).not.toHaveBeenCalled();
        });
    });
});
