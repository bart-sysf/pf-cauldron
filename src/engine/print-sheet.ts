import type { SpellText } from '../catalog/spell-texts';
import type { AbilityId, Catalog, Spell } from '../catalog/types';
import { evaluateCharacter, type CharacterChoices } from './character';
import { formatCoins } from './coins';
import { evaluateCompanion, type CompanionView } from './companion';
import { customName, entryWeight } from './customization';
import { conditionalAmount } from './features';
import { combatSummary } from './progression';
import { durationLabel, resolveRange } from './spell-casting';
import { fillDomainSlots, findSpell, isPreparedCaster, prepContext, preparationSlots } from './spell-preparation';
import { domainSpellBonus, spellLevelFor } from './spell-progression';

export interface PrintOptions { spells: boolean; gear: boolean; companion: boolean; spellText: boolean }
export interface PrintAvailability { spells: boolean; gear: boolean; companion: boolean }

/** The choices without play state, so the sheet starts fresh. */
export function cleanChoices(choices: CharacterChoices): CharacterChoices {
  const spells = choices.spells && {
    ...choices.spells,
    classes: Object.fromEntries(Object.entries(choices.spells.classes).map(([id, state]) =>
      [id, { ...state, prepared: state.prepared.map(({ cast: _cast, ...entry }) => entry) }])),
  };
  return { ...choices, session: undefined, activeStates: [], ...(spells ? { spells } : {}) };
}

export interface PrintSpell { id: string; name: string; school: string; line: string; tag?: string }
export interface PrintCaster {
  classId: string; name: string; casterLevel: number; ability: string;
  levels: {
    level: number; boxes: number; marks: ('D' | 'S')[]; atWill: boolean; dc: number | null;
    spells: { spell: PrintSpell; box: boolean }[];
  }[];
  spellbook?: { level: number; spells: PrintSpell[] }[];
}
export interface PrintSheet {
  name: string;
  identity: { label: string; value: string }[];
  abilities: { id: AbilityId; name: string; score: string; modifier: string }[];
  combat: { label: string; value: string }[];
  hp: string;
  armor?: { checkPenalty: number; maxDex: number | null; spellFailure: number };
  situational: string[];
  defenses: string[];
  attacks: { name: string; attack: string; damage: string; critical: string; range: string; type: string; notes: string; ammo?: string }[];
  skills: { name: string; ability: string; classSkill: boolean; trainedOnly: boolean; ranks: number; total: string; notes: string[] }[];
  languages: string[];
  feats: { name: string; note: string }[];
  features: { group: string; items: { name: string; type?: string; meta: string; boxes: number; summary: string }[] }[];
  casters: PrintCaster[];
  gear?: {
    coins: string;
    groups: { label: 'Equipped' | 'Carried' | 'Stored'; rows: { name: string; quantity: number; weight: string; charges?: string }[] }[];
    load: { weight: string; category: string; limits: string };
  };
  companion?: CompanionView;
  appendix: { id: string; name: string; stats: { label: string; value: string }[]; description: string[] }[];
  available: PrintAvailability;
}

const abilityOrder: AbilityId[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const signed = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : value >= 0 ? `+${value}` : `-${-value}`;
const plain = (value: number | null | undefined) => value === null || value === undefined ? '—' : String(value);
const saveTargets: Record<string, string> = { fort: 'Fortitude', ref: 'Reflex', will: 'Will', saves: 'saves', ac: 'AC' };

export function printSheet(catalog: Catalog, choices: CharacterChoices, options: PrintOptions,
  texts?: ReadonlyMap<string, SpellText>): PrintSheet {
  const clean = cleanChoices(choices);
  const result = evaluateCharacter(catalog, clean);
  const combat = combatSummary(catalog, clean, result.progression);
  const { stats } = result;
  const skillNotes = new Map<string, string[]>();

  const situational = result.conditionals.flatMap((entry) => {
    const text = `${conditionalAmount(entry)} `;
    const skillId = entry.target.startsWith('skill:') ? entry.target.slice(6) : undefined;
    if (skillId) {
      skillNotes.set(skillId, [...skillNotes.get(skillId) ?? [], `${text}vs ${entry.vs} (${entry.sources.join(', ')})`]);
      return [];
    }
    return [`${text}${saveTargets[entry.target] ?? entry.target} vs ${entry.vs} (${entry.sources.join(', ')})`];
  });

  const identity = [
    { label: 'Player', value: '' },
    { label: 'Race', value: result.race?.name ?? '' },
    { label: 'Class', value: result.classBreakdown.map(({ name, level }) => `${name} ${level}`).join(' / ') },
    { label: 'Level', value: result.classBreakdown.length ? String(result.totalLevel) : '' },
    { label: 'Alignment', value: clean.alignment },
    { label: 'Deity', value: result.deity?.name ?? '' },
    { label: 'Size', value: stats.size ? capital(String(stats.size)) : '' },
    { label: 'Gender', value: clean.gender },
    { label: 'Age', value: clean.age },
    { label: 'Height', value: clean.height },
    { label: 'Weight', value: clean.weight },
    { label: 'Hair', value: clean.hair },
    { label: 'Eyes', value: clean.eyes },
  ].map(({ label, value }) => ({ label, value: value.trim() })).filter(({ label, value }) => label === 'Player' || value);

  const featureIds = new Set(result.features.map(({ id }) => id));
  const groups: PrintSheet['features'] = [];
  for (const feature of result.features) {
    let group = groups.find(({ group }) => group === feature.group);
    if (!group) groups.push(group = { group: feature.group, items: [] });
    const meta = [
      feature.uses,
      feature.dc === undefined ? undefined : feature.dc === null ? 'DC —' : `DC ${feature.dc}`,
      ...feature.values.map(({ label, text }) => `${label} ${text}`),
    ].filter(Boolean).join(' · ');
    const max = feature.usesMax;
    group.items.push({
      name: feature.name, ...(feature.type ? { type: feature.type } : {}), meta,
      boxes: feature.usesPer === 'day' && max !== undefined && max >= 1 && max <= 20 ? max : 0,
      summary: feature.summary,
    });
  }

  const castingEntries = result.progression.classHistory.filter(({ casting }) => casting);
  const companionView = evaluateCompanion(catalog, clean, result);
  const available: PrintAvailability = { spells: castingEntries.length > 0, gear: Boolean(clean.inventory), companion: companionView !== null };

  const printed = new Map<string, PrintSpell>();
  const casters: PrintCaster[] = [];
  if (options.spells) {
    for (const entry of castingEntries) {
      const ctx = prepContext(catalog, clean, result.progression, entry.id);
      if (!ctx) continue;
      const casterLevel = ctx.casting.casterLevel ?? ctx.classLevel;
      const printSpell = (id: string, extra: Partial<PrintSpell> = {}, cl = casterLevel): PrintSpell => {
        const spell = findSpell(catalog, id);
        const text = texts?.get(id);
        const line = text ? [
          text.castingTime,
          text.range && resolveRange(text.range, cl),
          text.duration && durationLabel(text.duration, cl),
          text.save && `Save ${text.save}`,
          text.spellResistance && `SR ${text.spellResistance}`,
        ].filter(Boolean).join(' · ') : '';
        const value = { id, name: spell?.name ?? id, school: spell?.school ?? '', line, ...extra };
        printed.set(id, value);
        return value;
      };
      const slots = preparationSlots(ctx);
      const prepares = isPreparedCaster(ctx.characterClass);
      const prepared = prepares ? fillDomainSlots(clean.spells?.classes[entry.id]?.prepared ?? [], ctx) : [];
      const known = prepares ? [] : [...new Map([...ctx.casting.granted, ...ctx.casting.learned].map((spell) => [spell.id, spell])).values()];
      const levels = slots.map((row) => {
        const slot = ctx.casting.slots.find(({ level }) => level === row.level);
        const atWill = slot?.atWill ?? false;
        const marks: ('D' | 'S')[] = [...(row.domain ? ['D' as const] : []), ...(row.school ? ['S' as const] : [])];
        const spells = prepares
          ? prepared.filter(({ slotLevel }) => slotLevel === row.level).map((spell) => {
            const feats = (spell.metamagic ?? []).map((id) => catalog.feats.find((feat) => feat.id === id)?.name ?? id);
            const base = printSpell(spell.spellId, spell.slot === 'domain' ? { tag: 'D' } : spell.slot === 'school' ? { tag: 'S' } : {},
              spell.slot === 'domain' ? casterLevel + domainSpellBonus(result.progression.owned, entry.id, spell.domain) : casterLevel);
            const line = feats.length ? [base.line, `+ ${feats.join(', ')}`].filter(Boolean).join(' · ') : base.line;
            return { spell: { ...base, line }, box: true };
          })
          : known.filter((spell) => spellLevelFor(spell, entry.id, ctx.casting) === row.level)
            .sort((a, b) => a.name.localeCompare(b.name)).map((spell) => ({ spell: printSpell(spell.id), box: false }));
        return { level: row.level, boxes: atWill ? 0 : row.regular, marks, atWill, dc: row.dc, spells };
      });
      let spellbook: PrintCaster['spellbook'];
      if (prepares && ctx.spellbook) {
        const books = new Map<number, Spell[]>();
        for (const id of ctx.spellbook) {
          const spell = findSpell(catalog, id);
          const level = spell && spellLevelFor(spell, entry.id, ctx.casting);
          if (spell && level !== undefined) books.set(level, [...books.get(level) ?? [], spell]);
        }
        spellbook = [...books].sort(([a], [b]) => a - b).map(([level, spells]) => ({
          level, spells: spells.sort((a, b) => a.name.localeCompare(b.name)).map((spell) => printSpell(spell.id)),
        }));
      }
      casters.push({
        classId: entry.id, name: entry.name, casterLevel, ability: capital(ctx.casting.ability), levels,
        ...(spellbook ? { spellbook } : {}),
      });
    }
  }

  let gear: PrintSheet['gear'];
  if (options.gear && clean.inventory) {
    const inventory = clean.inventory;
    const rows = (location: 'equipped' | 'carried' | 'stored') => inventory.entries.filter((entry) => entry.location === location)
      .map((entry) => ({
        name: customName(catalog, entry), quantity: entry.quantity,
        weight: `${Math.round(entryWeight(catalog, entry) * entry.quantity * 100) / 100} lb.`,
        ...(entry.usesLeft !== undefined && entry.usesTotal !== undefined ? { charges: `${entry.usesLeft}/${entry.usesTotal}` } : {}),
      }));
    const { load } = result.equipment;
    gear = {
      coins: formatCoins(inventory.coins),
      groups: ([['Equipped', 'equipped'], ['Carried', 'carried'], ['Stored', 'stored']] as const)
        .map(([label, location]) => ({ label, rows: rows(location) })).filter(({ rows }) => rows.length),
      load: {
        weight: `${load.weight} lb.`, category: capital(load.category),
        limits: `Light ${load.limits.light} · Medium ${load.limits.medium} · Heavy ${load.limits.heavy} lb.`,
      },
    };
  }

  const appendix: PrintSheet['appendix'] = options.spells && options.spellText && texts
    ? [...printed.values()].filter(({ id }) => texts.has(id)).sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => {
      const text = texts.get(id)!;
      const stats = ([
        ['Casting time', text.castingTime], ['Components', text.components], ['Range', text.range], ['Target', text.target],
        ['Area', text.area], ['Effect', text.effect], ['Duration', text.duration], ['Saving throw', text.save],
        ['Spell resistance', text.spellResistance],
      ] as const).flatMap(([label, value]) => value ? [{ label, value }] : []);
      return { id, name, stats, description: text.description };
    })
    : [];

  return {
    name: clean.name.trim() || 'Unnamed character',
    identity,
    abilities: abilityOrder.map((id) => ({
      id, name: capital(id), score: plain(result.currentAbilities[id]?.score), modifier: signed(result.currentAbilities[id]?.modifier),
    })),
    combat: [
      { label: 'AC', value: plain(stats.ac) }, { label: 'Touch', value: plain(stats.touchAc) },
      { label: 'Flat-footed', value: plain(stats.flatFootedAc) },
      { label: 'Initiative', value: signed(stats.initiative) }, { label: 'BAB', value: signed(stats.bab) },
      { label: 'Melee', value: signed(stats.melee) }, { label: 'Ranged', value: signed(stats.ranged) },
      { label: 'CMB', value: signed(stats.cmb) }, { label: 'CMD', value: plain(stats.cmd) },
      { label: 'Fortitude', value: signed(stats.fort) }, { label: 'Reflex', value: signed(stats.ref) }, { label: 'Will', value: signed(stats.will) },
      { label: 'Speed', value: stats.speed === null || stats.speed === undefined ? '—' : `${stats.speed} ft.` },
    ],
    hp: String(stats.hp ?? '—'),
    ...(result.equipment.armor || result.equipment.shield ? {
      armor: {
        checkPenalty: result.equipment.worn?.checkPenalty ?? 0, maxDex: result.equipment.worn?.maxDex ?? null,
        spellFailure: stats.spellFailure,
      },
    } : {}),
    situational,
    defenses: result.defenses.map(({ label, sources }) => `${label} (${sources.join(', ')})`),
    attacks: combat.equipment.weapons.map((weapon) => ({
      name: weapon.name, attack: weapon.attacks.map(signed).join('/'), damage: weapon.damage, critical: weapon.critical,
      range: weapon.range ? `${weapon.range} ft.` : '', type: weapon.damageType, notes: weapon.notes.join('; '),
      ...(weapon.ammo ? { ammo: weapon.ammo.quantity === 'free' ? `${weapon.ammo.name}, free` : `${weapon.ammo.name} ×${weapon.ammo.quantity}` } : {}),
    })),
    skills: result.skills.map((skill) => ({
      name: skill.name, ability: capital(skill.ability), classSkill: skill.classSkill, trainedOnly: skill.trainedOnly,
      ranks: skill.rank, total: skill.total === null ? '—' : signed(skill.total), notes: skillNotes.get(skill.id) ?? [],
    })),
    languages: [...new Set([...result.languages.automatic, ...result.languages.validChoices])]
      .map((id) => catalog.languages.find((language) => language.id === id)?.name ?? id),
    feats: result.progression.feats.filter(({ id }) => !featureIds.has(id)).map(({ name, note }) => ({ name, note: note ?? '' })),
    features: groups,
    casters,
    ...(gear ? { gear } : {}),
    ...(options.companion && companionView ? { companion: companionView } : {}),
    appendix,
    available,
  };
}
