import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

async function check(client, mode) {
    const { tools } = await client.listTools();
    if (mode === "classic") {
        assert.ok(tools.some(tool => tool.name === "posts_read"));
        assert.ok(!tools.some(tool => tool.name === "ghost_execute"));
    } else {
        assert.deepEqual(tools.map(tool => tool.name).sort(), ["ghost_execute", "ghost_search"]);
        const search = await client.callTool({ name: "ghost_search", arguments: { query: "posts_read" } });
        assert.ok(!search.isError);
        const execution = await client.callTool({
            name: "ghost_execute",
            arguments: { code: 'return {isolated:typeof process==="undefined",answer:42};' },
        });
        assert.ok(!execution.isError);
        assert.deepEqual(JSON.parse(execution.content[0].text), { isolated: true, answer: 42 });
    }
    return tools.length;
}

for (const mode of ["classic", "codemode"]) {
    const env = {
        ...getDefaultEnvironment(),
        GHOST_API_URL: "https://example.invalid",
        GHOST_ADMIN_API_KEY: "synthetic:synthetic",
        MCP_TOOL_MODE: mode,
    };
    const stdio = new StdioClientTransport({
        command: process.execPath,
        args: ["build/server.js"],
        env: { ...env, MCP_TRANSPORT: "stdio" },
        stderr: "pipe",
    });
    stdio.stderr?.resume();
    const client = new Client({ name: "transport-check", version: "1.0.0" });
    try {
        await client.connect(stdio);
        console.log(JSON.stringify({ mode, transport: "stdio", tools: await check(client, mode), outcome: "pass" }));
    } finally {
        await client.close();
        await stdio.close();
    }

    const reservation = createServer();
    reservation.listen(0, "127.0.0.1");
    await once(reservation, "listening");
    const address = reservation.address();
    assert.ok(address && typeof address === "object");
    const port = address.port;
    await new Promise((resolve, reject) => reservation.close(error => error ? reject(error) : resolve()));
    const child = spawn(process.execPath, ["build/server.js"], {
        env: { ...env, MCP_TRANSPORT: "http", MCP_HOST: "127.0.0.1", MCP_PORT: String(port) },
        stdio: ["ignore", "ignore", "pipe"],
    });
    child.stderr.resume();
    const httpClient = new Client({ name: "transport-check", version: "1.0.0" });
    try {
        const url = `http://127.0.0.1:${port}/`;
        let ready = false;
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
            if (child.exitCode !== null) throw new Error(`HTTP server exited with code ${child.exitCode}`);
            try {
                ready = (await fetch(`${url}health`, { signal: AbortSignal.timeout(100) })).ok;
            } catch (error) {
                if (error.cause?.code !== "ECONNREFUSED" && error.name !== "TimeoutError") throw error;
            }
            if (ready) break;
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        assert.ok(ready, "HTTP server did not become ready");
        await httpClient.connect(new StreamableHTTPClientTransport(new URL(url), {
            requestInit: { headers: { Authorization: "Bearer synthetic:synthetic" } },
        }));
        console.log(JSON.stringify({ mode, transport: "http", tools: await check(httpClient, mode), outcome: "pass" }));
    } finally {
        await httpClient.close();
        if (child.exitCode === null) {
            const exited = once(child, "exit");
            child.kill("SIGTERM");
            const timeout = setTimeout(() => child.kill("SIGKILL"), 3000);
            try { await exited; } finally { clearTimeout(timeout); }
        }
    }
}
