// GET: liveness only, no data (docs/02 §4). 60 requests per minute per IP.
import { ipKey, rateLimited } from '../_shared/request.ts';
import { errorResponse, jsonResponse, methodNotAllowed } from '../_shared/response.ts';
import type { Store } from '../_shared/store.ts';

export async function handleHealth(
  req: Request,
  deps: { store: Pick<Store, 'rateLimit'> },
): Promise<Response> {
  if (req.method !== 'GET') return methodNotAllowed(['GET']);
  try {
    const limit = await deps.store.rateLimit(await ipKey('health', req), 60, 60);
    return limit.allowed ? jsonResponse({ ok: true }) : rateLimited(limit.retryAfter);
  } catch {
    return errorResponse('INTERNAL', 'Unavailable.', 503);
  }
}
