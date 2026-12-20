# Ghost MCP Server

A Model Context Protocol (MCP) server for interacting with Ghost CMS through LLM interfaces like Microsoft Copilot, Claude, etc. This server provides secure and comprehensive access to your Ghost blog, leveraging JWT authentication.

> [!NOTE]
> This repository was initialy forked from [MFYDev/ghost-mcp](https://github.com/MFYDev/ghost-mcp) and extends the original connection model with an HTTP MCP server, additional capabilities and multi-session support.

<div align="center">
  <img src="./assets/copilot-ghost-mcp.gif" alt="demo" width="90%" />
</div>

## Features

- Secure Ghost Admin API requests with `@tryghost/admin-api` (because content-api is in read-only)
- Comprehensive Ghost CMS operations through the [available tools](#available-tools)
- Advanced search functionality with both fuzzy and exact matching options
- Detailed, human-readable output for Ghost entities
- Robust error handling using custom `GhostError` exceptions
- Integrated logging support via MCP context for enhanced troubleshooting

---

## Usage

### Docker-hosted Code Mode

Set `MCP_TOOL_MODE=codemode` to expose two tools instead of the classic operation
catalog:

- `ghost_search`: find operations and their complete input schemas. Exact
  operation names take precedence; comma-separated terms are alternatives.
- `ghost_execute`: run an async JavaScript function body using
  `await ghost.call("posts_read", {slug: "hello"})`, then return only the JSON
  fields needed by the agent.

Execution uses a fresh QuickJS WebAssembly runtime, not Node `eval` or `vm`.
There is no filesystem, process, arbitrary network access, or module loader.
Credentials stay in the host's request context. Existing Ghost handlers still
validate arguments, enforce edit timestamps and request deletion confirmation.
`ghost_execute` is explicitly destructive-capable: it can invoke any existing
operation, including publishing and deletion, with the caller's permissions.

Limits are 16,000 source characters, 32 MiB guest heap, 100 ms JavaScript CPU,
150 seconds wall time, 32 operations, 64 KiB arguments/output, and 1 MiB per
operation response. At most eight executions run concurrently. Use bounded
pages and await every operation. This is not a transaction: completed or
already-dispatched writes cannot be rolled back on failure/cancellation.
Treat upstream content as untrusted; sandboxing does not prevent an agent from
choosing a harmful authorized Ghost operation. Keep normal client approvals.

Transient network failures on Ghost reads are retried once after a short delay;
each attempt has a 15-second timeout. HTTP errors and writes are not retried.
A failed write may still have reached Ghost: read the resource before repeating
it. Retries cannot repair persistent DNS, routing, firewall or connectivity
problems between the MCP server and Ghost.

The default remains `MCP_TOOL_MODE=classic` for compatibility; unknown values
fail explicitly. Both HTTP and stdio use the same mode selection. The local
development compose file defaults to Code Mode (override with `MCP_TOOL_MODE=classic`
when starting compose); the production compose file is
unchanged. No Cloudflare account or service is required.
The sample [registration manifest](ghost-mcp-registration.json) describes Code
Mode and must only be used with an endpoint configured for that mode.

#### Agent skill for Code Mode

The portable [ghost-codemode skill](.github/skills/ghost-codemode/SKILL.md)
teaches targeted schema discovery, bounded workflows, compact results and write
safeguards. It is **Code Mode only** and does not embed the full operation
catalog. Guidance is loaded when relevant; this does not establish a measured
token or latency improvement.

- **Copilot in VS Code / Copilot CLI:** keep the
  `.github/skills/ghost-codemode/` directory in the workspace repository, or copy
  it into the corresponding location in another repository. Connect the MCP
  separately and verify that both `ghost_search` and `ghost_execute` are
  available. In VS Code, check **Chat: Open Customizations > Skills** and invoke
  `/ghost-codemode` to verify discovery. See the
  [Agent Skills documentation](https://code.visualstudio.com/docs/agent-customization/agent-skills).
- **Copilot Studio, Microsoft Copilot harness:** open the agent, select
  **Build > Skills > Add skill > Upload a skill**, and upload the linked
  `SKILL.md` file. Add/refresh the MCP connection separately and verify that it
  exposes the two Code Mode tools. See Microsoft's
  [skill upload instructions](https://learn.microsoft.com/microsoft-copilot-studio/agents-experience/skills-add-existing).
  These steps are harness-specific; do not assume the same upload UI exists in
  every Copilot Studio experience.

For the original connection walkthrough, see
[Connecter Ghost CMS a Copilot Studio](https://blog.lsonline.fr/2026/08/23/ghost-mcp-copilot-studio/).
That article describes the legacy setup; the skill supplements it for an
endpoint configured with `MCP_TOOL_MODE=codemode`.

The repository skill is not automatically installed by the Docker image, npm
package or MCP registration manifest. No MCP skill-delivery endpoint is added.
Installing it does not grant deletion consent or bypass client approvals;
verify confirmation support in the intended client before testing deletions.

### Confirmation for deletions

Every delete tool requests explicit confirmation through MCP form elicitation,
identifying the resource and ID and describing the irreversible effects. The
client must support elicitation and present the prompt to the user; a decline,
cancellation, timeout, or missing confirmation blocks the deletion. As with
any MCP client, this safeguard depends on the client actually obtaining user
consent. Other write actions are not covered by this safeguard.

Clients without form elicitation cannot delete by default, including stateless
HTTP clients. An operator can set `GHOST_ALLOW_UNCONFIRMED_DELETES=true` in the
server environment to allow those clients to delete without confirmation. This
weakens the safeguard for **all** such clients of that server; do not enable it
on shared servers unless that risk is acceptable. Clients that support form
elicitation still require confirmation. No model-supplied `force` argument can
bypass the check.

### Recommended: Docker with HTTP

Use Docker for a persistent server that can be shared by MCP clients. On the host that will run Ghost MCP, configure `GHOST_API_URL` in [docker-compose.yml](docker-compose.yml), then start the service:

```bash
docker compose pull
docker compose up -d
```

If you want to test a local build before pushing an image, use [docker-compose.local.yml](docker-compose.local.yml) instead:

```bash
docker compose -f docker-compose.local.yml up --build
```

HTTP endpoint (default): `http://<your-host>:3000/`

Health check: `http://<your-host>:3000/health`

Example compose file:

```yaml
services:
  ghost-mcp:
    image: ghcr.io/laul0/ghost-mcp:latest
    environment:
      - GHOST_API_URL=https://your-ghost-site.example
      - MCP_TRANSPORT=http
      - MCP_PORT=3000
      - MCP_HTTP_PATH=/
    ports:
      - "3000:3000"
    stdin_open: true
    tty: false
    restart: unless-stopped
```

For multi-user HTTP deployments, keep `GHOST_API_URL` on the server/container and have each MCP client provide its own Ghost key so access remains user-scoped.

#### MCP Configuration (Who Sets What)

Use this model to avoid shared permissions across users.

| Item | Set by | Where |
|---|---|---|
| `GHOST_API_URL` | Server operator | Docker/container env (`docker-compose.yml`) |
| `GHOST_ADMIN_API_KEY` for HTTP | Each MCP client user | MCP client config as `Authorization: Bearer <ghost-admin-key>` |
| `GHOST_API_VERSION` for HTTP | Each MCP client user (optional) | MCP client config as HTTP header `x-ghost-api-version` |
| `GHOST_ADMIN_API_KEY` for stdio/npx | Each MCP client user | MCP client env in local/stdio config |
| `GHOST_API_URL` for stdio/npx | Each MCP client user | MCP client env in local/stdio config |

##### Recommended for multi-user deployments

- Run the MCP server in HTTP mode behind Docker/reverse proxy.
- Keep only `GHOST_API_URL` in server/container config.
- Require every MCP client to send its own Ghost admin key via headers.
- Do not set a shared `GHOST_ADMIN_API_KEY` in compose for HTTP multi-user setups.

##### Remote HTTPS (no SSH)

This image supports HTTP MCP on `/` by default.

> [!NOTE]
> For remote HTTPS usage, put a reverse proxy (Nginx/Caddy/Traefik) in front and terminate TLS there (`https://...`).

Quick rule:

- Local machine: use HTTP (`http://localhost:3000/`) or stdio (`MCP_TRANSPORT=stdio`).
- Remote HTTPS: same MCP endpoint, but served behind TLS by your reverse proxy.

For local development, build your own image instead:

```bash
docker build -t ghost-mcp:local .
```

##### Configure HTTP MCP clients

When running this server over HTTP (`MCP_TRANSPORT=http`), configure your client to connect to:

- Local machine: `http://localhost:3000/`
- Remote with reverse proxy/TLS: `https://your-domain.example/`

> [!IMPORTANT]
> For HTTP mode, keep only `GHOST_API_URL` on the server/container.
> Each MCP client should pass these headers in its MCP server config:
> - `Authorization: Bearer <user-id:user-secret>`
> - `x-ghost-api-version: v5.0` (optional; defaults to `v5.0`)
>
> Legacy compatibility: `x-ghost-admin-api-key` is also accepted.

###### GitHub Copilot CLI

Option A (interactive in Copilot CLI):

```text
/mcp add
```

Then choose:
- Server Name: `ghost-mcp`
- Server Type: `HTTP`
- URL: `http://localhost:3000/`
- HTTP Headers: `{ "Authorization": "Bearer your-id:your-secret", "x-ghost-api-version": "v5.0" }`
- Tools: `*` (or restrict to specific tool names)

Option B (command line):

```bash
copilot mcp add ghost-mcp \
  --type http \
  --url http://localhost:3000/ \
  --header "Authorization=Bearer your-id:your-secret" \
  --header "x-ghost-api-version=v5.0" \
  --tools "*"
```

###### VS Code (Copilot Chat Agent mode)

Create or edit `.vscode/mcp.json`:

```json
{
  "servers": {
    "ghost-mcp": {
      "type": "http",
      "url": "http://localhost:3000/",
      "requestInit": {
        "headers": {
          "Authorization": "Bearer your-id:your-secret",
          "x-ghost-api-version": "v5.0"
        }
      }
    }
  }
}
```

Then in Copilot Chat, switch to Agent mode and enable tools for `ghost-mcp`.

###### Claude (Claude Code / Claude Desktop)

Claude Code (CLI):

Add the server:

```bash
claude mcp add --transport http ghost-mcp http://localhost:3000/ \
  --header "Authorization: Bearer your-id:your-secret" \
  --header "x-ghost-api-version: v5.0"
```

Verify:

```bash
claude mcp list
claude mcp get ghost-mcp
```

Claude Desktop (HTTP-capable versions):

```json
{
  "mcpServers": {
    "ghost-mcp": {
      "type": "http",
      "url": "http://localhost:3000/",
      "headers": {
        "Authorization": "Bearer your-id:your-secret",
        "x-ghost-api-version": "v5.0"
      }
    }
  }
}
```

If your Claude Desktop version only supports stdio/local MCP entries, use the [npx configuration below](#optional-npx-for-local-stdio).

### Optional: `npx` for local stdio

Use this option for clients that only support local stdio connections (for example, older Claude Desktop versions). The Docker HTTP/HTTPS setup above is recommended for persistent or remote use.

Add this to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "ghost-mcp": {
      "command": "npx",
      "args": ["-y", "@Laul0/ghost-mcp"],
      "env": {
        "GHOST_API_URL": "https://yourblog.com",
        "GHOST_ADMIN_API_KEY": "your_admin_api_key",
        "GHOST_API_VERSION": "v5.0"
      }
    }
  }
}
```

### Troubleshooting HTTP MCP sessions

#### Streamable HTTP handshake requirements

This server uses MCP Streamable HTTP. Clients must implement the MCP lifecycle for HTTP:

1. `POST initialize` (server responds with `mcp-session-id` header)
2. `POST notifications/initialized` (with the same `mcp-session-id`)
3. `POST tools/list` and `POST tools/call` (with the same `mcp-session-id`)

HTTP expectations:

- Request header must include `Accept: application/json, text/event-stream`
- Authentication should use `Authorization: Bearer <ghost-admin-key>`
- Response may be SSE (`Content-Type: text/event-stream`) with `data: {...}` events
- Subsequent requests must send `mcp-session-id` from the initialize response

If a client skips this handshake, HTTP requests can fail with `400` errors.
In that case, use a client with full Streamable HTTP MCP support, or use stdio/npx mode.

If you see this error from a client:

```text
Bad Request: Server not initialized
```

Most commonly, the client is reusing an old MCP session after the server/container was restarted.

Fix steps:

1. Restart the MCP container.
2. Reconnect the MCP server entry in your client (disable/enable, or remove/add).
3. Confirm your MCP URL exactly matches `MCP_HTTP_PATH` (default is `/`, so use `http://host:3000/`).
4. Verify the server health endpoint returns `ok` at `/health`.

---

## MCP Resources

The server also registers MCP resource URIs, but their handlers currently return placeholder text instead of Ghost data. Use the tools below for working with your Ghost site.

<a id="available-tools"></a>
## Available Tools

This MCP server exposes a comprehensive set of tools for managing your Ghost CMS via the Model Context Protocol. Each resource provides a set of operations, typically including browsing, reading, adding, editing, and deleting entities.

### Posts
- **Browse Posts**: List posts with optional filters, pagination, and ordering.
- **Read Post**: Retrieve a post by ID or slug.
- **Add Post**: Create a new post with title, content, and status.
- **Edit Post**: Update an existing post by ID.
- **Delete Post**: Remove a post by ID.

### Pages
- **Browse Pages**: List static pages with optional filters, pagination, and ordering.
- **Read Page**: Retrieve a static page by ID or slug.
- **Add Page**: Create a new static page with title, content, and status.
- **Edit Page**: Update an existing static page by ID.
- **Delete Page**: Remove a static page by ID.

### Images
- **Upload Image** (`images_upload`): Upload one image to Ghost from base64-encoded bytes and receive its URL. Provide a filename and matching MIME type; the decoded image must be at most 700 KiB. JPEG, PNG, GIF, WebP, and SVG are supported; ICO is supported only for `purpose: "icon"`. Ghost requires profile images and icons to be square.
- Use the returned URL in a post or page's `feature_image` or HTML content. Uploads do not accept local server paths or remote URLs. The default 1 MiB HTTP request limit accommodates the 700 KiB image limit; a lower `MCP_MAX_BODY_BYTES` may reject uploads sooner.

### Members
- **Browse Members**: List members with filters and pagination.
- **Read Member**: Retrieve a member by ID or email.
- **Add Member**: Create a new member.
- **Edit Member**: Update member details.
- **Delete Member**: Remove a member.

### Newsletters
- **Browse Newsletters**: List newsletters.
- **Read Newsletter**: Retrieve a newsletter by ID.
- **Add Newsletter**: Create a new newsletter.
- **Edit Newsletter**: Update newsletter details.
- **Delete Newsletter**: Remove a newsletter.

### Offers
- **Browse Offers**: List offers.
- **Read Offer**: Retrieve an offer by ID.
- **Add Offer**: Create a new offer.
- **Edit Offer**: Update offer details.
- **Delete Offer**: Remove an offer.

### Invites
- **Browse Invites**: List invites.
- **Add Invite**: Create a new invite.
- **Delete Invite**: Remove an invite.

### Roles
- **Browse Roles**: List roles.
- **Read Role**: Retrieve a role by ID.

### Tags
- **Browse Tags**: List tags.
- **Read Tag**: Retrieve a tag by ID or slug.
- **Add Tag**: Create a new tag.
- **Edit Tag**: Update tag details.
- **Delete Tag**: Remove a tag.

### Tiers
- **Browse Tiers**: List tiers.
- **Read Tier**: Retrieve a tier by ID.
- **Add Tier**: Create a new tier.
- **Edit Tier**: Update tier details.
- **Delete Tier**: Remove a tier.

### Users
- **Browse Users**: List users.
- **Read User**: Retrieve a user by ID or slug.
- **Edit User**: Update user details.
- **Delete User**: Remove a user.

### Webhooks
- **Browse Webhooks**: List webhooks.
- **Add Webhook**: Create a new webhook.
- **Delete Webhook**: Remove a webhook.

> Each tool is accessible via the MCP protocol and can be invoked from compatible clients. For detailed parameter schemas and usage, see the source code in `src/tools/`.

The [documented Ghost integration endpoints](https://docs.ghost.org/admin-api#endpoints) not yet exposed by this server include post/page copy, member custom-field definitions, labels, theme upload/activation, and site read. The current Ghost JavaScript SDK also does not expose tiers, offers, invites, or roles, so the corresponding registered tools cannot complete their operations.

## Error Handling

Ghost MCP Server employs a custom `GhostError` exception to handle API communication errors and processing issues. This ensures clear and descriptive error messages to assist with troubleshooting.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, running unit tests, generating an MCP evaluation report, and guidance on working with the Ghost Admin API.

## License

MIT
