// Terrain types and every price used by track building (DESIGN.md §1–3).

export const T = {
  Ocean: 0,
  Lake: 1,
  River: 2,
  Clear: 3,
  Woods: 4,
  Hills: 5,
  Mountains: 6,
  Town: 7,
} as const;
export type TerrainId = (typeof T)[keyof typeof T];

export interface TerrainInfo {
  name: string;
  /** Track cost per square (about 2.8 km), in dollars. 0 for water: see COST for bridges. */
  cost: number;
  /** Height step used for grades: 0 lowland, 1 hills, 2 mountains. */
  level: number;
  /** Any water, including rivers. */
  water: boolean;
  /** Ocean and lakes: no track at all. */
  openWater: boolean;
}

export const TERRAIN: Record<TerrainId, TerrainInfo> = {
  [T.Ocean]: { name: 'Ocean', cost: 0, level: 0, water: true, openWater: true },
  [T.Lake]: { name: 'Lake', cost: 0, level: 0, water: true, openWater: true },
  [T.River]: { name: 'River', cost: 0, level: 0, water: true, openWater: false },
  [T.Clear]: { name: 'Clear / farmland', cost: 2_000, level: 0, water: false, openWater: false },
  [T.Woods]: { name: 'Woods', cost: 3_500, level: 0, water: false, openWater: false },
  [T.Hills]: { name: 'Hills', cost: 6_000, level: 1, water: false, openWater: false },
  [T.Mountains]: { name: 'Mountains', cost: 12_500, level: 2, water: false, openWater: false },
  [T.Town]: { name: 'Town (land purchase)', cost: 10_000, level: 0, water: false, openWater: false },
};

export const COST = {
  /** Per river square. A river is one square wide, so this is the price of a crossing, as before. Cheap, but can wash out in floods (milestone 5). */
  woodenBridge: 20_000,
  /** Per river square. Never fails. */
  stoneBridge: 60_000,
  /** Per square of bay, harbour or lake ($27,000 a km): always stone, and at most MAX_OPEN_WATER_SPAN in a row. */
  openWaterBridge: 75_000,
  /** Per mountain square ($9,000 a km). Flat: no steep grade. */
  tunnel: 25_000,
  /** A diagonal step is longer, so it costs more. */
  diagonalFactor: 1.4,
  /** Share of the build cost returned when track is removed. */
  refundRate: 0.3,
  startingCash: 1_000_000,
} as const;
