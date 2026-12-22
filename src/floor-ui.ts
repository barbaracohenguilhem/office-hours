import type { FloorEngine } from './floor-engine';
import { FLOOR_DEFINITIONS } from './floor-engine';
import type { ActionResult } from './simulation';

const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function renderFloorBoard(
  host: HTMLElement,
  engine: FloorEngine,
  options: { onGo: () => void; onResult: (r: ActionResult) => void; onRefresh: () => void },
) {
  const s = engine.getSnapshot(),
    a = s.active;
  let mode: 'carry' | 'extend' = a?.step === 2 ? 'extend' : 'carry';
  host.classList.add('floor-board');
  host.innerHTML = `<div class="floor-overview"><div><span class="floor-eyebrow">${esc(s.tierTitle)}</span><h3>Make this place work.</h3><p>Carry the parts. Get your hands on the problem. Leave the office better than you found it.</p></div><div class="floor-health"><strong>${s.serviceHealth}<small>%</small></strong><span>Office reliability</span><meter min="25" max="100" value="${s.serviceHealth}" aria-label="Office reliability"></meter></div></div>
 <div class="floor-totals"><span><strong>${s.successes}</strong> restored</span><span><strong>${s.servicePoints}</strong> service points</span><span><strong>${Math.round(s.workPenalty * 100)}%</strong> work quality penalty</span></div>
 ${
   a
     ? `<section class="floor-case"><div class="floor-case-head"><span class="floor-eyebrow">${esc(a.speaker)} needs a hand</span><strong>${a.remaining} min left</strong></div><h3>${esc(a.title)}</h3><p>${esc(a.body)}</p><ol class="floor-route">${FLOOR_DEFINITIONS.find(
         (d) => d.id === a.scenario,
       )!
         .steps.map(
           (step, i) =>
             `<li class="${i < a.step ? 'complete' : i === a.step ? 'current' : ''}"><span>${i < a.step ? '✓' : i + 1}</span><strong>${esc(step)}</strong></li>`,
         )
         .join(
           '',
         )}</ol>${a.assistant ? `<p class="floor-help-note">${esc(a.assistant.name)} is helping · ${a.assistant.remaining} game minutes until the handover. Their other assignments are reserved.</p>` : ''}<button class="primary" id="floor-go">${a.step === 0 ? 'Find the parts' : a.step === 1 ? 'Carry it over' : 'Go to the workbench'} <span aria-hidden="true">→</span></button><p class="floor-footnote">Collection and delivery take 4 minutes each. Calibration takes 7. Keep 65% quality to restore service. Menus and the workbench pause the clock.</p></section>`
     : `<section class="floor-clear"><span class="floor-eyebrow">A moment of order</span><h3>The floor is running.</h3><p>${s.nextIncidentIn !== null ? `The next check is in about ${s.nextIncidentIn} game minutes. Your assignments and coworkers still need you.` : 'No more incident checks this shift. Your normal tasks, projects and conversations are still available.'}</p></section>`
 }
 <section class="floor-progression"><div class="floor-section-title"><h3>A workspace that grows.</h3><span>${s.tier}/3</span></div><div class="floor-tier-track">${['Your first tools', 'A better desk', 'Room to lead'].map((t, i) => `<span class="${s.tier > i ? 'earned' : ''}"><i>${i + 1}</i>${t}</span>`).join('')}</div><p>${s.nextTier ? `Next: ${esc(s.nextTier.title)}. Restore ${s.nextTier.successes} incidents in total or reach ${s.nextTier.xp} career XP. Your desk and project display change as you progress.` : 'You have built a floor worth leading. The workspace reflects your progress.'}</p></section>
 <section><div class="floor-section-title"><h3>Fix the cause.</h3><span>Permanent improvements</span></div><div class="floor-upgrades">${s.upgrades.map((u) => `<article><span class="floor-upgrade-mark" aria-hidden="true">${u.id === 'print-care' ? '◫' : u.id === 'safe-backup' ? '▦' : '⊞'}</span><h4>${esc(u.title)}</h4><p>${esc(u.detail)}</p><button data-floor-upgrade="${u.id}" ${u.available ? '' : 'disabled'}>${u.owned ? 'Installed' : 'Install · 2 points'}</button>${u.reason ? `<small>${esc(u.reason)}</small>` : ''}</article>`).join('')}</div></section>
 ${a ? `<section class="floor-team"><div class="floor-section-title"><h3>You have a team.</h3><span>Trust changes what is possible</span></div><p>Someone with 40 trust can help. At 60 trust, a free colleague may volunteer after seeing you help the floor.</p><div class="floor-help-modes" role="group" aria-label="Kind of help">${a.step < 2 ? '<button data-floor-mode="carry" aria-pressed="true">Handle the next handover</button>' : ''}<button data-floor-mode="extend" aria-pressed="${a.step === 2}">Buy 35 more minutes</button></div><div class="floor-helper-list">${s.helpers.map((p) => `<article><div><strong>${esc(p.name)}</strong><small>${p.trust} trust · ${p.minutes} min to help</small>${p.reason ? `<small>${esc(p.reason)}</small>` : ''}</div><div><button data-floor-help="${p.npcId}" data-payment="budget" ${p.available && p.budgetAvailable ? '' : 'disabled'}>Team budget · $8</button><button data-floor-help="${p.npcId}" data-payment="favor" ${p.available ? '' : 'disabled'}>Ask a favor</button></div></article>`).join('')}</div><p class="floor-footnote">A favor costs 3 closeness and 1 trust. One request per incident. Helping colleagues cannot take another assignment at the same time.</p></section>` : ''}
 ${
   s.notices.length
     ? `<section class="floor-history"><div class="floor-section-title"><h3>The floor remembers.</h3><span>Latest changes</span></div>${s.notices
         .slice(-5)
         .reverse()
         .map(
           (n) =>
             `<article><span>DAY ${n.day}</span><div><strong>${esc(n.title)}</strong><p>${esc(n.body)}</p></div></article>`,
         )
         .join('')}</section>`
     : ''
 }`;
  host.querySelector<HTMLButtonElement>('#floor-go')?.addEventListener('click', options.onGo);
  host.querySelectorAll<HTMLButtonElement>('[data-floor-upgrade]').forEach((b) => {
    b.onclick = () => {
      const r = engine.act({
        type: 'upgrade',
        id: b.dataset.floorUpgrade as 'print-care' | 'safe-backup' | 'utility-kit',
      });
      options.onResult(r);
      options.onRefresh();
    };
  });
  host.querySelectorAll<HTMLButtonElement>('[data-floor-mode]').forEach((b) => {
    b.onclick = () => {
      mode = b.dataset.floorMode as typeof mode;
      host.querySelectorAll('[data-floor-mode]').forEach((x) => {
        x.setAttribute('aria-pressed', String(x === b));
      });
    };
  });
  host.querySelectorAll<HTMLButtonElement>('[data-floor-help]').forEach((b) => {
    b.onclick = () => {
      if (!a) return;
      const r = engine.act({
        type: 'help',
        eventId: a.id,
        npcId: b.dataset.floorHelp as 'maya' | 'theo' | 'jules' | 'leon',
        mode,
        payment: b.dataset.payment as 'budget' | 'favor',
      });
      options.onResult(r);
      options.onRefresh();
    };
  });
}
