// Consolidated router for /api/training-requests and /api/training-requests/status.
// Replaces:
//   api/training-requests.js (POST, create)
//   api/training-requests/status.js (POST, update status)
// A [...path] catch-all only matches one or more segments, so the bare
// /api/training-requests path is routed here by a rewrite in vercel.json
// (source /api/training-requests -> destination /api/training-requests/index).
// Both the original pathname and the rewritten pathname are accepted below.
import {
  createTrainingRequestServer,
  updateTrainingRequestStatusServer,
} from "../../backend/services/trainingRequestService.js";

function json(payload, status = 200) {
  return Response.json(payload, { status });
}

export async function POST(request) {
  const pathname = new URL(request.url).pathname;
  const isCreate = pathname === "/api/training-requests" || pathname === "/api/training-requests/index";
  const isStatus = pathname === "/api/training-requests/status";
  if (!isCreate && !isStatus) {
    return json({ ok: false, message: "Route not found." }, 404);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, message: "Request body must be valid JSON." }, 400);
  }

  const result = isCreate
    ? await createTrainingRequestServer(payload)
    : await updateTrainingRequestStatusServer(payload);
  return json(result, result.ok ? 200 : result.status || 400);
}
