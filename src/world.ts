import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FloorEngine } from './floor-engine';
import { createFloorProps, type FloorVisualState } from './floor-props';
import type { HomePose } from './home-scenes';
import { createNeighborhood } from './neighborhood';
import type { Person } from './personal-life';
import { CAST, STORIES } from './shared-moments';
import { SoftwareRenderer } from './software-renderer';

export type Station = {
  id: string;
  name: string;
  x: number;
  z: number;
  color: string;
  hint: string;
};
export const STATIONS: Station[] = [
  { id: 'desk', name: 'Your desk', x: -4.8, z: 1.55, color: '#ee744b', hint: 'Inbox & reports' },
  { id: 'coffee', name: 'Coffee bar', x: -8.25, z: 5.55, color: '#c49568', hint: 'A fresh start' },
  { id: 'water', name: 'Water cooler', x: -10.1, z: 2.8, color: '#75b7c1', hint: 'Stay hydrated' },
  { id: 'printer', name: 'Print station', x: 8.6, z: 1.05, color: '#adb9c7', hint: 'Make it work' },
  {
    id: 'meeting',
    name: 'Meeting room',
    x: 6.1,
    z: -1.45,
    color: '#76957a',
    hint: 'Make your point',
  },
  {
    id: 'lounge',
    name: 'The lounge',
    x: 5.7,
    z: 4.2,
    color: '#d7a45f',
    hint: 'Lunch & conversation',
  },
  {
    id: 'archive',
    name: 'The archive',
    x: 0.6,
    z: -6.35,
    color: '#c5a697',
    hint: 'Everything in its place',
  },
  { id: 'boss', name: 'Manager', x: -8.8, z: -5.15, color: '#c6b666', hint: 'A little direction' },
  { id: 'exit', name: 'Head home', x: 0, z: 7.7, color: '#91b4a0', hint: 'Call it a day' },
];

export type CameraMode = 'overhead' | 'follow';
export type Department = 'studio' | 'operations' | 'terrace';
export type PlayerActivity = 'idle' | 'typing' | 'coffee' | 'carry' | 'rest' | 'repair' | HomePose;
export type RoomStyle = {
  layout: 'classic' | 'window' | 'social';
  palette: 'sage' | 'clay' | 'ink';
  desk: 'minimal' | 'creative' | 'focused';
};
export type CoworkerRoutine = {
  id: string;
  station: string;
  activity: string;
  mood: string | number;
};
/** Presentation only. The simulation owns encounter timing, discoveries and consequences. */
export type OverheardScene = { id: string; station: string; participants: string[] };
const STUDIO_ELEVATOR: Station = {
  id: 'department-exit',
  name: 'Elevator',
  x: 10.65,
  z: 3.15,
  color: '#91b4a0',
  hint: 'Studio, operations & rooftop',
};
const DEPARTMENT_STATIONS: Record<'operations' | 'terrace', Station[]> = {
  operations: [
    {
      id: 'ops-dispatch',
      name: 'Dispatch desk',
      x: -4.2,
      z: 0.95,
      color: '#ca9764',
      hint: 'Deliveries & incidents',
    },
    {
      id: 'ops-review',
      name: 'Project wall',
      x: 4.4,
      z: -3.6,
      color: '#82a7ad',
      hint: 'Review the pipeline',
    },
    {
      id: 'ops-coffee',
      name: 'Operations coffee',
      x: 6,
      z: 3.15,
      color: '#b49a74',
      hint: 'Catch your breath',
    },
    {
      id: 'department-exit',
      name: 'Elevator · studio',
      x: 0,
      z: 5.05,
      color: '#91b4a0',
      hint: 'Return to your floor',
    },
  ],
  terrace: [
    {
      id: 'terrace-bench',
      name: 'City-view bench',
      x: -0.8,
      z: -3.7,
      color: '#dbb774',
      hint: 'A moment outside',
    },
    {
      id: 'terrace-garden',
      name: 'Rooftop garden',
      x: -6.35,
      z: 0.3,
      color: '#83a483',
      hint: 'Room to breathe',
    },
    {
      id: 'terrace-coffee',
      name: 'Rooftop table',
      x: 3.88,
      z: 2.3,
      color: '#c99069',
      hint: 'Coffee with a view',
    },
    {
      id: 'department-exit',
      name: 'Elevator · studio',
      x: 0,
      z: 5.05,
      color: '#91b4a0',
      hint: 'Return to your floor',
    },
  ],
};
type HomePart = { group: THREE.Group; blocks: Rect[]; pivotX: number; pivotZ: number };
type Rect = { x: number; z: number; w: number; d: number };
type Character = {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  body: THREE.Group;
  shirt: THREE.MeshStandardMaterial;
  phase: number;
  seated?: boolean;
};
type NPC = Character & {
  id: string;
  origin: THREE.Vector3;
  route?: THREE.Vector3[];
  routeIndex: number;
  speed: number;
  routine?: CoworkerRoutine;
  routineSignature?: string;
  moodMarker?: THREE.Mesh;
  speechMarker?: THREE.Group;
  overheard?: boolean;
  mug?: THREE.Group;
  folder?: THREE.Group;
  arrivalYaw?: number;
  seatedAtOrigin: boolean;
};

const PALETTE = {
  oak: '#cba47c',
  oakLight: '#d8b58c',
  oakDark: '#b08661',
  forest: '#32594e',
  teal: '#547b70',
  ink: '#263c36',
  cream: '#f4eee2',
  paper: '#fffcf2',
  orange: '#e6764e',
  gold: '#ddb65e',
  steel: '#899b98',
  mint: '#adc6b8',
  wall: '#e7e5d9',
  dark: '#26332f',
  blue: '#8caeba',
};

/** A complete procedural cutaway world. World X/Z are used by manualMove; use
 * screenMovement() to convert keyboard/joystick screen directions into those axes. */
export class OfficeWorld {
  public renderer: THREE.WebGLRenderer | SoftwareRenderer;
  private scene = new THREE.Scene();
  private overheadCamera = new THREE.OrthographicCamera(-18, 18, 13, -13, 0.1, 150);
  private softwareFollowCamera = new THREE.OrthographicCamera(-8, 8, 5.4, -5.4, 0.1, 150);
  private followCamera = new THREE.PerspectiveCamera(48, 1, 0.15, 150);
  private camera: THREE.OrthographicCamera | THREE.PerspectiveCamera = this.overheadCamera;
  private cameraMode: CameraMode = 'overhead';
  private playerActivity: PlayerActivity = 'idle';
  private standingPosition: THREE.Vector3 | null = null;
  private playerMug = new THREE.Group();
  private playerFolder = new THREE.Group();
  private department: Department = 'studio';
  private operations = new THREE.Group();
  private terrace = new THREE.Group();
  private operationsObstacles: Rect[] = [];
  private terraceObstacles: Rect[] = [];
  private homeParts = new Map<string, HomePart>();
  private homeBaseObstacles: Rect[] = [];
  private homeStations: Station[] = [];
  private roomStyle: RoomStyle = { layout: 'classic', palette: 'sage', desk: 'minimal' };
  private roomSignature = '';
  private deskDecor = new THREE.Group();
  private storedDecor: string[] = [];
  private bedDecor = new THREE.Group();
  private kitchenDecor = new THREE.Group();
  private office = new THREE.Group();
  private home = new THREE.Group();
  private player: Character;
  private npcs: NPC[] = [];
  private overheardScene: OverheardScene | null = null;
  private overheardSignature = '';
  private departmentWorkers: Character[] = [];
  private materials = new Map<string, THREE.MeshStandardMaterial>();
  private textures: THREE.Texture[] = [];
  private picks: THREE.Object3D[] = [];
  private rings: { station: Station; ring: THREE.Mesh; dot: THREE.Mesh }[] = [];
  private decor = new THREE.Group();
  private homeDecor = new THREE.Group();
  private decorSignature = '';
  private sun: THREE.DirectionalLight;
  private ambient: THREE.HemisphereLight;
  private obstacles: Rect[] = [];
  private officeObstacles: Rect[] = [];
  private homeObstacles: Rect[] = [];
  private isHome = false;
  private isNeighborhood = false;
  private neighborhoodData = createNeighborhood();
  private eveningActors = new Map<string, Character>();
  private cityResidents: Character[] = [];
  private eveningCastSignature = '';
  private mementoGroup = new THREE.Group();
  private mementoSignature = '';
  private personalHome = new THREE.Group();
  private shelfObjects = new Map<Person, THREE.Group>();
  private shelfStations: Station[] = [];
  private visit: { person: Person; station: 'coffee' | 'lounge'; talking: boolean } | null = null;
  private rememberedCamera: { mode: CameraMode; yaw: number; zoom: number } | null = null;
  private personalHomeSignature = '';
  private homeTools = new Map<HomePose, THREE.Group>();
  private growing = new THREE.Group();
  private growth = -2;
  private cat: THREE.Group | null = null;
  private catTail: THREE.Mesh | null = null;
  private catBond = 0;
  private floorProps = createFloorProps();
  private floorVisual: FloorVisualState = {
    incident: null,
    carrying: false,
    completed: 0,
    tier: 0,
    upgrades: [],
    active: false,
  };
  private path: THREE.Vector3[] = [];
  private targetMarker = new THREE.Group();
  private markerLife = 0;
  private yaw = 0.72;
  private zoomLevel = 1;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03);
  private grid: boolean[] = [];
  private cell = 0.4;
  private cols = 57;
  private rows = 42;
  private minX = -11.4;
  private minZ = -8.4;
  private maxX = 11.4;
  private maxZ = 8.4;
  private cameraTarget = new THREE.Vector3(0, 0.6, 0);
  private hoverStation = '';
  private disposed = false;
  private playerMoving = false;
  private time = 540;
  private clockHands: THREE.Group[] = [];
  private width = 1;
  private height = 1;
  private pointerMove = (e: PointerEvent) => {
    this.hoverStation = this.pick(e.clientX, e.clientY)?.station?.id ?? '';
  };
  private pointerLeave = () => {
    this.hoverStation = '';
  };

  constructor(private canvas: HTMLCanvasElement) {
    // A null WebGL context is common in cloud browsers. Probe first so Three does not
    // emit an initialization error, and keep the original canvas and its input events.
    const attributes: WebGLContextAttributes = {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    };
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', attributes);
    } catch {
      /* Software rendering remains available. */
    }
    if (gl) {
      try {
        this.renderer = new THREE.WebGLRenderer({
          canvas,
          context: gl,
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        });
      } catch {
        this.renderer = new SoftwareRenderer(canvas);
      }
    } else this.renderer = new SoftwareRenderer(canvas);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color('#e7e6da');
    this.scene.fog = new THREE.Fog('#e7e6da', 65, 120);
    this.ambient = new THREE.HemisphereLight('#fff7e7', '#738d82', 2.5);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight('#fff0ca', 3.3);
    this.sun.position.set(2, 19, -11);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -22;
    this.sun.shadow.camera.right = 22;
    this.sun.shadow.camera.top = 18;
    this.sun.shadow.camera.bottom = -18;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 60;
    this.sun.shadow.normalBias = 0.045;
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun);
    const fill = new THREE.DirectionalLight('#dce9ef', 1.1);
    fill.position.set(-12, 9, 13);
    this.scene.add(fill);
    this.scene.add(this.office, this.home, this.operations, this.terrace);
    this.buildOffice();
    this.buildHome();
    this.buildDepartments();
    this.home.visible = false;
    this.operations.visible = false;
    this.terrace.visible = false;
    this.scene.add(this.neighborhoodData.group);
    this.neighborhoodData.group.visible = false;
    this.bake(this.neighborhoodData.group);
    for (const station of this.neighborhoodData.stations)
      this.makeStation(station, this.neighborhoodData.group);
    this.label(
      this.neighborhoodData.group,
      'AFTERGLOW',
      -6.1,
      3.65,
      -6.55,
      3.6,
      0.42,
      '#f7dfad',
      '#395256',
    );
    this.label(
      this.neighborhoodData.group,
      'SECOND CHAPTER',
      4.65,
      3.3,
      -7.3,
      3.4,
      0.34,
      '#f7dfad',
      '#395256',
    );
    const colors = ['#cf7860', '#608daa', '#c6a44d', '#9275a6'];
    for (const [i, id] of ['maya', 'theo', 'jules', 'leon'].entries()) {
      const c = this.character(
        colors[i],
        ['#d5a17b', '#dca984', '#966d50', '#c49a79'][i],
        ['#503c31', '#3c3735', '#4f3a29', '#322b29'][i],
        i + 1,
        true,
      );
      c.root.visible = false;
      this.neighborhoodData.group.add(c.root);
      this.eveningActors.set(id, c);
    }
    const resident = this.character('#a1a98e', '#b78965', '#433b36', 6, true);
    resident.root.position.set(0, 0.04, 2);
    this.neighborhoodData.group.add(resident.root);
    this.cityResidents.push(resident);
    this.home.add(this.mementoGroup);
    this.office.add(this.decor, this.deskDecor);
    this.home.add(this.homeDecor, this.bedDecor, this.kitchenDecor);
    this.player = this.character('#e6764e', '#dba47f', '#493b32', 0);
    this.player.root.position.set(-3.4, 0.04, 3.5);
    this.scene.add(this.player.root);
    this.office.add(this.floorProps.group);
    this.player.root.add(this.floorProps.carried);
    this.mug(this.playerMug, 0, -0.47, 0.045, PALETTE.orange);
    this.player.rightArm.add(this.playerMug);
    this.playerMug.visible = false;
    this.box(this.playerFolder, 0.08, -0.32, 0.09, 0.42, 0.56, 0.07, PALETTE.gold);
    this.box(this.playerFolder, 0.08, -0.29, 0.136, 0.34, 0.39, 0.016, PALETTE.paper, false);
    this.box(this.playerFolder, -0.03, -0.13, 0.149, 0.1, 0.035, 0.012, PALETTE.forest, false);
    this.player.leftArm.add(this.playerFolder);
    this.playerFolder.visible = false;
    this.createHomeTools();
    this.makeTargetMarker();
    this.obstacles = this.officeObstacles;
    this.rebuildGrid();
    canvas.addEventListener('pointermove', this.pointerMove, { passive: true });
    canvas.addEventListener('pointerleave', this.pointerLeave);
    this.resize();
    this.setTime(540);
    this.applyHomeLayout();
    this.setRoomStyle(this.roomStyle);
  }

  private material(color: string, roughness = 0.8, metalness = 0) {
    const key = `${color}/${roughness}/${metalness}`;
    let mat = this.materials.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.materials.set(key, mat);
    }
    return mat;
  }
  private mesh(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    color: string | THREE.Material,
    x: number,
    y: number,
    z: number,
    shadow = true,
  ) {
    const m = new THREE.Mesh(geometry, typeof color === 'string' ? this.material(color) : color);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  private box(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string | THREE.Material,
    shadow = true,
  ) {
    return this.mesh(parent, new THREE.BoxGeometry(w, h, d), color, x, y, z, shadow);
  }
  private cyl(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    rt: number,
    rb: number,
    h: number,
    color: string,
    segments = 12,
  ) {
    return this.mesh(parent, new THREE.CylinderGeometry(rt, rb, h, segments), color, x, y, z);
  }
  private sphere(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    r: number,
    color: string,
    scale?: number[],
  ) {
    const m = this.mesh(parent, new THREE.SphereGeometry(r, 10, 8), color, x, y, z);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    return m;
  }
  private rod(
    parent: THREE.Object3D,
    a: THREE.Vector3,
    b: THREE.Vector3,
    radius: number,
    color: string,
  ) {
    const delta = b.clone().sub(a),
      m = this.cyl(
        parent,
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
        (a.z + b.z) / 2,
        radius,
        radius,
        delta.length(),
        color,
        6,
      );
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return m;
  }
  private label(
    parent: THREE.Object3D,
    text: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    bg = PALETTE.forest,
    fg = PALETTE.cream,
    font = '700',
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = Math.max(96, Math.round((1024 * h) / w));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = canvas.height * 0.5;
    ctx.font = `${font} ${size}px Arial, sans-serif`;
    while (ctx.measureText(text).width > 920 && size > 12) {
      size -= 2;
      ctx.font = `${font} ${size}px Arial, sans-serif`;
    }
    ctx.fillText(text, 512, canvas.height / 2 + 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.push(texture);
    const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 });
    const plane = this.mesh(parent, new THREE.PlaneGeometry(w, h), mat, x, y, z, false);
    plane.userData.keep = true;
    return plane;
  }
  private block(x: number, z: number, w: number, d: number) {
    this.obstacles.push({ x, z, w, d });
  }

  private buildOffice() {
    const o = this.office;
    this.obstacles = this.officeObstacles;
    this.box(o, 0, -0.33, 0, 24.4, 0.65, 18.4, '#aaa58e');
    this.box(o, 0, -0.06, 0, 24, 0.14, 18, PALETTE.oak);
    // Narrow alternating planks keep a convincing wood scale without a texture download.
    const wood = [PALETTE.oak, PALETTE.oakLight, '#c6a27d', '#d2b089', '#bc9972'];
    for (let row = 0; row < 38; row++) {
      const z = -8.76 + row * 0.47;
      for (let col = 0; col < 6; col++) {
        let x = -10 + col * 4 + (row % 2 ? 2 : 0);
        let w = 3.97;
        if (x > 11) {
          x = 11;
          w = 1.97;
        }
        if (x > 12) continue;
        this.box(o, x, 0.019, z, w, 0.025, 0.453, wood[(row * 7 + col * 3) % wood.length], false);
      }
      if (row % 2) this.box(o, -11, 0.019, z, 1.97, 0.025, 0.453, wood[row % wood.length], false);
    }
    // Back and west walls create a dollhouse silhouette; open foreground keeps every station visible.
    this.box(o, 0, 1.9, -9, 24.4, 3.8, 0.22, PALETTE.wall);
    this.box(o, -12, 1.9, 0, 0.22, 3.8, 18, PALETTE.wall);
    this.box(o, 0, 0.15, -8.85, 24, 0.3, 0.12, PALETTE.forest);
    this.box(o, -11.86, 0.15, 0, 0.13, 0.3, 18, PALETTE.forest);
    this.box(o, -12, 3.83, 0, 0.3, 0.1, 18.25, PALETTE.cream);
    this.box(o, 0, 3.83, -9, 24.4, 0.1, 0.3, PALETTE.cream);
    this.label(
      o,
      'OFFICE HOURS',
      -7.9,
      2.95,
      -8.86,
      5.5,
      0.75,
      PALETTE.wall,
      PALETTE.forest,
      '800',
    );
    this.label(
      o,
      'MAKE A LITTLE PROGRESS.',
      -7.9,
      2.37,
      -8.85,
      4.15,
      0.32,
      PALETTE.wall,
      '#74867a',
    );
    // City panorama through three tall windows.
    for (let i = 0; i < 3; i++) {
      const x = 1.3 + i * 4;
      this.box(o, x, 2.2, -8.84, 3.55, 2.52, 0.1, '#bcd6d6');
      for (let b = 0; b < 6; b++) {
        const bx = x - 1.5 + b * 0.53,
          height = 0.55 + ((b * 17 + i * 11) % 9) * 0.13;
        this.box(
          o,
          bx,
          1.03 + height / 2,
          -8.76,
          0.46,
          height,
          0.04,
          ['#8ca8a9', '#9db9b7', '#87a19f'][(b + i) % 3],
          false,
        );
        for (let r = 0; r < Math.floor(height / 0.3); r++)
          for (let c = 0; c < 2; c++)
            this.box(
              o,
              bx - 0.11 + c * 0.22,
              1.2 + r * 0.29,
              -8.724,
              0.075,
              0.1,
              0.025,
              '#dae3d6',
              false,
            );
      }
      this.box(o, x, 2.2, -8.6, 0.075, 2.65, 0.12, PALETTE.cream);
      this.box(o, x, 2.38, -8.58, 3.68, 0.075, 0.14, PALETTE.cream);
      for (const dx of [-1.83, 1.83])
        this.box(o, x + dx, 2.2, -8.65, 0.12, 2.7, 0.23, PALETTE.cream);
      for (const yy of [0.84, 3.56]) this.box(o, x, yy, -8.6, 3.8, 0.12, 0.3, PALETTE.cream);
      this.box(o, x, 0.87, -8.39, 3.95, 0.14, 0.65, PALETTE.oakLight);
    }
    // The CPU fallback paints the cutaway shell before the interior geometry.
    o.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.position.y > 0.22) obj.userData.softwareBackdrop = true;
    });
    // Core work zone, a cream carpet quiets the desk cluster.
    this.rug(o, -4.6, -1.5, 10.55, 8, '#a9b4a2', '#83927e');
    this.desk(o, -4.8, -0.5, true, 0);
    this.desk(o, -1.4, -0.5, false, 1);
    this.desk(o, -4.8, -4.25, false, 2);
    this.desk(o, -1.4, -4.25, false, 3);
    // Low shelves delineate work without hiding the people.
    this.shelf(o, -8.95, -1.9, 2.2, 1.13, false);
    this.block(-8.95, -1.9, 2.2, 0.65);
    this.plant(o, -9.75, -1.9, 1.19, 0.48, '#c89270');
    this.label(o, 'YOU', -4.8, 1.2, 0.17, 0.6, 0.2, PALETTE.orange);
    this.bossDesk(o);
    this.archive(o);
    this.meeting(o);
    this.coffeeBar(o);
    this.waterCooler(o);
    this.printer(o);
    this.lounge(o);
    this.plant(o, -11.1, -7.9, 0.05, 1.32, '#dfd4be');
    this.block(-11.1, -7.9, 0.7, 0.7);
    this.plant(o, 11.1, -7.9, 0.05, 1.4, '#d7aa87');
    this.block(11.1, -7.9, 0.8, 0.8);
    this.plant(o, 2.3, 1.9, 0.05, 1.15, PALETTE.forest);
    this.block(2.3, 1.9, 0.7, 0.7);
    this.plant(o, -11.1, 7.85, 0.05, 1.25, PALETTE.orange);
    this.block(-11.1, 7.85, 0.7, 0.7);
    // Front reception threshold and entry mat.
    this.rug(o, 0, 7.7, 3.25, 1.6, PALETTE.forest, '#769382');
    const welcome = this.label(
      o,
      'SEE YOU TOMORROW',
      0,
      0.064,
      7.7,
      2.85,
      0.56,
      PALETTE.forest,
      '#e6dfc5',
    );
    welcome.rotation.x = -Math.PI / 2;
    this.box(o, -2.05, 0.65, 8.64, 0.18, 1.3, 0.2, PALETTE.forest);
    this.box(o, 2.05, 0.65, 8.64, 0.18, 1.3, 0.2, PALETTE.forest);
    this.box(o, -7.1, 0.25, 8.98, 9.6, 0.5, 0.16, PALETTE.cream);
    this.box(o, 7.1, 0.25, 8.98, 9.6, 0.5, 0.16, PALETTE.cream);
    this.clock(o, -11.76, 3.05, -3.8, Math.PI / 2);
    this.poster(o, -11.76, 2.1, 0.2, Math.PI / 2, 'ONE THING', 'AT A TIME', PALETTE.orange);
    this.poster(o, -11.76, 2.1, 4.2, Math.PI / 2, 'TAKE A', 'BREATHER', PALETTE.forest);
    // Simple graphic circles on the office floor guide walking paths.
    for (let i = 0; i < 4; i++)
      this.cyl(o, -2.2 + i * 0.55, 0.052, 5.65, 0.055, 0.055, 0.01, '#8c9b81', 10);
    // The studio elevator sits on the open east edge, apart from the clock-out door.
    const elevator = new THREE.Group();
    elevator.position.set(11.55, 0, 3.15);
    elevator.rotation.y = -Math.PI / 2;
    o.add(elevator);
    this.box(elevator, 0, 1.4, 0, 2.25, 2.8, 0.14, '#60786f');
    this.box(elevator, 0, 1.35, 0.085, 1.94, 2.5, 0.035, '#a4b3a9');
    this.box(elevator, 0, 1.35, 0.11, 0.035, 2.5, 0.025, '#697f75');
    this.label(elevator, 'ELEVATOR', 0, 2.65, 0.13, 1.65, 0.19, '#60786f');
    this.box(elevator, 1.23, 1.22, 0.09, 0.16, 0.36, 0.05, PALETTE.gold);
    this.sphere(elevator, 1.23, 1.29, 0.135, 0.033, PALETTE.cream);
    this.block(11.55, 3.15, 0.22, 2.25);
    this.bake(o);
    for (const station of STATIONS) this.makeStation(station);
    this.makeStation(STUDIO_ELEVATOR);
    this.addNPC(-1.4, 0.64, '#577fa0', '#b57958', '#2f302a', true, 0);
    this.addNPC(-4.8, -3.06, '#ddba66', '#efd0b1', '#744d33', true, 1);
    this.addNPC(-1.4, -3.06, '#ac7d85', '#b98365', '#34302d', true, 2);
    this.addNPC(-8.9, -7.35, '#536b65', '#dfb18d', '#63564c', true, 3);
    const walking = this.addNPC(3.3, 0.8, '#9ab2a1', '#6d4938', '#272923', false, 4);
    walking.route = [
      new THREE.Vector3(3.3, 0.04, 0.8),
      new THREE.Vector3(3.3, 0.04, 3.3),
      new THREE.Vector3(0.9, 0.04, 3.3),
      new THREE.Vector3(0.9, 0.04, 0.8),
    ];
    this.addNPC(8.3, 5.65, '#ce8761', '#d6a481', '#46342b', true, 5);
  }

  private rug(
    parent: THREE.Object3D,
    x: number,
    z: number,
    w: number,
    d: number,
    color: string,
    edge: string,
  ) {
    this.box(parent, x, 0.044, z, w, 0.032, d, edge, false);
    this.box(parent, x, 0.063, z, w - 0.13, 0.013, d - 0.13, color, false);
    for (const s of [-1, 1])
      this.box(parent, x + s * (w / 2 - 0.22), 0.074, z, 0.025, 0.01, d - 0.4, edge, false);
  }
  private desk(parent: THREE.Object3D, x: number, z: number, yours: boolean, seed: number) {
    this.box(parent, x, 1.04, z, 2.75, 0.16, 1.5, PALETTE.oakLight);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        this.box(parent, x + sx * 1.14, 0.5, z + sz * 0.56, 0.09, 1, 0.09, PALETTE.cream);
    this.box(parent, x + 0.95, 0.45, z - 0.04, 0.62, 0.85, 1.15, '#e3e0d4');
    for (let i = 0; i < 3; i++) {
      this.box(parent, x + 0.95, 0.24 + i * 0.26, z + 0.55, 0.56, 0.22, 0.028, '#d5d7c9');
      this.box(parent, x + 0.95, 0.26 + i * 0.26, z + 0.576, 0.15, 0.025, 0.024, PALETTE.steel);
    }
    this.monitor(parent, x - 0.14, 1.13, z - 0.36, yours);
    this.box(parent, x - 0.2, 1.142, z + 0.29, 0.85, 0.055, 0.27, '#dce2d9');
    for (let k = 0; k < 9; k++)
      this.box(parent, x - 0.55 + k * 0.084, 1.176, z + 0.29, 0.052, 0.012, 0.2, '#9bac9f', false);
    this.sphere(parent, x + 0.42, 1.17, z + 0.3, 0.09, PALETTE.cream, [1, 0.35, 1.5]);
    this.mug(parent, x + 0.87, 1.135, z + 0.13, yours ? PALETTE.orange : '#6e9894');
    this.paper(parent, x - 0.95, 1.14, z + 0.15, -0.1 + seed * 0.1);
    this.box(parent, x - 0.92, 1.178, z + 0.1, 0.033, 0.027, 0.38, PALETTE.orange);
    this.plant(parent, x + 1.04, z - 0.48, 1.13, 0.28, '#e5b786');
    if (yours) {
      this.box(parent, x - 1.08, 1.26, z - 0.39, 0.34, 0.27, 0.045, PALETTE.forest);
      this.box(parent, x - 1.08, 1.27, z - 0.36, 0.27, 0.2, 0.015, '#d8b48c');
      this.sphere(parent, x - 1.09, 1.29, z - 0.343, 0.052, '#5f8170');
    }
    this.chair(parent, x, z + 1.13, PALETTE.forest);
    this.block(x, z, 2.75, 1.5);
  }
  private monitor(parent: THREE.Object3D, x: number, y: number, z: number, yours = false) {
    this.box(parent, x, y + 0.025, z, 0.43, 0.055, 0.25, PALETTE.steel);
    this.box(parent, x, y + 0.26, z, 0.08, 0.48, 0.09, PALETTE.steel);
    this.box(parent, x, y + 0.57, z, 1.2, 0.72, 0.09, '#344740');
    this.box(
      parent,
      x,
      y + 0.59,
      z + 0.053,
      1.09,
      0.6,
      0.015,
      yours ? '#b8d0bd' : '#93b5b2',
      false,
    );
    this.box(parent, x - 0.41, y + 0.59, z + 0.067, 0.17, 0.55, 0.014, '#6f9482', false);
    for (let i = 0; i < 4; i++)
      this.box(
        parent,
        x + 0.05,
        y + 0.79 - i * 0.115,
        z + 0.07,
        0.56 - i * 0.09,
        0.034,
        0.014,
        i === 0 ? '#f7efd6' : '#dce8d4',
        false,
      );
    this.sphere(parent, x + 0.5, y + 0.245, z + 0.06, 0.017, '#e5ba67');
  }
  private chair(parent: THREE.Object3D, x: number, z: number, color: string, yaw = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    parent.add(g);
    this.cyl(g, 0, 0.32, 0, 0.055, 0.055, 0.51, PALETTE.steel, 8);
    this.box(g, 0, 0.62, 0, 0.73, 0.16, 0.68, color);
    this.box(g, 0, 0.97, 0.34, 0.72, 0.62, 0.12, color);
    for (const s of [-1, 1]) {
      this.box(g, s * 0.42, 0.77, 0, 0.07, 0.32, 0.08, PALETTE.steel);
      this.box(g, s * 0.42, 0.95, -0.04, 0.08, 0.055, 0.39, PALETTE.dark);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      this.rod(
        g,
        new THREE.Vector3(0, 0.13, 0),
        new THREE.Vector3(Math.cos(a) * 0.42, 0.13, Math.sin(a) * 0.42),
        0.028,
        PALETTE.steel,
      );
      this.sphere(g, Math.cos(a) * 0.42, 0.1, Math.sin(a) * 0.42, 0.065, PALETTE.dark);
    }
  }
  private mug(parent: THREE.Object3D, x: number, y: number, z: number, color: string) {
    this.cyl(parent, x, y + 0.13, z, 0.105, 0.085, 0.25, color, 12);
    this.cyl(parent, x, y + 0.26, z, 0.085, 0.085, 0.01, '#694c32', 12);
    const handle = this.mesh(
      parent,
      new THREE.TorusGeometry(0.065, 0.018, 5, 10),
      color,
      x + 0.105,
      y + 0.145,
      z,
    );
    handle.rotation.y = Math.PI / 2;
  }
  private paper(parent: THREE.Object3D, x: number, y: number, z: number, yaw = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    parent.add(g);
    this.box(g, 0, 0, 0, 0.46, 0.018, 0.62, PALETTE.paper, false);
    for (let i = 0; i < 4; i++)
      this.box(
        g,
        -0.035,
        0.013,
        -0.15 + 0.085 * i,
        0.3 - (i % 2) * 0.07,
        0.005,
        0.013,
        '#9fae9c',
        false,
      );
    this.box(g, -0.1, 0.014, -0.24, 0.17, 0.005, 0.04, '#dba95d', false);
  }
  private plant(
    parent: THREE.Object3D,
    x: number,
    z: number,
    y: number,
    size: number,
    potColor: string,
  ) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(size);
    parent.add(g);
    this.cyl(g, 0, 0.21, 0, 0.27, 0.2, 0.42, potColor, 10);
    this.cyl(g, 0, 0.423, 0, 0.235, 0.235, 0.014, '#514937', 10);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4,
        height = 0.73 + (i % 3) * 0.2,
        dx = Math.cos(a) * 0.23,
        dz = Math.sin(a) * 0.23;
      this.rod(
        g,
        new THREE.Vector3(0, 0.4, 0),
        new THREE.Vector3(dx, height, dz),
        0.018,
        '#68815a',
      );
      const leaf = this.sphere(
        g,
        dx * 1.45,
        height,
        dz * 1.45,
        0.22,
        ['#547b50', '#6b8d5c', '#86a16d'][i % 3],
        [0.63, 1.15, 0.43],
      );
      leaf.rotation.z = -dx * 2;
      leaf.rotation.x = dz * 2;
    }
  }
  private shelf(parent: THREE.Object3D, x: number, z: number, w: number, h: number, books = true) {
    this.box(parent, x, h / 2, z, w, h, 0.6, '#e1d1b1');
    this.box(parent, x, h / 2, z + 0.315, w - 0.14, h - 0.15, 0.026, '#8c836c');
    for (let row = 0; row < 3; row++) {
      const y = 0.1 + (row * h) / 3;
      this.box(parent, x, y, z + 0.05, w, 0.09, 0.76, PALETTE.oakLight);
      if (books)
        for (let i = 0; i < Math.floor(w / 0.24) - 1; i++) {
          const bx = x - w / 2 + 0.24 + i * 0.24,
            bh = h / 3 - 0.15 - (i % 3) * 0.03;
          this.box(
            parent,
            bx,
            y + bh / 2 + 0.045,
            z + 0.32,
            0.17,
            bh,
            0.26,
            ['#6e8e82', '#c19a70', '#afb2a0', '#d7c9a8', '#a6735b'][(row * 2 + i) % 5],
          );
          this.box(parent, bx, y + bh * 0.7, z + 0.458, 0.1, 0.024, 0.006, '#ece4cd', false);
        }
    }
    this.box(parent, x, h, z, w + 0.06, 0.08, 0.77, PALETTE.oakLight);
  }
  private bossDesk(parent: THREE.Object3D) {
    this.rug(parent, -8.75, -6.45, 4.5, 3.6, '#7e9684', '#658474');
    this.box(parent, -8.75, 1.03, -6.23, 3.65, 0.19, 1.45, PALETTE.oakDark);
    for (const x of [-10.15, -7.35]) this.box(parent, x, 0.5, -6.23, 0.22, 1, 1.1, PALETTE.forest);
    this.monitor(parent, -9.25, 1.14, -6.4);
    this.paper(parent, -7.55, 1.15, -6.05, -0.2);
    this.mug(parent, -8.02, 1.14, -6.51, PALETTE.cream);
    this.label(parent, 'MANAGER', -8.25, 1.31, -5.66, 1.03, 0.23, PALETTE.forest);
    this.chair(parent, -8.85, -7.25, PALETTE.forest, Math.PI);
    this.block(-8.75, -6.23, 3.65, 1.45);
  }
  private archive(parent: THREE.Object3D) {
    this.shelf(parent, -1.45, -7.89, 2.25, 1.93);
    this.shelf(parent, 1.1, -7.89, 2.25, 1.93);
    this.block(-0.2, -7.89, 4.8, 0.83);
    this.label(
      parent,
      'THE ARCHIVE',
      -0.2,
      2.19,
      -7.51,
      2.15,
      0.31,
      PALETTE.oakLight,
      PALETTE.forest,
    );
    this.plant(parent, -2.1, -7.88, 1.98, 0.45, '#f0dec1');
    this.box(parent, 1.24, 2.06, -7.9, 0.8, 0.15, 0.4, PALETTE.orange);
  }
  private meeting(parent: THREE.Object3D) {
    this.rug(parent, 6.4, -4.55, 8, 6.75, '#b6c5b6', '#8ca99c');
    this.box(parent, 6.4, 1.03, -4.25, 4.7, 0.18, 2.45, PALETTE.oakLight);
    this.box(parent, 5.1, 0.5, -4.25, 0.2, 1, 1.6, PALETTE.forest);
    this.box(parent, 7.7, 0.5, -4.25, 0.2, 1, 1.6, PALETTE.forest);
    this.block(6.4, -4.25, 4.7, 2.45);
    for (let i = 0; i < 3; i++) {
      const x = 4.8 + i * 1.6;
      this.chair(parent, x, -2.45, '#6f9083');
      this.chair(parent, x, -6.02, '#6f9083', Math.PI);
      this.paper(parent, x, 1.14, -3.67, 0.13 * (i - 1));
      this.mug(parent, x + 0.42, 1.14, -4.92, i % 2 ? PALETTE.cream : PALETTE.orange);
    }
    this.box(parent, 6.4, 1.153, -4.28, 0.7, 0.035, 0.48, '#557e74');
    this.cyl(parent, 6.4, 1.19, -4.29, 0.09, 0.09, 0.05, PALETTE.dark, 12);
    // Meeting board is on an easel, visible from the open edge.
    this.box(parent, 10.3, 2.08, -5.75, 2.22, 1.38, 0.13, PALETTE.forest);
    this.box(parent, 10.3, 2.08, -5.665, 2.05, 1.22, 0.03, PALETTE.paper);
    for (const x of [9.53, 11.05]) this.box(parent, x, 0.85, -5.8, 0.07, 1.7, 0.07, PALETTE.steel);
    this.label(
      parent,
      'SMALL WINS, BIG IDEAS',
      10.3,
      2.5,
      -5.64,
      1.81,
      0.25,
      PALETTE.paper,
      PALETTE.forest,
    );
    for (let i = 0; i < 3; i++) {
      this.box(
        parent,
        9.68 + i * 0.6,
        2.12,
        -5.63,
        0.36,
        0.27,
        0.014,
        [PALETTE.gold, '#a0c0ad', '#dd977e'][i],
        false,
      );
      this.box(
        parent,
        9.68 + i * 0.6,
        1.76,
        -5.63,
        0.36,
        0.2,
        0.014,
        ['#d3d6c3', PALETTE.gold, '#a0c0ad'][i],
        false,
      );
    }
    this.block(10.3, -5.75, 2.22, 0.4);
    this.label(
      parent,
      'MEETING ROOM',
      6.4,
      0.2,
      -1.69,
      2.7,
      0.3,
      '#8ca99c',
      PALETTE.cream,
    ).rotation.x = -Math.PI / 2;
    // A waist-height slatted divider gives the room a distinct edge.
    for (let i = 0; i < 11; i++)
      this.box(parent, 2.64, 0.65, -7.5 + i * 0.5, 0.08, 1.3, 0.075, PALETTE.oakDark);
    this.box(parent, 2.64, 1.31, -5, 0.19, 0.1, 5.3, PALETTE.oakLight);
    this.block(2.64, -5, 0.2, 5.3);
  }
  private coffeeBar(parent: THREE.Object3D) {
    this.rug(parent, -8.25, 6.2, 5.3, 4, '#d4c5a5', '#a8a989');
    this.box(parent, -8.25, 0.55, 7.35, 4.75, 1.1, 1.45, PALETTE.forest);
    this.box(parent, -8.25, 1.15, 7.35, 4.95, 0.14, 1.6, PALETTE.cream);
    for (let i = 0; i < 4; i++) {
      this.box(parent, -10 + i * 1.16, 0.57, 6.61, 1.06, 0.9, 0.035, '#41675a');
      this.box(parent, -10 + i * 1.16, 0.89, 6.577, 0.32, 0.03, 0.036, PALETTE.gold);
    }
    this.box(parent, -9.65, 1.52, 7.3, 1.02, 0.66, 0.64, '#c8d0c6');
    this.box(parent, -9.65, 1.64, 6.96, 0.83, 0.28, 0.04, PALETTE.dark);
    this.box(parent, -9.65, 1.41, 6.89, 0.75, 0.08, 0.32, PALETTE.steel);
    for (const x of [-9.91, -9.38]) {
      this.cyl(parent, x, 1.8, 7.3, 0.12, 0.1, 0.05, PALETTE.gold);
      this.sphere(parent, x, 1.67, 6.922, 0.034, '#d7c899');
    }
    this.mug(parent, -9.65, 1.27, 6.93, PALETTE.orange);
    this.box(parent, -7.72, 1.22, 7.35, 1.06, 0.045, 0.6, '#aab6a8');
    this.box(parent, -7.72, 1.246, 7.35, 0.86, 0.024, 0.42, '#607970');
    this.rod(
      parent,
      new THREE.Vector3(-7.72, 1.24, 7.65),
      new THREE.Vector3(-7.72, 1.62, 7.65),
      0.03,
      PALETTE.steel,
    );
    this.rod(
      parent,
      new THREE.Vector3(-7.72, 1.62, 7.65),
      new THREE.Vector3(-7.72, 1.62, 7.39),
      0.03,
      PALETTE.steel,
    );
    this.mug(parent, -6.53, 1.23, 7.2, '#cc9b72');
    this.mug(parent, -6.84, 1.23, 7.65, PALETTE.cream);
    this.plant(parent, -10.25, 7.75, 1.23, 0.38, PALETTE.orange);
    this.label(parent, 'COFFEE & COMPANY', -8.26, 0.56, 6.566, 2.73, 0.34, PALETTE.forest);
    this.block(-8.25, 7.35, 4.95, 1.6);
    this.cyl(parent, -5.3, 0.41, 7.78, 0.3, 0.24, 0.82, PALETTE.steel);
    this.cyl(parent, -5.3, 0.83, 7.78, 0.3, 0.3, 0.045, PALETTE.dark);
    this.block(-5.3, 7.78, 0.6, 0.6);
  }
  private waterCooler(parent: THREE.Object3D) {
    this.box(parent, -10.72, 0.64, 1.6, 0.8, 1.2, 0.8, PALETTE.cream);
    this.box(parent, -10.72, 0.68, 2.018, 0.58, 0.42, 0.045, '#a8bdb9');
    for (const x of [-10.88, -10.56])
      this.box(parent, x, 0.83, 2.08, 0.09, 0.1, 0.11, x < -10.7 ? PALETTE.blue : PALETTE.orange);
    this.cyl(parent, -10.72, 1.61, 1.6, 0.32, 0.29, 0.64, '#a4cbcf', 12);
    this.cyl(parent, -10.72, 1.97, 1.6, 0.19, 0.28, 0.1, '#7fa8b2', 12);
    this.cyl(parent, -10.72, 1.25, 1.6, 0.14, 0.14, 0.12, '#7fa8b2', 12);
    for (const y of [1.4, 1.65, 1.85])
      this.cyl(parent, -10.72, y, 1.6, 0.325, 0.325, 0.025, '#b4d4d5', 12);
    this.block(-10.72, 1.6, 0.8, 0.8);
  }
  private printer(parent: THREE.Object3D) {
    this.box(parent, 9.35, 0.39, -0.2, 2.2, 0.75, 1.2, '#d8dfd4');
    this.box(parent, 9.13, 1.02, -0.2, 1.45, 0.66, 1.08, '#e8e9df');
    this.box(parent, 9.13, 1.4, -0.35, 1.48, 0.13, 0.95, '#607971');
    this.box(parent, 9.13, 1.475, -0.35, 1.27, 0.023, 0.77, '#b9d0c7');
    this.box(parent, 9.13, 0.98, 0.368, 1.12, 0.18, 0.09, '#596f66');
    this.paper(parent, 9.13, 1.06, 0.6);
    this.box(parent, 8.71, 1.37, 0.23, 0.3, 0.09, 0.19, '#7cb0a4');
    this.sphere(parent, 9.68, 1.25, 0.35, 0.045, PALETTE.orange);
    this.box(parent, 10.22, 0.86, -0.1, 0.39, 0.13, 0.64, PALETTE.paper);
    this.block(9.35, -0.2, 2.2, 1.2);
    this.cyl(parent, 10.95, 0.39, 1.02, 0.31, 0.24, 0.73, '#7e9c8b', 10);
    this.block(10.95, 1.02, 0.62, 0.62);
    this.label(parent, 'PRINT / REPEAT', 9.34, 0.38, 0.415, 1.65, 0.25, '#d8dfd4', '#57756a');
  }
  private lounge(parent: THREE.Object3D) {
    this.rug(parent, 7.1, 5.7, 7.5, 5.2, '#dfcead', '#b4b395');
    this.sofa(parent, 8.46, 6.6, 3.65, '#6e9180', -Math.PI / 2);
    this.sofa(parent, 6.12, 7.43, 3.5, '#879e85');
    this.box(parent, 6.15, 0.54, 5.56, 2.45, 0.12, 1.15, PALETTE.oakLight);
    for (const x of [5.2, 7.1])
      for (const z of [5.18, 5.91]) this.box(parent, x, 0.27, z, 0.07, 0.52, 0.07, PALETTE.forest);
    this.box(parent, 6.2, 0.63, 5.53, 0.59, 0.075, 0.8, PALETTE.orange);
    this.box(parent, 6.24, 0.68, 5.57, 0.55, 0.035, 0.72, PALETTE.cream);
    this.mug(parent, 5.35, 0.62, 5.59, PALETTE.cream);
    this.cyl(parent, 6.94, 0.67, 5.54, 0.24, 0.17, 0.09, '#e3cf99');
    for (let i = 0; i < 3; i++)
      this.sphere(parent, 6.8 + 0.12 * i, 0.77, 5.54, 0.075, i % 2 ? PALETTE.orange : '#aac16e');
    this.block(6.15, 5.56, 2.45, 1.15);
    this.plant(parent, 10.5, 7.85, 0.08, 1.35, PALETTE.cream);
    this.block(10.5, 7.85, 0.8, 0.8);
    // Brass floor lamp.
    this.cyl(parent, 10.4, 0.08, 4.75, 0.32, 0.32, 0.1, PALETTE.forest);
    this.cyl(parent, 10.4, 1.15, 4.75, 0.026, 0.026, 2.25, PALETTE.gold);
    this.cyl(parent, 10.4, 2.29, 4.75, 0.23, 0.43, 0.47, '#eee0bc');
    this.block(10.4, 4.75, 0.6, 0.6);
    this.label(
      parent,
      'THE COMMON ROOM',
      7.12,
      0.096,
      3.43,
      3.12,
      0.33,
      '#dfcead',
      '#687f68',
    ).rotation.x = -Math.PI / 2;
  }
  private sofa(parent: THREE.Object3D, x: number, z: number, w: number, color: string, yaw = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    parent.add(g);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        this.box(g, sx * (w / 2 - 0.25), 0.18, sz * 0.44, 0.1, 0.3, 0.1, PALETTE.oakDark);
    this.box(g, 0, 0.48, 0, w, 0.48, 1.25, color);
    this.box(g, 0, 0.95, 0.49, w, 0.78, 0.3, color);
    for (const s of [-1, 1]) this.box(g, s * (w / 2 - 0.14), 0.83, -0.02, 0.29, 0.56, 1.28, color);
    for (let i = 0; i < 3; i++)
      this.box(g, -w / 3 + (i * w) / 3, 0.75, -0.09, w / 3 - 0.15, 0.14, 0.89, '#92a68d');
    const pillow = this.box(g, -w / 2 + 0.5, 1.03, 0.22, 0.47, 0.47, 0.22, PALETTE.gold);
    pillow.rotation.z = 0.12;
    const pillow2 = this.box(g, w / 2 - 0.5, 1.01, 0.22, 0.44, 0.44, 0.24, '#d19a7c');
    pillow2.rotation.z = -0.2;
    const isTurn = Math.abs(Math.sin(yaw)) > 0.5;
    this.block(x, z, isTurn ? 1.3 : w, isTurn ? w : 1.3);
  }
  private poster(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    yaw: number,
    a: string,
    b: string,
    color: string,
  ) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    g.userData.softwareBackdrop = true;
    parent.add(g);
    this.box(g, 0, 0, 0, 1.43, 1.88, 0.07, PALETTE.oakDark);
    this.box(g, 0, 0, 0.045, 1.3, 1.75, 0.027, color);
    this.label(g, a, 0, 0.16, 0.063, 1.12, 0.3, color);
    this.label(g, b, 0, -0.17, 0.063, 1.12, 0.3, color);
    this.mesh(g, new THREE.CircleGeometry(0.2, 24), PALETTE.gold, 0, 0.57, 0.07, false);
  }
  private clock(parent: THREE.Object3D, x: number, y: number, z: number, yaw = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    g.userData.softwareBackdrop = true;
    parent.add(g);
    const rim = this.cyl(g, 0, 0, 0, 0.41, 0.41, 0.08, PALETTE.forest, 32);
    rim.rotation.x = Math.PI / 2;
    this.mesh(g, new THREE.CircleGeometry(0.36, 32), PALETTE.cream, 0, 0, 0.05);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const tick = this.box(
        g,
        Math.sin(a) * 0.3,
        Math.cos(a) * 0.3,
        0.06,
        0.024,
        0.055,
        0.008,
        PALETTE.forest,
      );
      tick.rotation.z = -a;
    }
    const hands = new THREE.Group();
    hands.userData.keep = true;
    g.add(hands);
    const hr = new THREE.Group(),
      min = new THREE.Group();
    hands.add(hr, min);
    this.box(hr, 0, 0.095, 0.075, 0.034, 0.19, 0.012, PALETTE.forest);
    this.box(min, 0, 0.13, 0.08, 0.018, 0.26, 0.014, PALETTE.orange);
    this.clockHands.push(hands);
  }

  private buildHome() {
    const h = this.home;
    this.obstacles = this.homeObstacles;
    this.box(h, 0, -0.31, 0, 15, 0.6, 12.2, '#a89a85');
    this.box(h, 0, 0.01, 0, 14.8, 0.05, 12, PALETTE.oakLight);
    for (let i = 0; i < 30; i++)
      this.box(h, 0, 0.042, -5.82 + i * 0.4, 14.76, 0.012, 0.008, '#b79772', false);
    this.box(h, 0, 1.8, -6, 15, 3.6, 0.19, '#e6d8c3');
    this.box(h, -7.4, 1.8, 0, 0.19, 3.6, 12, '#dbd1bd');
    this.box(h, 0, 3.65, -6, 15.1, 0.12, 0.28, PALETTE.cream);
    this.box(h, -7.4, 3.65, 0, 0.28, 0.12, 12.1, PALETTE.cream);
    // Deep dusk window and glowing city windows.
    this.box(h, -0.1, 2.12, -5.86, 4.8, 2.3, 0.05, '#476a79');
    for (let i = 0; i < 9; i++) {
      const bx = -2.25 + i * 0.53,
        bh = 0.45 + ((i * 7) % 5) * 0.23;
      this.box(h, bx, 1.05 + bh / 2, -5.81, 0.42, bh, 0.024, '#344f5a', false);
      for (let j = 0; j < 3; j++)
        this.box(
          h,
          bx + 0.09 * (j % 2),
          1.2 + j * 0.25,
          -5.789,
          0.085,
          0.09,
          0.01,
          j % 2 ? '#e6bf76' : '#9fae99',
          false,
        );
    }
    for (const x of [-2.56, -0.1, 2.36])
      this.box(h, x, 2.12, -5.68, 0.09, 2.42, 0.2, PALETTE.cream);
    for (const y of [0.9, 2.1, 3.34]) this.box(h, -0.1, y, -5.68, 5, 0.09, 0.2, PALETTE.cream);
    this.box(h, -0.1, 0.89, -5.49, 5.13, 0.12, 0.52, PALETTE.oakDark);
    this.label(h, 'AFTER HOURS', -4.9, 2.89, -5.83, 3.4, 0.64, '#e6d8c3', PALETTE.forest, '800');
    this.label(h, 'A LITTLE ROOM TO RECHARGE.', -4.9, 2.35, -5.82, 3.6, 0.3, '#e6d8c3', '#8f8c71');
    h.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.position.y > 0.22) obj.userData.softwareBackdrop = true;
    });
    // The apartment keeps furniture in movable groups, with matching collision shapes.
    let partStart = h.children.length,
      blockStart = this.obstacles.length;
    // Sleeping nook.
    this.rug(h, -4.55, -2.55, 4.3, 5.1, '#cab895', '#a99c7f');
    this.box(h, -4.65, 0.35, -2.8, 3.05, 0.6, 4.3, PALETTE.oakDark);
    this.box(h, -4.65, 0.68, -2.75, 2.96, 0.28, 4.2, PALETTE.cream);
    this.box(h, -4.65, 1.0, -4.95, 3.2, 1.45, 0.16, PALETTE.forest);
    this.box(h, -4.65, 0.89, -2.12, 3.0, 0.2, 2.9, '#8aa699');
    for (let i = 0; i < 9; i++)
      this.box(h, -4.65, 1.005, -3.35 + i * 0.31, 2.99, 0.015, 0.017, '#6c9182', false);
    this.box(h, -4.65, 1.02, -0.72, 3.04, 0.085, 0.45, '#d5b17a');
    for (const x of [-5.4, -3.9]) this.box(h, x, 0.95, -4.13, 1.19, 0.25, 0.71, '#faf0d9');
    this.block(-4.65, -2.8, 3.15, 4.4);
    this.box(h, -6.75, 0.46, -3.9, 0.72, 0.9, 0.79, PALETTE.oakLight);
    this.block(-6.75, -3.9, 0.72, 0.79);
    this.cyl(h, -6.75, 1.05, -3.9, 0.16, 0.2, 0.25, PALETTE.gold);
    this.cyl(h, -6.75, 1.36, -3.9, 0.21, 0.32, 0.38, '#f2d8aa');
    this.plant(h, -6.75, -5.25, 0.05, 0.83, PALETTE.orange);
    this.captureHomePart('bed', partStart, blockStart, -4.65, -2.8);
    partStart = h.children.length;
    blockStart = this.obstacles.length;
    // Kitchen tucked into right rear.
    this.box(h, 5.17, 0.55, -4.85, 3.7, 1.1, 1.54, PALETTE.forest);
    this.box(h, 5.17, 1.16, -4.85, 3.9, 0.12, 1.66, PALETTE.cream);
    for (let i = 0; i < 3; i++) {
      this.box(h, 3.93 + i * 1.24, 0.56, -4.058, 1.13, 0.93, 0.03, '#537767');
      this.box(h, 3.93 + i * 1.24, 0.95, -4.029, 0.29, 0.027, 0.03, PALETTE.gold);
    }
    this.box(h, 4.08, 1.24, -4.85, 1.3, 0.035, 1.12, '#364e45');
    for (const x of [3.78, 4.4])
      for (const z of [-5.15, -4.56]) this.cyl(h, x, 1.27, z, 0.18, 0.18, 0.025, '#8b9786', 14);
    this.cyl(h, 3.78, 1.36, -4.56, 0.21, 0.19, 0.19, PALETTE.orange);
    this.box(h, 6.1, 1.24, -4.8, 0.87, 0.05, 0.67, '#9eafa0');
    this.rod(
      h,
      new THREE.Vector3(6.1, 1.23, -5.2),
      new THREE.Vector3(6.1, 1.63, -5.2),
      0.035,
      PALETTE.steel,
    );
    this.rod(
      h,
      new THREE.Vector3(6.1, 1.63, -5.2),
      new THREE.Vector3(6.1, 1.63, -4.9),
      0.035,
      PALETTE.steel,
    );
    this.block(5.17, -4.85, 3.9, 1.66);
    this.box(h, 5.3, 2.62, -5.73, 3.6, 0.09, 0.5, PALETTE.oakDark);
    this.plant(h, 6.46, -5.69, 2.7, 0.37, '#ddb181');
    for (let i = 0; i < 4; i++)
      this.cyl(
        h,
        4.03 + i * 0.33,
        2.85,
        -5.65,
        0.12,
        0.12,
        0.33,
        ['#c6b791', '#cf9370', '#99aea0', '#d2c49e'][i],
      );
    this.mug(h, 5.22, 1.24, -4.49, PALETTE.orange);
    this.captureHomePart('kitchen', partStart, blockStart, 5.17, -4.85);
    partStart = h.children.length;
    blockStart = this.obstacles.length;
    // Living room.
    this.rug(h, 2.1, 2.39, 8, 5.6, '#e1d0ab', '#b6b28c');
    this.sofa(h, 3.1, 3.66, 4.15, '#aa805e');
    this.box(h, 2.75, 0.49, 1.52, 2.2, 0.12, 1.24, PALETTE.oakLight);
    for (const x of [1.9, 3.6]) this.box(h, x, 0.24, 1.52, 0.09, 0.46, 0.88, PALETTE.forest);
    this.block(2.75, 1.52, 2.2, 1.24);
    this.box(h, 2.4, 0.61, 1.51, 0.6, 0.12, 0.83, PALETTE.forest);
    this.label(
      h,
      'SLOW DOWN',
      2.4,
      0.679,
      1.51,
      0.46,
      0.2,
      PALETTE.forest,
      PALETTE.cream,
    ).rotation.x = -Math.PI / 2;
    this.mug(h, 3.48, 0.57, 1.68, '#e6d0aa');
    this.captureHomePart('living', partStart, blockStart, 2.1, 2.39);
    partStart = h.children.length;
    blockStart = this.obstacles.length;
    this.shelf(h, 0.1, -4.82, 2.05, 1.4);
    this.block(0.1, -4.82, 2.05, 0.77);
    this.plant(h, 0.58, -4.81, 1.45, 0.5, PALETTE.orange);
    this.captureHomePart('shelf', partStart, blockStart, 0.1, -4.82);
    partStart = h.children.length;
    blockStart = this.obstacles.length;
    this.box(h, -1.93, 0.65, -0.35, 0.08, 1.3, 2.78, PALETTE.oakDark);
    this.block(-1.93, -0.35, 0.12, 2.78);
    for (let i = 0; i < 7; i++)
      this.box(h, -1.93, 1.78, -1.61 + i * 0.41, 0.05, 1.07, 0.07, PALETTE.oakDark);
    this.captureHomePart('divider', partStart, blockStart, -1.93, -0.35);
    this.plant(h, 6.1, 4.8, 0.05, 1.4, PALETTE.cream);
    this.block(6.1, 4.8, 0.8, 0.8);
    this.plant(h, -6.4, 4.9, 0.05, 1.13, PALETTE.forest);
    this.block(-6.4, 4.9, 0.7, 0.7);
    partStart = h.children.length;
    blockStart = this.obstacles.length;
    this.rug(h, -4.5, 2.7, 1.6, 3.1, '#7d9c89', '#688575');
    for (const x of [-4.75, -4.2]) {
      this.rod(
        h,
        new THREE.Vector3(x, 0.13, 3.5),
        new THREE.Vector3(x, 0.13, 3.96),
        0.055,
        PALETTE.steel,
      );
      for (const z of [3.5, 3.96]) this.sphere(h, x, 0.13, z, 0.13, PALETTE.dark, [1, 1, 0.6]);
    }
    this.captureHomePart('exercise', partStart, blockStart, -4.5, 2.7);
    this.poster(h, -7.27, 2.3, 2.4, Math.PI / 2, 'LIFE IS', 'OUT HERE', PALETTE.forest);
    this.clock(h, 6.15, 2.6, -5.62);
    this.homeBaseObstacles = this.obstacles.map((o) => ({ ...o }));
    for (const part of this.homeParts.values()) this.bake(part.group);
    this.bake(h);
  }

  private captureHomePart(
    name: string,
    childStart: number,
    blockStart: number,
    pivotX: number,
    pivotZ: number,
  ) {
    const group = new THREE.Group();
    group.userData.keep = true;
    group.name = `home-${name}`;
    const children = this.home.children.slice(childStart);
    for (const child of children) group.add(child);
    this.home.add(group);
    const blocks = this.obstacles.splice(blockStart).map((b) => ({ ...b }));
    this.homeParts.set(name, { group, blocks, pivotX, pivotZ });
  }
  private transformedHomePoint(partName: string, x: number, z: number) {
    const part = this.homeParts.get(partName);
    if (!part) return { x, z };
    const p = new THREE.Vector3(x, 0.04, z).applyMatrix4(part.group.matrix);
    return { x: p.x, z: p.z };
  }
  private applyHomeLayout() {
    for (const part of this.homeParts.values()) {
      part.group.position.set(0, 0, 0);
      part.group.rotation.y = 0;
    }
    if (this.roomStyle.layout === 'window') {
      this.homeParts.get('bed')!.group.position.x = 4.75;
      this.homeParts.get('living')!.group.position.x = -5.2;
      this.homeParts.get('shelf')!.group.position.x = -4.85;
      this.homeParts.get('divider')!.group.position.x = 4.75;
      this.homeParts.get('exercise')!.group.position.x = 9.25;
    } else if (this.roomStyle.layout === 'social') {
      const living = this.homeParts.get('living')!;
      const angle = -Math.PI / 2,
        c = Math.cos(angle),
        sn = Math.sin(angle);
      living.group.rotation.y = angle;
      living.group.position.set(
        living.pivotX - (c * living.pivotX + sn * living.pivotZ),
        0,
        living.pivotZ - (-sn * living.pivotX + c * living.pivotZ),
      );
      this.homeParts.get('divider')!.group.position.z = -1.5;
    }
    this.homeObstacles = this.homeBaseObstacles.map((o) => ({ ...o }));
    for (const part of this.homeParts.values()) {
      part.group.updateMatrix();
      const c = Math.abs(Math.cos(part.group.rotation.y)),
        sn = Math.abs(Math.sin(part.group.rotation.y));
      for (const block of part.blocks) {
        const p = new THREE.Vector3(block.x, 0, block.z).applyMatrix4(part.group.matrix);
        this.homeObstacles.push({
          x: p.x,
          z: p.z,
          w: block.w * c + block.d * sn,
          d: block.w * sn + block.d * c,
        });
      }
    }
    this.bedDecor.position.copy(this.homeParts.get('bed')!.group.position);
    this.bedDecor.rotation.copy(this.homeParts.get('bed')!.group.rotation);
    this.kitchenDecor.position.copy(this.homeParts.get('kitchen')!.group.position);
    this.kitchenDecor.rotation.copy(this.homeParts.get('kitchen')!.group.rotation);
    // Station coordinates move with the furnishings, so tap, keyboard and menu travel agree.
    const bed = this.transformedHomePoint('bed', -2.65, -2.6);
    const seat = this.transformedHomePoint('living', 4.55, 2.64);
    this.homeStations = [
      {
        id: 'home-seat',
        name: 'Your sofa',
        ...seat,
        color: '#ca9764',
        hint: 'Read, rest & unwind',
      },
      { id: 'home-bed', name: 'Your bed', ...bed, color: '#82a78e', hint: 'Sleep until morning' },
      {
        id: 'home-kitchen',
        name: 'Your kitchen',
        x: 5.15,
        z: -3.25,
        color: '#dbb76c',
        hint: 'Cook something good',
      },
      {
        id: 'home-door',
        name: 'Apartment door',
        x: -0.6,
        z: 4.95,
        color: '#88a7a0',
        hint: 'Evening plans',
      },
    ];
    const removedMaterials = new Set<THREE.Material>();
    for (const pick of this.picks.filter((p) => p.userData.homePick)) {
      pick.removeFromParent();
      (pick as THREE.Mesh).geometry.dispose();
      removedMaterials.add((pick as THREE.Mesh).material as THREE.Material);
    }
    this.picks = this.picks.filter((p) => !p.userData.homePick);
    for (const marker of this.rings.filter((r) => r.ring.userData.homePick)) {
      marker.ring.removeFromParent();
      marker.dot.removeFromParent();
      marker.ring.geometry.dispose();
      marker.dot.geometry.dispose();
      removedMaterials.add(marker.ring.material as THREE.Material);
      removedMaterials.add(marker.dot.material as THREE.Material);
    }
    removedMaterials.forEach((material) => {
      material.dispose();
    });
    this.rings = this.rings.filter((r) => !r.ring.userData.homePick);
    for (const station of this.homeStations) {
      const pickStart = this.picks.length,
        ringStart = this.rings.length;
      this.makeStation(station, this.home);
      for (const pick of this.picks.slice(pickStart)) pick.userData.homePick = true;
      for (const marker of this.rings.slice(ringStart)) {
        marker.ring.userData.homePick = true;
        marker.dot.userData.homePick = true;
      }
    }
    if (this.isHome && !this.isNeighborhood) {
      this.obstacles = this.homeObstacles;
      this.stop();
      this.rebuildGrid();
      if (!this.isClear(this.player.root.position.x, this.player.root.position.z)) {
        const id = this.nearestGrid(this.player.root.position.x, this.player.root.position.z);
        if (id >= 0) this.player.root.position.copy(this.gridPoint(id));
        else this.player.root.position.set(-0.5, 0.04, 4.9);
      }
    }
  }
  public setRoomStyle(style: Partial<RoomStyle>) {
    const next: RoomStyle = {
      layout: ['classic', 'window', 'social'].includes(style.layout ?? '')
        ? style.layout!
        : this.roomStyle.layout,
      palette: ['sage', 'clay', 'ink'].includes(style.palette ?? '')
        ? style.palette!
        : this.roomStyle.palette,
      desk: ['minimal', 'creative', 'focused'].includes(style.desk ?? '')
        ? style.desk!
        : this.roomStyle.desk,
    };
    const signature = `${next.layout}/${next.palette}/${next.desk}`;
    if (signature === this.roomSignature) return;
    if (this.playerActivity === 'rest' || this.playerActivity === 'typing')
      this.setPlayerActivity('idle');
    this.roomStyle = next;
    this.roomSignature = signature;
    this.applyHomeLayout();
    const schemes = {
      sage: {
        dark: '#32594e',
        soft: '#8aa699',
        stripe: '#6c9182',
        sofa: '#aa805e',
        wall: '#e6d8c3',
        side: '#dbd1bd',
      },
      clay: {
        dark: '#865447',
        soft: '#cd9d83',
        stripe: '#b0806c',
        sofa: '#b77559',
        wall: '#edd9c7',
        side: '#dfc4b3',
      },
      ink: {
        dark: '#364e65',
        soft: '#8aabb8',
        stripe: '#617f96',
        sofa: '#536d87',
        wall: '#e0e3dc',
        side: '#cbd6d4',
      },
    };
    const scheme = schemes[next.palette];
    const mapping: Record<string, string> = {
      '32594e': scheme.dark,
      '8aa699': scheme.soft,
      '6c9182': scheme.stripe,
      aa805e: scheme.sofa,
      e6d8c3: scheme.wall,
      dbd1bd: scheme.side,
      '537767': scheme.dark,
    };
    this.home.traverse((object) => {
      if (
        !(object instanceof THREE.Mesh) ||
        !(object.material instanceof THREE.MeshStandardMaterial) ||
        object.material.map
      )
        return;
      const original = object.userData.roomBaseColor ?? object.material.color.getHexString();
      object.userData.roomBaseColor = original;
      if (mapping[original]) object.material = this.material(mapping[original]);
    });
    this.deskDecor.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.deskDecor.clear();
    if (next.desk === 'creative') {
      this.box(this.deskDecor, -4.92, 1.126, -0.03, 2.12, 0.018, 1.05, '#d7b16b', false);
      for (let i = 0; i < 4; i++)
        this.box(
          this.deskDecor,
          -5.63 + i * 0.15,
          1.16,
          -0.41,
          0.115,
          0.02,
          0.17,
          ['#e59177', '#8aada3', '#e6c66f', '#b5a4bb'][i],
          false,
        );
      this.cyl(this.deskDecor, -3.63, 1.29, -0.65, 0.11, 0.09, 0.28, '#bd795b');
      for (let i = 0; i < 3; i++)
        this.rod(
          this.deskDecor,
          new THREE.Vector3(-3.67 + i * 0.04, 1.35, -0.65),
          new THREE.Vector3(-3.7 + i * 0.075, 1.65, -0.65),
          0.014,
          ['#dc7856', '#628c88', '#d0af55'][i],
        );
      this.box(this.deskDecor, -5.95, 1.2, 0.01, 0.35, 0.09, 0.4, '#6e8f89');
    } else if (next.desk === 'focused') {
      this.box(this.deskDecor, -4.92, 1.126, -0.03, 2.12, 0.018, 1.05, '#405b6d', false);
      const screen = new THREE.Group();
      screen.position.set(-5.74, 1.13, -0.64);
      screen.scale.setScalar(0.55);
      screen.rotation.y = 0.26;
      this.deskDecor.add(screen);
      this.monitor(screen, 0, 0, 0, true);
      this.box(this.deskDecor, -3.66, 1.17, -0.12, 0.25, 0.07, 0.32, '#ece8d8');
      this.box(this.deskDecor, -3.66, 1.21, -0.12, 0.18, 0.008, 0.21, '#8eaa9e', false);
    } else {
      this.box(this.deskDecor, -5.6, 1.15, -0.13, 0.32, 0.04, 0.43, '#ece8d8');
      this.box(this.deskDecor, -5.6, 1.176, -0.13, 0.26, 0.008, 0.035, '#9eaf9c', false);
    }
  }
  public getRoomStyle(): RoomStyle {
    return { ...this.roomStyle };
  }

  private departmentEntrance(parent: THREE.Group) {
    this.rug(parent, 0, 5.03, 2.5, 1.38, PALETTE.forest, '#91b4a0');
    for (const x of [-1.4, 1.4]) this.box(parent, x, 1.25, 5.68, 0.17, 2.5, 0.2, '#60786f');
    this.box(parent, 0, 2.55, 5.68, 2.97, 0.18, 0.2, '#60786f');
    this.label(parent, 'ELEVATOR  /  STUDIO', 0, 2.55, 5.793, 2.58, 0.15, '#60786f');
    this.box(parent, 1.62, 1.25, 5.58, 0.13, 0.32, 0.05, PALETTE.gold);
    this.sphere(parent, 1.62, 1.27, 5.615, 0.027, PALETTE.cream);
  }
  private buildDepartments() {
    const o = this.operations;
    this.obstacles = this.operationsObstacles;
    this.box(o, 0, -0.3, 0, 18, 0.6, 12, '#a8aaa0');
    this.box(o, 0, 0.012, 0, 17.8, 0.035, 11.9, '#c7ceca');
    for (let x = -8; x <= 8; x += 1)
      for (let z = -5; z <= 5; z += 1)
        this.box(o, x, 0.035, z, 0.975, 0.018, 0.975, (x + z) % 2 ? '#c9cfca' : '#bbc6c2', false);
    this.box(o, 0, 1.8, -6, 18, 3.6, 0.18, '#e2e7df');
    this.box(o, -9, 1.8, 0, 0.18, 3.6, 12, '#d1ddd6');
    this.label(o, 'OPERATIONS', -4.4, 2.97, -5.88, 6, 0.63, '#e2e7df', '#42635f', '800');
    this.label(
      o,
      'KEEP THE WHOLE PLACE MOVING.',
      -4.4,
      2.4,
      -5.87,
      5.7,
      0.26,
      '#e2e7df',
      '#738d82',
    );
    o.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.position.y > 0.22) obj.userData.softwareBackdrop = true;
    });
    this.rug(o, -4.2, -0.2, 5.4, 4.25, '#a5b9b2', '#849f96');
    this.desk(o, -4.2, -0.85, false, 2);
    this.shelf(o, -5.5, -4.95, 4.1, 1.75);
    this.block(-5.5, -4.95, 4.1, 0.78);
    this.label(
      o,
      'OUTGOING / RECEIVED',
      -5.5,
      2.03,
      -4.55,
      3.4,
      0.25,
      PALETTE.oakLight,
      PALETTE.forest,
    );
    for (let i = 0; i < 3; i++) {
      this.box(o, -7.45 + i * 0.6, 0.3, 3, 0.5, 0.55, 0.65, ['#c09c74', '#d4b792', '#b59270'][i]);
      this.box(o, -7.45 + i * 0.6, 0.585, 3, 0.075, 0.015, 0.65, '#e7d6b8', false);
      this.block(-7.45 + i * 0.6, 3, 0.5, 0.65);
    }
    this.box(o, 3.9, 1.04, -0.7, 4.5, 0.16, 1.8, '#9baaa3');
    for (const x of [2.2, 5.6]) this.box(o, x, 0.5, -0.7, 0.12, 1, 1.5, PALETTE.forest);
    this.block(3.9, -0.7, 4.5, 1.8);
    for (let i = 0; i < 4; i++) {
      this.paper(o, 2.45 + i * 0.9, 1.14, -0.65, i * 0.12);
      this.box(
        o,
        2.45 + i * 0.9,
        1.17,
        -1.15,
        0.44,
        0.08,
        0.26,
        ['#dba267', '#88a7a0', '#b8939b', '#b7b392'][i],
      );
    }
    this.box(o, 4.4, 2.13, -5.69, 6.15, 2.37, 0.12, PALETTE.forest);
    this.box(o, 4.4, 2.13, -5.612, 5.95, 2.17, 0.025, PALETTE.paper);
    const labels = ['QUEUED', 'IN MOTION', 'DELIVERED'];
    for (let col = 0; col < 3; col++) {
      this.label(
        o,
        labels[col],
        2.5 + col * 1.9,
        2.97,
        -5.586,
        1.62,
        0.25,
        PALETTE.paper,
        PALETTE.forest,
      );
      for (let row = 0; row < 3; row++) {
        this.box(
          o,
          2.5 + col * 1.9,
          2.44 - row * 0.48,
          -5.572,
          1.44,
          0.34,
          0.02,
          ['#e2c078', '#aac5b8', '#d1a190'][(col + row) % 3],
          false,
        );
        this.box(
          o,
          2.37 + col * 1.9,
          2.47 - row * 0.48,
          -5.554,
          1.04,
          0.025,
          0.01,
          '#738a78',
          false,
        );
      }
    }
    this.block(4.4, -5.65, 6.2, 0.35);
    this.box(o, 6, 0.58, 4.32, 2.7, 1.13, 1.3, PALETTE.forest);
    this.box(o, 6, 1.18, 4.32, 2.85, 0.12, 1.4, PALETTE.cream);
    this.block(6, 4.32, 2.85, 1.4);
    this.box(o, 5.6, 1.5, 4.35, 0.67, 0.55, 0.52, '#778f87');
    this.mug(o, 5.6, 1.27, 4.02, PALETTE.orange);
    this.mug(o, 6.65, 1.25, 4.16, PALETTE.cream);
    this.plant(o, 7.85, -4.9, 0.05, 1.1, '#d0b189');
    this.block(7.85, -4.9, 0.8, 0.8);
    this.plant(o, -7.85, 4.75, 0.05, 1.05, '#c58b68');
    this.block(-7.85, 4.75, 0.8, 0.8);
    this.clock(o, 0.1, 2.75, -5.82);
    this.departmentEntrance(o);
    this.bake(o);
    for (const station of DEPARTMENT_STATIONS.operations) this.makeStation(station, o);
    const worker = this.character('#7a9698', '#bb8b68', '#3d3832', 6);
    worker.root.position.set(-4.2, 0.04, 0.28);
    worker.root.rotation.y = Math.PI;
    worker.seated = true;
    o.add(worker.root);
    this.departmentWorkers.push(worker);
    const t = this.terrace;
    this.obstacles = this.terraceObstacles;
    this.box(t, 0, -0.3, 0, 18, 0.6, 12, '#8f9e99');
    this.box(t, 0, 0.015, 0, 17.85, 0.03, 11.9, '#cbd1c7');
    for (let x = -8; x <= 8; x += 2)
      for (let z = -5; z <= 5; z += 2)
        this.box(t, x, 0.036, z, 1.965, 0.012, 1.965, (x + z) % 4 ? '#b7c1b8' : '#c7cdbf', false);
    // Distant buildings are a backdrop beyond the guarded rooftop edge.
    for (let i = 0; i < 13; i++) {
      const x = -10 + i * 1.65,
        height = 2 + ((i * 7) % 9) * 0.36;
      const g = new THREE.Group();
      g.userData.softwareBackdrop = true;
      t.add(g);
      this.box(
        g,
        x,
        height / 2 - 1.5,
        -9.3,
        1.35,
        height,
        1.8,
        ['#9fb8b7', '#91adaa', '#acc1bb'][i % 3],
        false,
      );
      for (let row = 0; row < Math.floor(height / 0.55); row++)
        for (let col = 0; col < 3; col++)
          this.box(
            g,
            x - 0.4 + col * 0.4,
            -1.2 + row * 0.55,
            -8.38,
            0.14,
            0.2,
            0.02,
            '#d8ded0',
            false,
          );
    }
    for (let i = 0; i < 19; i++)
      this.box(t, -8.6 + i * 0.955, 0.65, -5.78, 0.065, 1.3, 0.065, '#5c776b');
    this.box(t, 0, 1.32, -5.78, 17.8, 0.08, 0.09, '#5c776b');
    for (let i = 0; i < 12; i++)
      this.box(t, -8.75, 0.65, -5.5 + i * 0.96, 0.065, 1.3, 0.065, '#5c776b');
    this.box(t, -8.75, 1.32, 0, 0.09, 0.08, 11.8, '#5c776b');
    this.label(t, 'THE ROOFTOP', -0.7, 1.04, -5.72, 3.9, 0.34, '#5c776b');
    this.box(t, -0.8, 0.57, -4.86, 4.3, 0.18, 0.82, '#c3a077');
    for (let i = 0; i < 7; i++)
      this.box(t, -2.74 + i * 0.64, 0.7, -4.86, 0.56, 0.08, 0.85, '#d9b78b');
    this.box(t, -0.8, 1.02, -5.23, 4.3, 0.62, 0.12, '#b68e63');
    for (const x of [-2.45, 0.85]) this.box(t, x, 0.3, -4.86, 0.13, 0.6, 0.75, '#57776b');
    this.block(-0.8, -4.86, 4.3, 0.96);
    for (const z of [-3.4, 0, 3.4]) {
      this.box(t, -7.7, 0.43, z, 1.45, 0.8, 2.3, '#bba184');
      this.box(t, -7.7, 0.85, z, 1.33, 0.04, 2.2, '#706954');
      this.plant(t, -7.7, z - 0.58, 0.87, 0.7, '#9c9e70');
      this.plant(t, -7.7, z + 0.58, 0.87, 0.75, '#9c9e70');
      this.block(-7.7, z, 1.45, 2.3);
    }
    this.cyl(t, 5.1, 0.89, 2.3, 0.82, 0.82, 0.12, '#d2b187', 24);
    this.cyl(t, 5.1, 0.43, 2.3, 0.09, 0.16, 0.86, '#5c776b');
    this.block(5.1, 2.3, 1.64, 1.64);
    this.mug(t, 4.77, 0.96, 2.5, PALETTE.orange);
    this.mug(t, 5.42, 0.96, 2.19, '#e4dbbf');
    this.paper(t, 5.09, 0.97, 2.43, 0.3);
    this.chair(t, 5.1, 0.83, '#85a496', Math.PI);
    this.chair(t, 5.1, 3.77, '#85a496');
    this.cyl(t, 5.1, 1.88, 2.3, 0.028, 0.035, 3.6, '#cab68b');
    this.cyl(t, 5.1, 3.59, 2.3, 0.15, 1.96, 0.53, '#ded3ae', 12);
    this.plant(t, 7.7, -4.6, 0.05, 1.5, '#c0a384');
    this.block(7.7, -4.6, 0.95, 0.95);
    this.plant(t, 7.7, 4.63, 0.05, 1.2, '#c0a384');
    this.block(7.7, 4.63, 0.9, 0.9);
    this.departmentEntrance(t);
    this.bake(t);
    for (const station of DEPARTMENT_STATIONS.terrace) this.makeStation(station, t);
  }
  private setRoomVisibility() {
    this.home.visible = this.isHome && !this.isNeighborhood;
    this.neighborhoodData.group.visible = this.isNeighborhood;
    this.office.visible = !this.isHome && this.department === 'studio';
    this.operations.visible = !this.isHome && this.department === 'operations';
    this.terrace.visible = !this.isHome && this.department === 'terrace';
    this.obstacles = this.isNeighborhood
      ? this.neighborhoodData.obstacles
      : this.isHome
        ? this.homeObstacles
        : this.department === 'operations'
          ? this.operationsObstacles
          : this.department === 'terrace'
            ? this.terraceObstacles
            : this.officeObstacles;
    const bg = this.isNeighborhood
      ? '#293d4d'
      : !this.isHome && this.department === 'terrace'
        ? '#cedfdb'
        : '#e7e6da';
    this.scene.background = new THREE.Color(bg);
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.set(bg);
  }
  public setDepartment(department: Department) {
    if (!['studio', 'operations', 'terrace'].includes(department)) return;
    if (!this.isHome && this.department === department) return;
    this.setPlayerActivity('idle');
    this.isHome = false;
    this.isNeighborhood = false;
    this.department = department;
    this.setRoomVisibility();
    this.stop();
    this.rebuildGrid();
    this.player.root.position.set(
      department === 'studio' ? 0 : 0,
      0.04,
      department === 'studio' ? 6.35 : 4.5,
    );
    this.player.root.rotation.y = Math.PI;
    this.cameraTarget.copy(this.player.root.position);
    this.resetCamera();
    this.setTime(this.time);
    if (department === 'studio') this.refreshCoworkerRoutes();
  }
  public getDepartment(): Department {
    return this.department;
  }
  public getHomeStations(): Station[] {
    const stations = this.homeStations.map((s) => ({ ...s }));
    if (this.cat?.visible)
      stations.push({
        id: 'home-cat',
        name: 'Miso',
        x: -0.7,
        z: 2.16,
        color: '#c69c72',
        hint: 'A little company · 20 min',
      });
    stations.push({
      id: 'home-projects',
      name: 'My own projects',
      x: -1.4,
      z: 4.5,
      color: '#82986d',
      hint: 'Make something that belongs to you',
    });
    return [
      ...stations,
      ...this.shelfStations,
      {
        id: 'home-window',
        name: 'The window garden',
        x: 1.56,
        z: -4.18,
        color: '#82966c',
        hint: 'Your plants and personal projects',
      },
    ];
  }
  public getDepartmentStations(department: Department): Station[] {
    return (
      department === 'studio' ? [...STATIONS, STUDIO_ELEVATOR] : DEPARTMENT_STATIONS[department]
    ).map((s) => ({ ...s }));
  }
  public getActiveStations(): Station[] {
    return this.isNeighborhood
      ? this.neighborhoodData.stations.map((s) => ({ ...s }))
      : this.isHome
        ? this.getHomeStations()
        : this.getDepartmentStations(this.department);
  }
  public setEveningArea(area: 'home' | 'neighborhood') {
    if (!this.isHome) return;
    const city = area === 'neighborhood';
    if (city === this.isNeighborhood) return;
    this.setPlayerActivity('idle');
    this.isNeighborhood = city;
    this.setRoomVisibility();
    this.stop();
    this.rebuildGrid();
    this.player.root.position.set(city ? 0 : -0.5, 0.04, city ? 6 : 4.3);
    this.player.root.rotation.y = Math.PI;
    this.cameraTarget.copy(this.player.root.position);
    this.resetCamera();
    this.setTime(this.time);
  }
  public setEveningCast(person: string | null, venue: 'cafe' | 'park' | 'bookshop' | null) {
    const signature = `${person}/${venue}`;
    if (signature === this.eveningCastSignature) return;
    this.eveningCastSignature = signature;
    for (const [id, c] of this.eveningActors) {
      c.root.visible = id === person && !!venue;
      if (c.root.visible && venue) {
        const p = this.neighborhoodData.gatherings[venue];
        c.root.position.set(p.x + 0.72, 0.04, p.z);
        c.root.rotation.y = -Math.PI / 2;
      }
    }
  }
  private createHomeTools() {
    const prop = (id: HomePose, hand: THREE.Object3D) => {
      const g = new THREE.Group();
      g.visible = false;
      hand.add(g);
      this.homeTools.set(id, g);
      return g;
    };
    const notebook = prop('sketch', this.player.leftArm);
    this.box(notebook, 0.05, -0.46, 0.1, 0.36, 0.052, 0.42, '#ad795a');
    this.box(notebook, 0.05, -0.45, 0.1, 0.33, 0.045, 0.39, '#eee3c8');
    const phone = prop('phone', this.player.rightArm);
    this.box(phone, 0, -0.47, 0.07, 0.12, 0.22, 0.032, '#364d4a');
    this.box(phone, 0, -0.46, 0.091, 0.105, 0.168, 0.009, '#97b4a4');
    const guitar = prop('music', this.player.body);
    this.sphere(guitar, 0.08, 0.8, 0.29, 0.24, '#b78353', [1.1, 1.15, 0.37]);
    this.sphere(guitar, -0.06, 0.91, 0.29, 0.17, '#b78353', [1, 1, 0.42]);
    const neck = this.box(guitar, -0.3, 1.06, 0.29, 0.52, 0.067, 0.06, '#6b4736');
    neck.rotation.z = -0.42;
    this.sphere(guitar, 0.045, 0.86, 0.374, 0.073, '#4a3a33', [1, 1, 0.2]);
    const can = prop('garden', this.player.rightArm);
    this.cyl(can, 0, -0.48, 0.11, 0.105, 0.12, 0.21, '#738b80');
    this.rod(
      can,
      new THREE.Vector3(0, -0.47, 0.11),
      new THREE.Vector3(0.2, -0.43, 0.23),
      0.023,
      '#738b80',
    );
    const spoon = prop('stir', this.player.rightArm);
    this.rod(
      spoon,
      new THREE.Vector3(0, -0.47, 0.06),
      new THREE.Vector3(0, -0.76, 0.12),
      0.019,
      '#a67a4c',
    );
    this.sphere(spoon, 0, -0.78, 0.12, 0.045, '#b58a59', [1, 0.5, 1]);
  }
  public setGardenGrowth(stage: number) {
    stage = Math.max(-1, Math.min(4, Math.floor(stage)));
    if (this.growth === stage) return;
    this.growth = stage;
    if (!this.growing.parent) this.personalHome.add(this.growing);
    this.growing.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.growing.clear();
    if (stage < 0) return;
    for (let i = 0; i < 3; i++) {
      const x = 1.0 + i * 0.43;
      this.cyl(this.growing, x, 1.05, -5.44, 0.15, 0.11, 0.22, '#af775c');
      this.cyl(this.growing, x, 1.16, -5.44, 0.13, 0.13, 0.022, '#725a42');
      for (let j = 0; j < stage + 1; j++) {
        this.sphere(
          this.growing,
          x + Math.sin(j * 2 + i) * 0.07,
          1.19 + j * 0.085,
          -5.43 + Math.cos(j * 2 + i) * 0.04,
          0.056 + j * 0.009,
          j % 2 ? '#72905b' : '#8aab75',
          [1, 1.5, 0.6],
        );
      }
    }
  }
  public setPersonalHome(pet: boolean, bond: number, completed: string[]) {
    this.catBond = bond;
    const signature = `${pet}/${completed.join('|')}`;
    if (signature === this.personalHomeSignature) return;
    this.personalHomeSignature = signature;
    if (!this.personalHome.parent) this.home.add(this.personalHome);
    if (pet && !this.cat) {
      const cat = new THREE.Group();
      cat.position.set(-0.7, 0.07, 1.5);
      this.personalHome.add(cat);
      this.cat = cat;
      this.sphere(cat, 0, 0.3, 0, 0.3, '#c6a17b', [1.35, 0.85, 0.75]);
      this.sphere(cat, 0.3, 0.44, 0.01, 0.2, '#c6a17b', [0.9, 1, 0.9]);
      this.sphere(cat, 0.42, 0.39, 0.07, 0.09, '#efdebd', [1, 0.6, 1]);
      for (const z of [-0.115, 0.12]) {
        const ear = this.mesh(cat, new THREE.ConeGeometry(0.08, 0.19, 3), '#ad845f', 0.3, 0.63, z);
        ear.rotation.y = Math.PI / 4;
        this.sphere(cat, 0.43, 0.49, z * 0.75, 0.026, '#394c35');
      }
      this.sphere(cat, 0.47, 0.4, 0.05, 0.023, '#8e6654');
      for (const x of [-0.19, 0.2])
        for (const z of [-0.12, 0.12]) this.box(cat, x, 0.12, z, 0.1, 0.19, 0.1, '#b48f6c');
      this.catTail = this.cyl(cat, -0.35, 0.41, 0, 0.055, 0.065, 0.52, '#b99069', 8);
      this.catTail.rotation.z = -0.6;
      const station = {
        id: 'home-cat',
        name: 'Miso',
        x: -0.7,
        z: 2.16,
        color: '#c69c72',
        hint: 'A little company · 20 min',
      };
      cat.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.userData.station = station;
          this.picks.push(o);
        }
      });
      const bowl = this.cyl(this.personalHome, -1.18, 0.09, 1.62, 0.18, 0.21, 0.13, '#6e8d77');
      bowl.name = 'miso-bowl';
    }
    if (this.cat) this.cat.visible = pet;
    const bowl = this.personalHome.getObjectByName('miso-bowl');
    if (bowl) bowl.visible = pet;
    for (const id of ['zine', 'garden', 'music', 'community'])
      if (!completed.includes(id)) {
        const previous = this.home.getObjectByName(`made-${id}`);
        if (previous) {
          previous.removeFromParent();
          previous.traverse((o) => {
            if (o instanceof THREE.Mesh) o.geometry.dispose();
          });
        }
      }
    for (const id of completed) {
      if (this.home.getObjectByName(`made-${id}`)) continue;
      const object = new THREE.Group();
      object.name = `made-${id}`;
      this.personalHome.add(object);
      if (id === 'garden') {
        /* setGardenGrowth renders the same plants from seed to harvest. */
      } else if (id === 'music') {
        this.sphere(object, -6.75, 0.6, 1.4, 0.28, '#ba8b55', [1, 1.25, 0.4]);
        this.sphere(object, -6.75, 0.92, 1.4, 0.2, '#ba8b55', [1, 1, 0.5]);
        this.box(object, -6.75, 1.23, 1.4, 0.1, 0.6, 0.07, '#6e4c37');
        this.sphere(object, -6.75, 0.68, 1.53, 0.08, '#53392e');
      } else {
        const x = id === 'zine' ? 2.8 : 3.2;
        this.box(object, x, 0.61, 1.28, 0.4, 0.07, 0.3, id === 'zine' ? '#d8a36d' : '#9db087');
        const living = this.homeParts.get('living')?.group;
        if (living) living.add(object);
      }
    }
  }
  public setMementos(items: string[]) {
    const signature = [...items].sort().join('|');
    if (signature === this.mementoSignature) return;
    this.mementoSignature = signature;
    const old = new Set<THREE.BufferGeometry>();
    this.mementoGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) old.add(o.geometry);
    });
    this.mementoGroup.clear();
    old.forEach((g) => {
      g.dispose();
    });
    for (const [i, id] of items.slice(0, 13).entries()) {
      const col = i % 7,
        row = Math.floor(i / 7),
        x = -6.55 + col * 0.88,
        y = 2.55 - row * 0.83;
      const color = id.startsWith('craft')
        ? '#dd966d'
        : id.startsWith('connection')
          ? '#9aae8b'
          : id.startsWith('independence')
            ? '#89aebc'
            : '#c9b05f';
      this.box(this.mementoGroup, x, y, -5.82, 0.62, 0.69, 0.085, '#80664f', false);
      this.box(this.mementoGroup, x, y, -5.765, 0.5, 0.57, 0.024, '#f7eed8', false);
      this.box(this.mementoGroup, x - 0.08, y + 0.035, -5.74, 0.2, 0.25, 0.015, color, false);
      this.box(this.mementoGroup, x + 0.1, y - 0.08, -5.72, 0.14, 0.12, 0.015, '#526b68', false);
    }
  }
  public setKeepsakes(who: Person[]) {
    if (!this.shelfObjects.size && !who.length) return;
    this.shelfStations = [];
    for (const [i, person] of CAST.entries()) {
      let group = this.shelfObjects.get(person);
      if (!who.includes(person)) {
        if (group) group.visible = false;
        continue;
      }
      const x = -1.84 + i * 1.04;
      const station: Station = {
        id: 'home-keepsake:' + person,
        name: STORIES[person].item,
        x,
        z: -3.36,
        color: '#d6aa78',
        hint: 'Remember how it got here',
      };
      this.shelfStations.push(station);
      if (group) {
        group.visible = true;
        continue;
      }
      group = new THREE.Group();
      group.position.set(x, 2.14, -5.45);
      this.personalHome.add(group);
      this.shelfObjects.set(person, group);
      this.box(group, 0, 0, 0, 0.94, 0.09, 0.45, '#b68e62');
      if (person === 'maya') {
        this.box(group, 0, 0.36, 0.01, 0.65, 0.6, 0.055, '#785e45');
        this.box(group, 0, 0.36, 0.05, 0.57, 0.5, 0.025, '#f7e7cb');
        for (const a of [-0.13, 0.1]) {
          this.box(group, a, 0.31, 0.081, 0.145, 0.105, 0.012, '#729087');
          const rim = this.mesh(
            group,
            new THREE.TorusGeometry(0.044, 0.009, 5, 8),
            '#546c60',
            a + 0.079,
            0.325,
            0.088,
            false,
          );
          rim.scale.x = 0.8;
        }
        this.box(group, 0, 0.213, 0.081, 0.43, 0.014, 0.012, '#bd8e70');
      } else if (person === 'theo') {
        const bowl = this.mesh(
          group,
          new THREE.LatheGeometry(
            [
              new THREE.Vector2(0.07, 0),
              new THREE.Vector2(0.16, 0.035),
              new THREE.Vector2(0.29, 0.21),
              new THREE.Vector2(0.265, 0.21),
              new THREE.Vector2(0.13, 0.055),
              new THREE.Vector2(0.06, 0.035),
            ],
            16,
          ),
          '#7397a7',
          0,
          0.065,
          0.01,
        );
        bowl.rotation.z = 0.12;
      } else if (person === 'jules') {
        this.box(group, 0, 0.255, 0, 0.63, 0.4, 0.26, '#a87750');
        this.box(group, -0.08, 0.255, 0.142, 0.32, 0.25, 0.025, '#544d42');
        for (let j = 0; j < 4; j++)
          this.box(group, -0.08, 0.175 + j * 0.05, 0.164, 0.28, 0.012, 0.012, '#c39b77');
        this.sphere(group, 0.18, 0.29, 0.149, 0.051, '#e8c173');
        this.box(group, 0, 0.424, 0.14, 0.44, 0.025, 0.02, '#dbbc80');
        this.rod(
          group,
          new THREE.Vector3(0.23, 0.44, 0),
          new THREE.Vector3(0.36, 0.69, -0.02),
          0.012,
          '#8d9c98',
        );
      } else {
        this.box(group, 0, 0.236, 0, 0.64, 0.37, 0.09, '#596760');
        this.box(group, 0, 0.265, 0.055, 0.54, 0.22, 0.017, '#dfbc76');
        for (const a of [-0.14, 0.14]) {
          const reel = this.mesh(
            group,
            new THREE.TorusGeometry(0.049, 0.014, 6, 10),
            '#635446',
            a,
            0.25,
            0.075,
            false,
          );
          reel.rotation.z = 0.3;
        }
        this.box(group, 0, 0.13, 0.065, 0.24, 0.027, 0.012, '#d9caa4');
      }
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.userData.station = station;
          this.picks.push(o);
        }
      });
    }
  }
  public startVisit(person: Person, station: 'coffee' | 'lounge'): boolean {
    if (this.isHome || this.department !== 'studio' || this.visit) return false;
    const npc = this.npcs.find((n) => n.id === person),
      anchor = STATIONS.find((s) => s.id === station);
    if (!npc || !anchor) return false;
    const here = npc.root.position.clone();
    if (!this.isClear(here.x, here.z)) {
      const i = this.nearestGrid(here.x, here.z);
      if (i < 0) return false;
      here.copy(this.gridPoint(i));
    }
    const route = this.routeBetween(here, anchor.x - 0.65, anchor.z);
    if (!route || !this.goTo(anchor.x + 0.65, anchor.z)) return false;
    npc.root.position.copy(here);
    this.visit = { person, station, talking: false };
    npc.seated = false;
    npc.overheard = false;
    npc.route = route.path;
    npc.routeIndex = 0;
    npc.arrivalYaw = Math.PI / 2;
    return true;
  }
  public finishVisitWalk() {
    if (!this.visit) return;
    const npc = this.npcs.find((n) => n.id === this.visit!.person),
      end = this.path.at(-1),
      other = npc?.route?.at(-1);
    if (end) this.player.root.position.copy(end);
    this.stop();
    if (npc) {
      if (other) npc.root.position.copy(other);
      npc.route = undefined;
      npc.routeIndex = 0;
    }
  }
  public visitReady(): boolean {
    if (!this.visit || this.path.length) return false;
    const npc = this.npcs.find((n) => n.id === this.visit!.person);
    if (!npc || npc.route?.length || this.player.root.position.distanceTo(npc.root.position) > 2.15)
      return false;
    const a = this.player.root.position,
      b = npc.root.position;
    this.player.root.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    npc.root.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
    this.visit.talking = true;
    return true;
  }
  public focusMoment() {
    if (this.rememberedCamera) return;
    this.rememberedCamera = { mode: this.cameraMode, yaw: this.yaw, zoom: this.zoomLevel };
    this.yaw = 0.22;
    this.zoomLevel = 1.65;
    this.setCameraMode('follow');
  }
  public finishVisit() {
    const v = this.visit;
    this.visit = null;
    if (v) {
      const npc = this.npcs.find((n) => n.id === v.person);
      if (npc && !this.isHome && this.department === 'studio') this.scheduleCoworker(npc);
    }
    if (this.rememberedCamera) {
      const c = this.rememberedCamera;
      this.rememberedCamera = null;
      this.yaw = c.yaw;
      this.zoomLevel = c.zoom;
      this.setCameraMode(c.mode);
    }
  }
  public setFloorScene(view: ReturnType<FloorEngine['getSnapshot']>) {
    const a = view.active;
    this.floorVisual = {
      incident: a
        ? {
            station: a.station,
            target: a.target,
            kind: a.puzzle.kind,
            status: a.assistant
              ? 'helper'
              : a.step === 0
                ? 'collect'
                : a.step === 1
                  ? 'deliver'
                  : 'repair',
            remaining: a.remaining,
          }
        : null,
      carrying: !!a?.carrying,
      completed: view.successes,
      tier: view.tier,
      upgrades: view.upgrades.filter((u) => u.owned).map((u) => u.id),
      active: !this.isHome && this.department === 'studio',
    };
  }
  public capturePhoto(): Promise<Blob> {
    this.renderer.render(this.scene, this.camera);
    return new Promise((resolve, reject) =>
      this.canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Scene capture failed'))),
        'image/png',
      ),
    );
  }
  public setCameraMode(mode: CameraMode) {
    if (mode !== 'overhead' && mode !== 'follow') return;
    this.cameraMode = mode;
    this.camera =
      mode === 'follow'
        ? this.renderer instanceof SoftwareRenderer
          ? this.softwareFollowCamera
          : this.followCamera
        : this.overheadCamera;
    if (mode === 'follow') this.cameraTarget.copy(this.player.root.position).y = 1.0;
    this.positionCamera(true);
  }
  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }
  public setPlayerActivity(activity: PlayerActivity) {
    if (
      ![
        'idle',
        'typing',
        'coffee',
        'carry',
        'rest',
        'repair',
        'sketch',
        'phone',
        'music',
        'garden',
        'pet',
        'stir',
      ].includes(activity) ||
      activity === this.playerActivity
    )
      return;
    if (this.standingPosition) {
      this.player.root.position.copy(this.standingPosition);
      this.standingPosition = null;
    }
    this.playerActivity = activity;
    for (const [pose, prop] of this.homeTools) prop.visible = pose === activity;
    if (this.isHome && !this.isNeighborhood && ['pet', 'garden', 'stir'].includes(activity)) {
      const p = this.player.root.position,
        to =
          activity === 'pet' ? [-0.7, 1.5] : activity === 'garden' ? [1.56, -5.44] : [4.1, -4.85];
      this.player.root.rotation.y = Math.atan2(to[0] - p.x, to[1] - p.z);
    }
    this.playerMug.visible = activity === 'coffee';
    this.playerFolder.visible = activity === 'carry';
    if (activity === 'repair' && this.floorVisual.incident) {
      const anchors: Record<string, [number, number]> = {
        desk: [-4.8, -0.5],
        printer: [9.13, -0.2],
        meeting: [6.4, -4.28],
        archive: [0.05, -7.89],
        coffee: [-9.65, 7.3],
        water: [-10.72, 1.6],
      };
      const target = anchors[this.floorVisual.incident.target || this.floorVisual.incident.station];
      if (target) {
        const p = this.player.root.position;
        this.player.root.rotation.y = Math.atan2(target[0] - p.x, target[1] - p.z);
      }
    }
    this.player.body.rotation.set(0, 0, 0);
    this.player.leftArm.rotation.z = 0;
    this.player.rightArm.rotation.z = 0;
    if (activity === 'typing' && !this.isHome) {
      const position =
        this.department === 'operations'
          ? new THREE.Vector3(-4.2, 0.04, 0.28)
          : new THREE.Vector3(-4.8, 0.04, 0.64);
      if (this.department !== 'terrace' && this.player.root.position.distanceTo(position) < 3.5) {
        this.standingPosition = this.player.root.position.clone();
        this.player.root.position.copy(position);
        this.player.root.rotation.y = Math.PI;
        this.stop();
      }
    }
    if (
      ['rest', 'sketch', 'phone', 'music'].includes(activity) &&
      this.isHome &&
      !this.isNeighborhood
    ) {
      const seat = this.transformedHomePoint('living', 3.1, 3.52);
      this.standingPosition = this.player.root.position.clone();
      this.player.root.position.set(seat.x, 0.14, seat.z);
      this.player.root.rotation.y = Math.PI + (this.homeParts.get('living')?.group.rotation.y ?? 0);
      this.stop();
    } else if (activity === 'rest' && !this.isHome && this.department === 'terrace') {
      this.standingPosition = this.player.root.position.clone();
      this.player.root.position.set(-0.8, 0.06, -4.73);
      this.player.root.rotation.y = 0;
      this.stop();
    } else if (activity === 'rest' && !this.isHome && this.department === 'studio') {
      const lounge = STATIONS.find((s) => s.id === 'lounge')!;
      if (
        Math.hypot(this.player.root.position.x - lounge.x, this.player.root.position.z - lounge.z) <
        3.8
      ) {
        this.standingPosition = this.player.root.position.clone();
        this.player.root.position.set(6.12, 0.14, 7.29);
        this.player.root.rotation.y = Math.PI;
        this.stop();
      }
    }
  }
  public getPlayerActivity(): PlayerActivity {
    return this.playerActivity;
  }
  public setCoworkerRoutines(routines: CoworkerRoutine[]) {
    if (!Array.isArray(routines)) return;
    for (const routine of routines) {
      const npc = this.npcs.find((n) => n.id === routine.id.toLowerCase());
      if (!npc) continue;
      const signature = `${routine.station}/${routine.activity}/${routine.mood}`;
      if (npc.routineSignature === signature) continue;
      const scheduleChanged =
        npc.routine?.station !== routine.station || npc.routine?.activity !== routine.activity;
      npc.routine = { ...routine };
      npc.routineSignature = signature;
      if (npc.moodMarker) {
        npc.moodMarker.visible = true;
        const mood = String(routine.mood).toLowerCase();
        (npc.moodMarker.material as THREE.MeshBasicMaterial).color.set(
          /stress|tense|overload|overwhelm|frustrat|tired|worr|anxious|guard|drain/i.test(mood)
            ? '#d98c6a'
            : /happy|bright|energ|inspir|proud|support|content|encourag/i.test(mood)
              ? '#9fc488'
              : '#92b4c1',
        );
      }
      // Remember schedule changes during a conversation without restarting its route.
      if (scheduleChanged && !npc.overheard && !this.isHome && this.department === 'studio')
        this.scheduleCoworker(npc);
    }
  }
  public setOverheardScene(encounter: OverheardScene | null) {
    const ids =
      encounter && Array.isArray(encounter.participants)
        ? [
            ...new Set(
              encounter.participants
                .filter((id) => typeof id === 'string')
                .map((id) => id.toLowerCase()),
            ),
          ]
        : [];
    const valid =
      encounter &&
      typeof encounter.id === 'string' &&
      encounter.id.length > 0 &&
      ['coffee', 'lounge', 'archive', 'meeting', 'water'].includes(encounter.station) &&
      ids.length === 2 &&
      ids.every((id) => this.npcs.some((npc) => npc.id === id && npc.id !== 'visitor'));
    const scene = valid
      ? { id: encounter.id, station: encounter.station, participants: ids }
      : null;
    const signature = scene ? `${scene.id}/${scene.station}/${scene.participants.join('/')}` : '';
    if (signature === this.overheardSignature) return;
    const changed = new Set([
      ...(this.overheardScene?.participants ?? []),
      ...(scene?.participants ?? []),
    ]);
    this.overheardScene = scene;
    this.overheardSignature = signature;
    for (const npc of this.npcs)
      if (changed.has(npc.id)) {
        if (npc.speechMarker) npc.speechMarker.visible = false;
        if (!this.isHome && this.department === 'studio') this.scheduleCoworker(npc);
        else {
          npc.route = undefined;
          npc.routeIndex = 0;
          npc.overheard = false;
        }
      }
  }
  private refreshCoworkerRoutes() {
    for (const npc of this.npcs) if (npc.id !== 'visitor') this.scheduleCoworker(npc);
  }
  private scheduleCoworker(npc: NPC) {
    if (this.visit?.person === npc.id) return;
    const routine = npc.routine ?? {
      id: npc.id,
      station: npc.id,
      activity: 'Working',
      mood: 'Focused',
    };
    const index = this.npcs.indexOf(npc);
    const station = STATIONS.find((s) => s.id === routine.station) ?? STATIONS[0];
    const floorHelp = /Helping on the floor/.test(routine.activity);
    const ownDesk =
      !floorHelp &&
      (routine.station === npc.id || routine.station === 'desk' || routine.station === 'boss');
    const encounter = this.overheardScene,
      participant = encounter?.participants.indexOf(npc.id) ?? -1;
    npc.overheard = participant >= 0;
    let x = station.x,
      z = station.z;
    if (ownDesk) {
      x = npc.origin.x;
      z = npc.origin.z;
    } else if (floorHelp) {
      x = station.x + 0.5;
      z = station.z;
    } else if (routine.station === 'meeting') {
      x = 4.8 + (index % 3) * 1.6;
      z = index < 3 ? -2.45 : -6.02;
    } else if (routine.station === 'lounge') {
      x = 4.3 + (index % 3) * 1.4;
      z = 3.82 + Math.floor(index / 3) * 0.5;
    } else if (routine.station === 'coffee') {
      x = -9.75 + (index % 4) * 0.95;
      z = 5.55 - Math.floor(index / 4) * 0.55;
    } else {
      x += Math.sin(index * 2.1) * 0.7;
      z += Math.cos(index * 2.1) * 0.5;
    }
    if (encounter && participant >= 0) {
      const anchor = STATIONS.find((s) => s.id === encounter.station)!;
      // The original interaction point stays open between the two colleagues.
      // These offsets fit all five station aisles; normal pathfinding still validates them.
      x = anchor.x + (participant === 0 ? -0.72 : 0.72);
      z = anchor.z;
    }
    const current = npc.root.position;
    if (!this.isClear(current.x, current.z)) {
      const nearest = this.nearestGrid(current.x, current.z);
      if (nearest >= 0) current.copy(this.gridPoint(nearest));
    }
    const result = this.routeBetween(current.clone(), x, z);
    npc.route = result?.path;
    npc.routeIndex = 0;
    npc.seated = !npc.overheard && ownDesk && npc.seatedAtOrigin;
    npc.arrivalYaw = npc.overheard
      ? participant === 0
        ? Math.PI / 2
        : -Math.PI / 2
      : ownDesk
        ? npc.id === 'morgan'
          ? 0
          : Math.PI
        : routine.station === 'meeting'
          ? z > -4
            ? Math.PI
            : 0
          : routine.station === 'lounge'
            ? 0
            : routine.station === 'coffee'
              ? 0
              : undefined;
  }
  public getCoworkerPosition(id: string): {
    x: number;
    z: number;
    station: string;
    activity: string;
    mood: string | number;
    department: Department;
  } | null {
    const npc = this.npcs.find((n) => n.id === (id === 'boss' ? 'morgan' : id.toLowerCase()));
    if (!npc) return null;
    return {
      x: npc.root.position.x,
      z: npc.root.position.z,
      station: npc.overheard ? this.overheardScene!.station : (npc.routine?.station ?? 'desk'),
      activity: npc.overheard
        ? npc.route?.length
          ? 'Joining a conversation'
          : 'In a quiet conversation'
        : (npc.routine?.activity ?? 'Working'),
      mood: npc.routine?.mood ?? 'Focused',
      department: 'studio',
    };
  }
  public getCoworkerStation(id: string): Station | null {
    const npc = this.npcs.find((n) => n.id === (id === 'boss' ? 'morgan' : id.toLowerCase()));
    if (!npc || npc.id === 'visitor') return null;
    if (npc.id === 'morgan')
      return {
        ...STATIONS.find((s) => s.id === 'boss')!,
        x: npc.root.position.x,
        z: npc.root.position.z,
      };
    const names: Record<string, string> = {
      maya: 'Maya',
      theo: 'Theo',
      jules: 'Jules',
      morgan: 'Morgan',
      leon: 'Leon',
    };
    return {
      id: `npc:${npc.id}`,
      name: names[npc.id] ?? npc.id,
      x: npc.root.position.x,
      z: npc.root.position.z,
      color: `#${npc.shirt.color.getHexString()}`,
      hint: npc.overheard
        ? 'In a quiet conversation'
        : (npc.routine?.activity ?? 'Catch up with a colleague'),
    };
  }

  /** Static geometry is merged per material, reducing hundreds of desk/plant meshes to dozens of draws. */
  private bake(root: THREE.Group) {
    // Keep each convex primitive separate for the CPU painter; GPU rendering still
    // merges static geometry to minimise draw calls.
    if (this.renderer instanceof SoftwareRenderer) return;
    root.updateMatrixWorld(true);
    const groups = new Map<
      string,
      {
        material: THREE.Material;
        geometries: THREE.BufferGeometry[];
        cast: boolean;
        backdrop: boolean;
      }
    >();
    const removals: THREE.Mesh[] = [];
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
      let p: THREE.Object3D | null = obj,
        backdrop = false;
      while (p && p !== root) {
        if (p.userData.keep) return;
        backdrop ||= !!p.userData.softwareBackdrop;
        p = p.parent;
      }
      const geometry = obj.geometry.clone();
      geometry.applyMatrix4(obj.matrixWorld);
      // All procedural primitive types share position, normal and UV attributes.
      const key = obj.material.uuid + (backdrop ? '/backdrop' : '/interior');
      const bucket = groups.get(key) ?? {
        material: obj.material,
        geometries: [] as THREE.BufferGeometry[],
        cast: false,
        backdrop,
      };
      bucket.geometries.push(geometry);
      bucket.cast ||= obj.castShadow;
      groups.set(key, bucket);
      removals.push(obj);
    });
    for (const value of groups.values()) {
      const merged = mergeGeometries(value.geometries, false);
      if (merged) {
        const mesh = new THREE.Mesh(merged, value.material);
        mesh.castShadow = value.cast;
        mesh.receiveShadow = true;
        mesh.userData.softwareBackdrop = value.backdrop;
        root.add(mesh);
      }
      for (const g of value.geometries) g.dispose();
    }
    for (const mesh of removals) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
  }
  private makeStation(station: Station, parent = this.office, volumeShape?: number[]) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: station.color,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = this.mesh(
      parent,
      new THREE.RingGeometry(0.31, 0.37, 40),
      ringMat,
      station.x,
      0.095,
      station.z,
      false,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.userData.keep = true;
    const dot = this.mesh(
      parent,
      new THREE.OctahedronGeometry(0.1),
      new THREE.MeshStandardMaterial({
        color: station.color,
        emissive: station.color,
        emissiveIntensity: 0.12,
        roughness: 0.6,
      }),
      station.x,
      0.34,
      station.z,
      false,
    );
    this.rings.push({ station, ring, dot });
    const volumes: Record<string, number[]> = {
      desk: [-4.8, -0.5, 2.9, 1.6, 2.2],
      coffee: [-8.25, 7.35, 5, 1.8, 1.9],
      water: [-10.72, 1.6, 1, 1, 2.1],
      printer: [9.35, -0.2, 2.5, 1.4, 1.7],
      meeting: [6.4, -4.25, 4.8, 2.6, 1.5],
      lounge: [7.8, 6.6, 3.2, 3.7, 1.3],
      archive: [-0.2, -7.89, 4.8, 0.9, 2.3],
      boss: [-8.75, -6.23, 3.8, 1.6, 1.8],
      exit: [0, 7.7, 3.2, 1.5, 0.25],
    };
    const v = volumeShape ?? volumes[station.id] ?? [station.x, station.z, 1, 1, 0.45];
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const volume = this.box(parent, v[0], v[4] / 2, v[1], v[2], v[4], v[3], mat, false);
    volume.userData.station = station;
    this.picks.push(volume);
    const markerPick = this.cyl(parent, station.x, 0.21, station.z, 0.57, 0.57, 0.4, station.color);
    markerPick.material = mat;
    markerPick.castShadow = false;
    markerPick.userData.station = station;
    this.picks.push(markerPick);
  }
  private character(
    color: string,
    skin: string,
    hair: string,
    seed: number,
    casual = false,
  ): Character {
    const root = new THREE.Group(),
      body = new THREE.Group();
    root.add(body);
    const shirt = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
    const torso = this.box(body, 0, 1.0, 0, 0.49, 0.54, 0.3, shirt);
    torso.geometry.translate(0, 0.01, 0);
    this.box(body, 0, 0.76, 0, 0.46, 0.09, 0.31, '#45514a');
    this.cyl(body, 0, 1.34, 0, 0.072, 0.077, 0.12, skin, 8);
    this.sphere(body, 0, 1.56, 0, 0.225, skin, [0.86, 1.09, 0.85]);
    this.sphere(body, 0, 1.697, -0.045, 0.211, hair, [0.98, 0.6, 0.92]);
    this.box(body, 0, 1.6, -0.176, 0.32, 0.24, 0.075, hair);
    if (seed % 3 === 1) {
      this.sphere(body, 0.19, 1.59, -0.11, 0.12, hair);
      this.sphere(body, -0.19, 1.59, -0.11, 0.12, hair);
    }
    if (seed % 3 === 2) this.sphere(body, 0, 1.56, -0.25, 0.13, hair);
    this.box(body, -0.075, 1.57, 0.178, 0.03, 0.034, 0.014, '#34332e', false);
    this.box(body, 0.075, 1.57, 0.178, 0.03, 0.034, 0.014, '#34332e', false);
    this.box(body, 0, 1.505, 0.2, 0.043, 0.045, 0.043, skin, false);
    this.box(body, 0, 1.449, 0.18, 0.065, 0.015, 0.012, '#a16e54', false);
    if (seed === 3 || seed === 0) {
      for (const x of [-0.079, 0.079]) {
        const glasses = this.mesh(
          body,
          new THREE.TorusGeometry(0.064, 0.01, 4, 10),
          '#4b4e41',
          x,
          1.57,
          0.202,
          false,
        );
        glasses.scale.y = 0.82;
      }
      this.box(body, 0, 1.573, 0.207, 0.032, 0.012, 0.015, '#4b4e41', false);
    }
    // Collar, lanyard and a tiny portrait badge are legible even at diorama scale.
    for (const sign of [-1, 1]) {
      const collar = this.box(
        body,
        sign * 0.078,
        1.243,
        0.159,
        0.1,
        0.075,
        0.024,
        PALETTE.cream,
        false,
      );
      collar.rotation.z = sign * -0.28;
    }
    if (!casual) {
      for (const sign of [-1, 1]) {
        const lanyard = this.box(
          body,
          sign * 0.047,
          1.119,
          0.169,
          0.018,
          0.19,
          0.011,
          '#e6c66f',
          false,
        );
        lanyard.rotation.z = sign * -0.19;
      }
      this.box(body, 0, 1.003, 0.179, 0.125, 0.145, 0.018, PALETTE.cream, false);
      this.box(body, -0.025, 1.025, 0.192, 0.043, 0.052, 0.01, '#86a794', false);
    }
    const leftLeg = new THREE.Group(),
      rightLeg = new THREE.Group(),
      leftKnee = new THREE.Group(),
      rightKnee = new THREE.Group(),
      leftArm = new THREE.Group(),
      rightArm = new THREE.Group();
    leftLeg.position.set(-0.13, 0.75, 0);
    rightLeg.position.set(0.13, 0.75, 0);
    leftArm.position.set(-0.29, 1.23, 0);
    rightArm.position.set(0.29, 1.23, 0);
    body.add(leftLeg, rightLeg, leftArm, rightArm);
    for (const [leg, knee] of [
      [leftLeg, leftKnee],
      [rightLeg, rightKnee],
    ]) {
      this.box(leg, 0, -0.165, 0, 0.185, 0.33, 0.23, '#46534d');
      knee.position.y = -0.33;
      leg.add(knee);
      this.box(knee, 0, -0.15, 0, 0.175, 0.3, 0.22, '#46534d');
      this.box(knee, 0, -0.34, 0.07, 0.22, 0.13, 0.36, '#eee4d1');
      this.box(knee, 0, -0.4, 0.075, 0.23, 0.035, 0.38, '#6b7063');
    }
    for (const arm of [leftArm, rightArm]) {
      this.box(arm, 0, -0.17, 0, 0.145, 0.31, 0.22, shirt);
      this.box(arm, 0, -0.375, 0.015, 0.115, 0.16, 0.16, skin);
      this.sphere(arm, 0, -0.465, 0.027, 0.073, skin, [0.8, 1, 1]);
    }
    const shadow = this.mesh(
      root,
      new THREE.CircleGeometry(0.37, 28),
      new THREE.MeshBasicMaterial({
        color: '#314139',
        transparent: true,
        opacity: 0.17,
        depthWrite: false,
      }),
      0,
      0.015,
      0,
      false,
    );
    shadow.rotation.x = -Math.PI / 2;
    return {
      root,
      body,
      leftLeg,
      rightLeg,
      leftKnee,
      rightKnee,
      leftArm,
      rightArm,
      shirt,
      phase: seed * 1.74,
    };
  }
  private addNPC(
    x: number,
    z: number,
    color: string,
    skin: string,
    hair: string,
    seated: boolean,
    seed: number,
  ): NPC {
    const c = this.character(color, skin, hair, seed);
    c.root.position.set(x, 0.045, z);
    c.root.rotation.y = seed === 3 ? 0 : Math.PI;
    c.seated = seated;
    if (seated) {
      c.body.position.y = -0.08;
      c.leftLeg.rotation.x = c.rightLeg.rotation.x = -Math.PI / 2;
      c.leftKnee.rotation.x = c.rightKnee.rotation.x = Math.PI / 2;
      c.leftArm.rotation.x = c.rightArm.rotation.x = -0.85;
    }
    const npc: NPC = {
      ...c,
      id: ['maya', 'theo', 'jules', 'morgan', 'leon', 'visitor'][seed] ?? `visitor-${seed}`,
      origin: c.root.position.clone(),
      routeIndex: 0,
      speed: 1.45,
      seatedAtOrigin: seated,
    };
    const moodMarker = this.mesh(
      c.root,
      new THREE.OctahedronGeometry(0.075),
      new THREE.MeshBasicMaterial({ color: '#8ebfa4' }),
      0,
      2.02,
      0,
      false,
    );
    moodMarker.visible = false;
    npc.moodMarker = moodMarker;
    if (seed < 5) {
      const speech = new THREE.Group(),
        ink = new THREE.MeshBasicMaterial({ color: PALETTE.cream });
      // Build once and reuse; polling encounters never allocates meshes or textures.
      for (let dot = 0; dot < 3; dot++)
        this.mesh(
          speech,
          new THREE.SphereGeometry(0.055, 8, 6),
          ink,
          (dot - 1) * 0.155,
          0,
          0,
          false,
        );
      speech.position.y = 2.1;
      speech.visible = false;
      c.root.add(speech);
      npc.speechMarker = speech;
    }
    const mug = new THREE.Group();
    this.mug(mug, 0, -0.47, 0.045, PALETTE.cream);
    c.rightArm.add(mug);
    mug.visible = false;
    npc.mug = mug;
    const folder = new THREE.Group();
    this.box(folder, 0.04, -0.33, 0.075, 0.36, 0.51, 0.06, '#d6b57b');
    c.leftArm.add(folder);
    folder.visible = false;
    npc.folder = folder;
    if (seed < 5) {
      const pick = this.box(
        c.root,
        0,
        0.98,
        0,
        0.77,
        1.9,
        0.7,
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
        false,
      );
      pick.userData.npcId = npc.id;
      this.picks.push(pick);
    }
    this.office.add(c.root);
    this.npcs.push(npc);
    return npc;
  }
  private makeTargetMarker() {
    const mat = new THREE.MeshBasicMaterial({
      color: '#f0a35e',
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = this.mesh(
      this.targetMarker,
      new THREE.RingGeometry(0.12, 0.2, 28),
      mat,
      0,
      0.09,
      0,
      false,
    );
    ring.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      this.box(
        this.targetMarker,
        Math.cos(a) * 0.3,
        0.1,
        Math.sin(a) * 0.3,
        0.065,
        0.012,
        0.065,
        mat,
        false,
      );
    }
    this.targetMarker.visible = false;
    this.scene.add(this.targetMarker);
  }

  private rebuildGrid() {
    this.minX = this.isNeighborhood
      ? -11.4
      : this.isHome
        ? -7.03
        : this.department === 'studio'
          ? -11.4
          : -8.5;
    this.maxX = -this.minX;
    this.minZ = this.isNeighborhood
      ? -8.4
      : this.isHome
        ? -5.66
        : this.department === 'studio'
          ? -8.4
          : -5.7;
    this.maxZ = this.isNeighborhood
      ? 8.4
      : this.isHome
        ? 5.65
        : this.department === 'studio'
          ? 8.4
          : 5.7;
    this.cols = Math.floor((this.maxX - this.minX) / this.cell) + 1;
    this.rows = Math.floor((this.maxZ - this.minZ) / this.cell) + 1;
    this.grid = Array.from({ length: this.cols * this.rows }, (_, id) => {
      const x = this.minX + (id % this.cols) * this.cell,
        z = this.minZ + Math.floor(id / this.cols) * this.cell;
      return this.isClear(x, z);
    });
  }
  private isClear(x: number, z: number) {
    const r = 0.26;
    return (
      x >= this.minX + r &&
      x <= this.maxX - r &&
      z >= this.minZ + r &&
      z <= this.maxZ - r &&
      !this.obstacles.some(
        (o) => Math.abs(x - o.x) < o.w / 2 + r && Math.abs(z - o.z) < o.d / 2 + r,
      )
    );
  }
  private lineClear(a: THREE.Vector3, b: THREE.Vector3) {
    const steps = Math.ceil(a.distanceTo(b) / 0.14);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!this.isClear(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }
  private gridPoint(id: number) {
    return new THREE.Vector3(
      this.minX + (id % this.cols) * this.cell,
      0.04,
      this.minZ + Math.floor(id / this.cols) * this.cell,
    );
  }
  private nearestGrid(x: number, z: number) {
    const cx = Math.round((x - this.minX) / this.cell),
      cz = Math.round((z - this.minZ) / this.cell);
    let found = -1,
      dist = Infinity;
    for (let rz = -5; rz <= 5; rz++)
      for (let rx = -5; rx <= 5; rx++) {
        const ix = cx + rx,
          iz = cz + rz;
        if (ix < 0 || iz < 0 || ix >= this.cols || iz >= this.rows) continue;
        const id = iz * this.cols + ix;
        if (!this.grid[id]) continue;
        const p = this.gridPoint(id),
          d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < dist) {
          found = id;
          dist = d;
        }
      }
    return found;
  }
  private routeBetween(
    start: THREE.Vector3,
    x: number,
    z: number,
  ): { path: THREE.Vector3[]; dest: THREE.Vector3 } | null {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    let route: THREE.Vector3[] = [];
    let dest = new THREE.Vector3(
      THREE.MathUtils.clamp(x, this.minX + 0.3, this.maxX - 0.3),
      0.04,
      THREE.MathUtils.clamp(z, this.minZ + 0.3, this.maxZ - 0.3),
    );
    if (!this.isClear(dest.x, dest.z)) {
      const id = this.nearestGrid(dest.x, dest.z);
      if (id < 0) return null;
      dest = this.gridPoint(id);
    }
    if (this.lineClear(start, dest)) route = [dest];
    else {
      const startId = this.nearestGrid(start.x, start.z),
        endId = this.nearestGrid(dest.x, dest.z);
      if (startId < 0 || endId < 0) return null;
      const open = new Set<number>([startId]),
        came = new Map<number, number>(),
        g = new Map<number, number>([[startId, 0]]),
        f = new Map<number, number>();
      const ex = endId % this.cols,
        ez = Math.floor(endId / this.cols);
      const heuristic = (id: number) =>
        Math.hypot((id % this.cols) - ex, Math.floor(id / this.cols) - ez);
      f.set(startId, heuristic(startId));
      let reached = false;
      while (open.size) {
        let current = -1,
          lowest = Infinity;
        for (const id of open) {
          const val = f.get(id) ?? Infinity;
          if (val < lowest) {
            lowest = val;
            current = id;
          }
        }
        if (current === endId) {
          reached = true;
          break;
        }
        if (current < 0) break;
        open.delete(current);
        const cx = current % this.cols,
          cz = Math.floor(current / this.cols);
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dz === 0) continue;
            const nx = cx + dx,
              nz = cz + dz;
            if (nx < 0 || nz < 0 || nx >= this.cols || nz >= this.rows) continue;
            const next = nz * this.cols + nx;
            if (!this.grid[next]) continue;
            if (dx && dz && (!this.grid[cz * this.cols + nx] || !this.grid[nz * this.cols + cx]))
              continue;
            const score = (g.get(current) ?? Infinity) + (dx && dz ? Math.SQRT2 : 1);
            if (score < (g.get(next) ?? Infinity)) {
              came.set(next, current);
              g.set(next, score);
              f.set(next, score + heuristic(next));
              open.add(next);
            }
          }
      }
      if (!reached) return null;
      const raw: THREE.Vector3[] = [dest];
      let curr = endId;
      while (curr !== startId) {
        raw.unshift(this.gridPoint(curr));
        curr = came.get(curr)!;
      }
      const path: THREE.Vector3[] = [];
      let origin = start,
        index = 0;
      while (index < raw.length) {
        let far = index;
        while (far + 1 < raw.length && this.lineClear(origin, raw[far + 1])) far++;
        path.push(raw[far]);
        origin = raw[far];
        index = far + 1;
      }
      route = path;
    }
    return { path: route, dest };
  }
  public goTo(x: number, z: number): boolean {
    if (this.playerActivity === 'typing' || this.playerActivity === 'rest')
      this.setPlayerActivity('idle');
    const result = this.routeBetween(this.player.root.position.clone(), x, z);
    if (!result) return false;
    this.path = result.path;
    this.targetMarker.position.copy(result.dest);
    this.targetMarker.visible = true;
    this.markerLife = 1.2;
    return true;
  }
  public manualMove(dx: number, dz: number, dt: number) {
    if (!Number.isFinite(dx + dz + dt)) return;
    this.path = [];
    this.targetMarker.visible = false;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    if (this.playerActivity === 'typing' || this.playerActivity === 'rest')
      this.setPlayerActivity('idle');
    const distance = (Math.min(0.1, Math.max(0, dt)) * 3.9) / Math.max(1, len);
    const p = this.player.root.position,
      oldX = p.x,
      oldZ = p.z;
    // Axis sliding lets the player steer smoothly around furniture instead of sticking to edges.
    if (this.isClear(p.x + dx * distance, p.z)) p.x += dx * distance;
    if (this.isClear(p.x, p.z + dz * distance)) p.z += dz * distance;
    if (Math.hypot(p.x - oldX, p.z - oldZ) > 0.0001) {
      this.player.root.rotation.y = Math.atan2(p.x - oldX, p.z - oldZ);
      this.playerMoving = true;
    }
  }
  public screenMovement(dx: number, dz: number): { x: number; z: number } {
    return {
      x: Math.cos(this.yaw) * dx + Math.sin(this.yaw) * dz,
      z: -Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz,
    };
  }
  public stop() {
    this.path = [];
    this.playerMoving = false;
    this.targetMarker.visible = false;
  }
  public pick(
    clientX: number,
    clientY: number,
  ): { station?: Station; x: number; z: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      (-(clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    {
      this.scene.updateMatrixWorld(true);
      const visiblePicks = this.picks.filter((object) => {
        let p: THREE.Object3D | null = object;
        while (p) {
          if (!p.visible) return false;
          p = p.parent;
        }
        return true;
      });
      const hits = this.raycaster.intersectObjects(visiblePicks, false);
      if (hits.length) {
        const hit = hits[0].object;
        const station: Station | null = hit.userData.npcId
          ? this.getCoworkerStation(hit.userData.npcId)
          : hit.userData.station;
        if (station) return { station, x: station.x, z: station.z };
      }
    }
    const pos = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.floorPlane, pos)) return null;
    if (pos.x < this.minX || pos.x > this.maxX || pos.z < this.minZ || pos.z > this.maxZ)
      return null;
    {
      const nearby = this.getActiveStations().find(
        (s) => Math.hypot(s.x - pos.x, s.z - pos.z) < 0.7,
      );
      if (nearby) return { station: nearby, x: nearby.x, z: nearby.z };
    }
    return { x: pos.x, z: pos.z };
  }
  public nearestStation(): Station | null {
    const p = this.player.root.position;
    let nearest: Station | null = null,
      dist = 1.8;
    const stations = this.getActiveStations();
    if (!this.isHome && this.department === 'studio')
      for (const npc of this.npcs) {
        const station = this.getCoworkerStation(npc.id);
        if (station) stations.push(station);
      }
    for (const s of stations) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < dist) {
        dist = d;
        nearest = s;
      }
    }
    return nearest;
  }
  public getCoworkerDeskPosition(id: string) {
    const npc = this.npcs.find((n) => n.id === id && n.seatedAtOrigin);
    return npc ? { x: npc.origin.x, z: npc.origin.z } : null;
  }
  public getPlayerPosition() {
    return { x: this.player.root.position.x, z: this.player.root.position.z };
  }
  public getWalkDestination() {
    const p = this.path.at(-1);
    return p ? { x: p.x, z: p.z } : null;
  }
  public setPlayerColor(hex: string) {
    if (/^#[\da-f]{6}$/i.test(hex)) this.player.shirt.color.set(hex);
  }
  public setTime(minute: number) {
    this.time = Number.isFinite(minute) ? minute : 540;
    const afternoon = THREE.MathUtils.clamp((this.time - 750) / 400, 0, 1);
    this.sun.color
      .set(this.isHome ? '#ffc38b' : '#fff0ca')
      .lerp(new THREE.Color('#ffbc83'), this.isHome ? 0.3 : afternoon * 0.5);
    this.sun.intensity = this.isHome ? 2.1 : 3.3 - afternoon * 0.65;
    this.sun.position.set(2 + afternoon * 12, 19 - afternoon * 4, -11 + afternoon * 3);
    this.ambient.intensity = this.isHome ? 2.0 : 2.5;
    if (this.isNeighborhood) {
      const night = THREE.MathUtils.clamp((this.time - 1080) / 240, 0, 1);
      this.sun.color.set('#ffc990');
      this.sun.intensity = 2.1 - night * 0.7;
      this.ambient.color.set('#a8c3de');
      this.ambient.groundColor.set('#747c6c');
      this.ambient.intensity = 1.8;
    } else {
      this.ambient.color.set('#fff7e7');
      this.ambient.groundColor.set('#738d82');
    }
    for (const hands of this.clockHands) {
      hands.children[0].rotation.z = (-(this.time % 720) / 720) * Math.PI * 2;
      hands.children[1].rotation.z = (-(this.time % 60) / 60) * Math.PI * 2;
    }
  }
  public setHome(home: boolean) {
    if (this.isHome === home && !(this.isNeighborhood && !home)) return;
    this.setPlayerActivity('idle');
    this.isHome = home;
    this.isNeighborhood = false;
    if (!home) this.department = 'studio';
    this.setRoomVisibility();
    this.player.root.position.set(home ? -0.5 : -3.4, 0.04, home ? 2.8 : 3.5);
    this.player.root.rotation.y = Math.PI;
    this.stop();
    this.rebuildGrid();
    this.cameraTarget.set(0, 0.6, 0);
    this.resetCamera();
    this.setTime(this.time);
    if (!home) this.refreshCoworkerRoutes();
  }
  public setDecor(items: string[]) {
    const signature = [...new Set(items)].sort().join('|');
    if (signature === this.decorSignature) return;
    this.decorSignature = signature;
    this.storedDecor = [...items];
    for (const group of [this.decor, this.homeDecor, this.bedDecor, this.kitchenDecor]) {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      group.clear();
    }
    // Upgrade identifiers can be descriptive; unknown skill purchases need no visual change.
    if (items.some((i) => /plant|green/i.test(i)))
      this.plant(this.decor, -5.94, -0.89, 1.15, 0.55, PALETTE.orange);
    if (items.some((i) => /lamp|light/i.test(i))) {
      this.cyl(this.decor, -5.97, 1.17, -0.07, 0.15, 0.15, 0.05, PALETTE.gold);
      this.rod(
        this.decor,
        new THREE.Vector3(-5.97, 1.18, -0.07),
        new THREE.Vector3(-5.97, 1.75, -0.07),
        0.026,
        PALETTE.gold,
      );
      this.cyl(this.decor, -5.97, 1.76, -0.07, 0.1, 0.24, 0.19, PALETTE.forest);
    }
    if (items.some((i) => /monitor|screen|keyboard|setup/i.test(i))) {
      const g = new THREE.Group();
      g.position.set(-3.89, 1.13, -0.75);
      g.scale.setScalar(0.63);
      g.rotation.y = -0.2;
      this.decor.add(g);
      this.monitor(g, 0, 0, 0, true);
    }
    if (items.some((i) => /chair|ergonomic/i.test(i)))
      this.box(this.decor, -4.8, 1.03, 0.99, 0.55, 0.4, 0.05, PALETTE.orange);
    if (items.some((i) => /art|poster|rug/i.test(i))) {
      this.rug(this.decor, -4.8, 1.45, 2.15, 1.52, '#d9ba77', '#b4a270');
    }
    if (items.includes('headphones')) {
      const band = this.mesh(
        this.decor,
        new THREE.TorusGeometry(0.16, 0.026, 6, 16, Math.PI),
        PALETTE.forest,
        -5.52,
        1.25,
        -0.19,
      );
      band.rotation.z = 0.22;
      for (const x of [-5.675, -5.365])
        this.box(this.decor, x, 1.25, -0.19, 0.08, 0.15, 0.13, PALETTE.orange);
    }
    if (items.includes('bed')) {
      this.box(this.bedDecor, -4.65, 1.065, -0.97, 3.065, 0.11, 0.7, '#cb915f');
      for (let i = 0; i < 14; i++)
        this.box(
          this.bedDecor,
          -6.04 + i * 0.214,
          1.126,
          -0.97,
          0.025,
          0.016,
          0.69,
          '#ddb98a',
          false,
        );
      const cushion = this.box(this.bedDecor, -4.65, 1.23, -4.03, 0.75, 0.57, 0.26, '#d8ac67');
      cushion.rotation.x = -0.2;
      const bolster = this.cyl(this.bedDecor, -4.65, 1.15, -3.66, 0.16, 0.16, 1.44, '#b57c53');
      bolster.rotation.z = Math.PI / 2;
    }
    if (items.includes('kitchen')) {
      const h = this.kitchenDecor;
      this.box(h, 5.12, 1.264, -4.59, 0.76, 0.06, 0.73, PALETTE.oakDark);
      for (let i = 0; i < 3; i++)
        this.sphere(
          h,
          4.95 + i * 0.13,
          1.36,
          -4.65 + (i % 2) * 0.12,
          0.095,
          i % 2 ? '#c6ae57' : '#de8c55',
        );
      this.box(h, 5.29, 1.32, -4.45, 0.035, 0.02, 0.3, '#7e9286');
      this.cyl(h, 4.4, 1.45, -5.15, 0.25, 0.23, 0.34, PALETTE.forest);
      this.cyl(h, 4.4, 1.635, -5.15, 0.265, 0.265, 0.035, PALETTE.gold);
      this.sphere(h, 4.4, 1.68, -5.15, 0.055, PALETTE.forest);
      this.rod(
        h,
        new THREE.Vector3(4.12, 1.49, -5.15),
        new THREE.Vector3(4.01, 1.49, -5.15),
        0.035,
        PALETTE.gold,
      );
      this.rod(
        h,
        new THREE.Vector3(4.67, 1.49, -5.15),
        new THREE.Vector3(4.79, 1.49, -5.15),
        0.035,
        PALETTE.gold,
      );
      this.cyl(h, 6.75, 1.43, -5.01, 0.115, 0.105, 0.36, '#cf9b69');
      for (let i = 0; i < 3; i++) {
        this.rod(
          h,
          new THREE.Vector3(6.72 + i * 0.04, 1.42, -5.01),
          new THREE.Vector3(6.63 + i * 0.1, 1.94, -5.01),
          0.02,
          PALETTE.oakDark,
        );
        this.sphere(h, 6.63 + i * 0.1, 1.94, -5.01, 0.053, PALETTE.oakDark, [1, 1.6, 0.5]);
      }
    }
    if (items.includes('bike')) {
      const g = new THREE.Group();
      g.position.set(-6.53, 0.04, 2.04);
      g.rotation.z = -0.075;
      this.homeDecor.add(g);
      for (const z of [-0.83, 0.83]) {
        const wheel = this.mesh(
          g,
          new THREE.TorusGeometry(0.45, 0.045, 8, 28),
          '#37483e',
          0,
          0.47,
          z,
        );
        wheel.rotation.y = Math.PI / 2;
        const rim = this.mesh(
          g,
          new THREE.TorusGeometry(0.408, 0.014, 5, 28),
          '#b9c1ad',
          0,
          0.47,
          z,
        );
        rim.rotation.y = Math.PI / 2;
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          this.rod(
            g,
            new THREE.Vector3(0, 0.47, z),
            new THREE.Vector3(0, 0.47 + Math.cos(a) * 0.41, z + Math.sin(a) * 0.41),
            0.008,
            '#c9ccbb',
          );
        }
        this.sphere(g, 0, 0.47, z, 0.062, PALETTE.gold);
      }
      const a = new THREE.Vector3(0, 0.47, -0.83),
        b = new THREE.Vector3(0, 0.43, -0.02),
        c = new THREE.Vector3(0, 1.05, -0.38),
        d = new THREE.Vector3(0, 1.04, 0.6),
        e = new THREE.Vector3(0, 0.47, 0.83);
      for (const [from, to] of [
        [a, b],
        [b, c],
        [c, a],
        [c, d],
        [d, b],
        [d, e],
      ])
        this.rod(g, from, to, 0.032, PALETTE.orange);
      this.rod(g, c, new THREE.Vector3(0, 1.24, -0.45), 0.026, PALETTE.steel);
      this.box(g, 0, 1.24, -0.47, 0.22, 0.07, 0.36, PALETTE.forest);
      this.rod(g, d, new THREE.Vector3(0, 1.33, 0.56), 0.028, PALETTE.steel);
      this.rod(
        g,
        new THREE.Vector3(-0.26, 1.33, 0.56),
        new THREE.Vector3(0.26, 1.33, 0.56),
        0.028,
        PALETTE.forest,
      );
      this.rod(
        g,
        new THREE.Vector3(-0.19, 0.45, -0.03),
        new THREE.Vector3(0.19, 0.45, -0.03),
        0.019,
        PALETTE.steel,
      );
      this.box(g, -0.19, 0.45, -0.03, 0.14, 0.035, 0.14, PALETTE.forest);
      this.box(g, 0.19, 0.45, -0.03, 0.14, 0.035, 0.14, PALETTE.forest);
      this.box(g, 0, 1.11, 0.92, 0.51, 0.31, 0.4, '#cba97c');
      for (let i = 0; i < 4; i++)
        this.box(g, -0.24 + i * 0.16, 1.12, 1.13, 0.025, 0.27, 0.02, '#967d59');
    }
  }
  public rotate(amount: number) {
    if (Number.isFinite(amount)) this.yaw += amount;
    this.positionCamera(true);
  }
  public zoom(amount: number) {
    if (Number.isFinite(amount))
      this.zoomLevel = THREE.MathUtils.clamp(this.zoomLevel + amount, 0.6, 2.4);
    this.positionCamera(true);
  }
  public resetCamera() {
    this.yaw = 0.72;
    this.zoomLevel = 1;
    this.positionCamera(true);
  }
  public resize() {
    const r = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, r.width || this.canvas.clientWidth);
    this.height = Math.max(1, r.height || this.canvas.clientHeight);
    this.renderer.setSize(this.width, this.height, false);
    this.positionCamera(true);
  }
  private positionCamera(immediate: boolean) {
    const aspect = this.width / this.height;
    if (this.cameraMode === 'follow' && this.renderer instanceof SoftwareRenderer) {
      // Canvas2D uses a painter, so large near-clipped perspective surfaces can
      // obscure foreground objects. Its close view uses the stable cutaway
      // projection while retaining player tracking, orbit and zoom controls.
      const camera = this.softwareFollowCamera,
        vertical = (aspect < 0.85 ? 6.2 : 5.4) / Math.sqrt(this.zoomLevel);
      camera.left = -vertical * aspect;
      camera.right = vertical * aspect;
      camera.top = vertical;
      camera.bottom = -vertical;
      camera.zoom = 1;
      if (immediate)
        this.cameraTarget.set(this.player.root.position.x, 1.0, this.player.root.position.z);
      camera.position.set(
        this.cameraTarget.x + Math.sin(this.yaw) * 30,
        this.cameraTarget.y + 23,
        this.cameraTarget.z + Math.cos(this.yaw) * 30,
      );
      camera.lookAt(this.cameraTarget);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return;
    }
    if (this.cameraMode === 'follow') {
      const camera = this.followCamera;
      camera.aspect = aspect;
      camera.zoom = 1;
      // Explicit orbit-follow boundary: turning changes the viewing direction,
      // while movement remains relative to that direction on both input devices.
      if (immediate)
        this.cameraTarget.set(this.player.root.position.x, 1.0, this.player.root.position.z);
      const distance = 8.7 / Math.sqrt(this.zoomLevel),
        height = 5.5 / Math.sqrt(this.zoomLevel);
      camera.position.set(
        this.cameraTarget.x + Math.sin(this.yaw) * distance,
        this.cameraTarget.y + height,
        this.cameraTarget.z + Math.cos(this.yaw) * distance,
      );
      // Keep the camera inside the two tall cutaway walls when orbiting behind them.
      if (this.department !== 'terrace' || this.isHome) {
        camera.position.x = Math.max(this.minX + 0.15, camera.position.x);
        camera.position.z = Math.max(this.minZ + 0.15, camera.position.z);
      }
      camera.lookAt(this.cameraTarget);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return;
    }
    const camera = this.overheadCamera;
    const size = this.isNeighborhood
      ? 14.2
      : this.isHome
        ? 9.6
        : this.department === 'studio'
          ? 14.2
          : 11.4;
    const vertical =
      aspect < 0.85 ? size * 0.8 : Math.max(size * 0.66, (size / Math.max(aspect, 0.1)) * 1.09);
    camera.left = -vertical * aspect;
    camera.right = vertical * aspect;
    camera.top = vertical;
    camera.bottom = -vertical;
    camera.zoom = this.zoomLevel;
    if (immediate && aspect >= 0.85 && this.zoomLevel < 1.3) this.cameraTarget.set(0, 0.65, 0);
    const distance = 34,
      height = 29;
    camera.position.set(
      this.cameraTarget.x + Math.sin(this.yaw) * distance,
      this.cameraTarget.y + height,
      this.cameraTarget.z + Math.cos(this.yaw) * distance,
    );
    camera.lookAt(this.cameraTarget);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  private animateCharacter(
    character: Character,
    dt: number,
    time: number,
    moving: boolean,
    activity: PlayerActivity,
    seated = false,
    talking = false,
    carryingCase = false,
  ) {
    const wave = Math.sin(time * 11 + character.phase),
      idle = Math.sin(time * 1.7 + character.phase),
      blend = 1 - Math.exp(-dt * 14);
    const repair = activity === 'repair' && !moving,
      sit = seated && !moving,
      typing = activity === 'typing' && !moving;
    const pose = (object: THREE.Object3D, axis: 'x' | 'y' | 'z', value: number) => {
      object.rotation[axis] = THREE.MathUtils.lerp(object.rotation[axis], value, blend);
    };
    pose(character.leftLeg, 'x', sit ? -Math.PI / 2 : moving ? wave * 0.55 : 0);
    pose(character.rightLeg, 'x', sit ? -Math.PI / 2 : moving ? -wave * 0.55 : 0);
    pose(character.leftKnee, 'x', sit ? Math.PI / 2 : moving ? Math.max(0, -wave) * 0.5 : 0);
    pose(character.rightKnee, 'x', sit ? Math.PI / 2 : moving ? Math.max(0, wave) * 0.5 : 0);
    for (const knee of [character.leftKnee, character.rightKnee])
      knee.scale.y = THREE.MathUtils.lerp(knee.scale.y, sit ? 1.48 : 1, blend);
    let left = moving ? -wave * 0.46 : idle * 0.025,
      right = moving ? wave * 0.46 : -idle * 0.025;
    if (typing) {
      left = -1.3 + Math.sin(time * 10 + character.phase) * 0.065;
      right = -1.3 + Math.sin(time * 11 + character.phase) * 0.055;
    }
    if (activity === 'carry') {
      if (carryingCase) right = 0.06;
      else left = -0.72 + idle * 0.02;
    }
    if (activity === 'coffee') {
      const sip = Math.pow(Math.max(0, Math.sin(time * 0.9 + character.phase)), 5);
      right = -0.95 - sip * 1.25;
    }
    if (activity === 'rest' && !moving) {
      left = -0.2;
      right = -0.2;
    }
    if (!moving) {
      if (activity === 'sketch') {
        left = -0.98;
        right = -1.04 + Math.sin(time * 7) * 0.12;
      }
      if (activity === 'phone') {
        right = -2.25 + idle * 0.025;
        left = -0.18;
      }
      if (activity === 'music') {
        left = -1.0;
        right = -0.82 + Math.sin(time * 8) * 0.14;
      }
      if (activity === 'garden') {
        right = -1.15 + Math.sin(time * 2) * 0.23;
        left = -0.42;
      }
      if (activity === 'pet') {
        right = -0.65 + Math.sin(time * 3) * 0.22;
        left = -0.3;
      }
      if (activity === 'stir') {
        right = -1.11 + Math.sin(time * 4) * 0.16;
        left = -0.75;
      }
    }
    if (repair) {
      left = -1.0 + Math.sin(time * 5) * 0.09;
      right = -1.35 + Math.sin(time * 9) * 0.14;
    }
    if (talking && !moving) {
      left = -0.24 + Math.sin(time * 1.8 + character.phase) * 0.11;
      right = -0.62 + Math.sin(time * 2.3 + character.phase) * 0.24;
    }
    pose(character.leftArm, 'x', left);
    pose(character.rightArm, 'x', right);
    pose(
      character.leftArm,
      'z',
      activity === 'carry' && !carryingCase ? -0.1 : talking ? -0.13 : 0,
    );
    pose(character.rightArm, 'z', activity === 'coffee' ? 0.14 : talking ? 0.2 : 0);
    character.body.position.y = THREE.MathUtils.lerp(
      character.body.position.y,
      sit ? -0.08 + idle * 0.004 : moving ? Math.abs(wave) * 0.035 : idle * 0.007,
      blend,
    );
    character.body.position.z = THREE.MathUtils.lerp(
      character.body.position.z,
      typing ? 0.1 : 0,
      blend,
    );
    pose(
      character.body,
      'x',
      activity === 'pet'
        ? 0.72
        : activity === 'garden'
          ? 0.2
          : repair
            ? 0.24
            : typing
              ? 0.07
              : activity === 'rest' && sit
                ? -0.05
                : 0,
    );
    pose(character.body, 'y', moving ? 0 : Math.sin(time * 0.5 + character.phase) * 0.015);
  }
  public project(x: number, y: number, z: number) {
    const p = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height };
  }
  public update(dt: number, time: number, active: boolean) {
    if (this.disposed) return;
    dt = Math.min(0.1, Math.max(0, dt));
    if (this.cat?.visible && this.isHome && !this.isNeighborhood) {
      this.cat.rotation.y = Math.sin(time * 0.12) * 0.35 + (this.catBond > 60 ? 0.15 : 0);
      if (this.catTail) this.catTail.rotation.z = -0.6 + Math.sin(time * 1.4) * 0.2;
      this.cat.scale.y = 1 + Math.sin(time * 2) * 0.012;
    }
    let moving = this.playerMoving;
    this.playerMoving = false;
    if (active && this.path.length) {
      const target = this.path[0],
        p = this.player.root.position,
        d = Math.hypot(target.x - p.x, target.z - p.z);
      if (d < 0.075) {
        p.x = target.x;
        p.z = target.z;
        this.path.shift();
      } else {
        const distance = Math.min(d, dt * 3.55),
          dx = (target.x - p.x) / d,
          dz = (target.z - p.z) / d;
        p.x += dx * distance;
        p.z += dz * distance;
        this.player.root.rotation.y = Math.atan2(dx, dz);
        moving = true;
      }
    }
    this.animateCharacter(
      this.player,
      dt,
      time,
      moving,
      this.playerActivity,
      !!this.standingPosition,
      !!this.visit?.talking && Math.sin(time) < 0,
      this.floorVisual.carrying,
    );
    if (this.isNeighborhood)
      for (const c of this.eveningActors.values())
        if (c.root.visible) {
          const p = this.player.root.position;
          c.root.rotation.y = Math.atan2(p.x - c.root.position.x, p.z - c.root.position.z);
          this.animateCharacter(c, dt, time, false, 'idle', false, Math.sin(time * 0.4) > 0);
        }
    if (this.isNeighborhood)
      for (const c of this.cityResidents) {
        if (active) {
          const z = 2 + Math.cos(time * 0.13) * 3.8;
          c.root.rotation.y = z < c.root.position.z ? Math.PI : 0;
          c.root.position.z = z;
        }
        this.animateCharacter(c, dt, time, active, 'idle');
      }
    if (!this.isHome && this.department === 'studio')
      for (const npc of this.npcs) {
        let walking = false;
        if (npc.route?.length && active) {
          const target = npc.route[npc.routeIndex],
            p = npc.root.position,
            d = Math.hypot(target.x - p.x, target.z - p.z);
          if (d < 0.06) {
            p.x = target.x;
            p.z = target.z;
            npc.routeIndex++;
            if (npc.routeIndex >= npc.route.length) {
              npc.route = undefined;
              npc.routeIndex = 0;
              if (npc.arrivalYaw !== undefined) npc.root.rotation.y = npc.arrivalYaw;
            }
          } else {
            const step = Math.min(d, dt * npc.speed),
              dx = (target.x - p.x) / d,
              dz = (target.z - p.z) / d;
            p.x += dx * step;
            p.z += dz * step;
            npc.root.rotation.y = Math.atan2(dx, dz);
            walking = true;
          }
        }
        const routine = npc.routine,
          atRest = !npc.route?.length;
        const partner = npc.overheard
          ? this.npcs.find(
              (other) =>
                other.id !== npc.id && this.overheardScene?.participants.includes(other.id),
            )
          : undefined;
        const talking =
          !!partner &&
          atRest &&
          !partner.route?.length &&
          npc.root.position.distanceTo(partner.root.position) < 2.1;
        if (talking) {
          const p = partner!.root.position;
          npc.root.rotation.y = Math.atan2(p.x - npc.root.position.x, p.z - npc.root.position.z);
        }
        const visiting = this.visit?.person === npc.id;
        const helping = !visiting && !!routine && /Helping on the floor/.test(routine.activity);
        const coffee =
          atRest &&
          (visiting
            ? this.visit!.station === 'coffee'
            : !helping &&
              !npc.overheard &&
              (routine?.station === 'coffee' || routine?.station === 'water'));
        const carry =
          !visiting &&
          !npc.overheard &&
          !coffee &&
          (walking || /file|deliver|handover|source/i.test(routine?.activity ?? ''));
        const activity: PlayerActivity =
          helping && !walking
            ? 'repair'
            : coffee
              ? 'coffee'
              : carry
                ? 'carry'
                : npc.seated && atRest
                  ? 'typing'
                  : 'idle';
        if (npc.mug) npc.mug.visible = coffee;
        if (npc.folder) npc.folder.visible = carry;
        const speaking =
          !!(visiting && this.visit?.talking) ||
          (talking &&
            Math.floor(time / 3.2) % 2 ===
              (this.overheardScene?.participants.indexOf(npc.id) ?? 0));
        this.animateCharacter(npc, dt, time, walking, activity, !!npc.seated && atRest, speaking);
        if (npc.speechMarker) {
          npc.speechMarker.visible = speaking;
          npc.speechMarker.position.y = 2.12 + Math.sin(time * 2 + npc.phase) * 0.025;
          npc.speechMarker.quaternion
            .copy(npc.root.quaternion)
            .invert()
            .multiply(this.camera.quaternion);
        }
        if (npc.moodMarker) {
          npc.moodMarker.visible = !!npc.routine && !talking;
          npc.moodMarker.position.y = 2.03 + Math.sin(time * 1.4 + npc.phase) * 0.035;
          npc.moodMarker.rotation.y = time * 0.5;
        }
      }
    if (!this.isHome && this.department === 'operations')
      for (const worker of this.departmentWorkers)
        this.animateCharacter(worker, dt, time, false, 'typing', true);
    for (const { station, ring, dot } of this.rings) {
      const nearby =
        Math.hypot(
          station.x - this.player.root.position.x,
          station.z - this.player.root.position.z,
        ) < 1.8;
      const selected = nearby || station.id === this.hoverStation;
      (ring.material as THREE.MeshBasicMaterial).opacity = selected ? 0.95 : 0.42;
      ring.scale.setScalar(selected ? 1.18 + Math.sin(time * 3) * 0.035 : 1);
      dot.position.y = 0.34 + Math.sin(time * 2 + station.x) * 0.06;
      dot.rotation.y = time * 0.55;
      dot.scale.setScalar(selected ? 1.35 : 1);
    }
    if (this.targetMarker.visible) {
      this.markerLife -= dt;
      this.targetMarker.rotation.y += dt * 0.9;
      if (!this.path.length && this.markerLife <= 0) this.targetMarker.visible = false;
    }
    const follow = this.width / this.height < 0.85 || this.zoomLevel >= 1.3;
    const focus =
      this.cameraMode === 'follow'
        ? new THREE.Vector3(this.player.root.position.x, 1.0, this.player.root.position.z)
        : follow
          ? new THREE.Vector3(
              this.player.root.position.x * 0.79,
              0.65,
              this.player.root.position.z * 0.79,
            )
          : new THREE.Vector3(0, 0.65, 0);
    this.cameraTarget.lerp(focus, 1 - Math.exp(-dt * 3));
    this.positionCamera(false);
    this.floorVisual.active = !this.isHome && this.department === 'studio';
    this.floorProps.update(this.floorVisual, time);
    this.playerFolder.visible =
      this.playerActivity === 'carry' && !(this.floorVisual.carrying && this.floorVisual.active);
    this.renderer.render(this.scene, this.camera);
  }
  public dispose() {
    this.disposed = true;
    this.canvas.removeEventListener('pointermove', this.pointerMove);
    this.canvas.removeEventListener('pointerleave', this.pointerLeave);
    const geometry = new Set<THREE.BufferGeometry>(),
      materials = new Set<THREE.Material>();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometry.add(obj.geometry);
        if (Array.isArray(obj.material))
          obj.material.forEach((m) => {
            materials.add(m);
          });
        else materials.add(obj.material);
      }
    });
    geometry.forEach((g) => {
      g.dispose();
    });
    materials.forEach((m) => {
      m.dispose();
    });
    this.textures.forEach((t) => {
      t.dispose();
    });
    this.renderer.dispose();
  }
}
