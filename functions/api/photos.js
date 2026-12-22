/**
 * Cloudflare Pages Function: /api/photos
 * Stores temporary watermarked operational photos in Cloudflare R2 (env.PHOTOS_BUCKET).
 * Tags objects with creation timestamp and expiration metadata for 60-90 day lifecycle cleanup.
 */

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

function getLimitBytes(env) {
  const limitMb = Number(env?.STORAGE_LIMIT_MB || 500);
  return Math.max(10, Number.isFinite(limitMb) ? limitMb : 500) * 1024 * 1024;
}

function getRetentionDays(env) {
  const days = Number(env?.RETENTION_DAYS || 90);
  return Math.max(7, Number.isFinite(days) ? days : 90);
}

function isAuthorized(request, env) {
  if (!env?.API_ACCESS_TOKEN) return true;
  const auth = request.headers.get('Authorization') || '';
  return auth === `Bearer ${env.API_ACCESS_TOKEN}`;
}

export async function onRequestGet({ request, env }) {
  if (!isAuthorized(request, env)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: JSON_HEADERS });
  }
  if (!env?.PHOTOS_BUCKET) {
    return new Response(JSON.stringify({ error: 'R2 binding PHOTOS_BUCKET not configured' }), { status: 503, headers: JSON_HEADERS });
  }

  const url = new URL(request.url);
  const key = url.searchParams.get('key');
  const dateParam = url.searchParams.get('date');

  if (key) {
    const obj = await env.PHOTOS_BUCKET.get(key);
    if (!obj) {
      return new Response(JSON.stringify({ error: 'Photo not found' }), { status: 404, headers: JSON_HEADERS });
    }
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('Cache-Control', 'private, max-age=86400');
    return new Response(obj.body, { headers });
  }

  const prefix = dateParam ? `photos/${dateParam}/` : 'photos/';
  const listed = await env.PHOTOS_BUCKET.list({ prefix, limit: 200 });
  const items = listed.objects.map((o) => ({
    key: o.key,
    size: o.size,
    uploaded: o.uploaded,
    customMetadata: o.customMetadata || {},
  }));
  return new Response(JSON.stringify({ items }), { headers: JSON_HEADERS });
}

export async function onRequestPost({ request, env }) {
  if (!isAuthorized(request, env)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: JSON_HEADERS });
  }
  if (!env?.PHOTOS_BUCKET) {
    return new Response(JSON.stringify({ error: 'R2 binding PHOTOS_BUCKET not configured' }), { status: 503, headers: JSON_HEADERS });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), { status: 400, headers: JSON_HEADERS });
  }

  const reportDate = String(body?.date || '').trim();
  const dataUrl = String(body?.dataUrl || '');
  const category = String(body?.category || 'Operasional').slice(0, 60);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate) || !dataUrl.startsWith('data:image/')) {
    return new Response(JSON.stringify({ error: 'Valid date and image dataUrl are required' }), { status: 400, headers: JSON_HEADERS });
  }

  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return new Response(JSON.stringify({ error: 'Invalid base64 image dataUrl' }), { status: 400, headers: JSON_HEADERS });
  }

  const contentType = match[1];
  const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
  const binaryStr = atob(match[2]);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  const limitBytes = getLimitBytes(env);
  if (bytes.byteLength > 4 * 1024 * 1024) {
    return new Response(JSON.stringify({ error: 'Single photo exceeds 4 MB limit' }), { status: 413, headers: JSON_HEADERS });
  }

  // Approximate current R2 photo usage before writing
  const listed = await env.PHOTOS_BUCKET.list({ prefix: 'photos/', limit: 1000 });
  const currentR2Bytes = listed.objects.reduce((acc, o) => acc + (o.size || 0), 0);
  if (currentR2Bytes + bytes.byteLength > limitBytes) {
    return new Response(
      JSON.stringify({
        error: 'STORAGE_FULL',
        message: 'Kapasitas foto cloud penuh. Hapus atau arsipkan foto lama.',
        usedBytes: currentR2Bytes,
        limitBytes,
      }),
      { status: 507, headers: JSON_HEADERS }
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + getRetentionDays(env) * 86400000).toISOString();
  const id = crypto.randomUUID();
  const key = `photos/${reportDate}/${id}.${ext}`;

  await env.PHOTOS_BUCKET.put(key, bytes, {
    httpMetadata: { contentType },
    customMetadata: {
      reportDate,
      category,
      createdAt: now.toISOString(),
      expiresAt,
    },
  });

  if (env?.DB) {
    try {
      await env.DB.prepare(
        `INSERT INTO photos_meta (id, report_date, r2_key, category, size_bytes, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(id, reportDate, key, category, bytes.byteLength, now.toISOString(), expiresAt).run();
    } catch {
      // Optional metadata mirror
    }
  }

  return new Response(
    JSON.stringify({ ok: true, id, key, sizeBytes: bytes.byteLength, expiresAt }),
    { headers: JSON_HEADERS }
  );
}

export async function onRequestDelete({ request, env }) {
  if (!isAuthorized(request, env)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: JSON_HEADERS });
  }
  if (!env?.PHOTOS_BUCKET) {
    return new Response(JSON.stringify({ error: 'R2 binding PHOTOS_BUCKET not configured' }), { status: 503, headers: JSON_HEADERS });
  }

  const url = new URL(request.url);
  const key = url.searchParams.get('key');
  if (!key || !key.startsWith('photos/')) {
    return new Response(JSON.stringify({ error: 'Valid photo key required' }), { status: 400, headers: JSON_HEADERS });
  }

  await env.PHOTOS_BUCKET.delete(key);
  if (env?.DB) {
    try {
      await env.DB.prepare('DELETE FROM photos_meta WHERE r2_key = ?').bind(key).run();
    } catch {
      // ignore if table absent
    }
  }
  return new Response(JSON.stringify({ ok: true, deletedKey: key }), { headers: JSON_HEADERS });
}
