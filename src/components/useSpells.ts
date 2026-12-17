import { computed, onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import type { Catalog, Spell } from '../catalog/types';
import { loadSpellTexts } from '../catalog/spell-texts-client';
import type { SpellText } from '../catalog/spell-texts-client';
import type { CharacterChoices, evaluateCharacter, PreparedSpell } from '../engine/character';
import {
  clearAll, fillDomainSlots, fillEmpty, findSpell, isChanged, isPreparedCaster, load, prepContext, prepare, remove, rename, replaceAt, saveAs,
  toggleDomain, update, type ClassSpells, type PrepareOptions, type PrepContext, type SlotKind,
} from '../engine/spell-preparation';
import type { DraftSession } from '../storage/draft-session';
import { flash } from './useFlash';
import { isExtractCaster } from '../engine/extracts';
import { dcNotes } from '../engine/spell-modifiers';
import { setShamanDay, wanderingOptions } from '../engine/shaman';

export interface SpellsProps {
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
}
/** The slot the picker is working on. `index` is the prepared entry it holds, when it holds one. */
export interface ActiveSlot { level: number; slot: SlotKind; index?: number }

const empty = (): ClassSpells => ({ prepared: [], saved: [] });
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const spellName = (catalog: Catalog, id: string) => findSpell(catalog, id)?.name ?? id;

/** State and actions of the Spells tab. `spell-preparation.ts` stays the only place that decides what is allowed. */
export function useSpells(props: SpellsProps) {
  const casters = computed(() => props.result.progression.classHistory.flatMap((entry) => {
    const characterClass = props.catalog.classes.find(({ id }) => id === entry.id);
    return entry.casting && characterClass
      ? [{ id: entry.id, name: entry.name, level: entry.level, casting: entry.casting, characterClass, prepares: isPreparedCaster(characterClass) }] : [];
  }));
  /** The Shaman's wandering spirit and hexes for today. */
  const wandering = computed(() => classId.value === 'shaman' ? wanderingOptions(props.catalog, props.choices, props.result) : undefined);
  function setWandering(day: { wanderingSpirit?: string; wanderingHexes?: string[] }) {
    if (props.session.status === 'conflict') return;
    const result = setShamanDay(props.catalog, props.choices, day);
    if (!result.ok) { flash(result.message); return; }
    props.session.choices.session = result.choices.session;
    void props.session.flush();
  }
  const storageKey = computed(() => `cauldron:spells-class:${props.session.id}`);
  const chosenClass = ref('');
  try {
    chosenClass.value = sessionStorage.getItem(storageKey.value) ?? '';
  } catch { /* the choice just isn't remembered */ }
  const classId = computed(() => casters.value.find(({ id }) => id === chosenClass.value)?.id ?? casters.value[0]?.id ?? '');
  function chooseClass(id: string) {
    chosenClass.value = id;
    active.value = undefined;
    try {
      sessionStorage.setItem(storageKey.value, id);
    } catch { /* the choice just isn't remembered */ }
  }
  const caster = computed(() => casters.value.find(({ id }) => id === classId.value));
  const ctx = computed<PrepContext | undefined>(() =>
    caster.value && prepContext(props.catalog, props.choices, props.result.progression, caster.value.id));

  const notes = computed(() => caster.value && !isExtractCaster(caster.value.id)
    ? dcNotes(props.result.progression.spellModifiers, caster.value.id) : []);

  const stored = computed<ClassSpells>(() => props.choices.spells?.classes[classId.value] ?? empty());
  /** What the board shows: stored entries plus the domain slots that fill themselves. */
  const state = computed<ClassSpells>(() => ctx.value && caster.value?.prepares
    ? { ...stored.value, prepared: fillDomainSlots(stored.value.prepared, ctx.value) } : stored.value);
  const prepared = computed(() => state.value.prepared);
  const favorites = computed(() => props.choices.spells?.favorites ?? []);
  const changed = computed(() => isChanged(state.value));
  const basedOnName = computed(() => state.value.saved.find(({ id }) => id === state.value.basedOn)?.name);

  function write(id: string, next: ClassSpells, newFavorites = favorites.value) {
    if (props.session.status === 'conflict') return;
    const classes = { ...props.choices.spells?.classes, [id]: clone(next) };
    props.session.choices.spells = { favorites: [...newFavorites], classes };
    void props.session.flush();
  }
  /** Saves `next` for the active class; a message flashes with Undo back to what was there before. */
  function commit(next: ClassSpells, message?: string) {
    if (props.session.status === 'conflict') return;
    const id = classId.value;
    const before = clone(state.value);
    write(id, next);
    const applied = JSON.stringify(props.session.choices.spells?.classes[id]);
    if (message) flash(message, { label: 'Undo', run: () => {
      if (props.session.status === 'conflict' || JSON.stringify(props.session.choices.spells?.classes[id]) !== applied) {
        flash('That preparation change can no longer be undone.'); return;
      }
      write(id, before); active.value = undefined;
    } });
  }
  // Domain slots fill themselves; persist them the first time the tab sees them.
  watch(state, (value) => {
    if (ctx.value && caster.value?.prepares && value.prepared !== stored.value.prepared
      && JSON.stringify(value.prepared) !== JSON.stringify(stored.value.prepared)) write(classId.value, value);
  }, { immediate: true });

  const texts = shallowRef<Map<string, SpellText>>();
  const textsFailed = ref(false);
  onMounted(() => {
    loadSpellTexts().then((map) => { texts.value = map; }).catch(() => { textsFailed.value = true; });
  });

  function toggleFavorite(spellId: string) {
    if (props.session.status === 'conflict') return;
    const list = favorites.value;
    props.session.choices.spells = {
      favorites: list.includes(spellId) ? list.filter((id) => id !== spellId) : [...list, spellId],
      classes: props.choices.spells?.classes ?? {},
    };
    void props.session.flush();
  }

  const active = ref<ActiveSlot>();
  const sheetOpen = ref(false);
  function activate(slot: ActiveSlot | undefined) {
    active.value = slot;
    sheetOpen.value = Boolean(slot);
  }

  function prepareSpell(spellId: string, target: ActiveSlot, options: PrepareOptions): string | undefined {
    if (!ctx.value) return 'This class has no spells to prepare yet.';
    // A slot that holds a spell gets the new one in its place; an empty slot gets it added.
    const held = target.index !== undefined ? prepared.value[target.index] : undefined;
    const result = held ? replaceAt(prepared.value, target.index!, spellId, options, ctx.value)
      : { ...prepare(prepared.value, spellId, target, options, ctx.value), index: prepared.value.length };
    if (!result.ok) return result.message;
    const { index } = result;
    commit({ ...state.value, prepared: result.prepared }, held
      ? `Replaced ${spellName(props.catalog, held.spellId)} with ${spellName(props.catalog, spellId)}`
      : `Prepared ${spellName(props.catalog, spellId)}`);
    // The slot stays selected and now holds the new spell.
    active.value = { level: target.level, slot: target.slot, index };
    sheetOpen.value = false;
    return undefined;
  }
  const isOpposition = (entry: PreparedSpell) => {
    const spell = findSpell(props.catalog, entry.spellId);
    return Boolean(spell && ctx.value?.characterClass.id === 'wizard' && ctx.value.features.has(`wizard-opposition-${spell.school}`));
  };
  function removeAt(index: number) {
    const entry = prepared.value[index];
    if (!entry) return;
    if (isExtractCaster(classId.value) && entry.cast) return;
    const drop = new Set([index]);
    // An opposition spell holds two slots; removing one frees both.
    if (entry.slot === 'regular' && isOpposition(entry)) {
      const twin = prepared.value.findIndex((other, at) => at !== index && other.slot === 'regular'
        && other.slotLevel === entry.slotLevel && other.spellId === entry.spellId);
      if (twin >= 0) drop.add(twin);
    }
    commit({ ...state.value, prepared: prepared.value.filter((_, at) => !drop.has(at)) },
      `Removed ${spellName(props.catalog, entry.spellId)}`);
    // Select the slot that just opened so the picker is ready for its next spell; a phone keeps its sheet closed.
    active.value = { level: entry.slotLevel, slot: entry.slot };
  }
  function domainAt(level: number) {
    if (ctx.value) commit({ ...state.value, prepared: toggleDomain(prepared.value, level, ctx.value) });
  }
  function fillSlots() {
    if (!ctx.value) return;
    const result = fillEmpty(prepared.value, favorites.value, ctx.value);
    if (!result.filled) return;
    commit({ ...state.value, prepared: result.prepared },
      `Filled ${result.filled} ${result.filled === 1 ? 'slot' : 'slots'}.${result.open ? ` Star spells to fill the other ${result.open}.` : ''}`);
  }
  const fillable = computed(() => ctx.value ? fillEmpty(prepared.value, favorites.value, ctx.value).filled > 0 : false);
  function clearSlots() {
    const removed = prepared.value.filter((entry) => entry.slot !== 'domain').length;
    if (!removed) return;
    commit({ ...state.value, prepared: clearAll(prepared.value, ctx.value) }, `Cleared ${removed} ${removed === 1 ? 'spell' : 'spells'}`);
    active.value = undefined;
  }
  function saveSet(name: string): string | undefined {
    const result = saveAs(state.value, name);
    if (!result.ok) return result.message;
    commit(result.state, `Saved ${result.state.saved.at(-1)!.name}`);
    return undefined;
  }
  function updateSet(id: string) {
    const result = update(state.value, id);
    if (result.ok) commit(result.state, `Updated ${result.state.saved.find((set) => set.id === id)?.name}`);
  }
  function loadSet(id: string) {
    if (!ctx.value) return;
    const result = load(state.value, id, ctx.value);
    if (!result.ok) return;
    const name = result.state.saved.find((set) => set.id === id)?.name;
    commit(result.state, `Loaded ${name}${result.dropped.length ? ` · dropped ${result.dropped.map((dropped) => `${dropped} (${droppedReason(dropped)})`).join(', ')}` : ''}`);
    active.value = undefined;
  }
  const droppedReason = (name: string) => {
    const spell = props.catalog.spells.find((candidate) => candidate.name === name);
    return ctx.value?.spellbook && spell && !ctx.value.spellbook.has(spell.id) ? (ctx.value.characterClass.id === 'witch' ? 'not in your familiar’s spells' : 'not in your spellbook') : "can't be prepared";
  };
  function renameSet(id: string, name: string): string | undefined {
    const result = rename(state.value, id, name);
    if (!result.ok) return result.message;
    commit(result.state);
    return undefined;
  }
  function deleteSet(id: string) {
    const name = state.value.saved.find((set) => set.id === id)?.name;
    commit(remove(state.value, id), `Deleted ${name}`);
  }

  return {
    casters, classId, caster, chooseClass, wandering, setWandering, dcNotes: notes, ctx, state, prepared, favorites, changed, basedOnName, texts, textsFailed, toggleFavorite,
    active: active as Ref<ActiveSlot | undefined>, sheetOpen, activate, prepareSpell, removeAt, domainAt, fillSlots, fillable,
    clearSlots, saveSet, updateSet, loadSet, renameSet, deleteSet, spellName: (id: string) => spellName(props.catalog, id),
    spell: (id: string): Spell | undefined => findSpell(props.catalog, id),
  };
}
export type SpellsApi = ReturnType<typeof useSpells>;
