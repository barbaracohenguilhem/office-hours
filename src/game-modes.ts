export type GameMode = 'office' | 'studio';
export const GAME_MODES: Record<
  GameMode,
  {
    name: string;
    path: string;
    role: string;
    goal: string;
    rhythm: string;
    money: string;
    people: string;
  }
> = {
  office: {
    name: 'Office life',
    path: '/',
    role: 'Be part of the team.',
    goal: 'Live a five-day story of work, friendships and evenings at home. There is no single score to chase; your choices shape the ending. Continued play opens afterward.',
    rhythm:
      'Walk to workstations and finish hands-on tasks. Menus pause time; completed activities spend shift time. Clock out to collect your pay and go home.',
    money: 'Your wallet pays for meals, home and personal upgrades.',
    people: 'Get to know colleagues, earn trust and build a life beyond your job title.',
  },
  studio: {
    name: 'Independent',
    path: '/studio.html',
    role: 'Build a team of your own.',
    goal: 'In twenty working days, deliver 8 projects, earn $8,000 in revenue and reach 65 reputation. Running out of cash or missing the launch target ends the run; success opens continued play.',
    rhythm:
      'Your team works on assigned client projects while the clock runs. Menus and building pause time. Clock out to run the remaining shift and settle wages and overhead.',
    money: 'Studio cash pays for staff, furniture and operating costs—not your personal wallet.',
    people: 'Hire specialists, support their ambitions and keep the promises your studio makes.',
  },
};
export const SHARED_UI = {
  pauseTitle: 'A moment to yourself.',
  pauseLabel: 'PAUSED',
  resume: 'Back to your day',
  clock: 'The clock pauses while you decide.',
  close: 'Close dialog',
  cancel: 'Go back',
  modes: 'Two ways to play',
  saves: 'Saves & recovery',
  help: 'How to play',
  journal: 'Journal',
  people: 'People',
  projects: 'Projects',
  clockOut: 'Clock out',
} as const;
export const SEPARATE_STORIES =
  'Two stories in one game. Each mode has its own save, money and goals. Switching never transfers or resets progress.';
export function nextGameSpeed(speed: number): 1 | 2 | 4 {
  return speed === 1 ? 2 : speed === 2 ? 4 : 1;
}
export function sharedTerms(mode: GameMode): { term: string; meaning: string }[] {
  return [
    { term: 'People', meaning: GAME_MODES[mode].people },
    {
      term: 'Projects',
      meaning:
        mode === 'office'
          ? 'Multi-day client promises, introduced by Morgan. Daily tasks remain your personal work list.'
          : 'Signed client work for your studio. Assign staff, review quality and deliver before the agreed deadline.',
    },
    {
      term: 'Journal',
      meaning:
        mode === 'office'
          ? 'Remembered decisions and reactions, in your computer. Your evening diary is a personal reflection.'
          : 'Studio stories, decisions and later consequences. The financial ledger stays under Finances.',
    },
    { term: 'Clock out', meaning: GAME_MODES[mode].rhythm },
  ];
}
export function modeProgress(mode: GameMode, raw: string | null): string {
  if (!raw) return 'A new story, or recover a save in this mode.';
  try {
    const value = JSON.parse(raw);
    return `${GAME_MODES[mode].name} · Day ${Math.floor(value.day)} · ${String(value.name).slice(0, 48)}`;
  } catch {
    return 'Check Saves & recovery in this mode.';
  }
}

/** No navigation until the caller has verified this mode's save. */
export function switchGameMode(
  current: GameMode,
  next: GameMode,
  save: () => boolean,
  navigate: (path: string) => void,
): boolean {
  if (current === next) return true;
  if (!save()) return false;
  navigate(GAME_MODES[next].path);
  return true;
}

type KeyboardTarget = {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
};

/** Yield keyboard events to form fields on any key, and to focused buttons/links on Space or Enter. */
export function shouldYieldKeyToControl(
  target: EventTarget | KeyboardTarget | null,
  key: string,
): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as KeyboardTarget;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || el.isContentEditable)
    return true;
  if (key !== ' ' && key !== 'Enter') return false;
  if (typeof el.closest === 'function')
    return Boolean(el.closest('button, a[href], [role="button"]'));
  return tag === 'BUTTON' || tag === 'A';
}
