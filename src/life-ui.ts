import type { Department, OfficeAction, OfficeBridge } from './office-contract';
import type { ActionResult } from './simulation';
import { reactionWhy } from './world-reactions';

const esc = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
type Result = (r: ActionResult) => void;

export function renderCoworkers(
  host: HTMLElement,
  life: OfficeBridge,
  onMeet: (id: string, topic?: string) => void,
) {
  const snap = life.getSnapshot();
  host.innerHTML = `<p class="modal-intro">People have their own deadlines, routines and ambitions. What you do together becomes part of your history.</p><div class="living-people">${snap.coworkers
    .map(
      (p) =>
        `<article class="living-person"><div class="living-person-top"><span class="person-avatar" style="background:${esc(p.color)}">${esc(p.name[0])}</span><div><h3>${esc(p.name)}</h3><p>${esc(p.role)}</p></div><span class="mood-pill">${esc(p.mood)}</span></div><p>${esc(p.personality)}</p>${p.reaction ? `<aside class="remembered-greeting"><p>${esc(p.reaction.line)}</p><small>About: ${esc(p.reaction.cause)} · Day ${p.reaction.day}</small><details><summary>Why the greeting changed</summary><p>${esc(reactionWhy(p.reaction))}</p></details></aside>` : ''}<p class="ambition"><strong>Working toward</strong> ${esc(p.ambition)}</p><div class="person-status"><span>${esc(p.activity)}</span><span>${esc(p.station.replaceAll('-', ' '))}</span></div><div class="social-metrics"><span>Connection <b>${Math.round(p.relationship)}</b></span><span>Trust <b>${Math.round(p.trust)}</b></span><span>Rivalry <b>${Math.round(p.rivalry)}</b></span></div>${
          p.memories.length
            ? `<details class="memory-details"><summary>What ${esc(p.name)} remembers</summary>${p.memories
                .slice(-4)
                .map((m) => `<p>${esc(m)}</p>`)
                .join('')}</details>`
            : '<p class="small-note">Your shared history starts with a conversation.</p>'
        }<div class="person-actions"><button class="secondary" data-meet="${p.id}">Find ${esc(p.name)}</button><button class="text-btn" data-profile="${p.id}">Talk about work</button></div></article>`,
    )
    .join('')}</div>`;
  host.querySelectorAll<HTMLButtonElement>('[data-meet]').forEach((b) => {
    b.onclick = () => onMeet(b.dataset.meet!);
  });
  host.querySelectorAll<HTMLButtonElement>('[data-profile]').forEach((b) => {
    b.onclick = () => renderPersonTopics(host, life, b.dataset.profile!, onMeet);
  });
}

function renderPersonTopics(
  host: HTMLElement,
  life: OfficeBridge,
  id: string,
  onMeet: (id: string, topic?: string) => void,
) {
  const p = life.getSnapshot().coworkers.find((p) => p.id === id);
  if (!p) return;
  const choices = [
    ['help', 'Offer practical help', 'Share the load. Support takes time and affects trust.'],
    ['credit', 'Give them credit', 'Make someone’s contribution visible to the team.'],
    ['coffee', 'Invite them for coffee', 'Step away from work together and reconnect.'],
    [
      'boundary',
      'Set a clear boundary',
      'Protect your time without pretending you have unlimited capacity.',
    ],
  ];
  host.innerHTML = `<button class="text-btn" id="back-to-coworkers">← Everyone at Meridian</button><div class="profile-intro"><span class="person-avatar large" style="background:${esc(p.color)}">${esc(p.name[0])}</span><div><h3>${esc(p.name)}</h3><p>${esc(p.mood)} · ${esc(p.activity)}</p></div></div><p class="modal-intro">${esc(p.personality)} Your conversation happens where ${esc(p.name)} is spending this part of the day.</p><div class="action-list">${choices.map(([topic, title, detail]) => `<button class="action-card" data-topic="${topic}"><span><strong>${title}</strong><small>${detail}</small></span><span aria-hidden="true">→</span></button>`).join('')}</div>`;
  host.querySelector<HTMLButtonElement>('#back-to-coworkers')!.onclick = () =>
    renderCoworkers(host, life, onMeet);
  host.querySelectorAll<HTMLButtonElement>('[data-topic]').forEach((b) => {
    b.onclick = () => onMeet(id, b.dataset.topic);
  });
}

export function renderDepartments(
  host: HTMLElement,
  life: OfficeBridge,
  onTravel: (d: Department) => void,
  onStations: () => void,
) {
  const s = life.getSnapshot();
  const places: [Department, string, string, string][] = [
    [
      'studio',
      'Meridian Studio',
      'Design, people and your daily work. Your desk, Morgan’s office and the meeting room.',
      '01',
    ],
    [
      'operations',
      'Operations',
      'The other side of every promise. Review delivery packets, find missing files and work through client situations.',
      '02',
    ],
    [
      'terrace',
      'The roof garden',
      'Room to think. Fresh air, coffee and a quieter view of the city.',
      '03',
    ],
  ];
  host.innerHTML = `<p class="modal-intro">A different floor changes your perspective. Trips take a little time; the rest of your day continues when you arrive.</p><div class="department-list">${places.map(([id, title, detail, n]) => `<button class="department-card ${s.department === id ? 'current' : ''}" data-department="${id}"><span class="department-number">${n}</span><span><strong>${title}</strong><small>${detail}</small><em>${s.department === id ? 'You are here' : 'Take the elevator →'}</em></span></button>`).join('')}</div><button class="secondary full" id="current-stations">Explore this floor</button>`;
  host.querySelectorAll<HTMLButtonElement>('[data-department]').forEach((b) => {
    b.onclick = () => onTravel(b.dataset.department as Department);
  });
  host.querySelector<HTMLButtonElement>('#current-stations')!.onclick = onStations;
}

export function renderCustomization(
  host: HTMLElement,
  life: OfficeBridge,
  onResult: Result,
  onPreview: () => void,
) {
  const draw = () => {
    const s = life.getSnapshot();
    host.innerHTML = `<p class="modal-intro">Make a space that feels like you. Rearranging and styling are free. Furniture upgrades are in the catalogue.</p><div class="room-preview ${s.room.palette} ${s.room.layout}" role="img" aria-label="Room arrangement preview"><span class="room-bed"></span><span class="room-sofa"></span><span class="room-rug"></span><span class="room-table"></span><span class="room-window"></span></div><div class="decor-section"><h3>Your apartment layout</h3><div class="preset-options">${(
      [
        ['classic', 'A familiar rhythm', 'Classic layout'],
        ['window', 'Chase the light', 'Bed by the window'],
        ['social', 'Room for company', 'A more open sitting area'],
      ] as const
    )
      .map(
        ([id, title, detail]) =>
          `<button class="preset ${s.room.layout === id ? 'selected' : ''}" aria-pressed="${s.room.layout === id}" data-layout="${id}"><strong>${title}</strong><small>${detail}</small></button>`,
      )
      .join(
        '',
      )}</div></div><div class="decor-section"><h3>A little color</h3><div class="palette-options">${(['sage', 'clay', 'ink'] as const).map((id) => `<button class="palette ${id} ${s.room.palette === id ? 'selected' : ''}" aria-pressed="${s.room.palette === id}" data-palette="${id}"><i></i>${id[0].toUpperCase() + id.slice(1)}</button>`).join('')}</div></div><div class="decor-section"><h3>Your desk, your way</h3><div class="preset-options">${(['minimal', 'creative', 'focused'] as const).map((id) => `<button class="preset ${s.room.desk === id ? 'selected' : ''}" aria-pressed="${s.room.desk === id}" data-desk="${id}"><strong>${id[0].toUpperCase() + id.slice(1)}</strong><small>${id === 'minimal' ? 'A clean surface' : id === 'creative' ? 'Sketches and bright details' : 'A focused workstation'}</small></button>`).join('')}</div></div><button class="primary full" id="enjoy-redesign">See it in your space</button>`;
    for (const key of ['layout', 'palette', 'desk'] as const)
      host.querySelectorAll<HTMLButtonElement>(`[data-${key}]`).forEach((b) => {
        b.onclick = () => {
          const r = life.act({ type: 'decorate', [key]: b.dataset[key] } as OfficeAction);
          onResult(r);
          if (host.isConnected) draw();
        };
      });
    host.querySelector<HTMLButtonElement>('#enjoy-redesign')!.onclick = onPreview;
  };
  draw();
}
