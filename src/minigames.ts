import './minigames.css';
import type { WorkAction } from './simulation';

export type MinigameKind = WorkAction;
export type MinigameOptions = { difficulty?: 'relaxed' | 'standard' | 'demanding' };

type Choice = { label: string; detail?: string; score: number; feedback: string };
export type Round = {
  tag: string;
  title: string;
  body: string;
  question: string;
  options: Choice[];
};
type Mail = { from: string; subject: string; text: string; route: 'Reply' | 'Delegate' | 'Archive'; reason: string };
type DocumentCard = { title: string; type: string; text: string; category: string; reason: string };

const META: Record<MinigameKind, { title: string; label: string; instructions: string; rounds: number }> = {
  inbox: { title: 'The morning inbox', label: 'DESK / EMAIL', instructions: 'Read each message and choose who should handle it. Use the routing guide below. Five messages, one decision each.', rounds: 5 },
  report: { title: 'Make the numbers add up', label: 'DESK / ANALYSIS', instructions: 'Check four small sections of the weekly report. All the information you need is on the page. Choose one answer per section.', rounds: 4 },
  printer: { title: 'A little precision', label: 'PRINT ROOM / CALIBRATION', instructions: 'Align the marker with the target center notch inside the hatched target zone. Use timed scan mode with Pause, or switch to untimed slider mode. Complete three alignments.', rounds: 3 },
  meeting: { title: 'Read the room', label: 'MEETING ROOM / TEAMWORK', instructions: 'Consider what your coworker needs, then choose a response. Clear, considerate, realistic decisions earn the strongest work quality.', rounds: 3 },
  archive: { title: 'A place for everything', label: 'ARCHIVE / FILING', instructions: 'Read five document summaries and file each under its primary purpose. The filing guide explains where every document belongs.', rounds: 5 },
};

const EMAILS: Mail[] = [
  { from: 'Lena · Project lead', subject: 'Your weekly summary is missing', text: 'Could you send me the summary of the research you completed this week? I need your own findings before our 3 p.m. check-in.', route: 'Reply', reason: 'The request is for your own work, so you are the person who can answer it.' },
  { from: 'Omar · Design team', subject: 'A question about your notes', text: 'In the notes you wrote yesterday, does “option B” mean the blue layout or the compact layout? Please clarify before I update the mockup.', route: 'Reply', reason: 'Only you can clarify the notes you wrote. Reply with the missing context.' },
  { from: 'Nadia · Client', subject: 'Can you confirm your availability?', text: 'Are you available for our Thursday 10 a.m. review? You are presenting the analysis, so please confirm your own attendance.', route: 'Reply', reason: 'A personal availability request needs your response.' },
  { from: 'Ellis · Operations', subject: 'Please review your draft', text: 'I spotted two possible typos in the report you authored. Could you check the attached comments and confirm your corrections?', route: 'Reply', reason: 'The draft is yours, and the sender is asking you to confirm your corrections.' },
  { from: 'Nadia · Client', subject: 'Who can issue a corrected invoice?', text: 'Our billing address changed. Could your finance team reissue invoice 041 with the new company address? The project details are unchanged.', route: 'Delegate', reason: 'Invoice changes belong to Finance. Forward the request with its billing context.' },
  { from: 'Omar · Design team', subject: 'Laptop cannot join office Wi-Fi', text: 'My laptop rejects the office network password. Can someone with IT access reset my device connection? I have already restarted it.', route: 'Delegate', reason: 'IT owns network access. Route this to IT with the troubleshooting already attempted.' },
  { from: 'Ellis · Operations', subject: 'New starter needs a building pass', text: 'Our new teammate starts Monday. Please ask HR to arrange their building access and onboarding forms.', route: 'Delegate', reason: 'HR owns onboarding and building access. Pass the request to the responsible team.' },
  { from: 'Sofia · Supplier', subject: 'Payment status for invoice 208', text: 'Could your accounts team check whether last month’s approved invoice has been paid? We need a payment reference, not a project update.', route: 'Delegate', reason: 'Finance can access payment records and supply the reference.' },
  { from: 'Workstyle Weekly', subject: 'Ten desk lamps we love', text: 'Your monthly product newsletter has arrived. Explore this week’s lighting inspiration and subscriber offers. No action is required.', route: 'Archive', reason: 'This is an optional marketing newsletter with no work request.' },
  { from: 'Office notifications', subject: 'Meeting room booking confirmed', text: 'Your room booking for Friday is confirmed. It is already on your calendar. This automated receipt is for reference only.', route: 'Archive', reason: 'The booking is already confirmed and in your calendar; this reference receipt needs no response.' },
  { from: 'Lena · Project lead', subject: 'Resolved: presentation link', text: 'Update: I found the correct presentation link and sent it to the client. Everything is resolved; no follow-up needed from you.', route: 'Archive', reason: 'The sender explicitly says the issue is resolved and no follow-up is needed.' },
  { from: 'Studio Digest', subject: 'September inspiration roundup', text: 'A collection of industry interviews, workspace tours, and reading suggestions. You are receiving this as a newsletter subscriber.', route: 'Archive', reason: 'A general reading newsletter does not need a reply or delegation.' },
];

const DOCUMENTS: DocumentCard[] = [
  { title: 'Reimbursement · train tickets', type: 'EXPENSE CLAIM', text: 'Receipts and a request to repay the cost of a client visit. The work itself is already complete.', category: 'Finance', reason: 'Expense claims track money owed, so they belong in Finance.' },
  { title: 'Supplier invoice · paper stock', type: 'INVOICE', text: 'A supplier requests payment for twelve boxes of printer paper. Includes payment terms and bank details.', category: 'Finance', reason: 'Supplier invoices are financial records, even when the purchase supports office operations.' },
  { title: 'Quarterly spending ledger', type: 'FINANCIAL RECORD', text: 'A line-by-line record of office spending, payments, and remaining departmental funds.', category: 'Finance', reason: 'A spending ledger records the movement and allocation of money.' },
  { title: 'Client payment receipt', type: 'PAYMENT RECORD', text: 'Confirmation that the client paid the final project invoice. No design changes or deliverables are attached.', category: 'Finance', reason: 'Its primary purpose is proving payment, so file it in Finance.' },
  { title: 'New teammate · first week', type: 'ONBOARDING PLAN', text: 'The new hire’s induction schedule, access checklist, and emergency-contact form.', category: 'People', reason: 'Hiring and onboarding records belong in People.' },
  { title: 'Annual leave request', type: 'LEAVE FORM', text: 'A teammate’s requested vacation dates and their manager’s approval.', category: 'People', reason: 'Leave and employment arrangements are People records.' },
  { title: 'Performance review · spring', type: 'EMPLOYEE REVIEW', text: 'An individual teammate’s performance feedback and agreed professional development goals.', category: 'People', reason: 'An employee’s review belongs in People, regardless of which projects it mentions.' },
  { title: 'Remote work agreement', type: 'EMPLOYMENT RECORD', text: 'The agreed days, availability, and workplace arrangements for an employee working from home.', category: 'People', reason: 'This agreement concerns an employee’s working arrangements.' },
  { title: 'Harbor launch · approved brief', type: 'PROJECT BRIEF', text: 'The client’s approved objectives, required deliverables, and launch timeline. No invoice or payment details.', category: 'Projects', reason: 'A brief defines work to deliver for a project.' },
  { title: 'Website review · client comments', type: 'DESIGN FEEDBACK', text: 'The client’s requested changes to page layouts, navigation, and photography.', category: 'Projects', reason: 'Feedback about a deliverable is part of the project record.' },
  { title: 'Launch meeting · next steps', type: 'PROJECT MINUTES', text: 'Decisions about the launch schedule, ownership of deliverables, and next project milestones.', category: 'Projects', reason: 'These meeting notes describe how a project will be delivered.' },
  { title: 'Final artwork · approval', type: 'DELIVERABLE APPROVAL', text: 'Written client approval of the completed artwork, with the final version number and delivery date.', category: 'Projects', reason: 'Approval of the work itself is a project record.' },
];

function rngFor(seed: number): () => number {
  let value = (Number.isFinite(seed) ? seed : 1) >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const escape = (text: string | number) => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const number = (value: number) => value.toLocaleString('en-US');

function reference(title: string, rows: [string, string][]): string {
  return `<details class="mg-reference"><summary>${escape(title)}</summary><dl>${rows.map(([term, definition]) => `<div><dt>${escape(term)}</dt><dd>${escape(definition)}</dd></div>`).join('')}</dl></details>`;
}

function table(rows: [string, string | number][], caption: string): string {
  return `<table class="mg-data"><caption>${escape(caption)}</caption><tbody>${rows.map(([label, value]) => `<tr><th scope="row">${escape(label)}</th><td>${escape(value)}</td></tr>`).join('')}</tbody></table>`;
}

function balancedSample<T>(items: T[], key: (item: T) => string, random: () => number): T[] {
  const keys = [...new Set(items.map(key))];
  const first = keys.map(value => shuffle(items.filter(item => key(item) === value), random)[0]);
  return shuffle([...first, ...shuffle(items.filter(item => !first.includes(item)), random).slice(0, 2)], random);
}

function inboxRounds(random: () => number): Round[] {
  return balancedSample(EMAILS, item => item.route, random).map(mail => ({
    tag: `FROM ${mail.from}`,
    title: mail.subject,
    body: `<p class="mg-letter">${escape(mail.text)}</p>`,
    question: 'What should happen to this message?',
    options: (['Reply', 'Delegate', 'Archive'] as const).map(route => ({
      label: route,
      detail: { Reply: 'Handle it yourself', Delegate: 'Route it to the owner', Archive: 'No action needed' }[route],
      score: route === mail.route ? 1 : 0,
      feedback: route === mail.route ? mail.reason : `${mail.route} is the right route. ${mail.reason}`,
    })),
  }));
}

function archiveRounds(random: () => number): Round[] {
  return balancedSample(DOCUMENTS, item => item.category, random).map(document => ({
    tag: document.type,
    title: document.title,
    body: `<div class="mg-document"><span class="mg-document-label">DOCUMENT SUMMARY</span><p>${escape(document.text)}</p><div class="mg-document-lines" aria-hidden="true"><i></i><i></i><i></i></div></div>`,
    question: 'Which folder is the best fit?',
    options: ['Finance', 'People', 'Projects'].map(category => ({ label: category, detail: { Finance: 'Payments & expenses', People: 'Employment & HR', Projects: 'Work & deliverables' }[category], score: category === document.category ? 1 : 0, feedback: category === document.category ? document.reason : `File it in ${document.category}. ${document.reason}` })),
  }));
}

function reportRounds(random: () => number): Round[] {
  const integer = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const answerOptions = (correct: number, wrong: number[], unit: string, explanation: string): Choice[] => {
    const all = [...new Set([correct, ...wrong])];
    let fallback = correct + 1;
    while (all.length < 4) { if (!all.includes(fallback)) all.push(fallback); fallback++; }
    return shuffle(all.slice(0, 4), random).map(value => ({ label: `${number(value)}${unit}`, score: value === correct ? 1 : 0, feedback: value === correct ? explanation : `The correct answer is ${number(correct)}${unit}. ${explanation}` }));
  };

  const mon = integer(3, 7) * 10;
  const step = integer(2, 5) * 5;
  const pattern = [mon, mon + step, mon + step * 2];
  const next = mon + step * 3;
  const trend: Round = {
    tag: 'TREND CHECK', title: 'Forecast the next day',
    body: `<p class="mg-context">Completed requests have increased by the same amount each day. Assume that pattern continues.</p>${table([['Monday', pattern[0]], ['Tuesday', pattern[1]], ['Wednesday', pattern[2]]], 'Completed requests')}`,
    question: 'How many requests should Thursday show?',
    options: answerOptions(next, [next - step, next + step, next + 5], ' requests', `Each day adds ${step} requests: ${pattern[2]} + ${step} = ${next}.`),
  };

  const units = integer(4, 9);
  const rate = integer(3, 8) * 25;
  const paid = integer(1, units - 1);
  const remaining = (units - paid) * rate;
  const invoice: Round = {
    tag: 'TOTAL CHECK', title: 'Finish the invoice summary',
    body: `<p class="mg-context">Every consultation has the same fee. Calculate the amount still unpaid. No taxes or discounts apply.</p>${table([['Consultations delivered', units], ['Fee per consultation', `$${number(rate)}`], ['Consultations already paid', paid]], 'Consultation billing')}`,
    question: 'What is the outstanding balance?',
    options: answerOptions(remaining, [units * rate, paid * rate, remaining + rate], ' dollars', `${units} − ${paid} = ${units - paid} unpaid consultations. ${units - paid} × $${rate} = $${number(remaining)}.`),
  };

  const budget = integer(15, 25) * 100;
  const used = integer(4, 8) * 100;
  const booked = integer(2, 5) * 50;
  const spare = budget - used - booked;
  const spending: Round = {
    tag: 'BUDGET CHECK', title: 'Check what is really available',
    body: `<p class="mg-context">Committed costs are already promised and must be reserved, even though they have not been paid yet.</p>${table([['Total budget', `$${number(budget)}`], ['Already spent', `$${number(used)}`], ['Committed, not yet paid', `$${number(booked)}`]], 'Workshop budget')}`,
    question: 'How much remains for new purchases?',
    options: answerOptions(spare, [budget - used, budget - booked, spare + 100], ' dollars', `Available = budget − spent − committed: $${budget} − $${used} − $${booked} = $${number(spare)}.`),
  };

  const total = integer(4, 10) * 10;
  const percent = [20, 30, 40, 50, 60, 70, 80][integer(0, 6)];
  const done = (total * percent) / 100;
  const completion: Round = {
    tag: 'PROGRESS CHECK', title: 'Update the project dashboard',
    body: `<p class="mg-context">The dashboard reports completed items as a percentage of all items in this batch.</p>${table([['Items in the batch', total], ['Items completed', done]], 'Batch progress')}`,
    question: 'Which completion percentage is correct?',
    options: answerOptions(percent, [100 - percent, percent + 10, percent - 10], '%', `${done} ÷ ${total} × 100 = ${percent}%.`),
  };
  return shuffle([trend, invoice, spending, completion], random);
}

function meetingRounds(random: () => number): Round[] {
  const situations: { name: string; role: string; title: string; quote: string; options: Choice[] }[] = [
    { name: 'Lena', role: 'Project lead', title: 'A deadline is slipping', quote: 'The client needs the full presentation tomorrow, but we only have half the research. How should we handle it?', options: [
      { label: 'Agree a smaller useful deliverable', detail: 'Confirm the essential slides, flag the gap, and set a date for the rest.', score: 1, feedback: 'You made the risk visible and offered a realistic next step the client can decide on.' },
      { label: 'Ask for an extension', detail: 'Tell the client the whole presentation needs more time.', score: 0.55, feedback: 'Being honest about timing helps. Offering an essential first delivery would also protect the client’s immediate needs.' },
      { label: 'Promise the full deck anyway', detail: 'We can work out the missing research later.', score: 0, feedback: 'An unsupported promise creates a second problem. Agree a realistic scope and communicate the research gap.' },
    ] },
    { name: 'Omar', role: 'Designer', title: 'Two ideas, one direction', quote: 'I like the bold layout. Ellis prefers the quieter one. We keep arguing, and we have twenty minutes to decide.', options: [
      { label: 'Compare both against the brief', detail: 'Choose the layout that best serves the agreed audience and goal.', score: 1, feedback: 'Shared criteria give the team a fair way to decide within the time available.' },
      { label: 'Take a quick team vote', detail: 'Let the majority choose the direction.', score: 0.5, feedback: 'A vote can end the discussion, but preference alone may miss the client’s actual goals.' },
      { label: 'Pick your personal favorite', detail: 'A strong opinion will end the argument.', score: 0, feedback: 'Personal preference does not resolve the tradeoff. Bring the decision back to the brief.' },
    ] },
    { name: 'Ellis', role: 'Operations', title: 'The overloaded teammate', quote: 'I have three urgent tasks already. Could you take the launch checklist? I’m worried I’ll miss something.', options: [
      { label: 'Check priorities and divide the work', detail: 'Review what is due, agree what you can take, and flag any remaining gap.', score: 1, feedback: 'You offered specific help without making a promise that could overload you too.' },
      { label: 'Offer to proofread it later', detail: 'You can review the checklist when Ellis has finished.', score: 0.45, feedback: 'A review is helpful, but it does not address the immediate workload. First agree what work can be shared.' },
      { label: 'Accept everything immediately', detail: 'Take all three tasks and the checklist without checking your workload.', score: 0, feedback: 'Taking everything without checking capacity shifts the risk. Agree a manageable division of work.' },
    ] },
    { name: 'Nadia', role: 'Account manager', title: 'An unclear request', quote: 'The client said the proposal should feel “more premium.” They did not explain what to change. Should we rewrite it?', options: [
      { label: 'Ask for examples and priorities', detail: 'Clarify whether they mean tone, visuals, scope, or something else.', score: 1, feedback: 'A focused clarification avoids spending hours solving the wrong problem.' },
      { label: 'Make one small sample revision', detail: 'Show a sample before changing the whole proposal.', score: 0.7, feedback: 'A sample limits wasted work. Asking what “premium” means first would make that sample more useful.' },
      { label: 'Rewrite the whole proposal', detail: 'Use longer words and add more pages.', score: 0, feedback: 'That assumes what the client means. Clarify the intended result before committing to a full rewrite.' },
    ] },
    { name: 'Omar', role: 'Designer', title: 'A number looks wrong', quote: 'The sales chart looks impressive, but its total is higher than the source spreadsheet. The presentation starts in an hour.', options: [
      { label: 'Verify and correct the chart now', detail: 'Check the source, flag the correction, and update the deck before presenting.', score: 1, feedback: 'Accuracy matters more than an impressive chart. You also made sure the team knows about the change.' },
      { label: 'Remove the chart for now', detail: 'Tell the presenter that the figures need checking.', score: 0.65, feedback: 'You prevent a misleading claim and flag the problem. With an hour available, checking the source may preserve a useful chart.' },
      { label: 'Keep the more impressive figure', detail: 'Nobody is likely to notice during the presentation.', score: 0, feedback: 'A figure you suspect is wrong should not be presented as fact. Verify it or clearly leave it out.' },
    ] },
    { name: 'Lena', role: 'Project lead', title: 'The quiet voice', quote: 'We are nearly out of time. Everyone has spoken except our new analyst, who has been trying to get a word in.', options: [
      { label: 'Invite one focused contribution', detail: 'Ask for their main concern before confirming the decision.', score: 1, feedback: 'You made room for a relevant perspective while respecting the remaining time.' },
      { label: 'Ask them to send notes afterward', detail: 'Promise to review anything they could not say.', score: 0.45, feedback: 'Following up is better than ignoring them, but an important concern could change the decision being made now.' },
      { label: 'Close the meeting immediately', detail: 'Assume silence means agreement.', score: 0, feedback: 'Silence does not show agreement, especially when someone is trying to speak. Invite their main concern.' },
    ] },
    { name: 'Ellis', role: 'Operations', title: 'A mistake in the handoff', quote: 'I sent the client an older draft by mistake. They have not replied yet. I feel awful. What should I do?', options: [
      { label: 'Send a clear correction promptly', detail: 'Share the current version, explain which file to use, and update the team.', score: 1, feedback: 'A prompt, practical correction limits confusion and helps everyone work from the same version.' },
      { label: 'Send the new file without context', detail: 'Replace the attachment before the client starts reading.', score: 0.45, feedback: 'The right file helps, but without a clear correction the client may still use the old one.' },
      { label: 'Wait to see whether they notice', detail: 'Avoid mentioning the mistake unless someone asks.', score: 0, feedback: 'Waiting lets the client act on the wrong draft. A clear correction is the useful next step.' },
    ] },
  ];
  return shuffle(situations, random).slice(0, 3).map(situation => ({
    tag: `${situation.name.toUpperCase()} / ${situation.role.toUpperCase()}`,
    title: situation.title,
    body: `<div class="mg-conversation"><span class="mg-avatar" aria-hidden="true">${escape(situation.name[0])}</span><blockquote>${escape(situation.quote)}</blockquote></div>`,
    question: 'How do you respond?',
    options: shuffle(situation.options, random),
  }));
}

const DEMANDING_EMAILS: Mail[] = [
  { from: 'Nadia · Client', subject: 'Invoice 041 / launch sign-off', text: 'Finance has corrected our billing address and confirmed payment. What remains is your confirmation that the launch figures in your report use the revised date. I need that confirmation before my 2 p.m. board pack closes.', route: 'Reply', reason: 'The financial issue is already resolved. The remaining request concerns the figures you authored, so you must answer before the external deadline.' },
  { from: 'Jules · Office manager', subject: 'New starter / research access', text: 'HR has completed onboarding and IT has enabled the account. Before the analyst can use your interview notes, please tell us which records you marked as approved for internal sharing. You are the only person who recorded the approvals.', route: 'Reply', reason: 'Onboarding and technical access are complete. The outstanding decision depends on your own records; forwarding to HR or IT would not answer it.' },
  { from: 'Theo · Analyst', subject: 'Newsletter figures for the client deck', text: 'The newsletter below is background reading. My request is above it: did the conversion rate in your deck exclude duplicate contacts? I am presenting your analysis at 11 and cannot infer the denominator from the chart.', route: 'Reply', reason: 'A newsletter can contain a new work request when someone forwards it. Theo needs you to clarify your own calculation before the presentation.' },
  { from: 'Nadia · Client', subject: 'Can you get this finished before 3?', text: 'Your report has already been accepted. Our purchasing system now needs the payment reference for its matching invoice. I do not need another project confirmation. Only your accounts team can access the bank record; the deadline is 3 p.m.', route: 'Delegate', reason: 'Urgency does not change ownership. Finance can access the required record; delegate with the 3 p.m. deadline and invoice context, then track the handoff.' },
  { from: 'Maya · Design lead', subject: 'Your shared folder / blocked review', text: 'The files and permissions you set are correct. IT confirmed this is a company-wide sign-in fault, and only its administrators can fix it. Please get the fault to IT with our noon client-review deadline; I already tried signing out.', route: 'Delegate', reason: 'The folder is yours, but the remaining fault requires IT authority. Forward the diagnosis, attempted fix and external deadline.' },
  { from: 'Leon · Account manager', subject: 'A training expense with two owners', text: 'You approved the training place yesterday. The employee has submitted a complete, approved expense claim and now needs a reimbursement payment date. There is no request to reconsider training or attendance; Finance runs the payment queue.', route: 'Delegate', reason: 'The live request is payment timing, owned by Finance. The training context does not make this a new approval for you or HR.' },
  { from: 'Morgan · Director', subject: 'URGENT yesterday / corrected total', text: 'Closing the loop on yesterday’s urgent thread: Theo corrected the total, I checked the source, and Nadia accepted the final deck. I have archived the old version. This note records the resolution; no action remains for you.', route: 'Archive', reason: 'Read the latest status, not the old urgency in the subject. The correction is verified, accepted and recorded, with no outstanding request.' },
  { from: 'Office notifications', subject: 'Action required: room changed', text: 'Earlier notice: our 2 p.m. room changed. Latest update: you accepted the revised invite this morning, every attendee was notified, and your calendar now has the correct room. This duplicate receipt is for your records.', route: 'Archive', reason: 'The action in the subject has already been completed. The latest update confirms there is nothing left to do.' },
  { from: 'Jules · Office manager', subject: 'Client deadline / handoff acknowledged', text: 'Finance accepted the invoice query you sent and explicitly confirmed it will reply to the client before 4 p.m. I own checking that deadline. I copied you for the audit trail only; there is no additional task for you.', route: 'Archive', reason: 'The handoff and follow-up both have confirmed owners. This copy is a record, so another delegation would duplicate the request.' },
];

const DEMANDING_DOCUMENTS: DocumentCard[] = [
  { title: 'Launch workshop / repayment record', type: 'RECORD 01', text: 'The first page describes the client workshop and lists its attendees. The operative page approves repayment of travel receipts and records the amount owed to each attendee. No work scope or employment terms change.', category: 'Finance', reason: 'The document authorizes repayment. The workshop narrative and employee names supply context for a financial record.' },
  { title: 'Secondment / working arrangement', type: 'RECORD 02', text: 'Includes the Harbor project budget and delivery dates as background. The signed decision changes an employee’s manager and working hours for six weeks. It neither approves spending nor changes client deliverables.', category: 'People', reason: 'The decision changes an individual’s employment arrangements. The project and budget are supporting context.' },
  { title: 'Change request / scope decision', type: 'RECORD 03', text: 'Lists the team members and a cost estimate. The client signs to replace the video deliverable with two illustrated guides and accept a revised deadline. Billing approval will be documented separately.', category: 'Projects', reason: 'This authorizes a change to what the team will deliver. An estimated cost does not turn a scope approval into a payment record.' },
  { title: 'Coaching review / client example', type: 'RECORD 04', text: 'Uses a missed client milestone and its cost as examples. The actual record evaluates one employee’s work and sets their agreed coaching goals. It makes no new decisions about the project or its budget.', category: 'People', reason: 'Its purpose is an individual’s review and development. Project examples explain that assessment.' },
  { title: 'Supplier credit / revised artwork', type: 'RECORD 05', text: 'Attaches the approved artwork to identify the print order. The document cancels part of the supplier’s charge and records the credit balance. The artwork itself remains approved and unchanged.', category: 'Finance', reason: 'The operative change is a credit against money owed. The artwork identifies the transaction.' },
  { title: 'Capacity plan / autumn launch', type: 'RECORD 06', text: 'Names the employees available after approved leave, then assigns launch deliverables and milestones to the remaining capacity. It does not approve leave, change anyone’s contract or authorize a payment.', category: 'Projects', reason: 'The document organizes project delivery around existing availability. Employee names and leave context do not make it an employment decision.' },
  { title: 'Training / individual agreement', type: 'RECORD 07', text: 'Quotes the workshop price and mentions the studio’s next launch. The signed page gives one employee two study days and records the qualification in their development plan. Payment is handled in a separate purchase order.', category: 'People', reason: 'Study leave and an employee’s development agreement are the purpose. The price is context; this document does not authorize payment.' },
  { title: 'Milestone / release of payment', type: 'RECORD 08', text: 'References last week’s client acceptance as evidence. The client work is already approved. This document authorizes Accounts to release the retained payment and records its amount and due date.', category: 'Finance', reason: 'The work approval is evidence for a financial authorization. This document’s new decision is to release money.' },
  { title: 'Retrospective / next release', type: 'RECORD 09', text: 'Discusses overtime cost and lists contributors. The agreed actions change the testing sequence and handoff rules for the next release. No individual assessment, reimbursement or employment change is recorded.', category: 'Projects', reason: 'The decisions improve how the next release is delivered. Costs and contributors are context for project process decisions.' },
];

function demandingInboxRounds(random: () => number): Round[] {
  return balancedSample(DEMANDING_EMAILS, item => item.route, random).map(mail => ({
    tag: `FROM ${mail.from}`, title: mail.subject,
    body: `<p class="mg-letter">${escape(mail.text)}</p>`, question: 'What is the next action you own?',
    options: (['Reply', 'Delegate', 'Archive'] as const).map(route => ({ label: route,
      detail: { Reply: 'Answer the remaining request', Delegate: 'Handoff with context and deadline', Archive: 'No action remains for you' }[route],
      score: route === mail.route ? 1 : 0, feedback: route === mail.route ? mail.reason : `${mail.route} is the right next step. ${mail.reason}` })),
  }));
}

function demandingArchiveRounds(random: () => number): Round[] {
  return balancedSample(DEMANDING_DOCUMENTS, item => item.category, random).map(document => ({
    tag: document.type, title: document.title,
    body: `<div class="mg-document"><span class="mg-document-label">READ THE OPERATIVE DECISION</span><p>${escape(document.text)}</p></div>`,
    question: 'Where does the authoritative record belong?',
    options: ['Finance', 'People', 'Projects'].map(category => ({ label: category,
      detail: { Finance: 'Money authorized or recorded', People: 'An employment decision', Projects: 'Delivery or scope decided' }[category],
      score: category === document.category ? 1 : 0, feedback: category === document.category ? document.reason : `File it in ${document.category}. ${document.reason}` })),
  }));
}

function demandingReportRounds(random: () => number): Round[] {
  const integer = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const answers = (correct: number, wrong: number[], unit: string, explanation: string): Choice[] => {
    const values = [...new Set([correct, ...wrong].map(Math.round))];
    for (let fallback = correct + 1; values.length < 4; fallback++) if (!values.includes(fallback)) values.push(fallback);
    return shuffle(values.slice(0, 4), random).map(value => ({ label: `${number(value)}${unit}`, score: value === correct ? 1 : 0,
      feedback: value === correct ? explanation : `The answer is ${number(correct)}${unit}. ${explanation}` }));
  };
  const eligible = integer(4, 9) * 20;
  const duplicates = integer(2, 5) * 5;
  const rate = integer(2, 6) * 10;
  const qualified = eligible * rate / 100;
  const reached = eligible * 0.8;
  const conversion: Round = {
    tag: 'DENOMINATOR CHECK', title: 'Which conversion rate belongs in the deck?',
    body: `<p class="mg-context">The brief defines conversion as qualified leads divided by all unique assigned contacts, including contacts not yet reached. Duplicate rows represent no additional people. Round to the nearest whole percent.</p>${table([['Assigned contact rows', eligible + duplicates], ['Duplicate rows to remove', duplicates], ['Unique contacts reached', reached], ['Qualified leads', qualified]], 'Outreach source records')}`,
    question: 'What is the conversion rate specified by the brief?',
    options: answers(rate, [qualified / (eligible + duplicates) * 100, qualified / reached * 100, reached / eligible * 100], '%', `${eligible + duplicates} − ${duplicates} = ${eligible} unique assigned contacts. ${qualified} ÷ ${eligible} × 100 = ${rate}%. The reached subset is not the requested denominator.`),
  };
  const assignedA = integer(2, 5) * 10;
  const assignedB = integer(6, 12) * 10;
  const percentA = integer(8, 9) * 10;
  const percentB = integer(3, 4) * 10;
  const doneA = assignedA * percentA / 100;
  const doneB = assignedB * percentB / 100;
  const combined = Math.round((doneA + doneB) / (assignedA + assignedB) * 100);
  const weighted: Round = {
    tag: 'WEIGHTED PROGRESS', title: 'Two teams, one progress figure',
    body: `<p class="mg-context">All items require the same effort. The teams have different batch sizes. Report completed items across both original batches, rounded to the nearest whole percent.</p>${table([['Team A · original batch', assignedA], ['Team A · completed', doneA], ['Team B · original batch', assignedB], ['Team B · completed', doneB]], 'Delivery tracker')}`,
    question: 'What is the combined completion percentage?',
    options: answers(combined, [(percentA + percentB) / 2, 100 - combined, percentA], '%', `Combine the items before dividing: (${doneA} + ${doneB}) ÷ (${assignedA} + ${assignedB}) × 100 ≈ ${combined}%. Averaging the two team percentages would give the smaller batch too much weight.`),
  };
  const harbor = integer(8, 14) * 100;
  const deferred = integer(2, 4) * 100;
  const juniper = integer(4, 7) * 100;
  const collected = integer(1, 3) * 100;
  const pipeline = integer(5, 9) * 100;
  const due = harbor - deferred + juniper - collected;
  const forecast: Round = {
    tag: 'CONTRACTED CASH', title: 'Separate commitments from possibilities',
    body: `<p class="mg-context">Signed amounts are contractually due in the month shown; assume on-time payment. The amount already collected applies only to sums due this month; no advance payments for next month were received. The sales pipeline is unsigned, with a 70% estimated chance of closing.</p>${table([['Harbor · signed total', harbor], ['Harbor · portion due next month', deferred], ['Juniper · signed, all due this month', juniper], ['Collected against amounts due this month', collected], ['Unsigned pipeline estimate', pipeline]], 'Contract ledger · dollars')}`,
    question: 'How much contracted cash is still due this month?',
    options: answers(due, [due + pipeline * 0.7, due + deferred, due + collected], ' dollars', `Harbor due now is $${harbor} − $${deferred}; add Juniper’s $${juniper}, then subtract $${collected} already collected: $${number(due)} still due. Unsigned leads are not contracted cash.`),
  };
  const staff = integer(2, 4);
  const days = 2;
  const hours = 6;
  const total = staff * days * hours;
  const meetings = staff * 2;
  const existing = staff * 3;
  const reserve = integer(3, 5);
  const perPackage = integer(3, 5);
  const usable = total - meetings - existing - reserve;
  const packages = Math.floor(usable / perPackage);
  const capacity: Round = {
    tag: 'CAPACITY COMMITMENT', title: 'What can the team actually promise?',
    body: `<p class="mg-context">Team members can split a package between them. Each package still needs the stated total hours and must be fully finished to count. Meetings and existing work use separate hours; protect the contingency reserve. No overtime is available.</p>${table([['Available team members', staff], ['Workdays remaining', days], ['Hours per person per day', hours], ['Team hours reserved for meetings', meetings], ['Team hours for existing commitments', existing], ['Team contingency hours to protect', reserve], ['Hours needed per new package', perPackage]], 'Capacity plan')}`,
    question: 'How many additional whole packages can you commit to?',
    options: answers(packages, [Math.ceil(usable / perPackage), Math.floor((usable + reserve) / perPackage), Math.floor(total / perPackage)], ' packages', `${staff} × ${days} × ${hours} = ${total} team hours. Subtract ${meetings} meeting hours, ${existing} committed hours and ${reserve} reserve hours: ${usable} remain. ${usable} ÷ ${perPackage} allows ${packages} whole packages; a partial package cannot be promised.`),
  };
  return shuffle([conversion, weighted, forecast, capacity], random);
}

function demandingMeetingRounds(random: () => number): Round[] {
  const situations: Round[] = [
    { tag: 'MAYA / DELIVERY', title: 'Two hours before the review', body: '<p class="mg-letter">The client needs an approved pricing table for a board vote at noon. It is 10 a.m. Verifying the table takes 45 minutes; finishing the optional visuals takes 90. Both need the same analyst. The client has already agreed that plain slides are acceptable, but the pricing table must be checked.</p>', question: 'Which commitment best satisfies the agreed constraints?', options: [
      { label: 'Verify pricing and send plain slides by noon', detail: 'Schedule the optional visuals as a separate update.', score: 1, feedback: 'The essential, approved input fits inside the two-hour window. The client has accepted plain slides, so deferring visuals protects the decision they actually need.' },
      { label: 'Request more time for the complete deck', detail: 'Keep verification and visuals in one delivery.', score: 0.6, feedback: 'This keeps the work honest, but delays a board input you can already deliver within the agreed scope. No extra permission is needed to use plain slides.' },
      { label: 'Finish the visuals, then verify the table', detail: 'Send the full deck as soon as both checks are complete.', score: 0.25, feedback: 'The sequence needs 135 minutes from one analyst and misses noon. Attractive optional work cannot displace the table the client needs to vote.' },
    ] },
    { tag: 'JULES / CAPACITY', title: 'A helpful offer with a hidden cost', body: '<p class="mg-letter">Maya has 60 minutes free and Theo has 90. A client correction needs 75 minutes and must stay with one owner. Maya alone can complete a separate 45-minute approval due today. Either person can do the correction, and neither has other spare time.</p>', question: 'How should you assign today’s work?', options: [
      { label: 'Theo owns the correction; Maya keeps the approval', detail: 'Reserve 75 of Theo’s minutes and 45 of Maya’s.', score: 1, feedback: 'Both deadlines fit, and the specialist approval stays with its only qualified owner. Maya’s 60 free minutes cannot hold an indivisible 75-minute correction.' },
      { label: 'Share the correction equally, then do the approval', detail: 'Try to spread the urgent work evenly.', score: 0.2, feedback: 'The correction must stay with one owner. An even split violates that constraint and also leaves Maya too little time for the approval.' },
      { label: 'Give Theo the correction and move the approval', detail: 'Protect one delivery and ask to reschedule the other.', score: 0.65, feedback: 'Theo can finish the correction, but moving the approval is unnecessary: Maya has 60 minutes and needs only 45. Use the available specialist capacity.' },
    ] },
    { tag: 'LEON / CLIENT TRUST', title: 'The number cannot be verified in time', body: '<p class="mg-letter">The decision meeting starts in ten minutes. One chart has a source mismatch; verification needs at least 30 minutes. The client needs the verified pricing table today, which is ready. The disputed chart is optional, and the presenter can deliver the recommendation without it.</p>', question: 'What should go into this meeting?', options: [
      { label: 'Use the verified table and explicitly withhold the chart', detail: 'Tell the presenter why; assign a checked follow-up.', score: 1, feedback: 'You preserve the time-critical, verified input and avoid presenting a number you cannot check in time. Unlike a longer window, this one cannot support verification before the meeting.' },
      { label: 'Delay the whole meeting for verification', detail: 'Keep all the original material together.', score: 0.6, feedback: 'Verification is responsible, but the optional chart need not delay the verified decision input the client needs today.' },
      { label: 'Show the chart with an estimate label', detail: 'Explain that the source discrepancy is unresolved.', score: 0.35, feedback: 'A visible caveat helps, but the figure has a known mismatch, not a supported estimate. The optional chart adds avoidable uncertainty to an otherwise verified decision.' },
    ] },
    { tag: 'MORGAN / APPROVAL', title: 'The client asks for a small change', body: '<p class="mg-letter">A client asks you to change an already approved pricing rule before launch. It looks like a ten-minute edit. Your written launch agreement requires Finance sign-off for every pricing-rule change; the Finance reviewer is available in 20 minutes and the review takes 15 minutes. Launch is in 90 minutes.</p>', question: 'What is the best next step?', options: [
      { label: 'Draft the edit and obtain Finance sign-off before release', detail: 'Use the reviewer’s slot, then confirm the approved version.', score: 1, feedback: 'The required authority is available within the launch window. Preparing a draft uses the wait productively while preserving the explicit release condition.' },
      { label: 'Apply the change and request retrospective sign-off', detail: 'Save time now and let Finance review afterward.', score: 0.2, feedback: 'The written condition is approval before release. A short implementation time does not remove that requirement.' },
      { label: 'Refuse the change and launch the old version', detail: 'Avoid reopening any approved work.', score: 0.55, feedback: 'This protects the current approval, but overlooks a feasible route to the requested change: the reviewer is available and the edit fits the remaining time.' },
    ] },
    { tag: 'THEO / EVIDENCE', title: 'A test with the wrong audience', body: '<p class="mg-letter">The brief prioritizes first-time visitors completing a form. Layout A won an internal vote among experienced staff. Layout B performed better in the agreed test with first-time visitors, using the same form task. Both meet the budget and accessibility requirements. There is no time for another test.</p>', question: 'Which decision uses the agreed evidence?', options: [
      { label: 'Choose B and document the relevant audience result', detail: 'Explain why the internal preference measures something else.', score: 1, feedback: 'The brief specifies first-time visitors completing the form. B has the stronger directly relevant evidence, and the other stated constraints are equal.' },
      { label: 'Choose A because more colleagues support it', detail: 'Use the internal vote as the tie-breaker.', score: 0.25, feedback: 'There is no tie on the agreed user criterion. Experienced staff preference does not measure the first-time visitor task.' },
      { label: 'Combine the two layouts into a compromise', detail: 'Give both groups part of their preferred design.', score: 0.5, feedback: 'A compromise may sound fair, but creates an untested layout. With no time left, the tested option aligned to the brief is better supported.' },
    ] },
    { tag: 'MAYA / TEAM ACCOUNTABILITY', title: 'A broken handoff, a fixed deadline', body: '<p class="mg-letter">A missing file came from an unclear handoff between Maya and Theo. The client needs a replacement in an hour. Either colleague can rebuild it in 40 minutes. Finding exactly who missed the handoff takes a joint 30-minute discussion; rebuilding cannot run during that discussion. Both are available now.</p>', question: 'What order of actions best protects delivery and accountability?', options: [
      { label: 'Assign the rebuild now; schedule the joint review after delivery', detail: 'Name one owner and record the handoff question for the review.', score: 1, feedback: 'A named owner can deliver in 40 minutes. You also preserve accountability with a scheduled review; starting the 30-minute inquiry first would make delivery take 70 minutes.' },
      { label: 'Resolve responsibility jointly, then rebuild', detail: 'Prevent the same misunderstanding before proceeding.', score: 0.45, feedback: 'The review matters, but doing it first misses the deadline: 30 plus 40 minutes. Record the question and review it after the replacement is delivered.' },
      { label: 'Ask both to rebuild independently', detail: 'Take whichever replacement finishes first and close the issue.', score: 0.55, feedback: 'This can meet the deadline but duplicates the same work and leaves the unclear handoff unresolved. One accountable rebuild and a later review use capacity better.' },
    ] },
  ];
  return shuffle(situations, random).slice(0, 3).map(round => ({ ...round, options: shuffle(round.options, random) }));
}

/** Pure round generation; all evidence used for scoring is shown in each round. */
export function createMinigameRounds(kind: MinigameKind, seed: number, options: MinigameOptions = {}): Round[] {
  const random = rngFor(seed + ['inbox', 'report', 'printer', 'meeting', 'archive'].indexOf(kind) * 1009);
  if (options.difficulty === 'demanding') return kind === 'inbox' ? demandingInboxRounds(random) : kind === 'report' ? demandingReportRounds(random) : kind === 'meeting' ? demandingMeetingRounds(random) : kind === 'archive' ? demandingArchiveRounds(random) : [];
  return kind === 'inbox' ? inboxRounds(random) : kind === 'report' ? reportRounds(random) : kind === 'meeting' ? meetingRounds(random) : kind === 'archive' ? archiveRounds(random) : [];
}

/** A self-contained playable activity. Cancel by invoking the returned cleanup. */
export type PrinterMode = 'timed' | 'untimed';
export type PrinterZone = 'approaching' | 'inside' | 'passed';

export const PRINTER_COPY = {
  standardInstructions: META.printer.instructions,
  demandingInstructions: 'Complete three precise alignments. The hatched target zones are narrower; align with the target center notch using timed scan mode with Pause, or switch to untimed slider mode.',
  context: 'The notched center line is the ideal position. The hatched band is your target zone; closer to the target center notch earns more points.',
  scanningStatus: 'Scanning. Lock the marker near the target center notch inside the hatched target zone.',
  untimedReadyStatus: 'Untimed slider mode active. Move the slider or use −1 / +1 to align with the target center notch.',
  outsideFeedback: (distance: number) => `You stopped ${distance.toFixed(1)} units from the target center notch. Aim for the hatched target zone and center notch on your next alignment, or switch to untimed slider mode.`,
  insideFeedback: (distance: number, score: number) => `Inside the hatched target zone. You stopped ${distance.toFixed(1)} units from the target center notch — ${Math.round(score * 100)}% alignment accuracy.`,
};

export const PRINTER_AXES = ['Horizontal registration', 'Vertical registration', 'Final color alignment'] as const;

export function getPrinterBandWidth(roundIndex: number, demanding = false): number {
  return (demanding ? 18 : 22) - roundIndex * 2;
}

export function createPrinterRoundConfig(roundIndex: number, random: () => number, demanding = false) {
  const center = Math.round(35 + random() * 30);
  const bandWidth = getPrinterBandWidth(roundIndex, demanding);
  const bandStart = center - bandWidth / 2;
  const bandEnd = center + bandWidth / 2;
  const phase = random() * 180;
  const initialPosition = phase > 100 ? 200 - phase : phase;
  return {
    axis: PRINTER_AXES[roundIndex] ?? PRINTER_AXES[0],
    center,
    bandWidth,
    bandStart,
    bandEnd,
    phase,
    initialPosition,
  };
}

export function scorePrinterAlignment(position: number, center: number, bandWidth: number) {
  const distance = Math.abs(position - center);
  const score = clamp(1 - distance / (bandWidth * 1.65));
  return { distance, score, inBand: distance <= bandWidth / 2 };
}

export function getPrinterZone(position: number, bandStart: number, bandEnd: number, direction: 1 | -1 = 1): PrinterZone {
  if (position >= bandStart && position <= bandEnd) return 'inside';
  if (direction >= 0) return position < bandStart ? 'approaching' : 'passed';
  return position > bandEnd ? 'approaching' : 'passed';
}

export function formatPrinterZoneLabel(zone: PrinterZone): string {
  if (zone === 'inside') return 'Inside target zone';
  if (zone === 'approaching') return 'Approaching target zone';
  return 'Passed target zone';
}

export function formatPrinterValueText(position: number, center: number, bandStart: number, bandEnd: number): string {
  const rounded = Math.round(position);
  const relation = rounded < bandStart ? 'Left of hatched target zone' : rounded > bandEnd ? 'Right of hatched target zone' : 'Inside hatched target zone';
  return `Position ${rounded} of 100. Hatched target zone ${bandStart} to ${bandEnd}, target center notch ${center}. ${relation}.`;
}

export function createPrinterCalibrationController(config: {
  center: number;
  bandWidth: number;
  phase: number;
  speed: number;
  initialMode?: PrinterMode;
}) {
  const bandStart = config.center - config.bandWidth / 2;
  const bandEnd = config.center + config.bandWidth / 2;
  let mode: PrinterMode = config.initialMode ?? 'timed';
  let started = false;
  let paused = false;
  let locked = false;
  let startedAt = 0;
  let savedTraveled = ((config.phase % 200) + 200) % 200;
  let position = savedTraveled > 100 ? 200 - savedTraveled : savedTraveled;
  let direction: 1 | -1 = savedTraveled > 100 ? -1 : 1;
  let lastZone: PrinterZone | null = null;

  if (mode === 'untimed') {
    position = Math.round(position);
    savedTraveled = position;
    direction = 1;
  }

  const traveledAt = (now: number) => (savedTraveled + Math.max(0, now - startedAt) * config.speed) % 200;
  const positionFromTraveled = (traveled: number) => (traveled > 100 ? 200 - traveled : traveled);
  const directionFromTraveled = (traveled: number): 1 | -1 => (traveled > 100 ? -1 : 1);

  return {
    getState() {
      return { mode, started, paused, locked, position, direction, bandStart, bandEnd, center: config.center, bandWidth: config.bandWidth };
    },
    start(now: number) {
      if (locked || mode !== 'timed' || started) return false;
      started = true;
      paused = false;
      startedAt = now;
      lastZone = null;
      return true;
    },
    tick(now: number): { position: number; zoneAnnouncement: string | null } {
      if (locked || mode !== 'timed' || !started || paused) {
        return { position, zoneAnnouncement: null };
      }
      const traveled = traveledAt(now);
      position = positionFromTraveled(traveled);
      direction = directionFromTraveled(traveled);
      const zone = getPrinterZone(position, bandStart, bandEnd, direction);
      let zoneAnnouncement: string | null = null;
      if (zone !== lastZone) {
        lastZone = zone;
        zoneAnnouncement = `${formatPrinterZoneLabel(zone)}.`;
      }
      return { position, zoneAnnouncement };
    },
    pause(now: number): string | null {
      if (locked || mode !== 'timed' || !started || paused) return null;
      savedTraveled = traveledAt(now);
      position = positionFromTraveled(savedTraveled);
      direction = directionFromTraveled(savedTraveled);
      paused = true;
      return `Paused at ${Math.round(position)}. Hatched target zone: ${bandStart}–${bandEnd}, center notch ${config.center}.`;
    },
    resume(now: number): string | null {
      if (locked || mode !== 'timed' || !started || !paused) return null;
      paused = false;
      startedAt = now;
      lastZone = null;
      return `Resumed from ${Math.round(position)}.`;
    },
    setMode(nextMode: PrinterMode, now: number) {
      if (locked || mode === nextMode) return false;
      if (mode === 'timed' && started && !paused) {
        savedTraveled = traveledAt(now);
        position = positionFromTraveled(savedTraveled);
        direction = directionFromTraveled(savedTraveled);
        paused = true;
      }
      mode = nextMode;
      if (mode === 'untimed') {
        position = clamp(Math.round(position), 0, 100);
        savedTraveled = position;
        direction = 1;
      }
      lastZone = null;
      return true;
    },
    setPosition(nextPosition: number) {
      if (locked) return position;
      position = clamp(Math.round(nextPosition), 0, 100);
      savedTraveled = position;
      direction = 1;
      return position;
    },
    step(delta: number) {
      return this.setPosition(position + delta);
    },
    lock(now: number) {
      if (locked) return null;
      if (mode === 'timed' && started && !paused) {
        savedTraveled = traveledAt(now);
        position = positionFromTraveled(savedTraveled);
        direction = directionFromTraveled(savedTraveled);
      }
      locked = true;
      return { position, ...scorePrinterAlignment(position, config.center, config.bandWidth) };
    },
  };
}

export function launchMinigame(kind: MinigameKind, container: HTMLElement, onFinish: (quality: number) => void, seed = Date.now(), options: MinigameOptions = {}): () => void {
  const demanding = options.difficulty === 'demanding';
  const meta = demanding ? { ...META[kind], instructions: {
    inbox: 'Find the outstanding request, its actual owner and any handoff needed. Read the latest status: the subject line may describe an old problem. Five messages; the routing guide stays available.',
    report: 'Check denominators, combined progress, contracted cash and capacity. All source figures and assumptions are shown. Take as long as you need; four decisions, no speed bonus.',
    meeting: 'Use the stated deadline, capacity, authority and evidence to choose the strongest feasible plan. Sensible but incomplete plans earn partial credit. Three decisions; no speed bonus.',
    archive: 'Each record contains several themes. File by the decision it actually authorizes or records, using the guide below. Five documents; context alone does not determine the folder.',
    printer: PRINTER_COPY.demandingInstructions,
  }[kind] } : META[kind];
  if (!meta) throw new Error(`Unknown minigame: ${kind}`);
  const random = rngFor(seed + ['inbox', 'report', 'printer', 'meeting', 'archive'].indexOf(kind) * 1009);
  const rounds = createMinigameRounds(kind, seed, options);
  let alive = true;
  let submitted = false;
  let roundIndex = 0;
  const scores: number[] = [];
  let frame = 0;
  let listeners = new AbortController();
  const root = document.createElement('section');
  root.className = `mg-root mg-${kind}${demanding ? ' mg-demanding' : ''}`;
  root.setAttribute('aria-label', meta.title);
  root.innerHTML = `<header class="mg-header"><p class="mg-eyebrow">${escape(meta.label)}${demanding ? ' <span class="mg-challenge-label">DEMANDING</span>' : ''}</p><h2>${escape(meta.title)}</h2><p class="mg-instructions">${escape(meta.instructions)}</p></header><div class="mg-status"><span class="mg-round-label"></span><span class="mg-score-label"></span></div><div class="mg-progress" aria-hidden="true">${Array.from({ length: meta.rounds }, (_, i) => `<i data-progress="${i}"></i>`).join('')}</div>${kind === 'inbox' ? reference('Routing guide', demanding ? [['Reply', 'Answer an outstanding request that depends on your own work, records or availability. Read forwarded requests and the latest update.'], ['Delegate', 'Route outstanding work to the team with the authority to do it: Finance for payments, IT for technical access, HR for employment. Include context and deadlines; urgency does not change the owner.'], ['Archive', 'Use only when no action remains for you. A handoff counts as complete when its owner has accepted it and any follow-up has an owner too.']] : [['Reply', 'Your work, your availability, or a question only you can answer.'], ['Delegate', 'Finance handles invoices and payments; IT handles technical access; HR handles onboarding.'], ['Archive', 'Newsletters, resolved issues, and reference-only confirmations.']]) : kind === 'archive' ? reference('Filing guide', demanding ? [['Finance', 'The operative record authorizes, adjusts or records money: payment, credit, reimbursement or budget.'], ['People', 'The operative decision concerns an individual’s employment, leave, working arrangement, assessment or development.'], ['Projects', 'The operative decision concerns delivery, scope, acceptance or how work will be organized. Costs and names may be supporting context.']] : [['Finance', 'Invoices, receipts, reimbursements, budgets, and payments.'], ['People', 'Employment, onboarding, time off, and employee reviews.'], ['Projects', 'Briefs, deliverables, design feedback, and project decisions.']]) : ''}<div class="mg-stage"></div>`;
  container.replaceChildren(root);
  const stage = root.querySelector<HTMLElement>('.mg-stage')!;

  const cleanup = () => {
    if (!alive) return;
    alive = false;
    listeners.abort();
    cancelAnimationFrame(frame);
    root.remove();
  };
  const freshStage = () => {
    listeners.abort();
    listeners = new AbortController();
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const onClick = (element: HTMLElement, callback: () => void) => {
    element.addEventListener('click', () => { if (alive) callback(); }, { signal: listeners.signal });
  };
  const updateStatus = (complete = false) => {
    root.querySelector('.mg-round-label')!.textContent = complete ? 'Ready to submit' : `Round ${roundIndex + 1} of ${meta.rounds}`;
    root.querySelector('.mg-score-label')!.textContent = `Score ${Math.round(scores.reduce((sum, score) => sum + score, 0) * 100)} / ${meta.rounds * 100}`;
    root.querySelectorAll<HTMLElement>('[data-progress]').forEach((mark, i) => {
      mark.className = i < scores.length ? (scores[i] >= 0.75 ? 'mg-progress-done' : 'mg-progress-reviewed') : i === roundIndex && !complete ? 'mg-progress-current' : '';
    });
  };
  const renderResult = () => {
    if (!alive) return;
    freshStage();
    const quality = clamp(scores.reduce((sum, score) => sum + score, 0) / meta.rounds);
    const percent = Math.round(quality * 100);
    const rating = quality >= 0.9 ? 'Excellent work.' : quality >= 0.7 ? 'A solid result.' : quality >= 0.4 ? 'Room to improve.' : 'A learning experience.';
    const summary = quality >= 0.9 ? 'Careful decisions paid off. Your work is ready for the team.' : quality >= 0.7 ? 'You handled most of the important details. A few small checks would make it stronger.' : quality >= 0.4 ? 'Some details need attention. The review notes show what to look for next time.' : 'Use the review notes on your next attempt. Every task is a chance to get better.';
    updateStatus(true);
    stage.innerHTML = `<div class="mg-result"><p class="mg-eyebrow">WORK QUALITY</p><div class="mg-result-number">${percent}<span>%</span></div><h3 tabindex="-1">${escape(rating)}</h3><p>${escape(summary)}</p><div class="mg-result-breakdown" aria-label="Score by round">${scores.map((score, i) => `<div><span>Round ${i + 1}</span><strong>${Math.round(score * 100)}<small> / 100</small></strong></div>`).join('')}</div><button type="button" class="mg-primary mg-submit">Submit work <span aria-hidden="true">↗</span></button><p class="mg-result-note">Submitting applies this result to your workday.</p></div>`;
    stage.querySelector<HTMLElement>('h3')!.focus({ preventScroll: true });
    onClick(stage.querySelector<HTMLButtonElement>('.mg-submit')!, () => {
      if (submitted || scores.length !== meta.rounds) return;
      submitted = true;
      cleanup();
      onFinish(Math.round(quality * 10000) / 10000);
    });
  };

  const showFeedback = (score: number, message: string) => {
    const feedback = stage.querySelector<HTMLElement>('.mg-feedback')!;
    feedback.className = `mg-feedback ${score >= 0.75 ? 'mg-feedback-good' : 'mg-feedback-review'}`;
    feedback.innerHTML = `<div><strong>${score >= 0.95 ? 'Exactly right' : score >= 0.75 ? 'Nicely done' : score > 0 ? 'Review note' : 'A detail to remember'}<span>+${Math.round(score * 100)} points</span></strong><p>${escape(message)}</p></div><button type="button" class="mg-primary mg-next">${roundIndex + 1 < meta.rounds ? 'Next round' : 'Review results'} <span aria-hidden="true">→</span></button>`;
    onClick(feedback.querySelector<HTMLButtonElement>('.mg-next')!, () => {
      if (roundIndex + 1 < meta.rounds) { roundIndex++; renderRound(); } else renderResult();
    });
    updateStatus();
    feedback.querySelector<HTMLButtonElement>('.mg-next')!.focus({ preventScroll: true });
  };

  const renderChoices = () => {
    const round = rounds[roundIndex];
    stage.innerHTML = `<article class="mg-card"><p class="mg-card-tag">${escape(round.tag)}</p><h3 tabindex="-1">${escape(round.title)}</h3>${round.body}<p class="mg-question">${escape(round.question)}</p><div class="mg-options ${kind === 'meeting' ? 'mg-options-stacked' : ''}" role="group" aria-label="Answer choices">${round.options.map((choice, i) => `<button type="button" class="mg-choice" data-choice="${i}"><span class="mg-choice-letter" aria-hidden="true">${String.fromCharCode(65 + i)}</span><span class="mg-choice-text"><strong>${escape(choice.label)}</strong>${choice.detail ? `<small>${escape(choice.detail)}</small>` : ''}</span><span class="mg-choice-mark" aria-hidden="true"></span></button>`).join('')}</div></article><div class="mg-feedback" role="status" aria-live="polite" aria-atomic="true"></div>`;
    stage.querySelector<HTMLElement>('h3')!.focus({ preventScroll: true });
    let answered = false;
    stage.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((button, i) => {
      onClick(button, () => {
        if (answered) return;
        answered = true;
        const choice = round.options[i];
        scores.push(clamp(choice.score));
        stage.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((option, j) => {
          option.disabled = true;
          if (j === i) { option.classList.add('mg-choice-selected'); option.setAttribute('aria-label', `${round.options[j].label}, your answer, ${Math.round(choice.score * 100)} points`); }
          if (round.options[j].score === 1) { option.classList.add('mg-choice-correct'); option.querySelector('.mg-choice-mark')!.textContent = '✓'; option.setAttribute('aria-label', `${round.options[j].label}${j === i ? ', your answer' : ''}, best answer`); }
          else if (j === i) option.querySelector('.mg-choice-mark')!.textContent = choice.score ? '·' : '×';
        });
        showFeedback(choice.score, choice.feedback);
      });
    });
  };

  const prefersReducedMotion = (typeof document !== 'undefined' && document.documentElement?.dataset.reducedMotion === 'true')
    || (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let printerMode: PrinterMode = prefersReducedMotion ? 'untimed' : 'timed';

  const renderPrinter = () => {
    const config = createPrinterRoundConfig(roundIndex, random, demanding);
    const { axis, center, bandWidth, bandStart, bandEnd, phase } = config;
    const speed = (0.041 + roundIndex * 0.006) * (prefersReducedMotion ? 0.6 : 1);
    const controller = createPrinterCalibrationController({ center, bandWidth, phase, speed, initialMode: printerMode });
    const sliderId = `mg-printer-slider-${roundIndex}`;
    const initialState = controller.getState();
    stage.innerHTML = `<article class="mg-card"><p class="mg-card-tag">ALIGNMENT ${roundIndex + 1} / 3</p><h3 tabindex="-1">${escape(axis)}</h3><p class="mg-context">${escape(PRINTER_COPY.context)}</p><div class="mg-print-preview" aria-hidden="true"><div class="mg-print-sheet"><span>OFFICE HOURS</span><i></i><i></i><div class="mg-print-swatches"><b></b><b></b><b></b></div></div><div class="mg-calibration-stamp">${String(roundIndex + 1).padStart(2, '0')}<small>ALIGN</small></div></div><div class="mg-calibration-toolbar"><button type="button" class="mg-control-btn mg-mode-toggle" aria-pressed="${initialState.mode === 'untimed' ? 'true' : 'false'}"><span class="mg-toggle-check" aria-hidden="true">${initialState.mode === 'untimed' ? '✓' : ''}</span>Untimed slider mode</button><button type="button" class="mg-control-btn mg-pause-btn"${initialState.mode === 'untimed' ? ' hidden' : ''} disabled>Pause scan</button></div><div class="mg-readout" aria-live="off"><span>Marker: <strong class="mg-readout-pos">${Math.round(initialState.position)}</strong></span><span>Target zone: <strong>${bandStart}–${bandEnd}</strong></span><span>Center notch: <strong>${center}</strong></span></div><div class="mg-calibration"><div class="mg-calibration-track" role="img" aria-label="Calibration track from 0 to 100. Hatched target zone is ${bandStart} to ${bandEnd} with target center notch at ${center}."><div class="mg-target-band" style="left:${bandStart}%;width:${bandWidth}%"></div><div class="mg-target-center" style="left:${center}%"></div><div class="mg-marker" style="left:${initialState.position}%"></div></div><div class="mg-track-labels"><span>0</span><span>Hatched zone: ${bandStart}–${bandEnd} · Notch: ${center}</span><span>100</span></div></div><div class="mg-slider-controls"${initialState.mode === 'untimed' ? '' : ' hidden'}><label class="mg-slider-label" for="${sliderId}">Marker position (0 to 100)</label><div class="mg-slider-row"><button type="button" class="mg-step-btn mg-step-down" aria-label="Move marker left by 1">−1</button><input type="range" id="${sliderId}" class="mg-slider" min="0" max="100" step="1" value="${Math.round(initialState.position)}" aria-valuetext="${escape(formatPrinterValueText(initialState.position, center, bandStart, bandEnd))}"><button type="button" class="mg-step-btn mg-step-up" aria-label="Move marker right by 1">+1</button></div></div><button type="button" class="mg-primary mg-lock">${initialState.mode === 'untimed' ? 'Lock alignment <span aria-hidden="true">↓</span>' : 'Begin alignment <span aria-hidden="true">→</span>'}</button><p class="mg-keyboard-hint">${initialState.mode === 'untimed' ? 'Use the slider, arrow keys, or −1 / +1 buttons, then lock alignment.' : 'Click, tap, or use Enter / Space. Use Pause scan or switch to untimed slider mode anytime.'}</p><p class="mg-scan-status" role="status" aria-live="polite">${initialState.mode === 'untimed' ? escape(PRINTER_COPY.untimedReadyStatus) : 'Ready when you are.'}</p></article><div class="mg-feedback" role="status" aria-live="polite" aria-atomic="true"></div>`;
    stage.querySelector<HTMLElement>('h3')!.focus({ preventScroll: true });
    const marker = stage.querySelector<HTMLElement>('.mg-marker')!;
    const lockButton = stage.querySelector<HTMLButtonElement>('.mg-lock')!;
    const modeToggle = stage.querySelector<HTMLButtonElement>('.mg-mode-toggle')!;
    const pauseButton = stage.querySelector<HTMLButtonElement>('.mg-pause-btn')!;
    const sliderControls = stage.querySelector<HTMLElement>('.mg-slider-controls')!;
    const slider = stage.querySelector<HTMLInputElement>('.mg-slider')!;
    const stepDown = stage.querySelector<HTMLButtonElement>('.mg-step-down')!;
    const stepUp = stage.querySelector<HTMLButtonElement>('.mg-step-up')!;
    const readoutPos = stage.querySelector<HTMLElement>('.mg-readout-pos')!;
    const keyboardHint = stage.querySelector<HTMLElement>('.mg-keyboard-hint')!;
    const status = stage.querySelector<HTMLElement>('.mg-scan-status')!;

    const syncVisuals = () => {
      const state = controller.getState();
      const rounded = Math.round(state.position);
      marker.style.left = `${state.position}%`;
      readoutPos.textContent = String(rounded);
      slider.value = String(rounded);
      slider.setAttribute('aria-valuetext', formatPrinterValueText(state.position, center, bandStart, bandEnd));
    };

    const syncControls = () => {
      const state = controller.getState();
      const isUntimed = state.mode === 'untimed';
      modeToggle.setAttribute('aria-pressed', isUntimed ? 'true' : 'false');
      modeToggle.innerHTML = `<span class="mg-toggle-check" aria-hidden="true">${isUntimed ? '✓' : ''}</span>Untimed slider mode`;
      sliderControls.hidden = !isUntimed;
      pauseButton.hidden = isUntimed;
      pauseButton.disabled = state.locked || isUntimed || !state.started;
      pauseButton.textContent = state.paused ? 'Resume scan' : 'Pause scan';
      modeToggle.disabled = state.locked;
      slider.disabled = state.locked;
      stepDown.disabled = state.locked;
      stepUp.disabled = state.locked;
      lockButton.disabled = state.locked;
      if (state.locked) {
        lockButton.textContent = 'Alignment locked';
      } else if (isUntimed || state.started) {
        lockButton.innerHTML = 'Lock alignment <span aria-hidden="true">↓</span>';
      } else {
        lockButton.innerHTML = 'Begin alignment <span aria-hidden="true">→</span>';
      }
      keyboardHint.textContent = isUntimed
        ? 'Use the slider, arrow keys, or −1 / +1 buttons, then lock alignment.'
        : 'Click, tap, or use Enter / Space. Use Pause scan or switch to untimed slider mode anytime.';
    };

    const stopAnimation = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const animate = (now: number) => {
      const state = controller.getState();
      if (!alive || state.locked || state.mode !== 'timed' || !state.started || state.paused) {
        frame = 0;
        return;
      }
      const { zoneAnnouncement } = controller.tick(now);
      syncVisuals();
      if (zoneAnnouncement) status.textContent = zoneAnnouncement;
      frame = requestAnimationFrame(animate);
    };

    onClick(modeToggle, () => {
      const state = controller.getState();
      if (state.locked) return;
      stopAnimation();
      const nextMode: PrinterMode = state.mode === 'untimed' ? 'timed' : 'untimed';
      controller.setMode(nextMode, performance.now());
      printerMode = nextMode;
      syncVisuals();
      syncControls();
      const updated = controller.getState();
      status.textContent = nextMode === 'untimed'
        ? `Untimed slider mode at ${Math.round(updated.position)}. Hatched target zone: ${bandStart}–${bandEnd}, center notch ${center}.`
        : updated.started
          ? `Timed scan mode paused at ${Math.round(updated.position)}. Choose Resume scan or Lock alignment.`
          : `Timed scan mode ready at ${Math.round(updated.position)}.`;
    });

    onClick(pauseButton, () => {
      const state = controller.getState();
      if (state.locked || state.mode !== 'timed' || !state.started) return;
      if (!state.paused) {
        stopAnimation();
        const message = controller.pause(performance.now());
        syncVisuals();
        syncControls();
        if (message) status.textContent = message;
      } else {
        const message = controller.resume(performance.now());
        syncControls();
        if (message) status.textContent = message;
        frame = requestAnimationFrame(animate);
      }
    });

    const handleUntimedChange = (nextPosition: number) => {
      const state = controller.getState();
      if (state.locked || state.mode !== 'untimed') return;
      controller.setPosition(nextPosition);
      syncVisuals();
      const rounded = Math.round(controller.getState().position);
      const zone = getPrinterZone(rounded, bandStart, bandEnd, 1);
      status.textContent = `Marker at ${rounded}. ${zone === 'inside' ? 'Inside target zone' : rounded < bandStart ? 'Left of target zone' : 'Right of target zone'}.`;
    };

    slider.addEventListener('input', () => {
      if (alive) handleUntimedChange(Number(slider.value));
    }, { signal: listeners.signal });
    onClick(stepDown, () => handleUntimedChange(controller.getState().position - 1));
    onClick(stepUp, () => handleUntimedChange(controller.getState().position + 1));

    onClick(lockButton, () => {
      const state = controller.getState();
      if (state.locked) return;
      if (state.mode === 'timed' && !state.started) {
        controller.start(performance.now());
        syncControls();
        status.textContent = PRINTER_COPY.scanningStatus;
        frame = requestAnimationFrame(animate);
        return;
      }
      stopAnimation();
      const lockedResult = controller.lock(performance.now());
      if (!lockedResult) return;
      syncVisuals();
      marker.classList.add('mg-marker-locked');
      syncControls();
      const { position, distance, score, inBand } = lockedResult;
      scores.push(score);
      status.textContent = `Marker locked at ${Math.round(position)}. Target center notch: ${center}.`;
      showFeedback(score, inBand ? PRINTER_COPY.insideFeedback(distance, score) : PRINTER_COPY.outsideFeedback(distance));
    });
  };

  const renderRound = () => {
    if (!alive) return;
    freshStage();
    updateStatus();
    if (kind === 'printer') renderPrinter(); else renderChoices();
  };
  renderRound();
  return cleanup;
}
