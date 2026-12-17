import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import type { Feature } from '../src/catalog/types';
import type { FeatureView } from '../src/engine/features';
import { fillPower, powerLine } from '../src/engine/power-line';

const feature = (id: string) => {
  const found = coreCatalog.features.find((entry) => entry.id === id);
  if (!found) throw new Error(`no feature ${id}`);
  return found;
};
const view = (values: [string, string][], dc?: number | null): FeatureView => ({
  id: 'x', name: 'X', group: '', adjustments: [], summary: '', dc, values: values.map(([label, text]) => ({ label, text })),
});
const line = (id: string, values: [string, string][], dc?: number | null, touch?: string) => powerLine(feature(id), view(values, dc), touch);

describe('power lines', () => {
  it('fills a force missile', () => {
    expect(line('school-evocation-force-missile', [['Damage', '1d4+2 force']])).toEqual({
      action: 'Standard · 30 ft', effect: '1d4+2 force; hits automatically', details: [], dc: undefined,
    });
  });
  it('fills two values and the touch attack for Vision of madness', () => {
    const result = line('domain-madness-vision-of-madness', [['Bonus and penalty', '+3'], ['Duration', '3 rounds']], 15, '+6');
    expect(result.effect).toBe('+3 on attacks, saves or skill checks and −3 on the other two, for 3 rounds');
    expect(result.action).toBe('Standard · Touch · Melee touch +6');
  });
  it('fills three values for Aura of protection', () => {
    const result = line('domain-protection-aura-of-protection', [['Deflection bonus', '+1'], ['Energy resistance', '5'], ['Energies', 'acid, cold, electricity, fire, sonic']]);
    expect(result.effect).toBe('Allies gain +1 deflection AC and resistance 5 to acid, cold, electricity, fire, sonic');
    expect(result.details).toEqual([]);
  });
  it('fills a radius in the action', () => {
    expect(line('domain-subdomain-arcane', [['Radius', '15 ft']]).action).toBe('Standard · 15-ft burst');
  });
  it('keeps the values a line does not use in details', () => {
    const result = line('bloodline-abyssal-claws', [['Claw damage', '1d4'], ['Special', 'Magic']]);
    expect(result.effect).toBe('Two claws: 1d4');
    expect(result.details).toEqual(['Special Magic']);
  });
  it('fills the start action of a performance', () => {
    expect(line('bard-bardic-performance', [['Start action', 'Move']]).action).toBe('Move · 30 ft');
  });
  it('drops the sign with {amount}', () => {
    expect(line('domain-destruction-destructive-smite', [['Damage bonus', '+2 morale']]).effect).toBe('+2 morale bonus on damage');
  });
  it('shows the second value once in the storm burst effect', () => {
    const result = line('domain-weather-storm-burst', [['Damage', '1d6+2 nonlethal'], ['Penalty', '-2 on attacks']]);
    expect(result.effect).toBe('1d6+2 nonlethal; -2 on attacks for 1 round');
    expect(result.details).toEqual([]);
  });
  it('shows the summary, every value and the DC without a combat line', () => {
    const result = powerLine({ summary: 'Does a thing.', values: [] }, view([['Damage', '1d6'], ['Range', '30 ft']], 14));
    expect(result).toEqual({ action: '', effect: 'Does a thing.', details: ['Damage 1d6', 'Range 30 ft'], dc: 14 });
  });
  it('hides the DC when the line uses it and shows it otherwise', () => {
    const record = { values: [{ label: 'Damage' }], combat: { action: 'Standard', effect: '{dice} (DC {dc})' } };
    expect(powerLine(record, view([['Damage', '2d6']], 15))).toMatchObject({ effect: '2d6 (DC 15)', dc: undefined });
    expect(powerLine({ ...record, combat: { action: 'Standard', effect: '{dice}' } }, view([['Damage', '2d6']], 15))).toMatchObject({ effect: '2d6', dc: 15 });
  });
  it('shows a dash for a table row that is not reached yet and still fills the next value', () => {
    const record = { values: [{ label: 'Damage' }, { label: 'Range' }, { label: 'Duration' }] };
    const result = fillPower('{text2} / {text3}', record, view([['Damage', '1d6'], ['Duration', '3 rounds']]));
    expect(result.text).toBe('— / 3 rounds');
    expect([...result.used]).toEqual(['Duration']);
  });
  it('shows a dash for a number that has no token', () => {
    const record = { values: [{ label: 'Special' }] };
    expect(fillPower('{dice}', record, view([['Special', 'Magic']])).text).toBe('—');
    expect(fillPower('{dice}', record, view([['Special', '—']])).text).toBe('—');
    expect(fillPower('{dc}', record, view([['Special', 'Magic']])).text).toBe('—');
  });
  it('takes the first token of a longer value', () => {
    const record = { values: [{ label: 'Damage' }] };
    expect(fillPower('{dice}', record, view([['Damage', '1d6 per round']])).text).toBe('1d6');
    expect(fillPower('{amount}', record, view([['Damage', '20 ft']])).text).toBe('20');
    expect(fillPower('{text}', record, view([['Damage', '60 ft (good)']])).text).toBe('60 ft (good)');
  });
  it('fills an alternative feat from the owner power', () => {
    const owner: Feature = feature('cleric-channel-energy');
    const feat = coreCatalog.feats.find(({ id }) => id === 'channel-smite');
    expect(feat?.combat).toBeDefined();
    const result = powerLine({ combat: feat!.combat, values: owner.values }, view([['Damage or healing', '3d6']], 17));
    expect(result.effect).toContain('3d6');
    expect(result.effect).toContain('17');
    expect(result.effect).not.toContain('{');
  });
});
