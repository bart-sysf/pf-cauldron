import { config } from '@fortawesome/fontawesome-svg-core';
import { iconSet } from '@cauldron/icon-set';
import type { IconSet } from './icons/types';

// Astro renders the SVGs on the server; the CSS is imported once in BuilderPage.astro.
config.autoAddCss = false;
const set: IconSet = iconSet;
export const icons = set.icons;
/** Hit die icon; sets without a die for these sides fall back to the d20. */
export function hitDieIcon(sides: number) {
  return set.hitDice[sides as keyof IconSet['hitDice']] ?? icons.diceD20;
}
