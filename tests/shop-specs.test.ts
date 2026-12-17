import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { shopSpecs } from '../src/engine/shop-specs';

const item = (id: string) => {
  const found = coreCatalog.items.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

describe('shop specs', () => {
  it('tells a chain shirt from chainmail', () => {
    expect(shopSpecs(item('chain-shirt'), 'medium')).toBe('Light armor · +4 AC · Max Dex +4 · Check penalty -2 · Spell failure 20%');
    expect(shopSpecs(item('chainmail'), 'medium')).toBe('Medium armor · +6 AC · Max Dex +2 · Check penalty -5 · Spell failure 30% · Speed 20 ft (15 ft)');
  });

  it('shows a weapon by the wielder size', () => {
    expect(shopSpecs(item('longsword'), 'medium')).toBe('Martial one-handed · 1d8 S · 19–20/×2');
    expect(shopSpecs(item('longsword'), 'small')).toBe('Martial one-handed · 1d6 S · 19–20/×2');
  });

  it('adds range and special qualities', () => {
    expect(shopSpecs(item('longbow'), 'medium')).toBe('Martial ranged · 1d8 P · ×3 · 100 ft');
    expect(shopSpecs(item('guisarme'), 'medium')).toMatch(/^Martial two-handed · 2d4 S · ×3 · reach, trip$/);
  });

  it('describes a shield', () => {
    expect(shopSpecs(item('buckler'), 'medium')).toBe('Shield · +1 AC · Check penalty -1 · Spell failure 5%');
  });

  it('has nothing to add for other gear', () => {
    expect(shopSpecs(item('backpack'), 'medium')).toBe('');
  });
});
