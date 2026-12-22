import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SoftwareRenderer } from '../src/software-renderer.ts';
import { OfficeWorld } from '../src/world.ts';

type DrawOp = { op: 'moveTo' | 'lineTo'; x: number; y: number; alpha: number };

function createMockCanvas(recordOps = false) {
  const ops: DrawOp[] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    setTransform() {},
    fillRect() {},
    strokeRect() {},
    fillText() {},
    measureText(text: string) { return { width: text.length * 10 }; },
    beginPath() {},
    moveTo(x: number, y: number) { if (recordOps) ops.push({ op: 'moveTo', x, y, alpha: ctx.globalAlpha }); },
    lineTo(x: number, y: number) { if (recordOps) ops.push({ op: 'lineTo', x, y, alpha: ctx.globalAlpha }); },
    closePath() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    clip() {},
    transform() {},
    drawImage() {},
  };
  const canvas = {
    width: 800,
    height: 600,
    clientWidth: 800,
    clientHeight: 600,
    dataset: {} as Record<string, string>,
    style: {} as Record<string, string>,
    getContext(type: string) { return type === '2d' ? ctx : null; },
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, ctx, ops };
}

function forceRender(renderer: SoftwareRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  (renderer as unknown as { forceFrame: boolean }).forceFrame = true;
  renderer.render(scene, camera);
}

test('meshCache reuses buffers across animated transforms and reallocates on geometry changes', () => {
  const { canvas } = createMockCanvas();
  const renderer = new SoftwareRenderer(canvas);
  renderer.setSize(640, 480, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 640 / 480, 0.1, 100);
  camera.position.set(0, 3, 8);
  camera.lookAt(0, 0, 0);

  const indexedMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#c48a62' }),
  );
  const nonIndexedGeo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const nonIndexedMesh = new THREE.Mesh(
    nonIndexedGeo,
    new THREE.MeshStandardMaterial({ color: '#6b9485' }),
  );
  nonIndexedMesh.position.set(2, 0, 0);
  scene.add(indexedMesh, nonIndexedMesh);

  forceRender(renderer, scene, camera);

  type InternalCache = WeakMap<THREE.Mesh, {
    geometry: THREE.BufferGeometry;
    geometryVersion: number;
    matrix: Float64Array;
    world: Float32Array;
    projected: Float32Array;
    indices: ArrayLike<number>;
    normals: Float32Array;
    bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  }>;
  const cache = (renderer as unknown as { cache: InternalCache }).cache;
  const indexedBefore = cache.get(indexedMesh)!;
  const nonIndexedBefore = cache.get(nonIndexedMesh)!;
  assert.ok(indexedBefore);
  assert.ok(nonIndexedBefore);
  assert.ok(nonIndexedBefore.indices instanceof Uint16Array);

  const {
    world: worldRef,
    normals: normalsRef,
    projected: projectedRef,
    indices: indicesRef,
    bounds: boundsRef,
    matrix: matrixRef,
  } = indexedBefore;
  const nonIndexedIndicesRef = nonIndexedBefore.indices;
  const oldMinX = boundsRef.minX;

  // Animate both meshes: only matrixWorld changes.
  indexedMesh.position.set(1.25, 0.5, -0.4);
  indexedMesh.rotation.set(0.2, 0.7, 0);
  nonIndexedMesh.position.set(-1.5, 0.25, 0.5);
  forceRender(renderer, scene, camera);

  const indexedAfter = cache.get(indexedMesh)!;
  const nonIndexedAfter = cache.get(nonIndexedMesh)!;
  assert.strictEqual(indexedAfter, indexedBefore);
  assert.strictEqual(indexedAfter.world, worldRef);
  assert.strictEqual(indexedAfter.normals, normalsRef);
  assert.strictEqual(indexedAfter.projected, projectedRef);
  assert.strictEqual(indexedAfter.indices, indicesRef);
  assert.strictEqual(indexedAfter.bounds, boundsRef);
  assert.strictEqual(indexedAfter.matrix, matrixRef);
  assert.strictEqual(nonIndexedAfter.indices, nonIndexedIndicesRef);
  assert.notEqual(indexedAfter.bounds.minX, oldMinX);

  // Mutating position version reallocates cached buffers.
  const posAttr = indexedMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  posAttr.setX(0, posAttr.getX(0) + 0.2);
  posAttr.needsUpdate = true;
  forceRender(renderer, scene, camera);
  const afterVersionBump = cache.get(indexedMesh)!;
  assert.notStrictEqual(afterVersionBump.world, worldRef);
  assert.notStrictEqual(afterVersionBump.normals, normalsRef);
  assert.notStrictEqual(afterVersionBump.projected, projectedRef);

  // Replacing geometry with a larger vertex count reallocates buffers to match.
  const largerGeo = new THREE.SphereGeometry(0.8, 12, 10);
  indexedMesh.geometry = largerGeo;
  forceRender(renderer, scene, camera);
  const afterGeoSwap = cache.get(indexedMesh)!;
  assert.strictEqual(afterGeoSwap.geometry, largerGeo);
  assert.strictEqual(afterGeoSwap.world.length, largerGeo.getAttribute('position').count * 3);
  assert.strictEqual(afterGeoSwap.projected.length, largerGeo.getAttribute('position').count * 3);

  // Non-indexed geometry with >65535 vertices uses Uint32Array indices.
  const bigPos = new Float32Array(65538 * 3);
  bigPos[0] = -1; bigPos[1] = 0; bigPos[2] = 0;
  bigPos[3] = 1; bigPos[4] = 0; bigPos[5] = 0;
  bigPos[6] = 0; bigPos[7] = 1; bigPos[8] = 0;
  const bigGeo = new THREE.BufferGeometry();
  bigGeo.setAttribute('position', new THREE.BufferAttribute(bigPos, 3));
  const bigMesh = new THREE.Mesh(bigGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  scene.add(bigMesh);
  forceRender(renderer, scene, camera);
  assert.ok(cache.get(bigMesh)!.indices instanceof Uint32Array);

  renderer.dispose();
});

test('spatial grid support ordering matches reference O(S*M) ordering and deduplicates multi-cell props', () => {
  const { canvas } = createMockCanvas();
  const renderer = new SoftwareRenderer(canvas);
  renderer.setSize(800, 600, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 800 / 600, 0.1, 100);
  camera.position.set(0, 10, 14);
  camera.lookAt(0, 0.8, 0);

  const mat = (color: string) => new THREE.MeshStandardMaterial({ color });

  // Ground and backdrop meshes should be excluded from ordinary/support records.
  const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.04, 16), mat('#cba47c'));
  floor.position.set(0, 0.02, 0);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 4, 0.2), mat('#e7e5d9'));
  wall.position.set(0, 2, -6);
  wall.userData.softwareBackdrop = true;

  // Lower support (wide table spanning multiple 2m XZ cells).
  const table = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.16, 2.4), mat('#d8b58c'));
  table.position.set(0, 1.0, 0);

  // Stacked higher support resting on the table, also spanning multiple XZ cells.
  const riser = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 1.4), mat('#b08661'));
  riser.position.set(0.2, 1.14, -0.3);

  // Wide prop spanning multiple XZ cells on top of both the table and riser.
  const wideProp = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.28, 1.1), mat('#e6764e'));
  wideProp.position.set(0.1, 1.34, -0.35);

  // Small mug sitting at the far edge of the table (farther from camera than table centre).
  const farMug = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 8), mat('#32594e'));
  farMug.position.set(-1.6, 1.19, -0.85);

  // Distant prop not overlapping any support.
  const distantProp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), mat('#547b70'));
  distantProp.position.set(6, 0.6, 2);

  scene.add(floor, wall, table, riser, wideProp, farMug, distantProp);
  forceRender(renderer, scene, camera);

  type RecordLike = {
    start: number; end: number; depth: number;
    bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
    support: boolean; ordinary: boolean; left: number; right: number; top: number; bottom: number;
  };
  type InternalRenderer = {
    supportRecords: RecordLike[];
    ordinaryRecords: RecordLike[];
    trianglePool: { depth: number }[];
    poolIndex: number;
  };
  const internal = renderer as unknown as InternalRenderer;

  // Ground and backdrop must not appear in ordinaryRecords or supportRecords.
  // Remaining visible ordinary meshes: table, riser, wideProp, farMug, distantProp = 5.
  assert.equal(internal.ordinaryRecords.length, 5);
  // Supports: table, riser, wideProp (all BoxGeometry with height < 0.42 and X,Z > 0.65).
  assert.equal(internal.supportRecords.length, 3);

  // Snapshot the actual depths computed by the spatial grid implementation.
  const actualDepths = internal.trianglePool.slice(0, internal.poolIndex).map(t => t.depth);

  // Run a fresh render where we intercept before orderSupportedObjects and run the O(S*M) reference.
  const { canvas: refCanvas } = createMockCanvas();
  const refRenderer = new SoftwareRenderer(refCanvas);
  refRenderer.setSize(800, 600, false);
  const refInternal = refRenderer as unknown as InternalRenderer & { orderSupportedObjects: () => void };
  refInternal.orderSupportedObjects = function () {
    const all = this.ordinaryRecords;
    const supports = all.filter(r => r.support).sort((a, b) => a.bounds.maxY - b.bounds.maxY);
    for (const support of supports) {
      for (const object of all) {
        if (object === support || !object.ordinary) continue;
        const a = support.bounds, b = object.bounds;
        if (b.minY < a.maxY - .065 || b.minY > a.maxY + .6 || b.maxY <= a.maxY + .008) continue;
        if (Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) < .025 || Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) < .025) continue;
        if (object.right < support.left || object.left > support.right || object.bottom < support.top || object.top > support.bottom) continue;
        if (object.depth >= support.depth) {
          const depth = support.depth - .0000002, change = depth - object.depth;
          object.depth = depth;
          for (let i = object.start; i < object.end; i++) this.trianglePool[i].depth += change;
        }
      }
    }
  };
  forceRender(refRenderer, scene, camera);
  const expectedDepths = refInternal.trianglePool.slice(0, refInternal.poolIndex).map(t => t.depth);

  assert.equal(actualDepths.length, expectedDepths.length);
  for (let i = 0; i < actualDepths.length; i++) {
    assert.equal(actualDepths[i], expectedDepths[i], `triangle ${i} depth mismatch`);
  }

  // Confirm the far mug and wide prop paint strictly after their supporting surfaces (smaller depth).
  const tableRec = internal.ordinaryRecords.find(r => Math.abs(r.bounds.maxY - 1.08) < 0.01)!;
  const riserRec = internal.ordinaryRecords.find(r => Math.abs(r.bounds.maxY - 1.2) < 0.01)!;
  const farMugRec = internal.ordinaryRecords.find(r => Math.abs(r.bounds.minX - (-1.7)) < 0.05)!;
  const widePropRec = internal.ordinaryRecords.find(r => Math.abs(r.bounds.maxY - 1.48) < 0.01)!;
  assert.ok(farMugRec.depth < tableRec.depth);
  assert.ok(riserRec.depth < tableRec.depth);
  assert.ok(widePropRec.depth < riserRec.depth);

  renderer.dispose();
  refRenderer.dispose();
});

test('render skips seam expansion for translucent triangles and matches hypot expansion for opaque triangles', () => {
  const { canvas, ops } = createMockCanvas(true);
  const renderer = new SoftwareRenderer(canvas);
  renderer.setSize(400, 400, false);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 20);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);

  const triGeo = new THREE.BufferGeometry();
  triGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -1, -0.5, 0,
     1, -0.5, 0,
     0,  1.0, 0,
  ]), 3));

  const opaqueMesh = new THREE.Mesh(triGeo, new THREE.MeshBasicMaterial({ color: '#d8b58c', opacity: 1 }));
  const translucentMesh = new THREE.Mesh(triGeo.clone(), new THREE.MeshBasicMaterial({ color: '#32594e', transparent: true, opacity: 0.5 }));
  translucentMesh.position.set(0, 0, 1);
  scene.add(opaqueMesh, translucentMesh);

  forceRender(renderer, scene, camera);

  // Expected screen coordinates for (-1,-0.5), (1,-0.5), (0,1.0) in 400x400 ortho [-2,2]x[-2,2]:
  // x: (-1/2 * 0.5 + 0.5) * 400 = 100, (1/2 * 0.5 + 0.5) * 400 = 300, (0 * 0.5 + 0.5) * 400 = 200
  // y: (-(-0.5/2) * 0.5 + 0.5) * 400 = 250, 250, (-(1/2) * 0.5 + 0.5) * 400 = 100
  const ax = 100, ay = 250, bx = 300, by = 250, cx = 200, cy = 100;
  const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3;

  const opaqueOps = ops.filter(o => o.alpha === 1);
  const translucentOps = ops.filter(o => o.alpha === 0.5);
  assert.equal(opaqueOps.length, 3);
  assert.equal(translucentOps.length, 3);

  // Translucent triangle: exact unexpanded vertices.
  assert.ok(Math.abs(translucentOps[0].x - ax) < 1e-6);
  assert.ok(Math.abs(translucentOps[0].y - ay) < 1e-6);
  assert.ok(Math.abs(translucentOps[1].x - bx) < 1e-6);
  assert.ok(Math.abs(translucentOps[1].y - by) < 1e-6);
  assert.ok(Math.abs(translucentOps[2].x - cx) < 1e-6);
  assert.ok(Math.abs(translucentOps[2].y - cy) < 1e-6);

  // Opaque triangle: matches Math.hypot expansion within floating-point precision.
  const pts: [number, number][] = [[ax, ay], [bx, by], [cx, cy]];
  for (let i = 0; i < 3; i++) {
    const [px, py] = pts[i];
    const d = Math.max(1, Math.hypot(px - mx, py - my));
    const expectedX = px + (px - mx) / d * 0.18;
    const expectedY = py + (py - my) / d * 0.18;
    assert.ok(Math.abs(opaqueOps[i].x - expectedX) < 1e-12);
    assert.ok(Math.abs(opaqueOps[i].y - expectedY) < 1e-12);
  }

  renderer.dispose();
});

test('OfficeWorld merges 247 floor planks into 5 meshes under SoftwareRenderer and renders frames efficiently', () => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).window = { devicePixelRatio: 1 };
  (globalThis as Record<string, unknown>).document = {
    createElement(tag: string) {
      if (tag === 'canvas') return createMockCanvas().canvas;
      return {};
    },
  };

  let world: OfficeWorld | null = null;
  try {
    const { canvas } = createMockCanvas();
    world = new OfficeWorld(canvas);
    assert.ok(world.renderer instanceof SoftwareRenderer);

    const office = (world as unknown as { office: THREE.Group }).office;
    const mergedPlanks: THREE.Mesh[] = [];
    let unmergedInteriorBoxes = 0;
    office.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData.softwareMerge) mergedPlanks.push(obj);
      else if (obj.geometry.type === 'BoxGeometry' && !obj.userData.softwareBackdrop) unmergedInteriorBoxes++;
    });

    // 247 coplanar floor planks across 5 wood materials merge into 5 meshes.
    assert.equal(mergedPlanks.length, 5);
    let totalPlankTriangles = 0;
    for (const plankMesh of mergedPlanks) {
      const index = plankMesh.geometry.getIndex();
      const count = index ? index.count : plankMesh.geometry.getAttribute('position').count;
      totalPlankTriangles += count / 3;
    }
    assert.equal(totalPlankTriangles, 247 * 12);

    // Interior 3D primitives remain unmerged for per-primitive painter sorting.
    assert.ok(unmergedInteriorBoxes > 50, `expected unmerged interior boxes, got ${unmergedInteriorBoxes}`);

    // Benchmark 10 animated frames on the full office scene.
    const scene = (world as unknown as { scene: THREE.Scene }).scene;
    const camera = (world as unknown as { camera: THREE.Camera }).camera;
    const renderer = world.renderer;
    renderer.setSize(960, 540, false);

    // Warm-up frame populates static mesh caches and pools.
    forceRender(renderer, scene, camera);
    assert.ok(renderer.info.render.triangles > 0);
    assert.ok(renderer.info.render.calls > 0);

    const frames = 10;
    const start = performance.now();
    for (let i = 0; i < frames; i++) {
      world.update(0.05);
      forceRender(renderer, scene, camera);
    }
    const elapsedMs = performance.now() - start;
    const avgMs = elapsedMs / frames;
    assert.ok(avgMs < 200, `expected average software frame under 200ms, got ${avgMs.toFixed(2)}ms`);
  } finally {
    world?.dispose();
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDocument;
  }
});
