import { describe, expect, it } from 'vitest';
import { hitDieIcon, icons } from '../src/icons';
import { iconSet } from '../src/icons/free';
import type { IconName } from '../src/icons/types';

const names: IconName[] = [
  'arrowLeft', 'arrowRight', 'check', 'chevronDown', 'info', 'ellipsis', 'diceD20', 'cauldron', 'heart', 'heartSolid', 'warning', 'xmark',
  'unequip', 'minus', 'plus', 'gear', 'fileExport', 'trash', 'upload', 'sync', 'cloudCheck', 'cloudSlash', 'copy', 'share', 'qrcode', 'moon',
  'eye', 'fileDown', 'linkSlash',
];

describe('Font Awesome Free icon set', () => {
  it('defines every icon', () => {
    for (const name of names) expect(iconSet.icons[name]?.iconName, name).toBeTruthy();
  });
  it('uses the d6 and falls back to the d20 for other hit dice', () => {
    expect(hitDieIcon(6).iconName).toBe('dice-d6');
    for (const sides of [8, 10, 12]) expect(hitDieIcon(sides).iconName).toBe('dice-d20');
  });
  it('uses solid and regular clouds for the sync states', () => {
    expect(icons.cloudCheck.prefix).toBe('fas');
    expect(icons.cloudSlash.prefix).toBe('far');
  });
});
