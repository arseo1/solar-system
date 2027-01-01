// Real figures are used for the info panel and for orbital periods.
// `radius` and `distance` are scene units, compressed so everything fits on screen:
// at true scale the planets would be invisible specks.
export const SUN = {
  id: 'sun',
  name: 'Sun',
  coldest: ['3,500 °C','sunspots'],
  hottest: ['15 million °C','core'],
  gravity: '274 m/s²',
  air: 'Hydrogen and helium plasma',
  type: 'Star',
  radius: 5,
  spinDays: 27,
  kms: 230,
  stats: {
    'Speed around galaxy': '~230 km/s',
    Diameter: '1,392,700 km',
    'Surface temp': '5,500 °C',
    'Corona temp': '1–3 million °C',
    Age: '4.6 billion years',
    Rotation: '~27 days',
  },
  fact: 'The Sun holds 99.8% of all the mass in the solar system. About 1.3 million Earths would fit inside it.',
};

export const PLANETS = [
  {
    id: 'mercury',
    name: 'Mercury',
    coldest: ['−180 °C','night side'],
    hottest: ['430 °C','day side'],
    gravity: '3.7 m/s²',
    air: 'Almost none',
    kms: 47.4, // mean orbital speed
    spinSpeed: '10.9 km/h', // at the equator
    type: 'Rocky planet',
    radius: 0.5,
    distance: 10,
    periodDays: 88,
    spinDays: 58.6,
    tilt: 0.03,
    stats: {
      Diameter: '4,879 km',
      'From Sun': '57.9 million km',
      Year: '88 Earth days',
      Day: '58.6 Earth days',
      Moons: '0',
    },
    fact: 'Mercury is the fastest planet, racing around the Sun at about 47 km every second.',
  },
  {
    id: 'venus',
    name: 'Venus',
    coldest: ['~380 °C','highest mountains'],
    hottest: ['~470 °C','lowlands'],
    gravity: '8.9 m/s²',
    air: 'Thick carbon dioxide',
    kms: 35, // mean orbital speed
    spinSpeed: '6.5 km/h', // at the equator
    type: 'Rocky planet',
    radius: 0.9,
    distance: 14.5,
    periodDays: 224.7,
    spinDays: -243,
    tilt: 2.6,
    stats: {
      Diameter: '12,104 km',
      'From Sun': '108.2 million km',
      Year: '225 Earth days',
      Day: '243 Earth days',
      Moons: '0',
    },
    fact: 'Venus spins backwards, and so slowly that one day there lasts longer than its year. It is also the hottest planet, at around 465 °C.',
  },
  {
    id: 'earth',
    name: 'Earth',
    coldest: ['−89 °C','Antarctica, 1983'],
    hottest: ['57 °C','Death Valley, 1913'],
    gravity: '9.8 m/s²',
    air: 'Nitrogen and oxygen',
    kms: 29.8, // mean orbital speed
    spinSpeed: '1,670 km/h', // at the equator
    type: 'Rocky planet',
    radius: 1,
    distance: 20,
    periodDays: 365.25,
    spinDays: 1,
    tilt: 23.4,
    moon: true,
    stats: {
      Diameter: '12,742 km',
      'From Sun': '149.6 million km',
      Year: '365.25 days',
      Day: '24 hours',
      Moons: '1',
    },
    fact: 'Earth is the only world known to have liquid water on its surface, and the only one known to support life.',
  },
  {
    id: 'mars',
    name: 'Mars',
    // name, drawn radius, drawn distance, days per orbit (negative = backwards), colour
    moons: [
      ['Phobos', 0.06, 1, 0.32, '#9a8878'],
      ['Deimos', 0.045, 1.35, 1.26, '#a89a8a'],
    ],
    coldest: ['−153 °C','polar winter'],
    hottest: ['20 °C','equator at noon'],
    gravity: '3.7 m/s²',
    air: 'Thin carbon dioxide',
    kms: 24.1, // mean orbital speed
    spinSpeed: '868 km/h', // at the equator
    type: 'Rocky planet',
    radius: 0.65,
    distance: 26,
    periodDays: 687,
    spinDays: 1.03,
    tilt: 25.2,
    stats: {
      Diameter: '6,779 km',
      'From Sun': '227.9 million km',
      Year: '687 Earth days',
      Day: '24.6 hours',
      Moons: '2',
    },
    fact: 'Mars is home to Olympus Mons, the tallest volcano in the solar system, nearly three times the height of Mount Everest.',
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    // name, drawn radius, drawn distance, days per orbit (negative = backwards), colour
    moons: [
      ['Io', 0.16, 3.6, 1.77, '#f0d860'],
      ['Europa', 0.14, 4.3, 3.55, '#e8dccb'],
      ['Ganymede', 0.23, 5.1, 7.15, '#a89c8c'],
      ['Callisto', 0.21, 6, 16.7, '#7c7166'],
    ],
    coldest: ['−145 °C','cloud tops'],
    hottest: ['~20,000 °C','core, estimated'],
    gravity: '24.8 m/s²',
    air: 'Hydrogen and helium',
    kms: 13.1, // mean orbital speed
    spinSpeed: '~45,000 km/h', // at the equator
    type: 'Gas giant',
    radius: 2.8,
    distance: 38,
    periodDays: 4333,
    spinDays: 0.41,
    tilt: 3.1,
    stats: {
      Diameter: '139,820 km',
      'From Sun': '778.5 million km',
      Year: '11.9 Earth years',
      Day: '9.9 hours',
      Moons: '95+',
    },
    fact: 'Jupiter’s Great Red Spot is a storm wider than Earth that has been raging for at least 190 years.',
  },
  {
    id: 'saturn',
    name: 'Saturn',
    // name, drawn radius, drawn distance, days per orbit (negative = backwards), colour
    moons: [
      ['Titan', 0.23, 6.5, 15.9, '#e0a94a'],
      ['Rhea', 0.1, 5.9, 4.5, '#c9c9c9'],
    ],
    coldest: ['−178 °C','cloud tops'],
    hottest: ['~11,700 °C','core, estimated'],
    gravity: '10.4 m/s²',
    air: 'Hydrogen and helium',
    kms: 9.7, // mean orbital speed
    spinSpeed: '~35,000 km/h', // at the equator
    type: 'Gas giant',
    radius: 2.4,
    distance: 51,
    periodDays: 10759,
    spinDays: 0.45,
    tilt: 26.7,
    rings: true,
    stats: {
      Diameter: '116,460 km',
      'From Sun': '1.43 billion km',
      Year: '29.5 Earth years',
      Day: '10.7 hours',
      Moons: '140+',
    },
    fact: 'Saturn’s rings stretch about 280,000 km across, yet in most places they are only around 10 metres thick.',
  },
  {
    id: 'uranus',
    name: 'Uranus',
    // name, drawn radius, drawn distance, days per orbit (negative = backwards), colour
    moons: [
      ['Titania', 0.1, 2.7, 8.7, '#b9b0a8'],
      ['Oberon', 0.1, 3.2, 13.5, '#a39a94'],
    ],
    coldest: ['−224 °C','upper atmosphere'],
    hottest: ['~4,700 °C','core, estimated'],
    gravity: '8.9 m/s²',
    air: 'Hydrogen, helium, methane',
    kms: 6.8, // mean orbital speed
    spinSpeed: '~9,300 km/h', // at the equator
    type: 'Ice giant',
    radius: 1.6,
    distance: 63,
    periodDays: 30687,
    spinDays: -0.72,
    tilt: 97.8,
    stats: {
      Diameter: '50,724 km',
      'From Sun': '2.87 billion km',
      Year: '84 Earth years',
      Day: '17.2 hours',
      Moons: '28+',
    },
    fact: 'Uranus is tipped over on its side, so it rolls around the Sun like a ball rather than spinning like a top.',
  },
  {
    id: 'neptune',
    name: 'Neptune',
    // name, drawn radius, drawn distance, days per orbit (negative = backwards), colour
    moons: [
      ['Triton', 0.16, 2.6, -5.88, '#e6d3cb'],
    ],
    coldest: ['−218 °C','upper atmosphere'],
    hottest: ['~5,100 °C','core, estimated'],
    gravity: '11.2 m/s²',
    air: 'Hydrogen, helium, methane',
    kms: 5.4, // mean orbital speed
    spinSpeed: '~9,700 km/h', // at the equator
    type: 'Ice giant',
    radius: 1.55,
    distance: 74,
    periodDays: 60190,
    spinDays: 0.67,
    tilt: 28.3,
    stats: {
      Diameter: '49,244 km',
      'From Sun': '4.5 billion km',
      Year: '165 Earth years',
      Day: '16.1 hours',
      Moons: '16',
    },
    fact: 'Neptune has the fastest winds in the solar system, reaching about 2,000 km/h.',
  },
];
