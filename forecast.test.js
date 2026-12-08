import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, daylight, hourly, recommend, solarEvents } from './public/forecast.js';

const trondheim = { lat:63.4305, lon:10.3951, zone:'Europe/Oslo' };
const key = '2026-12-08';
const day = Date.parse(key);
const hour = 3_600_000;

test('winter solar events classify noon, dusk and night in Trondheim', () => {
  const { sunrise, sunset } = solarEvents(key, trondheim);
  assert.equal(dateKey(sunrise, trondheim.zone), key);
  assert.ok((sunrise - day) / hour > 8 && (sunrise - day) / hour < 10);
  assert.ok((sunset - day) / hour > 12 && (sunset - day) / hour < 15);
  assert.equal(daylight(day + 11 * hour, day + 12 * hour, trondheim).label, 'day');
  assert.equal(daylight(sunset - 20 * 60_000, sunset + 20 * 60_000, trondheim).label, 'sunset');
  assert.equal(daylight(day + 18 * hour, day + 19 * hour, trondheim).label, 'night');
});

test('polar night can include twilight even with no solar events', () => {
  const tromso = { ...trondheim, lat:69.6492, lon:18.9553 };
  assert.deepEqual(solarEvents(key, tromso), { sunrise:null, sunset:null });
  assert.equal(daylight(day + 10 * hour, day + 11 * hour, tromso).label, 'twilight');
});

const profile = { duration:90, from:'08:00', to:'19:00', minTemp:0, preferDay:true, rainWeight:4 };
const hours = Array.from({ length:14 }, (_, i) => ({ time:day + (i + 6) * hour, temp:2, wind:2, mm:i < 4 ? 3 : 0, cloud:40, symbol:'partlycloudy_day' }));

test('preferred windows are future, disjoint, and cover the whole duration', () => {
  const result = recommend(hours, profile, trondheim, key, day + 8 * hour);
  assert.equal(result.length, 3);
  assert.equal(result[0].mm, 0);
  assert.ok(result.every(s => s.start >= day + 8 * hour && s.end - s.start === 90 * 60_000));
  const sorted = [...result].sort((a,b) => a.start - b.start);
  assert.ok(sorted.every((x, i) => !i || x.start >= sorted[i-1].end));
});
test('missing hourly coverage is excluded', () => {
  assert.deepEqual(recommend([hours[0], hours[2]], profile, trondheim, key, day), []);
  assert.deepEqual(hourly({ properties:{ timeseries:[{ time:new Date(day).toISOString(), data:{ instant:{ details:{ air_temperature:0, wind_speed:0 } } } }] } }), []);
});

test('weather trends switch to six-hour periods and never reuse overlapping aggregates', async () => {
  const { dailyTrend, weatherPeriods } = await import('./public/weather-trend.js');
  const point = (start, temperature, hr, symbol) => ({
    time: new Date(start).toISOString(),
    data: {
      instant:{ details:{ air_temperature:temperature, wind_speed:3 } },
      ...(hr ? { ['next_' + hr + '_hours']:{ summary:{ symbol_code:symbol } } } : {})
    }
  });
  const timeseries = [
    point(day + 21 * hour, 2, 1, 'clearsky_night'),
    point(day + 22 * hour, 1, 6, 'rain'),
    point(day + 23 * hour, 0, 1, 'snow'),
    point(day + 24 * hour, -2, 6, 'rain'),
    point(day + 30 * hour, -3, 6, 'snow'),
    point(day + 36 * hour, -1, 0)
  ];
  const periods = weatherPeriods({ properties:{ timeseries } });
  assert.deepEqual(periods.map(row => row.hours), [1, 0, 1, 6, 6, 0]);
  assert.deepEqual(dailyTrend(periods, trondheim.zone, key), [
    { key, low:1, high:2, condition:'clear' },
    { key:'2026-12-09', low:-3, high:0, condition:'sleet' }
  ]);
});
