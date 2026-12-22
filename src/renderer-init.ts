import * as THREE from 'three';
import { SoftwareRenderer } from './software-renderer.ts';

export type RendererInstance = THREE.WebGLRenderer | SoftwareRenderer;

export interface RendererInitResult {
  renderer: RendererInstance;
  canvas: HTMLCanvasElement;
}

export interface RendererInitOptions {
  createWebGLRenderer?: (params: THREE.WebGLRendererParameters) => THREE.WebGLRenderer;
  createSoftwareRenderer?: (canvas: HTMLCanvasElement) => SoftwareRenderer;
}

export interface ContextLossCallbacks {
  onLost?: () => void;
  onRestored?: () => void;
}

export interface ContextLossGuard {
  isLost: () => boolean;
  dispose: () => void;
}

const DEFAULT_WEBGL_ATTRIBUTES: WebGLContextAttributes = {
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
};

/**
 * Probes WebGL2 and constructs a Three.js WebGLRenderer, falling back to SoftwareRenderer.
 * If acquiring WebGL2 locked the original canvas before THREE.WebGLRenderer threw,
 * clones the canvas (preserving id, className, aria-label, and other attributes) and
 * replaces it in the DOM so SoftwareRenderer can acquire a 2D context on an unlocked element.
 */
export function createRendererWithFallback(
  canvas: HTMLCanvasElement,
  attrs: WebGLContextAttributes = DEFAULT_WEBGL_ATTRIBUTES,
  options: RendererInitOptions = {},
): RendererInitResult {
  const createWebGL =
    options.createWebGLRenderer ?? ((params: THREE.WebGLRendererParameters) => new THREE.WebGLRenderer(params));
  const createSoftware =
    options.createSoftwareRenderer ?? ((target: HTMLCanvasElement) => new SoftwareRenderer(target));

  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', attrs);
  } catch {
    /* Software rendering remains available. */
  }

  if (gl) {
    try {
      const renderer = createWebGL({ canvas, context: gl, ...attrs });
      return { renderer, canvas };
    } catch {
      const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
      canvas.replaceWith(replacement);
      const renderer = createSoftware(replacement);
      return { renderer, canvas: replacement };
    }
  }

  const renderer = createSoftware(canvas);
  return { renderer, canvas };
}

export function isCanvasContextLost(canvas: Pick<HTMLCanvasElement, 'dataset'>): boolean {
  return canvas.dataset?.context === 'lost';
}

export function bindContextLossGuard(
  canvas: Pick<HTMLCanvasElement, 'dataset' | 'addEventListener' | 'removeEventListener'>,
  callbacks: ContextLossCallbacks = {},
): ContextLossGuard {
  let lost = isCanvasContextLost(canvas);

  const handleLost = (event: Event) => {
    event.preventDefault();
    if (canvas.dataset) canvas.dataset.context = 'lost';
    lost = true;
    callbacks.onLost?.();
  };

  const handleRestored = () => {
    if (canvas.dataset) delete canvas.dataset.context;
    lost = false;
    callbacks.onRestored?.();
  };

  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);

  return {
    isLost: () => lost,
    dispose: () => {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
    },
  };
}
