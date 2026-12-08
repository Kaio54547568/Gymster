// Consolidated router for /api/member/*.
// Replaces:
//   api/member/check-in-history.js (GET, Node-style handler)
//   api/member/demo-payment-complete.js (POST, Node-style handler)
//   api/member/package-change-requests.js (POST, Node-style handler)
//   api/member/packages.js (GET, web-standard handler — adapted to the
//   Node-style handler below; note it returned the raw
//   listAvailablePackages result with status 200, which is preserved here)
// Auth rules, method checks, status codes and response shapes are preserved
// exactly as in the original handlers; only the routing is grouped so the
// Vercel Hobby plan's 12-function limit is not exceeded.
import { authenticateRequest } from "../../backend/services/requestAuthService.js";
import { getMemberCheckInHistory } from "../../backend/services/checkInService.js";
import { completeDemoPayment } from "../../backend/services/paymentRequestService.js";
import {
  createPackageChangeRequest,
  listAvailablePackages,
} from "../../backend/services/packagePromotionService.js";

// Mirrors `request.body || {}` from the original Node-style handlers.
// Vercel pre-parses JSON bodies for Node-style functions; if the body is a
// string it is parsed as JSON, and anything else falls back to {}.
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

function segments(request) {
  const pathname = new URL(request.url, "http://localhost").pathname;
  return pathname.split("/").filter(Boolean).slice(2);
}

function methodNotAllowed(response) {
  return response.status(405).json({ ok: false, message: "Method not allowed." });
}

export default async function handler(request, response) {
  const parts = segments(request);
  const key = parts.join("/");

  if (key === "check-in-history") {
    if (request.method !== "GET") return methodNotAllowed(response);
    const auth = await authenticateRequest(request, ["member"]);
    if (!auth.ok) return response.status(auth.status).json(auth);
    try {
      const result = await getMemberCheckInHistory(auth.client, auth.user.user_id);
      return response.status(result.ok ? 200 : result.status || 400).json(result);
    } catch (error) {
      return response.status(500).json({ ok: false, message: error.message || "Check-in history could not be loaded." });
    }
  }

  if (key === "demo-payment-complete") {
    if (request.method !== "POST") {
      response.status(405).json({ ok: false, message: "Method not allowed." });
      return;
    }
    const auth = await authenticateRequest(request, ["member"]);
    if (!auth.ok) {
      response.status(auth.status).json(auth);
      return;
    }
    const result = await completeDemoPayment({
      ...bodyOrEmpty(request),
      userId: auth.user.user_id,
      memberId: undefined,
      memberEmail: undefined,
    });
    response.status(result.ok ? 200 : result.status || 400).json(result);
    return;
  }

  if (key === "package-change-requests") {
    if (request.method !== "POST") {
      response.status(405).json({ ok: false, message: "Method not allowed." });
      return;
    }
    const auth = await authenticateRequest(request, ["member", "staff", "admin", "owner"]);
    if (!auth.ok) {
      response.status(auth.status).json(auth);
      return;
    }
    try {
      const result = await createPackageChangeRequest(auth.client, auth, bodyOrEmpty(request));
      response.status(result.ok ? 201 : result.status || 400).json(result);
    } catch (error) {
      response.status(500).json({ ok: false, message: error.message || "Package request could not be created." });
    }
    return;
  }

  if (key === "packages") {
    if (request.method !== "GET") {
      response.status(405).json({ ok: false, message: "Method not allowed." });
      return;
    }
    const auth = await authenticateRequest(request, ["member", "admin", "owner", "staff"]);
    if (!auth.ok) {
      response.status(auth.status).json(auth);
      return;
    }
    try {
      // Preserved exactly: the original handler returned the raw
      // listAvailablePackages result with status 200 (no result.ok check).
      response.status(200).json(await listAvailablePackages(auth.client, String(auth.user.role || "").toLowerCase()));
    } catch (error) {
      response.status(500).json({ ok: false, message: error.message || "Packages could not be loaded." });
    }
    return;
  }

  return response.status(404).json({ ok: false, message: "Route not found." });
}
