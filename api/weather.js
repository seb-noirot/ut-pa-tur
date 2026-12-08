const cache = new Map();
const pending = new Map();

async function forecast(key, query) {
  const previous = cache.get(key);
  if (previous && previous.until > Date.now()) return previous;
  const headers = {
    'User-Agent': 'UtPaTur/1.0 https://github.com/seb-noirot/ut-pa-tur',
    Accept: 'application/json'
  };
  if (previous?.modified) headers['If-Modified-Since'] = previous.modified;
  const response = await fetch('https://api.met.no/weatherapi/locationforecast/2.0/compact?' + query, {
    headers, signal: AbortSignal.timeout(8500)
  });
  if (response.status !== 304 && !response.ok) throw new Error('MET ' + response.status);
  const until = Date.parse(response.headers.get('expires')) || Date.now() + 60_000;
  const modified = response.headers.get('last-modified') || previous?.modified;
  const data = response.status === 304 ? previous.data : await response.json();
  const entry = { until, modified, data };
  if (cache.size >= 100 && !cache.has(key)) cache.delete(cache.keys().next().value);
  cache.set(key, entry);
  return entry;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { searchParams } = new URL(req.url, 'http://localhost');
  const lat = searchParams.get('lat');
  const lon = searchParams.get('lon');
  if (!lat?.trim() || !lon?.trim() || !Number.isFinite(+lat) || !Number.isFinite(+lon) || Math.abs(+lat) > 90 || Math.abs(+lon) > 180) {
    return res.status(400).json({ error: 'Invalid coordinates' });
  }
  const query = new URLSearchParams({ lat: (+lat).toFixed(3), lon: (+lon).toFixed(3) });
  const key = query.toString();
  if (!pending.has(key)) pending.set(key, forecast(key, query).finally(() => pending.delete(key)));
  try {
    const { until, data } = await pending.get(key);
    res.setHeader('Cache-Control', 'public, max-age=' + Math.max(0, Math.floor((until - Date.now()) / 1000)));
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: 'Forecast unavailable' });
  }
}
