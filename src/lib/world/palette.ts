// Landlord colors. Each landlord on a board gets one strong color of its own, so whose building is whose shows at a
// glance: the lots, the sidewalks, the roofs and the name sign all carry it. OKLCH hues stay between 40 and 280
// degrees, so no color is ever pink or magenta. Neighbouring slots jump around the hue circle and change lightness
// too, so two landlords side by side never look alike. A board holds at most 12 landlords (towns.ts), one hue each.

const HUES = [255, 70, 155, 42, 205, 108, 278, 135, 55, 230, 180, 90];
// Lightness of the strong color per slot: light and deep take turns, a second way to tell neighbours apart.
const DEPTH = [0.5, 0.62, 0.55, 0.52, 0.58, 0.6, 0.5, 0.6, 0.48, 0.6, 0.56, 0.64];
export const DISTRICT_SLOTS = HUES.length * 2;

export interface DistrictColors {
  /** The lot under the buildings. */
  fill: string;
  /** The strong color: lot edges, sidewalks, dots. */
  edge: string;
  /** Roofs. */
  roof: string;
  /** The name sign, under white text (WCAG AA). */
  sign: string;
}

export function districtColors(slot: number, dark: boolean): DistrictColors {
  const i = ((slot % DISTRICT_SLOTS) + DISTRICT_SLOTS) % DISTRICT_SLOTS;
  const h = HUES[i % HUES.length];
  const l = DEPTH[i % HUES.length];
  // The second set of slots (a town with more than 12 landlords, which towns.ts avoids) is a paler cousin.
  const alt = i >= HUES.length;
  const c = alt ? 0.09 : 0.15;
  if (dark) {
    return {
      fill: `oklch(${alt ? 0.33 : 0.31} ${alt ? 0.04 : 0.06} ${h})`,
      edge: `oklch(${Math.min(0.82, l + 0.2)} ${c} ${h})`,
      roof: `oklch(${l} ${c * 0.7} ${h})`,
      sign: `oklch(0.44 ${c} ${h})`,
    };
  }
  return {
    fill: `oklch(${alt ? 0.93 : 0.9} ${alt ? 0.035 : 0.06} ${h})`,
    edge: `oklch(${l} ${c} ${h})`,
    roof: `oklch(${l + 0.16} ${c * 0.65} ${h})`,
    sign: `oklch(0.44 ${c} ${h})`,
  };
}

/** CSS that gives each district class (.wd0, .wd1, ...) its colors as custom properties, light and dark. */
export function districtCss(): string {
  let css = "";
  let dark = "";
  let auto = "";
  const vars = (c: DistrictColors) => `--df:${c.fill};--de:${c.edge};--dr:${c.roof};--ds:${c.sign}`;
  for (let i = 0; i < DISTRICT_SLOTS; i++) {
    css += `.world .wd${i}{${vars(districtColors(i, false))}}`;
    dark += `.world[data-theme=dark] .wd${i}{${vars(districtColors(i, true))}}`;
    auto += `.world[data-theme=auto] .wd${i}{${vars(districtColors(i, true))}}`;
  }
  return `${css}${dark}@media (prefers-color-scheme: dark){${auto}}`;
}
