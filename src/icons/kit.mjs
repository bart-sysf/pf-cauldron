// Copied by scripts/icon-kit.sh next to an installed Font Awesome Pro kit. Selected when CAULDRON_ICON_KIT points at that directory.
import * as light from '@awesome.me/kit-0fc3552a74/icons/classic/light';
import { faHeart as faHeartSolid } from '@awesome.me/kit-0fc3552a74/icons/classic/solid';
import { faCauldronDiceD20 } from '@awesome.me/kit-0fc3552a74/icons/kit/custom';

export const iconSet = {
  icons: {
    arrowLeft: light.faArrowLeft, arrowRight: light.faArrowRight, check: light.faCheck, chevronDown: light.faChevronDown,
    info: light.faCircleInfo, ellipsis: light.faEllipsis, diceD20: light.faDiceD20, cauldron: faCauldronDiceD20,
    heart: light.faHeart, heartSolid: faHeartSolid, warning: light.faTriangleExclamation, xmark: light.faXmark,
    unequip: light.faArrowRightFromBracket, minus: light.faMinus, plus: light.faPlus, gear: light.faGear,
    bookOpen: light.faBookOpen, clockRotateLeft: light.faClockRotateLeft,
    fileExport: light.faFileExport, trash: light.faTrashCan, upload: light.faUpload, sync: light.faArrowsRotate,
    cloudCheck: light.faCloudCheck, cloudSlash: light.faCloudSlash, copy: light.faCopy, share: light.faShareNodes,
    qrcode: light.faQrcode, moon: light.faMoon, eye: light.faEye, fileDown: light.faFileArrowDown, linkSlash: light.faLinkSlash,
  },
  hitDice: { 6: light.faDiceD6, 8: light.faDiceD8, 10: light.faDiceD10, 12: light.faDiceD12 },
};
