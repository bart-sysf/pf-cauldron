/** The 12 Core Rulebook Handle Animal tricks. */
export const companionTricks: readonly { id: string; name: string; dc: number; text: string }[] = [
  { id: 'attack', name: 'Attack', dc: 20, text: 'Attacks apparent enemies you point out.' },
  { id: 'come', name: 'Come', dc: 15, text: 'Comes to you, even if it normally would not.' },
  { id: 'defend', name: 'Defend', dc: 20, text: 'Defends you, or stands ready to defend you.' },
  { id: 'down', name: 'Down', dc: 15, text: 'Breaks off from combat.' },
  { id: 'fetch', name: 'Fetch', dc: 15, text: 'Fetches an item you point out.' },
  { id: 'guard', name: 'Guard', dc: 20, text: 'Stays in place and keeps others from approaching.' },
  { id: 'heel', name: 'Heel', dc: 15, text: 'Follows you closely, even where it normally would not go.' },
  { id: 'perform', name: 'Perform', dc: 15, text: 'Performs simple tricks such as sitting up or rolling over.' },
  { id: 'seek', name: 'Seek', dc: 15, text: 'Searches an area for anything obviously alive or animate.' },
  { id: 'stay', name: 'Stay', dc: 15, text: 'Stays in place, waiting for you to return.' },
  { id: 'track', name: 'Track', dc: 20, text: 'Tracks the scent you present to it.' },
  { id: 'work', name: 'Work', dc: 15, text: 'Pulls or pushes a medium or heavy load.' },
];
