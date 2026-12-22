import type { PersonalAction } from './personal-life.ts';

export type HomePose = 'sketch' | 'phone' | 'music' | 'garden' | 'pet' | 'stir';
interface HomeScene {
  station: string;
  pose: HomePose;
  title: string;
  detail: string;
}
const scenes: Record<string, HomeScene> = {
  zine: {
    station: 'home-seat',
    pose: 'sketch',
    title: 'A little city zine',
    detail: 'One line for the shape. Another for the bit you almost missed.',
  },
  music: {
    station: 'home-seat',
    pose: 'music',
    title: 'A song after five',
    detail: 'There is time to play that phrase again and hear where it wants to go.',
  },
  garden: {
    station: 'home-window',
    pose: 'garden',
    title: 'A window garden',
    detail: 'Turn the pot a little. The newest leaves are leaning into the light.',
  },
  community: {
    station: 'home-seat',
    pose: 'sketch',
    title: 'The neighbourhood table',
    detail: 'A scrap of paper, a few names and one more place at the table.',
  },
  family: {
    station: 'home-seat',
    pose: 'phone',
    title: 'A familiar voice',
    detail: 'The voice at the other end is already smiling.',
  },
  reflect: {
    station: 'home-seat',
    pose: 'sketch',
    title: 'A page for yourself',
    detail: 'You write down one thing you want to keep from today.',
  },
  care: {
    station: 'home-kitchen',
    pose: 'stir',
    title: 'Make home feel good',
    detail: 'Tomorrow’s breakfast is taking shape. There is no rush.',
  },
  pet: {
    station: 'home-cat',
    pose: 'pet',
    title: 'A minute with Miso',
    detail: 'Miso leans into your hand, then asks for the exact same thing again.',
  },
};
export function homeSceneFor(a: PersonalAction): HomeScene | null {
  return a.type === 'practice' || a.type === 'ritual' ? (scenes[a.id] ?? null) : null;
}
