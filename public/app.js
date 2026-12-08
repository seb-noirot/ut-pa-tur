import { dateKey, solarEvents, hourly, recommend } from './forecast.js';
import { dailyTrend, weatherPeriods } from './weather-trend.js';
import { icon } from './icons.js';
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
  { ...defaults, id:'stroller', title:'stroller' },
  { ...defaults, id:'short', title:'short', duration:20, frequency:3 },
  { ...defaults, id:'long', title:'long', duration:90, frequency:1 }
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

const weatherIcons = {
  clear:'sun', partlyCloudy:'cloud-sun', cloudy:'cloud', fog:'cloud-fog',
  rain:'cloud-rain', sleet:'cloud-hail', snow:'cloud-snow', dry:'droplet-off', unknownWeather:'minus'
};
const lightIcons = {
  day:'sun', night:'moon', twilight:'sunset', sunset:'sunset', sunrise:'sunrise', twilightNight:'moon'
};
const profileIcons = { stroller:'baby', short:'footprints', long:'mountain' };
const profileIcon = item => icon(profileIcons[item.id] ?? 'footprints');
const degrees = value => number(Math.round(value) || 0).replace('-', '−') + '°';
const weatherIcon = (condition, night) => icon(
  (night && { clear:'moon', partlyCloudy:'cloud-moon' }[condition]) || weatherIcons[condition]
);
const glyph = (image, label, visible = false) =>
  `<span class="glyph" ${visible ? '' : `title="${safe(label)}"`}>${image}<span${visible ? '' : ' class="sr"'}>${safe(label)}</span></span>`;

function render() {
  document.documentElement.lang = state.lang;
  $('location').innerHTML = icon('map-pin') + safe(place().label);
  $('settings').setAttribute('aria-label', t('settings'));
  $('settings').innerHTML = icon('settings');
  $('heading').textContent = t('heading');
  const item = profile();
  $('profile-button').innerHTML = profileIcon(item) + `<span>${safe(title(item))}</span><b>${item.duration} min</b>` + icon('chevron-down');
  $('profile-button').setAttribute('aria-label', t('profiles') + ' · ' + title(item) + ' · ' + item.duration + ' min');
  $('source').textContent = t('weather');
  $('refresh').textContent = t('refresh');
  $('install').textContent = t('install');
  renderForecast();
}

function renderForecast() {
  const today = currentKey();
  const key = selectedKey();
  const zone = place().zone;
  const now = Date.now();
  const periods = weatherPeriods(state.forecast);
  const days = new Map(dailyTrend(periods, zone, today).map(day => [day.key, day]));
  const hours = periods.filter(point => point.hours && point.end > now && dateKey(point.start, zone) === key);
  const solar = solarEvents(key, place());
  const currentForecast = days.get(key);

  $('days').setAttribute('aria-label', t('weatherTrend'));
  $('days').innerHTML = Array.from({length:7}, (_, day) => {
    const date = shiftDate(today, day);
    const time = Date.parse(date + 'T12:00Z');
    const summary = days.get(date);
    const dateLabel = fmt(time, { weekday:'long', day:'numeric', month:'long' });
    const extra = summary ? [t(summary.condition), degrees(summary.high)].join(' · ') : '';
    return `<button type="button" data-day="${day}" aria-pressed="${state.day === day}" aria-label="${safe([dateLabel, extra].filter(Boolean).join(' · '))}">
      <span>${fmt(time, { weekday:'short' }).replace(/\.$/, '')}</span>
      <time datetime="${date}">${fmt(time, { day:'numeric' })}</time>
      ${weatherIcon(summary?.condition ?? 'unknownWeather')}
      <small>${summary ? degrees(summary.high) : '—'}</small>
    </button>`;
  }).join('');
  $('date').textContent = state.day < 2 ? t(state.day === 0 ? 'today' : 'tomorrow') :
    fmt(Date.parse(key + 'T12:00Z'), { weekday:'long', day:'numeric', month:'long' });
  $('sunset').innerHTML = solar.sunset === null ? '' :
    glyph(icon('sunset'), t('sunsetLabel')) + `<b>${clock(solar.sunset)}</b>`;
  renderResults(key, currentForecast, hours, now);
  renderWeather(hours, solar, currentForecast);
}

function profileManager() {
  const rows = state.profiles.map(item => `
    <div class="profile">
      <button type="button" class="choose" data-profile="${safe(item.id)}" aria-pressed="${item.id === profile().id}">
        ${profileIcon(item)}
        <span><strong>${safe(title(item))}</strong><small>${item.duration} min</small></span>
      </button>
      <button type="button" class="round edit" data-edit="${safe(item.id)}" aria-label="${safe(t('edit') + ' · ' + title(item))}">⋯</button>
    </div>`).join('');
  showDialog(dialogHeading('profiles') + rows +
    `<button class="secondary add" type="button" id="add">${icon('plus')}${t('add')}</button><section id="week"></section>`);
  renderWeek();
}

function renderWeek() {
  const item = profile();
  const today = currentKey();
  const weekday = new Date(today + 'T12:00Z').getUTCDay();
  const monday = shiftDate(today, -((weekday + 6) % 7));
  const entries = state.walks.filter(walk => walk.profile === item.id && walk.date >= monday && walk.date <= today);
  $('week').innerHTML = `<h3>${t('week')}</h3>
    <div class="progress-label"><strong>${entries.length} / ${item.frequency}</strong><span>${t('done')}</span></div>
    <progress value="${entries.length}" max="${item.frequency}" aria-label="${t('week')}"></progress>
    <button type="button" class="secondary" data-log>${icon('plus')}${t('log')}</button>
    ${entries.length ? `<button class="plain undo" type="button" data-undo>${t('undo')}</button>` : ''}`;
}

function renderWeather(hours, { sunrise, sunset }, summary) {
  const source = Date.parse(state.forecast?.properties?.meta?.updated_at);
  const hourlyOnly = hours.length > 0 && hours.every(period => period.hours === 1);
  $('weather-heading').innerHTML = icon('cloud-sun') + `<span>${t(hourlyOnly ? 'weatherHourly' : 'forecast')}</span>` + icon('chevron-down');
  const light = [
    [sunrise, 'sunriseLabel', 'sunrise'], [sunset, 'sunsetLabel', 'sunset']
  ].filter(([time]) => time !== null).map(([time, label, image]) => glyph(icon(image), t(label) + ' ' + clock(time), true));
  $('weather-detail').innerHTML = `
    ${summary ? `<p class="summary-temps">${glyph(icon('thermometer'), t('minMax'))} ${degrees(summary.low)} / ${degrees(summary.high)}</p>` : ''}
    ${hours.length ? `<ul class="weather-periods">${hours.map(({ start, end, hours, temperature, wind, condition, night }) => `<li>
      <time datetime="${new Date(start).toISOString()}">${clock(start)}${hours > 1 ? '–' + clock(end) : ''}</time>
      ${glyph(weatherIcon(condition, night), t(condition))}
      <b>${degrees(temperature)}</b>
      ${Number.isFinite(wind) ? glyph(icon('wind'), number(wind) + ' m/s', true) : ''}
    </li>`).join('')}</ul>` : `<p class="muted">${t(state.loading ? 'loading' : state.forecast ? 'noTodayHours' : 'unavailable')}</p>`}
    <p class="weather-light">${light.length ? light.join('') : t('noSunTimes')}</p>
    ${Number.isFinite(source) ? `<p class="stamp">${t(state.saved ? 'saved' : 'updated')} · ${fmt(source, { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })}</p>` : ''}`;
}

function card(slot, index, total) {
  const { temp, warmest, wind, snow, rain, light, sunny } = slot;
  const advice = [
    [light.dark, 'flashlight', 'lamp'], [light.dark, 'triangle-alert', 'reflectors'],
    [temp <= 5, 'shirt', 'layers'], [rain, 'umbrella', 'rainCover'], [snow, 'snowflake', 'snowCover'],
    [wind >= 6, 'wind', 'windCover'], [sunny && light.highest >= -0.833, 'glasses', 'shades']
  ].filter(([show]) => show);
  const low = Math.round(temp) || 0;
  const high = Math.round(warmest) || 0;
  const temperature = (low === high ? number(low) : number(low) + '–' + number(high)) + ' °C';
  const condition = rain && snow ? 'sleet' : snow ? 'snow' : rain ? 'rain' : 'dry';
  const transition = ['sunset','sunrise','twilightNight'].includes(light.label);
  return `<article class="slot" ${index > 0 ? 'aria-hidden="true"' : ''}>
    <div class="slot-meta"><span>${index === 0 ? icon('star') + t('recommended') : ''}</span><span>${index + 1} / ${total}</span></div>
    <h3>${clock(slot.start)}–${clock(slot.end)}</h3>
    <div class="conditions">
      ${glyph(icon('thermometer'), temperature, true)}
      ${glyph(weatherIcon(condition), t(condition))}
      ${glyph(icon(lightIcons[light.label]), t(light.label), transition)}
      ${wind >= 6 ? glyph(icon('wind'), number(wind) + ' m/s', true) : ''}
    </div>
    ${advice.length ? `<ul class="gear" aria-label="${t('prepare')}">${advice.map(([, image, label]) =>
      `<li>${glyph(icon(image), t(label))}</li>`).join('')}</ul>` : ''}
  </article>`;
}

function renderResults(key, summary, hours, now) {
  const rows = hourly(state.forecast);
  const slots = recommend(rows, profile(), place(), key, now);
  if (slots.length) {
    const timeLabel = slot => clock(slot.start) + '–' + clock(slot.end);
    const control = (index, label, image, disabled) =>
      `<button type="button" class="round" data-slide="${index}" aria-label="${t(label)}" ${disabled ? 'disabled' : ''}>${icon(image)}</button>`;
    $('results').innerHTML = `<div class="slots" id="slots" aria-label="${t('alternatives')}">${slots.map((slot, index) => card(slot, index, slots.length)).join('')}</div>
      ${slots.length < 2 ? '' : `<div class="slot-switch">
        ${control(-1, 'previousSlot', 'chevron-left', true)}
        <div class="dots">${slots.map((slot, index) => `<button type="button" data-slot="${index}" aria-label="${timeLabel(slot)}" aria-pressed="${index === 0}"></button>`).join('')}</div>
        ${control(1, 'nextSlot', 'chevron-right', false)}
      </div>`}`;
    $('slots').addEventListener('scroll', syncCarousel, { passive:true });
    return;
  }
  const coarse = summary && hours.some(period => period.hours > 1) && !hours.some(period => period.hours === 1);
  const message = state.loading && !state.forecast ? 'loading' : coarse ? 'slotsLater' : state.forecast ? 'noSlot' : 'unavailable';
  $('results').innerHTML = `<div class="slot slot-empty" role="status"><p>${t(message)}</p>
    ${coarse ? `<div class="conditions">${glyph(icon('thermometer'), degrees(summary.low) + ' / ' + degrees(summary.high), true)}${glyph(weatherIcon(summary.condition), t(summary.condition))}</div>` : ''}
    ${message === 'noSlot' ? `<button type="button" class="secondary" data-adjust>${t('adjust')}</button>` : ''}
    ${message === 'unavailable' ? `<button type="button" class="secondary" data-reload>${t('refresh')}</button>` : ''}
  </div>`;
}

function slotIndex(rail) {
  return Math.max(0, Math.min(rail.children.length - 1, Math.round(rail.scrollLeft / rail.clientWidth) || 0));
}

function syncCarousel() {
  const rail = $('slots');
  if (!rail?.clientWidth || rail.children.length < 2) return;
  const index = slotIndex(rail);
  [...rail.children].forEach((slide, i) => slide.setAttribute('aria-hidden', String(i !== index)));
  $('results').querySelectorAll('[data-slot]').forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  $('results').querySelector('[data-slide="-1"]').disabled = index === 0;
  $('results').querySelector('[data-slide="1"]').disabled = index === rail.children.length - 1;
}

function scrollSlot(data) {
  const rail = $('slots');
  const index = 'slot' in data ? +data.slot : slotIndex(rail) + +data.slide;
  rail.scrollTo({ left:index * rail.clientWidth, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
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
    renderForecast();
  }
}

function showDialog(content) {
  $('dialog').innerHTML = content;
  if (!$('dialog').open) $('dialog').showModal();
}
const dialogHeading = key => `<div class="section-title"><h2>${t(key)}</h2><button class="round small" type="button" data-close aria-label="${t('close')}">${icon('x')}</button></div>`;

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
    duration:+data.get('duration'), frequency:+data.get('frequency'),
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
  if ('day' in data) {
    state.day = +data.day;
    renderForecast();
    $('days').querySelector(`[data-day="${state.day}"]`).focus({preventScroll:true});
  }
  if ('slot' in data || 'slide' in data) scrollSlot(data);
  if ('profile' in data) {
    state.active = data.profile;
    write('active', state.active);
    $('dialog').close();
    render();
    $('profile-button').focus({preventScroll:true});
  }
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
  if (button.id === 'profile-button') profileManager();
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
