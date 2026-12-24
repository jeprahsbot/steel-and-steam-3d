// Units (DESIGN.md, "Units"): the map is drawn in squares; every rule is stated in km and km/h.

/** Map squares to one degree of latitude. */
export const TILES_PER_DEGREE = 40;
/** How many squares there are now for each square of the first maps (20 to a degree). */
export const SCALE = TILES_PER_DEGREE / 20;
/** Kilometres across one square: about 2.8 km. */
export const KM_PER_TILE = 111.2 / TILES_PER_DEGREE;

export const tilesToKm = (tiles: number): number => tiles * KM_PER_TILE;
export const kmToTiles = (km: number): number => km / KM_PER_TILE;
/** A distance in km as a whole number of squares, at least 1. */
export const kmToReach = (km: number): number => Math.max(1, Math.round(km / KM_PER_TILE));

/** Game time: km a train covers in one game day for each km/h of its speed. */
export const KM_PER_KMH_DAY = 0.1728;
/** The same, in squares. */
export const TILES_PER_KMH_DAY = KM_PER_KMH_DAY / KM_PER_TILE;

export const formatKm = (km: number): string => `${km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString('en-US')} km`;
