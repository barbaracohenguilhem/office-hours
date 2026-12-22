/** Original, authored evening stories. This module deliberately has no engine imports. */
export type EveningCoworker = 'maya' | 'theo' | 'jules' | 'leon';
export type EveningVenue = 'cafe' | 'park' | 'bookshop';
export type PersonalAmbition = 'craft' | 'connection' | 'independence';

export interface EveningChoice {
  id: string;
  label: string;
  /** The player sees the exact time and price, plus the social tradeoff, before choosing. */
  detail: string;
  outcome: string;
  trust: number;
  relation: number;
  rivalry: number;
  fulfillment: number;
  cost: number;
  minutes: number;
  memory: string;
}

export interface EveningChapter {
  id: `${EveningCoworker}-${0 | 1 | 2}`;
  npcId: EveningCoworker;
  chapter: 0 | 1 | 2;
  title: string;
  venue: EveningVenue;
  setup: string;
  choices: [EveningChoice, EveningChoice, EveningChoice];
  /** A later callback that remains true for every branch of this chapter. */
  followup: string;
}

export interface AmbitionDefinition {
  id: PersonalAmbition;
  title: string;
  description: string;
  milestones: [
    { id: string; title: string; description: string },
    { id: string; title: string; description: string },
    { id: string; title: string; description: string },
  ];
}

export const EVENING_CHAPTERS: EveningChapter[] = [
  {
    id: 'maya-0',
    npcId: 'maya',
    chapter: 0,
    venue: 'cafe',
    title: 'The notebook without a brief',
    setup:
      'Maya slides her coffee away from a notebook full of drawings: fire escapes, chipped cups, the corner shop at closing time. None look like her office work. The bookshop has invited local people to show a page in an upcoming display. “I know how to make something a client wants,” she says. “I haven’t worked out what I want from this.” She has brought the notebook to you before answering the invitation.',
    choices: [
      {
        id: 'a-page-not-a-plan',
        label: 'Choose a page together, without redesigning it',
        detail:
          '55 min · $6 for coffee. Help Maya risk showing a rough page; grow closer, while admitting her drawing makes you want to make something of your own.',
        outcome:
          'You both choose the drawing of an empty laundromat. The perspective is wrong and the light is right. Maya circles it without opening a design app. You admit you envy having a notebook like this; she asks what has stopped you starting one.',
        trust: 5,
        relation: 7,
        rivalry: 1,
        fulfillment: 6,
        cost: 6,
        minutes: 55,
        memory:
          'You chose the imperfect laundromat drawing and admitted you wanted a creative practice of your own.',
      },
      {
        id: 'keep-one-thing-private',
        label: 'Ask whether the notebook needs an audience',
        detail:
          '35 min · $0. Respect Maya’s privacy and earn trust, but risk sounding cooler about her invitation than she hoped.',
        outcome:
          'Maya looks briefly disappointed, then closes the notebook herself. “I think I wanted permission to say yes, and permission to say no.” You tell her neither answer requires turning her evenings into another delivery schedule. She keeps the invitation in her pocket.',
        trust: 8,
        relation: -1,
        rivalry: -1,
        fulfillment: 3,
        cost: 0,
        minutes: 35,
        memory:
          'You reminded Maya that a private notebook does not need to justify itself to an audience.',
      },
      {
        id: 'ask-a-real-question',
        label: 'Ask why she never draws people',
        detail:
          '70 min · $10 for a second pot of tea. Have a more searching conversation; earn trust at the cost of a little awkwardness between you.',
        outcome:
          '“Buildings don’t ask if you’ve made them look tired.” The joke stops being a joke. You talk about the difference between noticing someone and deciding their story for them. Maya sketches your hand around the cup, asks before keeping it, and declines your offer to pose more neatly.',
        trust: 10,
        relation: -2,
        rivalry: -2,
        fulfillment: 8,
        cost: 10,
        minutes: 70,
        memory:
          'You asked about the people missing from Maya’s drawings; she asked permission before drawing your hand.',
      },
    ],
    followup:
      'Maya brings the notebook to work inside an ordinary shopping bag. She does not put it on the shared drive. “I’m keeping the drawings separate,” she says, “even if I decide to show them.”',
  },
  {
    id: 'maya-1',
    npcId: 'maya',
    chapter: 1,
    venue: 'bookshop',
    title: 'Whose name goes on the wall?',
    setup:
      'Maya has come to see the bookshop’s proposed neighborhood display before deciding what to contribute. The owner offers her a whole wall if she helps arrange everyone else’s pages. Maya likes the space and dislikes how quickly an invitation has become an unpaid design job. A pile of other people’s drawings sits beside a roll of tape.',
    choices: [
      {
        id: 'one-shelf-each',
        label: 'Suggest one small shelf per person',
        detail:
          '45 min · $4 for mounting corners. Support equal space and Maya’s limits; she trusts you more, though she is disappointed to lose the larger wall.',
        outcome:
          'You make three sample shelves with the owner. Maya would have liked the wall, and says so on the way out. But every contributor now places their own work, and nobody has quietly become the exhibition’s unpaid art director.',
        trust: 8,
        relation: -1,
        rivalry: -2,
        fulfillment: 5,
        cost: 4,
        minutes: 45,
        memory:
          'You backed a smaller, shared display, even when Maya was tempted by the entire wall.',
      },
      {
        id: 'curate-one-hour',
        label: 'Help curate, with a written stopping point',
        detail:
          '75 min · $12 for display materials. Share the labor and grow closer; Maya gets the wall, but you spend most of tonight making somebody else’s exhibition work.',
        outcome:
          'You agree on a single arrangement session and label the remaining jobs for the shop. Maya places a tiny sketch beside an enormous charcoal drawing, then explains the conversation she sees between them. At the stopping time, you both leave the last empty hook empty.',
        trust: 6,
        relation: 8,
        rivalry: 0,
        fulfillment: 2,
        cost: 12,
        minutes: 75,
        memory:
          'You helped Maya curate one bounded session and left the unfinished shop tasks with their owners.',
      },
      {
        id: 'buy-a-copy',
        label: 'Offer to be her first customer, not her organizer',
        detail:
          '35 min · $18 for a small print. Support Maya’s work financially and keep your evening; she warms to the gesture, but hears a little pressure to turn a hobby into a product.',
        outcome:
          'Maya insists you choose the print you actually want. You choose a rain-streaked bus shelter. She takes the money, then says she does not want every new drawing to become stock. You agree: you bought one picture, not the right to give her a business plan.',
        trust: -2,
        relation: 6,
        rivalry: 1,
        fulfillment: 6,
        cost: 18,
        minutes: 35,
        memory:
          'You bought Maya’s bus-shelter print, then listened when she said that one sale was not a business plan.',
      },
    ],
    followup:
      'Maya leaves a postcard of the bookshop display on her own desk. On the back she has written only a date. No client name, no performance goal, no list of what she should make next.',
  },
  {
    id: 'maya-2',
    npcId: 'maya',
    chapter: 2,
    venue: 'park',
    title: 'A page left blank',
    setup:
      'On a park bench, Maya has a folded dummy of a tiny neighborhood booklet. It is her own project, separate from the shop display. One spread is blank. She could fill it with another drawing, invite somebody else into it, or let the missing page become the stopping point. “Please don’t say it has potential,” she says. “Everything has potential. I’d like this to have an ending.”',
    choices: [
      {
        id: 'finish-a-small-edition',
        label: 'Make a small, finished edition tonight',
        detail:
          '75 min · $16 for copying and binding. Give Maya practical help and a clear ending; strengthen the friendship, while admitting that finishing this together makes you compare your own unfinished work.',
        outcome:
          'You walk to the copy counter and come back with twelve imperfect booklets. Maya draws a small square on the empty spread and calls it the space she did not have to fill. You each keep one. You tell her it makes you want to finish something too, and she says she will ask about it tomorrow.',
        trust: 7,
        relation: 8,
        rivalry: 2,
        fulfillment: 7,
        cost: 16,
        minutes: 75,
        memory:
          'You helped finish twelve little booklets and let Maya hold you to a creative promise of your own.',
      },
      {
        id: 'leave-the-page-open',
        label: 'Invite one contribution, with no promise of a series',
        detail:
          '55 min · $8 for paper and pencils. Make room for another voice and shared pride; Maya trusts you, though she must give up control of the final page.',
        outcome:
          'With permission, you ask the park kiosk owner to draw the view from inside the hatch. The crooked kettle and line of waiting shoes change the booklet. Maya initially wants to adjust the spacing. Then she writes the contributor’s name at the same size as her own.',
        trust: 9,
        relation: 3,
        rivalry: -3,
        fulfillment: 8,
        cost: 8,
        minutes: 55,
        memory:
          'You helped Maya share the final page, and the credit, with the person inside the park kiosk.',
      },
      {
        id: 'keep-an-original',
        label: 'Keep one original and stop here',
        detail:
          '35 min · $0. Defend Maya’s right to finish privately and build trust; she misses the shared celebration she had almost talked herself into.',
        outcome:
          'Maya dates the last page and closes the booklet. You walk a circuit of the park without discussing what it might become. At the gate she admits she had imagined a little launch. You say she is still allowed to have one; tonight, she has decided the work itself is finished.',
        trust: 10,
        relation: -1,
        rivalry: -2,
        fulfillment: 5,
        cost: 0,
        minutes: 35,
        memory:
          'You stayed with Maya after the booklet was finished, without asking her to turn it into something bigger.',
      },
    ],
    followup:
      'At lunch, Maya asks what you have been making outside the office. When you start describing a work task, she shakes her head. “I meant the thing nobody assigned you.”',
  },
  {
    id: 'theo-0',
    npcId: 'theo',
    chapter: 0,
    venue: 'park',
    title: 'An inefficient route home',
    setup:
      'Theo is standing beside a path that doubles back on itself. He has been making a walking guide for people who have twenty minutes and nowhere urgent to be. His notes list shade, benches and places you can hear water. “The shortest route is objectively dreadful,” he says. He wants a second walker because his favorite loop might just be his favorite loop.',
    choices: [
      {
        id: 'walk-with-the-checklist',
        label: 'Test his route against the notes',
        detail:
          '65 min · $0. Take Theo’s project seriously and earn substantial trust; the careful inspection makes this feel more like a review than a relaxed evening together.',
        outcome:
          'One shaded stretch is exposed at this hour, and the bench marked quiet faces a basketball court. Theo crosses out both claims without complaint. You find a better seat, then realize you have spent most of the walk speaking in corrections. He thanks you more warmly than the evening felt.',
        trust: 9,
        relation: 1,
        rivalry: -2,
        fulfillment: 4,
        cost: 0,
        minutes: 65,
        memory:
          'You walked Theo’s route carefully enough to disagree with the notes and improve them.',
      },
      {
        id: 'follow-the-interesting-turn',
        label: 'Take turns choosing the next path',
        detail:
          '50 min · $5 for kiosk drinks. Build an easier friendship and enjoy the detour; Theo gains less confidence that you are helping him check the guide.',
        outcome:
          'You find a mural, a locked gate and a dog that seems to recognize Theo. He calls it an uncontrolled sample. You call it a walk. On the way back he adds “leave room to ignore this guide” to the introduction, but the route still needs checking.',
        trust: 2,
        relation: 8,
        rivalry: -1,
        fulfillment: 8,
        cost: 5,
        minutes: 50,
        memory:
          'You and Theo took turns choosing paths; he wrote permission to ignore the guide into its introduction.',
      },
      {
        id: 'ask-who-is-missing',
        label: 'Ask whose twenty minutes the guide assumes',
        detail:
          '35 min · $0. Challenge Theo’s assumptions and earn his respect; expect a prickly conversation about stairs, pace and who gets to take a break.',
        outcome:
          'Theo starts to defend the route, then notices the steps behind you. You sit and list the information a walker needs to choose for themselves: surfaces, gradients, seats, crossings. “I invited you for a walk,” he says, “and apparently got an editor.” He does not sound entirely displeased.',
        trust: 8,
        relation: -2,
        rivalry: 1,
        fulfillment: 6,
        cost: 0,
        minutes: 35,
        memory:
          'You asked who could actually use Theo’s walking guide, and he replaced assumptions with useful route details.',
      },
    ],
    followup:
      'Theo has replaced the guide’s neat score column with short descriptions. “A bench is not a six out of ten,” he explains. “It is a bench with a broken slat. Somehow that is more useful.”',
  },
  {
    id: 'theo-1',
    npcId: 'theo',
    chapter: 1,
    venue: 'bookshop',
    title: 'The map somebody else remembers',
    setup:
      'The bookshop owner offers to keep a copy of Theo’s walking guide by the door. A regular points out that his quietest route crosses a gate that sometimes closes early. Theo has never found it shut. The regular has, and dislikes being asked to prove it. A guide that felt harmless on his phone is about to become something people rely on.',
    choices: [
      {
        id: 'print-the-uncertainty',
        label: 'Mark the uncertain gate and print an alternative',
        detail:
          '40 min · $8 for revised copies. Protect readers without settling the disagreement; gain Theo’s trust, while leaving him slightly frustrated by an unresolved claim.',
        outcome:
          'You add a dated note and a route that avoids the gate. Theo wants a definitive closing time. The owner says the alternative is what a visitor will need when the gate is shut. He concedes the point and leaves space for a later correction.',
        trust: 8,
        relation: -1,
        rivalry: -1,
        fulfillment: 5,
        cost: 8,
        minutes: 40,
        memory:
          'You helped Theo publish a useful alternative without pretending an uncertain gate schedule was settled.',
      },
      {
        id: 'walk-it-together',
        label: 'Invite the regular to show you both',
        detail:
          '75 min · $6 for tea afterward. Spend the evening listening on a shared walk; deepen the friendship and trust, but give up most of your own free time.',
        outcome:
          'The regular agrees, and shows you the side entrance used when the main gate closes. Theo had mapped the fence but not the way people actually move around it. Over tea, the conversation drifts to the old cinema. Theo stops taking notes and listens.',
        trust: 7,
        relation: 8,
        rivalry: -3,
        fulfillment: 4,
        cost: 6,
        minutes: 75,
        memory:
          'You walked with Theo and a neighborhood regular, discovering the side entrance his tidy map had missed.',
      },
      {
        id: 'publish-a-living-copy',
        label: 'Keep a pencilled reference copy in the shop',
        detail:
          '55 min · $12 for a binder and replaceable pages. Make the guide collaborative and leave room for corrections; Theo likes the idea but is uneasy about handing over control.',
        outcome:
          'The owner agrees to a dated corrections page. Theo writes what contributors should include, then deletes half his instructions. The regular adds the gate note in pencil. You sign the first page as a fellow walker, and Theo makes room for more names.',
        trust: 3,
        relation: 5,
        rivalry: 1,
        fulfillment: 8,
        cost: 12,
        minutes: 55,
        memory:
          'You helped turn Theo’s private guide into a shop reference that other walkers could correct.',
      },
    ],
    followup:
      'Theo carries a folded correction slip rather than the entire guide. “The map can be wrong without the evening having been wasted,” he says. Then he asks which route you took home.',
  },
  {
    id: 'theo-2',
    npcId: 'theo',
    chapter: 2,
    venue: 'cafe',
    title: 'A guide that can leave its author',
    setup:
      'Theo has three requests for copies of the guide and one suggestion that he run a weekly walking group. He draws a line under “weekly.” He likes sharing routes; he does not want a second calendar full of people waiting for him. On the table are a folded map, a blank invitation and an untouched slice of cake.',
    choices: [
      {
        id: 'one-walk-only',
        label: 'Host one walk together, with no standing schedule',
        detail:
          '75 min · $10 for printed route cards and tea. Share the social risk and grow much closer; tonight belongs to the group, with no automatic promise to repeat it.',
        outcome:
          'You put “one evening, no membership” on the invitation. A small group comes, splits at the hill and meets again at the cafe. Theo enjoys himself more once he stops counting who chose which path. He asks you to keep the spare route cards, rather than quietly appointing himself permanent host.',
        trust: 8,
        relation: 8,
        rivalry: -3,
        fulfillment: 5,
        cost: 10,
        minutes: 75,
        memory:
          'You and Theo hosted one walk and resisted turning a good evening into a permanent obligation.',
      },
      {
        id: 'give-the-pages-away',
        label: 'Make copies people can use without either of you',
        detail:
          '45 min · $14 for a small print run. Help Theo share the work without becoming its host; build trust and personal satisfaction, while keeping this evening mostly practical.',
        outcome:
          'You remove “contact Theo for details” from the back and replace it with the dated route notes. He hesitates at giving up the conversations that line might start. Then he takes two copies for people he actually wants to invite personally, and leaves the rest at the shop.',
        trust: 10,
        relation: 2,
        rivalry: -2,
        fulfillment: 8,
        cost: 14,
        minutes: 45,
        memory:
          'You helped Theo make the guide useful without making himself permanently available to its readers.',
      },
      {
        id: 'keep-the-two-person-walk',
        label: 'Ask for another walk with just the two of you',
        detail:
          '35 min · $6 for coffee. Choose the friendship over distributing the guide; grow closer, but Theo feels a little dismissed after bringing you a practical decision.',
        outcome:
          '“So your distribution strategy is two people?” Theo asks. You say you are asking for a friend’s company, not advising his project. The distinction takes a moment to land. He tears the blank invitation into a bookmark and writes a route on the back for your next walk.',
        trust: -2,
        relation: 8,
        rivalry: 0,
        fulfillment: 7,
        cost: 6,
        minutes: 35,
        memory:
          'You asked Theo for his company without turning the friendship into another project to improve.',
      },
    ],
    followup:
      'Theo starts leaving the office by a different door. When you ask whether it saves time, he says, “No.” A moment later he adds, “There’s a very good tree.”',
  },
  {
    id: 'jules-0',
    npcId: 'jules',
    chapter: 0,
    venue: 'cafe',
    title: 'The chair nobody asked about',
    setup:
      'Jules has reserved a cafe table for a neighborhood repair afternoon. Before it begins, someone leaves a broken lamp beside them and asks whether they can also collect the keys, find extension leads and remind everyone to come. Jules laughs, but has not touched their drink. “I wanted to fix one chair,” they say. “Apparently that comes with a small municipal government.”',
    choices: [
      {
        id: 'take-a-real-job',
        label: 'Take the reminders and keys yourself',
        detail:
          '70 min · $4 for tea. Give Jules immediate relief and deepen the friendship; you inherit the organizing work, leaving less of the evening for something of your own.',
        outcome:
          'You call two volunteers, collect the keys and label the extension leads. Jules finally examines the chair. When you return, they have saved you a seat and say exactly which jobs you took off their plate. You leave tired, with the chair one joint closer to solid.',
        trust: 6,
        relation: 8,
        rivalry: -2,
        fulfillment: 2,
        cost: 4,
        minutes: 70,
        memory:
          'You took specific organizing jobs off Jules’s plate instead of vaguely offering to help.',
      },
      {
        id: 'put-names-beside-jobs',
        label: 'Pause planning until every job has a volunteer',
        detail:
          '45 min · $0. Back Jules’s limits and earn trust; they appreciate the principle but feel exposed by stopping a gathering they helped propose.',
        outcome:
          'You help write five small jobs on a page, including clearing up. Jules sends it with a simple condition: unclaimed jobs mean a smaller afternoon. Two people volunteer. One does not reply. “Three tables, then,” Jules says, resisting the urge to quietly do the missing job.',
        trust: 10,
        relation: -1,
        rivalry: -2,
        fulfillment: 6,
        cost: 0,
        minutes: 45,
        memory:
          'You helped Jules make the gathering small enough for the help people actually offered.',
      },
      {
        id: 'buy-back-the-table',
        label: 'Pay the cafe to handle setup this once',
        detail:
          '35 min · $18 for the cafe’s setup service. Buy time for an easier evening together; Jules enjoys the relief but trusts the arrangement less because it depends on your money.',
        outcome:
          'The cafe handles tables and leads for a fixed fee. Jules gets to talk about the chair’s strange curved back instead of the guest list. On the way out they thank you, then say they do not want your wallet to become the repair group’s volunteer.',
        trust: -2,
        relation: 7,
        rivalry: 0,
        fulfillment: 5,
        cost: 18,
        minutes: 35,
        memory:
          'You bought an evening of relief for Jules, who asked that your money not become the group’s permanent plan.',
      },
    ],
    followup:
      'Jules carries the little wooden chair into the repair session with its owner’s name attached. Their own name appears beside one task on the notice, not every task.',
  },
  {
    id: 'jules-1',
    npcId: 'jules',
    chapter: 1,
    venue: 'park',
    title: 'More repairs than hands',
    setup:
      'The repair circle is trying an outdoor table by the park shelter. Six people arrive, two with bags of things they want to leave behind. There is time to work carefully on three simple repairs. Jules could finish more by doing everything themselves. They could also teach, and finish less. A visitor asks whether coming back with an unfinished chair means the afternoon failed.',
    choices: [
      {
        id: 'teach-one-repair',
        label: 'Spend the session teaching one repair together',
        detail:
          '75 min · $10 for clamps and glue. Help Jules share practical knowledge and build trust; fewer visitors leave with finished objects, and the careful teaching takes your whole evening.',
        outcome:
          'You and Jules help the chair’s owner clean and reglue one joint, then practice clamping it. Two waiting visitors decide to return another day. Jules is disappointed until the owner explains the repair back to you without prompting. The chair must cure overnight; knowing what to do is today’s result.',
        trust: 9,
        relation: 6,
        rivalry: -2,
        fulfillment: 6,
        cost: 10,
        minutes: 75,
        memory:
          'You stayed with Jules while one owner learned a repair, accepting that learning looked slower than doing it for them.',
      },
      {
        id: 'triage-the-queue',
        label: 'Make a small queue with honest return dates',
        detail:
          '45 min · $4 for tags and labels. Give Jules a workable stopping point and earn trust; your firm limits make the afternoon feel less spontaneous.',
        outcome:
          'Together you separate quick fixes from jobs needing different tools. Nobody leaves an object without an agreed owner and return plan. Jules dislikes sounding like a ticket desk, but enjoys packing away at the stated time. You carry one finished stool back to its owner.',
        trust: 8,
        relation: 2,
        rivalry: -1,
        fulfillment: 5,
        cost: 4,
        minutes: 45,
        memory:
          'You helped Jules limit the repair queue and keep a clear promise about every object accepted.',
      },
      {
        id: 'save-the-pleasure',
        label: 'Ask Jules to finish the chair they came to fix',
        detail:
          '35 min · $0. Protect Jules’s own enjoyment and grow closer; they feel uneasy leaving you to explain why new requests must wait.',
        outcome:
          'Jules works on the chair while you explain the table’s limit to the newcomers. One is annoyed; another sits down to watch. Jules runs a hand over the repaired back and smiles before looking guilty about it. You ask them to let the smile finish first.',
        trust: 2,
        relation: 8,
        rivalry: 1,
        fulfillment: 8,
        cost: 0,
        minutes: 35,
        memory:
          'You protected Jules’s chance to enjoy their own repair, including the awkward conversations that made room for it.',
      },
    ],
    followup:
      'Jules shows you a picture of the chair in its owner’s kitchen. Underneath, they have written who repaired it and who taught the repair. “Two different things,” they say. “Both worth naming.”',
  },
  {
    id: 'jules-2',
    npcId: 'jules',
    chapter: 2,
    venue: 'bookshop',
    title: 'A key that changes hands',
    setup:
      'The bookshop offers storage for the repair circle’s small toolbox. Someone must hold the key. Everyone looks at Jules, who is browsing a book on furniture joints and pretending not to notice. They would like the group to continue, and would also like to be able to miss a session without leaving six apologetic messages.',
    choices: [
      {
        id: 'rotating-key',
        label: 'Help write a rotating key and cleanup handover',
        detail:
          '65 min · $8 for a key tag and notebook. Make Jules less indispensable and earn deep trust; the evening becomes another planning session instead of a celebration.',
        outcome:
          'You and Jules write one page: who opens, who checks the box, who locks up, what happens if nobody can come. The first volunteer takes the key and asks a question Jules cannot answer. They think together instead of returning it. Jules buys the furniture book with their own money.',
        trust: 10,
        relation: 2,
        rivalry: -3,
        fulfillment: 6,
        cost: 8,
        minutes: 65,
        memory:
          'You helped Jules hand over the key with a usable plan, rather than a promise to remain available forever.',
      },
      {
        id: 'take-one-turn',
        label: 'Take the first turn, with a clear hand-back date',
        detail:
          '45 min · $4 for a spare label. Give Jules immediate freedom and strengthen the friendship; your own evening goes into checking the box and arranging the next holder.',
        outcome:
          'You accept one turn, check the tools tonight and agree the next handover before leaving. Jules asks if you are only replacing them. You point to the date and the next person’s name. They put the key down without a second explanation of where everything lives.',
        trust: 6,
        relation: 8,
        rivalry: -2,
        fulfillment: 3,
        cost: 4,
        minutes: 45,
        memory:
          'You took a bounded turn with the toolbox and named the person who would take it after you.',
      },
      {
        id: 'end-the-pilot',
        label: 'Back a finished pilot, with no next session promised',
        detail:
          '35 min · $0. Support a clean ending and Jules’s freedom; gain trust, while acknowledging their sadness that the group might not continue.',
        outcome:
          'Jules writes “three useful afternoons” at the top of the notebook rather than “first three.” The shop can keep the box while somebody else decides whether to organize again. Outside, Jules says they might miss it. You say missing something does not mean they were wrong to stop.',
        trust: 9,
        relation: -2,
        rivalry: -2,
        fulfillment: 8,
        cost: 0,
        minutes: 35,
        memory: 'You supported Jules ending a useful project without calling the ending a failure.',
      },
    ],
    followup:
      'Jules leaves work carrying the furniture book, with no toolbox in their other hand. Before you can ask about the repair circle, they show you a joint they want to learn for themselves.',
  },
  {
    id: 'leon-0',
    npcId: 'leon',
    chapter: 0,
    venue: 'cafe',
    title: 'A story without a point to sell',
    setup:
      'Leon has signed up for a neighborhood storytelling evening. His draft is about helping his father clear a market stall when he was younger. It keeps turning into a speech about perseverance. “There really was a bucket of ruined flowers,” he says. “I don’t know why I keep skipping that bit.” He wants to tell a family story without borrowing more of his father’s privacy than the story needs.',
    choices: [
      {
        id: 'stay-with-the-bucket',
        label: 'Ask about the bucket, not the lesson',
        detail:
          '60 min · $8 for tea and cake. Invite a more vulnerable story and earn trust; Leon feels exposed when you keep asking for details instead of reassuring him.',
        outcome:
          'The bucket was blue. His father kept trying to straighten stems that would never stand. Leon made a terrible joke, and they laughed. You ask whether that is enough of an ending. He reads the scene again without the paragraph about success, then admits it feels less impressive and more like what happened.',
        trust: 10,
        relation: 2,
        rivalry: -2,
        fulfillment: 7,
        cost: 8,
        minutes: 60,
        memory:
          'You listened for the blue bucket and the shared joke instead of helping Leon turn a memory into a lesson.',
      },
      {
        id: 'practice-the-room',
        label: 'Rehearse the three-minute version with him',
        detail:
          '45 min · $6 for coffee. Help Leon feel ready and grow closer; your timing advice makes him a little more competitive about landing a polished performance.',
        outcome:
          'You move two chairs into an imaginary audience and time a full reading. Leon learns where to breathe and where you actually laughed. When he asks whether his will be the best story, you say you cannot know. He laughs at having asked, but keeps the timing notes.',
        trust: 4,
        relation: 8,
        rivalry: 3,
        fulfillment: 5,
        cost: 6,
        minutes: 45,
        memory:
          'You helped Leon rehearse a clear three-minute story, including the parts that did not earn an obvious reaction.',
      },
      {
        id: 'protect-the-other-person',
        label: 'Separate what is his to tell from what is his father’s',
        detail:
          '35 min · $0. Help Leon protect someone else’s privacy and earn trust; he is disappointed to cut a scene he thought would win over the room.',
        outcome:
          'You help mark which details belong to Leon’s own experience and which explain his father without permission. He removes one of his strongest paragraphs. The remaining story is smaller and stranger. “Fine,” he says. “One person I can actually speak for.”',
        trust: 9,
        relation: -2,
        rivalry: -1,
        fulfillment: 6,
        cost: 0,
        minutes: 35,
        memory:
          'You helped Leon keep a family story within the experience he could honestly speak for.',
      },
    ],
    followup:
      'Leon has crossed out the sentence “what this taught me.” When you notice, he says, “The flowers are allowed to just be flowers.” He still keeps the draft folded very neatly.',
  },
  {
    id: 'leon-1',
    npcId: 'leon',
    chapter: 1,
    venue: 'bookshop',
    title: 'The microphone and the spare chair',
    setup:
      'At the bookshop’s rehearsal, the host asks Leon to introduce the storytellers as well as read. He would be good at it. It also means a second evening preparing other people’s introductions. Beside him, a nervous first-time reader keeps losing their place. Leon wants to help, perform well and avoid becoming the person who takes every available minute at the microphone.',
    choices: [
      {
        id: 'one-role-well',
        label: 'Help him decline hosting and protect his own reading',
        detail:
          '35 min · $0. Support a clear limit and earn trust; Leon gives up some visibility, and feels that you are holding his enthusiasm at arm’s length.',
        outcome:
          'Leon tells the host he can read or introduce, but cannot prepare both properly. He chooses his own story. The host makes another plan without a crisis. Leon is relieved, then slightly wistful as somebody else gets to welcome the room.',
        trust: 9,
        relation: -1,
        rivalry: -2,
        fulfillment: 6,
        cost: 0,
        minutes: 35,
        memory:
          'You helped Leon choose one role and accept that a sensible limit still meant giving something up.',
      },
      {
        id: 'make-introductions-small',
        label: 'Help prepare brief introductions, then leave room',
        detail:
          '75 min · $6 for drinks while preparing. Share Leon’s enthusiasm and build the friendship; he gains a visible role and a little more competitive energy, while your evening becomes preparation.',
        outcome:
          'You ask each reader for the one sentence they want said about them. Leon trims every introduction to that sentence and a name. At rehearsal he waits through the applause without adding a joke. He enjoys hosting, and you have spent far longer preparing than either of you expected.',
        trust: 6,
        relation: 8,
        rivalry: 2,
        fulfillment: 2,
        cost: 6,
        minutes: 75,
        memory:
          'You helped Leon introduce people on their own terms and stop speaking once the introduction was done.',
      },
      {
        id: 'rehearse-with-a-peer',
        label: 'Suggest swapping practice readings with the nervous newcomer',
        detail:
          '55 min · $8 for a table and refreshments. Help Leon build a connection between equals; reduce competition, but he is uneasy being asked to receive feedback as well as give it.',
        outcome:
          'The newcomer catches a passage Leon rushes because it matters to him. He catches where they lose their place. You keep time while each tries the other’s suggestion. Leon starts to explain his passage, then stops and reads it again instead.',
        trust: 8,
        relation: 3,
        rivalry: -4,
        fulfillment: 8,
        cost: 8,
        minutes: 55,
        memory:
          'You helped Leon practice as a fellow beginner, giving and receiving feedback rather than rescuing someone.',
      },
    ],
    followup:
      'Leon remembers the nervous reader’s name without looking at his notes. He asks how their second draft is going before talking about his own rehearsal.',
  },
  {
    id: 'leon-2',
    npcId: 'leon',
    chapter: 2,
    venue: 'park',
    title: 'After the applause',
    setup:
      'The storytelling evening is over. Leon remembers a laugh in the wrong place, a long silence in the right one and a person who thanked him afterward. The host has invited him back. Sitting on the park steps, he asks whether he should make this “a thing.” For once, he seems unsure whether he wants a bigger audience or another evening that feels like this one.',
    choices: [
      {
        id: 'leave-the-evening-intact',
        label: 'Celebrate without planning the next performance',
        detail:
          '40 min · $12 for a small picnic. Enjoy the achievement together and deepen the friendship; Leon trusts your advice a little less when you sidestep his practical question.',
        outcome:
          'You bring out the food and ask for his favorite moment, not his next goal. He eventually chooses the conversation after everyone had stacked the chairs. The invitation stays unanswered tonight. Leon is still curious about performing again, but no longer treats the pause as wasted momentum.',
        trust: -2,
        relation: 8,
        rivalry: -2,
        fulfillment: 8,
        cost: 12,
        minutes: 40,
        memory:
          'You celebrated Leon’s evening without immediately helping him turn it into a larger ambition.',
      },
      {
        id: 'workshop-not-showcase',
        label: 'Help draft one modest workshop with the other readers',
        detail:
          '75 min · $5 for notebooks. Turn the excitement into shared practice and earn trust; the next step is less glamorous, and tonight is spent doing the planning.',
        outcome:
          'You draft an invitation for one session where everyone brings an unfinished paragraph. Leon wants to call it a salon, then crosses that out himself. He asks the other readers what they would find useful before choosing a format. The invitation asks for interest; it promises no permanent club.',
        trust: 9,
        relation: 5,
        rivalry: -4,
        fulfillment: 4,
        cost: 5,
        minutes: 75,
        memory:
          'You helped Leon propose one shared workshop instead of a stage built around his own success.',
      },
      {
        id: 'say-what-you-want-too',
        label: 'Tell him what his reading made you want to try',
        detail:
          '55 min · $0. Share an ambition of your own and build trust; the friendship gains a spark of rivalry because Leon will no longer be the only beginner taking a risk.',
        outcome:
          'You describe something you have wanted to make public and have kept postponing. Leon immediately offers to introduce you. You ask him to listen to the rough version first. He agrees, then admits he liked being the brave one for once. You both laugh because he has finally said the unpolished thing.',
        trust: 8,
        relation: 6,
        rivalry: 3,
        fulfillment: 8,
        cost: 0,
        minutes: 55,
        memory:
          'You told Leon about an ambition of your own and asked for honest company before asking for a stage.',
      },
    ],
    followup:
      'Leon asks about your evening before describing his latest plan. When you answer, he waits through the pause instead of filling it. Then he asks a second question.',
  },
];

export const AMBITIONS: Record<PersonalAmbition, AmbitionDefinition> = {
  craft: {
    id: 'craft',
    title: 'Make something that is yours',
    description:
      'Build a small creative portfolio outside the office. Choose what interests you, finish work within your actual evenings and decide what you want to share.',
    milestones: [
      {
        id: 'craft-first-page',
        title: 'A first page',
        description:
          'Complete 2 creative practice sessions. Give an idea a concrete beginning before asking whether it is good.',
      },
      {
        id: 'craft-finished-piece',
        title: 'Something finished',
        description:
          'Complete 4 creative practice sessions and visit the bookshop at least once. Bring a small piece to an ending.',
      },
      {
        id: 'craft-own-collection',
        title: 'A collection in your name',
        description:
          'Complete 6 creative practice sessions and keep 2 evening plans with friends. Let your work become part of a life you share.',
      },
    ],
  },
  connection: {
    id: 'connection',
    title: 'Have a life people are part of',
    description:
      'Build friendships and a place in the neighborhood through time spent together. Learn how to show up without becoming responsible for everyone.',
    milestones: [
      {
        id: 'connection-show-up',
        title: 'A seat saved for you',
        description:
          'Keep 2 evening plans and spend time with 2 different friends. Start showing up beyond the office.',
      },
      {
        id: 'connection-shared-ritual',
        title: 'Something you share',
        description:
          'Keep 4 evening plans and spend time with 3 different friends. Build more than one connection.',
      },
      {
        id: 'connection-room-to-belong',
        title: 'Room to belong',
        description:
          'Finish one friend’s three-chapter story and keep 6 evening plans. Give a friendship time to change.',
      },
    ],
  },
  independence: {
    id: 'independence',
    title: 'Make room for your next chapter',
    description:
      'Turn work into options for the life you want. Protect time, build a financial cushion and make deliberate choices about what comes next.',
    milestones: [
      {
        id: 'independence-own-evening',
        title: 'Your first cushion',
        description:
          'Set aside $75 in your personal reserve. Give a future decision a little room.',
      },
      {
        id: 'independence-cushion',
        title: 'Room to change your mind',
        description:
          'Build a $175 personal reserve and have 2 restful evenings. Protect energy as well as money.',
      },
      {
        id: 'independence-next-address',
        title: 'Your next chapter',
        description:
          'Build a $300 personal reserve and keep 3 evening plans with friends. Make room for change without putting your whole life on hold.',
      },
    ],
  },
};
