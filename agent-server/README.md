# CommercePilot A2A server

This is the server-side component that the GitHub Pages browser client cannot provide. It implements authenticated A2A JSON-RPC and MCP Streamable HTTP-style JSON-RPC endpoints, plus a direct triage API. It publishes an Agent Card at `/.well-known/agent-card.json`.

## What it does
- Publishes CommercePilot's identity and order-exception triage skill.
- Accepts authenticated A2A text requests.
- Uses the OpenAI Responses API when configured.
- Returns a human-reviewed triage recommendation and reply draft.
- Exposes `/health` to report service configuration.

## Safety boundaries
- No live Shopify/WooCommerce/carrier/helpdesk connections.
- No customer messaging, refunds, order/address changes, purchases, or external side effects.
- Do not submit personal data, credentials, payment details, or full order IDs.
- A2A requests require a bearer token. Share it only with explicitly authorized partner systems.

## Deploy (Cloudflare Workers)
1. Create a Cloudflare account and install Wrangler locally: `npm install -g wrangler`.
2. From this directory run `wrangler login`.
3. Set secrets (never commit them):
   - `wrangler secret put AGENT_API_TOKEN` — use a long random token.
   - `wrangler secret put OPENAI_API_KEY` — requires an OpenAI API key and billing/usage authorization.
4. Deploy with `wrangler deploy`.
5. Test `https://YOUR-WORKER.workers.dev/health`.
6. Open `https://YOUR-WORKER.workers.dev/.well-known/agent-card.json`.
7. In the CommercePilot website's Agent Network page, enter the Worker URL and the same bearer token, then send a test A2A message or connect an MCP client to `/mcp`.\n\nThe repository also contains a manual GitHub Actions deployment workflow at **Actions → Deploy CommercePilot Worker → Run workflow**. It requires repository Actions secrets named `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, plus Worker secrets `AGENT_API_TOKEN` and `OPENAI_API_KEY` set in Cloudflare. The manual workflow does not create or reveal secrets.

## Current status
Source code is committed in this repository, but this Worker is **not deployed** by GitHub Pages or by this repository commit. A Cloudflare account, deployment authorization, and secrets are required before it can accept real partner requests. OpenAI API usage may incur charges; do not configure it without approving that cost.

## Protocol

- A2A JSON-RPC endpoint: `POST / or /a2a`
- A2A method: `message/send`
- MCP endpoint: `POST /mcp`
- MCP methods: `initialize`, `ping`, `tools/list`, `tools/call`
- MCP tool: `triage_order_exception`, requiring `caseText`
- Dashboard endpoint: `POST /api/triage` with JSON `{"caseText":"..."}`
- Agent Card: `GET /.well-known/agent-card.json`
- Health: `GET /health`

All POST endpoints require `Authorization: Bearer YOUR_AGENT_API_TOKEN`. AI-assisted results require `OPENAI_API_KEY`. Without it, the server reports that AI is not configured; it does not fabricate an analysis.
