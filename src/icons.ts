// Cargo icons, drawn here as small SVG pictures. Each has its own outline as well as its own colour.
import type { CargoId } from './cargo';

const K = '#1a1712';
const ART: Record<CargoId, string> = {
  // A traveller in a bowler hat.
  passengers: `<path fill="#d8b48a" d="M10 6.2a2.9 2.9 0 1 1 0 5.4 2.9 2.9 0 0 1 0-5.4"/><path fill="#b8453a" d="M3.6 18.6c0-4 2.6-6 6.4-6s6.4 2 6.4 6z"/><path fill="${K}" d="M6.6 6.2C6.6 3 7.9 1.6 10 1.6S13.4 3 13.4 6.2h1.9v1.4H4.7V6.2z"/><path fill="#fff6dc" d="M8.7 12.7 10 15.6l1.3-2.9z"/>`,
  // A sealed letter.
  mail: `<path fill="#f3e7c9" stroke="${K}" stroke-width="1.1" d="M1.8 4.6h16.4v11H1.8z"/><path fill="none" stroke="${K}" stroke-width="1.1" d="m2 4.9 8 6.4 8-6.4"/><circle cx="10" cy="11.6" r="2.3" fill="#3f78b8"/>`,
  // Three lumps.
  coal: `<path fill="#2b2c33" stroke="#9aa0ad" stroke-width=".8" d="m1.6 16.8 1.5-5 4-1.6 3 2.7.3 4z"/><path fill="#363842" stroke="#9aa0ad" stroke-width=".8" d="m9.8 16.9.8-4.9 3.8-1.7 3.8 2.8.3 3.8z"/><path fill="#454854" stroke="#b9bfcc" stroke-width=".8" d="m5.9 9.9 1.4-4.6 3.9-1.5 3.4 2.8-.4 3.5-4 1.7z"/><path fill="#8d94a4" d="m8 5.9 2.8-1 .8 1.6-2.7 1.3z"/>`,
  // An I-beam, end on.
  steel: `<path fill="#a9bccd" stroke="${K}" stroke-width="1" d="M3 3.4h14v3.8h-4.8v5.6H17v3.8H3v-3.8h4.8V7.2H3z"/><path fill="#e2ecf4" d="M4 4.4h12v1H4zM4 13.8h12v.9H4z"/>`,
  // A nailed crate.
  goods: `<path fill="#c08648" stroke="${K}" stroke-width="1" d="M2.6 3.6h14.8v13.2H2.6z"/><path fill="none" stroke="#7a4f24" stroke-width="1.7" d="m4.4 5.6 11.2 9.4M15.6 5.6 4.4 15"/><path fill="none" stroke="#e3b479" stroke-width="1.3" d="M4 5h12v10.4H4z"/>`,
  // An ear of wheat.
  grain: `<path stroke="#a8791c" stroke-width="1.4" fill="none" d="M10 19V6"/><g fill="#f0c23f" stroke="#7d5a10" stroke-width=".6"><path d="M10 6.4C8 4.8 8.200 2.500 10 .9c1.800 1.600 2 3.900 0 5.500z"/><path d="M9.700 9.900C7 9.900 5.300 8.300 5.200 5.700c2.700 0 4.400 1.600 4.500 4.200zM10.300 9.900c2.700 0 4.400-1.600 4.500-4.200-2.700 0-4.400 1.600-4.500 4.200zM9.700 14.200c-2.700 0-4.400-1.600-4.500-4.200 2.700 0 4.400 1.600 4.500 4.200zM10.300 14.200c2.700 0 4.400-1.600 4.500-4.200-2.700 0-4.400 1.600-4.500 4.200z"/></g>`,
  // A bull's head.
  livestock: `<path fill="#f3e7c9" stroke="${K}" stroke-width=".8" d="M5.600 7.200C2.800 6.800 1.400 5 1.900 2.200c1.300 1.700 2.900 2.400 5.200 2.600zM14.400 7.200c2.800-.4 4.200-2.200 3.700-5-1.300 1.700-2.900 2.400-5.200 2.600z"/><path fill="#a35a30" stroke="${K}" stroke-width=".9" d="M6 4.600h8l1 4.600-2.200 5.600H7.200L5 9.200z"/><path fill="#e8bfa0" stroke="${K}" stroke-width=".9" d="M6.700 13.600h6.600l.5 2.900-1.900 2H8.100l-1.900-2z"/><path fill="${K}" d="M7 8.500h1.700v1.700H7zM11.300 8.500H13v1.700h-1.700zM7.900 15.600h1.200v1.200H7.900zM10.900 15.600h1.200v1.200h-1.200z"/>`,
  // A ham on the bone.
  food: `<path fill="#fff6dc" stroke="${K}" stroke-width=".9" d="m12.500 6.300 2.300-2.600c-.4-1.600 1.600-2.500 2.300-1.100 1.500.4 1 2.500-.6 2.400l-2.300 2.700z"/><path fill="#d8694f" stroke="${K}" stroke-width="1" d="M13.900 7.500c1.700 3-.2 7.300-4 9-3.300 1.500-7 .3-7.700-2.400-.8-3 1.500-6.800 5-8.100 2.700-1 5.400-.6 6.700 1.500z"/><path fill="#f3a98c" d="M5 13.200c-.2-2.200 1.700-4.600 4.300-5.200-1.600 1.400-2.700 3-2.700 5.200z"/>`,
  // Stacked logs, end on.
  wood: `<g fill="#d9a866" stroke="#5a3717" stroke-width="1.400"><circle cx="5.600" cy="13.700" r="3.700"/><circle cx="14.400" cy="13.700" r="3.700"/><circle cx="10" cy="6.300" r="3.700"/></g><g fill="none" stroke="#8c5a28" stroke-width=".8"><circle cx="5.600" cy="13.700" r="1.500"/><circle cx="14.400" cy="13.700" r="1.500"/><circle cx="10" cy="6.300" r="1.500"/></g>`,
  // A printed sheet, corner turned.
  paper: `<path fill="#fffdf4" stroke="${K}" stroke-width="1" d="M4 1.800h8.200L16 5.600v12.600H4z"/><path fill="#c9d8cc" stroke="${K}" stroke-width=".9" d="M12.200 1.800v3.800H16z"/><path stroke="#4d8060" stroke-width="1.300" d="M6 8.200h8M6 10.900h8M6 13.600h5.400"/>`,
  // A black drop.
  oil: `<path fill="#15151a" stroke="#c9b27a" stroke-width="1" d="M10 1.500c3 4.300 5.300 7 5.300 10.500a5.300 5.300 0 0 1-10.600 0C4.700 8.500 7 5.800 10 1.500z"/><path fill="#8f96a8" d="M7 11.600c.1-1.500.8-2.700 1.700-4 .2 2-.2 4.400.4 6.500-1.300-.2-2.200-1.200-2.100-2.500z"/>`,
  // A petrol can.
  fuel: `<path fill="none" stroke="#e9d08c" stroke-width="1.500" d="M5.400 5.400V2.800h5.400v2.600"/><path fill="#d9912b" stroke="${K}" stroke-width="1" d="M3 5.200h10.400l3.200 3V18H3z"/><path fill="#d9912b" stroke="${K}" stroke-width="1" d="m13.200 5 2.200-2.600 1.900 1.600-2 2.700z"/><path stroke="#7a4a0c" stroke-width="1.400" d="m5.600 8.600 7.400 7M13 8.600l-7.400 7"/>`,
};

export const cargoIcon = (c: CargoId, cls = ''): string => `<svg class="ci ${cls}" viewBox="0 0 20 20" aria-hidden="true">${ART[c]}</svg>`;
