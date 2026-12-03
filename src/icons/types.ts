import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
export type IconName = 'arrowLeft' | 'arrowRight' | 'check' | 'chevronDown' | 'info' | 'ellipsis' | 'diceD20' | 'cauldron'
  | 'heart' | 'heartSolid' | 'warning' | 'xmark' | 'unequip' | 'minus' | 'plus' | 'gear' | 'bookOpen' | 'clockRotateLeft' | 'fileExport' | 'trash' | 'upload'
  | 'sync' | 'cloudCheck' | 'cloudSlash' | 'copy' | 'share' | 'qrcode' | 'moon' | 'eye' | 'fileDown' | 'linkSlash';
export interface IconSet { icons: Record<IconName, IconDefinition>; hitDice: Partial<Record<6 | 8 | 10 | 12, IconDefinition>> }
