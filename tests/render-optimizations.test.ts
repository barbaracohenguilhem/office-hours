import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { StudioEngine } from '../src/studio-engine.ts';

type FakeCanvas2D = {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  textBaseline: string;
  textAlign: string;
  font: string;
  globalAlpha: number;
  fillTextCalls: string[];
  fillRect: (...args: number[]) => void;
  strokeRect: (...args: number[]) => void;
  fillText: (text: string, ...args: number[]) => void;
  measureText: (text: string) => { width: number };
  setTransform: (...args: number[]) => void;
  beginPath: () => void;
  moveTo: (...args: number[]) => void;
  lineTo: (...args: number[]) => void;
  bezierCurveTo: (...args: number[]) => void;
  closePath: () => void;
  fill: () => void;
  stroke: () => void;
  save: () => void;
  restore: () => void;
  clip: () => void;
  transform: (...args: number[]) => void;
  drawImage: (...args: unknown[]) => void;
};

function makeFake2DContext(): FakeCanvas2D {
  const ctx: FakeCanvas2D = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textBaseline: 'alphabetic',
    textAlign: 'start',
    font: '',
    globalAlpha: 1,
    fillTextCalls: [],
    fillRect() {},
    strokeRect() {},
    fillText(text: string) { ctx.fillTextCalls.push(text); },
    measureText(text: string) { return { width: text.length * 10 }; },
    setTransform() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    bezierCurveTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    clip() {},
    transform() {},
    drawImage() {},
  };
  return ctx;
}

function makeFakeCanvas(width = 1280, height = 800) {
  const ctx2d = makeFake2DContext();
  return {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    dataset: {} as Record<string, string>,
    style: {} as Record<string, string>,
    ctx2d,
    getContext(type: string) {
      return type === '2d' ? ctx2d : null;
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width, height, right: width, bottom: height };
    },
    addEventListener() {},
    removeEventListener() {},
  };
}

let savedWindow: unknown;
let savedDocument: unknown;
let createdCanvases: ReturnType<typeof makeFakeCanvas>[] = [];

before(() => {
  savedWindow = (globalThis as Record<string, unknown>).window;
  savedDocument = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).window = {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  (globalThis as Record<string, unknown>).document = {
    createElement(tag: string) {
      if (tag === 'canvas') {
        const c = makeFakeCanvas(768, 128);
        createdCanvases.push(c);
        return c;
      }
      return {};
    },
  };
});

after(() => {
  if (savedWindow === undefined) delete (globalThis as Record<string, unknown>).window;
  else (globalThis as Record<string, unknown>).window = savedWindow;
  if (savedDocument === undefined) delete (globalThis as Record<string, unknown>).document;
  else (globalThis as Record<string, unknown>).document = savedDocument;
});

function makeFakeWebGLRenderer() {
  return {
    shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false, type: THREE.PCFSoftShadowMap },
    capabilities: { getMaxAnisotropy: () => 1 },
    renderCalls: 0,
    setPixelRatio() {},
    setSize() {},
    render() { this.renderCalls++; },
    dispose() {},
  };
}

describe('OfficeWorld update gating', () => {
  it('setTime skips redundant sun/light/clock mutations when (minute, isHome, isNeighborhood) is unchanged', async () => {
    const { OfficeWorld } = await import('../src/world.ts');
    const world = new OfficeWorld(makeFakeCanvas() as unknown as HTMLCanvasElement);
    try {
      const sun = (world as unknown as { sun: THREE.DirectionalLight }).sun;
      let colorSets = 0;
      const origSet = sun.color.set.bind(sun.color);
      sun.color.set = ((...args: Parameters<typeof origSet>) => {
        colorSets++;
        return origSet(...args);
      }) as typeof sun.color.set;

      // Same minute (540) as constructor: should early-return without touching sun.color.
      world.setTime(540);
      assert.equal(colorSets, 0);

      // New minute: should update once, then skip repeated identical calls.
      world.setTime(820);
      assert.equal(colorSets, 1);
      world.setTime(820);
      world.setTime(820);
      assert.equal(colorSets, 1);

      // Switching home triggers a new time update even at the same minute.
      world.setHome(true);
      assert.equal(colorSets, 2);
      world.setTime(820);
      assert.equal(colorSets, 2);
    } finally {
      world.dispose();
    }
  });

  it('positionCamera skips updateProjectionMatrix and lookAt on stationary idle frames', async () => {
    const { OfficeWorld } = await import('../src/world.ts');
    const world = new OfficeWorld(makeFakeCanvas() as unknown as HTMLCanvasElement);
    try {
      const fakeRenderer = makeFakeWebGLRenderer();
      world.renderer = fakeRenderer as unknown as THREE.WebGLRenderer;
      const camera = (world as unknown as { camera: THREE.OrthographicCamera }).camera;

      // Let cameraTarget converge and snap.
      for (let i = 0; i < 60; i++) world.update(0.1, i * 0.1, false);

      let projCalls = 0;
      let lookAtCalls = 0;
      const origProj = camera.updateProjectionMatrix.bind(camera);
      const origLookAt = camera.lookAt.bind(camera);
      camera.updateProjectionMatrix = () => { projCalls++; origProj(); };
      camera.lookAt = ((...args: Parameters<typeof origLookAt>) => {
        lookAtCalls++;
        return origLookAt(...args);
      }) as typeof camera.lookAt;

      // Idle frames should not recompute projection matrix or lookAt.
      for (let i = 0; i < 10; i++) world.update(0.016, 10 + i * 0.016, false);
      assert.equal(projCalls, 0);
      assert.equal(lookAtCalls, 0);

      // Rotating the camera must immediately update projection and lookAt.
      world.rotate(0.25);
      assert.equal(projCalls, 1);
      assert.equal(lookAtCalls, 1);

      // Subsequent idle frames stay gated again.
      world.update(0.016, 11, false);
      world.update(0.016, 11.016, false);
      assert.equal(projCalls, 1);
      assert.equal(lookAtCalls, 1);
    } finally {
      world.dispose();
    }
  });

  it('shadowMap.needsUpdate fires only on sun movement, actor motion, or scene/decor changes', async () => {
    const { OfficeWorld } = await import('../src/world.ts');
    const world = new OfficeWorld(makeFakeCanvas() as unknown as HTMLCanvasElement);
    try {
      const fakeRenderer = makeFakeWebGLRenderer();
      world.renderer = fakeRenderer as unknown as THREE.WebGLRenderer;

      // Idle frames at constant time do not dirty shadows.
      fakeRenderer.shadowMap.needsUpdate = false;
      world.update(0.016, 1.0, false);
      world.update(0.016, 1.016, false);
      assert.equal(fakeRenderer.shadowMap.needsUpdate, false);

      // Repeated setTime with same minute does not dirty shadows.
      world.setTime(540);
      assert.equal(fakeRenderer.shadowMap.needsUpdate, false);

      // Moving sun (afternoon > 750) dirties shadows.
      world.setTime(850);
      assert.equal(fakeRenderer.shadowMap.needsUpdate, true);
      fakeRenderer.shadowMap.needsUpdate = false;

      // Moving player dirties shadows on the next update.
      world.manualMove(1, 0, 0.05);
      world.update(0.016, 2.0, true);
      assert.equal(fakeRenderer.shadowMap.needsUpdate, true);
      fakeRenderer.shadowMap.needsUpdate = false;

      // Once player stops and no NPC walks, shadows stay clean.
      world.update(0.016, 2.016, false);
      assert.equal(fakeRenderer.shadowMap.needsUpdate, false);

      // Scene visibility and decor mutations dirty shadows.
      world.setDecor(['plant']);
      assert.equal(fakeRenderer.shadowMap.needsUpdate, true);
      fakeRenderer.shadowMap.needsUpdate = false;

      world.setDepartment('operations');
      assert.equal(fakeRenderer.shadowMap.needsUpdate, true);
      fakeRenderer.shadowMap.needsUpdate = false;

      world.setHome(true);
      assert.equal(fakeRenderer.shadowMap.needsUpdate, true);
      fakeRenderer.shadowMap.needsUpdate = false;

      world.setEveningArea('neighborhood');
      assert.equal(fakeRenderer.shadowMap.needsUpdate, true);
      fakeRenderer.shadowMap.needsUpdate = false;

      world.setRoomStyle({ palette: 'clay' });
      assert.equal(fakeRenderer.shadowMap.needsUpdate, true);
    } finally {
      world.dispose();
    }
  });
});

describe('StudioScene batching and production board texture pooling', () => {
  it('reuses production board CanvasTextures across 10% stage progress updates without creating or disposing textures', async () => {
    const { StudioScene } = await import('../src/studio-scene.ts');
    createdCanvases = [];
    const scene = new StudioScene(makeFakeCanvas() as unknown as HTMLCanvasElement);
    try {
      const engine = new StudioEngine('pool-test');
      const snap0 = engine.getSnapshot();
      // Ensure we have an active project with staged production.
      const project = snap0.state.projects.find(p => p.status === 'active');
      assert.ok(project, 'expected an initial active project');
      project.production = {
        stages: [
          { id: 'discover', title: 'Discover', skill: 'analysis', workDone: 0, workTotal: 100, quality: 70, status: 'working', feeShare: 0.3, paid: false, revision: 0, conceded: false },
          { id: 'make', title: 'Make', skill: 'design', workDone: 0, workTotal: 100, quality: 70, status: 'locked', feeShare: 0.4, paid: false, revision: 0, conceded: false },
          { id: 'handover', title: 'Hand over', skill: 'engineering', workDone: 0, workTotal: 100, quality: 70, status: 'locked', feeShare: 0.3, paid: false, revision: 0, conceded: false },
        ],
        change: null,
      };

      scene.sync(snap0);

      const boardCards = (scene as unknown as { productionCards: THREE.Group }).productionCards;
      const collectTextures = () => {
        const textures: THREE.CanvasTexture[] = [];
        boardCards.traverse(obj => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial && obj.material.map instanceof THREE.CanvasTexture) {
            textures.push(obj.material.map);
          }
        });
        return textures;
      };

      const initialTextures = collectTextures();
      assert.equal(initialTextures.length, 5, 'expected 2 title/subtitle + 3 stage card textures');
      const canvasCountAfterFirstSync = createdCanvases.length;

      let disposedCount = 0;
      for (const tex of initialTextures) {
        const origDispose = tex.dispose.bind(tex);
        tex.dispose = () => { disposedCount++; origDispose(); };
      }

      // Advance stage 0 across multiple 10% buckets (10%, 20%, 30%).
      for (const done of [15, 25, 35]) {
        project.production.stages[0].workDone = done;
        scene.sync(snap0);
      }

      const afterTextures = collectTextures();
      assert.equal(afterTextures.length, initialTextures.length);
      assert.equal(createdCanvases.length, canvasCountAfterFirstSync, 'no new canvases should be allocated');
      assert.equal(disposedCount, 0, 'pooled textures must not be disposed during progress updates');
      for (let i = 0; i < initialTextures.length; i++) {
        assert.equal(afterTextures[i], initialTextures[i], `slot ${i} should reuse the exact CanvasTexture instance`);
      }

      // Verify only the changing stage slot redrew across the 3 progress updates.
      const rowPool = (scene as unknown as {
        productionRowPools: {
          title: { canvas: ReturnType<typeof makeFakeCanvas> };
          stages: { canvas: ReturnType<typeof makeFakeCanvas> }[];
        }[];
      }).productionRowPools[0];
      assert.equal(rowPool.title.canvas.ctx2d.fillTextCalls.length, 1, 'unchanged title slot should only draw once');
      assert.equal(rowPool.stages[1].canvas.ctx2d.fillTextCalls.length, 1, 'unchanged locked stage should only draw once');
      assert.equal(rowPool.stages[0].canvas.ctx2d.fillTextCalls.length, 4, 'working stage should redraw on 0%, 15%, 25%, 35%');
    } finally {
      scene.dispose();
    }
  });

  it('preserves unbatched meshes under SoftwareRenderer and merges static meshes without disposing shared prototypes under WebGL', async () => {
    const { StudioScene } = await import('../src/studio-scene.ts');
    const scene = new StudioScene(makeFakeCanvas() as unknown as HTMLCanvasElement);
    try {
      const internal = scene as unknown as {
        floorTiles: THREE.Mesh[];
        cityWindows: THREE.Mesh[];
        rainDrops: THREE.Mesh[];
        boxGeo: THREE.BufferGeometry;
        renderer: unknown;
        bakeStatic: (root: THREE.Object3D) => void;
        box: (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, color: string, basic?: boolean) => THREE.Mesh;
      };

      // SoftwareRenderer fallback must keep individual meshes instead of InstancedMesh.
      assert.equal(internal.floorTiles.length, 80);
      assert.equal(internal.cityWindows.length, 33);
      assert.equal(internal.rainDrops.length, 32);

      // Under WebGL (non-SoftwareRenderer), bakeStatic merges same-material meshes, honors userData.keep, and never disposes boxGeo.
      let boxGeoDisposed = false;
      const origBoxDispose = internal.boxGeo.dispose.bind(internal.boxGeo);
      internal.boxGeo.dispose = () => { boxGeoDisposed = true; origBoxDispose(); };

      internal.renderer = makeFakeWebGLRenderer();
      const group = new THREE.Group();
      group.position.set(3, 1, -2);
      internal.box(group, 1, 1, 1, 0, 0, 0, '#abcdef');
      internal.box(group, 1, 1, 1, 2, 0, 0, '#abcdef');
      const kept = internal.box(group, 1, 1, 1, 4, 0, 0, '#abcdef');
      kept.userData.keep = true;

      internal.bakeStatic(group);
      assert.equal(boxGeoDisposed, false, 'shared boxGeo prototype must never be disposed by bakeStatic');
      assert.equal(group.children.length, 2, '2 static boxes should merge into 1 mesh alongside 1 kept mesh');
      assert.ok(group.children.includes(kept), 'mesh with userData.keep=true must remain untouched');

      // Clean up test merged geometry.
      for (const child of group.children) {
        if (child instanceof THREE.Mesh && child !== kept) child.geometry.dispose();
      }
      internal.boxGeo.dispose = origBoxDispose;
    } finally {
      scene.dispose();
    }
  });
});
