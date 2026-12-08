import { dateKey } from './forecast.js';

const HOUR = 3_600_000;
const wet = new Set(['rain', 'sleet', 'snow']);

export function conditionFor(symbol = '', amount = 0) {
  if (symbol.includes('sleet')) return 'sleet';
  if (symbol.includes('snow')) return 'snow';
  if (symbol.includes('rain') || amount > 0) return 'rain';
  if (symbol.includes('fog')) return 'fog';
  if (symbol.includes('partlycloudy')) return 'partlyCloudy';
  if (symbol.includes('cloudy')) return 'cloudy';
  if (symbol.includes('fair') || symbol.includes('clearsky')) return 'clear';
  return 'unknownWeather';
}

export function weatherPeriods(data) {
  const rows = data?.properties?.timeseries ?? [];
  return rows.flatMap(({ time, data }, index) => {
    const start = Date.parse(time);
    const temperature = data.instant?.details?.air_temperature;
    if (!Number.isFinite(start) || !Number.isFinite(temperature)) return [];
    const next = Date.parse(rows[index + 1]?.time);
    const hours = data.next_1_hours ? 1 : data.next_6_hours && (!Number.isFinite(next) || next - start >= 6 * HOUR) ? 6 : 0;
    const period = hours ? data['next_' + hours + '_hours'] : undefined;
    const symbol = period?.summary?.symbol_code;
    return [{
      start, end: start + hours * HOUR, hours, temperature,
      wind: data.instant?.details?.wind_speed,
      condition: conditionFor(symbol, period?.details?.precipitation_amount),
      night: symbol?.endsWith('_night') ?? false
    }];
  });
}

export function dailyTrend(periods, timeZone, today) {
  const days = new Map();
  for (const point of periods) {
    const key = dateKey(point.start, timeZone);
    if (key < today) continue;
    const summary = days.get(key) ?? { key, low: Infinity, high: -Infinity, conditions: new Map() };
    summary.low = Math.min(summary.low, point.temperature);
    summary.high = Math.max(summary.high, point.temperature);
    days.set(key, summary);

    // Daily conditions follow the forecast period's start date in the selected zone.
    // A six-hour block can cross midnight, so it cannot locate precipitation within it.
    if (point.hours && point.condition !== 'unknownWeather') {
      summary.conditions.set(point.condition, (summary.conditions.get(point.condition) ?? 0) + point.hours);
    }
  }
  return [...days.values()].slice(0, 7).map(({ conditions, ...day }) => {
    const ranked = [...conditions].sort((a, b) => b[1] - a[1]);
    const rain = conditions.has('rain');
    const snow = conditions.has('snow');
    const condition = conditions.has('sleet') || (rain && snow)
      ? 'sleet'
      : (ranked.find(([kind]) => wet.has(kind)) ?? ranked[0])?.[0] ?? 'unknownWeather';
    return { ...day, condition };
  });
}
