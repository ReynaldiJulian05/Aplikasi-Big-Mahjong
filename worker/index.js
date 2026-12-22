/**
 * Cloudflare Worker entrypoint for Workers Builds (`npx wrangler deploy`).
 * Serves static Vite PWA assets from `./dist` via `env.ASSETS` and routes
 * `/api/*` requests to the existing handlers in `../functions/api/`.
 */

import * as reportsApi from '../functions/api/reports.js';
import * as photosApi from '../functions/api/photos.js';
import * as storageStatusApi from '../functions/api/storage-status.js';

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

const API_ROUTES = {
  '/api/reports': reportsApi,
  '/api/photos': photosApi,
  '/api/storage-status': storageStatusApi,
};

const METHOD_MAP = {
  GET: 'onRequestGet',
  POST: 'onRequestPost',
  PUT: 'onRequestPut',
  PATCH: 'onRequestPatch',
  DELETE: 'onRequestDelete',
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const route = API_ROUTES[url.pathname];

    if (route) {
      const handlerName = METHOD_MAP[request.method];
      const handler = handlerName ? route[handlerName] : undefined;
      if (typeof handler === 'function') {
        return handler({ request, env, ctx, params: {} });
      }
      return new Response(
        JSON.stringify({ error: `Method ${request.method} not allowed` }),
        { status: 405, headers: JSON_HEADERS }
      );
    }

    if (url.pathname.startsWith('/api/')) {
      return new Response(
        JSON.stringify({ error: 'API endpoint not found' }),
        { status: 404, headers: JSON_HEADERS }
      );
    }

    return env.ASSETS.fetch(request);
  },
};
