// Simplified real geography of the US East Coast, as longitude/latitude.
// Traced by hand at game scale (about 5 km a tile): good enough to recognise,
// not a survey. Map: North Carolina to Maine, Ohio to Cape Cod.

export type LonLat = readonly [number, number];

export const BOUNDS = { lonMin: -82.0, lonMax: -69.5, latMin: 35.5, latMax: 45.0 } as const;

/** The mainland outline. Everything outside it is Atlantic Ocean. */
export const LAND: LonLat[] = [
  [-83.0, 34.5], [-75.5, 34.5], [-75.47, 35.25], [-75.55, 35.6], [-75.68, 36.0], [-75.82, 36.4],
  [-75.95, 36.9], [-75.97, 37.12], [-75.75, 37.4], [-75.55, 37.75], [-75.35, 38.0], [-75.15, 38.25],
  [-75.06, 38.45], [-75.07, 38.78], [-74.96, 38.93], [-74.75, 39.1], [-74.45, 39.35], [-74.2, 39.65],
  [-74.05, 40.0], [-73.98, 40.45],
  // Long Island: south shore east to Montauk, back along the north shore.
  [-73.95, 40.57], [-73.5, 40.6], [-73.0, 40.68], [-72.5, 40.82], [-72.0, 40.98], [-71.86, 41.07],
  [-72.3, 41.15], [-72.7, 40.97], [-73.1, 40.93], [-73.5, 40.9], [-73.78, 40.82],
  // Connecticut and Rhode Island shore.
  [-73.65, 40.98], [-73.3, 41.1], [-72.9, 41.25], [-72.5, 41.27], [-72.1, 41.32], [-71.85, 41.33],
  [-71.5, 41.37], [-71.4, 41.47], [-71.12, 41.5], [-70.95, 41.52], [-70.67, 41.54],
  // Cape Cod.
  [-70.3, 41.62], [-69.95, 41.67], [-69.93, 41.85], [-70.0, 42.0], [-70.2, 42.08], [-70.07, 41.95],
  [-70.1, 41.78], [-70.5, 41.76], [-70.62, 41.96],
  // Massachusetts Bay to Maine.
  [-70.75, 42.15], [-71.03, 42.32], [-70.9, 42.45], [-70.6, 42.65], [-70.8, 42.8], [-70.7, 43.07],
  [-70.5, 43.35], [-70.25, 43.62], [-69.95, 43.8], [-69.5, 43.88], [-69.0, 44.0],
  [-69.0, 46.0], [-83.0, 46.0],
];

export interface WaterBody {
  name: string;
  kind: 'bay' | 'lake';
  pts: LonLat[];
}

/** Water inside the mainland outline. */
export const WATER: WaterBody[] = [
  {
    name: 'Chesapeake Bay',
    kind: 'bay',
    pts: [
      [-75.85, 36.93], [-75.85, 37.12], [-76.0, 37.5], [-75.95, 37.9], [-76.05, 38.2], [-76.25, 38.6],
      [-76.2, 38.95], [-76.1, 39.3], [-76.02, 39.57], [-76.25, 39.42], [-76.45, 39.2], [-76.5, 38.8],
      [-76.45, 38.4], [-76.32, 38.05], [-76.3, 37.6], [-76.35, 37.2], [-76.3, 36.95],
    ],
  },
  {
    name: 'Delaware Bay',
    kind: 'bay',
    pts: [
      [-75.15, 38.75], [-74.88, 38.9], [-74.95, 39.05], [-75.15, 39.25], [-75.4, 39.42], [-75.53, 39.6],
      [-75.6, 39.55], [-75.45, 39.3], [-75.35, 39.05], [-75.2, 38.82],
    ],
  },
  {
    name: 'New York Harbor',
    kind: 'bay',
    pts: [
      [-74.28, 40.47], [-74.0, 40.42], [-73.96, 40.56], [-74.03, 40.62], [-74.04, 40.69], [-74.08, 40.66],
      [-74.12, 40.6], [-74.25, 40.53],
    ],
  },
  {
    name: 'Pamlico and Albemarle Sounds',
    kind: 'bay',
    pts: [
      [-76.9, 34.8], [-75.62, 34.8], [-75.62, 35.55], [-75.75, 36.0], [-75.9, 36.35], [-76.05, 36.2],
      [-76.7, 36.1], [-76.6, 35.9], [-76.0, 35.85], [-76.4, 35.4], [-76.9, 35.3],
    ],
  },
  {
    name: 'Narragansett Bay',
    kind: 'bay',
    pts: [[-71.45, 41.42], [-71.33, 41.45], [-71.2, 41.65], [-71.38, 41.82], [-71.45, 41.65]],
  },
  {
    name: 'Buzzards Bay',
    kind: 'bay',
    pts: [[-71.05, 41.48], [-70.67, 41.52], [-70.65, 41.74], [-70.95, 41.62]],
  },
  {
    name: 'Lake Erie',
    kind: 'lake',
    pts: [
      [-83.0, 41.45], [-82.5, 41.4], [-81.7, 41.5], [-81.0, 41.75], [-80.5, 41.93], [-80.0, 42.13],
      [-79.5, 42.4], [-78.92, 42.78], [-79.2, 42.88], [-80.0, 42.62], [-80.6, 42.55], [-81.2, 42.5],
      [-81.8, 42.28], [-82.5, 42.0], [-83.0, 41.95],
    ],
  },
  {
    name: 'Lake Ontario',
    kind: 'lake',
    pts: [
      [-79.85, 43.28], [-79.2, 43.2], [-78.0, 43.36], [-77.0, 43.28], [-76.3, 43.5], [-76.2, 43.95],
      [-76.5, 44.15], [-77.2, 43.98], [-78.5, 43.95], [-79.4, 43.67], [-79.8, 43.45],
    ],
  },
  {
    name: 'Lake Champlain',
    kind: 'lake',
    pts: [
      [-73.42, 43.58], [-73.33, 43.58], [-73.28, 44.1], [-73.22, 44.5], [-73.2, 45.05], [-73.35, 45.05],
      [-73.42, 44.5], [-73.42, 44.0],
    ],
  },
];

export interface RiverLine {
  name: string;
  /** From the source to the mouth. */
  pts: LonLat[];
}

export const RIVERS: RiverLine[] = [
  { name: 'Hudson', pts: [[-74.05, 43.95], [-73.72, 43.3], [-73.68, 42.78], [-73.75, 42.62], [-73.93, 42.1], [-73.95, 41.6], [-73.93, 41.15], [-74.02, 40.72]] },
  { name: 'Mohawk', pts: [[-75.45, 43.22], [-75.0, 43.05], [-74.5, 42.95], [-74.0, 42.85], [-73.7, 42.78]] },
  { name: 'Connecticut', pts: [[-71.45, 45.0], [-71.9, 44.45], [-72.2, 43.9], [-72.4, 43.4], [-72.55, 42.8], [-72.6, 42.2], [-72.65, 41.75], [-72.5, 41.5], [-72.35, 41.28]] },
  { name: 'Housatonic', pts: [[-73.3, 42.45], [-73.35, 41.9], [-73.2, 41.4], [-73.1, 41.17]] },
  { name: 'Merrimack', pts: [[-71.6, 43.6], [-71.5, 43.2], [-71.45, 42.95], [-71.3, 42.65], [-71.0, 42.78], [-70.82, 42.82]] },
  { name: 'Kennebec', pts: [[-69.85, 45.05], [-69.7, 44.55], [-69.78, 44.1], [-69.8, 43.75]] },
  { name: 'Delaware', pts: [[-75.0, 42.2], [-75.28, 41.95], [-74.95, 41.5], [-74.7, 41.37], [-75.14, 40.97], [-75.2, 40.68], [-74.95, 40.4], [-74.76, 40.22], [-74.95, 40.05], [-75.13, 39.93], [-75.4, 39.82], [-75.53, 39.6]] },
  { name: 'Susquehanna', pts: [[-74.9, 42.7], [-75.4, 42.35], [-75.9, 42.08], [-76.5, 41.97], [-76.2, 41.6], [-75.88, 41.25], [-76.4, 41.0], [-76.8, 40.87], [-76.9, 40.5], [-76.88, 40.27], [-76.5, 39.95], [-76.25, 39.75], [-76.09, 39.55]] },
  { name: 'West Branch Susquehanna', pts: [[-78.6, 40.9], [-78.2, 41.1], [-77.5, 41.2], [-77.0, 41.24], [-76.8, 40.87]] },
  { name: 'Potomac', pts: [[-79.2, 39.1], [-78.75, 39.6], [-78.2, 39.65], [-77.75, 39.32], [-77.4, 39.1], [-77.05, 38.9], [-77.05, 38.7], [-77.25, 38.45], [-76.9, 38.3], [-76.6, 38.17], [-76.3, 38.05]] },
  { name: 'Shenandoah', pts: [[-79.3, 38.1], [-78.8, 38.6], [-78.2, 39.0], [-77.75, 39.32]] },
  { name: 'Rappahannock', pts: [[-78.0, 38.6], [-77.46, 38.3], [-77.0, 38.05], [-76.32, 37.6]] },
  { name: 'James', pts: [[-79.9, 37.75], [-79.4, 37.6], [-78.8, 37.55], [-78.0, 37.6], [-77.43, 37.53], [-77.1, 37.3], [-76.7, 37.2], [-76.4, 36.98]] },
  { name: 'Roanoke', pts: [[-80.1, 37.25], [-79.5, 37.1], [-78.6, 36.65], [-77.6, 36.45], [-77.1, 36.1], [-76.7, 35.95]] },
  { name: 'Allegheny', pts: [[-78.2, 41.95], [-78.7, 42.0], [-79.2, 41.85], [-79.6, 41.45], [-79.75, 41.0], [-79.7, 40.7], [-80.0, 40.45]] },
  { name: 'Monongahela', pts: [[-80.15, 39.45], [-79.95, 39.75], [-79.9, 40.1], [-79.85, 40.35], [-80.0, 40.45]] },
  { name: 'Ohio', pts: [[-80.0, 40.45], [-80.3, 40.65], [-80.6, 40.6], [-80.62, 40.2], [-80.75, 39.85], [-81.2, 39.4], [-81.6, 39.25], [-82.1, 38.95]] },
  { name: 'Kanawha', pts: [[-80.9, 37.7], [-81.2, 38.17], [-81.63, 38.35], [-81.9, 38.6], [-82.2, 38.85]] },
  { name: 'Genesee', pts: [[-78.0, 42.0], [-77.9, 42.6], [-77.62, 43.15], [-77.6, 43.27]] },
  { name: 'Niagara', pts: [[-78.92, 42.85], [-79.05, 43.25]] },
  { name: 'St. Lawrence', pts: [[-76.35, 44.15], [-75.85, 44.4], [-75.4, 44.75], [-74.75, 45.0], [-74.0, 45.3]] },
];

export interface CitySite {
  name: string;
  lon: number;
  lat: number;
  size: 1 | 2 | 3;
}

export const CITIES: CitySite[] = [
  { name: 'New York', lon: -74.0, lat: 40.71, size: 3 },
  { name: 'Philadelphia', lon: -75.16, lat: 39.95, size: 3 },
  { name: 'Boston', lon: -71.06, lat: 42.36, size: 3 },
  { name: 'Baltimore', lon: -76.61, lat: 39.29, size: 3 },
  { name: 'Washington', lon: -77.04, lat: 38.9, size: 2 },
  { name: 'Pittsburgh', lon: -80.0, lat: 40.44, size: 2 },
  { name: 'Richmond', lon: -77.43, lat: 37.54, size: 2 },
  { name: 'Buffalo', lon: -78.88, lat: 42.89, size: 2 },
  { name: 'Albany', lon: -73.76, lat: 42.65, size: 2 },
  { name: 'Providence', lon: -71.41, lat: 41.82, size: 2 },
  { name: 'Cleveland', lon: -81.69, lat: 41.5, size: 2 },
  { name: 'Norfolk', lon: -76.29, lat: 36.85, size: 2 },
  { name: 'Hartford', lon: -72.68, lat: 41.76, size: 2 },
  { name: 'New Haven', lon: -72.93, lat: 41.31, size: 1 },
  { name: 'Springfield', lon: -72.59, lat: 42.1, size: 1 },
  { name: 'Worcester', lon: -71.8, lat: 42.26, size: 1 },
  { name: 'Portland', lon: -70.26, lat: 43.66, size: 1 },
  { name: 'Portsmouth', lon: -70.76, lat: 43.07, size: 1 },
  { name: 'Concord', lon: -71.54, lat: 43.21, size: 1 },
  { name: 'Augusta', lon: -69.78, lat: 44.31, size: 1 },
  { name: 'Burlington', lon: -73.21, lat: 44.48, size: 1 },
  { name: 'Montpelier', lon: -72.58, lat: 44.26, size: 1 },
  { name: 'Rutland', lon: -72.97, lat: 43.61, size: 1 },
  { name: 'Plattsburgh', lon: -73.45, lat: 44.7, size: 1 },
  { name: 'Watertown', lon: -75.91, lat: 43.97, size: 1 },
  { name: 'Syracuse', lon: -76.15, lat: 43.05, size: 1 },
  { name: 'Rochester', lon: -77.61, lat: 43.16, size: 1 },
  { name: 'Utica', lon: -75.23, lat: 43.1, size: 1 },
  { name: 'Ithaca', lon: -76.5, lat: 42.44, size: 1 },
  { name: 'Elmira', lon: -76.81, lat: 42.09, size: 1 },
  { name: 'Binghamton', lon: -75.91, lat: 42.1, size: 1 },
  { name: 'Poughkeepsie', lon: -73.92, lat: 41.7, size: 1 },
  { name: 'Scranton', lon: -75.66, lat: 41.41, size: 1 },
  { name: 'Allentown', lon: -75.47, lat: 40.6, size: 1 },
  { name: 'Reading', lon: -75.93, lat: 40.34, size: 1 },
  { name: 'Lancaster', lon: -76.31, lat: 40.04, size: 1 },
  { name: 'Harrisburg', lon: -76.88, lat: 40.27, size: 1 },
  { name: 'Williamsport', lon: -77.0, lat: 41.24, size: 1 },
  { name: 'Altoona', lon: -78.4, lat: 40.52, size: 1 },
  { name: 'Erie', lon: -80.08, lat: 42.13, size: 1 },
  { name: 'Youngstown', lon: -80.65, lat: 41.1, size: 1 },
  { name: 'Akron', lon: -81.52, lat: 41.08, size: 1 },
  { name: 'Wheeling', lon: -80.72, lat: 40.06, size: 1 },
  { name: 'Morgantown', lon: -79.96, lat: 39.63, size: 1 },
  { name: 'Cumberland', lon: -78.76, lat: 39.65, size: 1 },
  { name: 'Trenton', lon: -74.76, lat: 40.22, size: 1 },
  { name: 'Atlantic City', lon: -74.42, lat: 39.36, size: 1 },
  { name: 'Wilmington', lon: -75.55, lat: 39.74, size: 1 },
  { name: 'Dover', lon: -75.52, lat: 39.16, size: 1 },
  { name: 'Salisbury', lon: -75.6, lat: 38.36, size: 1 },
  { name: 'Annapolis', lon: -76.49, lat: 38.98, size: 1 },
  { name: 'Frederick', lon: -77.41, lat: 39.41, size: 1 },
  { name: 'Winchester', lon: -78.16, lat: 39.19, size: 1 },
  { name: 'Fredericksburg', lon: -77.46, lat: 38.3, size: 1 },
  { name: 'Charlottesville', lon: -78.48, lat: 38.03, size: 1 },
  { name: 'Lynchburg', lon: -79.14, lat: 37.41, size: 1 },
  { name: 'Roanoke', lon: -79.94, lat: 37.27, size: 1 },
  { name: 'Petersburg', lon: -77.4, lat: 37.23, size: 1 },
  { name: 'Charleston', lon: -81.63, lat: 38.35, size: 1 },
  { name: 'Raleigh', lon: -78.64, lat: 35.78, size: 1 },
  { name: 'Durham', lon: -78.9, lat: 35.99, size: 1 },
];

/** A mountain chain: height falls off with distance from the line. Width in degrees. */
export interface Ridge {
  name: string;
  pts: LonLat[];
  width: number;
  height: number;
}

/** A round upland. Radius in degrees. */
export interface Dome {
  name: string;
  lon: number;
  lat: number;
  radius: number;
  height: number;
}

export const RIDGES: Ridge[] = [
  {
    name: 'Appalachian ridges',
    pts: [[-82.2, 36.2], [-81.2, 36.7], [-80.3, 37.3], [-79.6, 38.0], [-79.0, 38.8], [-78.4, 39.6], [-77.9, 40.25], [-77.2, 40.75], [-76.3, 41.1], [-75.6, 41.25]],
    width: 0.95,
    height: 0.9,
  },
  {
    name: 'Blue Ridge',
    pts: [[-81.0, 36.4], [-80.0, 37.0], [-79.2, 37.7], [-78.6, 38.4], [-78.0, 39.1], [-77.6, 39.6]],
    width: 0.3,
    height: 0.75,
  },
  {
    name: 'Allegheny Plateau',
    pts: [[-81.8, 37.6], [-80.8, 38.6], [-80.0, 39.5], [-79.2, 40.6], [-78.4, 41.5], [-77.2, 42.0], [-76.0, 42.3], [-75.2, 42.4]],
    width: 1.3,
    height: 0.5,
  },
  { name: 'Green Mountains', pts: [[-73.15, 42.6], [-72.95, 43.3], [-72.8, 44.0], [-72.6, 44.6], [-72.5, 45.1]], width: 0.35, height: 0.85 },
  { name: 'Berkshires', pts: [[-73.35, 41.4], [-73.15, 42.0], [-73.15, 42.6]], width: 0.35, height: 0.5 },
  { name: 'Hudson Highlands', pts: [[-74.3, 41.15], [-73.9, 41.4]], width: 0.2, height: 0.45 },
];

export const DOMES: Dome[] = [
  { name: 'Catskills', lon: -74.35, lat: 42.15, radius: 0.45, height: 0.9 },
  { name: 'Adirondacks', lon: -74.2, lat: 44.05, radius: 0.95, height: 1.0 },
  { name: 'White Mountains', lon: -71.35, lat: 44.2, radius: 0.6, height: 1.05 },
  { name: 'Maine uplands', lon: -70.7, lat: 44.8, radius: 1.0, height: 0.55 },
  { name: 'Poconos', lon: -75.35, lat: 41.15, radius: 0.35, height: 0.5 },
  { name: 'New Hampshire hills', lon: -71.8, lat: 43.4, radius: 0.7, height: 0.4 },
];
