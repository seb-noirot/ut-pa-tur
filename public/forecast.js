const MIN = 60_000;
const HOUR = 60 * MIN;
const rad = Math.PI / 180;
const sun = -0.833;
const twilight = -6;

export function solarAltitude(time, lat, lon) {
  const days = time / 86_400_000 - 10957.5;
  const meanLongitude = (280.46 + 0.9856474 * days) * rad;
  const anomaly = (357.528 + 0.9856003 * days) * rad;
  const longitude = meanLongitude + (1.915 * Math.sin(anomaly) + 0.020 * Math.sin(2 * anomaly)) * rad;
  const obliquity = (23.439 - 0.0000004 * days) * rad;
  const ascension = Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude));
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude));
  const hourAngle = (280.46061837 + 360.98564736629 * days + lon) * rad - ascension;
  const latitude = lat * rad;
  return Math.asin(Math.sin(latitude) * Math.sin(declination) +
    Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle)) / rad;
}

export function daylight(start, end, { lat, lon }) {
  const phases = new Set();
  let highest = -90;
  for (let time = start; ; time = Math.min(time + 5 * MIN, end)) {
    const altitude = solarAltitude(time, lat, lon);
    highest = Math.max(highest, altitude);
    phases.add(altitude >= sun ? 'day' : altitude >= twilight ? 'twilight' : 'night');
    if (time === end) break;
  }
  const labels = [...phases];
  return {
    label: labels.length === 1 ? labels[0] : labels[0] === 'day' ? 'sunset' : labels.at(-1) === 'day' ? 'sunrise' : 'twilightNight',
    dark: phases.has('night') || phases.has('twilight'),
    highest
  };
}

export function dateKey(time, zone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit' }).format(time);
}

export function solarEvents(key, location) {
  const { lat, lon, zone } = location;
  const mid = Date.parse(key + 'T12:00:00Z');
  let previous = solarAltitude(mid - 27 * HOUR, lat, lon);
  let sunrise = null, sunset = null;
  for (let time = mid - 27 * HOUR + MIN; time <= mid + 27 * HOUR; time += MIN) {
    const current = solarAltitude(time, lat, lon);
    if ((previous >= sun) !== (current >= sun) && dateKey(time, zone) === key) {
      if (current >= sun) sunrise = time;
      else sunset = time;
    }
    previous = current;
  }
  return { sunrise, sunset };
}

export function hourly(data) {
  return (data?.properties?.timeseries || []).flatMap(({ time, data }) => {
    const point = data.instant?.details;
    const period = data.next_1_hours;
    if (![point?.air_temperature, point?.wind_speed, period?.details?.precipitation_amount].every(Number.isFinite)) return [];
    return [{
      time: Date.parse(time), temp: point.air_temperature, wind: point.wind_speed,
      cloud: point.cloud_area_fraction ?? 100, mm: period.details.precipitation_amount,
      symbol: period.summary?.symbol_code || ''
    }];
  });
}

export function recommend(hours, profile, location, key, now = Date.now()) {
  if (!hours.length) return [];
  const index = new Map(hours.map(hour => [hour.time, hour]));
  const candidates = [];
  const latest = hours.at(-1).time + HOUR;
  const first = Math.ceil(Math.max(now, hours[0].time) / (15 * MIN)) * 15 * MIN;
  const localClock = new Intl.DateTimeFormat('en-GB', { timeZone: location.zone, hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: location.zone, year:'numeric', month:'2-digit', day:'2-digit' });
  for (let start = first; start < latest; start += 15 * MIN) {
    if (localDate.format(start) !== key) continue;
    const end = start + profile.duration * MIN;
    if (end > latest || localDate.format(end - 1) !== key ||
        localClock.format(start) < profile.from || localClock.format(end) > profile.to) continue;
    const slices = [];
    for (let time = Math.floor(start / HOUR) * HOUR; time < end; time += HOUR) {
      const point = index.get(time);
      if (point) slices.push(point);
      else break;
    }
    if (slices.length !== Math.ceil(end / HOUR) - Math.floor(start / HOUR)) continue;
    const light = daylight(start, end, location);
    const temp = Math.min(...slices.map(p => p.temp));
    const warmest = Math.max(...slices.map(p => p.temp));
    const wind = Math.max(...slices.map(p => p.wind));
    const mm = Math.max(...slices.map(p => p.mm));
    const snow = slices.some(p => /snow|sleet/.test(p.symbol));
    const rain = slices.some(p => /rain|sleet/.test(p.symbol)) || (mm > 0 && !snow);
    const sunny = slices.some(p => /clearsky|fair|partlycloudy/.test(p.symbol) && p.cloud <= 55);
    const score = mm * profile.rainWeight * 4 + (rain || snow ? profile.rainWeight : 0) +
      Math.max(0, wind - 2) * 0.8 + Math.max(0, profile.minTemp - temp) * 2 +
      (profile.preferDay && light.dark ? light.label === 'night' ? 16 : 8 : 0);
    candidates.push({ start, end, light, temp, warmest, wind, mm, snow, rain, sunny, score });
  }
  const selected = [];
  for (const candidate of candidates.sort((a, b) => a.score - b.score || a.start - b.start)) {
    if (selected.every(other => candidate.end <= other.start || candidate.start >= other.end)) selected.push(candidate);
    if (selected.length === 3) break;
  }
  return selected;
}
