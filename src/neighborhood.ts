import * as THREE from 'three';

type Block = { x: number; z: number; w: number; d: number };
type NeighborhoodStation = {
  id: string;
  name: string;
  x: number;
  z: number;
  color: string;
  hint: string;
};
export type Neighborhood = {
  group: THREE.Group;
  obstacles: Block[];
  stations: NeighborhoodStation[];
  gatherings: Record<'cafe' | 'park' | 'bookshop', { x: number; z: number }>;
  lamps: THREE.Mesh[];
};

/** An original, bounded walking diorama. No textures, downloads, lights or DOM needed.
 * All interaction points are on the floor, with a clear arrival area for two NPCs.
 * Shared geometries/materials can be disposed with the rest of OfficeWorld.
 */
export function createNeighborhood(): Neighborhood {
  const group = new THREE.Group();
  group.name = 'After hours · neighborhood';
  const obstacles: Block[] = [],
    lamps: THREE.Mesh[] = [];
  const geometry = {
    box: new THREE.BoxGeometry(1, 1, 1),
    round: new THREE.CylinderGeometry(1, 1, 1, 16),
    slim: new THREE.CylinderGeometry(1, 1, 1, 8),
    crown: new THREE.IcosahedronGeometry(1, 1),
    cone: new THREE.ConeGeometry(1, 1, 8),
  };
  const colors = {
    foundation: '#656e74',
    paving: '#b7b4a8',
    sandstone: '#d6caba',
    seam: '#a39f92',
    cream: '#efe4ce',
    clay: '#bd826b',
    blush: '#d39b7d',
    sage: '#758b7c',
    ink: '#32494a',
    wood: '#b58962',
    darkwood: '#6f574a',
    leaf: '#537962',
    leafLight: '#769775',
    lawn: '#92a589',
    water: '#77b6b5',
    brass: '#bd9c61',
    amber: '#ffd59a',
    blue: '#728a98',
    book: '#9b787f',
    paper: '#ead8b8',
  };
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string, glow = false) => {
    const key = color + (glow ? '/glow' : '');
    if (!materials.has(key))
      materials.set(
        key,
        new THREE.MeshStandardMaterial({
          color,
          roughness: glow ? 0.6 : 0.88,
          emissive: glow ? color : '#000000',
          emissiveIntensity: glow ? 0.65 : 0,
        }),
      );
    return materials.get(key)!;
  };
  const primitive = (
    shape: keyof typeof geometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    glow = false,
    parent: THREE.Object3D = group,
  ) => {
    const mesh = new THREE.Mesh(geometry[shape], mat(color, glow));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = y > 0.2 && !glow;
    mesh.receiveShadow = !glow;
    parent.add(mesh);
    return mesh;
  };
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    parent: THREE.Object3D = group,
  ) => primitive('box', x, y, z, w, h, d, color, false, parent);
  const cylinder = (x: number, y: number, z: number, radius: number, h: number, color: string) =>
    primitive('round', x, y, z, radius, h, radius, color);
  const block = (x: number, z: number, w: number, d: number) => obstacles.push({ x, z, w, d });
  const glow = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    parent: THREE.Object3D = group,
  ) => {
    const mesh = primitive('box', x, y, z, w, h, d, colors.amber, true, parent);
    // Keep the references intact if the caller merges static meshes per material.
    mesh.userData.keep = true;
    lamps.push(mesh);
    return mesh;
  };

  // A low cutaway plinth. The broad cross-street and central approach are level,
  // continuous surfaces; the contrasting strips describe routes, not barriers.
  box(0, -0.31, 0, 22.8, 0.62, 16.8, colors.foundation);
  box(0, 0.008, 0, 22.72, 0.026, 16.72, colors.paving);
  box(0, 0.028, -0.45, 22.65, 0.016, 3.5, colors.sandstone);
  box(0, 0.039, 3.9, 3.2, 0.012, 8.4, colors.sandstone);
  box(-6, 0.035, -5.25, 9.5, 0.028, 5.05, '#d4bfaa');
  box(5.05, 0.035, -5.65, 9.3, 0.028, 4.4, '#ccba9f');
  for (const x of [-10, -7.5, -5, -2.5, 2.5, 5, 7.5, 10])
    box(x, 0.041, -0.45, 0.025, 0.006, 3.5, colors.seam);
  for (const z of [2.15, 4.15, 6.15]) box(0, 0.049, z, 3.2, 0.007, 0.024, colors.seam);

  // Build architectural backgrounds first, so the software renderer preserves
  // wall → glowing opening → frame order. No full-height foreground wall.
  const architecture = new THREE.Group();
  architecture.userData.softwareBackdrop = true;
  group.add(architecture);
  box(-6.1, 2.2, -8.02, 9.5, 4.4, 0.42, colors.clay, architecture);
  box(5, 2.53, -8.02, 10.6, 5.06, 0.42, colors.sage, architecture);
  box(-6.1, 4.43, -8.02, 9.65, 0.18, 0.55, colors.cream, architecture);
  box(5, 5.08, -8.02, 10.74, 0.18, 0.55, '#c7cabb', architecture);
  box(-9.85, 4.84, -8.05, 0.6, 0.68, 0.55, '#906c62', architecture);
  box(8.55, 5.55, -8.04, 0.85, 0.8, 0.55, '#6b7c77', architecture);
  // Upper apartments imply a district beyond the three playable destinations.
  for (const [x, y, w] of [
    [-8.7, 3.65, 1.0],
    [-3.75, 3.65, 1.0],
    [1.25, 4.22, 1.0],
    [5, 4.22, 1.0],
    [8.7, 4.22, 1.0],
  ]) {
    box(x, y, -7.77, w + 0.19, 1.06, 0.08, colors.cream, architecture);
    glow(x, y, -7.713, w, 0.88, 0.027, architecture);
    box(x, y, -7.684, 0.055, 0.92, 0.033, colors.darkwood, architecture);
  }
  block(0, -8.05, 22.4, 0.6);

  // Café: a service window, warm striped awning, oak counter and terrace tables.
  box(-6.1, 1.51, -7.74, 7.8, 2.38, 0.11, colors.cream, architecture);
  glow(-6.1, 1.54, -7.665, 7.49, 2.06, 0.045, architecture);
  for (const x of [-9.88, -7.65, -4.55, -2.32])
    box(x, 1.54, -7.61, 0.095, 2.16, 0.06, colors.darkwood, architecture);
  box(-6.1, 0.72, -7.57, 7.8, 0.14, 0.24, colors.darkwood, architecture);
  box(-10.55, 1.06, -6.33, 0.21, 2.12, 3.28, colors.blush);
  block(-10.55, -6.33, 0.21, 3.28);
  box(-6.1, 3.08, -7.64, 8.24, 0.49, 0.25, colors.ink, architecture);
  // The cup emblem is geometry: readable without a canvas font or texture fetch.
  box(-6.24, 3.08, -7.482, 0.54, 0.23, 0.075, colors.cream, architecture);
  box(-5.91, 3.08, -7.474, 0.17, 0.15, 0.065, colors.cream, architecture);
  box(-6.19, 2.9, -7.457, 0.81, 0.045, 0.08, colors.cream, architecture);
  const awning = new THREE.Group();
  awning.position.set(-6.1, 2.79, -6.36);
  group.add(awning);
  for (let i = 0; i < 12; i++) {
    const x = -4.12 + i * 0.75,
      color = i % 2 ? '#eadfc4' : '#b56249';
    const strip = box(x, 0, 0, 0.735, 0.065, 2.48, color, awning);
    strip.rotation.x = 0.105;
    box(x, -0.235, 1.232, 0.735, 0.29, 0.055, color, awning);
  }
  for (const x of [-10.34, -1.86]) {
    box(x, 1.3, -5.12, 0.07, 2.6, 0.07, colors.darkwood);
    block(x, -5.12, 0.13, 0.13);
  }
  box(-6.3, 0.55, -6.61, 6.85, 1.02, 1.14, colors.ink);
  box(-6.3, 1.09, -6.61, 7.04, 0.14, 1.26, colors.wood);
  block(-6.3, -6.61, 7.04, 1.26);
  box(-8.42, 1.48, -6.76, 1.1, 0.63, 0.63, '#a6b3ad');
  box(-8.42, 1.39, -6.404, 0.93, 0.25, 0.08, colors.ink);
  glow(-8.09, 1.6, -6.352, 0.1, 0.1, 0.025);
  for (const x of [-5.7, -5.22, -4.74]) {
    cylinder(x, 1.27, -6.24, 0.1, 0.2, colors.cream);
    cylinder(x, 1.374, -6.24, 0.078, 0.011, colors.darkwood);
  }
  const terraceTable = (x: number, z: number) => {
    cylinder(x, 0.8, z, 0.73, 0.105, colors.wood);
    primitive('slim', x, 0.39, z, 0.075, 0.78, 0.075, colors.ink);
    cylinder(x + 0.21, 0.94, z, 0.09, 0.18, colors.cream);
    for (const dz of [-1.05, 1.05]) {
      box(x, 0.46, z + dz, 0.62, 0.11, 0.58, colors.sage);
      box(x, 0.74, z + dz + Math.sign(dz) * 0.24, 0.62, 0.58, 0.075, colors.sage);
      box(x, 0.24, z + dz, 0.39, 0.42, 0.36, colors.ink);
      block(x, z + dz, 0.64, 0.62);
    }
    block(x, z, 1.46, 1.46);
  };
  terraceTable(-8.55, 0.73);
  terraceTable(-4.45, 1.44);

  // An independent bookshop, open to the foreground. Two shelf bays and a low
  // display table leave the shop's central entrance and conversation aisle clear.
  box(5.15, 2.99, -7.65, 8.7, 0.6, 0.2, colors.ink, architecture);
  for (const [x, angle] of [
    [4.82, -0.12],
    [5.18, 0.12],
  ]) {
    const book = box(x, 2.98, -7.501, 0.38, 0.34, 0.07, colors.cream, architecture);
    book.rotation.z = angle;
  }
  box(5, 2.93, -7.46, 0.048, 0.41, 0.035, colors.brass, architecture);
  for (const x of [2.3, 7.52]) {
    box(x, 1.39, -7.42, 3.25, 2.29, 0.35, colors.darkwood);
    for (const y of [0.44, 1.18, 1.92]) {
      box(x, y, -7.19, 3.25, 0.09, 0.58, colors.wood);
      // Three blocks of bindings per bay read as book collections at both cameras.
      for (let i = 0; i < 3; i++)
        box(
          x - 0.96 + 0.96 * i,
          y + 0.3,
          -7.17,
          0.69,
          0.43 + (i % 2) * 0.09,
          0.31,
          [colors.paper, colors.book, colors.blue][i],
        );
    }
    block(x, -7.31, 3.3, 0.79);
  }
  box(9.85, 1.37, -6.05, 0.22, 2.74, 3.5, colors.sage);
  block(9.85, -6.05, 0.22, 3.5);
  box(8.23, 0.67, -4.74, 2.15, 0.18, 1.03, colors.wood);
  box(8.23, 0.33, -4.74, 1.82, 0.56, 0.66, colors.darkwood);
  for (let i = 0; i < 3; i++) {
    const display = box(
      7.6 + 0.62 * i,
      0.88,
      -4.74,
      0.49,
      0.28,
      0.57,
      [colors.book, colors.paper, colors.blue][i],
    );
    display.rotation.x = -0.18;
  }
  block(8.23, -4.74, 2.15, 1.03);
  box(2.1, 0.51, -5.88, 1.76, 0.94, 1.09, colors.sage);
  box(2.1, 1.02, -5.88, 1.9, 0.12, 1.21, colors.wood);
  block(2.1, -5.88, 1.9, 1.21);
  box(2.42, 1.18, -5.81, 0.4, 0.2, 0.3, colors.ink);

  // Pocket park: a gentle paving border, tiered fountain and seats around a
  // conversation clearing. Grass is level with the path; only props collide.
  box(7.3, 0.031, 3.53, 7.1, 0.035, 8.11, '#c8c6ae');
  box(7.3, 0.053, 3.53, 6.75, 0.017, 7.77, colors.lawn);
  box(4.69, 0.069, 3.55, 1.4, 0.013, 7.7, colors.sandstone);
  cylinder(7.43, 0.25, 2.42, 1.55, 0.41, '#aaa994');
  cylinder(7.43, 0.471, 2.42, 1.4, 0.06, colors.water);
  cylinder(7.43, 0.8, 2.42, 0.21, 0.7, '#bdb69a');
  cylinder(7.43, 1.11, 2.42, 0.63, 0.16, '#d4cbb1');
  cylinder(7.43, 1.2, 2.42, 0.54, 0.04, '#a8d3c7');
  block(7.43, 2.42, 3.1, 3.1);
  const bench = (x: number, z: number) => {
    box(x, 0.57, z, 2.33, 0.12, 0.65, colors.wood);
    box(x, 0.93, z - 0.27, 2.33, 0.57, 0.08, colors.wood);
    for (const dx of [-0.8, 0.8]) box(x + dx, 0.29, z, 0.12, 0.58, 0.62, colors.ink);
    block(x, z, 2.4, 0.76);
  };
  bench(7.6, 5.72);
  bench(-7.2, 5.91);
  const tree = (x: number, z: number, scale: number) => {
    cylinder(x, 0.2, z, 0.65, 0.33, colors.sandstone);
    primitive('slim', x, 1.11 * scale, z, 0.12 * scale, 2.1 * scale, 0.12 * scale, colors.darkwood);
    primitive('crown', x, 2.5 * scale, z, 0.92 * scale, 1.03 * scale, 0.91 * scale, colors.leaf);
    primitive(
      'crown',
      x + 0.3 * scale,
      2.83 * scale,
      z + 0.09,
      0.67 * scale,
      0.73 * scale,
      0.69 * scale,
      colors.leafLight,
    );
    block(x, z, 1.3, 1.3);
  };
  tree(10.18, 5.57, 0.85);
  tree(10.21, -0.54, 0.91);
  tree(-9.66, 4.25, 1.0);

  const streetLamp = (x: number, z: number) => {
    primitive('slim', x, 1.5, z, 0.055, 3, 0.055, colors.ink);
    box(x, 3.04, z, 0.49, 0.11, 0.49, colors.ink);
    glow(x, 2.82, z, 0.29, 0.35, 0.29);
    primitive('cone', x, 3.2, z, 0.38, 0.31, 0.38, colors.ink);
    block(x, z, 0.24, 0.24);
  };
  streetLamp(-1.82, 3.78);
  streetLamp(3.52, -0.64);
  streetLamp(9.8, 7.44);
  // Suspended cafe bulbs are static emissive geometry; no point-light cost.
  const cable = box(-6.2, 2.89, -3.77, 8.6, 0.035, 0.035, colors.darkwood);
  cable.castShadow = false;
  for (let i = 0; i < 7; i++) glow(-9.83 + i * 1.21, 2.76, -3.77, 0.105, 0.16, 0.105);
  // A low neighborhood noticeboard brings the foreground back into the scene.
  box(-3.45, 0.76, 5.16, 1.2, 1.45, 0.19, colors.wood);
  box(-3.45, 0.87, 5.278, 1.03, 1.03, 0.025, colors.ink);
  box(-3.63, 1.02, 5.299, 0.38, 0.46, 0.012, colors.paper);
  box(-3.16, 0.69, 5.299, 0.28, 0.34, 0.012, colors.blush);
  block(-3.45, 5.16, 1.2, 0.28);

  // The homeward exit is an open arrival zone, deliberately free of an arch,
  // gate or wall that could hide the player when the camera rotates.
  box(0, 0.063, 7.19, 2.38, 0.016, 1.2, colors.ink);
  for (const x of [-0.62, 0, 0.62]) box(x, 0.076, 7.44, 0.34, 0.011, 0.08, colors.cream);
  const stations: NeighborhoodStation[] = [
    {
      id: 'city-cafe',
      name: 'Café Afterglow',
      x: -6.1,
      z: -2.62,
      color: '#d8976e',
      hint: 'Coffee, plans & a table for two',
    },
    {
      id: 'city-bookshop',
      name: 'Second Chapter',
      x: 4.58,
      z: -4.87,
      color: '#90aaa4',
      hint: 'Browse books & follow your curiosity',
    },
    {
      id: 'city-park',
      name: 'Willow Square',
      x: 4.7,
      z: 3.63,
      color: '#a5be86',
      hint: 'A walk, a breath & a proper conversation',
    },
    {
      id: 'city-home',
      name: 'Back to your apartment',
      x: 0,
      z: 7,
      color: '#d4bc8a',
      hint: 'Take the evening home',
    },
  ];
  return {
    group,
    obstacles,
    stations,
    lamps,
    gatherings: {
      cafe: { x: -6.1, z: -2.62 },
      bookshop: { x: 4.58, z: -4.87 },
      park: { x: 4.7, z: 3.63 },
    },
  };
}
