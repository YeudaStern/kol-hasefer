/**
 * Server-side Parashat HaShavua & Shabbat times endpoint for 4 major Israeli cities.
 * Runs on Vercel server (100% NetFree-safe) with 6-hour Edge CDN caching and graceful fallback.
 */

const CITIES = [
  { id: 'jerusalem', name: 'ירושלים', geonameid: 281184 },
  { id: 'telaviv', name: 'בני ברק / ת"א', geonameid: 293397 },
  { id: 'haifa', name: 'חיפה', geonameid: 294801 },
  { id: 'beersheva', name: 'באר שבע', geonameid: 295530 },
];

function extractTimeHHMM(isoStr) {
  if (!isoStr) return '';
  const match = String(isoStr).match(/T(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

async function fetchCityShabbat(city) {
  const url = `https://www.hebcal.com/shabbat?cfg=json&geonameid=${city.geonameid}&M=on&i=on&lg=he`;
  const resp = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5500),
  });
  if (!resp.ok) throw new Error(`Hebcal ${city.id} ${resp.status}`);
  const data = await resp.json();
  const items = Array.isArray(data?.items) ? data.items : [];

  const parashaItem = items.find((it) => it.category === 'parashat');
  const candlesItem = items.find((it) => it.category === 'candles');
  const havdalahItem = items.find((it) => it.category === 'havdalah');

  return {
    id: city.id,
    name: city.name,
    parasha: parashaItem?.hebrew || parashaItem?.title || '',
    candleLightingIso: candlesItem?.date || null,
    candles: extractTimeHHMM(candlesItem?.date),
    havdalah: extractTimeHHMM(havdalahItem?.date),
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=43200');

  try {
    const settled = await Promise.allSettled(CITIES.map(fetchCityShabbat));
    const cities = [];
    let parasha = 'פרשת השבוע';
    let candleLightingIso = null;

    for (let i = 0; i < settled.length; i++) {
      const r = settled[i];
      if (r.status === 'fulfilled') {
        cities.push({
          id: r.value.id,
          name: r.value.name,
          candles: r.value.candles,
          havdalah: r.value.havdalah,
        });
        if (r.value.parasha && parasha === 'פרשת השבוע') {
          parasha = r.value.parasha;
        }
        if (r.value.id === 'jerusalem' && r.value.candleLightingIso) {
          candleLightingIso = r.value.candleLightingIso;
        }
      }
    }

    return res.status(200).json({
      ok: cities.length > 0,
      parasha,
      candleLightingIso,
      cities,
    });
  } catch {
    return res.status(200).json({
      ok: false,
      parasha: 'פרשת השבוע',
      candleLightingIso: null,
      cities: [],
    });
  }
}
