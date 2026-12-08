// Consolidated router for /api/auth/*.
// Replaces (all POST, no auth, identical request/response shapes):
//   api/auth/login.js, api/auth/register.js,
//   api/auth/password-reset/request-code.js,
//   api/auth/password-reset/verify-code.js, api/auth/password-reset/reset.js
// Vercel Hobby plan allows max 12 serverless functions per deployment;
// grouping the auth routes into this single catch-all keeps the count down.
import {
  loginWithPassword,
  registerMemberAccount,
  requestPasswordResetCode,
  resetPasswordWithCode,
  verifyPasswordResetCode,
} from "../../backend/services/authRegistrationService.js";

function json(payload, status = 200) {
  return Response.json(payload, { status });
}

const handlers = {
  "login": loginWithPassword,
  "register": registerMemberAccount,
  "password-reset/request-code": requestPasswordResetCode,
  "password-reset/verify-code": verifyPasswordResetCode,
  "password-reset/reset": resetPasswordWithCode,
};

export async function POST(request) {
  const key = new URL(request.url).pathname.split("/").filter(Boolean).slice(2).join("/");
  const service = handlers[key];
  if (!service) return json({ ok: false, message: "Route not found." }, 404);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, message: "Request body must be valid JSON." }, 400);
  }

  const result = await service(payload);
  return json(result, result.ok ? 200 : 400);
}
