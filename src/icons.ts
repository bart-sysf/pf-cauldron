import { config } from '@fortawesome/fontawesome-svg-core';
import {
  faArrowLeft, faArrowRight, faHeart, faCheck, faChevronDown, faCircleInfo, faEllipsis,
  faArrowRightFromBracket, faXmark, faMinus, faPlus, faDiceD6, faDiceD8, faDiceD10, faDiceD12, faDiceD20, faTriangleExclamation,
  faGear, faFileExport, faTrashCan, faUpload, faArrowsRotate, faCloudCheck, faCloudSlash, faCopy, faShareNodes, faQrcode,
  faEye, faFileArrowDown, faLinkSlash, faMoon,
} from '@awesome.me/kit-0fc3552a74/icons/classic/light';
import { faHeart as faHeartSolid } from '@awesome.me/kit-0fc3552a74/icons/classic/solid';
import { faCauldronDiceD20 } from '@awesome.me/kit-0fc3552a74/icons/kit/custom';

// Astro renders the SVGs on the server; the CSS is imported once in BuilderPage.astro.
config.autoAddCss = false;

export const icons = {
  arrowLeft: faArrowLeft, arrowRight: faArrowRight, check: faCheck, chevronDown: faChevronDown,
  info: faCircleInfo, ellipsis: faEllipsis, diceD20: faDiceD20, cauldron: faCauldronDiceD20,
  heart: faHeart, heartSolid: faHeartSolid, warning: faTriangleExclamation, xmark: faXmark, unequip: faArrowRightFromBracket, minus: faMinus, plus: faPlus,
  gear: faGear, fileExport: faFileExport, trash: faTrashCan, upload: faUpload,
  sync: faArrowsRotate, cloudCheck: faCloudCheck, cloudSlash: faCloudSlash, copy: faCopy, share: faShareNodes, qrcode: faQrcode, moon: faMoon,
  eye: faEye, fileDown: faFileArrowDown, linkSlash: faLinkSlash,
};
const hitDice = { 6: faDiceD6, 8: faDiceD8, 10: faDiceD10, 12: faDiceD12 } as const;
/** Hit die icon; core classes use d6–d12, anything else falls back to the d20. */
export function hitDieIcon(sides: number) {
  return hitDice[sides as keyof typeof hitDice] ?? faDiceD20;
}
