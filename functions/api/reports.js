/**
 * Cloudflare Pages Function: /api/reports
 * Supports GET (list/single date) and POST (upsert daily report)
 * using Cloudflare D1 (env.DB) with automatic KV (env.REPORTS_KV) fallback.
 * Enforces a soft quota limit via env.STORAGE_LIMIT_MB (default 500 MB)
 * and returns HTTP 507 when storage is full.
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

async function getCurrentUsageBytes(env) {
  let usedBytes = 0;
  if (env?.DB) {
    try {
      const row = await env.DB.prepare(
        'SELECT COALESCE(SUM(size_bytes), 0) AS total FROM daily_reports'
      ).first();
      usedBytes += Number(row?.total || 0);
    } catch {
      // Table may not be migrated yet
    }
    try {
      const photoRow = await env.DB.prepare(
        'SELECT COALESCE(SUM(size_bytes), 0) AS total FROM photos_meta'
      ).first();
      usedBytes += Number(photoRow?.total || 0);
    } catch {
      // Optional table
    }
  } else if (env?.REPORTS_KV) {
    const list = await env.REPORTS_KV.list({ prefix: 'report:' });
    for (const key of list.keys) {
      usedBytes += Number(key.metadata?.sizeBytes || 0);
    }
  }
  return usedBytes;
}

export async function onRequestGet({ request, env }) {
  if (!isAuthorized(request, env)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: JSON_HEADERS });
  }

  const url = new URL(request.url);
  const dateParam = url.searchParams.get('date');

  if (env?.DB) {
    try {
      if (dateParam) {
        const row = await env.DB.prepare(
          'SELECT report_date, payload_json, created_at, updated_at, expires_at FROM daily_reports WHERE report_date = ?'
        ).bind(dateParam).first();
        if (!row) {
          return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: JSON_HEADERS });
        }
        return new Response(
          JSON.stringify({
            date: row.report_date,
            data: JSON.parse(row.payload_json),
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            expiresAt: row.expires_at,
          }),
          { headers: JSON_HEADERS }
        );
      }

      const { results } = await env.DB.prepare(
        'SELECT report_date, size_bytes, created_at, updated_at, expires_at FROM daily_reports ORDER BY report_date DESC LIMIT 180'
      ).all();
      return new Response(JSON.stringify({ dates: results || [] }), { headers: JSON_HEADERS });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: 'Database query failed', detail: String(err?.message || err) }),
        { status: 500, headers: JSON_HEADERS }
      );
    }
  }

  if (env?.REPORTS_KV) {
    if (dateParam) {
      const value = await env.REPORTS_KV.get(`report:${dateParam}`, 'json');
      if (!value) {
        return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: JSON_HEADERS });
      }
      return new Response(JSON.stringify({ date: dateParam, data: value }), { headers: JSON_HEADERS });
    }
    const list = await env.REPORTS_KV.list({ prefix: 'report:' });
    const dates = list.keys.map((k) => ({
      report_date: k.name.replace('report:', ''),
      size_bytes: k.metadata?.sizeBytes || 0,
      created_at: k.metadata?.createdAt || null,
      expires_at: k.metadata?.expiresAt || null,
    }));
    return new Response(JSON.stringify({ dates }), { headers: JSON_HEADERS });
  }

  return new Response(
    JSON.stringify({ error: 'No storage binding configured (DB or REPORTS_KV).' }),
    { status: 503, headers: JSON_HEADERS }
  );
}

export async function onRequestPost({ request, env }) {
  if (!isAuthorized(request, env)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: JSON_HEADERS });
  }

  let body;
  const contentType = request.headers.get('Content-Type') || '';
  try {
    if (contentType.includes('text/plain')) {
      const rawTxt = await request.text();
      const sMarker = '---BIGMAHJONG_JSON_START---';
      const eMarker = '---BIGMAHJONG_JSON_END---';
      const sIdx = rawTxt.indexOf(sMarker);
      const eIdx = rawTxt.indexOf(eMarker);
      if (sIdx < 0 || eIdx <= sIdx) {
        return new Response(JSON.stringify({ error: 'Invalid hybrid .txt archive format' }), { status: 400, headers: JSON_HEADERS });
      }
      body = JSON.parse(rawTxt.slice(sIdx + sMarker.length, eIdx).trim());
      body.txtContent = rawTxt;
    } else {
      body = await request.json();
    }
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON or hybrid .txt body' }), { status: 400, headers: JSON_HEADERS });
  }

  const reportDate = String(body?.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
    return new Response(JSON.stringify({ error: 'Field "date" must be YYYY-MM-DD' }), { status: 400, headers: JSON_HEADERS });
  }

  const payload = JSON.stringify(body);
  const payloadBytes = new TextEncoder().encode(payload).byteLength;
  const maxSingleReport = 5 * 1024 * 1024; // 5 MB safety guard per day
  if (payloadBytes > maxSingleReport) {
    return new Response(
      JSON.stringify({ error: 'Report payload exceeds 5 MB limit', sizeBytes: payloadBytes }),
      { status: 413, headers: JSON_HEADERS }
    );
  }

  const usedBytes = await getCurrentUsageBytes(env);
  const limitBytes = getLimitBytes(env);
  if (usedBytes + payloadBytes > limitBytes) {
    return new Response(
      JSON.stringify({
        error: 'STORAGE_FULL',
        message: 'Penyimpanan cloud sementara sudah penuh. Ekspor backup dan hapus data lama terlebih dahulu.',
        usedBytes,
        limitBytes,
        percent: Math.min(100, Math.round((usedBytes / limitBytes) * 100)),
      }),
      { status: 507, headers: JSON_HEADERS }
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + getRetentionDays(env) * 86400000).toISOString();
  const nowIso = now.toISOString();

  if (env?.DB) {
    await env.DB.prepare(
      `INSERT INTO daily_reports (report_date, payload_json, size_bytes, created_at, updated_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(report_date) DO UPDATE SET
         payload_json = excluded.payload_json,
         size_bytes = excluded.size_bytes,
         updated_at = excluded.updated_at,
         expires_at = excluded.expires_at`
    ).bind(reportDate, payload, payloadBytes, nowIso, nowIso, expiresAt).run();

    if (Array.isArray(body.auditLog) && body.auditLog.length > 0) {
      const latest = body.auditLog[body.auditLog.length - 1];
      if (latest?.id && latest?.reason) {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO audit_logs (id, report_date, actor, reason, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).bind(String(latest.id), reportDate, String(latest.actor || 'Owner'), String(latest.reason), String(latest.timestamp || nowIso)).run();
      }
    }

    return new Response(
      JSON.stringify({ ok: true, date: reportDate, sizeBytes: payloadBytes, expiresAt }),
      { headers: JSON_HEADERS }
    );
  }

  if (env?.REPORTS_KV) {
    const ttlSeconds = getRetentionDays(env) * 86400;
    await env.REPORTS_KV.put(`report:${reportDate}`, payload, {
      expirationTtl: ttlSeconds,
      metadata: { sizeBytes: payloadBytes, createdAt: nowIso, expiresAt },
    });
    return new Response(
      JSON.stringify({ ok: true, date: reportDate, sizeBytes: payloadBytes, expiresAt }),
      { headers: JSON_HEADERS }
    );
  }

  return new Response(
    JSON.stringify({ error: 'No storage binding configured (DB or REPORTS_KV).' }),
    { status: 503, headers: JSON_HEADERS }
  );
}

export async function onRequestDelete({ request, env }) {
  if (!isAuthorized(request, env)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: JSON_HEADERS });
  }
  const url = new URL(request.url);
  const olderThan = url.searchParams.get('olderThan');
  if (!olderThan || !/^\d{4}-\d{2}-\d{2}$/.test(olderThan)) {
    return new Response(JSON.stringify({ error: 'Query param "olderThan" (YYYY-MM-DD) is required' }), { status: 400, headers: JSON_HEADERS });
  }

  let deleted = 0;
  if (env?.DB) {
    const res = await env.DB.prepare('DELETE FROM daily_reports WHERE report_date < ?').bind(olderThan).run();
    deleted = Number(res?.meta?.changes || 0);
  } else if (env?.REPORTS_KV) {
    const list = await env.REPORTS_KV.list({ prefix: 'report:' });
    for (const key of list.keys) {
      const dateStr = key.name.replace('report:', '');
      if (dateStr < olderThan) {
        await env.REPORTS_KV.delete(key.name);
        deleted += 1;
      }
    }
  }
  return new Response(JSON.stringify({ ok: true, olderThan, deleted }), { headers: JSON_HEADERS });
}
