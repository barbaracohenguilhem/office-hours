/* Small, optional conversations. All authored text lives here so save files
   keep only the choices that happened, never a copy of the script. */
import type { Person } from './personal-life.ts';

export type Answer = 'listen' | 'share';
export interface Encounter {
  day: number;
  person: Person;
  beat: number;
  answer: Answer;
}
export interface Keepsake extends Encounter {
  used: number;
}
export interface MomentHistory {
  offeredDay: number;
  visits: Record<Person, number>;
  latest: Partial<Record<Person, Encounter>>;
  shelf: Partial<Record<Person, Keepsake>>;
}
interface Exchange {
  label: string;
  reply: string;
  tomorrow: string;
}
interface Beat {
  title: string;
  opening: string;
  listen: Exchange;
  share: Exchange;
}
export interface Story {
  name: string;
  station: 'coffee' | 'lounge';
  place: string;
  invite: string;
  item: string;
  stillLife: string;
  use: string;
  evening: string;
  fromHome: string;
  afterListen: string;
  afterShare: string;
  again: string;
  beats: readonly Beat[];
}
export const CAST = ['maya', 'theo', 'jules', 'leon'] as const;
export const STORIES: Record<Person, Story> = {
  maya: {
    name: 'Maya',
    station: 'coffee',
    place: 'Coffee bar',
    invite: 'I poured two by accident. Coffee?',
    item: 'Maya’s drawing of two mugs',
    stillLife:
      'A pencil drawing on the back of a receipt. One mug is chipped. The other has your thumbprint on it.',
    use: 'Draw something at your window',
    evening:
      'You draw a spoon on the back of an envelope. The bent reflection in it looks a little like your kitchen. You send Maya a photo.',
    fromHome:
      'I have looked at your spoon three times. I never noticed how much of a room fits inside one.',
    afterListen: 'You asked which details I keep. I started writing them in the margins.',
    afterShare:
      'I caught myself trying your game on the train: what will I still remember tomorrow?',
    again: 'I saved you the chipped mug. I still think it makes the better drawing.',
    beats: [
      {
        title: 'The chipped cup',
        opening:
          '“See that chip on your cup? If I draw the logo, it could be any mug in the world. If I draw the chip, it’s yours.” She turns over a receipt. Two mugs, three pencil lines each.',
        listen: {
          label: 'Ask her which cup she drew first.',
          reply:
            '“Yours. You turned the chipped bit away from your lip without even looking.” She slides you the drawing.',
          tomorrow:
            'I drew the handrail on the train today. The paint is worn away where everyone holds it. Same idea as your cup.',
        },
        share: {
          label: 'Tell her one tiny thing you noticed today.',
          reply:
            'You tell her about a bird bathing in a dented traffic cone. She laughs and puts the date on the receipt. “Keep it. We’ll trade observations.”',
          tomorrow:
            'Today’s trade: somebody knitted a little sleeve for the bus stop sign. Your turn whenever you see something.',
        },
      },
      {
        title: 'A name on the wall',
        opening:
          '“They asked what to put on the label beside my drawing. My hand started writing my job title. I don’t want that on there.”',
        listen: {
          label: 'Ask what she wishes the label said.',
          reply: '“Maya. Takes the long way home.” She finally puts the pen down.',
          tomorrow: 'The label is two lines long. I left the job title off.',
        },
        share: {
          label: 'Tell her what you would sign your own work.',
          reply: 'For a minute you trade terrible pen names. Then she writes her own name in ink.',
          tomorrow: 'I signed it in ink. Kept the page of terrible pen names as well.',
        },
      },
      {
        title: 'The long way home',
        opening:
          'Maya unfolds two maps. One shows streets; the other is nothing but drawings of the corners where she stopped.',
        listen: {
          label: 'Let her take you through her map.',
          reply:
            'She remembers a smell and a conversation for every corner. The shortest route doesn’t appear on the page.',
          tomorrow: 'Found another corner for the slow map. It smells like toasted sugar.',
        },
        share: {
          label: 'Add a corner from your own route.',
          reply: 'You add a lopsided streetlight. She draws a dotted line between your routes.',
          tomorrow: 'I passed your streetlight and knew exactly why you picked it.',
        },
      },
    ],
  },
  theo: {
    name: 'Theo',
    station: 'lounge',
    place: 'The lounge',
    invite: 'Can I show you something a bit wonky?',
    item: 'Theo’s crooked bowl',
    stillLife:
      'A small blue bowl. A thumb-sized hollow in the rim fits your hand surprisingly well.',
    use: 'Have soup in the crooked bowl',
    evening:
      'You fill the bowl right up to its crooked lip. It holds a perfectly ordinary soup. You send Theo a picture of it doing its job.',
    fromHome: 'Showed my sister the soup photo. She wants crooked bowls for everyone now.',
    afterListen: 'You asked how the clay felt. I remembered that when the wheel started to wobble.',
    afterShare: 'I thought of your imperfect thing and kept the next bowl exactly as it came out.',
    again:
      'My sister claims the wonky bowl whenever she comes over. Perfection has lost another customer.',
    beats: [
      {
        title: 'Something that holds soup',
        opening:
          'Theo takes a blue bowl out of a lunch bag. “I made two at pottery. This one went sideways when I sneezed. I thought you might like it.”',
        listen: {
          label: 'Ask what it felt like to make it.',
          reply:
            '“Cold until the last minute. Then suddenly it was something.” He fits it back in the paper for you.',
          tomorrow: 'The instructor put out fresh clay. This time I started with my eyes shut.',
        },
        share: {
          label: 'Tell him about something imperfect you kept.',
          reply: '“Exactly.” He traces the uneven lip. “I hope you actually use it, though.”',
          tomorrow: 'My sister took the lumpy plate. Apparently it is very good at being a plate.',
        },
      },
      {
        title: 'Six o’clock, in ink',
        opening:
          '“For three months my sister and I kept saying ‘next week’. We finally picked a Tuesday. Now Tuesday is tonight.”',
        listen: {
          label: 'Ask what they used to eat together.',
          reply: '“Tomato soup. Too much pepper.” He changes the shopping list on his phone.',
          tomorrow: 'We both brought pepper. Of course we did.',
        },
        share: {
          label: 'Tell him a dish that tastes like home.',
          reply: 'He writes it on the back of the list, for a second Tuesday.',
          tomorrow: 'We picked a date for the next dinner before she left this time.',
        },
      },
      {
        title: 'An evening to protect',
        opening:
          '“The new job is a longer commute. On paper I like it. On Tuesdays I’m not so sure.”',
        listen: {
          label: 'Let him talk through a whole Tuesday.',
          reply: 'By the time he gets to soup, he knows what he wants to ask them.',
          tomorrow: 'Asked if I could leave early on Tuesdays. They said we can talk.',
        },
        share: {
          label: 'Share an evening you would want to keep.',
          reply: 'He listens without comparing calendars. “I’m going to ask for mine, too.”',
          tomorrow: 'My calendar says dinner. No little question mark after it now.',
        },
      },
    ],
  },
  jules: {
    name: 'Jules',
    station: 'coffee',
    place: 'Coffee bar',
    invite: 'Hear that crackle? Come listen.',
    item: 'Jules’s pocket radio',
    stillLife:
      'A palm-sized radio with a brass dial. A pencil mark shows where Jules found the Sunday station.',
    use: 'Tune in after dark',
    evening:
      'Between two stations you find a caller dedicating a song to someone who works nights. You send Jules the frequency.',
    fromHome:
      'Caught the end of your station last night. Someone requested a waltz for the late bus driver.',
    afterListen:
      'I left the crackle in, like we talked about. It sounds like the kitchen I remember.',
    afterShare:
      'Your story about a voice on the air stuck with me. I keep noticing the people between the records.',
    again:
      'The repair shop has started keeping a list of stations on the wall. Yours has a pencil star.',
    beats: [
      {
        title: 'Between stations',
        opening:
          'A tinny trumpet comes out of a pocket radio. “Grandpa’s big one stays with me,” Jules says. “But I fixed this one with what I learned. Want it?”',
        listen: {
          label: 'Listen through the crackle with them.',
          reply:
            'Neither of you touches the dial until the song ends. Jules marks the spot for you with a pencil.',
          tomorrow: 'That trumpet came on during breakfast. I let it play to the end again.',
        },
        share: {
          label: 'Tell them about a voice you miss hearing.',
          reply: 'They turn the volume down to hear you. “That’s why I fix these. Here.”',
          tomorrow:
            'Found an old recording of Grandpa calling a football match from the kitchen. Thought of what you said.',
        },
      },
      {
        title: 'Two sets of keys',
        opening:
          'Jules sets two identical keys on the counter. “My friend moves in on Saturday. I like them. I also like silence.”',
        listen: {
          label: 'Ask what a quiet evening sounds like.',
          reply: '“The kettle. Maybe the dial clicking.” They decide to say that out loud at home.',
          tomorrow: 'We picked Thursday for a quiet night in. Separate books, same room.',
        },
        share: {
          label: 'Share a little boundary that works for you.',
          reply: 'They pocket the keys. “That sounds like an invitation I could actually keep.”',
          tomorrow: 'The second key has a person attached to it now. So far, so good.',
        },
      },
      {
        title: 'Bring the thing',
        opening:
          '“I’ve got a table at the bookshop for repairs. I don’t know what people will turn up with.”',
        listen: {
          label: 'Ask what they hope someone brings.',
          reply: '“Something with a story. Even if I can’t fix it.”',
          tomorrow: 'First customer brought a lamp and a picture of the grandmother who owned it.',
        },
        share: {
          label: 'Tell them what you would bring.',
          reply: 'They doodle it on the corner of the sign. “Now it looks like a real invitation.”',
          tomorrow: 'The little doodle on the sign got more comments than my handwriting.',
        },
      },
    ],
  },
  leon: {
    name: 'Leon',
    station: 'lounge',
    place: 'The lounge',
    invite: 'Got a minute for a very unfinished song?',
    item: 'Leon’s demo tape',
    stillLife: 'A homemade cassette with the hiss left in. SIDE A is written on both sides.',
    use: 'Hum a line back to Leon',
    evening:
      'You play the tape while the kettle heats. A little answering phrase comes out under your breath. This time you record it for him.',
    fromHome:
      'That line you hummed fits the gap I kept trying to fill. I’m going to leave some space for it.',
    afterListen: 'I kept that long pause before the chorus. It feels like someone took a breath.',
    afterShare:
      'I tried your idea of leaving ordinary sounds on a recording. You can hear my kettle on the new take.',
    again: 'I keep coming back to that kitchen take. The clean one makes me miss the kettle.',
    beats: [
      {
        title: 'Room tone',
        opening:
          'Leon holds out a battered player. A guitar starts, stops, then starts again. Someone in the next room puts down a cup. “I tried recording a clean one. This is the one I kept.”',
        listen: {
          label: 'Stay quiet through the last chord.',
          reply:
            '“Thanks for not saying anything over that bit.” He puts the tape back in its case and gives it to you.',
          tomorrow: 'Kept the quiet at the end of the track. It sounds less like an audition.',
        },
        share: {
          label: 'Tell him which sound made you feel there.',
          reply: '“The cup? My flatmate hated that.” He writes KITCHEN TAKE on the label for you.',
          tomorrow: 'Told my flatmate somebody liked the cup. Now they are taking producer credit.',
        },
      },
      {
        title: 'One song at the café',
        opening:
          '“The open mic has one slot left. I know the song. I don’t know what to say before it.”',
        listen: {
          label: 'Ask him how the song starts.',
          reply: 'He taps out four beats. “Maybe I can just do that.”',
          tomorrow: 'Four taps on the guitar. No speech. Then I played.',
        },
        share: {
          label: 'Admit a time you were nervous, too.',
          reply: '“Good. I thought there was a rule I’d missed.” His name goes on the list.',
          tomorrow: 'Missed a chord. Played the rest. Nobody held a meeting about it.',
        },
      },
      {
        title: 'No set list today',
        opening:
          'Leon closes the guitar case. “Can we just sit? I used up my supply of funny things before lunch.”',
        listen: {
          label: 'Sit beside him for a little while.',
          reply: 'The vending machine hums. He taps a harmony on his knee, just for himself.',
          tomorrow: 'Yesterday was the nicest quiet bit of my week.',
        },
        share: {
          label: 'Tell him he can have your quiet company.',
          reply: '“Deal.” You drink your coffee while it is still hot for once.',
          tomorrow: 'I caught myself letting a silence stay today. It was fine.',
        },
      },
    ],
  },
};

const natural = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0;
export function restoreMoments(input: unknown, day: number): MomentHistory {
  const obj = (x: unknown): Record<string, any> =>
    x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, any>) : {};
  const v = obj(input),
    visits = { maya: 0, theo: 0, jules: 0, leon: 0 },
    s: MomentHistory = { offeredDay: natural(v.offeredDay, day), visits, latest: {}, shelf: {} };
  for (const person of CAST) {
    const entry = (raw: unknown): Encounter | null => {
      const a = obj(raw);
      return a.person === person &&
        (a.answer === 'listen' || a.answer === 'share') &&
        natural(a.day, day) > 0
        ? { person, day: natural(a.day, day), beat: natural(a.beat, 3), answer: a.answer }
        : null;
    };
    const recent = entry(obj(v.latest)[person]),
      raw = obj(obj(v.shelf)[person]),
      original = entry(raw);
    visits[person] = natural(obj(v.visits)[person], 10000);
    if (recent) {
      s.latest[person] = recent;
      visits[person] = Math.max(1, visits[person]);
      s.offeredDay = Math.max(s.offeredDay, recent.day);
    }
    if (original) s.shelf[person] = { ...original, used: natural(raw.used, day) };
  }
  return s;
}
export function invitation(s: MomentHistory, day: number, minute: number, phase: string) {
  if (phase !== 'office' || s.offeredDay >= day || minute < 540 || minute > 990) return null;
  const person = CAST[(day - 1) % CAST.length],
    story = STORIES[person],
    previous = s.latest[person];
  const beat = Math.min(3, s.visits[person]),
    script = story.beats[Math.min(beat, 2)];
  const opening =
    beat >= 3
      ? story.again
      : (previous
          ? (previous.answer === 'listen' ? story.afterListen : story.afterShare) + ' '
          : '') + script.opening;
  const continuation: Beat = {
    title: 'The usual spot',
    opening: story.again,
    listen: {
      label: 'Listen to what their week has been like.',
      reply: 'Neither of you looks at the clock for a while. It is good to have a usual spot.',
      tomorrow: 'Same place again sometime? Yesterday was good.',
    },
    share: {
      label: 'Tell them one small thing from your week.',
      reply: 'You tell a story too small for a group chat. In person it is exactly the right size.',
      tomorrow: 'The thing you told me yesterday made me smile on the way in.',
    },
  };
  return { person, story, beat, script: beat >= 3 ? continuation : script, opening };
}
export function afterword(e: Encounter): string {
  return e.beat === 3
    ? e.answer === 'listen'
      ? 'Same place again sometime? Yesterday was good.'
      : 'The thing you told me yesterday made me smile on the way in.'
    : STORIES[e.person].beats[e.beat][e.answer].tomorrow;
}
