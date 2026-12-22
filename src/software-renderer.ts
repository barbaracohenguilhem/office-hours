import * as THREE from 'three';

type SoftwareMaterial = THREE.Material & { color?: THREE.Color; map?: THREE.Texture | null; emissive?: THREE.Color; emissiveIntensity?: number };
type CachedMesh = {
  geometry: THREE.BufferGeometry; geometryVersion: number; matrix: Float64Array;
  world: Float32Array; projected: Float32Array; indices: ArrayLike<number>;
  normals: Float32Array; uvs?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
};
type MeshRecord = {
  start: number; end: number; depth: number; bounds: CachedMesh['bounds']; support: boolean;
  ordinary: boolean; left: number; right: number; top: number; bottom: number; visitStamp: number;
};
type Triangle = {
  ax: number; ay: number; bx: number; by: number; cx: number; cy: number; depth: number;
  fill: string; opacity: number; image: CanvasImageSource | null;
  au: number; av: number; bu: number; bv: number; cu: number; cv: number;
};

/** Minimal CPU triangle rasterizer for environments that cannot create WebGL.
 * It renders the actual Three geometry and camera; picking and simulation remain unchanged.
 * Static world vertices/normals are cached, tiny triangles culled, and frames capped at 18 fps. */
export class SoftwareRenderer {
  readonly isSoftwareRenderer = true;
  readonly isSoftware = true;
  readonly domElement: HTMLCanvasElement;
  readonly shadowMap = { enabled: false, needsUpdate: false, type: THREE.PCFSoftShadowMap };
  readonly capabilities = { getMaxAnisotropy: () => 1, isWebGL2: false };
  readonly info = { render: { calls: 0, triangles: 0, points: 0, lines: 0, frame: 0 } };
  outputColorSpace: string = THREE.SRGBColorSpace;
  toneMapping: THREE.ToneMapping = THREE.NoToneMapping;
  toneMappingExposure = 1;
  private context: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private ratio = 1;
  private lastFrame = -Infinity;
  private frameBudget = 1000 / 18;
  private forceFrame = true;
  private matrix = new THREE.Matrix4();
  private cache = new WeakMap<THREE.Mesh, CachedMesh>();
  private palette = new Map<string, string[]>();
  private trianglePool: Triangle[] = [];
  private visible: Triangle[] = [];
  private recordPool: MeshRecord[] = [];
  private recordPoolIndex = 0;
  private supportRecords: MeshRecord[] = [];
  private ordinaryRecords: MeshRecord[] = [];
  private spatialGrid = new Map<number, MeshRecord[]>();
  private usedBuckets: MeshRecord[][] = [];
  private supportVisitStamp = 0;
  private poolIndex = 0;
  private lightDirection = new THREE.Vector3(.1, .86, -.5);
  private secondaryLight = new THREE.Vector3(-.5, .6, .6).normalize();

  constructor(canvas: HTMLCanvasElement) {
    this.domElement = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Neither WebGL nor Canvas2D is available.');
    this.context = context;
    canvas.dataset.renderer = 'software';
  }
  setPixelRatio(value: number) { this.ratio = Math.max(.75, Math.min(value, 1.15)); }
  getPixelRatio() { return this.ratio; }
  setSize(width: number, height: number, updateStyle = true) {
    this.width = Math.max(1, Math.round(width)); this.height = Math.max(1, Math.round(height));
    const w = Math.round(this.width * this.ratio), h = Math.round(this.height * this.ratio);
    if (this.domElement.width !== w) this.domElement.width = w;
    if (this.domElement.height !== h) this.domElement.height = h;
    if (updateStyle) { this.domElement.style.width = `${this.width}px`; this.domElement.style.height = `${this.height}px`; }
    this.forceFrame = true;
  }
  getSize(target: THREE.Vector2) { return target.set(this.width, this.height); }
  getContext() { return this.context; }

  private meshCache(mesh: THREE.Mesh): CachedMesh | null {
    const geometry = mesh.geometry, position = geometry.getAttribute('position');
    if (!position) return null;
    let cached = this.cache.get(mesh);
    const version = (position as THREE.BufferAttribute).version ?? 0;
    const matrix = mesh.matrixWorld.elements;
    const length = position.count;
    const geometryChanged = !cached || cached.geometry !== geometry || cached.geometryVersion !== version || cached.world.length !== length * 3;
    let matrixChanged = geometryChanged;
    if (!matrixChanged && cached) {
      const prev = cached.matrix;
      for (let i = 0; i < 16; i++) {
        if (Math.abs(matrix[i] - prev[i]) > 1e-7) { matrixChanged = true; break; }
      }
    }
    if (!geometryChanged && !matrixChanged) return cached!;

    let indices: ArrayLike<number>;
    let world: Float32Array;
    let projected: Float32Array;
    let normals: Float32Array;
    let bounds: CachedMesh['bounds'];
    let cachedMatrix: Float64Array;

    if (geometryChanged) {
      const index = geometry.getIndex();
      if (index) {
        indices = index.array;
      } else {
        const seq = length > 65535 ? new Uint32Array(length) : new Uint16Array(length);
        for (let i = 0; i < length; i++) seq[i] = i;
        indices = seq;
      }
      world = new Float32Array(length * 3);
      projected = new Float32Array(length * 3);
      normals = new Float32Array(Math.floor(indices.length / 3) * 3);
      bounds = cached ? cached.bounds : { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
      cachedMatrix = cached ? cached.matrix : new Float64Array(16);
      if (cached) {
        cached.geometry = geometry;
        cached.geometryVersion = version;
        cached.world = world;
        cached.projected = projected;
        cached.normals = normals;
        cached.indices = indices;
        cached.uvs = geometry.getAttribute('uv');
      } else {
        cached = { geometry, geometryVersion: version, matrix: cachedMatrix, world, normals, indices, bounds, projected, uvs: geometry.getAttribute('uv') };
        this.cache.set(mesh, cached);
      }
    } else {
      indices = cached!.indices;
      world = cached!.world;
      projected = cached!.projected;
      normals = cached!.normals;
      bounds = cached!.bounds;
      cachedMatrix = cached!.matrix;
    }

    bounds.minX = Infinity; bounds.maxX = -Infinity;
    bounds.minY = Infinity; bounds.maxY = -Infinity;
    bounds.minZ = Infinity; bounds.maxZ = -Infinity;
    for (let i = 0; i < length; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i), o = i * 3;
      const wx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
      const wy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
      const wz = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
      world[o] = wx; world[o + 1] = wy; world[o + 2] = wz;
      if (wx < bounds.minX) bounds.minX = wx; if (wx > bounds.maxX) bounds.maxX = wx;
      if (wy < bounds.minY) bounds.minY = wy; if (wy > bounds.maxY) bounds.maxY = wy;
      if (wz < bounds.minZ) bounds.minZ = wz; if (wz > bounds.maxZ) bounds.maxZ = wz;
    }
    const triEnd = Math.floor(indices.length / 3) * 3;
    for (let i = 0; i < triEnd; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ux = world[b] - world[a], uy = world[b + 1] - world[a + 1], uz = world[b + 2] - world[a + 2];
      const vx = world[c] - world[a], vy = world[c + 1] - world[a + 1], vz = world[c + 2] - world[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const lenSq = nx * nx + ny * ny + nz * nz;
      const scale = lenSq > 0 ? 1 / Math.sqrt(lenSq) : 1;
      normals[i] = nx * scale; normals[i + 1] = ny * scale; normals[i + 2] = nz * scale;
    }
    for (let i = 0; i < 16; i++) cachedMatrix[i] = matrix[i];
    return cached!;
  }
  private materialPalette(material: SoftwareMaterial) {
    const c = material.color ?? new THREE.Color('#ffffff');
    const key = `${c.getHexString()}/${material.type}`;
    let palette = this.palette.get(key);
    if (!palette) {
      const color = c.clone().convertLinearToSRGB();
      palette = Array.from({ length: 34 }, (_, i) => {
        const light = i / 24;
        const r = Math.round(Math.min(255, color.r * light * 255));
        const g = Math.round(Math.min(255, color.g * light * 255));
        const b = Math.round(Math.min(255, color.b * light * 255));
        return `rgb(${r},${g},${b})`;
      });
      this.palette.set(key, palette);
    }
    return palette;
  }
  private addMesh(mesh: THREE.Mesh) {
    const cached = this.meshCache(mesh); if (!cached) return;
    const { world, projected, indices, normals } = cached, m = this.matrix.elements;
    let backdrop = false, ancestor: THREE.Object3D | null = mesh;
    while (ancestor) { backdrop ||= !!ancestor.userData.softwareBackdrop; ancestor = ancestor.parent; }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minDepth = Infinity, maxDepth = -Infinity;
    for (let i = 0; i < world.length; i += 3) {
      const x = world[i], y = world[i + 1], z = world[i + 2];
      const invW = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
      const px = ((m[0] * x + m[4] * y + m[8] * z + m[12]) * invW * .5 + .5) * this.width;
      const py = (-(m[1] * x + m[5] * y + m[9] * z + m[13]) * invW * .5 + .5) * this.height;
      projected[i] = px; projected[i + 1] = py; projected[i + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * invW;
      minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      minDepth = Math.min(minDepth, projected[i + 2]); maxDepth = Math.max(maxDepth, projected[i + 2]);
    }
    if (maxX < 0 || minX > this.width || maxY < 0 || minY > this.height || (maxX - minX) * (maxY - minY) < .4) return;
    const bounds = cached.bounds, centreDepth = (minDepth + maxDepth) / 2;
    const ground = bounds.maxY <= .22;
    // Architectural panels were constructed back to front (wall, sky, city, trim,
    // signs). Their creation order is a more reliable painter order than the centre
    // of a wall-sized triangle, especially for the window collage.
    const objectDepth = backdrop ? 20 - mesh.id * .0000001 : ground ? 10 - bounds.maxY * 3 + centreDepth * .0001 : centreDepth;
    const ordinary = !backdrop && !ground;
    const recordStart = this.poolIndex;
    const materials: SoftwareMaterial[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = mesh.geometry.groups, ranges = materials.length > 1 && groups.length ? groups : [{ start: 0, count: indices.length, materialIndex: 0 }];
    for (const range of ranges) {
      const material = materials[range.materialIndex ?? 0];
      if (!material || material.visible === false || material.opacity <= .002) continue;
      const palette = this.materialPalette(material), basic = material.type === 'MeshBasicMaterial';
      const image = material.map?.image as CanvasImageSource | undefined;
      const imageWidth = image ? Number((image as HTMLCanvasElement).width) : 0;
      const imageHeight = image ? Number((image as HTMLCanvasElement).height) : 0;
      const texture = image && imageWidth && imageHeight && cached.uvs ? image : null;
      const end = Math.min(indices.length, range.start + range.count);
      for (let i = range.start; i < end; i += 3) {
        const ai = indices[i], bi = indices[i + 1], ci = indices[i + 2], a = ai * 3, b = bi * 3, c = ci * 3;
        const ax = projected[a], ay = projected[a + 1], bx = projected[b], by = projected[b + 1], cx = projected[c], cy = projected[c + 1];
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < .12) continue;
        if (material.side === THREE.FrontSide && area >= 0 || material.side === THREE.BackSide && area <= 0) continue;
        if (Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) > this.width || Math.max(ay, by, cy) < 0 || Math.min(ay, by, cy) > this.height) continue;
        const depth = (projected[a + 2] + projected[b + 2] + projected[c + 2]) / 3;
        if (depth < -1 || depth > 1) continue;
        let light = 1;
        if (!basic) {
          const sign = area < 0 ? 1 : -1, nx = normals[i] * sign, ny = normals[i + 1] * sign, nz = normals[i + 2] * sign;
          const sun = Math.max(0, nx * this.lightDirection.x + ny * this.lightDirection.y + nz * this.lightDirection.z);
          const fill = Math.max(0, nx * this.secondaryLight.x + ny * this.secondaryLight.y + nz * this.secondaryLight.z);
          light = .68 + sun * .33 + fill * .09;
        }
        let triangle = this.trianglePool[this.poolIndex++];
        if (!triangle) { triangle = { ax: 0, ay: 0, bx: 0, by: 0, cx: 0, cy: 0, depth: 0, fill: '', opacity: 1, image: null, au: 0, av: 0, bu: 0, bv: 0, cu: 0, cv: 0 }; this.trianglePool.push(triangle); }
        triangle.ax = ax; triangle.ay = ay; triangle.bx = bx; triangle.by = by; triangle.cx = cx; triangle.cy = cy;
        // The triangles of one primitive remain together, preventing a far half of
        // a tabletop/sofa/duvet from painting through an adjacent prop.
        triangle.depth = objectDepth + depth * .000000001 - mesh.renderOrder * .00001;
        triangle.fill = palette[Math.min(33, Math.max(0, Math.round(light * 24)))]; triangle.opacity = material.opacity; triangle.image = texture;
        if (texture) {
          const uv = cached.uvs!;
          triangle.au = uv.getX(ai) * imageWidth; triangle.av = (1 - uv.getY(ai)) * imageHeight;
          triangle.bu = uv.getX(bi) * imageWidth; triangle.bv = (1 - uv.getY(bi)) * imageHeight;
          triangle.cu = uv.getX(ci) * imageWidth; triangle.cv = (1 - uv.getY(ci)) * imageHeight;
        }
        this.visible.push(triangle);
      }
    }
    const recordEnd = this.poolIndex;
    if (ordinary && recordEnd > recordStart) {
      const support = mesh.geometry.type === 'BoxGeometry' && bounds.maxY - bounds.minY < .42 && bounds.maxX - bounds.minX > .65 && bounds.maxZ - bounds.minZ > .65;
      let record = this.recordPool[this.recordPoolIndex++];
      if (!record) {
        record = { start: 0, end: 0, depth: 0, bounds, support: false, ordinary: true, left: 0, right: 0, top: 0, bottom: 0, visitStamp: 0 };
        this.recordPool.push(record);
      }
      record.start = recordStart; record.end = recordEnd; record.depth = objectDepth; record.bounds = bounds;
      record.ordinary = true; record.support = support;
      record.left = minX; record.right = maxX; record.top = minY; record.bottom = maxY; record.visitStamp = 0;
      this.ordinaryRecords.push(record);
      if (support) this.supportRecords.push(record);
    }
  }
  private orderSupportedObjects() {
    const supports = this.supportRecords, ordinary = this.ordinaryRecords;
    if (supports.length === 0 || ordinary.length === 0) return;
    supports.sort((a, b) => a.bounds.maxY - b.bounds.maxY);
    const invCell = 0.5;
    for (let i = 0; i < this.usedBuckets.length; i++) this.usedBuckets[i].length = 0;
    this.usedBuckets.length = 0;
    for (let i = 0; i < ordinary.length; i++) {
      const object = ordinary[i], b = object.bounds;
      const minCx = Math.floor(b.minX * invCell), maxCx = Math.floor(b.maxX * invCell);
      const minCz = Math.floor(b.minZ * invCell), maxCz = Math.floor(b.maxZ * invCell);
      for (let cx = minCx; cx <= maxCx; cx++) {
        const rowKey = (cx + 32768) * 65536;
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = rowKey + (cz + 32768);
          let bucket = this.spatialGrid.get(key);
          if (!bucket) { bucket = []; this.spatialGrid.set(key, bucket); }
          if (bucket.length === 0) this.usedBuckets.push(bucket);
          bucket.push(object);
        }
      }
    }
    for (let s = 0; s < supports.length; s++) {
      const support = supports[s], a = support.bounds;
      const stamp = ++this.supportVisitStamp;
      const minCx = Math.floor(a.minX * invCell), maxCx = Math.floor(a.maxX * invCell);
      const minCz = Math.floor(a.minZ * invCell), maxCz = Math.floor(a.maxZ * invCell);
      for (let cx = minCx; cx <= maxCx; cx++) {
        const rowKey = (cx + 32768) * 65536;
        for (let cz = minCz; cz <= maxCz; cz++) {
          const bucket = this.spatialGrid.get(rowKey + (cz + 32768));
          if (!bucket || bucket.length === 0) continue;
          for (let k = 0; k < bucket.length; k++) {
            const object = bucket[k];
            if (object === support || object.visitStamp === stamp) continue;
            object.visitStamp = stamp;
            const b = object.bounds;
            // A paper, mug, monitor stand or cushion touching a support's top must paint
            // after that surface, including objects at its far edge. This is a dependency
            // between complete convex objects, not an artificial per-triangle height sort.
            if (b.minY < a.maxY - .065 || b.minY > a.maxY + .6 || b.maxY <= a.maxY + .008) continue;
            if (Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) < .025 || Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) < .025) continue;
            if (object.right < support.left || object.left > support.right || object.bottom < support.top || object.top > support.bottom) continue;
            if (object.depth >= support.depth) {
              const depth = support.depth - .0000002, change = depth - object.depth; object.depth = depth;
              for (let i = object.start; i < object.end; i++) this.trianglePool[i].depth += change;
            }
          }
        }
      }
    }
  }
  private paintTexture(t: Triangle) {
    const { au: u1, av: v1, bu: u2, bv: v2, cu: u3, cv: v3, ax: x1, ay: y1, bx: x2, by: y2, cx: x3, cy: y3 } = t;
    const determinant = u1 * (v2 - v3) + u2 * (v3 - v1) + u3 * (v1 - v2); if (Math.abs(determinant) < 1e-8) return;
    const a = (x1 * (v2 - v3) + x2 * (v3 - v1) + x3 * (v1 - v2)) / determinant;
    const b = (y1 * (v2 - v3) + y2 * (v3 - v1) + y3 * (v1 - v2)) / determinant;
    const c = (x1 * (u3 - u2) + x2 * (u1 - u3) + x3 * (u2 - u1)) / determinant;
    const d = (y1 * (u3 - u2) + y2 * (u1 - u3) + y3 * (u2 - u1)) / determinant;
    const e = (x1 * (u2 * v3 - u3 * v2) + x2 * (u3 * v1 - u1 * v3) + x3 * (u1 * v2 - u2 * v1)) / determinant;
    const f = (y1 * (u2 * v3 - u3 * v2) + y2 * (u3 * v1 - u1 * v3) + y3 * (u1 * v2 - u2 * v1)) / determinant;
    const ctx = this.context;
    ctx.save(); ctx.globalAlpha = t.opacity; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.clip();
    ctx.transform(a, b, c, d, e, f); ctx.drawImage(t.image!, 0, 0); ctx.restore();
  }
  render(scene: THREE.Scene, camera: THREE.Camera) {
    const now = performance.now();
    if (!this.forceFrame && now - this.lastFrame < this.frameBudget) return;
    this.forceFrame = false; this.lastFrame = now;
    scene.updateMatrixWorld(); camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.visible.length = 0; this.supportRecords.length = 0; this.ordinaryRecords.length = 0; this.recordPoolIndex = 0; this.poolIndex = 0;
    let directionalFound = false;
    scene.traverseVisible(obj => {
      if (!directionalFound && obj instanceof THREE.DirectionalLight) {
        this.lightDirection.copy(obj.position).sub(obj.target.position).normalize(); directionalFound = true;
      }
      if (obj instanceof THREE.Mesh) this.addMesh(obj);
    });
    this.orderSupportedObjects(); this.visible.sort((a, b) => b.depth - a.depth);
    const ctx = this.context; ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0); ctx.globalAlpha = 1;
    ctx.fillStyle = scene.background instanceof THREE.Color ? scene.background.getStyle(THREE.SRGBColorSpace) : '#e7e6da';
    ctx.fillRect(0, 0, this.width, this.height);
    let fill = '', alpha = -1, open = false, calls = 0;
    const flush = () => { if (open) { ctx.fill(); open = false; calls++; } };
    for (const t of this.visible) {
      if (t.image) { flush(); this.paintTexture(t); fill = ''; alpha = -1; calls++; continue; }
      if (fill !== t.fill || alpha !== t.opacity || t.opacity < .99) { flush(); fill = t.fill; alpha = t.opacity; ctx.fillStyle = fill; ctx.globalAlpha = alpha; ctx.beginPath(); open = true; }
      if (t.opacity < .99) {
        ctx.moveTo(t.ax, t.ay);
        ctx.lineTo(t.bx, t.by);
        ctx.lineTo(t.cx, t.cy);
        ctx.closePath();
      } else {
        // A fraction of a pixel of expansion prevents antialias seams in adjoining opaque triangles.
        const mx = (t.ax + t.bx + t.cx) / 3, my = (t.ay + t.by + t.cy) / 3;
        const dax = t.ax - mx, day = t.ay - my, daSq = dax * dax + day * day, sa = daSq > 1 ? .18 / Math.sqrt(daSq) : .18;
        const dbx = t.bx - mx, dby = t.by - my, dbSq = dbx * dbx + dby * dby, sb = dbSq > 1 ? .18 / Math.sqrt(dbSq) : .18;
        const dcx = t.cx - mx, dcy = t.cy - my, dcSq = dcx * dcx + dcy * dcy, sc = dcSq > 1 ? .18 / Math.sqrt(dcSq) : .18;
        ctx.moveTo(t.ax + dax * sa, t.ay + day * sa);
        ctx.lineTo(t.bx + dbx * sb, t.by + dby * sb);
        ctx.lineTo(t.cx + dcx * sc, t.cy + dcy * sc); ctx.closePath();
      }
    }
    flush(); ctx.globalAlpha = 1;
    this.info.render.calls = calls; this.info.render.triangles = this.visible.length; this.info.render.frame++;
    // Keep interaction responsive on slower CPUs; simulation and camera continue at their regular rate.
    this.frameBudget = Math.max(1000 / 18, Math.min(120, (performance.now() - now) * 1.05));
  }
  dispose() {
    this.cache = new WeakMap(); this.palette.clear(); this.trianglePool.length = 0; this.visible.length = 0;
    this.recordPool.length = 0; this.supportRecords.length = 0; this.ordinaryRecords.length = 0;
    this.spatialGrid.clear(); this.usedBuckets.length = 0;
  }
}
