import type { Catalog } from '../catalog/types';
import { emptySession, type CharacterChoices, type evaluateCharacter } from './character';
import { prepContext, spellAvailability, validPreparedInstance } from './spell-preparation';
import { componentAsk, componentNeeds, consumeComponents, missingList, missingNeeds, type Choice, type Need } from './spell-components';
import { startBuff } from './spell-casting';
import type { Ids } from './inventory';

type Evaluated = ReturnType<typeof evaluateCharacter>;
export type ExtractAction = { kind: 'handoff'; recipient: string } | { kind: 'discard' }
  | { kind: 'drink' | 'consumed'; universalFormulaId?: string; components?: Choice[]; overrideMissing?: boolean; holdEffect?: boolean };
export function changeExtract(catalog: Catalog, choices: CharacterChoices, result: Evaluated, index: number, action: ExtractAction, ids: () => Ids,
  classId = 'alchemist'): { ok: true; choices: CharacterChoices } | { ok: false; message: string } {
  const ctx = prepContext(catalog, choices, result.progression, classId);
  const state = choices.spells?.classes[classId];
  const row = state?.prepared[index];
  if (!ctx || !state || !row || !validPreparedInstance(state.prepared, index, ctx)) return { ok: false, message: 'This extract is unavailable. Restore its class, formula or discovery requirements.' };
  const outstanding = row.infusion?.state === 'outstanding';
  if ((action.kind === 'consumed' || action.kind === 'discard') ? !outstanding : Boolean(row.cast)) return { ok: false, message: 'That extract is already committed or is not outstanding.' };
  const formulaIds = [row.spellId, ...(row.combinedFormulaId ? [row.combinedFormulaId] : [])];
  if (row.infused && formulaIds.includes('universal-formula')) return { ok: false, message: 'Universal Formula cannot be infused.' };
  let next = choices;
  let changed = { ...row, cast: true };
  if (action.kind === 'handoff') {
    const recipient = action.recipient.trim();
    if (!row.infused || !ctx.features.has('alchemist-discovery-infusion') || recipient.length < 1 || recipient.length > 60) return { ok: false, message: 'Choose an infused extract and a recipient of 1–60 characters.' };
    changed = { ...changed, infusion: { recipient, state: 'outstanding' } };
  } else if (action.kind === 'discard') {
    changed = { ...changed, infusion: { ...row.infusion!, state: 'discarded' } };
  } else {
    const effects: string[] = [];
    for (const id of formulaIds) {
      if (id !== 'universal-formula') { effects.push(id); continue; }
      const selected = catalog.spells.find(({ id }) => id === action.universalFormulaId);
      const level = selected?.levels[classId];
      if (!selected || level === undefined || level < 1 || level > 3 || !spellAvailability(selected, ctx, { level, slot: 'regular' }).ok) return { ok: false, message: 'Choose a known mixable formula of level 1–3 for Universal Formula.' };
      effects.push(selected.id);
    }
    const needs = new Map<string, Need>();
    const materialFormulae = formulaIds.flatMap((id) => id === 'universal-formula' ? [id, action.universalFormulaId!] : [id]);
    for (const [at, id] of materialFormulae.entries()) {
      const ask = componentAsk(catalog, id, classId);
      const choice = action.components?.[at];
      if ((choice?.count !== undefined && (!Number.isSafeInteger(choice.count) || choice.count < (ask?.per?.min ?? 1) || choice.count > 99))
        || (choice?.variant !== undefined && (!Number.isSafeInteger(choice.variant) || choice.variant < 0 || choice.variant >= (ask?.variants?.length ?? 0)))) return { ok: false, message: 'Choose valid component quantities and variants.' };
      for (const need of componentNeeds(catalog, id, classId, choice).needs.filter(({ kind }) => kind === 'material')) {
        const key = need.itemIds.join(':');
        const previous = needs.get(key);
        needs.set(key, { ...need, quantity: need.quantity + (previous?.quantity ?? 0) });
      }
    }
    const materials = [...needs.values()];
    const missing = missingNeeds(choices.inventory, materials);
    if (missing.length && !action.overrideMissing) return { ok: false, message: `Missing ${missingList(catalog, missing)}. Confirm use without the missing materials.` };
    const consumed = consumeComponents(choices.inventory, catalog, materials, 'Alchemist extract', ids);
    next = { ...next, inventory: consumed.inventory };
    changed = { ...changed, ...(consumed.used.length ? { components: consumed.used } : {}),
      ...(formulaIds.includes('universal-formula') ? { castAs: action.universalFormulaId } : {}),
      ...(outstanding ? { infusion: { ...row.infusion!, state: 'used' as const } } : {}) };
    if (action.kind === 'drink' && effects.length === 1 && !row.combinedFormulaId && !formulaIds.includes('universal-formula') && !action.holdEffect) {
      next = startBuff(catalog, next, effects[0], effects[0], ctx.classLevel).choices;
      if (effects[0] === 'bomber-s-eye') {
        const session = next.session ?? emptySession();
        next = { ...next, session: { ...session, effects: [...new Set([...session.effects, 'bomber-s-eye'])], rounds: { ...session.rounds, 'bomber-s-eye': ctx.classLevel } } };
      }
    }
  }
  return { ok: true, choices: { ...next, spells: { ...choices.spells!, classes: { ...choices.spells!.classes,
    [classId]: { ...state, prepared: state.prepared.map((entry, at) => at === index ? changed : entry) } } } } };
}
