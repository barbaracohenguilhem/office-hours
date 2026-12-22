import { CAST, STORIES } from './shared-moments.ts';
import type { GameState } from './simulation.ts';
export interface DiaryPage {
  day: number;
  accomplishment: string;
  connection: string;
  tomorrow: string;
}
export function writeDiary(s: GameState): DiaryPage {
  const done = s.tasks.filter((t) => t.done),
    delivery = s.pressure?.history.find((h) => h.day === s.day && h.status === 'delivered');
  const moment = CAST.map((person) => s.personalLife?.moments.latest[person]).find(
    (m) => m?.day === s.day,
  );
  const reaction = s.reactions?.entries
    .slice()
    .reverse()
    .find((r) => r.day === s.day && CAST.includes(r.target as (typeof CAST)[number]));
  const promise = s.pressure?.projects.find((p) => p.status === 'active' && p.deadlineDay > s.day);
  const followup = s.personalLife?.pending.find((p) => p.due === s.day + 1);
  return {
    day: s.day,
    accomplishment: delivery
      ? `I sent “${delivery.title}” out into the world. For once, the promise and the finished work were the same thing.`
      : done.length
        ? `I finished “${done[0].title}”. ${done.length === s.tasks.length ? 'The last thing on the list got its ending, too.' : 'Not everything found its ending today, but that piece did.'}`
        : 'I found my way through another day. I left some work unfinished; that is something to return to, not the whole story of who I am.',
    connection: moment
      ? `I made time for ${STORIES[moment.person].name}. ${moment.answer === 'listen' ? 'I listened instead of looking for the right thing to say.' : 'I let them see a little of my own life, too.'} ${STORIES[moment.person].item} will remind me of it.`
      : reaction
        ? `${reaction.speaker} carried “${reaction.cause}” away from today. ${reaction.delta > 0 ? 'There is a little more trust between us.' : 'There is something between us to repair. I can start by being more careful with the next promise.'}`
        : s.dailyStats.chatted.length
          ? 'I stopped long enough to talk to someone. A name at the next desk is becoming a person.'
          : 'I mostly kept to myself. Tomorrow I could ask someone how their day is going—and wait for the answer.',
    tomorrow: followup
      ? `There is a thread to pick up: ${followup.title}.`
      : moment
        ? `I wonder what ${STORIES[moment.person].name} will notice on the way in tomorrow.`
        : promise
          ? `“${promise.title}” is still on the table. I can leave a little room for it tomorrow.`
          : s.day >= 5 && !s.endless
            ? 'This week has an ending, but the life around it does not. I get to decide what to carry forward.'
            : 'Tomorrow will have a new page. I would like to leave space for one thing I did not plan.',
  };
}
export function restoreDiary(value: unknown, day: number): DiaryPage[] {
  if (!Array.isArray(value)) return [];
  const text = (v: unknown) =>
    typeof v === 'string'
      ? Array.from(v, (ch) => (ch.charCodeAt(0) > 0x1f && ch !== '<' && ch !== '>' ? ch : ''))
          .join('')
          .slice(0, 800)
      : '';
  return value
    .slice(-60)
    .filter(
      (v) => v && typeof v === 'object' && Number.isInteger(v.day) && v.day >= 1 && v.day <= day,
    )
    .map((v) => ({
      day: v.day,
      accomplishment: text(v.accomplishment),
      connection: text(v.connection),
      tomorrow: text(v.tomorrow),
    }))
    .filter(
      (p, i, a) =>
        p.accomplishment && p.connection && p.tomorrow && a.findIndex((x) => x.day === p.day) === i,
    );
}
