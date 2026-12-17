// District colors. OKLCH hues are kept between 40 and 280 degrees, so no slot is ever pink or magenta.
// Neighbouring slots jump around the hue circle so two districts side by side never look alike.

const HUES = [250, 145, 75, 200, 40, 170, 110, 225, 60, 280, 130, 95];
export const DISTRICT_SLOTS = HUES.length * 2;

export interface DistrictColors {
  fill: string;
  edge: string;
  roof: string;
}

export function districtColors(slot: number, dark: boolean): DistrictColors {
  const i = ((slot % DISTRICT_SLOTS) + DISTRICT_SLOTS) % DISTRICT_SLOTS;
  const h = HUES[i % HUES.length];
  const alt = i >= HUES.length;
  if (dark) {
    return {
      fill: `oklch(${alt ? 0.33 : 0.3} 0.045 ${h})`,
      edge: `oklch(0.72 0.11 ${h})`,
      roof: `oklch(${alt ? 0.62 : 0.56} 0.12 ${h})`,
    };
  }
  return {
    fill: `oklch(${alt ? 0.9 : 0.93} 0.04 ${h})`,
    edge: `oklch(0.5 0.11 ${h})`,
    roof: `oklch(${alt ? 0.55 : 0.6} 0.12 ${h})`,
  };
}

/** CSS that gives each district class (.wd0, .wd1, ...) its colors as custom properties, light and dark. */
export function districtCss(): string {
  let css = "";
  let dark = "";
  let auto = "";
  for (let i = 0; i < DISTRICT_SLOTS; i++) {
    const l = districtColors(i, false);
    const d = districtColors(i, true);
    css += `.world .wd${i}{--df:${l.fill};--de:${l.edge};--dr:${l.roof}}`;
    dark += `.world[data-theme=dark] .wd${i}{--df:${d.fill};--de:${d.edge};--dr:${d.roof}}`;
    auto += `.world[data-theme=auto] .wd${i}{--df:${d.fill};--de:${d.edge};--dr:${d.roof}}`;
  }
  return `${css}${dark}@media (prefers-color-scheme: dark){${auto}}`;
}
