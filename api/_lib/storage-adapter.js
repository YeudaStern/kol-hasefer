/**
 * Optional Supabase Storage & Usage Audit Adapter.
 * Uses native fetch (zero external dependencies).
 * When SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY are set, logs usage for heavy-user billing/analytics.
 * When not configured, degrades silently so the app works immediately out of the box.
 */

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

export async function logUsageEvent({ clientId, ip, taskType, modelUsed, inputBytes = 0, status = 'ok' }) {
  const cfg = getSupabaseConfig();
  if (!cfg) return { logged: false, reason: 'not_configured' };

  try {
    const res = await fetch(`${cfg.url}/rest/v1/usage_logs`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        client_id: String(clientId || 'anonymous').slice(0, 80),
        ip_hash: String(ip || '').slice(0, 64),
        task_type: String(taskType || 'unknown').slice(0, 40),
        model_used: String(modelUsed || 'unknown').slice(0, 60),
        input_bytes: Number(inputBytes) || 0,
        status,
        created_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    });
    return { logged: res.ok };
  } catch {
    return { logged: false, reason: 'network_error' };
  }
}

export async function saveKosherRecordingRecord({ phone, email, transcript, audioUrl }) {
  const cfg = getSupabaseConfig();
  if (!cfg) return { saved: false, reason: 'not_configured' };

  try {
    const res = await fetch(`${cfg.url}/rest/v1/kosher_recordings`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        phone: String(phone || '').slice(0, 30),
        email: String(email || '').slice(0, 120),
        transcript: String(transcript || ''),
        audio_url: String(audioUrl || '').slice(0, 500),
        created_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    });
    return { saved: res.ok };
  } catch {
    return { saved: false, reason: 'network_error' };
  }
}
