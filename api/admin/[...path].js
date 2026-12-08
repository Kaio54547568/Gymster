// Consolidated router for /api/admin/*.
// Replaces:
//   api/admin/package-promotions.js (POST)
//   api/admin/performance-reviews/index.js (POST)
//   api/admin/performance-reviews/[id].js (PUT)
//   api/admin/performance/index.js (GET)
//   api/admin/performance/[employeeId].js (GET)
// Auth rules, query params, status codes and response shapes are preserved
// exactly as in the original handlers; only the routing is grouped so the
// Vercel Hobby plan's 12-function limit is not exceeded.
import { authenticateRequest } from "../../backend/services/requestAuthService.js";
import { createPackagePromotion } from "../../backend/services/packagePromotionService.js";
import {
  createPerformanceReview,
  getEmployeePerformance,
  listPerformance,
  updatePerformanceReview,
} from "../../backend/services/performanceService.js";

function segments(request) {
  return new URL(request.url).pathname.split("/").filter(Boolean).slice(2);
}

async function createPromotion(request) {
  const auth = await authenticateRequest(request, ["admin", "owner"]);
  if (!auth.ok) return Response.json(auth, { status: auth.status });
  try {
    const result = await createPackagePromotion(auth.client, auth.user.user_id, await request.json());
    return Response.json(result, { status: result.ok ? 201 : result.status || 400 });
  } catch (error) {
    return Response.json({ ok: false, message: error.message || "Promotion could not be created." }, { status: 500 });
  }
}

async function createReview(request) {
  const auth = await authenticateRequest(request, ["admin", "owner"]);
  if (!auth.ok) return Response.json(auth, { status: auth.status });
  try {
    const payload = await request.json();
    const result = await createPerformanceReview(auth.client, auth.user.user_id, payload);
    return Response.json(result, { status: result.ok ? 201 : result.status || 400 });
  } catch (error) {
    return Response.json({ ok: false, message: error.message || "Performance review could not be created." }, { status: 500 });
  }
}

async function updateReview(request, id) {
  const auth = await authenticateRequest(request, ["admin", "owner"]);
  if (!auth.ok) return Response.json(auth, { status: auth.status });
  try {
    const payload = await request.json();
    const result = await updatePerformanceReview(auth.client, id, payload);
    return Response.json(result, { status: result.ok ? 200 : result.status || 400 });
  } catch (error) {
    return Response.json({ ok: false, message: error.message || "Performance review could not be updated." }, { status: 500 });
  }
}

async function listPerformanceRoute(request) {
  const auth = await authenticateRequest(request, ["admin", "owner"]);
  if (!auth.ok) return Response.json(auth, { status: auth.status });
  const url = new URL(request.url);
  try {
    const result = await listPerformance(auth.client, {
      periodStart: url.searchParams.get("periodStart") || "",
      periodEnd: url.searchParams.get("periodEnd") || "",
      role: url.searchParams.get("role") || "",
      search: url.searchParams.get("search") || "",
    });
    return Response.json(result, { status: result.ok ? 200 : result.status || 400 });
  } catch (error) {
    return Response.json({ ok: false, message: error.message || "Performance data could not be loaded." }, { status: 500 });
  }
}

async function getPerformanceRoute(request, employeeId) {
  const auth = await authenticateRequest(request, ["admin", "owner"]);
  if (!auth.ok) return Response.json(auth, { status: auth.status });
  const url = new URL(request.url);
  try {
    const result = await getEmployeePerformance(auth.client, employeeId, {
      periodStart: url.searchParams.get("periodStart") || "",
      periodEnd: url.searchParams.get("periodEnd") || "",
    });
    return Response.json(result, { status: result.ok ? 200 : result.status || 400 });
  } catch (error) {
    return Response.json({ ok: false, message: error.message || "Performance detail could not be loaded." }, { status: 500 });
  }
}

export async function GET(request) {
  const parts = segments(request);
  if (parts.length === 1 && parts[0] === "performance") return listPerformanceRoute(request);
  if (parts.length === 2 && parts[0] === "performance") {
    return getPerformanceRoute(request, decodeURIComponent(parts[1]));
  }
  return Response.json({ ok: false, message: "Route not found." }, { status: 404 });
}

export async function POST(request) {
  const parts = segments(request);
  if (parts.length === 1 && parts[0] === "package-promotions") return createPromotion(request);
  if (parts.length === 1 && parts[0] === "performance-reviews") return createReview(request);
  return Response.json({ ok: false, message: "Route not found." }, { status: 404 });
}

export async function PUT(request) {
  const parts = segments(request);
  if (parts.length === 2 && parts[0] === "performance-reviews") {
    return updateReview(request, decodeURIComponent(parts[1]));
  }
  return Response.json({ ok: false, message: "Route not found." }, { status: 404 });
}
