// Consolidated router for /api/ai/chat and /api/claude/messages.
// Replaces:
//   api/ai/chat.js (POST)
//   api/claude/messages.js (POST)
// /api/claude/messages lives outside the /api/ai/* prefix, so it is routed
// here by a rewrite in vercel.json (source /api/claude/messages ->
// destination /api/ai/claude). Both the original pathname and the rewritten
// pathname are accepted below. The two handlers are verbatim copies of the
// originals; only the routing is grouped so the Vercel Hobby plan's
// 12-function limit is not exceeded.
import { handleAiChat } from "../../backend/services/aiChatService.js";
import { createClaudeMessage, isMissingAnthropicApiKey } from "../../backend/services/claudeService.js";

function json(payload, status = 200) {
  return Response.json(payload, { status });
}

async function handleAiChatRequest(request) {
  if (isMissingAnthropicApiKey()) {
    return json({
      error: "Missing ANTHROPIC_API_KEY.",
      reply: "Missing ANTHROPIC_API_KEY.",
      type: "error",
    }, 500);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Request body must be valid JSON.", type: "error", reply: "Request body must be valid JSON." }, 400);
  }

  const message = String(payload.message || "").trim();
  if (!message) {
    return json({ error: "message is required.", type: "error", reply: "message is required." }, 400);
  }

  try {
    const data = await handleAiChat({
      message,
      pendingAction: payload.pendingAction || null,
      user: payload.user || null,
    });
    return json(data);
  } catch (error) {
    console.error("[AI Chat] Failed to handle request:", error);
    return json({
      type: "error",
      error: "AI chat request failed.",
      reply: error.message || "AI chat request failed.",
    }, 500);
  }
}

async function handleClaudeMessagesRequest(request) {
  if (isMissingAnthropicApiKey()) {
    return json({ error: "Missing ANTHROPIC_API_KEY." }, 500);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  const prompt = String(payload.prompt || "").trim();
  if (!prompt) {
    return json({ error: "prompt is required." }, 400);
  }

  try {
    const data = await createClaudeMessage({
      prompt,
      system: payload.system,
      model: payload.model,
      maxTokens: payload.maxTokens,
    });
    return json(data);
  } catch (error) {
    console.error("[Claude API] Failed to create message:", error);
    return json({
      error: "Claude API request failed.",
      message: error.message,
    }, 502);
  }
}

export async function POST(request) {
  const pathname = new URL(request.url).pathname;
  if (pathname === "/api/ai/chat") return handleAiChatRequest(request);
  if (pathname === "/api/ai/claude" || pathname === "/api/claude/messages") {
    return handleClaudeMessagesRequest(request);
  }
  return json({ ok: false, message: "Route not found." }, 404);
}
