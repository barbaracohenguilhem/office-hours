import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CachedCanvasRect,
  OfficeHoverController,
  StudioBuildHoverController,
  type HoverTooltipElement,
} from '../src/hover-controller.ts';
import { StudioEngine, STUDIO_CATALOG } from '../src/studio-engine.ts';

function createTrackedTooltip() {
  const writes = { hidden: 0, innerHTML: 0, left: 0, top: 0 };
  let hidden = true;
  let innerHTML = '';
  let left = '';
  let top = '';
  const el: HoverTooltipElement = {
    isConnected: true,
    get hidden() { return hidden; },
    set hidden(v: boolean) { writes.hidden++; hidden = v; },
    get innerHTML() { return innerHTML; },
    set innerHTML(v: string) { writes.innerHTML++; innerHTML = v; },
    style: {
      get left() { return left; },
      set left(v: string) { writes.left++; left = v; },
      get top() { return top; },
      set top(v: string) { writes.top++; top = v; },
    },
  };
  return { el, writes };
}

function createTrackedCursor() {
  let cursor = 'default';
  let writes = 0;
  return {
    target: {
      style: {
        get cursor() { return cursor; },
        set cursor(v: string) { writes++; cursor = v; },
      },
    },
    get cursor() { return cursor; },
    get writes() { return writes; },
  };
}

test('Office hover coalesces 120 pointermove events into a single pick per frame and dirty-checks DOM writes', () => {
  const controller = new OfficeHoverController();
  const { el, writes } = createTrackedTooltip();
  const cursor = createTrackedCursor();
  let pickCalls = 0;
  let lastCoords = { x: 0, y: 0 };
  const hoverIds: string[] = [];

  for (let i = 0; i < 120; i++) {
    controller.queue(200 + i, 300 + (i % 5));
  }

  const processed = controller.flush({
    started: true,
    modalOpen: false,
    openingActive: false,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: (x, y) => {
      pickCalls++;
      lastCoords = { x, y };
      return { station: { id: 'desk', name: 'Your desk' } };
    },
    setHoverStation: id => hoverIds.push(id),
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: station => `<span>${station.name}</span>`,
  });

  assert.equal(processed, true);
  assert.equal(pickCalls, 1);
  assert.deepEqual(lastCoords, { x: 319, y: 304 });
  assert.deepEqual(hoverIds, ['desk']);
  assert.equal(el.hidden, false);
  assert.equal(el.innerHTML, '<span>Your desk</span>');
  assert.equal(el.style.left, `${319 + 16}px`);
  assert.equal(el.style.top, `${304 - 42}px`);
  assert.equal(cursor.cursor, 'pointer');
  assert.deepEqual(writes, { hidden: 1, innerHTML: 1, left: 1, top: 1 });
  assert.equal(cursor.writes, 1);

  // Second frame with no new pointermove events does zero work.
  const idleProcessed = controller.flush({
    started: true,
    modalOpen: false,
    openingActive: false,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: () => { pickCalls++; return null; },
    setHoverStation: id => hoverIds.push(id),
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: station => `<span>${station.name}</span>`,
  });
  assert.equal(idleProcessed, false);
  assert.equal(pickCalls, 1);

  // Moving on the same station with same clamped coordinates causes zero DOM writes.
  controller.queue(1250, 700);
  controller.flush({
    started: true,
    modalOpen: false,
    openingActive: false,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: () => { pickCalls++; return { station: { id: 'desk', name: 'Your desk' } }; },
    setHoverStation: id => hoverIds.push(id),
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: station => `<span>${station.name}</span>`,
  });
  assert.equal(writes.innerHTML, 1);
  assert.equal(writes.hidden, 1);
  assert.equal(cursor.writes, 1);

  const writesAfterClamp = { ...writes };
  controller.queue(1260, 710);
  controller.flush({
    started: true,
    modalOpen: false,
    openingActive: false,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: () => { pickCalls++; return { station: { id: 'desk', name: 'Your desk' } }; },
    setHoverStation: id => hoverIds.push(id),
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: station => `<span>${station.name}</span>`,
  });
  assert.deepEqual(writes, writesAfterClamp);
  assert.deepEqual(hoverIds, ['desk']);
});

test('Office hover clears hoverStation and hides tooltip on modalOpen, openingActive, and pointerleave', () => {
  const controller = new OfficeHoverController();
  const { el } = createTrackedTooltip();
  const cursor = createTrackedCursor();
  let activeHover = '';

  controller.queue(300, 300);
  controller.flush({
    started: true,
    modalOpen: false,
    openingActive: false,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: () => ({ station: { id: 'coffee', name: 'Coffee bar' } }),
    setHoverStation: id => { activeHover = id; },
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: s => s.name,
  });
  assert.equal(activeHover, 'coffee');
  assert.equal(el.hidden, false);
  assert.equal(cursor.cursor, 'pointer');

  // Opening a modal clears hover state and hides tooltip immediately on flush.
  controller.queue(310, 310);
  controller.flush({
    started: true,
    modalOpen: true,
    openingActive: false,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: () => { throw new Error('pick must not run when modalOpen is true'); },
    setHoverStation: id => { activeHover = id; },
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: s => s.name,
  });
  assert.equal(activeHover, '');
  assert.equal(el.hidden, true);
  assert.equal(cursor.cursor, 'default');

  // Re-hover then clear via openingActive.
  controller.queue(320, 320);
  controller.flush({
    started: true,
    modalOpen: false,
    openingActive: false,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: () => ({ station: { id: 'printer', name: 'Print station' } }),
    setHoverStation: id => { activeHover = id; },
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: s => s.name,
  });
  assert.equal(activeHover, 'printer');

  controller.flush({
    started: true,
    modalOpen: false,
    openingActive: true,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: () => { throw new Error('pick must not run during openingActive'); },
    setHoverStation: id => { activeHover = id; },
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: s => s.name,
  });
  assert.equal(activeHover, '');
  assert.equal(el.hidden, true);

  // Re-hover then clear via pointerleave.
  controller.queue(320, 320);
  controller.flush({
    started: true,
    modalOpen: false,
    openingActive: false,
    viewportWidth: 1280,
    viewportHeight: 720,
    pick: () => ({ station: { id: 'desk', name: 'Your desk' } }),
    setHoverStation: id => { activeHover = id; },
    getTooltip: () => el,
    cursorTarget: cursor.target,
    renderContent: s => s.name,
  });
  assert.equal(activeHover, 'desk');

  controller.clear(id => { activeHover = id; }, () => el, cursor.target);
  assert.equal(activeHover, '');
  assert.equal(el.hidden, true);
  assert.equal(cursor.cursor, 'default');
});

test('Studio build hover skips redundant canPlace calls on same tile and never calls getSnapshot in updateGhost', () => {
  const engine = new StudioEngine();
  const buildHover = new StudioBuildHoverController();
  const catalogByKind = Object.fromEntries(STUDIO_CATALOG.map(item => [item.kind, item]));

  let canPlaceCalls = 0;
  let getSnapshotCalls = 0;
  let pickCalls = 0;

  const origCanPlace = engine.canPlace.bind(engine);
  engine.canPlace = (...args) => {
    canPlaceCalls++;
    return origCanPlace(...args);
  };
  const origGetSnapshot = engine.getSnapshot.bind(engine);
  engine.getSnapshot = () => {
    getSnapshotCalls++;
    return origGetSnapshot();
  };

  const activeBuild = { kind: 'plant' as const, col: 2, row: 2, rotation: 0 as const };
  let lastNote = '';
  const updateGhost = () => {
    const valid = engine.canPlace(activeBuild.kind, activeBuild.col, activeBuild.row, activeBuild.rotation);
    const price = catalogByKind[activeBuild.kind]?.price ?? 0;
    lastNote = valid.ok ? `Tile ${activeBuild.col + 1}, ${activeBuild.row + 1} · $${price}` : valid.reason;
  };

  // Burst of 120 pointermove events staying within tile (2, 2).
  for (let i = 0; i < 120; i++) {
    buildHover.queue(400 + (i % 10), 250 + (i % 10));
  }
  const changedSameTile = buildHover.flush(
    activeBuild,
    false,
    () => { pickCalls++; return { col: 2, row: 2 }; },
    updateGhost,
  );
  assert.equal(changedSameTile, false);
  assert.equal(pickCalls, 1);
  assert.equal(canPlaceCalls, 0);
  assert.equal(getSnapshotCalls, 0);

  // Moving to a new tile (4, 3) triggers exactly one canPlace() and still zero getSnapshot().
  for (let i = 0; i < 120; i++) {
    buildHover.queue(500 + i, 320 + (i % 4));
  }
  const changedNewTile = buildHover.flush(
    activeBuild,
    false,
    () => { pickCalls++; return { col: 4, row: 3 }; },
    updateGhost,
  );
  assert.equal(changedNewTile, true);
  assert.equal(activeBuild.col, 4);
  assert.equal(activeBuild.row, 3);
  assert.equal(pickCalls, 2);
  assert.equal(canPlaceCalls, 1);
  assert.equal(getSnapshotCalls, 0);
  assert.equal(lastNote, 'Tile 5, 4 · $65');

  // Clearing on cancelBuild/modalOpen drops any pending hover move.
  buildHover.queue(600, 400);
  buildHover.clear();
  const afterClear = buildHover.flush(
    activeBuild,
    false,
    () => { pickCalls++; return { col: 5, row: 4 }; },
    updateGhost,
  );
  assert.equal(afterClear, false);
  assert.equal(pickCalls, 2);
  assert.equal(canPlaceCalls, 1);
});

test('CachedCanvasRect avoids getBoundingClientRect after resize and falls back lazily when zero-sized', () => {
  const rectCache = new CachedCanvasRect();
  let reads = 0;
  let current = { left: 0, top: 0, width: 0, height: 0 };
  const readRect = () => { reads++; return current; };

  // Initial resize with zero-sized canvas returns null on get() after lazy re-read.
  rectCache.refresh(readRect);
  assert.equal(reads, 1);
  assert.equal(rectCache.get(readRect), null);
  assert.equal(reads, 2);

  // Once layout is valid, lazy fallback populates cache once, then 120 picks cause 0 layout reads.
  current = { left: 10, top: 20, width: 1280, height: 720 };
  const first = rectCache.get(readRect);
  assert.ok(first);
  assert.equal(first.width, 1280);
  assert.equal(reads, 3);

  for (let i = 0; i < 120; i++) {
    const cached = rectCache.get(readRect);
    assert.ok(cached);
    assert.equal(cached.left, 10);
    assert.equal(cached.top, 20);
  }
  assert.equal(reads, 3);

  // Resize refreshes the cached rect.
  current = { left: 0, top: 0, width: 800, height: 600 };
  rectCache.refresh(readRect);
  assert.equal(reads, 4);
  assert.equal(rectCache.get(readRect)?.width, 800);
  assert.equal(reads, 4);
});

test('World and StudioScene remove duplicate hover listeners, scope matrix updates, and avoid getSnapshot in updateGhost', () => {
  const worldSrc = readFileSync(new URL('../src/world.ts', import.meta.url), 'utf8');
  const studioMainSrc = readFileSync(new URL('../src/studio-main.ts', import.meta.url), 'utf8');
  const studioSceneSrc = readFileSync(new URL('../src/studio-scene.ts', import.meta.url), 'utf8');

  assert.equal(worldSrc.includes("addEventListener('pointermove'"), false);
  assert.equal(worldSrc.includes("addEventListener('pointerleave'"), false);
  assert.equal(worldSrc.includes('public setHoverStation('), true);
  assert.equal(worldSrc.includes('this.scene.updateMatrixWorld(true)'), false);
  assert.equal(worldSrc.includes('this.activeRoom.updateMatrixWorld(false)'), true);

  const studioPickMatch = studioSceneSrc.match(/pick\(clientX:number,clientY:number\)[\s\S]*?\n  \}/);
  assert.ok(studioPickMatch, 'expected StudioScene.pick method');
  assert.equal(studioPickMatch[0].includes('new THREE.Vector2('), false);
  assert.equal(studioPickMatch[0].includes('this.pointer.set('), true);
  const updateGhostLine = studioMainSrc.split('\n').find(line => line.startsWith('function updateGhost(')) ?? '';
  assert.ok(updateGhostLine.length > 0);
  assert.equal(updateGhostLine.includes('getSnapshot'), false);
});
