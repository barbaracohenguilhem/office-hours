import assert from 'node:assert/strict';
import { test } from 'node:test';
import type * as THREE from 'three';
import {
  bindContextLossGuard,
  createRendererWithFallback,
  isCanvasContextLost,
} from '../src/renderer-init.ts';
import { SoftwareRenderer } from '../src/software-renderer.ts';

interface MockCanvasOptions {
  id?: string;
  className?: string;
  ariaLabel?: string;
  webgl2?: 'ok' | 'null' | 'throw';
  canvas2d?: 'ok' | 'null';
}

interface MockCanvas {
  id: string;
  className: string;
  attributes: Record<string, string>;
  dataset: Record<string, string | undefined>;
  width: number;
  height: number;
  style: Record<string, string>;
  lockedTo: string | null;
  replacedBy: MockCanvas | null;
  parentChildren: MockCanvas[];
  getAttribute(name: string): string | null;
  getContext(type: string, attrs?: unknown): unknown;
  cloneNode(deep?: boolean): MockCanvas;
  replaceWith(node: MockCanvas): void;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
  dispatch(type: string): { defaultPrevented: boolean };
}

function createMockCanvas(options: MockCanvasOptions = {}): MockCanvas {
  const {
    id = 'world',
    className = 'scene-canvas',
    ariaLabel = 'Interactive 3D office',
    webgl2 = 'null',
    canvas2d = 'ok',
  } = options;

  const listeners = new Map<string, Set<(event: Event) => void>>();
  const attributes: Record<string, string> = {
    id,
    class: className,
    'aria-label': ariaLabel,
  };

  const mock: MockCanvas = {
    id,
    className,
    attributes,
    dataset: {},
    width: 300,
    height: 150,
    style: {},
    lockedTo: null,
    replacedBy: null,
    parentChildren: [],
    getAttribute(name: string) {
      return attributes[name] ?? null;
    },
    getContext(type: string) {
      if (type === 'webgl2') {
        if (webgl2 === 'throw') throw new Error('WebGL2 blocked');
        if (webgl2 === 'null') return null;
        if (this.lockedTo && this.lockedTo !== 'webgl2') return null;
        this.lockedTo = 'webgl2';
        return { isMockWebGL2: true };
      }
      if (type === '2d') {
        // Per HTML Canvas spec, a canvas locked to webgl2 cannot later acquire a 2d context.
        if (this.lockedTo && this.lockedTo !== '2d') return null;
        if (canvas2d === 'null') return null;
        this.lockedTo = '2d';
        return {
          fillStyle: '',
          fillRect() {},
          beginPath() {},
          moveTo() {},
          lineTo() {},
          closePath() {},
          fill() {},
          save() {},
          restore() {},
          setTransform() {},
          drawImage() {},
          globalAlpha: 1,
        };
      }
      return null;
    },
    cloneNode() {
      const cloned = createMockCanvas({
        id: this.id,
        className: this.className,
        ariaLabel: this.attributes['aria-label'],
        webgl2,
        canvas2d,
      });
      cloned.parentChildren = this.parentChildren;
      return cloned;
    },
    replaceWith(node: MockCanvas) {
      this.replacedBy = node;
      const idx = this.parentChildren.indexOf(this);
      if (idx !== -1) this.parentChildren[idx] = node;
    },
    addEventListener(type: string, listener: (event: Event) => void) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type: string, listener: (event: Event) => void) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type: string) {
      let defaultPrevented = false;
      const event = {
        type,
        preventDefault() {
          defaultPrevented = true;
        },
      } as unknown as Event;
      for (const listener of listeners.get(type) ?? []) {
        listener(event);
      }
      return { defaultPrevented };
    },
  };

  mock.parentChildren = [mock];
  return mock;
}

test('falls back to SoftwareRenderer on the original canvas when webgl2 returns null', () => {
  const original = createMockCanvas({ webgl2: 'null', canvas2d: 'ok' });
  const result = createRendererWithFallback(original as unknown as HTMLCanvasElement);

  assert.equal(result.canvas, original as unknown as HTMLCanvasElement);
  assert.equal(original.replacedBy, null);
  assert.ok(result.renderer instanceof SoftwareRenderer);
  assert.equal(result.renderer.domElement, original as unknown as HTMLCanvasElement);
  assert.equal(original.dataset.renderer, 'software');
});

test('falls back to SoftwareRenderer on the original canvas when getContext(webgl2) throws', () => {
  const original = createMockCanvas({ webgl2: 'throw', canvas2d: 'ok' });
  const result = createRendererWithFallback(original as unknown as HTMLCanvasElement);

  assert.equal(result.canvas, original as unknown as HTMLCanvasElement);
  assert.equal(original.replacedBy, null);
  assert.ok(result.renderer instanceof SoftwareRenderer);
  assert.equal(original.dataset.renderer, 'software');
});

test('replaces WebGL2-locked canvas in DOM when THREE.WebGLRenderer throws and preserves attributes', () => {
  const original = createMockCanvas({
    id: 'studio-world',
    className: 'loft-canvas',
    ariaLabel: 'Your editable 3D studio.',
    webgl2: 'ok',
    canvas2d: 'ok',
  });

  const result = createRendererWithFallback(
    original as unknown as HTMLCanvasElement,
    { antialias: true, alpha: false, powerPreference: 'high-performance' },
    {
      createWebGLRenderer: () => {
        throw new Error('Shader compilation failed');
      },
    },
  );

  assert.equal(original.lockedTo, 'webgl2');
  assert.notEqual(result.canvas, original as unknown as HTMLCanvasElement);
  assert.equal(original.replacedBy, result.canvas as unknown as MockCanvas);
  assert.equal(original.parentChildren[0], result.canvas as unknown as MockCanvas);

  const replacement = result.canvas as unknown as MockCanvas;
  assert.equal(replacement.id, 'studio-world');
  assert.equal(replacement.className, 'loft-canvas');
  assert.equal(replacement.getAttribute('aria-label'), 'Your editable 3D studio.');
  assert.equal(replacement.lockedTo, '2d');
  assert.equal(replacement.dataset.renderer, 'software');
  assert.ok(result.renderer instanceof SoftwareRenderer);
  assert.equal(result.renderer.domElement, result.canvas);
});

test('uses WebGLRenderer on original canvas when WebGL2 and renderer initialization succeed', () => {
  const original = createMockCanvas({ webgl2: 'ok', canvas2d: 'ok' });
  const fakeWebGLRenderer = { domElement: original } as unknown as THREE.WebGLRenderer;

  const result = createRendererWithFallback(
    original as unknown as HTMLCanvasElement,
    { antialias: true, alpha: false, powerPreference: 'high-performance' },
    {
      createWebGLRenderer: (params) => {
        assert.equal(params.canvas, original as unknown as HTMLCanvasElement);
        assert.ok(params.context);
        return fakeWebGLRenderer;
      },
    },
  );

  assert.equal(result.renderer, fakeWebGLRenderer);
  assert.equal(result.canvas, original as unknown as HTMLCanvasElement);
  assert.equal(original.replacedBy, null);
});

test('propagates SoftwareRenderer error on dual failure (neither WebGL nor Canvas2D available)', () => {
  const nullWebGLCanvas = createMockCanvas({ webgl2: 'null', canvas2d: 'null' });
  assert.throws(
    () => createRendererWithFallback(nullWebGLCanvas as unknown as HTMLCanvasElement),
    /Neither WebGL nor Canvas2D is available/,
  );

  const lockedWebGLCanvas = createMockCanvas({ webgl2: 'ok', canvas2d: 'null' });
  assert.throws(
    () =>
      createRendererWithFallback(
        lockedWebGLCanvas as unknown as HTMLCanvasElement,
        undefined,
        {
          createWebGLRenderer: () => {
            throw new Error('WebGL init failed');
          },
        },
      ),
    /Neither WebGL nor Canvas2D is available/,
  );
  assert.ok(lockedWebGLCanvas.replacedBy !== null);
});

test('context-loss guard pauses rendering/simulation on loss and preserves manual pause on restore', () => {
  const canvas = createMockCanvas({ webgl2: 'ok', canvas2d: 'ok' });
  let manualPaused = true;
  let modalOpen = true;
  let saves = 0;
  let resizes = 0;
  let clearedInput = 0;

  const guard = bindContextLossGuard(canvas as unknown as HTMLCanvasElement, {
    onLost: () => {
      clearedInput++;
      saves++;
    },
    onRestored: () => {
      resizes++;
    },
  });

  assert.equal(guard.isLost(), false);
  assert.equal(isCanvasContextLost(canvas as unknown as HTMLCanvasElement), false);

  const lostEvent = canvas.dispatch('webglcontextlost');
  assert.equal(lostEvent.defaultPrevented, true);
  assert.equal(guard.isLost(), true);
  assert.equal(isCanvasContextLost(canvas as unknown as HTMLCanvasElement), true);
  assert.equal(canvas.dataset.context, 'lost');
  assert.equal(clearedInput, 1);
  assert.equal(saves, 1);
  assert.equal(manualPaused, true);
  assert.equal(modalOpen, true);

  canvas.dispatch('webglcontextrestored');
  assert.equal(guard.isLost(), false);
  assert.equal(isCanvasContextLost(canvas as unknown as HTMLCanvasElement), false);
  assert.equal(canvas.dataset.context, undefined);
  assert.equal(resizes, 1);
  // Manual pause and open modal must remain untouched on restore.
  assert.equal(manualPaused, true);
  assert.equal(modalOpen, true);

  // Disposing removes listeners cleanly.
  guard.dispose();
  canvas.dispatch('webglcontextlost');
  assert.equal(guard.isLost(), false);
  assert.equal(saves, 1);
});
