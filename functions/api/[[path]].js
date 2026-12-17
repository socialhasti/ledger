import { handleApiRequest } from '../../worker/src/app.js';

/**
 * Cloudflare Pages Functions catch-all handler for same-origin /api/* routes.
 * D1 binding (`env.DB`) and secrets are accessible only server-side here.
 */
export async function onRequest(context) {
  return handleApiRequest(context.request, context.env);
}
