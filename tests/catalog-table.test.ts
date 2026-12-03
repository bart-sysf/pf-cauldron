import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog/load';
import { coreCatalog } from '../src/catalog/core';
import { files, coreOnly } from './catalog-files';

describe('choice catalog validation', () => {
  describe('companions', () => {
    const companions = coreOnly().companions;
    it('loads 18 animal companions and 11 familiars', () => {
      expect(companions).toHaveLength(29);
      expect(companions.filter(({ type }) => type === 'animal')).toHaveLength(18);
      expect(companions.filter(({ type }) => type === 'familiar')).toHaveLength(11);
    });
    it('maps every companion class choice option to exactly one entry', () => {
      const grants = ['druid-companion', 'ranger-companion', 'paladin-mount', 'wizard-familiar', 'sorcerer-familiar', 'magus-familiar', 'witch-familiar'];
      const options = coreCatalog.choiceOptions.filter(({ grantId }) => grantId && grants.includes(grantId));
      for (const option of options) expect(coreCatalog.companions.filter(({ optionIds }) => optionIds.includes(option.id))).toHaveLength(1);
    });
    it('rejects an unknown option reference', () => {
      const input = files();
      input['companions.yaml'] = input['companions.yaml']!.replace('druid-companion-ape', 'druid-companion-nope');
      expect(() => loadCatalog(input)).toThrow(/companions.yaml.*(nope|druid-companion-ape)/);
    });
    it('rejects an unknown skill reference', () => {
      const input = files();
      input['companions.yaml'] = input['companions.yaml']!.replace(/skills: \{ ([a-z-]+):/, 'skills: { no-such-skill:');
      expect(() => loadCatalog(input)).toThrow(/companions.yaml.*no-such-skill/);
    });
  });
  it('marks metamagic feats with their slot increase', () => {
    const metamagic = Object.fromEntries(coreCatalog.feats.filter((feat) => feat.metamagic).map((feat) => [feat.id, feat.metamagic]));
    expect(metamagic).toEqual({
      'empower-spell': 2, 'enlarge-spell': 1, 'extend-spell': 1, 'heighten-spell': 'heighten', 'maximize-spell': 3,
      'quicken-spell': 4, 'silent-spell': 1, 'still-spell': 1, 'widen-spell': 3,
      'bouncing-spell': 1, 'dazing-spell': 3, 'disruptive-spell': 1, 'ectoplasmic-spell': 1, 'elemental-spell': 1,
      'focused-spell': 1, 'intensified-spell': 1, 'lingering-spell': 1, 'persistent-spell': 2, 'reach-spell': 1,
      'selective-spell': 1, 'sickening-spell': 2, 'thundering-spell': 2, 'piercing-spell': 1,
      'studied-spell': 2, 'stylized-spell': 1, 'tenacious-spell': 1,
      'aquatic-spell': 1, 'verdant-spell': 2,
    });
    expect(coreCatalog.feats.find(({ id }) => id === 'merciful-spell')?.metamagic).toBe(0);
    expect(coreCatalog.feats.find(({ id }) => id === 'fleeting-spell')?.metamagic).toBe(0);
  });
  describe('table content', () => {
    const conditions = coreOnly().conditions;
    it('loads 16 conditions and 17 buffs', () => {
      expect(conditions).toHaveLength(33);
      expect(conditions.filter(({ category }) => category === 'condition').map(({ id }) => id)).toEqual([
        'fatigued', 'exhausted', 'shaken', 'frightened', 'sickened', 'dazzled', 'blinded', 'deafened', 'entangled', 'crushing-despair',
        'flat-footed', 'bleed', 'prone', 'grappled', 'pinned', 'stunned']);
      expect(conditions.filter(({ category }) => category === 'buff')).toHaveLength(17);
    });
    it('loads the nine combat entries with their flags, links and durations', () => {
      const byId = (id: string) => conditions.find((entry) => entry.id === id)!;
      for (const id of ['flat-footed', 'bleed', 'prone', 'grappled', 'pinned', 'stunned', 'haste', 'shield-of-faith', 'inspire-courage']) {
        expect(byId(id)).toBeDefined();
      }
      expect(byId('bleed').perTurn).toBe('damage');
      expect(byId('haste')).toMatchObject({ spell: 'haste', duration: { perLevel: 1 } });
      expect(byId('bless')).toMatchObject({ spell: 'bless', duration: { perLevel: 10 } });
      expect(byId('resistance')).toMatchObject({ spell: 'resistance', duration: { rounds: 10 } });
      expect(byId('exhausted').effects).toContainEqual({ kind: 'combat-flag', flag: 'half-speed' });
      expect(byId('fatigued').effects).toContainEqual({ kind: 'combat-flag', flag: 'no-run' });
      expect(byId('stunned').effects).toContainEqual({ kind: 'combat-flag', flag: 'denied-dex' });
    });
    it('makes pinned and grappled replace each other', () => {
      expect(conditions.find(({ id }) => id === 'pinned')?.replaces).toEqual(['grappled']);
      expect(conditions.find(({ id }) => id === 'grappled')?.replaces).toEqual(['pinned']);
    });
    it('links every condition spell to a spell in the catalog', () => {
      const spellIds = new Set(coreCatalog.spells.map(({ id }) => id));
      const linked = coreCatalog.conditions.filter(({ spell }) => spell);
      expect(linked.length).toBeGreaterThanOrEqual(15);
      for (const { spell } of linked) expect(spellIds.has(spell!)).toBe(true);
    });
    it('rejects an unknown condition spell and a duration with two fields', () => {
      const unknown = files();
      unknown['conditions.yaml'] = unknown['conditions.yaml']!.replace('spell: haste', 'spell: nope');
      expect(() => loadCatalog(unknown)).toThrow(/conditions.yaml.*spell.*nope/);
      const both = files();
      both['conditions.yaml'] = both['conditions.yaml']!.replace('spell: haste\n    duration: { perLevel: 1 }', 'spell: haste\n    duration: { perLevel: 1, rounds: 3 }');
      expect(() => loadCatalog(both)).toThrow(/conditions.yaml/);
    });
    it('describes rage as a round-spending state and sneak attack with a combat note', () => {
      const rage = coreCatalog.features.find(({ id }) => id === 'barbarian-rage')!;
      expect(rage.state).toEqual({ id: 'rage', name: 'Raging', blockedBy: ['fatigued', 'exhausted'], after: { effect: 'fatigued', roundsPerRound: 2 } });
      expect(coreCatalog.features.find(({ id }) => id === 'rogue-sneak-attack')?.combatNote).toBe('when flanking or the target loses Dex');
    });
    it('rejects an unknown blockedBy or after.effect id with its path', () => {
      const blocked = files();
      blocked['features-classes.yaml'] = blocked['features-classes.yaml']!.replace('blockedBy: [fatigued, exhausted]', 'blockedBy: [nope]');
      expect(() => loadCatalog(blocked)).toThrow(/features-classes.yaml.*blockedBy.*nope/);
      const after = files();
      after['features-classes.yaml'] = after['features-classes.yaml']!.replace('after: { effect: fatigued', 'after: { effect: nope');
      expect(() => loadCatalog(after)).toThrow(/features-classes.yaml.*after.*nope/);
    });
    it('makes the Dodge feat a dodge bonus', () => {
      expect(coreCatalog.feats.find(({ id }) => id === 'dodge')?.effects).toEqual([{ kind: 'stat-modifier', stat: 'ac', value: 1, bonusType: 'dodge' }]);
    });
    it('lets channel feats spend channel energy and gives powers an action line', () => {
      for (const id of ['channel-smite', 'turn-undead', 'command-undead', 'alignment-channel', 'elemental-channel']) {
        const feat = coreCatalog.feats.find((entry) => entry.id === id)!;
        expect(feat.spends).toBe('cleric-channel-energy');
        expect(feat.combat?.action).toBeTruthy();
      }
      expect(coreCatalog.features.find(({ id }) => id === 'cleric-channel-energy')?.combat).toMatchObject({ action: 'Standard', reach: '30-ft burst' });
      expect(coreCatalog.features.find(({ id }) => id === 'domain-fire-fire-bolt')?.combat).toMatchObject({ attack: 'ranged-touch' });
    });
    it('rejects an unknown spends id with its path', () => {
      const input = files();
      input['feats.yaml'] = input['feats.yaml']!.replace('spends: cleric-channel-energy', 'spends: nope');
      expect(() => loadCatalog(input)).toThrow(/feats.yaml.*spends.*nope/);
    });
    it('resolves replaces references', () => {
      const ids = new Set(conditions.map(({ id }) => id));
      expect(conditions.find(({ id }) => id === 'fatigued')?.replaces).toEqual(['exhausted']);
      for (const { replaces } of conditions) for (const id of replaces ?? []) expect(ids.has(id)).toBe(true);
    });
    it('rejects an unknown replaces id with its path', () => {
      const input = files();
      input['conditions.yaml'] = input['conditions.yaml']!.replace('replaces: [exhausted]', 'replaces: [nope]');
      expect(() => loadCatalog(input)).toThrow(/conditions.yaml.*replaces.*nope/);
    });
    it('rejects an effect that references an unknown skill', () => {
      const input = files();
      input['conditions.yaml'] = input['conditions.yaml']!.replace('skill: perception', 'skill: nope');
      expect(() => loadCatalog(input)).toThrow(/conditions.yaml.*skill.*nope/);
    });
    it('flags exactly 155 spells for potions', () => {
      const spells = coreOnly().spells;
      expect(spells.filter(({ potion }) => potion)).toHaveLength(155);
      expect(spells.find(({ id }) => id === 'shield')?.potion).toBeUndefined();
      expect(spells.find(({ id }) => id === 'cure-light-wounds')?.potion).toBe(true);
    });
    it('flags consumables and uses', () => {
      const items = new Map(coreOnly().items.map((item) => [item.id, item]));
      expect(items.get('torch')?.consumable).toBe(true);
      expect(items.get('everburning-torch')?.consumable).toBeUndefined();
      expect(items.get('healers-kit')?.uses).toEqual({ count: 10 });
      expect(items.get('disguise-kit')?.uses).toEqual({ count: 10 });
      expect(items.get('wand')).toMatchObject({ type: 'spell-item', form: 'wand', uses: { count: 50 } });
      expect(items.get('potion')).toMatchObject({ form: 'potion', consumable: true });
    });
  });
});
