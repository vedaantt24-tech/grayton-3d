// Grayton — project data. A client brief changes this file (and the Blender scripts), nothing else.

export const PROJECT = {
  name: 'Grayton',
  tagline: 'Four towers. One bloom.',
  siteAcres: 3,
};

export const FLOOR_H = 3.4;
export const LOBBY_H = 6.0;
export const HALO_FLOOR = 11;
export const SKY_GARDENS = [7, 19]; // double-height gardens occupy g and g+1

export const WINGS = [
  { id: 'A', name: 'Aurora',    floors: 20, angleDeg: 225, facing: 'North-west · lagoon views' },
  { id: 'B', name: 'Belvedere', floors: 24, angleDeg: 315, facing: 'North-east · sunrise & lagoon' },
  { id: 'C', name: 'Cascade',   floors: 28, angleDeg: 45,  facing: 'South-east · arrival garden' },
  { id: 'D', name: 'Dune',      floors: 32, angleDeg: 135, facing: 'South-west · sunsets & courts' },
];

export const UNIT_TYPES = {
  S3: { name: '3 BHK Sky Residence', area: 2583, beds: 3, baths: 3, priceCr: 4.8, deck: 'Sky deck with plunge pool' },
  G4: { name: '4 BHK Grand Residence', area: 2950, beds: 4, baths: 4, priceCr: 6.9, deck: 'Wraparound deck' },
  L2: { name: '2.5 BHK Lagoon Suite', area: 1640, beds: 2, baths: 2, priceCr: 3.4, deck: 'Garden balcony' },
  PH: { name: 'Duplex Penthouse', area: 6200, beds: 5, baths: 6, priceCr: 18.5, deck: 'Private rooftop pool' },
};

export function floorKind(wingIndex, floor) {
  const n = WINGS[wingIndex].floors;
  if (floor === 0) return 'lobby';
  if (floor === HALO_FLOOR) return 'halo';
  for (const g of SKY_GARDENS) if (g + 1 < n - 2 && (floor === g || floor === g + 1)) return 'garden';
  if (floor === n - 1) return 'penthouse';
  return 'residential';
}

function hash(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function unitsOnFloor(wingIndex, floor) {
  const wing = WINGS[wingIndex];
  const kind = floorKind(wingIndex, floor);
  if (kind === 'lobby' || kind === 'halo' || kind === 'garden') return [];
  if (kind === 'penthouse') {
    return [{ code: `${wing.id}-PH`, type: 'PH', status: hash(wingIndex, floor, 9) > 0.5 ? 'Available' : 'Reserved', facing: 'All sides', premium: 1 }];
  }
  const types = ['S3', 'G4', 'L2', 'S3'];
  const facings = ['Lagoon', 'Garden', 'Skyline', 'Courtyard'];
  return types.map((t, i) => {
    const r = hash(wingIndex + 1, floor + 3, i + 7);
    const status = r < 0.42 ? 'Sold' : r < 0.58 ? 'Reserved' : 'Available';
    return { code: `${wing.id}-${String(floor).padStart(2, '0')}0${i + 1}`, type: t, status, facing: facings[i], premium: 1 + floor * 0.012 };
  });
}

export const formatPrice = (cr) => `₹ ${cr.toFixed(2)} Cr`;

// Amenity views (Blender shot names) and where their pins sit on the aerial (three.js coords: x, height, z-south)
export const AMENITIES = [
  { id: 'lagoon', name: 'Lagoon Pool', text: 'A 60 m free-form lagoon with sun-deck, cabanas and loungers under jacaranda shade.', pin: [0, 1, -36] },
  { id: 'halo', name: 'The Halo', text: 'A 200 m glass sky-ring at level 11 linking all four wings — residents’ lounge, gym and a rooftop running track.', pin: [0, 46, 32] },
  { id: 'clubhouse', name: 'Clubhouse Pavilion', text: 'Glass pavilion beneath a floating disc roof, ringed by a reflecting pond.', pin: [0, 6, 0] },
  { id: 'play', name: 'Kids Play Garden', text: 'Soft-fall play lawn with slides, swings and a splash pad.', pin: [41, 1, 0] },
  { id: 'court', name: 'Tennis Court', text: 'Floodlit championship court with spectator lawn.', pin: [-41, 1, 0] },
  { id: 'arrival', name: 'Arrival Court', text: 'Sculpted water-feature drop-off with porte-cochère and stone gate.', pin: [0, 2, 42] },
];

export const ROOM_VIEWS = [
  { id: 'living', room: 1, name: 'Living Room', sub: 'Cove-lit lounge · Italian marble · floor-to-ceiling glass', pano: 'pano_living' },
  { id: 'kitchen', room: 2, name: 'Kitchen & Dining', sub: 'Charcoal cabinetry · smoked-oak island · 6-seat dining', pano: 'pano_kitchen' },
  { id: 'master', room: 3, name: 'Master Suite', sub: 'Wood-wrapped headboard wall · floating bed with LED glow', pano: 'pano_master' },
  { id: 'bath', room: 4, name: 'Master Bath', sub: 'Freestanding tub · twin vanity · walk-in rain shower', pano: 'pano_bath' },
  { id: 'deck', room: 5, name: 'Sky Deck', sub: 'Private plunge pool 57 m above the gardens', pano: 'pano_deck' },
  { id: 'bed2', room: 6, name: 'Bedroom 2', sub: 'Guest suite · oak floor · built-in desk & wardrobe', pano: 'pano_bed2' },
  { id: 'study', room: 7, name: 'Study / Bed 3', sub: 'Quiet work & guest suite · oak finish · window view', pano: 'pano_study' },
  { id: 'bath2', room: 9, name: 'Bath 2', sub: 'Marble tiles · walk-in glass shower · floating vanity', pano: 'pano_bath2' },
];

// Which times of day were rendered for each view
export const AVAIL = {
  hero: ['golden', 'day', 'night'], aerial: ['golden', 'night'],
  cutaway: ['golden', 'night'], cutaway_roof: ['golden', 'night'],
  living: ['day', 'night'], kitchen: ['day', 'night'], master: ['day', 'night'], bath: ['day', 'night'], deck: ['day', 'night'],
  bed2: ['day'], bath2: ['day'], study: ['day'],
  lagoon: ['golden', 'night'], halo: ['golden', 'night'], clubhouse: ['golden', 'night'], arrival: ['golden', 'night'], play: ['golden'], court: ['golden'],
  pano_living: ['day', 'night'], pano_kitchen: ['day', 'night'], pano_master: ['day', 'night'], pano_deck: ['day', 'night'], pano_bath: ['day'], pano_foyer: ['day'],
  pano_bed2: ['day'], pano_bath2: ['day'], pano_study: ['day'],
  pano_arrival: ['day'], pano_lagoon: ['day'], pano_garden: ['day'],
};

// 360° tour graph. Positions are plan metres (apartment plan for home, campus plan for grounds).
// look = opening direction in degrees (0 = toward the glass facade / north, 90 = right of it); links = where you can walk next.
export const TOURS = {
  home: [
    { id: 'pano_foyer', name: 'Foyer', at: [8.5, 9.6], look: 0, links: ['pano_living', 'pano_kitchen', 'pano_bed2', 'pano_bath2', 'pano_study'] },
    { id: 'pano_living', name: 'Living', at: [4.6, 4.3], look: -20, links: ['pano_foyer', 'pano_kitchen', 'pano_deck', 'pano_bed2'] },
    { id: 'pano_kitchen', name: 'Kitchen', at: [9.6, 4.1], look: 128, links: ['pano_living', 'pano_foyer', 'pano_master', 'pano_study'] },
    { id: 'pano_master', name: 'Master Suite', at: [17.0, 3.0], look: 180, links: ['pano_kitchen', 'pano_bath', 'pano_deck'] },
    { id: 'pano_bath', name: 'Master Bath', at: [16.4, 9.3], look: -80, links: ['pano_master'] },
    { id: 'pano_bed2', name: 'Bedroom 2', at: [3.1, 9.6], look: -130, links: ['pano_living', 'pano_foyer'] },
    { id: 'pano_bath2', name: 'Bath 2', at: [5.75, 9.8], look: 180, links: ['pano_foyer'] },
    { id: 'pano_study', name: 'Study / Bed 3', at: [12.0, 9.75], look: 140, links: ['pano_kitchen', 'pano_foyer'] },
    { id: 'pano_deck', name: 'Sky Deck', at: [9.5, -1.5], look: 70, links: ['pano_living', 'pano_master'] },
  ],
  grounds: [
    { id: 'pano_arrival', name: 'Arrival Court', at: [0, 60], look: 0, links: ['pano_garden'] },
    { id: 'pano_garden', name: 'East Garden', at: [23.5, 2.5], look: -90, links: ['pano_arrival', 'pano_lagoon'] },
    { id: 'pano_lagoon', name: 'Lagoon Deck', at: [2, -23.5], look: 0, links: ['pano_garden'] },
  ],
};
