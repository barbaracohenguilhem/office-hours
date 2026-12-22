/** Authored office situations. Runtime consequences are applied by the living simulation. */
export interface CaseImpact {
  minutes: number;
  money?: number;
  reputation?: number;
  xp?: number;
  energy?: number;
  stress?: number;
  social?: number;
  morale?: number;
  confidence?: number;
  budget?: number;
  relation?: { npc: string; amount: number; trust?: number; rivalry?: number };
  relations?: { npc: string; amount: number; trust?: number; rivalry?: number }[];
  /** Time reserved from tonight's home routine, spent once on arriving home. */
  eveningMinutes?: number;
  support?: number;
}

export interface CaseChoiceDef {
  id: string;
  label: string;
  detail: string;
  reply: string;
  callback: string;
  callbackImpact: CaseImpact;
  impact: CaseImpact;
  requiresDepartment?: 'studio' | 'operations' | 'terrace';
  requiresTrust?: { npc: string; minimum: number };
  requiresCarry?: boolean;
}

export interface CaseDef {
  id: string;
  title: string;
  summary: string;
  from: string;
  department: 'studio' | 'operations' | 'terrace';
  deadline: number;
  choices: CaseChoiceDef[];
  missed: string;
  missedCallback: string;
}

export const CASE_DEFINITIONS: CaseDef[] = [
  {
    id: 'lost-presentation',
    title: 'The missing twelve slides',
    summary:
      'Maya opens the shared drive before a client review. Her final presentation is gone, the local copy is outdated, and Theo has already invited the client into the call.',
    from: 'Maya · Studio',
    department: 'studio',
    deadline: 780,
    choices: [
      {
        id: 'recover',
        label: 'Find the last good version',
        detail:
          'Visit the studio and rebuild the deck from revision history with Maya. It costs focused time, but the presentation keeps its evidence and she knows who stayed to help.',
        reply:
          'I’m coming over. Open the revision history; we can reconstruct the missing slides together.',
        callback:
          'Maya backs your suggestion for a shared review checklist in the morning meeting, naming the deck you restored together. Her support helps your next assignment. Theo starts treating you as competition for the next visible project.',
        impact: {
          minutes: 40,
          energy: -11,
          stress: 5,
          reputation: 7,
          xp: 26,
          relation: { npc: 'maya', amount: 10, trust: 8 },
        },
        callbackImpact: {
          minutes: 0,
          reputation: 3,
          support: 0.08,
          relation: { npc: 'theo', amount: -2, rivalry: 5 },
        },
        requiresDepartment: 'studio',
      },
      {
        id: 'improvise',
        label: 'Lead a live walkthrough',
        detail:
          'Present the working prototype instead of a slide deck. The meeting stays on schedule and you practice leading, but Maya worries that her careful research will disappear from the story.',
        reply:
          'I can run a live walkthrough and name Maya’s research as we go. We’ll send the supporting slides afterward.',
        callback:
          'The client remembers your live demonstration and asks for you next time. Maya appreciates the credit, but expects you to help document every promise you made.',
        impact: {
          minutes: 22,
          energy: -6,
          stress: 9,
          confidence: 7,
          reputation: 5,
          xp: 21,
          relation: { npc: 'maya', amount: 2, trust: 1 },
        },
        callbackImpact: { minutes: 0, confidence: 3, stress: 3, reputation: 2 },
      },
      {
        id: 'reschedule',
        label: 'Ask for a shorter review tomorrow',
        detail:
          'Tell Morgan what happened and ask the client for one extra day. Everyone gets breathing room, but the delay uses goodwill and Morgan expects a clear recovery plan.',
        reply:
          'We have a version problem. Let’s own it now and offer a shorter, properly prepared review tomorrow.',
        callback:
          'The client accepts the revised review and appreciates the honest heads-up. Morgan asks you to own a version checklist before the next important meeting begins.',
        impact: {
          minutes: 10,
          stress: -7,
          morale: 3,
          reputation: -3,
          relation: { npc: 'maya', amount: 5, trust: 4 },
        },
        callbackImpact: { minutes: 0, reputation: 4, confidence: 2, support: 0.06 },
      },
      {
        id: 'ask-theo',
        label: 'Ask Theo to take the opening',
        detail:
          'Use your working relationship with Theo to buy Maya recovery time. Theo gets a visible role, and you owe him help when his own deadline becomes difficult.',
        reply:
          'Theo, can you take the opening discussion? Maya and I need a few minutes. I’ll return the favor.',
        callback:
          'Theo holds the room while Maya repairs the deck. He later asks you to review his pitch, treating the favor as the beginning of a partnership.',
        impact: {
          minutes: 18,
          energy: -4,
          stress: -2,
          reputation: 4,
          xp: 17,
          relation: { npc: 'theo', amount: 6, trust: 4, rivalry: -3 },
        },
        callbackImpact: {
          minutes: 0,
          relation: { npc: 'theo', amount: 3, trust: 3 },
          support: 0.08,
        },
        requiresTrust: { npc: 'theo', minimum: 15 },
      },
      {
        id: 'blame-maya',
        label: 'Tell Morgan that Maya lost the file',
        detail:
          'Distance yourself from the missing deck and let Maya explain it alone. You save time and briefly protect your standing, but you have not checked the revision history and the accusation may follow you.',
        reply:
          'Maya was maintaining the deck. I was ready for the review; she should explain what happened to the final version.',
        callback:
          'The audit shows an automated folder move caused the missing file. Morgan corrects the record in front of the team. Maya remembers that you accused her without checking, and Theo becomes less willing to trust your account of a problem.',
        impact: {
          minutes: 5,
          reputation: 3,
          stress: -2,
          morale: -4,
          relation: { npc: 'maya', amount: -10, trust: -12 },
        },
        callbackImpact: {
          minutes: 0,
          reputation: -10,
          confidence: -7,
          stress: 6,
          morale: -5,
          relations: [
            { npc: 'maya', amount: -5, trust: -6 },
            { npc: 'theo', amount: -4, trust: -6, rivalry: 8 },
          ],
        },
      },
    ],
    missed:
      'The client joins before anyone settles on a plan. Morgan runs a brief status call, and Maya sends an embarrassed explanation afterward.',
    missedCallback:
      'Maya comes in early to rebuild alone. The client requests written updates until the presentation is ready, and the team starts the day under extra scrutiny.',
  },
  {
    id: 'budget-discrepancy',
    title: 'A total that does not add up',
    summary:
      'Leon finds a supplier charge entered twice in the launch budget. Removing it may fix the forecast, but one line could be a separate rush fee nobody documented.',
    from: 'Leon · Operations',
    department: 'operations',
    deadline: 840,
    choices: [
      {
        id: 'reconcile',
        label: 'Trace the invoices with Leon',
        detail:
          'Go to operations and compare the purchase order, invoice and delivery note. You lose productive time today, but settle the question before anyone makes decisions from the wrong number.',
        reply:
          'Keep both entries for the moment. I’ll help match them against the original paperwork.',
        callback:
          'One line was a legitimate rush fee; the other included an overcharge. Leon secures a credit and starts asking for your opinion on difficult supplier questions.',
        impact: {
          minutes: 35,
          energy: -8,
          stress: 3,
          xp: 25,
          reputation: 6,
          budget: 20,
          relation: { npc: 'leon', amount: 8, trust: 8 },
        },
        callbackImpact: {
          minutes: 0,
          budget: 18,
          reputation: 3,
          relation: { npc: 'leon', amount: 2, trust: 3 },
        },
        requiresDepartment: 'operations',
      },
      {
        id: 'reserve',
        label: 'Keep a reserve and flag the uncertainty',
        detail:
          'Publish the forecast with a clearly marked reserve for the disputed amount. Planning can continue now, although the team has less room to spend until the supplier responds.',
        reply:
          'Show a separate disputed-charge reserve. We can make the uncertainty visible without pretending we have the answer.',
        callback:
          'The supplier clarifies the rush fee overnight. Your forecast remains credible, but Maya postpones an optional print run because the reserve temporarily narrowed the studio budget.',
        impact: { minutes: 15, stress: -2, reputation: 4, xp: 15, budget: -12, confidence: 2 },
        callbackImpact: {
          minutes: 0,
          budget: 12,
          reputation: 2,
          relation: { npc: 'maya', amount: -2 },
        },
      },
      {
        id: 'negotiate',
        label: 'Trade a later delivery for a credit',
        detail:
          'Ask the supplier to remove the rush fee in exchange for a later nonessential delivery. You protect the budget, while Jules must adjust the installation schedule around the change.',
        reply:
          'Could you credit the rush fee if the nonessential pieces arrive after launch? I’ll confirm the revised schedule with Jules.',
        callback:
          'The supplier agrees and the credit clears. Jules manages the staggered delivery, then asks that future savings include the real cost of rearranging everyone else’s work.',
        impact: {
          minutes: 25,
          energy: -5,
          stress: 5,
          budget: 30,
          confidence: 4,
          reputation: 3,
          relation: { npc: 'jules', amount: -3, trust: -1 },
        },
        callbackImpact: {
          minutes: 0,
          budget: 8,
          relation: { npc: 'jules', amount: -2 },
          morale: -1,
        },
      },
      {
        id: 'second-eye',
        label: 'Ask Leon for his independent review',
        detail:
          'Trust Leon to audit the original records while you protect the rest of today’s work. He values the responsibility, but the team loses his availability for other operations requests.',
        reply:
          'You know these suppliers better than I do. Can you own the reconciliation? I’ll keep the incoming requests out of your way.',
        callback:
          'Leon resolves the discrepancy and leaves a clear audit note. His ownership improves the process, although a routine stock request waits until the following morning arrives.',
        impact: {
          minutes: 12,
          stress: -3,
          xp: 13,
          reputation: 3,
          relation: { npc: 'leon', amount: 5, trust: 5 },
          support: 0.06,
        },
        callbackImpact: { minutes: 0, budget: 25, reputation: 2, morale: -1 },
        requiresTrust: { npc: 'leon', minimum: 18 },
      },
    ],
    missed:
      'The forecast closes with both charges included. Morgan freezes optional spending until somebody can explain the difference.',
    missedCallback:
      'The double-counted forecast reaches the planning meeting. Leon has to untangle the records while colleagues wait for spending decisions that could have been settled yesterday.',
  },
  {
    id: 'duplicate-shipment',
    title: 'Two labels, one delivery',
    summary:
      'A courier is collecting the client sample kit this afternoon. Jules spots two conflicting destination labels; the signed correction is in a physical packet that operations needs before pickup.',
    from: 'Jules · Operations',
    department: 'operations',
    deadline: 900,
    choices: [
      {
        id: 'carry-packet',
        label: 'Deliver the correction packet yourself',
        detail:
          'Pick up the signed packet and carry it to operations. Check the label with Jules before the courier leaves; a short physical errand protects both the delivery and budget.',
        reply:
          'I have the signed correction. Let’s replace the old label together before this leaves the building.',
        callback:
          'The kit reaches the correct reception desk. Jules photographs the signed handover and credits you with catching a quiet mistake before it became an expensive emergency.',
        impact: {
          minutes: 15,
          energy: -5,
          reputation: 7,
          xp: 24,
          budget: 15,
          relation: { npc: 'jules', amount: 8, trust: 7 },
        },
        callbackImpact: {
          minutes: 0,
          reputation: 3,
          relation: { npc: 'jules', amount: 2, trust: 3 },
          support: 0.08,
        },
        requiresDepartment: 'operations',
        requiresCarry: true,
      },
      {
        id: 'hold-courier',
        label: 'Hold pickup until the labels are verified',
        detail:
          'Ask dispatch to delay collection and give Jules room to verify the address. It is a calm, dependable solution, although the client receives the samples a day later.',
        reply:
          'Please hold the courier. A confirmed address is worth more than a fast delivery to the wrong place.',
        callback:
          'The address is confirmed without a rush. The client accepts tomorrow’s delivery, but the studio replaces its planned sample review with photographs and a shorter preliminary discussion.',
        impact: {
          minutes: 10,
          stress: -4,
          reputation: -2,
          budget: -5,
          relation: { npc: 'jules', amount: 4, trust: 3 },
        },
        callbackImpact: {
          minutes: 0,
          reputation: 2,
          relation: { npc: 'maya', amount: -2 },
          morale: -1,
        },
      },
      {
        id: 'priority-courier',
        label: 'Book a verified priority collection',
        detail:
          'Use department funds for a later courier that verifies the destination at collection. The client keeps today’s delivery slot, but there is less money for the next team request.',
        reply:
          'Book the verified priority service. I’ll record the extra cost so the next budget review has the whole picture.',
        callback:
          'The sample kit arrives on time and the client is relieved. Leon asks everyone to avoid making premium couriers the default solution for preventable paperwork problems.',
        impact: {
          minutes: 12,
          stress: -2,
          budget: -30,
          reputation: 5,
          xp: 16,
          relation: { npc: 'jules', amount: 3 },
        },
        callbackImpact: {
          minutes: 0,
          reputation: 2,
          relation: { npc: 'leon', amount: -3, trust: -1 },
        },
      },
    ],
    missed:
      'Dispatch uses the original label when pickup closes. The client’s kit goes to its old office and Jules starts arranging a recovery.',
    missedCallback:
      'The courier locates the package, but redelivery consumes time and budget. Jules asks for one person to own the final label check on future shipments.',
  },
  {
    id: 'burnout-conflict',
    title: 'The argument nobody meant to have',
    summary:
      'Theo calls Maya’s draft unfinished in the team chat. Maya says she has been covering two workloads all week. Jules asks you to help before a deadline argument becomes personal.',
    from: 'Jules · Team chat',
    department: 'terrace',
    deadline: 930,
    choices: [
      {
        id: 'terrace-talk',
        label: 'Bring both colleagues to the terrace',
        detail:
          'Make space for a private conversation about workload, expectations and the draft. It takes patience and time, but both colleagues can leave with a specific agreement they helped write.',
        reply:
          'Let’s step outside for ten minutes. I want to hear what each of you needs before we decide what happens next.',
        callback:
          'Maya and Theo use the agreement in their next review. They still disagree about the work, but ask questions before assigning blame, and the room feels easier.',
        impact: {
          minutes: 35,
          energy: -7,
          stress: 4,
          morale: 10,
          reputation: 5,
          xp: 28,
          relation: { npc: 'maya', amount: 7, trust: 6 },
          support: 0.08,
        },
        callbackImpact: {
          minutes: 0,
          morale: 5,
          relation: { npc: 'theo', amount: 5, trust: 4, rivalry: -4 },
        },
        requiresDepartment: 'terrace',
      },
      {
        id: 'cover-work',
        label: 'Take the revision off Maya’s plate',
        detail:
          'Finish the contested revision yourself so Maya can stop for a break. The immediate pressure falls, but your energy absorbs the cost and the underlying workload still needs attention.',
        reply:
          'I can take this revision today. Maya, take your break; we still need to rebalance the next assignment.',
        callback:
          'Maya returns rested and thanks you privately. The team starts routing awkward revisions toward your desk, making your helpful gesture the beginning of an uncomfortable expectation.',
        impact: {
          minutes: 45,
          energy: -18,
          stress: 9,
          morale: 4,
          reputation: 5,
          xp: 25,
          relation: { npc: 'maya', amount: 10, trust: 7 },
        },
        callbackImpact: { minutes: 0, energy: -5, stress: 5, relation: { npc: 'maya', amount: 3 } },
      },
      {
        id: 'reduce-scope',
        label: 'Cut the optional work and tell Morgan',
        detail:
          'Separate essential corrections from optional polish, then ask Morgan to approve a smaller delivery. The team gets a sustainable deadline, while somebody must explain the narrower scope to the client.',
        reply:
          'We can deliver the essential corrections today. Let’s get Morgan’s approval to move the optional polish into the next round.',
        callback:
          'Morgan accepts the smaller scope after seeing the workload. The client asks for the deferred polish later, but the team finishes its next morning with noticeably more energy.',
        impact: { minutes: 20, stress: -7, morale: 6, reputation: -2, confidence: 3, xp: 18 },
        callbackImpact: { minutes: 0, energy: 5, morale: 3, reputation: 3 },
      },
      {
        id: 'theo-listen',
        label: 'Ask Theo to change how he gives feedback',
        detail:
          'Use Theo’s trust to explain how his message landed, then ask him to offer a concrete fix directly. It avoids a formal meeting, but depends on your relationship carrying a difficult conversation.',
        reply:
          'I know you want a strong result. Can you tell Maya exactly what needs fixing without making the whole draft sound worthless?',
        callback:
          'Theo sends specific notes and apologizes for his wording. Maya accepts the help cautiously; repairing their working relationship becomes a series of small choices over the following days.',
        impact: {
          minutes: 18,
          stress: 3,
          morale: 5,
          confidence: 4,
          xp: 21,
          relation: { npc: 'theo', amount: 3, trust: 5, rivalry: -3 },
        },
        callbackImpact: { minutes: 0, morale: 4, relation: { npc: 'maya', amount: 4, trust: 3 } },
        requiresTrust: { npc: 'theo', minimum: 22 },
      },
    ],
    missed:
      'The chat goes quiet without a resolution. Maya completes only the essential corrections, and Theo presents the result without mentioning the workload problem.',
    missedCallback:
      'Colleagues stop volunteering early drafts. The work still gets done, but simple reviews take longer because everyone wants to avoid becoming the next subject of a public argument.',
  },
  {
    id: 'client-launch',
    title: 'An extra promise before launch',
    summary:
      'With the client launch approaching, Morgan asks whether the team can add an interactive feature. Maya likes the idea, Leon questions the cost, and nobody has agreed who will maintain it.',
    from: 'Morgan · Client launch',
    department: 'studio',
    deadline: 960,
    choices: [
      {
        id: 'pilot',
        label: 'Build a limited pilot with a clear owner',
        detail:
          'Meet the studio team and narrow the feature to one demonstrable interaction. Give it an owner and an explicit pilot label, trading development time for evidence the client can judge.',
        reply:
          'Let’s demonstrate one reliable interaction, label it as a pilot, and agree who owns the next version before we promise anything wider.',
        callback:
          'The pilot earns useful client feedback without becoming an unlimited promise. Maya enjoys seeing the idea tested, and Morgan reuses your pilot format when the next request arrives.',
        impact: {
          minutes: 40,
          energy: -12,
          stress: 6,
          budget: -15,
          reputation: 8,
          confidence: 5,
          xp: 32,
          relation: { npc: 'maya', amount: 5, trust: 4 },
        },
        callbackImpact: { minutes: 0, reputation: 5, confidence: 3, morale: 3 },
        requiresDepartment: 'studio',
      },
      {
        id: 'phase-two',
        label: 'Offer the feature as a priced second phase',
        detail:
          'Keep launch scope stable and turn the request into a clear follow-up proposal. You protect delivery quality and capacity, although the client will not see the exciting new feature today.',
        reply:
          'The launch stays as agreed. I can give the client a second-phase outline with ownership, cost and a realistic delivery window.',
        callback:
          'The launch runs smoothly. The client asks for a second-phase estimate, and Leon appreciates that the new work has a budget before anybody begins quietly absorbing its cost.',
        impact: {
          minutes: 22,
          stress: -4,
          budget: 12,
          reputation: 4,
          confidence: 3,
          xp: 23,
          relation: { npc: 'leon', amount: 5, trust: 4 },
        },
        callbackImpact: { minutes: 0, budget: 20, reputation: 4, morale: 2 },
      },
      {
        id: 'stretch',
        label: 'Own a full working version yourself',
        detail:
          'Commit your remaining attention to the feature and put your name on delivery. It offers a visible career moment, but costs substantial energy and makes you responsible for whatever breaks next.',
        reply:
          'I’ll own the implementation and the follow-up support. Please keep the rest of my work stable while I finish it.',
        callback:
          'The client praises the feature and remembers your name. The next morning brings support questions to your desk, making the impressive launch a continuing demand on your attention.',
        impact: {
          minutes: 60,
          energy: -25,
          stress: 16,
          budget: -25,
          reputation: 12,
          confidence: 7,
          xp: 40,
          relation: { npc: 'theo', amount: -3, rivalry: 7 },
        },
        callbackImpact: { minutes: 0, reputation: 4, energy: -8, stress: 6 },
      },
      {
        id: 'share-stage',
        label: 'Ask Maya to lead a concept demonstration',
        detail:
          'Invite Maya to show a convincing concept while you explain what remains unbuilt. Sharing the stage gives her recognition and protects technical honesty, but the client receives a direction rather than a finished feature.',
        reply:
          'Maya can show the concept, and I’ll be explicit about what exists today and what a build would involve.',
        callback:
          'Maya handles the demonstration with confidence. The client asks thoughtful questions instead of assuming completion, and your willingness to share the stage strengthens her support for your future ideas.',
        impact: {
          minutes: 25,
          energy: -5,
          stress: 3,
          reputation: 6,
          xp: 25,
          morale: 5,
          relation: { npc: 'maya', amount: 8, trust: 6 },
          support: 0.06,
        },
        callbackImpact: {
          minutes: 0,
          reputation: 3,
          relation: { npc: 'maya', amount: 4, trust: 4 },
          support: 0.08,
        },
        requiresTrust: { npc: 'maya', minimum: 25 },
      },
    ],
    missed:
      'Morgan promises a follow-up without a concrete scope. The launch goes ahead, but the new feature becomes an open question in the client’s closing notes.',
    missedCallback:
      'The client sends a request for dates and costs. The team must now clarify a promise that sounded more definite in the meeting than anyone intended.',
  },
  {
    id: 'sensitive-handover',
    title: 'Who needs the whole story?',
    summary:
      'A colleague leaves a project handover containing useful decisions, private client remarks and unresolved mistakes. Theo wants the full thread; Leon needs actionable instructions before the afternoon support shift.',
    from: 'Leon · Project handover',
    department: 'operations',
    deadline: 900,
    choices: [
      {
        id: 'curate',
        label: 'Write a handover people can actually use',
        detail:
          'Work in operations to separate decisions, owners and open risks from private remarks. Keep the original restricted and give the next shift enough context to act without forwarding everything.',
        reply:
          'I’ll turn this into decisions, owners and open risks. The original stays with the people who need the full record.',
        callback:
          'The next shift resolves its first issue using your handover without calling the outgoing owner. Leon adopts the format, and fewer private remarks circulate as accidental office folklore.',
        impact: {
          minutes: 35,
          energy: -8,
          stress: 3,
          reputation: 7,
          xp: 28,
          morale: 3,
          relation: { npc: 'leon', amount: 7, trust: 7 },
        },
        callbackImpact: { minutes: 0, reputation: 3, morale: 3, support: 0.08 },
        requiresDepartment: 'operations',
      },
      {
        id: 'owner-review',
        label: 'Ask the original owner for a focused review',
        detail:
          'Hold the broad handover and request a brief review of the sensitive passages. The owner gets a fair chance to clarify, but the support shift starts with fewer answers.',
        reply:
          'Before this goes wider, can the owner confirm which context the next shift needs and explain the unresolved decisions?',
        callback:
          'The owner clarifies a remark that looked worse without context. The revised handover is fairer, although Leon spends the first support hour chasing information that arrived too late.',
        impact: {
          minutes: 15,
          stress: -2,
          reputation: 3,
          confidence: 2,
          relation: { npc: 'theo', amount: 2, trust: 2 },
        },
        callbackImpact: {
          minutes: 0,
          reputation: 3,
          relation: { npc: 'leon', amount: -2 },
          morale: 1,
        },
      },
      {
        id: 'risk-brief',
        label: 'Give Morgan a concise risk briefing',
        detail:
          'Escalate only the unresolved mistakes and decisions needing authority. Morgan can assign ownership quickly, but colleagues may feel the handover became a management issue before they could explain it themselves.',
        reply:
          'Morgan, these three unresolved decisions need an owner. I’m leaving personal commentary out and attaching the relevant working record.',
        callback:
          'Morgan assigns clear owners and support begins with a plan. Theo accepts the decision but becomes more guarded about sharing unfinished reasoning with you before it is ready.',
        impact: {
          minutes: 20,
          stress: 4,
          reputation: 6,
          confidence: 4,
          xp: 22,
          relation: { npc: 'theo', amount: -4, trust: -3, rivalry: 3 },
        },
        callbackImpact: {
          minutes: 0,
          reputation: 2,
          morale: 2,
          relation: { npc: 'leon', amount: 3, trust: 2 },
        },
      },
      {
        id: 'trusted-walkthrough',
        label: 'Give Leon a private working walkthrough',
        detail:
          'Rely on Leon’s discretion to walk through the sensitive context together. He can make informed decisions immediately, although the undocumented explanation still depends on one colleague remembering the important details.',
        reply:
          'Let’s walk through the context privately, then leave a short action list for the support shift. Please check with me before passing on personal remarks.',
        callback:
          'Leon handles the shift thoughtfully and keeps private context private. A later question exposes one missing written decision, reminding both of you to record what the next person needs.',
        impact: {
          minutes: 22,
          energy: -4,
          stress: -2,
          reputation: 4,
          xp: 20,
          relation: { npc: 'leon', amount: 6, trust: 5 },
          support: 0.06,
        },
        callbackImpact: { minutes: 0, relation: { npc: 'leon', amount: 3, trust: 3 }, stress: 1 },
        requiresTrust: { npc: 'leon', minimum: 24 },
      },
    ],
    missed:
      'The support shift starts with a long thread and no clear action list. Colleagues forward fragments while trying to work out which decisions still stand.',
    missedCallback:
      'A private client remark escapes its original context and an unresolved task has no owner. The next handover now needs both practical cleanup and a careful conversation.',
  },
  {
    id: 'dinner-or-deadline',
    title: 'A dinner reservation and one unfinished deck',
    summary:
      'Your friend Alex has booked dinner tonight. Maya needs help finishing a presentation after the office closes; tomorrow’s review could decide who leads the next project. Theo is preparing a competing proposal. Maya asks for an answer before she makes her own evening plans.',
    from: 'Maya · Evening plans',
    department: 'studio',
    deadline: 975,
    choices: [
      {
        id: 'stay-late',
        label: 'Cancel dinner and stay to help Maya',
        detail:
          'Reserve ninety minutes of tonight’s home routine for the presentation. Alex loses the evening you promised, and you carry the extra effort. Maya gets real help and remembers who made time when the room emptied.',
        reply:
          'I can stay and help finish the deck. I’ll tell Alex now instead of leaving them waiting at the restaurant.',
        callback:
          'Maya backs your proposal in the morning review and offers a careful second look at your next assignment. Theo hears the endorsement and begins treating you as a promotion rival. Alex replies, “I understand, but please pick the next date.” The missed evening still needs repairing.',
        impact: {
          minutes: 12,
          eveningMinutes: 90,
          social: -16,
          energy: -9,
          stress: 7,
          reputation: 3,
          xp: 16,
          relation: { npc: 'maya', amount: 10, trust: 10 },
        },
        callbackImpact: {
          minutes: 0,
          reputation: 4,
          support: 0.1,
          relations: [
            { npc: 'maya', amount: 4, trust: 4 },
            { npc: 'theo', amount: -3, rivalry: 10 },
          ],
        },
      },
      {
        id: 'keep-dinner',
        label: 'Keep dinner and give Maya an honest handover',
        detail:
          'Spend a short block listing the unfinished slides and useful source files, then keep your evening commitment. Maya must narrow the review, but she can plan around a clear answer. Your personal connection and energy stay protected.',
        reply:
          'I promised Alex tonight. I can give you a clear handover before I leave, and help prepare a smaller review rather than promise time I do not have.',
        callback:
          'Dinner gives you a welcome conversation about something other than work. Maya presents a smaller, honest deck and accepts your boundary. Morgan notices the unfinished scope, while Theo appreciates getting a predictable handover instead of another late emergency.',
        impact: {
          minutes: 20,
          social: 12,
          stress: -6,
          morale: 3,
          reputation: -2,
          confidence: -2,
          relation: { npc: 'maya', amount: 3, trust: 5 },
        },
        callbackImpact: {
          minutes: 0,
          energy: 6,
          social: 5,
          confidence: 2,
          relation: { npc: 'theo', amount: 3, trust: 3, rivalry: -2 },
        },
      },
      {
        id: 'shared-sprint',
        label: 'Ask Jules to help split a short evening sprint',
        detail:
          'Use Jules’s trust to divide the essential fixes among three people. Reserve thirty evening minutes and $12 of team budget for food. You can move dinner later, but Alex still loses time and Jules is taking on a favor you should remember.',
        reply:
          'Jules, could you check the final handover while Maya and I each repair one section? Thirty minutes, a hard stop, and team food. I’ll ask Alex before moving dinner.',
        callback:
          'The smaller sprint finishes on time and you meet Alex later. Maya credits the whole group in the review, cooling Theo’s fear that the project is becoming a private alliance. Jules reminds you that they will need cover for a delivery next week.',
        impact: {
          minutes: 18,
          eveningMinutes: 30,
          budget: -12,
          social: -3,
          energy: -5,
          stress: 3,
          morale: 4,
          xp: 18,
          relations: [
            { npc: 'maya', amount: 6, trust: 5 },
            { npc: 'jules', amount: 4, trust: 3 },
          ],
        },
        callbackImpact: {
          minutes: 0,
          reputation: 3,
          support: 0.06,
          relation: { npc: 'theo', amount: 2, trust: 2, rivalry: -4 },
        },
        requiresTrust: { npc: 'jules', minimum: 22 },
      },
      {
        id: 'promise-both',
        label: 'Tell both of them you will be there',
        detail:
          'Avoid an uncomfortable answer now and reserve an hour for the deck anyway. Maya plans around your help and Alex keeps the reservation. The immediate conversation is easy; the conflicting promises will not resolve themselves.',
        reply:
          'I’ll make the presentation and dinner work. Don’t change anything; I can fit both in.',
        callback:
          'The deck takes the full hour. Alex has already eaten when you finally answer, and Maya realizes you were rushing through two promises instead of giving either a clear commitment. Theo notices the missed handover details in the morning review.',
        impact: {
          minutes: 5,
          eveningMinutes: 60,
          stress: -3,
          reputation: 2,
          relation: { npc: 'maya', amount: 2, trust: 1 },
        },
        callbackImpact: {
          minutes: 0,
          social: -22,
          energy: -7,
          stress: 12,
          reputation: -5,
          confidence: -3,
          relations: [
            { npc: 'maya', amount: -5, trust: -7 },
            { npc: 'theo', amount: -2, trust: -3, rivalry: 5 },
          ],
        },
      },
    ],
    missed:
      'Maya gets no answer before making her evening plan. She reduces the presentation and asks Theo for the remaining checks. Alex’s dinner reservation stays in place, but the unanswered work request leaves an awkward silence.',
    missedCallback:
      'Maya brings a narrower presentation to the review and Theo takes the lead on the remaining questions. You still have choices about rebuilding trust; the invitation to shape this particular meeting has passed.',
  },
];
