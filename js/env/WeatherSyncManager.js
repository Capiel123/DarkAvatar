/**
 * DarkAvatar V3.2 — Sincronização de horário local e clima real (Open-Meteo + IP/GPS fallback).
 * Não bloqueante, com cache local de 20 minutos e zero erros caso offline ou bloqueado.
 */
const MODE_STORAGE_KEY = 'darkavatar_climate_mode';
const CACHE_STORAGE_KEY = 'darkavatar_weather_cache_v1';
const CACHE_TTL_MS = 20 * 60 * 1000;
const CLOCK_TICK_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const CLOUDY_CODES = new Set([2, 3, 45, 48]);

function pad2(n) {
  return String(Math.floor(n)).padStart(2, '0');
}

function parseIsoHour(isoStr, fallback) {
  if (!isoStr || typeof isoStr !== 'string') return fallback;
  const m = isoStr.match(/T(\d{2}):(\d{2})/);
  if (!m) return fallback;
  return Number(m[1]) + Number(m[2]) / 60;
}

function classifyWeather(code, rain, showers, precipitation, cloudCover) {
  const c = Number(code);
  const r = Number(rain) || 0;
  const sh = Number(showers) || 0;
  const pr = Number(precipitation) || 0;
  const cc = Number(cloudCover) || 0;

  const isRaining = r > 0.05 || sh > 0.05 || pr > 0.1 || RAIN_CODES.has(c);
  let rainIntensity = null;
  if (isRaining) {
    if (c >= 95 || r >= 4.0 || sh >= 4.0 || pr >= 4.5 || c === 65 || c === 82) {
      rainIntensity = 'heavy';
    } else if (r >= 0.8 || sh >= 0.8 || pr >= 1.0 || c === 63 || c === 81) {
      rainIntensity = 'moderate';
    } else {
      rainIntensity = 'light';
    }
  }

  const isCloudy = cc >= 65 || CLOUDY_CODES.has(c);

  let conditionLabel = 'Céu limpo';
  if (c >= 95) conditionLabel = 'Tempestade';
  else if (isRaining) {
    conditionLabel = (c >= 51 && c <= 57) || rainIntensity === 'light' ? 'Garoa' : 'Chuva';
  } else if (c === 45 || c === 48) conditionLabel = 'Neblina';
  else if (c === 3 || cc >= 80) conditionLabel = 'Nublado';
  else if (c === 2 || cc >= 35) conditionLabel = 'Parcialmente nublado';

  return { isRaining, rainIntensity, isCloudy, conditionLabel };
}

async function fetchJsonWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class WeatherSyncManager {
  constructor() {
    this.mode = this._loadMode();
    this.weather = this._loadCache();
    this._onUpdate = null;
    this._clockTimer = null;
    this._weatherTimer = null;
    this._syncing = false;
    this._overrideHour = null;
  }

  _loadMode() {
    try {
      const m = localStorage.getItem(MODE_STORAGE_KEY);
      return m === 'manual' ? 'manual' : 'auto';
    } catch {
      return 'auto';
    }
  }

  _saveMode() {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, this.mode);
    } catch {}
  }

  _loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  _saveCache(data) {
    try {
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(data));
    } catch {}
  }

  setMode(mode) {
    const next = mode === 'manual' ? 'manual' : 'auto';
    if (this.mode === next) return this.mode;
    this.mode = next;
    this._saveMode();
    this._emit({ reason: 'mode' });
    return this.mode;
  }

  getClockInfo(overrideHour = this._overrideHour) {
    const now = new Date();
    let hour = now.getHours();
    let minute = now.getMinutes();
    if (typeof overrideHour === 'number' && Number.isFinite(overrideHour)) {
      const wrapped = ((overrideHour % 24) + 24) % 24;
      hour = Math.floor(wrapped);
      minute = Math.round((wrapped - hour) * 60) % 60;
    }
    const decimalHour = hour + minute / 60;
    const formattedTime = `${pad2(hour)}:${pad2(minute)}`;

    let period = 'noite';
    if (decimalHour >= 0 && decimalHour < 5.5) period = 'madrugada';
    else if (decimalHour >= 5.5 && decimalHour < 12) period = 'manha';
    else if (decimalHour >= 12 && decimalHour < 18) period = 'tarde';

    const sunriseHour = typeof this.weather?.sunriseHour === 'number' ? this.weather.sunriseHour : 6.0;
    const sunsetHour = typeof this.weather?.sunsetHour === 'number' ? this.weather.sunsetHour : 18.5;

    let visualTimeOfDay = 'day';
    if (decimalHour < sunriseHour || decimalHour >= sunsetHour + 0.25) {
      visualTimeOfDay = 'night';
    } else if (decimalHour >= 13.0) {
      visualTimeOfDay = 'dusk';
    }

    return { hour, minute, decimalHour, formattedTime, period, visualTimeOfDay };
  }

  getSnapshot() {
    const clock = this.getClockInfo();
    const w = this.weather;
    const isRaining = Boolean(w?.isRaining);
    const isCloudy = Boolean(w?.isCloudy);

    let summaryText = `${clock.formattedTime} · Horário local`;
    if (w && w.source !== 'clock') {
      const parts = [clock.formattedTime];
      if (typeof w.temperature === 'number' && Number.isFinite(w.temperature)) {
        parts.push(`${Math.round(w.temperature)}°C`);
      }
      if (w.conditionLabel) parts.push(w.conditionLabel);
      if (w.city) parts.push(w.city);
      summaryText = parts.join(' · ');
    }

    return {
      mode: this.mode,
      clock,
      weather: w || {
        source: 'clock',
        isRaining: false,
        rainIntensity: null,
        isCloudy: false,
        conditionLabel: 'Horário local',
        temperature: null,
        city: null,
      },
      timeOfDay: clock.visualTimeOfDay,
      isRaining,
      isCloudy,
      summaryText,
    };
  }

  _emit(meta = {}) {
    if (this._onUpdate) {
      this._onUpdate(this.getSnapshot(), meta);
    }
  }

  async _getGpsCoords(timeoutMs = 5000) {
    if (!('geolocation' in navigator)) return null;
    return new Promise((resolve) => {
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        resolve(val);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          finish({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            city: null,
            region: null,
            source: 'gps',
          });
        },
        () => {
          clearTimeout(timer);
          finish(null);
        },
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 10 * 60 * 1000 },
      );
    });
  }

  async _getIpLocation() {
    const geojs = await fetchJsonWithTimeout('https://get.geojs.io/v1/ip/geo.json');
    if (geojs && geojs.latitude && geojs.longitude) {
      const lat = Number(geojs.latitude);
      const lon = Number(geojs.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return {
          lat,
          lon,
          city: geojs.city || null,
          region: geojs.region || null,
          source: 'ip',
        };
      }
    }

    const ipwho = await fetchJsonWithTimeout('https://ipwho.is/');
    if (ipwho && ipwho.success !== false && typeof ipwho.latitude === 'number' && typeof ipwho.longitude === 'number') {
      return {
        lat: ipwho.latitude,
        lon: ipwho.longitude,
        city: ipwho.city || null,
        region: ipwho.region || null,
        source: 'ip',
      };
    }

    return null;
  }

  async sync(force = false, useGps = false) {
    if (this._syncing) return this.getSnapshot();

    const now = Date.now();
    if (!force && this.weather && this.weather.source !== 'clock' && this.weather.fetchedAt && (now - this.weather.fetchedAt) < CACHE_TTL_MS) {
      this._emit({ reason: 'cache', synced: true });
      return this.getSnapshot();
    }

    this._syncing = true;
    try {
      let loc = null;

      if (useGps) {
        loc = await this._getGpsCoords(6000);
      } else if (navigator.permissions?.query) {
        try {
          const status = await navigator.permissions.query({ name: 'geolocation' });
          if (status.state === 'granted') {
            loc = await this._getGpsCoords(4000);
          }
        } catch {}
      }

      if (!loc) {
        loc = await this._getIpLocation();
      }

      if (!loc) {
        // Fallback silencioso mantendo o relógio local
        if (!this.weather) {
          this.weather = {
            fetchedAt: now,
            lat: null,
            lon: null,
            city: null,
            region: null,
            temperature: null,
            humidity: null,
            weatherCode: null,
            cloudCover: 0,
            isRaining: false,
            rainIntensity: null,
            isCloudy: false,
            conditionLabel: 'Horário local',
            sunriseHour: 6.0,
            sunsetHour: 18.5,
            source: 'clock',
          };
        }
        this._emit({ reason: 'clock-fallback', synced: true });
        return this.getSnapshot();
      }

      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(loc.lat)}&longitude=${encodeURIComponent(loc.lon)}&current=temperature_2m,relative_humidity_2m,precipitation,rain,showers,weather_code,cloud_cover,is_day&daily=sunrise,sunset&timezone=auto&forecast_days=1`;
      const data = await fetchJsonWithTimeout(url);
      if (!data?.current) {
        this._emit({ reason: 'meteo-unavailable', synced: true });
        return this.getSnapshot();
      }

      const cur = data.current;
      const daily = data.daily || {};
      const cls = classifyWeather(
        cur.weather_code,
        cur.rain,
        cur.showers,
        cur.precipitation,
        cur.cloud_cover,
      );

      this.weather = {
        fetchedAt: now,
        lat: loc.lat,
        lon: loc.lon,
        city: loc.city || this.weather?.city || null,
        region: loc.region || this.weather?.region || null,
        temperature: typeof cur.temperature_2m === 'number' ? cur.temperature_2m : null,
        humidity: typeof cur.relative_humidity_2m === 'number' ? cur.relative_humidity_2m : null,
        weatherCode: cur.weather_code ?? null,
        cloudCover: Number(cur.cloud_cover) || 0,
        isRaining: cls.isRaining,
        rainIntensity: cls.rainIntensity,
        isCloudy: cls.isCloudy,
        conditionLabel: cls.conditionLabel,
        sunriseHour: parseIsoHour(daily.sunrise?.[0], 6.0),
        sunsetHour: parseIsoHour(daily.sunset?.[0], 18.5),
        source: loc.source === 'gps' ? 'gps-open-meteo' : 'ip-open-meteo',
      };
      this._saveCache(this.weather);
      this._emit({ reason: 'weather', synced: true });
      return this.getSnapshot();
    } catch {
      this._emit({ reason: 'error-fallback', synced: true });
      return this.getSnapshot();
    } finally {
      this._syncing = false;
    }
  }

  async requestPreciseLocation() {
    this.setMode('auto');
    return this.sync(true, true);
  }

  applyMock(mock = {}) {
    if (mock === null) {
      this._overrideHour = null;
      this.weather = this._loadCache();
      this._emit({ reason: 'mock-clear' });
      return this.getSnapshot();
    }
    if (typeof mock.hour === 'number') {
      this._overrideHour = mock.hour;
    }
    const base = this.weather || {
      fetchedAt: Date.now(),
      lat: -23.55,
      lon: -46.63,
      city: 'São Paulo',
      region: 'SP',
      temperature: 24,
      humidity: 60,
      weatherCode: 0,
      cloudCover: 15,
      isRaining: false,
      rainIntensity: null,
      isCloudy: false,
      conditionLabel: 'Céu limpo',
      sunriseHour: 6.0,
      sunsetHour: 18.5,
      source: 'mock',
    };
    this.weather = { ...base, ...mock, source: 'mock' };
    this.mode = 'auto';
    this._emit({ reason: 'mock', synced: true });
    return this.getSnapshot();
  }

  start(onUpdate) {
    this._onUpdate = onUpdate || null;
    this.stop();
    this._emit({ reason: 'boot' });
    this.sync(false, false);

    this._clockTimer = setInterval(() => {
      if (this.mode === 'auto') {
        this._emit({ reason: 'clock-tick' });
      }
    }, CLOCK_TICK_MS);

    this._weatherTimer = setInterval(() => {
      if (this.mode === 'auto') {
        this.sync(false, false);
      }
    }, CACHE_TTL_MS);
  }

  stop() {
    if (this._clockTimer) {
      clearInterval(this._clockTimer);
      this._clockTimer = null;
    }
    if (this._weatherTimer) {
      clearInterval(this._weatherTimer);
      this._weatherTimer = null;
    }
  }
}
