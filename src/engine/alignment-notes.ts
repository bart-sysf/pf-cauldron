import type { Alignment } from '../catalog/types';

// Short play-style summaries of the nine Pathfinder 1e alignments, in our own words.
export const alignmentNotes: Record<Alignment, { title: string; text: string }> = {
  'Lawful Good': { title: 'Crusader', text: 'Acts with compassion and keeps their word. Respects honest authority, protects the weak and holds themselves to a code.' },
  'Neutral Good': { title: 'Benefactor', text: 'Does the most good they can without a stake in law or freedom. Helps others and bends rules when kindness needs it.' },
  'Chaotic Good': { title: 'Rebel', text: 'Follows their conscience and values freedom. Resists rules and rulers that hurt people, and is kind without waiting for permission.' },
  'Lawful Neutral': { title: 'Judge', text: 'Puts order first: law, tradition or a personal code. Keeps promises and acts predictably, whatever the outcome for good or evil.' },
  'Neutral': { title: 'Undecided', text: 'Keeps balance or avoids taking sides. Acts as the moment calls for, with no strong pull toward law, chaos, good or evil.' },
  'Chaotic Neutral': { title: 'Free spirit', text: 'Follows impulse and personal freedom. Unpredictable and wary of rules, though not out to harm anyone.' },
  'Lawful Evil': { title: 'Dominator', text: 'Takes what they want within a code or hierarchy. Honors contracts and chains of command, and uses them to rule others.' },
  'Neutral Evil': { title: 'Malefactor', text: 'Does whatever they can get away with. Selfish and without loyalty to either order or disorder.' },
  'Chaotic Evil': { title: 'Destroyer', text: 'Acts on greed, hatred or bloodlust. Violent and unpredictable, and respects no rule or person.' },
};
