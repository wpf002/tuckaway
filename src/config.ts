// World layout: a square lattice of roads. A road runs along every third tile line.
export const TILE = 8;
export const GRID = 19;
export const STEP = 3;
export const NODES = 7; // intersections per side
export const NODE_GAP = TILE * STEP; // 24 units between intersections
export const BLOCKS = NODES - 1;
export const BOUND = 84; // how far a vehicle may stray from the town centre

export const PAL = {
  skyDay: 0xbfe3f2,
  skyDusk: 0xf6b58c,
  skyNight: 0x23264a,
  grass: 0xb4d99a,
  lawn: [0xc3e2a6, 0xaad391, 0xbadc9a],
  hill: 0x93c489,
  road: 0x5b5672,
  walk: 0xefe4d0,
  dash: 0xffd766,
  zebra: 0xfff7e6,
  cream: 0xfff6e4,
  ink: 0x3a2a4d,
  tangerine: 0xff8a3d,
  teal: 0x1fa89a,
  raspberry: 0xe0567a,
  periwinkle: 0x7b8ff0,
  butter: 0xffd45e,
  lilac: 0xb79be8,
  red: 0xe8473f,
  navy: 0x34437a,
  green: 0x4fae5b,
  leaf: [0x5fb86a, 0x4aa35c, 0x79c46f],
  pine: 0x3f8f63,
  trunk: 0x8a5a3c,
  water: 0x6cc5e8,
  glass: 0xcfeaf7,
  tire: 0x2f2940,
  snow: 0xffffff,
  house: [0xf7c59f, 0xf2e2b8, 0xbfe0d8, 0xf4b6c2, 0xcdd5f5, 0xfbe7a1],
  roof: [0xc9573f, 0x5b3b6e, 0x34437a, 0x2f8f83, 0xd98a2b, 0x7a4a2e],
  tower: [0x7fc6d6, 0xf4978e, 0x9aa8f0, 0xf6c768, 0x8fd3a6, 0xd9a5e0],
} as const;

export type VehicleId =
  | 'fire'
  | 'tow'
  | 'ambulance'
  | 'recycle'
  | 'digger'
  | 'plow'
  | 'heli'
  | 'patrol';

export type SiteId = 'fire' | 'garage' | 'clinic' | 'depot' | 'park' | 'helipad' | 'patrol' | 'school';

export interface VehicleDef {
  id: VehicleId;
  name: string;
  blurb: string;
  home: SiteId;
  flies?: boolean;
  siren?: boolean;
  /** Signature paint, used to tint its garage card and the HUD while driving it. */
  colour: string;
}

export const VEHICLES: VehicleDef[] = [
  { id: 'fire', name: 'Fire Engine', blurb: 'Puts Out Fires', home: 'fire', siren: true, colour: '#e8473f' },
  { id: 'tow', name: 'Tow Truck', blurb: 'Tows Broken Cars', home: 'garage', colour: '#f07a2a' },
  { id: 'ambulance', name: 'Ambulance', blurb: 'Helps Sick Teddies', home: 'clinic', siren: true, colour: '#e0567a' },
  { id: 'recycle', name: 'Bin Truck', blurb: 'Empties The Bins', home: 'depot', colour: '#3f9e54' },
  { id: 'digger', name: 'Digger', blurb: 'Clears The Rocks', home: 'school', colour: '#e5a823' },
  { id: 'plow', name: 'Snowplow', blurb: 'Clears The Snow', home: 'depot', colour: '#6a7fe6' },
  { id: 'heli', name: 'Helicopter', blurb: 'Rescues Kittens', home: 'helipad', flies: true, colour: '#1fa89a' },
  { id: 'patrol', name: 'Patrol Car', blurb: 'Helps Ducks Cross', home: 'patrol', siren: true, colour: '#34437a' },
];

export const VEHICLE_IDS = VEHICLES.map((v) => v.id);
