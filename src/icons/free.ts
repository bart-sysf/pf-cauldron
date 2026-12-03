import {
  faArrowLeft, faArrowRight, faCheck, faChevronDown, faCircleInfo, faEllipsis, faDiceD20, faDiceD6, faHeart as faHeartSolid,
  faTriangleExclamation, faXmark, faArrowRightFromBracket, faMinus, faPlus, faGear, faBookOpen, faClockRotateLeft, faFileExport, faUpload, faArrowsRotate,
  faCloud as faCloudSolid, faShareNodes, faQrcode, faFileArrowDown, faLinkSlash,
} from '@fortawesome/free-solid-svg-icons';
import { faHeart, faTrashCan, faCopy, faMoon, faEye, faCloud } from '@fortawesome/free-regular-svg-icons';
import type { IconSet } from './types';

// Font Awesome Free (icons CC BY 4.0). The default icon set; a build can swap it for a Pro kit (see scripts/icon-kit.sh).
export const iconSet: IconSet = {
  icons: {
    arrowLeft: faArrowLeft, arrowRight: faArrowRight, check: faCheck, chevronDown: faChevronDown,
    info: faCircleInfo, ellipsis: faEllipsis, diceD20: faDiceD20, cauldron: faDiceD20,
    heart: faHeart, heartSolid: faHeartSolid, warning: faTriangleExclamation, xmark: faXmark,
    unequip: faArrowRightFromBracket, minus: faMinus, plus: faPlus, gear: faGear,
    bookOpen: faBookOpen, clockRotateLeft: faClockRotateLeft,
    fileExport: faFileExport, trash: faTrashCan, upload: faUpload, sync: faArrowsRotate,
    cloudCheck: faCloudSolid, cloudSlash: faCloud, copy: faCopy, share: faShareNodes,
    qrcode: faQrcode, moon: faMoon, eye: faEye, fileDown: faFileArrowDown, linkSlash: faLinkSlash,
  },
  hitDice: { 6: faDiceD6 },
};
