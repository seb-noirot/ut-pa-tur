import { dateKey, solarEvents, hourly, recommend } from './forecast.js';
import { dailyTrend, weatherPeriods } from './weather-trend.js';
import { languages, translate } from './i18n.js';

const cities = {
  trondheim: { label:'Trondheim', lat:63.4305, lon:10.3951, zone:'Europe/Oslo' },
  oslo: { label:'Oslo', lat:59.9139, lon:10.7522, zone:'Europe/Oslo' },
  bergen: { label:'Bergen', lat:60.3913, lon:5.3221, zone:'Europe/Oslo' },
  tromso: { label:'Tromsø', lat:69.6492, lon:18.9553, zone:'Europe/Oslo' },
  stavanger: { label:'Stavanger', lat:58.9700, lon:5.7331, zone:'Europe/Oslo' }
};
const defaults = { name:'', duration:45, frequency:5, from:'08:00', to:'19:00', minTemp:0, rainWeight:2, preferDay:true };
const starterProfiles = [
  { ...defaults, id:'stroller', title:'stroller', icon:'♧' },
  { ...defaults, id:'short', title:'short', icon:'↗', duration:20, frequency:3 },
  { ...defaults, id:'long', title:'long', icon:'△', duration:90, frequency:1 }
];

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* browsing storage may be disabled */ }
}
const browserLang = navigator.language.slice(0, 2);
const initialLang = ['no','nn'].includes(browserLang) ? 'nb' : languages.includes(browserLang) ? browserLang : 'en';
const state = {
  lang: read('language', initialLang),
  place: read('place', 'trondheim'),
  gps: read('gps', null),
  profiles: read('profiles', starterProfiles),
  active: read('active', 'stroller'),
  walks: read('walks', []),
  day: 0, loading: true, forecast: null, saved: false
};

const $ = id => document.getElementById(id);
const t = key => translate(state.lang, key);
const locale = () => ({ fr:'fr-FR', en:'en-GB', nb:'nb-NO' })[state.lang];
const place = () => state.place === 'gps' && state.gps ? { ...state.gps, label:t('near') } : cities[state.place] || cities.trondheim;
const profile = () => state.profiles.find(item => item.id === state.active) || state.profiles[0];
const title = item => item.name || t(item.title);
const safe = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const number = value => new Intl.NumberFormat(locale(), { maximumFractionDigits:1 }).format(value);
const fmt = (time, options) => new Intl.DateTimeFormat(locale(), { timeZone:place().zone, ...options }).format(time);
const clock = time => fmt(time, { hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
const shiftDate = (key, days) => new Date(Date.parse(key + 'T12:00Z') + days * 86_400_000).toISOString().slice(0,10);
const currentKey = () => dateKey(Date.now(), place().zone);
const selectedKey = () => shiftDate(currentKey(), state.day);

function render() {
  document.documentElement.lang = state.lang;
  $('location').textContent = '⌖  ' + place().label;
  $('settings').setAttribute('aria-label', t('settings'));
  $('add').setAttribute('aria-label', t('add'));
  $('date').textContent = fmt(Date.parse(selectedKey() + 'T12:00Z'), { weekday:'long', day:'numeric', month:'long' });
  $('heading').textContent = t('heading');
  $('days').innerHTML = ['today','tomorrow','next'].map((key, index) =>
    `<button type="button" data-day="${index}" aria-pressed="${state.day === index}">${t(key)}</button>`).join('');
  $('profiles-title').textContent = t('profiles');
  $('profiles').innerHTML = state.profiles.map(item => `
    <div class="profile ${item.id === profile().id ? 'active' : ''}">
      <button type="button" class="choose" data-profile="${safe(item.id)}" aria-pressed="${item.id === profile().id}">
        <span class="profile-icon" aria-hidden="true">${item.icon}</span>
        <span><strong>${safe(title(item))}</strong><small>${item.duration} min</small></span>
      </button>
      <button type="button" class="plain edit" data-edit="${safe(item.id)}" aria-label="${t('edit')} · ${safe(title(item))}">⋯</button>
    </div>`).join('');
  $('source').textContent = t('weather');
  $('refresh').textContent = t('refresh');
  $('install').textContent = t('install');
  renderWeather();
  renderResults();
  renderWeek();
}

const weatherIcons = {
  clear:'☀︎', partlyCloudy:'⛅︎', cloudy:'☁︎', fog:'≋', rain:'☂︎', sleet:'☂︎', snow:'❄︎', unknownWeather:'—'
};

function weatherIcon(condition, night = false) {
  const nightIcon = { clear:'☾', partlyCloudy:'☾☁︎' };
  const glyph = (night && nightIcon[condition]) || weatherIcons[condition];
  return `<span class="weather-icon ${condition}" aria-hidden="true">${glyph}</span>`;
}
const degrees = value => number(Math.round(value)).replace('-', '−') + '°';

function renderWeather() {
  const periods = weatherPeriods(state.forecast);
  const now = Date.now();
  const today = currentKey();
  const zone = place().zone;
  const days = dailyTrend(periods, zone, today);
  const hours = periods.filter(point => point.hours && point.end > now && dateKey(point.start, zone) === today);
  const sourceTime = Date.parse(state.forecast?.properties?.meta?.updated_at);
  const stamp = Number.isFinite(sourceTime)
    ? `<p class="stamp">${t(state.saved ? 'saved' : 'updated')} · ${fmt(sourceTime, { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })}</p>` : '';
  const low = Math.min(...days.map(day => day.low));
  const span = Math.max(1, Math.max(...days.map(day => day.high)) - low);
  const status = t(state.loading ? 'loading' : 'unavailable');

  $('weather').innerHTML = `
    <div class="weather-today">
      <h2>${t('todayWeather')}</h2>
      ${hours.length ? `<ul class="hour-list" tabindex="0" aria-label="${t('todayWeather')}">${hours.map(({ start, end, hours, temperature, wind, condition, night }) => `
        <li>
          <time datetime="${new Date(start).toISOString()}">${clock(start)}${hours > 1 ? '–' + clock(end) : ''}</time>
          ${weatherIcon(condition, night)}
          <strong>${degrees(temperature)}</strong>
          <span class="hour-condition">${t(condition)}</span>
          ${Number.isFinite(wind) ? `<span class="weather-wind"><span class="sr">${t('wind')} </span>${number(wind)} m/s</span>` : ''}
        </li>`).join('')}</ul>` : `<p class="weather-status">${state.forecast ? t('noTodayHours') : status}</p>`}
    </div>
    <div class="weather-upcoming">
      <div class="weather-title"><h2>${t('weatherTrend')}</h2>${stamp}</div>
      ${days.length ? `<ul class="trend-list" tabindex="0" aria-label="${t('weatherTrend')}">${days.map(({key, condition, low: min, high: max}) => `
        <li class="${key === today ? 'current-day' : ''}">
          <time datetime="${key}">${key === today ? t('today') : fmt(Date.parse(key + 'T12:00Z'), { weekday:'short', day:'numeric' })}</time>
          ${weatherIcon(condition)}
          <span class="trend-condition">${t(condition)}</span>
          <div class="trend-temps" aria-label="${t('minMax')}">
            <span>${degrees(min)}</span>
            <span class="trend-track" aria-hidden="true"><i style="--left:${(min - low) / span * 100}%;--range:${(max - min) / span * 100}%"></i></span>
            <strong>${degrees(max)}</strong>
          </div>
        </li>`).join('')}</ul>` : `<p class="weather-status">${status}</p>`}
    </div>`;
}

function renderWeek() {
  const item = profile();
  const today = currentKey();
  const weekday = new Date(today + 'T12:00Z').getUTCDay();
  const monday = shiftDate(today, -((weekday + 6) % 7));
  const entries = state.walks.filter(walk => walk.profile === item.id && walk.date >= monday && walk.date <= today);
  $('week').innerHTML = `<h2>${t('week')}</h2>
    <div class="progress-label"><strong>${entries.length} <span>/ ${item.frequency}</span></strong><span>${t('done')}</span></div>
    <progress value="${entries.length}" max="${item.frequency}" aria-label="${t('week')}"></progress>
    <button type="button" class="secondary" data-log>＋ ${t('log')}</button>
    ${entries.length ? `<button class="plain undo" type="button" data-undo>${t('undo')}</button>` : ''}`;
}

function lightSummary(key) {
  const { sunrise, sunset } = solarEvents(key, place());
  return `<div class="light-strip"><strong>◐ &nbsp;${t('sunTimes')}</strong><div>${
    sunrise === null && sunset === null ? t('noSunTimes') : [
      sunrise === null ? '' : `${t('sunriseLabel')} <b>${clock(sunrise)}</b>`,
      sunset === null ? '' : `${t('sunsetLabel')} <b>${clock(sunset)}</b>`
    ].filter(Boolean).join(' <span aria-hidden="true">·</span> ')
  }</div></div>`;
}

function card(slot, primary) {
  const { temp, warmest, wind, snow, rain, light, sunny } = slot;
  const advice = [
    [temp <= 5, 'layers'], [rain, 'rainCover'], [snow, 'snowCover'], [wind >= 6, 'windCover'],
    [light.dark, 'lights'], [sunny && light.highest >= -0.833, 'shades']
  ].filter(([show]) => show).map(([, label]) => t(label));
  const low = Math.round(temp);
  const high = Math.round(warmest);
  return `<article class="slot ${primary ? 'hero' : 'alternate'}">
    <div class="slot-body">
      ${primary ? `<p class="best"><span>✦</span> ${t('best')}</p>` : ''}
      <div class="slot-top"><h${primary ? 2 : 3}>${clock(slot.start)}<span>–</span>${clock(slot.end)}</h${primary ? 2 : 3}><span class="light-badge">${light.label === 'day' ? '☀︎' : '◐'} &nbsp;${t(light.label)}</span></div>
      <div class="conditions">
        <span><b aria-hidden="true">◉</b> &nbsp;<span class="sr">${t('temperature')} </span>${low === high ? low : low + '–' + high} °C</span>
        <span>≋ &nbsp;<span class="sr">${t('wind')} </span>${number(wind)} m/s</span>
        <span>${snow ? '❄︎' : rain ? '☂︎' : '☁︎'} &nbsp;${t(snow ? 'snow' : rain ? 'rain' : 'dry')}${rain && snow ? ' / ' + t('rain') : ''}</span>
      </div>
      ${advice.length ? `<p class="advice"><strong>${t('prepare')}</strong> <span>${advice.join(' · ')}</span></p>` : ''}
    </div>
  </article>`;
}

function renderResults() {
  const key = selectedKey();
  const rows = hourly(state.forecast);
  const slots = recommend(rows, profile(), place(), key);
  $('results').innerHTML = (slots.length ? card(slots[0], true) :
    `<div class="empty panel"><p>${t(state.loading ? 'loading' : state.forecast ? 'noSlot' : 'unavailable')}</p>
      ${!state.loading ? `<button class="secondary" data-${state.forecast ? 'adjust' : 'reload'}>${t(state.forecast ? 'adjust' : 'refresh')}</button>` : ''}</div>`) +
    lightSummary(key) +
    (slots.length > 1 ? `<h2 class="other-title">${t('alternatives')}</h2>${slots.slice(1).map(slot => card(slot, false)).join('')}` : '');
}

let loadId = 0;
async function loadWeather() {
  const request = ++loadId;
  const { lat, lon } = place();
  const query = 'lat=' + lat.toFixed(3) + '&lon=' + lon.toFixed(3);
  const cached = read('last-forecast', null);
  state.forecast = cached?.query === query ? cached.data : null;
  state.saved = Boolean(state.forecast);
  state.loading = true;
  render();
  try {
    const response = await fetch('/api/weather?' + query, { signal:AbortSignal.timeout(12_000) });
    if (!response.ok) throw Error('Weather unavailable');
    const data = await response.json();
    if (!Array.isArray(data?.properties?.timeseries)) throw Error('Invalid forecast');
    if (request !== loadId) return;
    state.forecast = data;
    state.saved = false;
    write('last-forecast', { query, data });
  } catch { /* A forecast already saved for this location remains marked as saved. */ }
  if (request === loadId) {
    state.loading = false;
    renderWeather();
    renderResults();
  }
}

function showDialog(content) {
  $('dialog').innerHTML = content;
  if (!$('dialog').open) $('dialog').showModal();
}
const dialogHeading = key => `<div class="section-title"><h2>${t(key)}</h2><button class="round small" type="button" data-close aria-label="${t('close')}">×</button></div>`;

function settings() {
  showDialog(dialogHeading('settings') + `
    <label>${t('language')}<select id="language-select">${['Français','English','Norsk bokmål'].map((name, index) =>
      `<option value="${languages[index]}" ${state.lang === languages[index] ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
    <label>${t('location')}<select id="place-select">${Object.entries(cities).map(([id, city]) =>
      `<option value="${id}" ${state.place === id ? 'selected' : ''}>${city.label}</option>`).join('')}
      ${state.gps ? `<option value="gps" ${state.place === 'gps' ? 'selected' : ''}>${t('near')}</option>` : ''}
    </select></label><button type="button" class="secondary" data-gps>${t('gps')}</button><p id="gps-status" role="status"></p>`);
}

function profileForm(item) {
  const values = item || defaults;
  const field = (label, type, attributes, value) =>
    `<label>${t(label)}<input required name="${label}" type="${type}" ${attributes} value="${safe(value)}"></label>`;
  showDialog(dialogHeading(item ? 'edit' : 'add') + `
    <form id="profile-form" data-id="${safe(item?.id ?? '')}">
      ${field('name', 'text', 'maxlength="45"', item ? title(item) : '')}
      <div class="field-grid">
        ${field('duration','number','min="15" max="240" step="5"',values.duration)}
        ${field('frequency','number','min="1" max="35"',values.frequency)}
        ${field('from','time','',values.from)}${field('to','time','',values.to)}
        ${field('minTemp','number','min="-40" max="35"',values.minTemp)}
        <label>${t('avoidRain')}<select name="rainWeight">${[1,2,4].map((value, index) =>
          `<option value="${value}" ${values.rainWeight === value ? 'selected' : ''}>${t(['low','normal','high'][index])}</option>`).join('')}</select></label>
      </div>
      <label class="check"><input type="checkbox" name="preferDay" ${values.preferDay ? 'checked' : ''}>${t('preferDay')}</label>
      <div class="form-actions"><button class="primary" type="submit">${t('save')}</button>
      ${item && state.profiles.length > 1 ? '<button class="plain danger" type="button" data-delete>' + t('remove') + '</button>' : ''}</div>
    </form>`);
}

function selectPlace(id) {
  state.place = id;
  state.day = 0;
  write('place', id);
  loadWeather();
}
function saveProfiles() {
  write('profiles', state.profiles);
  write('active', state.active);
  $('dialog').close();
  render();
}
$('dialog').addEventListener('submit', event => {
  const form = event.target;
  if (form.id !== 'profile-form') return;
  event.preventDefault();
  const data = new FormData(form);
  const from = data.get('from'), to = data.get('to');
  if (from >= to) {
    form.elements.to.setCustomValidity(t('intervalError'));
    form.elements.to.reportValidity();
    return;
  }
  const id = form.dataset.id || crypto.randomUUID();
  const existing = state.profiles.find(item => item.id === id);
  const name = data.get('name').trim();
  if (!name) {
    form.elements.name.setCustomValidity(t('name'));
    form.elements.name.reportValidity();
    return;
  }
  const updated = {
    ...existing, id, name:existing && !existing.name && title(existing) === name ? '' : name,
    icon:existing?.icon || '↗', duration:+data.get('duration'), frequency:+data.get('frequency'),
    from, to, minTemp:+data.get('minTemp'), rainWeight:+data.get('rainWeight'), preferDay:data.has('preferDay')
  };
  state.profiles = existing ? state.profiles.map(item => item.id === id ? updated : item) : [...state.profiles, updated];
  state.active = id;
  saveProfiles();
});
$('dialog').addEventListener('input', event => {
  if (['from','to'].includes(event.target.name)) event.target.form.elements.to.setCustomValidity('');
  if (event.target.name === 'name') event.target.setCustomValidity('');
});
$('dialog').addEventListener('change', event => {
  if (event.target.id === 'language-select') {
    state.lang = event.target.value;
    write('language', state.lang);
    render();
    settings();
  }
  if (event.target.id === 'place-select') {
    selectPlace(event.target.value);
    $('dialog').close();
  }
});

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if ('day' in data) { state.day = +data.day; render(); }
  if ('profile' in data) { state.active = data.profile; write('active', state.active); render(); }
  if ('edit' in data) profileForm(state.profiles.find(item => item.id === data.edit));
  if ('adjust' in data) profileForm(profile());
  if ('close' in data) $('dialog').close();
  if ('delete' in data) {
    const id = $('profile-form').dataset.id;
    state.profiles = state.profiles.filter(item => item.id !== id);
    if (state.active === id) state.active = state.profiles[0].id;
    saveProfiles();
  }
  if ('log' in data || 'undo' in data) {
    const id = profile().id;
    const today = currentKey();
    const monday = shiftDate(today, -((new Date(today + 'T12:00Z').getUTCDay() + 6) % 7));
    if ('log' in data) state.walks.push({ profile:id, date:today });
    else {
      const index = state.walks.findLastIndex(walk => walk.profile === id && walk.date >= monday && walk.date <= today);
      if (index >= 0) state.walks.splice(index, 1);
    }
    write('walks', state.walks);
    renderWeek();
  }
  if ('gps' in data) {
    const output = $('gps-status');
    if (!navigator.geolocation) { output.textContent = t('gpsError'); return; }
    button.disabled = true;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      state.gps = { lat:+coords.latitude.toFixed(3), lon:+coords.longitude.toFixed(3), zone:Intl.DateTimeFormat().resolvedOptions().timeZone };
      write('gps', state.gps);
      selectPlace('gps');
      if (output.isConnected) $('dialog').close();
    }, () => {
      button.disabled = false;
      output.textContent = t('gpsError');
    }, { timeout:10_000, maximumAge:600_000 });
  }
  if (['location','settings'].includes(button.id)) settings();
  if (button.id === 'add') profileForm();
  if (button.id === 'refresh' || 'reload' in data) loadWeather();
});
let installPrompt;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  $('install').hidden = false;
});
$('install').addEventListener('click', async () => {
  if (installPrompt) await installPrompt.prompt();
  $('install').hidden = true;
  installPrompt = null;
});
window.addEventListener('online', loadWeather);
let hiddenAt = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (Date.now() - hiddenAt >= 15 * 60_000) loadWeather();
  else render();
});
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  if (hadController) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once:true });
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
loadWeather();
