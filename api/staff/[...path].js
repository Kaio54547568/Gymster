// Consolidated router for /api/staff/*.
// Replaces (11 files):
//   api/staff/ai/chat.js (POST, web-standard)
//   api/staff/check-ins.js (GET/POST, Node-style)
//   api/staff/members.js (POST, Node-style)
//   api/staff/my-work-schedule.js (GET, Node-style)
//   api/staff/package-purchases.js (POST, Node-style)
//   api/staff/feedback/[...path].js (PUT, web-standard)
//   api/staff/maintenance-reports/index.js (POST, web-standard)
//   api/staff/maintenance-reports/[...path].js (POST, web-standard)
//   api/staff/payment-history/index.js (GET, Node-style)
//   api/staff/payment-history/[...path].js (GET, Node-style)
//   api/staff/payment-requests/[...path].js (POST, web-standard)
//
// The web-standard handlers are adapted to this Node-style default handler.
// Auth rules, method checks and their original order, query/body handling,
// status codes and response shapes are preserved exactly; only the routing
// is grouped so the Vercel Hobby plan's 12-function limit is not exceeded.
import { authenticateRequest } from "../../backend/services/requestAuthService.js";
import { handleStaffAiChat } from "../../backend/services/staffAiChatService.js";
import { isMissingAnthropicApiKey } from "../../backend/services/claudeService.js";
import { checkInMember, listStaffCheckIns } from "../../backend/services/checkInService.js";
import { createMemberByStaff } from "../../backend/services/memberOperationsService.js";
import { getStaffScheduleByUserId } from "../../backend/services/staffScheduleService.js";
import { completeStaffPackagePurchase } from "../../backend/services/packagePromotionService.js";
import {
  createMaintenanceActivity,
  resolveMaintenanceActivity,
  updateFeedbackActivity,
} from "../../backend/services/staffActivityService.js";
import {
  approvePaymentRequest,
  getStaffPaymentReceipt,
  listStaffPaymentHistory,
  rejectPaymentRequest,
} from "../../backend/services/paymentRequestService.js";

// Mirrors `request.body || {}` from the original Node-style handlers.
function bodyOrEmpty(request) {
  const body = request.body;
  if (body && typeof body === "object") return body;
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return {};
}

// Mirrors `await request.json()` from the original web-standard handlers:
// returns the parsed body, and throws on a missing or invalid JSON body.
function readJsonBody(request) {
  const body = request.body;
  if (body && typeof body === "object") return body;
  if (typeof body === "string") return JSON.parse(body);
  throw new SyntaxError("Unexpected end of JSON input");
}

function segments(request) {
  const pathname = new URL(request.url, "http://localhost").pathname;
  return pathname.split("/").filter(Boolean).slice(2);
}

function methodNotAllowed(response) {
  return response.status(405).json({ ok: false, message: "Method not allowed." });
}

async function staffAiChat(request, response) {
  if (isMissingAnthropicApiKey()) {
    return response.status(500).json({
      error: "Missing ANTHROPIC_API_KEY.",
      reply: "Missing ANTHROPIC_API_KEY.",
      type: "error",
    });
  }

  let payload;
  try {
    payload = readJsonBody(request);
  } catch {
    return response.status(400).json({ error: "Request body must be valid JSON.", type: "error", reply: "Request body must be valid JSON." });
  }

  const message = String(payload.message || "").trim();
  if (!message) {
    return response.status(400).json({ error: "message is required.", type: "error", reply: "message is required." });
  }

  try {
    const data = await handleStaffAiChat({
      message,
      pendingAction: payload.pendingAction || null,
      user: payload.user || null,
    });
    return response.status(200).json(data);
  } catch (error) {
    console.error("[Staff AI Chat] Failed to handle request:", error);
    return response.status(500).json({
      type: "error",
      intent: "unknown",
      error: "Staff AI chat request failed.",
      reply: error.message || "Staff AI chat request failed.",
    });
  }
}

async function checkIns(request, response) {
  // Preserved order: the original handler authenticated before dispatching
  // on the method, so an unauthenticated request gets 401 even for an
  // unsupported method.
  const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
  if (!auth.ok) return response.status(auth.status).json(auth);
  try {
    if (request.method === "GET") {
      const result = await listStaffCheckIns(auth.client, request.query?.date || "");
      return response.status(result.ok ? 200 : result.status || 400).json(result);
    }
    if (request.method === "POST") {
      const body = bodyOrEmpty(request);
      const result = await checkInMember(auth.client, auth.employee, body?.memberId, body?.date);
      return response.status(result.ok ? 200 : result.status || 400).json(result);
    }
    return response.status(405).json({ ok: false, message: "Method not allowed." });
  } catch (error) {
    return response.status(500).json({ ok: false, message: error.message || "Check-in operation failed." });
  }
}

async function updateFeedback(request, response, parts) {
  const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
  if (!auth.ok) return response.status(auth.status).json(auth);
  const kind = parts.at(-2);
  const id = decodeURIComponent(parts.at(-1));
  try {
    const result = await updateFeedbackActivity(auth.client, auth, kind, id, readJsonBody(request));
    return response.status(result.ok ? 200 : result.status || 400).json(result);
  } catch (error) {
    return response.status(500).json({ ok: false, message: error.message || "Feedback could not be updated." });
  }
}

async function createMaintenanceReport(request, response) {
  const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
  if (!auth.ok) return response.status(auth.status).json(auth);
  try {
    const result = await createMaintenanceActivity(auth.client, auth, readJsonBody(request));
    return response.status(result.ok ? 201 : result.status || 400).json(result);
  } catch (error) {
    return response.status(500).json({ ok: false, message: error.message || "Maintenance report could not be created." });
  }
}

async function resolveMaintenanceReport(request, response, parts) {
  const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
  if (!auth.ok) return response.status(auth.status).json(auth);
  if (parts.at(-1) !== "resolve") {
    return response.status(404).json({ ok: false, message: "Unknown maintenance action." });
  }
  const id = decodeURIComponent(parts.at(-2));
  try {
    const result = await resolveMaintenanceActivity(auth.client, auth, id, readJsonBody(request));
    return response.status(result.ok ? 200 : result.status || 400).json(result);
  } catch (error) {
    return response.status(500).json({ ok: false, message: error.message || "Maintenance report could not be resolved." });
  }
}

async function paymentHistory(request, response, parts) {
  if (request.method !== "GET") return methodNotAllowed(response);
  const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
  if (!auth.ok) return response.status(auth.status).json(auth);
  if (parts.length === 1) {
    const result = await listStaffPaymentHistory(auth.client);
    return response.status(result.ok ? 200 : result.status || 400).json(result);
  }
  const [paymentId, action] = [parts[1], parts[2]];
  if (!paymentId || action !== "receipt") {
    return response.status(404).json({ ok: false, message: "Payment receipt route not found." });
  }
  const result = await getStaffPaymentReceipt(paymentId, auth.client);
  return response.status(result.ok ? 200 : result.status || 400).json(result);
}

async function paymentRequests(request, response, parts) {
  const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
  if (!auth.ok) return response.status(auth.status).json(auth);
  const action = parts.at(-1);
  const id = decodeURIComponent(parts.at(-2));
  const payload = bodyOrEmpty(request);
  const reviewer = { employeeId: auth.employee?.employee_id, userId: auth.user.user_id };
  const result = action === "approve"
    ? await approvePaymentRequest(id, reviewer)
    : action === "reject"
      ? await rejectPaymentRequest(id, payload.reason || "", reviewer)
      : { ok: false, status: 404, message: "Unknown payment request action." };
  return response.status(result.ok ? 200 : result.status || 400).json(result);
}

export default async function handler(request, response) {
  const parts = segments(request);
  const key = parts.join("/");

  if (key === "ai/chat") {
    if (request.method !== "POST") return methodNotAllowed(response);
    return staffAiChat(request, response);
  }

  if (key === "check-ins") return checkIns(request, response);

  if (key === "members") {
    if (request.method !== "POST") {
      response.status(405).json({ ok: false, message: "Method not allowed." });
      return;
    }
    const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
    if (!auth.ok) {
      response.status(auth.status).json(auth);
      return;
    }
    try {
      const result = await createMemberByStaff(bodyOrEmpty(request), auth.client);
      response.status(result.ok ? 201 : result.status || 400).json(result);
    } catch (error) {
      response.status(500).json({ ok: false, message: error.message || "Failed to register member." });
    }
    return;
  }

  if (key === "my-work-schedule") {
    if (request.method !== "GET") {
      response.status(405).json({ ok: false, message: "Method not allowed." });
      return;
    }
    const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
    if (!auth.ok) {
      response.status(auth.status).json(auth);
      return;
    }
    const result = await getStaffScheduleByUserId(auth.user.user_id, auth.client);
    response.status(result.ok ? 200 : result.status || 400).json(result);
    return;
  }

  if (key === "package-purchases") {
    if (request.method !== "POST") {
      response.status(405).json({ ok: false, message: "Method not allowed." });
      return;
    }
    const auth = await authenticateRequest(request, ["staff", "admin", "owner"]);
    if (!auth.ok) {
      response.status(auth.status).json(auth);
      return;
    }
    try {
      const result = await completeStaffPackagePurchase(auth.client, bodyOrEmpty(request));
      response.status(result.ok ? 201 : result.status || 400).json(result);
    } catch (error) {
      response.status(500).json({ ok: false, message: error.message || "Package purchase could not be completed." });
    }
    return;
  }

  if (parts[0] === "feedback" && parts.length === 3) {
    if (request.method !== "PUT") return methodNotAllowed(response);
    return updateFeedback(request, response, parts);
  }

  if (parts[0] === "maintenance-reports" && parts.length === 1) {
    if (request.method !== "POST") return methodNotAllowed(response);
    return createMaintenanceReport(request, response);
  }

  if (parts[0] === "maintenance-reports" && parts.length >= 2) {
    if (request.method !== "POST") return methodNotAllowed(response);
    return resolveMaintenanceReport(request, response, parts);
  }

  if (parts[0] === "payment-history") {
    return paymentHistory(request, response, parts);
  }

  if (parts[0] === "payment-requests" && parts.length === 3) {
    if (request.method !== "POST") return methodNotAllowed(response);
    return paymentRequests(request, response, parts);
  }

  return response.status(404).json({ ok: false, message: "Route not found." });
}
