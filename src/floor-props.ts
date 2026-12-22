import * as THREE from 'three';

/** A view adapter only: incident timing and rewards belong to the simulation. */
export type FloorVisualState = {
  incident: {
    /** The destination of the CURRENT step, including collect and deliver. */
    station: string;
    /** Underlying fault destination. Keeps the faulty machine visible while fetching. */
    target?: string;
    kind: 'circuit' | 'sequence' | 'signal';
    status: 'collect' | 'repair' | 'deliver' | 'helper';
    remaining: number;
  } | null;
  carrying: boolean;
  completed: number;
  tier: number;
  upgrades: string[];
  active: boolean;
};

const STATION: Record<string, readonly [number, number]> = {
  desk: [-4.8, 1.55],
  coffee: [-8.25, 5.55],
  water: [-10.1, 2.8],
  printer: [8.6, 1.05],
  meeting: [6.1, -1.45],
  lounge: [5.7, 4.2],
  archive: [0.6, -6.35],
  boss: [-8.8, -5.15],
  exit: [0, 7.7],
};
// Appliance anchors are deliberately different from unobstructed interaction points.
const APPLIANCE: Record<string, readonly [number, number, number]> = {
  desk: [-4.9, 2.18, -0.86],
  printer: [9.13, 1.62, -0.2],
  meeting: [6.4, 1.56, -4.28],
  archive: [0.05, 2.46, -7.89],
  coffee: [-9.65, 2.05, 7.3],
  water: [-10.72, 2.26, 1.6],
  lounge: [6.15, 1.08, 5.56],
  boss: [-8.8, 2.05, -6.23],
};

/**
 * Original low-poly incident props. Add `group` to the studio and `carried` to
 * player.root without further transforms. All movable descendants carry keep.
 * Exactly five reusable geometries; no image assets, shaders, lights, or DOM.
 */
export function createFloorProps() {
  const group = new THREE.Group(),
    carried = new THREE.Group();
  group.name = 'live-office-props';
  carried.name = 'carried-toolcase';
  group.userData.keep = carried.userData.keep = true;
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  const diamondGeo = new THREE.OctahedronGeometry(1, 0);
  const ringGeo = new THREE.RingGeometry(0.59, 0.66, 32);
  const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
  const geometries = [boxGeo, cylinderGeo, diamondGeo, ringGeo, sphereGeo];
  const mats: THREE.Material[] = [];
  const standard = (color: string, metalness = 0) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness });
    mats.push(m);
    return m;
  };
  const basic = (color: string) => {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    mats.push(m);
    return m;
  };
  const ink = standard('#304e4c'),
    sage = standard('#759990'),
    cream = standard('#efeadb');
  const orange = standard('#d87950'),
    paper = standard('#fff4d9'),
    brass = standard('#d4ad59', 0.26);
  const dark = standard('#263e3d'),
    blue = standard('#598499'),
    wood = standard('#bd9670');
  const green = basic('#8ae0b7'),
    amber = basic('#ffd174'),
    red = basic('#ee815b');
  const mint = basic('#bbedd6');

  const mesh = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.castShadow = geometry !== ringGeo;
    m.receiveShadow = true;
    m.userData.keep = true;
    parent.add(m);
    return m;
  };
  const box = (
    p: THREE.Object3D,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => mesh(p, boxGeo, m, x, y, z, w, h, d);
  const cylinder = (
    p: THREE.Object3D,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
  ) => mesh(p, cylinderGeo, m, x, y, z, r, h, r);
  const subgroup = (parent = group) => {
    const g = new THREE.Group();
    g.userData.keep = true;
    parent.add(g);
    return g;
  };

  // A proper handled, latched case, held beside the player's right hand.
  carried.position.set(0.42, 0.59, 0.025);
  box(carried, ink, 0, 0, 0, 0.22, 0.35, 0.49);
  box(carried, sage, 0.116, 0, 0, 0.019, 0.31, 0.44);
  box(carried, dark, 0, 0.135, 0, 0.235, 0.025, 0.49);
  for (const z of [-0.155, 0.155]) box(carried, brass, 0.132, 0.123, z, 0.018, 0.074, 0.054);
  for (const z of [-0.092, 0.092]) box(carried, brass, 0, 0.205, z, 0.045, 0.083, 0.036);
  box(carried, dark, 0, 0.249, 0, 0.063, 0.042, 0.218);
  box(carried, cream, 0.132, -0.033, 0, 0.013, 0.055, 0.19);
  box(carried, cream, 0.133, -0.031, 0, 0.013, 0.146, 0.045);
  carried.visible = false;

  // Supply case sits on existing archive furniture, never in a walking lane.
  const supply = subgroup();
  supply.name = 'archive-supply-case';
  supply.position.set(-0.35, 2.11, -7.89);
  box(supply, ink, 0, 0, 0, 0.94, 0.24, 0.55);
  box(supply, sage, 0, 0.139, 0, 0.97, 0.038, 0.57);
  for (const x of [-0.27, 0.27]) box(supply, brass, x, 0.055, 0.289, 0.09, 0.095, 0.035);
  box(supply, dark, 0, 0.214, 0, 0.35, 0.037, 0.09);
  for (const x of [-0.147, 0.147]) box(supply, dark, x, 0.178, 0, 0.045, 0.08, 0.07);
  box(supply, cream, 0, -0.017, 0.287, 0.2, 0.04, 0.015);
  box(supply, cream, 0, -0.017, 0.289, 0.04, 0.145, 0.015);

  // The objective beacon remains flat enough to walk through and never hides a character.
  const beacon = subgroup();
  beacon.name = 'live-objective-beacon';
  const ring = mesh(beacon, ringGeo, green, 0, 0.105, 0, 1, 1, 1);
  ring.rotation.x = -Math.PI / 2;
  const chevrons: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const m = box(beacon, green, Math.cos(a) * 0.78, 0.112, Math.sin(a) * 0.78, 0.085, 0.023, 0.2);
    m.rotation.y = -a;
    chevrons.push(m);
  }
  const beaconDiamond = mesh(beacon, diamondGeo, green, 0, 0.53, 0, 0.115, 0.18, 0.115);
  beacon.visible = false;

  // A physical fault has paper, sparks, or interrupted signal bars, plus a warning flag.
  const fault = subgroup();
  fault.name = 'active-machine-fault';
  const paperPlume = subgroup(fault),
    sparks = subgroup(fault),
    signal = subgroup(fault);
  const sheets: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const leaf = box(paperPlume, paper, (i - 1) * 0.2, i * 0.17, 0.08, 0.31, 0.013, 0.39);
    leaf.rotation.set(0.25 + i * 0.18, (i - 1) * 0.39, (i - 1) * 0.22);
    sheets.push(leaf);
    const line = box(paperPlume, ink, (i - 1) * 0.2, i * 0.17 + 0.018, 0.08, 0.19, 0.012, 0.023);
    line.rotation.copy(leaf.rotation);
  }
  const sparkMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = box(
      sparks,
      amber,
      (i % 2 ? 1 : -1) * (0.16 + (i % 3) * 0.08),
      0.13 + (i >> 1) * 0.22,
      0.08,
      0.04,
      0.17,
      0.035,
    );
    m.rotation.z = (i % 2 ? -1 : 1) * 0.7;
    sparkMeshes.push(m);
  }
  const signalBars: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++)
    signalBars.push(
      box(
        signal,
        i === 1 ? red : mint,
        (i - 1) * 0.18,
        0.06 + i * 0.08,
        0.05,
        0.1,
        0.14 + i * 0.16,
        0.07,
      ),
    );
  const flag = subgroup(fault);
  flag.position.set(0.58, 0.24, 0.025);
  const warningPlate = mesh(flag, diamondGeo, amber, 0, 0, 0, 0.19, 0.23, 0.038);
  box(flag, ink, 0, 0.038, 0.042, 0.035, 0.16, 0.012);
  box(flag, ink, 0, -0.085, 0.042, 0.04, 0.04, 0.012);
  fault.visible = false;

  // Your current work is represented by a real clipboard at the desk's free front corner.
  const proof = subgroup();
  proof.name = 'desk-work-proof';
  proof.position.set(-4.02, 1.14, 0.06);
  proof.rotation.y = -0.11;
  box(proof, ink, 0, 0.02, 0, 0.35, 0.028, 0.29);
  box(proof, paper, 0, 0.041, 0, 0.29, 0.009, 0.23);
  box(proof, brass, 0, 0.053, -0.114, 0.14, 0.02, 0.035);
  const checks: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++)
    checks.push(box(proof, sage, -0.02, 0.05, -0.06 + i * 0.055, 0.185, 0.011, 0.023));

  // A small award shelf above the existing meeting board changes as the player succeeds.
  const honors = subgroup();
  honors.name = 'floor-achievement-display';
  box(honors, wood, 10.3, 2.822, -5.735, 2.31, 0.08, 0.36);
  const awards: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const award = subgroup(honors);
    award.position.set(9.68 + i * 0.62, 2.895, -5.73);
    box(award, ink, 0, 0, 0, 0.31, 0.06, 0.24);
    cylinder(award, brass, 0, 0.115, 0, 0.028, 0.21);
    mesh(
      award,
      diamondGeo,
      i === 0 ? sage : i === 1 ? brass : orange,
      0,
      0.275,
      0,
      0.13,
      0.15,
      0.095,
    );
    awards.push(award);
    award.visible = false;
  }

  // Functional upgrades change actual appliances rather than creating collision obstacles.
  const printerUpgrade = subgroup();
  printerUpgrade.name = 'printer-feed-upgrade';
  printerUpgrade.position.set(9.13, 1.54, -0.57);
  box(printerUpgrade, ink, 0, 0, 0, 0.94, 0.115, 0.46);
  box(printerUpgrade, cream, 0, 0.08, 0.035, 0.74, 0.06, 0.32);
  for (const x of [-0.43, 0.43]) box(printerUpgrade, sage, x, 0.14, -0.015, 0.035, 0.23, 0.43);
  box(printerUpgrade, green, 0.34, 0.021, 0.242, 0.074, 0.025, 0.012);
  printerUpgrade.visible = false;

  const networkUpgrade = subgroup();
  networkUpgrade.name = 'meeting-utility-kit';
  networkUpgrade.position.set(6.95, 1.19, -4.29);
  box(networkUpgrade, cream, 0, 0, 0, 0.47, 0.12, 0.29);
  box(networkUpgrade, ink, 0, -0.014, 0.157, 0.38, 0.065, 0.018);
  for (const x of [-0.17, 0.17]) box(networkUpgrade, ink, x, 0.18, -0.09, 0.034, 0.36, 0.034);
  for (const x of [-0.075, 0.075]) box(networkUpgrade, green, x, 0.01, 0.169, 0.05, 0.019, 0.012);
  networkUpgrade.visible = false;

  const workflowUpgrade = subgroup();
  workflowUpgrade.name = 'archive-backup-upgrade';
  workflowUpgrade.position.set(0.32, 1.84, -7.384);
  box(workflowUpgrade, ink, 0, 0, 0, 0.46, 0.18, 0.08);
  box(workflowUpgrade, mint, 0, 0.012, 0.049, 0.37, 0.102, 0.018);
  for (const x of [-0.11, 0.02, 0.12])
    box(workflowUpgrade, ink, x, 0.016, 0.064, 0.027, 0.064, 0.012);
  workflowUpgrade.visible = false;

  // Higher status adds a compact angled task screen. It sits above the rear desk edge.
  const deskScreen = subgroup();
  deskScreen.name = 'senior-desk-screen';
  deskScreen.position.set(-5.95, 1.14, -0.94);
  deskScreen.rotation.y = 0.3;
  box(deskScreen, ink, 0, 0.023, 0, 0.28, 0.036, 0.17);
  box(deskScreen, ink, 0, 0.18, 0, 0.047, 0.3, 0.04);
  box(deskScreen, blue, 0, 0.346, 0, 0.4, 0.34, 0.055);
  box(deskScreen, mint, 0, 0.354, 0.034, 0.334, 0.262, 0.012);
  box(deskScreen, ink, 0, 0.401, 0.043, 0.245, 0.028, 0.012);
  box(deskScreen, sage, -0.056, 0.323, 0.043, 0.134, 0.026, 0.012);
  deskScreen.visible = false;

  // A brass desktop fan adds gentle mechanical movement to the archive's existing shelf.
  const fan = subgroup();
  fan.name = 'archive-desk-fan';
  fan.position.set(1.95, 1.99, -7.87);
  cylinder(fan, ink, 0, 0.025, 0, 0.17, 0.04);
  box(fan, brass, 0, 0.2, 0, 0.047, 0.35, 0.045);
  const fanGuard = mesh(fan, ringGeo, ink, 0, 0.47, 0.01, 0.37, 0.37, 0.37);
  const fanRotor = subgroup(fan);
  fanRotor.position.set(0, 0.47, 0.018);
  const bladeA = box(fanRotor, brass, 0, 0, 0, 0.37, 0.064, 0.019);
  bladeA.rotation.z = 0.25;
  const bladeB = box(fanRotor, brass, 0, 0, 0, 0.37, 0.064, 0.019);
  bladeB.rotation.z = Math.PI / 2 + 0.25;
  mesh(fanRotor, sphereGeo, sage, 0, 0, 0.025, 0.06, 0.06, 0.035);
  fanGuard.castShadow = false;

  let disposed = false;
  const update = (state: FloorVisualState, time: number) => {
    if (disposed) return;
    group.visible = state.active;
    carried.visible = state.active && state.carrying;
    if (!state.active) return;
    const t = Number.isFinite(time) ? time : 0;
    const tier = Math.max(0, Math.min(3, Math.floor(state.tier)));
    for (let i = 0; i < awards.length; i++) awards[i].visible = tier > i;
    deskScreen.visible = tier >= 2;
    printerUpgrade.visible = state.upgrades.includes('print-care');
    networkUpgrade.visible = state.upgrades.includes('utility-kit');
    workflowUpgrade.visible = state.upgrades.includes('safe-backup');
    for (let i = 0; i < checks.length; i++) checks[i].material = state.completed > i ? sage : cream;
    fanRotor.rotation.z = t * (workflowUpgrade.visible ? 4.2 : 2.4);
    carried.rotation.z = Math.sin(t * 3) * 0.026;
    const incident = state.incident;
    const station = incident ? STATION[incident.station] : undefined;
    beacon.visible = !!station;
    fault.visible = !!incident;
    if (!incident) return;
    if (station) {
      beacon.position.set(station[0], 0, station[1]);
      const urgent = incident.remaining > 0 && incident.remaining < 45;
      const color = urgent
        ? red
        : incident.status === 'repair'
          ? amber
          : incident.status === 'helper'
            ? mint
            : green;
      ring.material = color;
      beaconDiamond.material = color;
      for (const chevron of chevrons) chevron.material = color;
      const pulse = 1 + Math.sin(t * (urgent ? 6 : 2.5)) * 0.047;
      ring.scale.setScalar(pulse);
      beaconDiamond.position.y = 0.5 + Math.sin(t * 2.5) * 0.07;
      beaconDiamond.rotation.y = t * 0.85;
    }
    const appliance = APPLIANCE[incident.target ?? incident.station];
    if (!appliance) {
      fault.visible = false;
      return;
    }
    fault.position.set(appliance[0], appliance[1], appliance[2]);
    paperPlume.visible = incident.kind === 'sequence';
    sparks.visible = incident.kind === 'circuit';
    signal.visible = incident.kind === 'signal';
    warningPlate.material = Math.sin(t * 4) > 0.1 ? amber : orange;
    flag.position.y = 0.24 + Math.sin(t * 2) * 0.032;
    for (let i = 0; i < sheets.length; i++)
      sheets[i].rotation.z = (i - 1) * 0.22 + Math.sin(t * 3 + i) * 0.06;
    for (let i = 0; i < sparkMeshes.length; i++)
      sparkMeshes[i].visible = Math.sin(t * 9 + i * 1.8) > -0.15;
    for (let i = 0; i < signalBars.length; i++)
      signalBars[i].material = i === 1 && Math.sin(t * 3.4) < 0.2 ? dark : mint;
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    carried.removeFromParent();
    for (const g of geometries) g.dispose();
    for (const m of mats) m.dispose();
    group.clear();
    carried.clear();
  };
  // Keep the adapter dormant until the caller supplies live simulation state.
  group.visible = false;
  return { group, carried, update, dispose };
}
