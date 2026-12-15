# CommercePilot A2A server

This folder contains a Cloudflare Worker backend for the CommercePilot agent. It is separate from GitHub Pages because GitHub Pages only serves static files.

## What this backend implements

- Public A2A Agent Card at `/.well-known/agent-card.json`
- Health check at `/health`
- A2A JSON-RPC `message/send` endpoint at `/a2a`
- OpenAI Responses API inference
- Bearer-token protection for partner requests
- Human-review and privacy boundaries in the agent instructions

It does **not** connect to merchant stores, Shopify, WooCommerce, carriers, email, helpdesks, or payment systems. It cannot send customer messages, issue refunds, or change orders.

## Activation required

The source is committed, but it is not a running public service until deployed to a Cloudflare account.

1. Create/sign in to a Cloudflare account and enable Workers.
2. Install Wrangler locally: `npm install -g wrangler`.
3. From this folder run: `wrangler login`.
4. Set secrets (never put these in Git):
   - `wrangler secret put OPENAI_API_KEY`
   - `wrangler secret put CP_SHARED_TOKEN`
5. Set `PUBLIC_BASE_URL` in `wrangler.toml` to the actual Worker URL.
6. Deploy: `wrangler deploy`.
7. Verify:
   - `GET https://YOUR-WORKER/health`
   - `GET https://YOUR-WORKER/.well-known/agent-card.json`
8. Give the Agent Card URL and partner token only to a trusted integration partner.

## A2A interface

The Agent Card declares A2A protocol 1.0 over JSON-RPC. The first server operation is `message/send`. Streaming, push notifications, task persistence, OAuth, and partner-specific credentials are not implemented in this first version.

## Security

- Keep API keys and partner tokens in Cloudflare Worker secrets, not in this repository or browser.
- Use a long random partner token and rotate it if exposed.
- This first version uses one shared partner token. Before onboarding multiple companies, replace it with per-partner OAuth/client credentials, scopes, rate limits, audit logs, and persistent task storage.
- Only send fictional or anonymized test cases. Do not submit customer PII.
