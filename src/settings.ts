// The choices made when a game starts (DESIGN.md §15 and §17). Pure rules: no Pixi, no DOM.

import type { Traffic } from './trains';

export interface GameSettings {
  /** 0 the easiest to 4 the hardest. */
  level: number;
  /** No money, rivals, events or end (DESIGN.md §14). */
  sandbox: boolean;
  startYear: number;
  endYear: number;
  rivals: number;
  home: string;
  traffic: Traffic;
  /** Goals for points (DESIGN.md §14). */
  goals: boolean;
  /** Patents, news and booms and busts (DESIGN.md §13). */
  events: boolean;
  /** Optional settings (DESIGN.md §17). */
  bonds: boolean;
  trestles: boolean;
  breakdowns: boolean;
  heritage: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  level: 0,
  sandbox: false,
  startYear: 1830,
  endYear: 1930,
  rivals: 2,
  home: 'Baltimore',
  traffic: 'easy',
  goals: true,
  events: true,
  bonds: false,
  trestles: false,
  breakdowns: false,
  heritage: false,
};
