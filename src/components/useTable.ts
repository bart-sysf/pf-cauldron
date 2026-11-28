import { computed } from 'vue';
import type { Catalog } from '../catalog/types';
import { abilityNames, customStatNames, emptySession, type CharacterChoices, type evaluateCharacter, type TableSession } from '../engine/character';
import type { DraftSession } from '../storage/draft-session';
import { flash } from './useFlash';
import { forgetUndo } from './useTableUndo';

export interface TableProps {
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
}

export const signed = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : value >= 0 ? `+${value}` : `-${-value}`;

export const saveNames = { fort: 'Fortitude (CON)', ref: 'Reflex (DEX)', will: 'Will (WIS)', saves: 'All saves' } as const;

/** State and actions every At the table section shares. `session.ts` stays the only place that decides the rules. */
export function useTable(props: TableProps) {
  const state = computed(() => props.choices.session ?? emptySession());
  const locked = computed(() => props.session.status === 'conflict');
  /** Saves the session; a message flashes when given. */
  function commit(next: TableSession, message?: string) {
    if (locked.value) return;
    forgetUndo();
    props.session.choices.session = next;
    void props.session.flush();
    if (message) flash(message);
  }
  const maxHp = computed(() => props.result.stats.hp);
  const conScore = computed(() => props.result.currentAbilities.con.score ?? 10);
  const skillName = (id: string) => props.catalog.skills.find((skill) => skill.id === id)?.name ?? id;
  /** Chip text for a custom modifier, for example `+2 Diplomacy`. */
  function customText(modifier: TableSession['custom'][number]) {
    const { target } = modifier;
    const name = target.kind === 'skill' ? (target.skill === 'all' ? 'All skills' : skillName(target.skill))
      : target.kind === 'save' ? saveNames[target.save] : target.kind === 'stat' ? customStatNames[target.stat] : abilityNames[target.ability];
    return `${signed(modifier.value)} ${name}`;
  }
  return { state, locked, commit, maxHp, conScore, skillName, customText };
}
