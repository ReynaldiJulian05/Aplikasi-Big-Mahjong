/**
 * Cloudflare Pages Function: /api/storage-status
 * Returns aggregated D1/KV + R2 usage versus STORAGE_LIMIT_MB (default 500 MB)
 * so the frontend can display storage-full warnings (80% amber, 95% red).
 */

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

export async function onRequestGet({ env }) {
  const limitMb = Number(env?.STORAGE_LIMIT_MB || 500);
  const limitBytes = Math.max(10, Number.isFinite(limitMb) ? limitMb : 500) * 1024 * 1024;
  const retentionDays = Math.max(7, Number(env?.RETENTION_DAYS || 90));

  let reportBytes = 0;
  let photoBytes = 0;
  let recordCount = 0;
  let oldestDate = null;

  if (env?.DB) {
    try {
      const r = await env.DB.prepare(
        'SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS total, MIN(report_date) AS oldest FROM daily_reports'
      ).first();
      recordCount = Number(r?.cnt || 0);
      reportBytes = Number(r?.total || 0);
      oldestDate = r?.oldest || null;
    } catch {
      // Schema not yet applied
    }
  } else if (env?.REPORTS_KV) {
    const list = await env.REPORTS_KV.list({ prefix: 'report:' });
    recordCount = list.keys.length;
    for (const k of list.keys) {
      reportBytes += Number(k.metadata?.sizeBytes || 0);
      const d = k.name.replace('report:', '');
      if (!oldestDate || d < oldestDate) oldestDate = d;
    }
  }

  if (env?.PHOTOS_BUCKET) {
    try {
      const listed = await env.PHOTOS_BUCKET.list({ prefix: 'photos/', limit: 1000 });
      photoBytes = listed.objects.reduce((acc, o) => acc + Number(o.size || 0), 0);
    } catch {
      // Ignore temporary R2 read errors
    }
  }

  const usedBytes = reportBytes + photoBytes;
  const percent = Math.min(100, Math.round((usedBytes / limitBytes) * 100));
  const level = percent >= 95 ? 'critical' : percent >= 80 ? 'warning' : 'ok';

  return new Response(
    JSON.stringify({
      source: 'cloud',
      usedBytes,
      reportBytes,
      photoBytes,
      limitBytes,
      percent,
      level,
      recordCount,
      oldestDate,
      retentionDays,
      configured: Boolean(env?.DB || env?.REPORTS_KV || env?.PHOTOS_BUCKET),
    }),
    { headers: JSON_HEADERS }
  );
}
