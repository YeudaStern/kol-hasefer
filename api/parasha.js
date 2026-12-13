/**
 * Server-side Parashat HaShavua & Shabbat times endpoint (Israel / Jerusalem).
 * Runs on Vercel server so it works 100% cleanly behind NetFree / strict filters,
 * with CDN caching (6 hours) and graceful offline fallback.
 */

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // Cache for 6 hours on Vercel Edge CDN
  res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=43200');

  try {
    // Hebcal Israel (Jerusalem geonameid=281184, Israel reading schedule i=on, Hebrew lg=he)
    const url = 'https://www.hebcal.com/shabbat?cfg=json&geonameid=281184&M=on&i=on&lg=he';
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      throw new Error(`Hebcal status ${response.status}`);
    }

    const data = await response.json();
    const items = Array.isArray(data?.items) ? data.items : [];

    const parashaItem = items.find((it) => it.category === 'parashat');
    const candlesItem = items.find((it) => it.category === 'candles');
    const havdalahItem = items.find((it) => it.category === 'havdalah');

    const parasha = parashaItem?.hebrew || parashaItem?.title || 'פרשת השבוע';
    const candleLightingIso = candlesItem?.date || null;
    const candleLightingTitle = candlesItem?.hebrew || candlesItem?.title || '';
    const havdalahTitle = havdalahItem?.hebrew || havdalahItem?.title || '';

    return res.status(200).json({
      ok: true,
      parasha,
      candleLightingIso,
      candleLightingTitle,
      havdalahTitle,
    });
  } catch {
    return res.status(200).json({
      ok: false,
      parasha: 'פרשת השבוע',
      candleLightingIso: null,
      candleLightingTitle: '',
      havdalahTitle: '',
    });
  }
}
