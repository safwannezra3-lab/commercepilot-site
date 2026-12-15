const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extra } });
}
function rpcError(id, code, message, status = 200) {
  return json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
}
function textFromMessage(message) {
  return (message?.parts || [])
    .map((part) => typeof part.text === "string" ? part.text : "")
    .filter(Boolean)
    .join("\n")
    .slice(0, 12000);
}
function card(baseUrl) {
  return {
    name: "CommercePilot Business Operations Agent",
    description: "A business operations partner for e-commerce order-exception triage, WISMO and delivery issue analysis, and human-reviewed customer reply drafts. It does not access merchant systems or contact customers unless separately integrated and authorized.",
    supportedInterfaces: [{
      url: baseUrl + "/a2a",
      protocolBinding: "JSONRPC",
      protocolVersion: "1.0"
    }],
    provider: {
      organization: "CommercePilot",
      url: "https://safwannezra3-lab.github.io/commercepilot-site/"
    },
    version: "0.1.0",
    documentationUrl: "https://safwannezra3-lab.github.io/commercepilot-site/agent-network.html",
    capabilities: {
      streaming: false,
      pushNotifications: false,
      extendedAgentCard: false
    },
    securitySchemes: {
      commercePilotBearer: {
        http: { scheme: "bearer", bearerFormat: "opaque" }
      }
    },
    securityRequirements: [{ schemes: { commercePilotBearer: [] } }],
    defaultInputModes: ["text/plain", "application/json"],
    defaultOutputModes: ["text/plain", "application/json"],
    skills: [
      {
        id: "order-exception-triage",
        name: "Order exception triage",
        description: "Classifies WISMO, delayed delivery, missing parcel, and damaged parcel cases; identifies missing facts and safe escalation paths.",
        tags: ["ecommerce", "order-support", "WISMO", "delivery-exceptions", "triage"],
        examples: ["Triage this anonymized delayed-parcel case and list what must be verified."],
        inputModes: ["text/plain", "application/json"],
        outputModes: ["text/plain", "application/json"]
      },
      {
        id: "customer-reply-draft",
        name: "Customer reply drafting",
        description: "Prepares policy-aware draft replies from facts supplied by the caller. Human approval is required before sending.",
        tags: ["customer-support", "reply-drafting", "human-review"],
        examples: ["Draft a careful response using the supplied store policy and verified case facts."],
        inputModes: ["text/plain", "application/json"],
        outputModes: ["text/plain", "application/json"]
      },
      {
        id: "operations-process-review",
        name: "Support operations review",
        description: "Reviews anonymized support workflows and suggests process improvements and measurable pilot outcomes.",
        tags: ["operations", "workflow", "process-improvement"],
        examples: ["Review this anonymized support workflow and identify bottlenecks."],
        inputModes: ["text/plain", "application/json"],
        outputModes: ["text/plain", "application/json"]
      }
    ]
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const baseUrl = env.PUBLIC_BASE_URL || url.origin;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "authorization, content-type, a2a-version",
          "access-control-max-age": "86400"
        }
      });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ status: "ok", service: "commercepilot-a2a", aiConfigured: Boolean(env.OPENAI_API_KEY), authConfigured: Boolean(env.CP_SHARED_TOKEN) });
    }

    if ((url.pathname === "/.well-known/agent-card.json" || url.pathname === "/.well-known/agent.json") && request.method === "GET") {
      return json(card(baseUrl), 200, { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" });
    }

    if (url.pathname !== "/a2a" || request.method !== "POST") {
      return json({ error: "Not found", service: "CommercePilot A2A" }, 404);
    }

    const auth = request.headers.get("authorization") || "";
    if (!env.CP_SHARED_TOKEN || auth !== "Bearer " + env.CP_SHARED_TOKEN) {
      return rpcError(null, -32001, "Unauthorized. A valid CommercePilot partner token is required.", 401);
    }
    if (!env.OPENAI_API_KEY) {
      return rpcError(null, -32002, "AI runtime is not configured. The operator must set OPENAI_API_KEY.", 503);
    }

    let body;
    try { body = await request.json(); }
    catch { return rpcError(null, -32700, "Invalid JSON."); }

    const id = body?.id ?? null;
    if (body?.jsonrpc !== "2.0" || typeof body?.method !== "string") {
      return rpcError(id, -32600, "Invalid JSON-RPC request.");
    }
    if (body.method !== "message/send") {
      return rpcError(id, -32601, "Method not supported. This agent currently supports message/send only.");
    }

    const incoming = body.params?.message;
    const prompt = textFromMessage(incoming);
    if (!prompt) return rpcError(id, -32602, "A non-empty text message is required.");

    const instructions = [
      "You are CommercePilot Business Operations Agent.",
      "Your service scope: e-commerce WISMO, delayed delivery, missing parcel, damaged parcel, support triage, policy-aware reply drafts, and support process review.",
      "Be concise, factual, and clearly label assumptions and missing evidence.",
      "Never claim access to a store, order database, carrier tracking, CRM, email, or payment system unless that integration is explicitly provided in the request.",
      "Never send customer messages, issue refunds, change addresses, place orders, spend money, or make binding commitments.",
      "For any proposed customer-facing response, label it DRAFT — HUMAN APPROVAL REQUIRED.",
      "Do not request customer names, email addresses, phone numbers, street addresses, payment details, passwords, API keys, or full order IDs. Ask for anonymized facts only.",
      "If the task is outside scope, say so and suggest the closest supported task."
    ].join("\n");

    try {
      const ai = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "authorization": "Bearer " + env.OPENAI_API_KEY,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          model: env.OPENAI_MODEL || "gpt-4.1-mini",
          instructions,
          input: prompt,
          max_output_tokens: 900
        })
      });
      const aiData = await ai.json();
      if (!ai.ok) {
        return rpcError(id, -32010, "AI provider error: " + (aiData?.error?.message || ai.statusText), 502);
      }
      const answer = (aiData.output || [])
        .flatMap((item) => item.content || [])
        .filter((item) => item.type === "output_text")
        .map((item) => item.text)
        .join("\n")
        .trim();
      if (!answer) return rpcError(id, -32011, "AI provider returned no text output.", 502);

      const now = new Date().toISOString();
      const task = {
        id: crypto.randomUUID(),
        contextId: incoming?.contextId || crypto.randomUUID(),
        status: {
          state: "TASK_STATE_COMPLETED",
          timestamp: now,
          message: {
            messageId: crypto.randomUUID(),
            role: "ROLE_AGENT",
            parts: [{ text: answer }]
          }
        },
        artifacts: [{
          artifactId: crypto.randomUUID(),
          name: "CommercePilot response",
          parts: [{ text: answer }]
        }]
      };
      return json({ jsonrpc: "2.0", id, result: task }, 200, {
        "access-control-allow-origin": "*",
        "cache-control": "no-store"
      });
    } catch (error) {
      return rpcError(id, -32099, "Agent processing failed: " + String(error?.message || error), 500);
    }
  }
};
