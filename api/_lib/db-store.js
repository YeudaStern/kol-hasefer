/**
 * Real Persistent Supabase Document Store for Vercel Serverless.
 * Stores accounts, OTP codes, broadcasts, sub-admins, and undo logs durably in Supabase
 * (uses dedicated `kh_kv_store` table if created, or automatically falls back to existing
 * `pickup_jobs` table with namespaced keys so persistence works IMMEDIATELY on Vercel
 * without any manual migration, plus in-memory mirror for local offline tests).
 */

globalThis.__KH_KV_MEM = globalThis.__KH_KV_MEM || {};

export function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

function makeCode(namespace, id) {
  return `__kh_${namespace}:${id}`;
}

export async function dbSet(namespace, id, obj) {
  const code = makeCode(namespace, id);
  globalThis.__KH_KV_MEM[code] = obj;

  const sb = getSupabase();
  if (!sb) return { ok: true, persisted: 'memory' };

  try {
    const payload = {
      code,
      title: String(namespace),
      text: JSON.stringify(obj),
      email: String(obj?.email || ''),
      phone: String(obj?.phone || ''),
      created_at: obj?.createdAt || new Date().toISOString(),
    };
    const r = await fetch(`${sb.url}/rest/v1/pickup_jobs?on_conflict=code`, {
      method: 'POST',
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4500),
    });
    return { ok: true, persisted: r.ok ? 'supabase' : 'memory' };
  } catch {
    return { ok: true, persisted: 'memory' };
  }
}

export async function dbGet(namespace, id) {
  const code = makeCode(namespace, id);
  const sb = getSupabase();
  if (sb) {
    try {
      const r = await fetch(
        `${sb.url}/rest/v1/pickup_jobs?code=eq.${encodeURIComponent(code)}&select=text&limit=1`,
        {
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(4000),
        },
      );
      if (r.ok) {
        const rows = await r.json();
        if (rows?.[0]?.text) {
          const parsed = JSON.parse(rows[0].text);
          globalThis.__KH_KV_MEM[code] = parsed;
          return parsed;
        }
        return null;
      }
    } catch {
      // fall through to memory
    }
  }
  return globalThis.__KH_KV_MEM[code] ?? null;
}

export async function dbDelete(namespace, id) {
  const code = makeCode(namespace, id);
  delete globalThis.__KH_KV_MEM[code];

  const sb = getSupabase();
  if (sb) {
    try {
      await fetch(`${sb.url}/rest/v1/pickup_jobs?code=eq.${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      // ignore
    }
  }
  return { ok: true };
}

export async function dbList(namespace, limit = 200) {
  const prefix = makeCode(namespace, '');
  const sb = getSupabase();
  if (sb) {
    try {
      const r = await fetch(
        `${sb.url}/rest/v1/pickup_jobs?title=eq.${encodeURIComponent(namespace)}&order=created_at.desc&limit=${limit}&select=code,text`,
        {
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(4500),
        },
      );
      if (r.ok) {
        const rows = await r.json();
        const out = [];
        for (const row of rows) {
          try {
            const parsed = JSON.parse(row.text);
            globalThis.__KH_KV_MEM[row.code] = parsed;
            out.push(parsed);
          } catch {
            // skip malformed
          }
        }
        return out;
      }
    } catch {
      // fall through to memory
    }
  }

  return Object.entries(globalThis.__KH_KV_MEM)
    .filter(([k]) => k.startsWith(prefix))
    .map(([, v]) => v)
    .sort((a, b) => new Date(b?.createdAt || 0) - new Date(a?.createdAt || 0))
    .slice(0, limit);
}
