import { srOnly } from './a11y-ui';
import type { WorkbenchDifficulty, WorkbenchKind } from './floor-workbench-model';
import {
  circuitErrors,
  makeCircuit,
  makeSequence,
  makeSignal,
  readSignal,
  sequenceErrors,
  signalAligned,
  signalPrecision,
  workbenchQuality,
} from './floor-workbench-model';
import './floor-workbench.css';

export interface FloorWorkbenchOptions {
  kind: WorkbenchKind;
  seed: number;
  difficulty: WorkbenchDifficulty;
  title: string;
  onComplete: (quality: number) => void;
  onCancel: () => void;
}
const escapeHtml = (value: unknown) =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!,
  );
const icon = (kind: string) =>
  kind === 'up' ? '↑' : kind === 'down' ? '↓' : kind === 'drag' ? '⠿' : '×';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Mount on a full-screen pointer-events:none layer. The returned cleanup is idempotent. */
export function mountFloorWorkbench(
  container: HTMLElement,
  options: FloorWorkbenchOptions,
): () => void {
  const root = document.createElement('section');
  root.className = `floor-workbench fw-${options.kind}`;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', options.title);
  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const abort = new AbortController();
  const circuit = makeCircuit(options.seed, options.difficulty);
  const sequence = makeSequence(options.seed, options.difficulty);
  const signal = makeSignal(options.seed, options.difficulty);
  const order = sequence.cards.map((card) => card.id);
  const connections: Record<string, string> = {};
  let selectedPlug: string | null = null;
  const values = [...signal.initial];
  let mistakes = 0;
  let completed = false;
  let disposed = false;
  let dragId: string | null = null;
  let dragMoved = false;
  let dragStartY = 0;
  let lastDragIndex = -1;
  let status = '';
  let statusKind = 'hint';
  let resize: ResizeObserver | undefined;
  const labels = {
    circuit: 'PATCH BAY / CONFERENCE AV',
    sequence: 'PRINT ROOM / PRESENTATION',
    signal: 'SIGNAL DESK / CALIBRATION',
  };
  const instructions = {
    circuit:
      'Select a feed, then a port. Match both its protocol and frequency range. Two ports should stay empty.',
    sequence:
      'Reassemble the printed deck using the production notes. Drag the grip or use the arrow buttons.',
    signal:
      'Tune all three controls until every reading sits inside its target band. Each control also affects another reading.',
  };

  function feedback(message: string, kind = 'hint') {
    status = message;
    statusKind = kind;
    const node = root.querySelector<HTMLElement>('.fw-status');
    if (node) {
      node.textContent = status;
      node.dataset.kind = statusKind;
    }
    const quality = root.querySelector<HTMLElement>('.fw-quality');
    if (quality)
      quality.textContent = mistakes
        ? `${mistakes} failed check${mistakes === 1 ? '' : 's'} · quality stays ≥65%`
        : 'No failed checks';
  }
  function circuitMarkup() {
    const rows = circuit.ports.length;
    return `<div class="fw-circuit-head"><span>LIVE FEEDS</span><span>PATCH PORTS</span></div><div class="fw-patchbay" style="--fw-rows:${rows}"><svg class="fw-wires" aria-hidden="true"></svg><div class="fw-feeds">${circuit.plugs.map((plug, index) => `<button type="button" class="fw-feed${selectedPlug === plug.id ? ' selected' : ''}${connections[plug.id] ? ' connected' : ''}" data-plug="${plug.id}" data-wire="${index}" aria-pressed="${selectedPlug === plug.id}" aria-label="${escapeHtml(`${plug.name}, ${plug.channel}, ${plug.frequency} kilohertz. ${connections[plug.id] ? 'Connected. Select to change.' : 'Not connected.'}`)}"><b>${escapeHtml(plug.name)}</b><span>${plug.channel} · ${plug.frequency} kHz</span><i aria-hidden="true"></i></button>`).join('')}</div><div class="fw-ports">${circuit.ports.map((port) => `<button type="button" class="fw-port${Object.values(connections).includes(port.id) ? ' connected' : ''}" data-port="${port.id}" aria-label="${escapeHtml(`${port.label}, ${port.channel}, accepts ${port.min} to ${port.max} kilohertz`)}"><i aria-hidden="true"></i><b>${port.label} <em>${port.channel}</em></b><span>${port.min}–${port.max} kHz</span></button>`).join('')}</div></div><p class="fw-small">Cables may cross. A port carries one feed. Select a connected feed to move its cable.</p>`;
  }
  function slideArt(kind: number) {
    const bars = [32, 58, 47, 76, 92]
      .map(
        (height, index) =>
          `<i style="height:${((height + kind * 9) % 65) + 20}%;--bar:${index}"></i>`,
      )
      .join('');
    return `<span class="fw-slide-art" aria-hidden="true">${bars}</span>`;
  }
  function sequenceMarkup() {
    return `<div class="fw-deck-layout"><aside class="fw-production-notes"><strong>Production notes</strong><ul>${sequence.clues.map((clue) => `<li>${escapeHtml(clue)}</li>`).join('')}</ul></aside><ol class="fw-deck" aria-label="Presentation order">${order
      .map((id, index) => {
        const card = sequence.cards.find((item) => item.id === id)!;
        return `<li class="fw-slide" data-card="${id}"><span class="fw-slide-position">${srOnly(`Position ${index + 1}`)}<span aria-hidden="true">${String(index + 1).padStart(2, '0')}</span></span><button type="button" class="fw-grip" data-drag="${id}" aria-label="Move ${escapeHtml(card.title)}. Use arrow up and arrow down to reorder." title="Drag, or use arrow keys">${icon('drag')}</button>${slideArt(card.art)}<span class="fw-slide-copy"><b>${escapeHtml(card.title)}</b><span>${escapeHtml(card.detail)}</span></span><span class="fw-slide-moves"><button type="button" data-move="up" data-id="${id}" aria-label="Move ${escapeHtml(card.title)} earlier" ${index === 0 ? 'disabled' : ''}>${icon('up')}</button><button type="button" data-move="down" data-id="${id}" aria-label="Move ${escapeHtml(card.title)} later" ${index === order.length - 1 ? 'disabled' : ''}>${icon('down')}</button></span></li>`;
      })
      .join('')}</ol></div>`;
  }
  function signalMarkup() {
    const names = ['Gain', 'Phase', 'Offset'];
    const links = [
      'Luminance +1 · focus −0.2',
      'Focus +1 · sync +0.2',
      'Sync +1 · luminance +0.25',
    ];
    return `<div class="fw-signal-layout"><div class="fw-instrument"><div class="fw-instrument-label"><span>MERIDIAN / SIGNAL MONITOR</span><span class="fw-lock-count">0 / 3 LOCKED</span></div><svg class="fw-waveform" viewBox="0 0 500 85" role="img" aria-label="Live signal waveform"><path class="fw-wave-grid" d="M0 21H500M0 42H500M0 63H500M100 0V85M200 0V85M300 0V85M400 0V85"/><path class="fw-wave"/></svg><div class="fw-readings">${['Luminance', 'Focus lock', 'Sync phase'].map((name, index) => `<div class="fw-reading" data-reading="${index}"><div><b>${name}</b><strong class="fw-reading-value"></strong></div><div class="fw-meter"><i class="fw-target" style="left:${clamp(((signal.targets[index] - signal.tolerance + 20) / 145) * 100, 0, 100)}%;width:${((signal.tolerance * 2) / 145) * 100}%"></i><i class="fw-needle"></i></div><span>Target ${(signal.targets[index] - signal.tolerance).toFixed(1)}–${(signal.targets[index] + signal.tolerance).toFixed(1)} <em class="fw-reading-state"></em></span></div>`).join('')}</div></div><div class="fw-dials">${names.map((name, index) => `<div class="fw-dial"><div class="fw-dial-head"><label for="fw-control-${index}">${name}</label><output for="fw-control-${index}" data-value="${index}">${values[index]}</output></div><div class="fw-slider-row"><button type="button" data-adjust="${index}" data-delta="-1" aria-label="Decrease ${name}">−</button><input type="range" id="fw-control-${index}" data-slider="${index}" min="0" max="100" step="1" value="${values[index]}" aria-label="${name}"/><button type="button" data-adjust="${index}" data-delta="1" aria-label="Increase ${name}">+</button></div><span>${links[index]}</span></div>`).join('')}</div></div>`;
  }
  function render() {
    const scrollTop = root.querySelector('.fw-body')?.scrollTop ?? 0;
    resize?.disconnect();
    root.innerHTML = `<header class="fw-header"><div><span class="fw-kicker">${labels[options.kind]}</span><h2>${escapeHtml(options.title)}</h2></div><button type="button" class="fw-close" data-action="cancel" aria-label="Put the task down">${icon('close')}</button></header><div class="fw-body"><p class="fw-instructions">${instructions[options.kind]}</p><div class="fw-puzzle">${options.kind === 'circuit' ? circuitMarkup() : options.kind === 'sequence' ? sequenceMarkup() : signalMarkup()}</div></div><footer class="fw-footer"><div class="fw-feedback"><p class="fw-status" role="status" aria-live="polite" data-kind="${statusKind}">${escapeHtml(status || (options.kind === 'circuit' ? 'Start with any loose feed on the left.' : options.kind === 'sequence' ? 'The printer mixed up the pages. Nothing is missing.' : 'Green means within range. Aim near each band’s center for the finest result.'))}</p><span class="fw-quality">${mistakes ? `${mistakes} failed check${mistakes === 1 ? '' : 's'} · quality stays ≥65%` : 'No failed checks'}</span></div><button type="button" class="fw-submit" data-action="submit">${options.kind === 'circuit' ? 'Test the circuit' : options.kind === 'sequence' ? 'Proof the deck' : 'Commit calibration'}<span aria-hidden="true">↗</span></button></footer>`;
    root.querySelector('.fw-body')!.scrollTop = scrollTop;
    if (options.kind === 'circuit') {
      paintWires();
      if (typeof ResizeObserver !== 'undefined') {
        resize = new ResizeObserver(paintWires);
        resize.observe(root.querySelector('.fw-patchbay')!);
      }
    }
    if (options.kind === 'signal') updateSignal();
  }
  function paintWires() {
    if (disposed) return;
    const bay = root.querySelector<HTMLElement>('.fw-patchbay');
    const svg = root.querySelector<SVGSVGElement>('.fw-wires');
    if (!bay || !svg) return;
    const rect = bay.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    svg.innerHTML = Object.entries(connections)
      .map(([plugId, portId]) => {
        const plug = bay
          .querySelector<HTMLElement>(`[data-plug="${plugId}"]`)
          ?.getBoundingClientRect();
        const port = bay
          .querySelector<HTMLElement>(`[data-port="${portId}"]`)
          ?.getBoundingClientRect();
        if (!plug || !port) return '';
        const x1 = plug.right - rect.left - 5,
          y1 = plug.top - rect.top + plug.height / 2;
        const x2 = port.left - rect.left + 5,
          y2 = port.top - rect.top + port.height / 2;
        const color = ['#dd885c', '#84a5a0', '#d6b869', '#b596be', '#9ba967'][
          circuit.plugs.findIndex((plug) => plug.id === plugId)
        ];
        return `<path d="M${x1} ${y1} C${x1 + 30} ${y1},${x2 - 30} ${y2},${x2} ${y2}" stroke="${color}"/><circle cx="${x1}" cy="${y1}" r="4" fill="${color}"/><circle cx="${x2}" cy="${y2}" r="4" fill="${color}"/>`;
      })
      .join('');
  }
  function updateSignal() {
    const readings = readSignal(values);
    let locks = 0;
    readings.forEach((value, index) => {
      const row = root.querySelector<HTMLElement>(`[data-reading="${index}"]`)!;
      const locked = Math.abs(value - signal.targets[index]) <= signal.tolerance + 0.000001;
      if (locked) locks++;
      row.classList.toggle('locked', locked);
      row.querySelector('.fw-reading-value')!.textContent = value.toFixed(1);
      row.querySelector('.fw-reading-state')!.textContent = locked
        ? '✓ locked'
        : value < signal.targets[index]
          ? '↑ raise'
          : '↓ lower';
      (row.querySelector('.fw-needle') as HTMLElement).style.left =
        `${clamp(((value + 20) / 145) * 100, 0, 100)}%`;
      root.querySelector(`[data-value="${index}"]`)!.textContent = String(values[index]);
      (root.querySelector(`[data-slider="${index}"]`) as HTMLInputElement).value = String(
        values[index],
      );
    });
    root.querySelector('.fw-lock-count')!.textContent = `${locks} / 3 LOCKED`;
    const points = Array.from({ length: 101 }, (_, i) => {
      const x = i * 5;
      const y = 42 + Math.sin(i / (7 + values[1] / 25) + values[2] / 14) * (9 + values[0] / 5);
      return `${i ? 'L' : 'M'}${x} ${y.toFixed(2)}`;
    }).join('');
    root.querySelector('.fw-wave')!.setAttribute('d', points);
    if (locks === 3)
      feedback(
        'All three channels are locked. Commit when you are happy with the calibration.',
        'good',
      );
    else if (statusKind === 'good')
      feedback('Keep tuning: changing one control also nudges another channel.');
  }
  function moveCard(id: string, next: number, restoreFocus = true) {
    const from = order.indexOf(id);
    const target = clamp(next, 0, order.length - 1);
    if (from < 0 || from === target) return;
    order.splice(from, 1);
    order.splice(target, 0, id);
    status = `Moved “${sequence.cards.find((card) => card.id === id)!.title}” to position ${target + 1}.`;
    statusKind = 'hint';
    const body = root.querySelector('.fw-body');
    const scroll = body?.scrollTop ?? 0;
    render();
    if (body) root.querySelector('.fw-body')!.scrollTop = scroll;
    if (restoreFocus)
      root.querySelector<HTMLElement>(`[data-drag="${id}"]`)?.focus({ preventScroll: true });
  }
  function submit() {
    if (completed || disposed) return;
    let failure = '';
    let precision = 1;
    if (options.kind === 'circuit') {
      const errors = circuitErrors(circuit.plugs, circuit.ports, connections);
      if (errors.length)
        failure = `${errors.length} feed${errors.length === 1 ? '' : 's'} to check. ${errors[0]}`;
    } else if (options.kind === 'sequence') {
      const wrong = sequenceErrors(order, sequence.correct);
      if (wrong) {
        const first = order.findIndex((id, index) => id !== sequence.correct[index]);
        failure = `${wrong} pages are out of order. Check page ${first + 1} against the production notes.`;
      }
    } else {
      const readings = readSignal(values);
      if (!signalAligned(readings, signal.targets, signal.tolerance))
        failure = 'Calibration is not stable yet. Every reading must sit inside its target band.';
      precision = signalPrecision(readings, signal.targets, signal.tolerance);
    }
    if (failure) {
      mistakes++;
      feedback(failure, 'error');
      return;
    }
    completed = true;
    const quality = workbenchQuality(mistakes, precision);
    feedback(`Verified. ${Math.round(quality * 100)}% quality.`, 'good');
    root.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button,input').forEach((node) => {
      node.disabled = true;
    });
    options.onComplete(quality);
  }
  function cancel() {
    if (!completed && !disposed) {
      completed = true;
      options.onCancel();
    }
  }
  root.addEventListener(
    'click',
    (event) => {
      if (completed || disposed) return;
      const button = (event.target as Element).closest<HTMLButtonElement>('button');
      if (!button || button.disabled) return;
      if (button.dataset.action === 'cancel') return cancel();
      if (button.dataset.action === 'submit') return submit();
      if (button.dataset.plug) {
        selectedPlug = selectedPlug === button.dataset.plug ? null : button.dataset.plug;
        const focused = button.dataset.plug;
        status = selectedPlug
          ? `Choose a port for ${circuit.plugs.find((plug) => plug.id === selectedPlug)!.name}.`
          : 'Feed deselected.';
        statusKind = 'hint';
        render();
        root.querySelector<HTMLElement>(`[data-plug="${focused}"]`)?.focus({ preventScroll: true });
      } else if (button.dataset.port) {
        if (!selectedPlug) {
          feedback('Select a feed on the left first.');
          return;
        }
        if (connections[selectedPlug] === button.dataset.port) {
          delete connections[selectedPlug];
          selectedPlug = null;
          status = 'Cable unplugged. That feed and port are now free.';
          statusKind = 'hint';
          const port = button.dataset.port;
          render();
          root.querySelector<HTMLElement>(`[data-port="${port}"]`)?.focus({ preventScroll: true });
          return;
        }
        const occupied = Object.keys(connections).find(
          (id) => connections[id] === button.dataset.port && id !== selectedPlug,
        );
        if (occupied) {
          feedback(
            'That port already carries a feed. Move its cable to another port first.',
            'error',
          );
          return;
        }
        connections[selectedPlug] = button.dataset.port;
        selectedPlug = null;
        status = `${Object.keys(connections).length} / ${circuit.plugs.length} feeds connected. Test when every feed is patched.`;
        statusKind = 'hint';
        const port = button.dataset.port;
        render();
        root.querySelector<HTMLElement>(`[data-port="${port}"]`)?.focus({ preventScroll: true });
      } else if (button.dataset.move && button.dataset.id)
        moveCard(
          button.dataset.id,
          order.indexOf(button.dataset.id) + (button.dataset.move === 'up' ? -1 : 1),
        );
      else if (button.dataset.adjust !== undefined) {
        const index = Number(button.dataset.adjust);
        values[index] = clamp(values[index] + Number(button.dataset.delta), 0, 100);
        updateSignal();
      }
    },
    { signal: abort.signal },
  );
  root.addEventListener(
    'input',
    (event) => {
      const input = event.target as HTMLInputElement;
      if (!completed && input.dataset.slider !== undefined) {
        values[Number(input.dataset.slider)] = clamp(Number(input.value), 0, 100);
        updateSignal();
      }
    },
    { signal: abort.signal },
  );
  root.addEventListener(
    'keydown',
    (event) => {
      // The world should keep rendering, but keyboard actions belong to the bench.
      if (event.key !== 'Tab') event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cancel();
        return;
      }
      const button = (event.target as Element).closest<HTMLElement>('[data-drag]');
      if (button && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        event.stopPropagation();
        moveCard(
          button.dataset.drag!,
          order.indexOf(button.dataset.drag!) + (event.key === 'ArrowUp' ? -1 : 1),
        );
      }
    },
    { signal: abort.signal },
  );
  root.addEventListener(
    'pointerdown',
    (event) => {
      const grip = (event.target as Element).closest<HTMLElement>('[data-drag]');
      if (!grip || completed) return;
      dragId = grip.dataset.drag!;
      dragMoved = false;
      dragStartY = event.clientY;
      lastDragIndex = order.indexOf(dragId);
      // Capture on the stable root; cards can be recreated as the order changes.
      root.setPointerCapture(event.pointerId);
      grip.focus({ preventScroll: true });
    },
    { signal: abort.signal },
  );
  root.addEventListener(
    'pointermove',
    (event) => {
      if (!dragId) return;
      if (Math.abs(event.clientY - dragStartY) > 5) dragMoved = true;
      if (!dragMoved) return;
      const cards = [...root.querySelectorAll<HTMLElement>('[data-card]')];
      const closest = cards.reduce(
        (best, card, index) => {
          const rect = card.getBoundingClientRect();
          const distance = Math.abs(event.clientY - rect.top - rect.height / 2);
          return distance < best.distance ? { index, distance } : best;
        },
        { index: -1, distance: Infinity },
      );
      if (closest.index !== lastDragIndex) {
        lastDragIndex = closest.index;
        moveCard(dragId, closest.index, false);
        root.querySelector(`[data-card="${dragId}"]`)?.classList.add('dragging');
      }
      const body = root.querySelector<HTMLElement>('.fw-body')!;
      const bounds = body.getBoundingClientRect();
      if (event.clientY < bounds.top + 45) body.scrollTop -= 14;
      if (event.clientY > bounds.bottom - 45) body.scrollTop += 14;
    },
    { signal: abort.signal },
  );
  const stopDrag = () => {
    if (dragId)
      root.querySelector<HTMLElement>(`[data-drag="${dragId}"]`)?.focus({ preventScroll: true });
    dragId = null;
    root.querySelectorAll('.dragging').forEach((card) => {
      card.classList.remove('dragging');
    });
  };
  root.addEventListener('pointerup', stopDrag, { signal: abort.signal });
  root.addEventListener('pointercancel', stopDrag, { signal: abort.signal });
  container.append(root);
  render();
  // The first focused control is always visible, even when the puzzle scrolls.
  root.querySelector<HTMLElement>('.fw-close')?.focus({ preventScroll: true });
  return () => {
    if (disposed) return;
    disposed = true;
    abort.abort();
    resize?.disconnect();
    root.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  };
}
