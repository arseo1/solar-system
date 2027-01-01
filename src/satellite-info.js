// What each satellite is for. The catalogue gives names, countries and launch dates;
// purposes are written here for families of satellites whose job is publicly known.

export const KINDS = {
  station: { name: 'Space station', colour: '#ffffff' },
  weather: { name: 'Weather', colour: '#7dffb0' },
  imaging: { name: 'Earth observation', colour: '#7fe0ff' },
  navigation: { name: 'Navigation', colour: '#ffd34d' },
  messages: { name: 'Communications', colour: '#ff9a5c' },
  science: { name: 'Science', colour: '#ff8fe0' },
  other: { name: 'Other satellite', colour: '#a9b6dc' },
  debris: { name: 'Rocket part or debris', colour: '#ff6b6b' },
};

// Name pattern, kind, purpose. The first match wins.
const RULES = [
  [/\bDEB\b/, 'debris', 'A fragment left over from a launch or break-up. Pieces like this are tracked so that working satellites can avoid them.'],
  [/R\/B|^CZ-|\bCENTAUR\b|^DELTA \d|^FREGAT|^BREEZE|^AVUM/, 'debris', 'Part of the rocket that carried satellites into orbit. It no longer does anything.'],
  [/^ISS/, 'station', 'The International Space Station, a home and laboratory for astronauts from many countries.'],
  [/^CSS \(|^TIANGONG/, 'station', 'Part of Tiangong, China’s space station, where crews of astronauts live and work.'],
  [/^SZ-|^SHENZHOU/, 'station', 'A Shenzhou spacecraft, which carries Chinese astronauts, or a part of one.'],
  [/^PROGRESS/, 'station', 'A Russian cargo ship that brings supplies to the International Space Station.'],
  [/^TIANZHOU/, 'station', 'A Chinese cargo ship that brings supplies to the Tiangong space station.'],
  [/^HST|^HUBBLE/, 'science', 'The Hubble Space Telescope, photographing the universe since 1990.'],

  [/^GOES|^EWS-G/, 'weather', 'A United States weather satellite that hangs over one spot on the equator and watches storms and hurricanes.'],
  [/^NOAA/, 'weather', 'A United States weather satellite that circles over the poles, measuring clouds, temperature and moisture.'],
  [/^SUOMI NPP/, 'weather', 'A NASA and NOAA satellite measuring weather, oceans, ice and the lights of cities at night.'],
  [/^METEOSAT/, 'weather', 'A European weather satellite that hangs over the equator, watching Europe and Africa.'],
  [/^METOP/, 'weather', 'A European weather satellite that circles over the poles to improve forecasts.'],
  [/^METEOR/, 'weather', 'A Russian weather satellite that circles over the poles.'],
  [/^ELEKTRO/, 'weather', 'A Russian weather satellite that hangs over the equator.'],
  [/^ARKTIKA/, 'weather', 'A Russian weather satellite on a long stretched orbit, built to watch the Arctic.'],
  [/^FENGYUN/, 'weather', 'A Chinese weather satellite. Fengyun means “wind and cloud”.'],
  [/^DMSP/, 'weather', 'A weather satellite of the United States military.'],
  [/^GEO-KOMPSAT-2A/, 'weather', 'A South Korean weather satellite that hangs over the equator.'],
  [/^FORMOSAT[- ]?7/, 'weather', 'One of a Taiwanese and American group that studies the air by watching navigation signals bend through it.'],
  [/^LEMUR/, 'weather', 'A small Spire satellite that collects weather data and tracks ships and aircraft.'],
  [/^TOMORROW/, 'weather', 'A Tomorrow.io satellite that measures rain and weather.'],
  [/^HIMAWARI/, 'weather', 'A Japanese weather satellite that hangs over the equator.'],

  [/NAVSTAR/, 'navigation', 'One of the GPS satellites. Phones and cars find their position by timing signals from several of them.'],
  [/GLONASS/, 'navigation', 'Part of GLONASS, Russia’s version of GPS.'],
  [/^BEIDOU/, 'navigation', 'Part of BeiDou, China’s version of GPS.'],
  [/^GALILEO|^GSAT0/, 'navigation', 'Part of Galileo, Europe’s version of GPS.'],
  [/^CENTISPACE/, 'navigation', 'A Chinese satellite meant to make satellite navigation more accurate.'],
  [/TRANSIT/, 'navigation', 'Part of Transit, the first satellite navigation system, built for the United States Navy.'],

  [/^LANDSAT/, 'imaging', 'Part of the longest record of Earth’s land from space. Landsat has photographed farms, forests and cities since 1972.'],
  [/^SENTINEL/, 'imaging', 'Part of Europe’s Copernicus programme, which watches the land, seas and air.'],
  [/^TERRA$/, 'imaging', 'A NASA satellite that studies land, clouds, ice and oceans together.'],
  [/^AQUA$/, 'imaging', 'A NASA satellite that studies Earth’s water: oceans, clouds, rain, snow and ice.'],
  [/^AURA$/, 'science', 'A NASA satellite that studies the ozone layer and air quality.'],
  [/^JASON/, 'science', 'Measures the height of the sea to within a few centimetres, showing currents and rising sea levels.'],
  [/^ICEYE/, 'imaging', 'A radar satellite of the company ICEYE. Radar sees the ground through clouds and at night.'],
  [/^UMBRA|^STRIX/, 'imaging', 'A commercial radar satellite, able to see the ground through clouds and at night.'],
  [/^SAOCOM/, 'imaging', 'An Argentine radar satellite that measures soil moisture for farming and floods.'],
  [/^TERRA ?SAR/, 'imaging', 'A German radar satellite that maps the shape of the land.'],
  [/^SKYMED|^COSMO-SKYMED/, 'imaging', 'An Italian radar satellite for civil and military use.'],
  [/^ALOS/, 'imaging', 'A Japanese satellite that maps land and watches for disasters, using radar.'],
  [/^GCOM/, 'imaging', 'A Japanese satellite that studies climate and the water cycle.'],
  [/^IGS/, 'imaging', 'A Japanese government satellite for observation and disaster monitoring.'],
  [/^KOMPSAT|^CAS500/, 'imaging', 'A South Korean satellite that photographs the Earth in detail.'],
  [/^JILIN/, 'imaging', 'Part of a Chinese commercial group that photographs and films the Earth.'],
  [/^GAOFEN/, 'imaging', 'A Chinese satellite that photographs the Earth in high detail. Gaofen means “high resolution”.'],
  [/^HAIYANG/, 'imaging', 'A Chinese satellite that studies the oceans.'],
  [/^HJ-|^HUANJING/, 'imaging', 'A Chinese satellite that watches the environment and natural disasters.'],
  [/^CBERS/, 'imaging', 'A satellite built by China and Brazil together to watch land, forests and water.'],
  [/^ZY|^ZIYUAN/, 'imaging', 'A Chinese satellite that maps land and natural resources.'],
  [/^YUNHAI/, 'weather', 'A Chinese satellite reported to measure the air, sea and space environment.'],
  [/^ZHUHAI/, 'imaging', 'A Chinese commercial satellite that photographs the Earth in many colours.'],
  [/^SUPERVIEW/, 'imaging', 'A Chinese commercial satellite that photographs the Earth in high detail.'],
  [/^YAOGAN/, 'imaging', 'A Chinese observation satellite. Many outside experts believe the series serves the military.'],
  [/^GLOBAL/, 'imaging', 'A BlackSky satellite that photographs the same places several times a day.'],
  [/^CARTOSAT/, 'imaging', 'An Indian satellite that photographs the ground in detail for maps.'],
  [/^RESOURCESAT|^IRS/, 'imaging', 'An Indian satellite that watches farmland, water and forests.'],
  [/^PLEIADES|^PNEO/, 'imaging', 'A satellite built by Airbus that photographs the Earth in very high detail.'],
  [/^GRUS/, 'imaging', 'A satellite of the Japanese company Axelspace that photographs the Earth often.'],
  [/^DEIMOS/, 'imaging', 'A Spanish satellite that photographs the Earth.'],
  [/^FORMOSAT/, 'imaging', 'A satellite of Taiwan’s space agency.'],
  [/^ALSAT/, 'imaging', 'An Algerian satellite for observation or communications.'],
  [/^IRIDE|^EAGLET/, 'imaging', 'Part of IRIDE, an Italian programme that watches the Earth.'],
  [/^PRSS/, 'imaging', 'Pakistan’s remote sensing satellite, which photographs land, crops and water.'],
  [/^PAKTES/, 'imaging', 'An experimental Pakistani satellite that photographs the Earth.'],
  [/^VRSS/, 'imaging', 'A Venezuelan satellite that photographs the Earth.'],
  [/^LAPAN/, 'imaging', 'An Indonesian satellite that photographs the Earth and tracks ships.'],
  [/^CORVUS/, 'imaging', 'An Astro Digital satellite that photographs the Earth.'],
  [/^HAWK/, 'other', 'A HawkEye 360 satellite. Groups of three locate radio signals, for example from ships.'],
  [/^BRO/, 'other', 'An Unseenlabs satellite that finds ships by their radio signals.'],
  [/^NOSS/, 'other', 'A United States Navy satellite, understood to track ships.'],

  [/^STARLINK/, 'messages', 'Part of SpaceX’s Starlink, which provides internet from thousands of low satellites.'],
  [/^ONEWEB/, 'messages', 'Part of OneWeb, which provides internet from low orbit.'],
  [/^SPACEMOBILE|^BLUEWALKER/, 'messages', 'An AST SpaceMobile satellite with a huge antenna that connects directly to ordinary phones.'],
  [/^LYNK/, 'messages', 'A Lynk satellite that connects directly to ordinary phones.'],
  [/^IRIDIUM/, 'messages', 'Part of Iridium, which provides satellite phone calls everywhere on Earth.'],
  [/^INMARSAT|^ALPHASAT/, 'messages', 'A satellite over the equator that connects ships, aircraft and remote places.'],
  [/^ORBCOMM/, 'messages', 'Carries short messages from machines such as containers, trucks and ships.'],
  [/^KINEIS/, 'messages', 'A French satellite that collects small messages from sensors and animal trackers.'],
  [/^GONETS/, 'messages', 'A Russian satellite that carries messages for remote areas.'],
  [/^CONNECTA/, 'messages', 'A Plan-S satellite from Türkiye that connects sensors and machines.'],
  [/^TIANQI/, 'messages', 'A Chinese satellite that collects messages from sensors and machines.'],
  [/^SATELIOT|^FOSSASAT|^ASTROCAST|^APRIZESAT|^XINGYUN/, 'messages', 'A small satellite that collects messages from sensors and machines.'],
  [/^SKYKRAFT/, 'messages', 'An Australian satellite for tracking and talking to aircraft.'],
  [/^MERIDIAN|^RADUGA|^YUBELEINY/, 'messages', 'A Russian communications satellite.'],
  [/^SYRACUSE/, 'messages', 'A communications satellite of the French military.'],
  [/^UFO|^SDS|^SKYNET/, 'messages', 'A military communications satellite.'],
  [/^SDA/, 'messages', 'Part of a United States military network that passes data between satellites.'],
  [/^ES'HAIL/, 'messages', 'A Qatari television satellite that also carries an amateur radio relay.'],
  [/^KORSAT/, 'other', 'A South Korean satellite.'],
  [/OSCAR|^AMSAT/, 'messages', 'An amateur radio satellite. Radio hobbyists use satellites like this to talk across the world.'],

  [/^SWARM [A-C]/, 'science', 'One of three European satellites that map Earth’s magnetic field.'],
  [/^LARES/, 'science', 'A heavy metal ball covered in mirrors. Lasers measure its orbit to test Einstein’s theory of gravity.'],
  [/^EXPLORER|^IMAGE$/, 'science', 'A NASA satellite that studied the space around Earth and its magnetic field.'],
  [/^EZIE/, 'science', 'One of three small NASA satellites that study the electric currents behind the northern lights.'],
  [/^PROBA/, 'science', 'A small European satellite that tests new technology and observes the Earth or the Sun.'],
  [/^ZHANGHENG/, 'science', 'A Chinese satellite that looks for electromagnetic signs of earthquakes.'],
  [/^IONOSFERA/, 'science', 'A Russian satellite that studies the electrically charged upper air.'],
  [/^BRITE|^TUGSAT|^UNIBRITE/, 'science', 'A small telescope that measures the changing light of bright stars.'],
  [/^DAQI/, 'science', 'A Chinese satellite that measures air pollution and greenhouse gases.'],
  [/^SJ|^SHIJIAN/, 'science', 'A Chinese satellite that tests new technology. Shijian means “practice”.'],
  [/^ION[ -]/, 'other', 'A D-Orbit carrier that releases smaller satellites into their own orbits, like a space taxi.'],
  [/^VIGORIDE|^ORBITER|^IMPULSE/, 'other', 'A space tug that carries smaller satellites to their own orbits.'],
  [/^YAM/, 'other', 'A Loft Orbital satellite that carries instruments for several customers at once.'],
  [/^BLACKJACK/, 'other', 'A United States military test of small satellites in low orbit.'],
  [/^COSMOS/, 'other', 'A Russian or Soviet government satellite. “Cosmos” is used for many different missions, so its exact job is often not announced.'],
  [/^USA |^OPS /, 'other', 'A United States military satellite. Its details are often not public.'],
  [/CUBESAT|^CUTE|^UWE|^VELOX|^NETSAT|^STARS|^AEROCUBE|^PICO/, 'other', 'A small research satellite, used to test ideas cheaply or to train students.'],
  [/^OBJECT |^UNKNOWN/, 'other', 'One of several objects from the same launch. It is tracked, but this list does not say which satellite it is.'],
];

export function classify(name) {
  const upper = name.toUpperCase();
  const rule = RULES.find(([pattern]) => pattern.test(upper));
  return { kind: rule?.[1] ?? 'other', purpose: rule?.[2] ?? '' };
}

// Satellites worth a label of their own in space and on the map.
export const FEATURED = {
  25544: 'ISS', 48274: 'Tiangong', 20580: 'Hubble', 'GOES 19': 'GOES 19', 'NOAA 21': 'NOAA 21', 'LANDSAT 9': 'Landsat 9', TERRA: 'Terra',
  'JASON 3': 'Jason 3', 'METEOSAT 10 (MSG 3)': 'Meteosat 10', 'SWARM A': 'Swarm A', 'STARLINK-4362': 'Starlink', 'BEIDOU 13': 'BeiDou',
  'NAVSTAR 59 (USA 192)': 'GPS', 'INMARSAT 4-F1': 'Inmarsat', 'LARES-2': 'LARES 2', 'ICEYE-X2': 'ICEYE-X2', 'OSCAR 7': 'AMSAT-OSCAR 7', 'PRSS 1': 'PRSS-1',
};

// Extra details saved from the SatNOGS database: id -> [other names, launch date, countries, website]
let details = null;
export function loadDetails() {
  details ??= fetch('/satellite-info.json')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .catch(() => {
      details = null;
      return {};
    });
  return details;
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
function countryNames(codes) {
  return (codes ?? '').split(',').map((code) => {
    try {
      return regions.of(code.trim());
    } catch {
      return '';
    }
  }).filter(Boolean).join(', ');
}

function orbitName(height, perDay, tilt, stretched) {
  if (stretched) return 'Long stretched loop';
  if (perDay > 0.99 && perDay < 1.01) return tilt < 8 ? 'Fixed above the equator' : 'One loop a day';
  if (height < 2000) return tilt > 80 && tilt < 100 ? 'Low, over the poles' : 'Low orbit';
  return 'Medium or high orbit';
}

// Everything the information panel shows about one satellite.
export function describe(sat, detail = []) {
  const [otherNames, date, countries, website] = detail;
  const { rec } = sat;
  const perDay = (rec.no * 1440) / (2 * Math.PI);
  const minutes = 1440 / perDay;
  const radius = Math.cbrt(398600.4418 * ((minutes * 60) / (2 * Math.PI)) ** 2);
  const low = radius * (1 - rec.ecco) - 6378;
  const high = radius * (1 + rec.ecco) - 6378;
  const tilt = (rec.inclo * 180) / Math.PI;
  const km = (v) => Math.round(v).toLocaleString('en');
  const country = countryNames(countries);
  // The date is used only if it agrees with the year in the official launch number.
  const launched = date && (!sat.year || date.startsWith(String(sat.year)))
    ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : sat.year ? String(sat.year) : '';
  const { kind, purpose } = classify(sat.name);
  const exact = launched.length > 4;
  const age = exact ? Math.floor((Date.now() - new Date(date)) / 31557600000) : 0;
  return {
    name: sat.label ?? sat.name,
    type: KINDS[kind].name,
    fact: purpose || `The public lists do not say what ${sat.name} is for. Its orbit below is measured by tracking stations.`,
    website: /^https?:\/\//i.test(website ?? '') ? website : '',
    stats: {
      ...(sat.label && sat.label !== sat.name && { 'Catalogue name': sat.name }),
      ...(otherNames && { 'Also called': otherNames }),
      ...(country && { Country: country }),
      ...(launched && { Launched: launched, ...(age > 1 && { Age: `${age} years in space` }) }),
      Orbit: orbitName(low, perDay, tilt, rec.ecco > 0.25),
      Height: high - low < 40 ? `${km((low + high) / 2)} km` : `${km(low)}–${km(high)} km`,
      'One lap': minutes < 200 ? `${Math.round(minutes)} minutes` : `${(minutes / 60).toFixed(1)} hours`,
      'Laps a day': perDay.toFixed(1),
      Tilt: `${tilt.toFixed(1)}° to the equator`,
      'Catalogue number': String(sat.id),
    },
  };
}
