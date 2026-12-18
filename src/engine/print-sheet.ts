import { kiCounter, ninjaKiFeature } from './ki';
import type { SpellText } from '../catalog/spell-texts';
import type { AbilityId, Catalog, Spell } from '../catalog/types';
import { evaluateCharacter, type CharacterChoices } from './character';
import { proficiencyLabels } from './class-preview';
import { formatCoins } from './coins';
import { evaluateCompanion, type CompanionView } from './companion';
import { customName, entryWeight } from './customization';
import { conditionalAmount, targetLabels, vsText } from './features';
import { isExtractCaster } from './extracts';
import { ruleChoiceText } from './rule-choices';
import { casterLevelFor, situationalSpellLines, spellNumbers, spellResistanceFor } from './spell-modifiers';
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
export interface PrintHeader {
  level: string; race: string; genderAge: string; heightSize: string; weight: string;
  deityAlignment: string; languages: string;
}
export interface PrintSave {
  name: 'Fortitude' | 'Reflex' | 'Will'; ability: string; total: string; base: string; abilityMod: string; misc: string;
}
export interface PrintSkill {
  name: string; ability: string; abilityMod: string; total: string; ranks: number; misc: string;
  classSkill: boolean; untrained: boolean; armorCheck: boolean;
}
export interface PrintWeapon {
  name: string; light: boolean; type: string; attack: string; damage: string; critical: string; range: string;
  increments?: string; special?: string;
}
export interface PrintSpellRow {
  spell: PrintSpell; uses: number | 'at-will'; save: string; range: string;
  time: string; timeAndDuration: string; effect: string; metamagic: string;
}
type PrintLocation = 'Equipped' | 'Carried' | 'Stored';
export interface PrintCaster {
  classId: string; name: string; casterLevel: number; ability: string; prepares: boolean;
  /** Spell resistance and the bonuses with a condition. */
  notes: string[];
  levels: {
    level: number; boxes: number; marks: ('D' | 'S')[]; atWill: boolean; dc: number | null;
    spells: { spell: PrintSpell; box: boolean }[];
    head: string; rows: PrintSpellRow[];
  }[];
  spellbook?: { level: number; spells: PrintSpell[] }[];
}
export interface PrintSheet {
  name: string;
  header: PrintHeader;
  basics: { maxHp: string; initiative: string; speed: string; dr: string };
  ac: { total: string; touch: string; flat: string; parts: { label: string; value: string }[] };
  attackRow: { label: 'BAB' | 'Melee' | 'Ranged' | 'Hit Die' | 'CMB' | 'CMD' | 'SR'; value: string }[];
  saves: PrintSave[];
  saveNotes: string[];
  combatNotes: string[];
  printedSkills: PrintSkill[];
  skillNotes: string[];
  weapons: PrintWeapon[];
  twoWeapon?: { attacks: string; damage: string };
  armorRows: { name: string; type: string; bonus: string }[];
  armorLine?: string;
  proficiencies: { weapons: string; armor: string; shields: string };
  bio: string;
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
  features: { group: string; items: { name: string; type?: string; meta: string; uses?: string; boxes: number; ki?: true; summary: string }[] }[];
  casters: PrintCaster[];
  gear?: {
    coins: string;
    coinsText: string;
    groups: { label: PrintLocation; rows: { name: string; location: PrintLocation; quantity: number; weight: string; charges?: string }[] }[];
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
const saves = [['fort', 'Fortitude'], ['ref', 'Reflex'], ['will', 'Will']] as const;
const parenthetical = (value: string, detail: string) => value && detail ? `${value} (${detail})` : value || detail;

/** The condition with its trailing space, or nothing for a bonus that always counts. */
const condition = (vs: string) => vs === 'always' ? '' : `${vsText(vs)} `;

export function printSheet(catalog: Catalog, choices: CharacterChoices, options: PrintOptions,
  texts?: ReadonlyMap<string, SpellText>): PrintSheet {
  const clean = cleanChoices(choices);
  const result = evaluateCharacter(catalog, clean);
  const combat = combatSummary(catalog, clean, result.progression);
  const { stats } = result;
  const skillNotes = new Map<string, string[]>();
  const saveNotes: string[] = [];
  const combatNotes: string[] = [];

  const situational = result.conditionals.flatMap((entry) => {
    const text = `${conditionalAmount(entry)} `;
    const skillId = entry.target.startsWith('skill:') ? entry.target.slice(6) : undefined;
    if (skillId) {
      skillNotes.set(skillId, [...skillNotes.get(skillId) ?? [], `${text}${condition(entry.vs)}(${entry.sources.join(', ')})`]);
      return [];
    }
    const note = `${text}${saveTargets[entry.target] ?? (entry.target.startsWith('check:') ? targetLabels[entry.target] : undefined) ?? entry.target} ${condition(entry.vs)}(${entry.sources.join(', ')})`;
    (['fort', 'ref', 'will', 'saves'].includes(entry.target) ? saveNotes : combatNotes).push(note);
    return [note];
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
      feature.unavailable,
    ].filter(Boolean).join(' · ');
    const max = feature.usesMax;
    const ki = feature.id === ninjaKiFeature;
    const sharedStrike = feature.id === kiCounter && result.progression.ki?.ninjaLevel;
    const strike = sharedStrike ? feature.values.find(({ label }) => label === 'Ki strike')?.text : undefined;
    group.items.push({
      name: sharedStrike ? 'Ki strike' : feature.name, ...(feature.type ? { type: feature.type } : {}), meta, uses: feature.uses,
      boxes: (feature.usesPer === 'day' || ki) && max !== undefined && max >= 1 && max <= 20 ? max : 0,
      ...(ki ? { ki: true as const } : {}),
      summary: strike ? `Unarmed strikes count as ${strike}.` : feature.summary,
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
      const mods = isExtractCaster(entry.id) ? [] : result.progression.spellModifiers;
      const bonusFor = (id: string) => spellNumbers(mods, entry.id, findSpell(catalog, id));
      const printSpell = (id: string, extra: Partial<PrintSpell> = {}, cl = casterLevel + bonusFor(id).casterLevel): PrintSpell => {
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
        const entries = prepares
          ? prepared.filter(({ slotLevel }) => slotLevel === row.level).map((spell) => {
            const feats = (spell.metamagic ?? []).map((id) => catalog.feats.find((feat) => feat.id === id)?.name ?? id);
            const cl = casterLevel + bonusFor(spell.spellId).casterLevel
              + (spell.slot === 'domain' ? domainSpellBonus(result.progression.owned, entry.id, spell.domain) : 0);
            const base = printSpell(spell.spellId, spell.slot === 'domain' ? { tag: 'D' } : spell.slot === 'school' ? { tag: 'S' } : {},
              cl);
            const line = feats.length ? [base.line, `+ ${feats.join(', ')}`].filter(Boolean).join(' · ') : base.line;
            return { spell: { ...base, line }, cl, metamagic: feats.join(', ') };
          })
          : known.filter((spell) => spellLevelFor(spell, entry.id, ctx.casting) === row.level)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((spell) => ({ spell: printSpell(spell.id), cl: casterLevel + bonusFor(spell.id).casterLevel, metamagic: '' }));
        const boxes = atWill ? 0 : row.regular;
        const levelName = `Level ${row.level}`;
        const slotsText = [String(boxes), ...marks].join(' + ');
        const head = row.level === 0 ? 'Cantrips (Level 0) — at will'
          : atWill ? `${levelName} — at will`
          : prepares ? `${levelName} — Prepared: ${slotsText}` : `${levelName} — ${slotsText} per day`;
        const rows = new Map<string, PrintSpellRow>();
        for (const { spell, cl, metamagic } of entries) {
          const key = JSON.stringify([spell.id, spell.line, spell.tag]);
          const existing = rows.get(key);
          if (existing) {
            if (prepares && typeof existing.uses === 'number') existing.uses++;
            continue;
          }
          const text = texts?.get(spell.id);
          const range = text?.range && resolveRange(text.range, cl);
          const duration = text?.duration && durationLabel(text.duration, cl);
          rows.set(key, {
            spell, metamagic, uses: prepares ? (row.level === 0 ? 'at-will' : 1) : 0,
            save: text ? [text.save, row.dc !== null ? `DC ${row.dc + bonusFor(spell.id).dc}` : '', text.spellResistance && `SR ${text.spellResistance}`]
              .filter(Boolean).join(', ') || '—' : '—',
            range: range || '—',
            time: [range, text?.castingTime, duration].filter(Boolean).join(' · ') || '—',
            timeAndDuration: [text?.castingTime, duration].filter(Boolean).join(' · ') || '—',
            effect: text?.target ?? text?.area ?? text?.effect ?? '—',
          });
        }
        return {
          level: row.level, boxes, marks, atWill, dc: row.dc, head, rows: [...rows.values()],
          spells: entries.map(({ spell }) => ({ spell, box: prepares })),
        };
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
      const classLevel = casterLevelFor(mods, entry.id, casterLevel);
      const resistance = spellResistanceFor(mods, entry.id, classLevel);
      casters.push({
        classId: entry.id, name: entry.name, casterLevel: classLevel, ability: capital(ctx.casting.ability), prepares, levels,
        notes: [...(resistance === undefined ? [] : [`Spell resistance ${signed(resistance)}`]), ...situationalSpellLines(mods, entry.id)],
        ...(spellbook ? { spellbook } : {}),
      });
    }
  }

  let gear: PrintSheet['gear'];
  if (options.gear && clean.inventory) {
    const inventory = clean.inventory;
    const rows = (label: PrintLocation, location: 'equipped' | 'carried' | 'stored') => inventory.entries.filter((entry) => entry.location === location)
      .map((entry) => ({
        name: customName(catalog, entry), location: label, quantity: entry.quantity,
        weight: `${Math.round(entryWeight(catalog, entry) * entry.quantity * 100) / 100} lb.`,
        ...(entry.usesLeft !== undefined && entry.usesTotal !== undefined ? { charges: `${entry.usesLeft}/${entry.usesTotal}` } : {}),
      }));
    const { load } = result.equipment;
    const coins = formatCoins(inventory.coins);
    gear = {
      coins, coinsText: coins,
      groups: ([['Equipped', 'equipped'], ['Carried', 'carried'], ['Stored', 'stored']] as const)
        .map(([label, location]) => ({ label, rows: rows(label, location) })).filter(({ rows }) => rows.length),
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

  const { classBreakdown } = result;
  const classLevels = classBreakdown.map(({ name, level }) => `${name} ${level}`).join(' / ');
  const hitDice = new Set(classBreakdown.flatMap(({ id }) => {
    const cls = catalog.classes.find((entry) => entry.id === id);
    return cls ? [`d${cls.hitDie}`] : [];
  }));
  const languages = [...new Set([...result.languages.automatic, ...result.languages.validChoices])]
    .map((id) => catalog.languages.find((language) => language.id === id)?.name ?? id);
  const defenses = result.defenses.map(({ label, sources }) => `${label} (${sources.join(', ')})`);
  const attacks = combat.equipment.weapons.map((weapon) => ({
    name: weapon.name, attack: weapon.attacks.map(signed).join('/'), damage: weapon.damage, critical: weapon.critical,
    range: weapon.range ? `${weapon.range} ft.` : '', type: weapon.damageType, notes: weapon.notes.join('; '),
    ...(weapon.ammo ? { ammo: weapon.ammo.quantity === 'free' ? `${weapon.ammo.name}, free` : `${weapon.ammo.name} ×${weapon.ammo.quantity}` } : {}),
  }));
  const weapons = combat.equipment.weapons.map((weapon, index): PrintWeapon => {
    const { notes, ammo, ...attack } = attacks[index];
    const special = [notes, ammo].filter(Boolean).join('; ');
    const increments = weapon.kind !== 'melee' && weapon.range
      ? [2, 3, 4, 5].map((step) => `${step}× ${signed(weapon.hit - 2 * (step - 1))}`).join(' · ')
      : undefined;
    return { ...attack, light: weapon.category === 'light', ...(special ? { special } : {}), ...(increments ? { increments } : {}) };
  });
  const { armor, shield, worn } = result.equipment;
  const armorRow = (name: string, type: string) => ({
    name, type, bonus: signed(combat.acParts.find((part) => part.label === name)?.value),
  });
  const armorRows = [
    ...(armor ? [armorRow(armor.name, armor.category.toUpperCase())] : []),
    ...(shield ? [armorRow(shield.name, 'Shield')] : []),
  ];
  const proficiencies: Record<keyof PrintSheet['proficiencies'], string[]> = { weapons: [], armor: [], shields: [] };
  for (const id of result.progression.proficiencies) {
    const type = ['light-armor', 'medium-armor', 'heavy-armor'].includes(id) ? 'armor'
      : ['shields', 'tower-shields'].includes(id) ? 'shields' : 'weapons';
    proficiencies[type].push(proficiencyLabels[id] ?? catalog.items.find((item) => item.id === id)?.name ?? id);
  }
  const proficiencyText = (type: keyof typeof proficiencies) =>
    proficiencies[type].sort((a, b) => a.localeCompare(b)).join(', ') || 'None';
  const hp = plain(stats.hp);
  const speed = stats.speed == null ? '—' : `${stats.speed} ft.`;
  const { twoWeapon } = combat.equipment;

  return {
    name: clean.name.trim() || 'Unnamed character',
    header: {
      level: classBreakdown.length > 1 ? `${classLevels} (${result.totalLevel})` : classLevels,
      race: result.race?.name ?? '',
      genderAge: parenthetical(clean.gender.trim(), clean.age.trim()),
      heightSize: parenthetical(clean.height.trim(), stats.size ? capital(String(stats.size)) : ''),
      weight: clean.weight.trim(),
      deityAlignment: [result.deity?.name, clean.alignment.trim()].filter(Boolean).join(', '),
      languages: languages.join(', '),
    },
    basics: {
      maxHp: hp, initiative: signed(stats.initiative), speed,
      dr: result.defenses.filter(({ kind }) => kind === 'dr').map(({ label }) => label).join(', ') || '—',
    },
    ac: {
      total: plain(stats.ac), touch: plain(stats.touchAc), flat: plain(stats.flatFootedAc),
      parts: combat.acParts.map(({ label, value }) => ({ label, value: signed(value) })),
    },
    attackRow: [
      { label: 'BAB', value: signed(stats.bab) }, { label: 'Melee', value: signed(stats.melee) },
      { label: 'Ranged', value: signed(stats.ranged) }, { label: 'Hit Die', value: [...hitDice].join(' / ') || '—' },
      { label: 'CMB', value: signed(stats.cmb) }, { label: 'CMD', value: plain(stats.cmd) },
      { label: 'SR', value: result.defenses.find(({ kind }) => kind === 'sr')?.label.replace(/^SR /, '') ?? '—' },
    ],
    saves: saves.map(([id, name]) => {
      const { ability } = result.saveAbilities[id];
      const base = combat.baseSaves[id];
      const mod = result.currentAbilities[ability].modifier;
      const total = stats[id];
      const known = total != null && mod != null;
      return {
        name, ability: ability.toUpperCase(), base: signed(base), total: signed(known ? total : null),
        abilityMod: signed(known ? mod : null), misc: signed(known ? total - base - mod : null),
      };
    }),
    saveNotes,
    combatNotes: [...combatNotes, ...defenses],
    printedSkills: result.skills.filter(({ rank, trainedOnly, id }) =>
      rank >= 1 || (!trainedOnly && !/^(craft|perform|profession)-/.test(id))).map((skill) => ({
      name: skill.name, ability: skill.ability.toUpperCase(), abilityMod: signed(skill.bits.abilityModifier),
      total: signed(skill.total), ranks: skill.rank,
      misc: signed(skill.total === null || skill.bits.abilityModifier === null
        ? null : skill.total - skill.rank - skill.bits.abilityModifier),
      classSkill: skill.classSkill, untrained: !skill.trainedOnly, armorCheck: skill.ability === 'str' || skill.ability === 'dex',
    })),
    skillNotes: result.skills.flatMap(({ id, name }) => (skillNotes.get(id) ?? []).map((note) => `${name}: ${note}`)),
    weapons,
    ...(twoWeapon ? { twoWeapon: {
      attacks: twoWeapon.attacks.map(signed).join('/'), damage: `Main ${twoWeapon.main.damage} · Off ${twoWeapon.off.damage}`,
    } } : {}),
    armorRows,
    ...(armorRows.length ? { armorLine: `Check penalty ${worn?.checkPenalty ?? 0} · Max Dex ${signed(worn?.maxDex)} · Spell failure ${stats.spellFailure}%` } : {}),
    proficiencies: { weapons: proficiencyText('weapons'), armor: proficiencyText('armor'), shields: proficiencyText('shields') },
    bio: clean.bio.trim(),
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
      { label: 'Speed', value: speed },
    ],
    hp,
    ...(armor || shield ? {
      armor: {
        checkPenalty: worn?.checkPenalty ?? 0, maxDex: worn?.maxDex ?? null,
        spellFailure: stats.spellFailure,
      },
    } : {}),
    situational,
    defenses,
    attacks,
    skills: result.skills.map((skill) => ({
      name: skill.name, ability: capital(skill.ability), classSkill: skill.classSkill, trainedOnly: skill.trainedOnly,
      ranks: skill.rank, total: skill.total === null ? '—' : signed(skill.total), notes: skillNotes.get(skill.id) ?? [],
    })),
    languages,
    feats: result.progression.feats.filter(({ id }) => !featureIds.has(id)).map(({ id, name, note }) => {
      const choice = ruleChoiceText(result.progression.ruleChoices, 'feat', id);
      return { name, note: [choice && `${choice}.`, note].filter(Boolean).join(' ') };
    }),
    features: groups,
    casters,
    ...(gear ? { gear } : {}),
    ...(options.companion && companionView ? { companion: companionView } : {}),
    appendix,
    available,
  };
}
