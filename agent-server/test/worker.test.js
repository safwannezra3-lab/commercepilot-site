import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const call = (path, { method = "GET", token, body, env = {} } = {}) => {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return worker.fetch(new Request(`https://commercepilot.test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  }), env);
};

test("health endpoint reports configuration without exposing secrets", async () => {
  const response = await call("/health");
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.status, "online");
  assert.equal(data.authConfigured, false);
  assert.equal(data.aiConfigured, false);
  assert.equal(JSON.stringify(data).includes("OPENAI_API_KEY"), false);
});

test("triage refuses requests when the operator token is not configured", async () => {
  const response = await call("/api/triage", {
    method: "POST",
    body: { caseText: "Anonymous parcel delay" }
  });
  assert.equal(response.status, 503);
});

test("triage requires a valid bearer token", async () => {
  const response = await call("/api/triage", {
    method: "POST",
    token: "wrong-token",
    body: { caseText: "Anonymous parcel delay" },
    env: { AGENT_API_TOKEN: "correct-token" }
  });
  assert.equal(response.status, 401);
});

test("triage validates empty and oversized case descriptions", async () => {
  const env = { AGENT_API_TOKEN: "correct-token" };
  const empty = await call("/api/triage", {
    method: "POST", token: "correct-token", body: { caseText: " " }, env
  });
  assert.equal(empty.status, 400);
  const oversized = await call("/api/triage", {
    method: "POST", token: "correct-token", body: { caseText: "x".repeat(8001) }, env
  });
  assert.equal(oversized.status, 413);
});

test("triage responds honestly when the AI provider secret is absent", async () => {
  const response = await call("/api/triage", {
    method: "POST",
    token: "correct-token",
    body: { caseText: "Anonymous parcel delayed five days; tracking says in transit." },
    env: { AGENT_API_TOKEN: "correct-token" }
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.mode, "configuration-required");
  assert.match(data.result, /OPENAI_API_KEY/);
  assert.ok(data.generatedAt);
});

test("agent card is discoverable and advertises human-supervised scope", async () => {
  const response = await call("/.well-known/agent-card.json");
  assert.equal(response.status, 200);
  const card = await response.json();
  assert.equal(card.name, "CommercePilot Business Operations Agent");
  assert.match(card.description, /human-supervised/i);
  assert.equal(card.skills[0].id, "order-exception-triage");
});

test("OPTIONS preflight allows authenticated browser requests", async () => {
  const response = await call("/api/triage", { method: "OPTIONS" });
  assert.equal(response.status, 204);
  assert.match(response.headers.get("Access-Control-Allow-Headers"), /Authorization/i);
});

test("MCP initialize negotiates protocol and advertises tools", async () => {
  const response = await call("/mcp", {
    method: "POST", token: "correct-token",
    body: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } },
    env: { AGENT_API_TOKEN: "correct-token" }
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.result.protocolVersion, "2025-03-26");
  assert.equal(data.result.serverInfo.name, "commercepilot-agent");
});

test("MCP tools/list publishes the order triage tool", async () => {
  const response = await call("/mcp", {
    method: "POST", token: "correct-token",
    body: { jsonrpc: "2.0", id: 2, method: "tools/list" },
    env: { AGENT_API_TOKEN: "correct-token" }
  });
  const data = await response.json();
  assert.equal(data.result.tools[0].name, "triage_order_exception");
});

test("MCP tools/call runs triage without pretending AI is configured", async () => {
  const response = await call("/mcp", {
    method: "POST", token: "correct-token",
    body: { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "triage_order_exception", arguments: { caseText: "Anonymous delivery delay" } } },
    env: { AGENT_API_TOKEN: "correct-token" }
  });
  const data = await response.json();
  assert.equal(data.result.isError, false);
  assert.match(data.result.content[0].text, /OPENAI_API_KEY/);
});

test("MCP endpoint rejects requests without bearer authentication", async () => {
  const response = await call("/mcp", {
    method: "POST",
    body: { jsonrpc: "2.0", id: 4, method: "tools/list" },
    env: { AGENT_API_TOKEN: "correct-token" }
  });
  assert.equal(response.status, 401);
});
