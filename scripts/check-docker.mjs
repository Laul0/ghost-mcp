import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const configPath = join(process.env.COPILOT_HOME ?? join(homedir(), ".copilot"), "mcp-config.json");
const config = JSON.parse(readFileSync(configPath, "utf8")).mcpServers?.ghost;
assert.ok(config?.headers, "Ghost client headers are missing");
const url = new URL(config.url);
assert.ok(["localhost", "127.0.0.1", "0.0.0.0"].includes(url.hostname) && url.port === "3000",
    "Refusing to send credentials outside the local benchmark endpoint");
url.hostname = "localhost";
const headers = Object.fromEntries(Object.entries(config.headers).map(([name, value]) => [
    name,
    value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_match, key) => {
        assert.ok(process.env[key], `Missing environment variable ${key}`);
        return process.env[key];
    }),
]));
const client = new Client({ name: "docker-codemode-check", version: "1.0.0" });
try {
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), ["ghost_execute", "ghost_search"]);
    const search = await client.callTool({ name: "ghost_search", arguments: { query: "posts_browse" } });
    assert.ok(!search.isError);
    const result = await client.callTool({
        name: "ghost_execute",
        arguments: { code: 'const posts=await ghost.call("posts_browse",{filter:"tag:mcp-bench-v1",limit:10,order:"title ASC"});return posts.map(p=>({slug:p.slug,title:p.title,status:p.status}));' },
    });
    assert.ok(!result.isError, "Docker Code Mode failed to read synthetic fixtures");
    const fixtures = JSON.parse(result.content[0].text);
    assert.deepEqual(fixtures.map(post => post.slug), ["alpha", "bravo", "charlie", "delta"].map(name => `mcp-bench-v1-${name}`));
    assert.ok(fixtures.every(post => post.status === "draft"));
    const container = execFileSync("docker", ["compose", "-f", "docker-compose.local.yml", "ps", "-q", "ghost-mcp"], { encoding: "utf8" }).trim();
    const image = execFileSync("docker", ["inspect", "--format", "{{.Image}}", container], { encoding: "utf8" }).trim();
    const report = { checkedAt: new Date().toISOString(), mode: "codemode", transport: "http/docker", toolCount: tools.length, image, fixtures, outcome: "pass", mutations: 0 };
    writeFileSync("benchmarks/docker-smoke.json", JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify(report, null, 2));
} finally {
    await client.close();
}
