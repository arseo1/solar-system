// Full-screen maps of each world, using free public services that need no API key.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { loadSatellites, locate } from './satellites.js';
import { describe as describeSatellite } from './satellite-info.js';

const TREK = 'https://trek.nasa.gov/tiles';
const TREK_CREDIT = 'Map: NASA/JPL Solar System Treks';
const TEXTURE_CREDIT = 'Map: Solar System Scope (CC BY 4.0), based on NASA data';

const trek = (body, layer, maxNativeZoom, ext = 'jpg') => () =>
  L.tileLayer(`${TREK}/${body}/EQ/${layer}/1.0.0/default/default028mm/{z}/{y}/{x}.${ext}`, {
    maxNativeZoom, maxZoom: maxNativeZoom + 2, attribution: TREK_CREDIT, bounds: [[-90, -180], [90, 180]],
  });

const picture = (url, attribution) => () =>
  L.imageOverlay(url, [[-90, -180], [90, 180]], { attribution });

// The newest complete day of satellite passes is yesterday's (UTC).
const yesterday = () => new Date(Date.now() - 864e5).toISOString().slice(0, 10);

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const esri = (service, options) =>
  L.tileLayer(`${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, ...options });

export const WORLDS = {
  earth: {
    name: 'Earth',
    crs: L.CRS.EPSG3857,
    note: 'Zoom in to any city. Click anywhere for the weather there right now.',
    layers: {
      Satellite: () =>
        L.layerGroup([
          esri('World_Imagery', { attribution: 'Imagery: Esri, Maxar, Earthstar Geographics' }),
          esri('Reference/World_Boundaries_and_Places', {}),
        ]),
      'City streets': () =>
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }),
      'Yesterday from space': () =>
        L.tileLayer(
          `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${yesterday()}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
          { maxNativeZoom: 9, maxZoom: 11, attribution: `NASA GIBS, ${yesterday()}` }
        ),
    },
    places: [
      ['New York', 40.7484, -73.9857, 15], ['London', 51.5007, -0.1246, 15], ['Dubai', 25.1972, 55.2744, 15],
      ['Tokyo', 35.6586, 139.7454, 15], ['Pyramids', 29.9773, 31.1325, 15], ['Mount Everest', 27.9881, 86.925, 12],
    ],
  },
  moon: {
    name: 'Moon',
    note: 'Photographed by NASA’s Lunar Reconnaissance Orbiter.',
    layers: { Surface: trek('Moon', 'LRO_WAC_Mosaic_Global_303ppd_v02', 8) },
    places: [
      ['Apollo 11 landing', 0.674, 23.473, 7], ['Apollo 17 landing', 20.19, 30.77, 7],
      ['Tycho crater', -43.3, -11.4, 6], ['Copernicus crater', 9.6, -20.1, 6],
    ],
  },
  mars: {
    name: 'Mars',
    note: 'Photographed by NASA’s Viking orbiters.',
    layers: { Surface: trek('Mars', 'Mars_Viking_MDIM21_ClrMosaic_global_232m', 7) },
    places: [
      ['Olympus Mons', 18.65, -133.8, 5], ['Valles Marineris', -14, -59, 4],
      ['Gale crater (Curiosity rover)', -5.4, 137.8, 6], ['Jezero crater (Perseverance rover)', 18.4, 77.6, 7],
    ],
  },
  mercury: {
    name: 'Mercury',
    note: 'Photographed by NASA’s MESSENGER. Colours are enhanced to show different rocks.',
    layers: { Surface: trek('Mercury', 'Mercury_MESSENGER_MDIS_Basemap_EnhancedColor_Mosaic_Global_665m', 6) },
    places: [['Caloris Basin', 30.5, 170.2, 4], ['Rachmaninoff basin', 27.6, 57.6, 5]],
  },
  venus: {
    name: 'Venus',
    note: 'Clouds hide the ground, so NASA’s Magellan mapped it by radar.',
    layers: {
      'Radar map': trek('Venus', 'Venus_Magellan_C3-MDIR_Colorized_Global_Mosaic_4641m', 4, 'png'),
      'Cloud tops': picture('/textures/venus.jpg', TEXTURE_CREDIT),
    },
    places: [['Maxwell Montes', 65.2, 3.3, 4], ['Maat Mons volcano', 0.5, -165.4, 4], ['Aphrodite Terra', -5.8, 104.8, 3]],
  },
  jupiter: gasGiant('Jupiter', 'Jupiter has no solid ground, so there are no places to visit. This is the top of its clouds.'),
  saturn: gasGiant('Saturn', 'Saturn has no solid ground. This is the top of its clouds.'),
  uranus: gasGiant('Uranus', 'Uranus has no solid ground. Its methane haze looks almost featureless.'),
  neptune: gasGiant('Neptune', 'Neptune has no solid ground. This is the top of its clouds.'),
  sun: {
    name: 'Sun',
    note: 'The latest pictures from NASA’s Solar Dynamics Observatory, usually minutes old.',
    square: true,
    layers: {
      'Hot corona': sdo('0193'),
      'Flares and loops': sdo('0171'),
      'Visible surface': sdo('HMIIC'),
    },
    places: [],
  },
};

function gasGiant(name, note) {
  return { name, note, layers: { 'Cloud tops': picture(`/textures/${name.toLowerCase()}.jpg`, TEXTURE_CREDIT) }, places: [] };
}

function sdo(channel) {
  return () =>
    L.imageOverlay(
      `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_${channel}.jpg?t=${Math.floor(Date.now() / 6e5)}`,
      [[-90, -90], [90, 90]],
      { attribution: 'Courtesy of NASA/SDO and the AIA, EVE and HMI science teams' }
    );
}

// World Meteorological Organization weather codes
const WEATHER = [
  [0, 'Clear sky'], [2, 'Partly cloudy'], [3, 'Overcast'], [48, 'Fog'], [57, 'Drizzle'], [67, 'Rain'],
  [77, 'Snow'], [82, 'Rain showers'], [86, 'Snow showers'], [99, 'Thunderstorm'],
];
const describe = (code) => WEATHER.find(([max]) => code <= max)?.[1] ?? 'Unknown';

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const element = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
};

export class Explorer {
  constructor(onClose, onFly) {
    this.onFly = onFly; // onFly({ name, lat, lon })
    this.onClose = onClose;
    this.map = null;
    this.visit = 0; // lets late replies for a closed map be ignored
    this.root = document.getElementById('explorer');
    this.root.innerHTML = `
      <header>
        <button type="button" class="back">← Back to space</button>
        <select aria-label="World"></select>
        <span class="layers"></span>
        <form><input type="search" placeholder="Search a city or place" aria-label="Search a city or place" /><button>Go</button></form>
        <button type="button" class="quakes" aria-pressed="false">Live earthquakes</button>
        <button type="button" class="sats" aria-pressed="false">Live satellites</button>
        <button type="button" class="fly">Fly here in 3D</button>
        <button type="button" class="drive">🚗 Drive here in 3D</button>
      </header>
      <div class="places"></div>
      <div class="map"></div>
      <p class="note" role="status"></p>`;
    const $ = (s) => this.root.querySelector(s);
    this.layersEl = $('.layers');
    this.placesEl = $('.places');
    this.mapEl = $('.map');
    this.noteEl = $('.note');
    this.form = $('form');
    this.quakeBtn = $('.quakes');
    this.select = $('select');
    this.flyBtn = $('.fly');
    this.satBtn = $('.sats');
    this.satBtn.addEventListener('click', () => this.toggleSatellites());
    this.driveBtn = this.root.querySelector('.drive');
    const go = (drive) => {
      const at = this.map.getCenter().wrap();
      // Use the place's name if it is still in view, otherwise the coordinates.
      const known = this.found && this.map.getBounds().contains([this.found.lat, this.found.lon]) && this.map.getZoom() > 7;
      this.onFly(known ? this.found : { name: `${at.lat.toFixed(2)}°, ${at.lng.toFixed(2)}°`, lat: at.lat, lon: at.lng }, drive);
    };
    this.flyBtn.addEventListener('click', () => go(false));
    this.driveBtn.addEventListener('click', () => go(true));
    for (const [id, w] of Object.entries(WORLDS)) this.select.append(new Option(w.name, id));
    this.select.addEventListener('change', () => this.open(this.select.value));
    $('.back').addEventListener('click', () => this.close());
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.search(this.form.querySelector('input').value.trim());
    });
    // Scrolling out when the whole world is already visible returns to space.
    let pushed = 0;
    this.mapEl.addEventListener(
      'wheel',
      (e) => {
        const out = e.deltaY > 0 && this.map && this.map.getZoom() <= this.map.getMinZoom() + 0.01;
        pushed = out ? pushed + e.deltaY : 0;
        if (pushed < 250) return;
        pushed = 0;
        this.close();
      },
      { capture: true, passive: true }
    );
    this.quakeBtn.addEventListener('click', () => this.toggleQuakes());
  }

  get isOpen() {
    return !this.root.hidden;
  }

  note(text) {
    this.noteEl.textContent = text;
  }

  // `at` is an optional [latitude, longitude] to start from.
  open(id, at) {
    const world = WORLDS[id];
    this.visit++;
    this.map?.remove();
    this.quakes = null;
    this.layer = null;
    this.world = world;
    this.root.hidden = false;
    this.select.value = id;
    const earth = id === 'earth';
    this.form.hidden = !earth;
    this.quakeBtn.hidden = !earth;
    this.flyBtn.hidden = !earth;
    this.satBtn.hidden = !earth;
    this.stopSatellites();
    this.found = null;
    this.quakeBtn.setAttribute('aria-pressed', 'false');
    this.note(world.note);

    this.map = L.map(this.mapEl, {
      crs: world.crs ?? L.CRS.EPSG4326,
      minZoom: earth ? 2 : 0,
      maxZoom: earth ? 19 : 6,
      zoomSnap: 0.5,
      maxBounds: [[-90, -200], [90, 200]],
      worldCopyJump: earth,
    });
    if (!earth) this.map.fitBounds(world.square ? [[-90, -90], [90, 90]] : [[-85, -180], [85, 180]]);
    if (!earth) this.map.setMinZoom(this.map.getZoom());
    if (at && !world.square) this.map.setView(at, earth ? 4 : 3);
    else if (earth) this.map.setView([25, 10], 3);
    if (earth) this.map.on('click', (e) => this.weather(e.latlng.wrap()));

    this.layersEl.replaceChildren();
    for (const name of Object.keys(world.layers)) {
      const b = element('button', name);
      b.type = 'button';
      b.addEventListener('click', () => this.useLayer(name));
      this.layersEl.append(b);
    }
    this.useLayer(Object.keys(world.layers)[0]);

    this.placesEl.replaceChildren();
    for (const [name, lat, lon, zoom] of world.places) {
      const b = element('button', name);
      b.type = 'button';
      b.addEventListener('click', () => {
        this.map.flyTo([lat, lon], zoom, { duration: 2.5 });
        if (earth) this.found = { name, lat, lon };
        if (earth) this.weather(L.latLng(lat, lon), name);
        else L.popup({ autoPan: false }).setLatLng([lat, lon]).setContent(element('b', name)).openOn(this.map);
      });
      this.placesEl.append(b);
    }
  }

  useLayer(name) {
    this.layer?.remove();
    this.layer = this.world.layers[name]().addTo(this.map);
    let warned = false;
    const fail = () => {
      if (!warned) this.note('Some of this map could not be loaded. Check your internet connection.');
      warned = true;
    };
    (this.layer.getLayers?.() ?? [this.layer]).forEach((l) => l.on('tileerror error', fail));
    const native = this.layer.options?.maxZoom;
    if (this.world.name !== 'Earth') this.map.setMaxZoom(native ?? 6);
    [...this.layersEl.children].forEach((b) => b.classList.toggle('active', b.textContent === name));
  }

  async search(query) {
    if (!query) return;
    const visit = this.visit;
    this.note(`Searching for ${query}…`);
    try {
      const data = await getJson(`https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(query)}`);
      if (visit !== this.visit) return;
      const hit = data.features[0];
      if (!hit) {
        this.note(`No place called “${query}” was found.`);
        return;
      }
      const [lon, lat] = hit.geometry.coordinates;
      const p = hit.properties;
      const name = [p.name, p.country].filter(Boolean).join(', ');
      const zoom = { country: 5, state: 7, county: 9, city: 12 }[p.type] ?? 15;
      this.map.flyTo([lat, lon], zoom, { duration: 2.5 });
      this.found = { name, lat, lon };
      this.note(this.world.note);
      this.weather(L.latLng(lat, lon), name);
    } catch {
      if (visit === this.visit) this.note('Search is not available right now. Please try again in a moment.');
    }
  }

  async weather(at, name) {
    const box = element('div', '', 'weather');
    const text = element('span', 'Checking the weather…');
    box.append(element('b', name ?? `${at.lat.toFixed(2)}°, ${at.lng.toFixed(2)}°`), text);
    const popup = L.popup({ autoPan: false }).setLatLng(at).setContent(box).openOn(this.map);
    try {
      const w = await getJson(
        `https://api.open-meteo.com/v1/forecast?latitude=${at.lat.toFixed(3)}&longitude=${at.lng.toFixed(3)}` +
          '&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto'
      );
      text.remove();
      box.append(
        element('strong', `${Math.round(w.current.temperature_2m)} °C`),
        element('span', `${describe(w.current.weather_code)}, wind ${Math.round(w.current.wind_speed_10m)} km/h`),
        element('span', `Today: min ${Math.round(w.daily.temperature_2m_min[0])} °C, max ${Math.round(w.daily.temperature_2m_max[0])} °C`),
        element('span', `Local time ${w.current.time.slice(11)}`)
      );
    } catch {
      text.textContent = 'Weather is not available right now.';
    }
    popup.update();
  }

  async toggleQuakes() {
    if (this.quakes) {
      this.quakes.remove();
      this.quakes = null;
      this.quakeBtn.setAttribute('aria-pressed', 'false');
      this.note(this.world.note);
      return;
    }
    const visit = this.visit;
    this.note('Loading earthquakes…');
    try {
      const data = await getJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson');
      if (visit !== this.visit || this.quakes) return;
      this.quakes = L.layerGroup(
        data.features.map((f) => {
          const [lon, lat] = f.geometry.coordinates;
          const { mag, place, time } = f.properties;
          const box = element('div', '', 'weather');
          box.append(element('b', `Magnitude ${mag.toFixed(1)}`), element('span', place), element('span', new Date(time).toLocaleString()));
          return L.circleMarker([lat, lon], {
            radius: 3 + mag * 2, color: '#ff5a2a', weight: 2, fillOpacity: 0.35, bubblingMouseEvents: false,
          }).bindPopup(box);
        })
      ).addTo(this.map);
      this.quakeBtn.setAttribute('aria-pressed', 'true');
      if (this.map.getZoom() > 3) this.map.setZoom(3);
      this.note(`${data.features.length} earthquakes of magnitude 2.5 or more in the last 24 hours (USGS).`);
    } catch {
      if (visit === this.visit) this.note('Earthquake data is not available right now.');
    }
  }

  stopSatellites() {
    clearInterval(this.satTimer);
    this.sats?.remove();
    this.sats = null;
    this.satBtn.setAttribute('aria-pressed', 'false');
  }

  async toggleSatellites() {
    if (this.sats) {
      this.stopSatellites();
      this.note(this.world.note);
      return;
    }
    const visit = this.visit;
    this.note('Finding satellites…');
    let list;
    try {
      list = (await loadSatellites()).filter((s) => s.label);
    } catch {
      if (visit === this.visit) this.note('Satellite positions are not available right now.');
      return;
    }
    if (visit !== this.visit || this.sats) return;
    this.sats = L.layerGroup().addTo(this.map);
    const markers = list.map((s) => {
      // The path it will follow over the next 90 minutes, split where it crosses the map edge.
      const path = [[]];
      let last = null;
      for (let m = 0; m <= 90; m++) {
        const at = locate(s.rec, new Date(Date.now() + m * 60000));
        if (!at) continue;
        if (last !== null && Math.abs(at.lon - last) > 180) path.push([]);
        path.at(-1).push([at.lat, at.lon]);
        last = at.lon;
      }
      L.polyline(path, { color: '#8dffb0', weight: 1.5, opacity: 0.6, dashArray: '4 6', interactive: false }).addTo(this.sats);
      const marker = L.circleMarker([0, 0], { radius: 7, color: '#fff', weight: 2, fillColor: '#2fd37a', fillOpacity: 1, bubblingMouseEvents: false });
      marker.bindTooltip('', { permanent: true, direction: 'right', offset: [8, 0] }).addTo(this.sats);
      marker.on('click', () => {
        const d = describeSatellite(s);
        this.note(`${d.name}: ${d.fact} Height ${d.stats.Height}, one lap in ${d.stats['One lap']}.`);
      });
      return { s, marker };
    });
    const tick = () => {
      for (const { s, marker } of markers) {
        const at = locate(s.rec);
        if (!at) continue;
        marker.setLatLng([at.lat, at.lon]);
        marker.setTooltipContent(`${s.label}: ${Math.round(at.height)} km up, ${at.speed.toFixed(1)} km/s`);
      }
    };
    tick();
    this.satTimer = setInterval(tick, 1000);
    this.satBtn.setAttribute('aria-pressed', 'true');
    if (this.map.getZoom() > 3) this.map.setZoom(2);
    this.note('Where they are at this moment. The dotted lines show the next 90 minutes. Click one to learn what it does.');
  }

  close() {
    if (!this.isOpen) return;
    this.stopSatellites();
    this.visit++;
    this.map?.remove();
    this.map = null;
    this.root.hidden = true;
    this.onClose();
  }
}
