import { describe, expect, it } from 'vitest';
import { barbarian, entry, evaluate, rogue } from './seeds';

const views = (result: ReturnType<typeof evaluate>, name: string) => result.features.filter((view) => view.name.toLowerCase() === name.toLowerCase());
const stunning = (result: ReturnType<typeof evaluate>) => result.features.find(({ id }) => id === 'stunning-fist');

describe('merged class features (R1)', () => {
  it('shows Evasion once for Rogue 2 / Monk 2', () => {
    const result = evaluate(rogue({ advancement: [entry('rogue'), entry('monk'), entry('monk')] }));
    const evasion = views(result, 'Evasion');
    expect(evasion).toHaveLength(1);
    expect(evasion[0]).toMatchObject({ group: 'Rogue', values: [{ label: 'Classes', text: 'Rogue, Monk' }] });
  });

  it('keeps Fast movement from Barbarian and Monk separate', () => {
    const result = evaluate(barbarian({ advancement: [entry('barbarian'), entry('monk'), entry('monk'), entry('monk')] }));
    expect(views(result, 'Fast movement')).toHaveLength(2);
  });

  it('keeps Wild empathy from Druid and Ranger separate', () => {
    const result = evaluate(rogue({ classId: 'druid', favoredClassIds: ['druid'], alignment: 'Neutral', advancement: [entry('druid'), entry('ranger'), entry('ranger')] }));
    expect(views(result, 'Wild empathy')).toHaveLength(2);
  });
});

describe('uncanny dodge from two classes (R2)', () => {
  it('grants improved uncanny dodge to Rogue 4 / Barbarian 2', () => {
    const result = evaluate(rogue({ advancement: [entry('rogue'), entry('rogue'), entry('rogue'), entry('barbarian'), entry('barbarian')] }));
    const names = result.features.map((view) => view.name);
    expect(views(result, 'Uncanny dodge')).toHaveLength(1);
    expect(views(result, 'Uncanny dodge')[0]).toMatchObject({ group: 'Rogue', values: [{ label: 'Classes', text: 'Rogue, Barbarian' }] });
    const improved = views(result, 'Improved uncanny dodge');
    expect(improved).toHaveLength(1);
    expect(names.indexOf('Improved uncanny dodge')).toBe(names.indexOf('Uncanny dodge') + 1);
    expect(improved[0]).toMatchObject({ group: 'Rogue', values: [
      { label: 'Classes', text: 'Rogue, Barbarian' }, { label: 'Flanked by', text: 'Rogue or Ninja level 10 or higher' },
    ] });
    expect(result.stats.flatFootedAc).toBe(15);
    expect(result.stats.flatFootedAc).toBe(result.stats.ac);
  });

  it('sets the threshold for a Barbarian 5', () => {
    const result = evaluate(barbarian({ advancement: Array.from({ length: 4 }, () => entry('barbarian')) }));
    expect(views(result, 'Improved uncanny dodge')[0].values.at(-1)).toEqual({ label: 'Flanked by', text: 'Rogue or Ninja level 9 or higher' });
  });
});

describe('Stunning Fist with other classes (R3)', () => {
  it('counts character level for the DC and other levels for the uses', () => {
    const result = evaluate(barbarian({ advancement: [...barbarian().advancement, entry('barbarian'), entry('monk')] }));
    expect(stunning(result)).toMatchObject({ dc: 13, uses: '2/day' });
  });

  it('is unchanged for a pure monk 5', () => {
    const result = evaluate(barbarian({ classId: 'monk', favoredClassIds: ['monk'], alignment: 'Lawful Neutral', advancement: Array.from({ length: 4 }, () => entry('monk')) }));
    expect(stunning(result)).toMatchObject({ dc: 13, uses: '5/day' });
  });
});
