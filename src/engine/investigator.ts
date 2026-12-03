import type { Catalog } from '../catalog/types';
import type { TableSession, evaluateCharacter } from './character';

export interface InspirationView {
  maximum: number; left: number;
  die: string;
  tenacious: boolean;
  attackSaveCost: 1 | 2;
  allSkills: boolean;
  freeSkills: string[];
}

export function inspirationView(_catalog: Catalog, _result: ReturnType<typeof evaluateCharacter>, _session: TableSession): InspirationView | undefined {
  return undefined;
}

export function spendInspiration(session: TableSession, _view: InspirationView, _cost: number):
  { ok: true; session: TableSession } | { ok: false; message: string } {
  return { ok: true, session };
}
