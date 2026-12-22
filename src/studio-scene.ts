import * as THREE from 'three';
import { SoftwareRenderer } from './software-renderer';
import type {
  StudioFurniture,
  StudioFurnitureKind,
  StudioProject,
  StudioSession,
  StudioSnapshot,
  StudioWorker,
} from './studio-contract';
import { getActiveStudioMoment, getStudioStoryViews } from './studio-stories';
import type { StudioStoryView } from './studio-stories-contract';

const CELL = 1.7;
const SIZES: Record<StudioFurnitureKind, [number, number]> = {
  desk: [2, 1],
  meeting: [2, 2],
  server: [1, 1],
  lounge: [2, 1],
  coffee: [1, 1],
  plant: [1, 1],
};
const xOf = (col: number) => (col - 4.5) * CELL;
const zOf = (row: number) => (row - 3.5) * CELL;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
type Cell = { col: number; row: number };
type WorkerVisual = {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cup: THREE.Group;
  book: THREE.Group;
  phone: THREE.Group;
  portfolio: THREE.Group;
  working: boolean;
  holding: boolean;
  shadow: THREE.Mesh;
  data: StudioWorker;
  path: THREE.Vector3[];
  destination: string;
  activity: string;
  wait: number;
  sitting: boolean;
  targetYaw: number;
  arrivalYaw: number;
  session: StudioSession | null;
  story: StudioStoryView | null;
  storyArrivalBy: number;
  sessionArrivalBy: number;
  sessionRouteSpeed: number;
  phase: number;
  seed: number;
  routineBucket: number;
};
type FurnitureVisual = {
  root: THREE.Group;
  screens: THREE.Mesh[];
  leaves: THREE.Group[];
  data: StudioFurniture;
};
export interface StudioPick {
  col: number;
  row: number;
  furnitureId?: string;
  workerId?: string;
}
export interface StudioWorkerLabel {
  id: string;
  x: number;
  y: number;
  activity: string;
  progress: number;
}
export interface StudioProductionBoardLabel {
  x: number;
  y: number;
  label: string;
}
export interface StudioAtmosphere {
  label: string;
  period: 'morning' | 'afternoon' | 'evening';
  weather: 'clear' | 'rain';
}
type StoryStage = { view: StudioStoryView; slots: Cell[]; center: THREE.Vector3 };
type CameraState = { focus: THREE.Vector3; angle: number; elevation: number; zoom: number };

/** Original, deliberately low-poly studio diorama. Game rules live exclusively in StudioEngine. */
export class StudioScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-16, 16, 11, -11, 0.1, 180);
  readonly renderer: THREE.WebGLRenderer | SoftwareRenderer;
  private world = new THREE.Group();
  private canopy = new THREE.Group();
  private furniture = new Map<string, FurnitureVisual>();
  private furnitureById = new Map<string, StudioFurniture>();
  private furnitureByKind = new Map<StudioFurnitureKind, StudioFurniture>();
  private screenFurniture: FurnitureVisual[] = [];
  private leafFurniture: FurnitureVisual[] = [];
  private plantCount = 0;
  private averageMorale = 60;
  private liveProjectsById = new Map<string, StudioProject>();
  private liveProjectSignature = '';
  private activeSessionByWorker = new Map<string, StudioSession>();
  private storyByWorker = new Map<string, StudioStoryView>();
  private workingDeskIds = new Set<string>();
  private routingDirty = true;
  private lastMomentCount = 0;
  private lastMomentId = '';
  private nextStoryEventAt = Infinity;
  private lastSessionKey = '';
  private workers = new Map<string, WorkerVisual>();
  private floorTiles: THREE.Mesh[] = [];
  private construction = new THREE.Group();
  private leaseRails = new THREE.Group();
  private grid = new THREE.Group();
  private ghost: THREE.Group | null = null;
  private ghostKind: StudioFurnitureKind | null = null;
  private ghostMaterial = new THREE.MeshBasicMaterial({
    color: '#e9fa6e',
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  private selection = new THREE.Group();
  private selected: string | null = null;
  private selectionCorners: THREE.Mesh[] = [];
  private snapshot: StudioSnapshot | null = null;
  private boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  private sphereGeo = new THREE.SphereGeometry(1, 8, 5);
  private coneGeo = new THREE.ConeGeometry(1, 1, 7);
  private materials = new Map<string, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>();
  private textures: THREE.Texture[] = [];
  private raycaster = new THREE.Raycaster();
  private rayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03);
  private rayHit = new THREE.Vector3();
  private projection = new THREE.Vector3();
  private width = 1;
  private height = 1;
  private angle = 0.77;
  private elevation = 1.02;
  private cameraZoom = 1;
  private focus = new THREE.Vector3(-0.65, 0.5, -0.45);
  private blocked = new Set<string>();
  private buildMode = false;
  private time = 0;
  private disposed = false;
  private expansion = -1;
  private lights: THREE.Mesh[] = [];
  private deliveryTokens: THREE.Group[] = [];
  private clientTiles: THREE.Mesh[] = [];
  private sessionSlots = new Map<string, Cell[]>();
  private productionBoard = new THREE.Group();
  private productionCards = new THREE.Group();
  private productionBoardKey = '';
  private productionBoardLabel = 'Open production board';
  private sun = new THREE.DirectionalLight('#ffeac1', 3.1);
  private hemisphere = new THREE.HemisphereLight('#fff5dc', '#738687', 2.4);
  private fill = new THREE.DirectionalLight('#d6eff1', 1);
  private sky: THREE.Mesh | null = null;
  private cityWindows: THREE.Mesh[] = [];
  private sunlight = new THREE.Group();
  private sunPatches: THREE.Mesh[] = [];
  private rain = new THREE.Group();
  private rainDrops: THREE.Mesh[] = [];
  private atmosphere: StudioAtmosphere = {
    label: 'Morning light',
    period: 'morning',
    weather: 'clear',
  };
  private atmosphereKey = '';
  private storyViews: StudioStoryView[] = [];
  private storyStages = new Map<string, StoryStage>();
  private focusedStory: StudioStoryView | null = null;
  private visitor: WorkerVisual | null = null;
  private visitorKey = '';
  private savedCamera: CameraState | null = null;
  private cameraTarget: CameraState | null = null;
  private storyFraming = 0;
  private memoryDisplay = new THREE.Group();
  private memoryKey = '';
  private reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  private motionChanged = (event: MediaQueryListEvent) => {
    this.reducedMotion = event.matches;
  };
  private contextLost = (event: Event) => {
    event.preventDefault();
    this.canvas.dataset.context = 'lost';
  };
  private contextRestored = () => {
    delete this.canvas.dataset.context;
    this.resize();
  };

  constructor(private canvas: HTMLCanvasElement) {
    const attrs: WebGLContextAttributes = {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    };
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', attrs);
    } catch {
      /* Canvas rendering remains available. */
    }
    if (gl) this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, ...attrs });
    else this.renderer = new SoftwareRenderer(canvas);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = !(this.renderer instanceof SoftwareRenderer);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color('#d9e0db');
    this.scene.add(this.hemisphere);
    const sun = this.sun;
    sun.position.set(-7, 20, -6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, {
      left: -16,
      right: 16,
      top: 13,
      bottom: -13,
      near: 0.5,
      far: 60,
    });
    sun.shadow.normalBias = 0.04;
    sun.shadow.bias = -0.0001;
    this.scene.add(sun);
    this.fill.position.set(13, 8, 12);
    this.scene.add(this.fill);
    this.scene.add(this.world);
    this.buildArchitecture();
    this.buildAtmosphere();
    this.buildProductionBoard();
    this.world.add(this.grid, this.construction, this.leaseRails, this.selection);
    this.buildGrid();
    this.grid.visible = false;
    for (let i = 0; i < 8; i++)
      this.selectionCorners.push(
        this.box(this.selection, 0.48, 0.035, 0.055, 0, 0.12, 0, '#eef778', true),
      );
    this.selection.visible = false;
    this.canvas.addEventListener('webglcontextlost', this.contextLost);
    this.canvas.addEventListener('webglcontextrestored', this.contextRestored);
    this.motionQuery?.addEventListener('change', this.motionChanged);
    this.resize();
  }
  private material(color: string, basic = false) {
    const key = `${color}/${basic}`;
    if (!this.materials.has(key))
      this.materials.set(
        key,
        basic
          ? new THREE.MeshBasicMaterial({ color })
          : new THREE.MeshStandardMaterial({ color, roughness: 0.83, metalness: 0.02 }),
      );
    return this.materials.get(key)!;
  }
  private box(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    basic = false,
  ) {
    const mesh = new THREE.Mesh(this.boxGeo, this.material(color, basic));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = h > 0.12;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  private cylinder(
    parent: THREE.Object3D,
    r: number,
    h: number,
    x: number,
    y: number,
    z: number,
    color: string,
  ) {
    const mesh = new THREE.Mesh(this.cylinderGeo, this.material(color));
    mesh.scale.set(r, h, r);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  private sphere(
    parent: THREE.Object3D,
    rx: number,
    ry: number,
    rz: number,
    x: number,
    y: number,
    z: number,
    color: string,
  ) {
    const mesh = new THREE.Mesh(this.sphereGeo, this.material(color));
    mesh.scale.set(rx, ry, rz);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  private label(
    parent: THREE.Object3D,
    text: string,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    background = '#213b43',
    color = '#eef4c6',
    fontSize = 64,
    tracked = true,
  ) {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = Math.round((768 * h) / w);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${fontSize}px Arial, sans-serif`;
    ctx.fillText(text, 32, c.height / 2, c.width - 64);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    if (tracked) this.textures.push(texture);
    const mat = new THREE.MeshBasicMaterial({ map: texture });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  private buildArchitecture() {
    // The cutaway stays open on the camera side; a window wall makes the unleased space tangible.
    const backdrop = new THREE.Group();
    backdrop.userData.softwareBackdrop = true;
    this.world.add(backdrop);
    this.sky = this.box(backdrop, 27, 10, 0.15, 0, 3.5, -12.6, '#d9e8de', true);
    // Two quiet city layers give the window actual depth without a particle or texture budget.
    for (let i = 0; i < 9; i++) {
      const h = 3 + ((i * 7) % 5) * 0.52,
        x = -11.1 + i * 2.8;
      this.box(backdrop, 2.05, h, 0.75, x, h / 2 - 0.35, -11.3, i % 2 ? '#bdcbc5' : '#c6d2c9');
      this.box(backdrop, 0.08, 0.8, 0.08, x + 0.6, h, -11.2, '#a5bab4');
    }
    for (let i = 0; i < 11; i++) {
      const h = 1.4 + ((i * 13) % 9) * 0.24,
        x = -8.4 + i * 1.72;
      this.box(backdrop, 1.25, h, 0.48, x, h / 2 - 0.1, -8.3, i % 2 ? '#a1b4b4' : '#b7c6bd');
      for (let j = 0; j < 3; j++)
        this.cityWindows.push(
          this.box(
            backdrop,
            0.13,
            0.38,
            0.02,
            x - 0.34 + j * 0.34,
            h - 0.6,
            -8.045,
            '#e8eedb',
            true,
          ),
        );
    }
    this.box(this.world, 17.55, 0.4, 14.15, 0, -0.28, 0, '#20353d');
    this.box(this.world, 17.7, 0.11, 0.13, 0, -0.07, 7.08, '#c6d1c6');
    this.box(this.world, 0.13, 0.11, 14.2, 8.82, -0.07, 0, '#c6d1c6');
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 10; col++) {
        const tile = this.box(
          this.world,
          CELL - 0.017,
          0.09,
          CELL - 0.017,
          xOf(col),
          -0.025,
          zOf(row),
          ['#c9a97b', '#d0b184', '#c4a275'][(col + row * 3) % 3],
        );
        this.floorTiles.push(tile);
        // Two restrained grain marks create wood without high-cost textures or dense planks.
        if (row % 2 === 0)
          this.box(this.world, 1.22, 0.009, 0.017, xOf(col), 0.026, zOf(row) + 0.36, '#b2936b');
      }
    this.box(this.world, 17.4, 0.95, 0.3, 0, 0.49, -6.97, '#ae7961');
    this.box(this.world, 0.28, 2.05, 13.8, -8.63, 1.03, 0, '#b8886c');
    // Wide brick courses rather than individual bricks keep the fallback inexpensive.
    for (let j = 0; j < 3; j++)
      this.box(this.world, 17.36, 0.023, 0.012, 0, 0.18 + j * 0.29, -6.807, '#d6ad8b');
    for (let j = 0; j < 6; j++)
      this.box(this.world, 0.012, 0.022, 13.7, -8.48, 0.16 + j * 0.3, 0, '#d8b292');
    for (let i = 0; i < 5; i++) {
      const x = -8.48 + i * 4.24;
      this.box(this.world, 0.24, 4.1, 0.43, x, 2.03, -6.9, '#26434a');
      if (i < 4) {
        const mid = x + 2.12;
        this.box(this.world, 4.02, 0.12, 0.18, mid, 1.04, -6.75, '#263f46');
        this.box(this.world, 4.02, 0.13, 0.18, mid, 3.94, -6.75, '#263f46');
        this.box(this.world, 0.075, 2.8, 0.09, mid, 2.5, -6.8, '#35515a');
        this.box(this.world, 4.01, 0.07, 0.09, mid, 2.54, -6.8, '#35515a');
        this.box(this.world, 4.12, 0.09, 0.55, mid, 1.01, -6.64, '#d7c9ae');
      }
    }
    this.box(this.world, 17.45, 0.26, 0.45, 0, 4.04, -6.91, '#1d343c');
    // The close conversational shot cuts away this removable ceiling layer.
    this.world.add(this.canopy);
    // Loft rafters and suspended luminaires imply a ceiling without hiding the floor.
    for (const x of [-6.9, 0, 6.9]) {
      this.box(this.canopy, 0.16, 0.22, 11.5, x, 4.02, -0.65, '#304b51');
      for (const z of [-3.7, 1.4]) {
        this.box(this.canopy, 0.025, 0.57, 0.025, x, 3.65, z, '#3a5358');
        this.box(this.canopy, 2.55, 0.1, 0.25, x, 3.34, z, '#34484a');
        this.lights.push(this.box(this.canopy, 2.4, 0.028, 0.18, x, 3.275, z, '#fff6c5', true));
      }
    }
    // Left wall pinboard and oversized studio identity are integrated into the building.
    const sign = this.label(
      this.world,
      'THE NEXT CHAPTER',
      4.1,
      0.54,
      -5.98,
      3.32,
      -6.62,
      '#dcec78',
      '#203840',
      49,
    );
    sign.rotation.y = 0;
    this.label(
      this.world,
      'INDEPENDENT WORKS  /  EST. TODAY',
      3.9,
      0.22,
      -5.98,
      2.9,
      -6.6,
      '#203840',
      '#dce7d8',
      37,
    );
    this.box(this.world, 0.1, 1.05, 2.1, -8.39, 1.32, -3.8, '#a97752');
    for (let i = 0; i < 4; i++) {
      const pin = this.box(
        this.world,
        0.018,
        0.38,
        0.37,
        -8.32,
        1.24 + (i % 2) * 0.3,
        -4.4 + i * 0.34,
        i % 2 ? '#e9ebce' : '#e9b788',
      );
      pin.rotation.x = (i - 1.5) * 0.07;
    }
    // Thin citrus edge path leads from the entrance toward the first work area.
    for (let col = 0; col < 6; col++)
      this.box(this.world, 0.63, 0.012, 0.075, xOf(col), 0.04, zOf(4) + 0.69, '#e3ec7c', true);
    this.box(this.world, 1.6, 0.045, 0.06, 6.15, 0.055, 6.75, '#e6f17b', true);
    this.label(
      this.world,
      '10 / A LIFE IN WORK',
      2.8,
      0.31,
      5.5,
      0.38,
      6.84,
      '#233b43',
      '#dce78c',
      48,
    );
    // The wall records delivered work. These fixed meshes never grow with a long save.
    this.box(this.world, 2.82, 0.98, 0.06, 3.42, 2.72, -6.57, '#314b51');
    this.label(
      this.world,
      'CLIENT STORIES',
      2.55,
      0.24,
      3.42,
      3.03,
      -6.532,
      '#314b51',
      '#eff0cf',
      53,
    );
    for (let i = 0; i < 8; i++) {
      this.clientTiles.push(
        this.box(
          this.world,
          0.5,
          0.23,
          0.026,
          2.43 + (i % 4) * 0.66,
          2.74 - Math.floor(i / 4) * 0.31,
          -6.515,
          '#526466',
        ),
      );
      const token = new THREE.Group();
      token.position.set(2.25 + i * 0.33, 1.02, -6.59);
      this.world.add(token);
      this.box(token, 0.22, 0.06, 0.24, 0, 0.04, 0, '#31494d');
      this.box(token, 0.045, 0.2, 0.045, 0, 0.16, 0, '#d7c46e');
      const award = this.box(token, 0.16, 0.16, 0.07, 0, 0.29, 0, '#e2e89c');
      award.rotation.z = Math.PI / 4;
      token.visible = false;
      this.deliveryTokens.push(token);
    }
    this.box(this.world, 2.62, 0.075, 0.46, 6.25, 1.06, -6.5, '#d5bd96');
    this.label(
      this.world,
      'THINGS WE REMEMBER',
      2.49,
      0.23,
      6.25,
      1.34,
      -6.4,
      '#29434a',
      '#e5eab6',
      46,
    );
    this.memoryDisplay.position.set(6.25, 1.57, -6.42);
    this.world.add(this.memoryDisplay);
  }
  private buildAtmosphere() {
    this.world.add(this.sunlight, this.rain);
    this.rain.userData.softwareBackdrop = true;
    const sunMaterial = new THREE.MeshBasicMaterial({
      color: '#fff0b0',
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    // The window crossbars remain negative space, so the light is visibly cast through windows.
    for (let window = 0; window < 4; window++)
      for (let pane = 0; pane < 2; pane++) {
        const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.63, 3.0), sunMaterial);
        patch.rotation.x = -Math.PI / 2;
        patch.rotation.z = -0.12;
        patch.position.set(-6.38 + window * 4.24 + (pane ? 1 : -1) * 0.87, 0.081, -3.45);
        patch.renderOrder = 1;
        this.sunlight.add(patch);
        this.sunPatches.push(patch);
      }
    // Thirty-two short rain strokes sit beyond the glazing, not between the player and the room.
    const rainMaterial = new THREE.MeshBasicMaterial({
      color: '#a9c1ca',
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    });
    for (let i = 0; i < 32; i++) {
      const drop = new THREE.Mesh(this.boxGeo, rainMaterial);
      drop.scale.set(0.019, 0.18 + (i % 4) * 0.055, 0.014);
      drop.position.set(
        -8.25 + ((i * 1.873) % 16.5),
        1.1 + ((i * 0.673) % 3),
        -7.72 - (i % 3) * 0.14,
      );
      drop.rotation.z = -0.16;
      this.rain.add(drop);
      this.rainDrops.push(drop);
    }
    this.rain.visible = false;
  }
  getAtmosphere(): StudioAtmosphere {
    return { ...this.atmosphere };
  }
  private updateAtmosphere(time: number) {
    const state = this.snapshot?.state;
    if (!state) return;
    const minute = clamp(state.minute, 0, 480),
      rain = hash(`weather:${state.seed}:${state.day}`) % 5 < 2;
    const period: StudioAtmosphere['period'] =
      minute < 180 ? 'morning' : minute < 365 ? 'afternoon' : 'evening';
    this.atmosphere = {
      period,
      weather: rain ? 'rain' : 'clear',
      label: rain
        ? period === 'evening'
          ? 'Rain after hours'
          : 'Rain at the windows'
        : period === 'morning'
          ? 'Morning light'
          : period === 'afternoon'
            ? 'Afternoon in the studio'
            : 'The last light',
    };
    const bucket = Math.floor(minute / 20),
      key = `${rain}/${bucket}`;
    if (this.atmosphereKey !== key) {
      this.atmosphereKey = key;
      const late = clamp((bucket * 20 - 260) / 220, 0, 1),
        gold = clamp((bucket * 20 - 210) / 170, 0, 1);
      const background = new THREE.Color(rain ? '#c0d0d0' : '#d9e0db').lerp(
        new THREE.Color(rain ? '#697e91' : '#bca89c'),
        late,
      );
      (this.scene.background as THREE.Color).copy(background);
      if (this.sky)
        (this.sky.material as THREE.MeshBasicMaterial).color
          .set(rain ? '#bfccd1' : '#dcebdc')
          .lerp(new THREE.Color(rain ? '#728997' : '#d9a891'), late);
      this.sun.color.set('#ffeac1').lerp(new THREE.Color('#ffc589'), gold);
      this.sun.intensity = (rain ? 1.55 : 3.1) * (1 - late * 0.6);
      this.sun.position.set(-8 + minute / 45, 20 - minute / 43, -6);
      this.hemisphere.color.set('#fff5dc').lerp(new THREE.Color('#c5d5e2'), late);
      this.hemisphere.intensity = 2.4 - late * 0.65;
      this.fill.intensity = 1 + late * 0.35;
      this.cityWindows.forEach((window, i) => {
        window.material = this.material(
          late > 0.48 && i % 3 !== 0 ? '#f5cc88' : rain ? '#cbdcdf' : '#e8eedb',
          true,
        );
      });
      for (const lamp of this.lights)
        lamp.material = this.material(period === 'evening' ? '#ffd995' : '#fff6c5', true);
      const patchMaterial = this.sunPatches[0].material as THREE.MeshBasicMaterial;
      patchMaterial.color.set(gold > 0.5 ? '#ffc982' : '#fff0b0');
      patchMaterial.opacity = rain ? 0.045 : 0.2 + (1 - late) * 0.055;
      this.sunPatches.forEach((patch, i) => {
        patch.position.z = -4.05 + minute / 165;
        patch.position.x =
          -6.38 + Math.floor(i / 2) * 4.24 + (i % 2 ? 1 : -1) * 0.87 - minute / 670;
        patch.scale.y = 0.78 + minute / 470;
      });
      this.rain.visible = rain;
    }
    if (rain && !this.reducedMotion)
      this.rainDrops.forEach((drop, i) => {
        drop.position.y = 1.1 + ((((i * 0.673 - time * 2.1) % 3) + 3) % 3);
      });
  }
  private buildProductionBoard() {
    // A fixed architectural fixture: stage cards are readable from the original cutaway camera.
    this.productionBoard.position.set(-1.1, 2.51, -6.51);
    this.world.add(this.productionBoard);
    this.box(this.productionBoard, 5.65, 2.49, 0.11, 0, 0, 0, '#243e46');
    this.box(this.productionBoard, 5.78, 0.09, 0.16, 0, 1.27, 0, '#d7c69e');
    this.box(this.productionBoard, 5.78, 0.09, 0.16, 0, -1.27, 0, '#d7c69e');
    for (const x of [-2.87, 2.87])
      this.box(this.productionBoard, 0.075, 2.5, 0.16, x, 0, 0, '#d7c69e');
    this.label(
      this.productionBoard,
      'LIVE COMMISSIONS',
      5.36,
      0.35,
      0,
      1.01,
      0.065,
      '#243e46',
      '#e4ed9c',
      44,
    );
    const names = ['DISCOVER', 'MAKE', 'HAND OVER'];
    names.forEach((name, i) => {
      this.label(
        this.productionBoard,
        name,
        1.03,
        0.23,
        -0.29 + i * 1.14,
        0.58,
        0.07,
        '#243e46',
        '#b8ccc7',
        65,
      );
    });
    this.label(
      this.productionBoard,
      'CLIENT / PROJECT',
      1.64,
      0.23,
      -1.83,
      0.58,
      0.07,
      '#243e46',
      '#b8ccc7',
      58,
    );
    this.box(this.productionBoard, 5.36, 0.022, 0.02, 0, 0.39, 0.074, '#50686a');
    this.productionBoard.add(this.productionCards);
  }
  private clearProductionCards() {
    // Dynamic text owns its planes, maps and materials; colored cards share the studio geometry cache.
    this.productionCards.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object.geometry !== this.boxGeo) object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material instanceof THREE.MeshBasicMaterial && material.map) {
          material.map.dispose();
          material.dispose();
        }
      }
    });
    this.productionCards.clear();
  }
  private syncProductionBoard(snapshot: StudioSnapshot) {
    const projects = snapshot.state.projects
      .filter((project) => project.status === 'active' || project.status === 'review')
      .slice(0, 3);
    const waiting = projects.filter(
      (project) =>
        project.production?.change?.status === 'pending' ||
        project.production?.stages.some((stage) => stage.status === 'approval'),
    ).length;
    this.productionBoardLabel = waiting
      ? `Production board · ${waiting} decision${waiting === 1 ? '' : 's'}`
      : 'Production board';
    const key = JSON.stringify(
      projects.map((project) => [
        project.id,
        project.status,
        project.production?.change?.status ?? '',
        project.production?.stages.map((stage) => [
          stage.id,
          stage.status,
          Math.floor((10 * stage.workDone) / Math.max(1, stage.workTotal)),
        ]) ?? Math.floor((10 * project.workDone) / Math.max(1, project.workTotal)),
      ]),
    );
    if (key === this.productionBoardKey) return;
    this.productionBoardKey = key;
    this.clearProductionCards();
    if (!projects.length) {
      this.label(
        this.productionCards,
        'MAKE YOUR NEXT CHAPTER',
        5.05,
        0.47,
        0,
        -0.05,
        0.08,
        '#243e46',
        '#e3eaba',
        43,
        false,
      );
      this.label(
        this.productionCards,
        'Win a brief. Build it together. Earn the next one.',
        5.05,
        0.33,
        0,
        -0.57,
        0.08,
        '#243e46',
        '#b8ccc7',
        36,
        false,
      );
      return;
    }
    projects.forEach((project, row) => {
      const y = 0.09 - row * 0.48,
        blocked = project.production?.change?.status === 'pending';
      const short = project.brief.client
        .replace(/\b(?:Studio|Company|Collective)\b/g, '')
        .trim()
        .slice(0, 23);
      this.label(
        this.productionCards,
        short,
        1.64,
        0.2,
        -1.83,
        y + 0.09,
        0.086,
        '#243e46',
        '#eef0d5',
        63,
        false,
      );
      const subtitle = blocked
        ? 'SCOPE DECISION'
        : project.status === 'review'
          ? 'READY TO DELIVER'
          : project.brief.title.slice(0, 29);
      this.label(
        this.productionCards,
        subtitle,
        1.64,
        0.14,
        -1.83,
        y - 0.11,
        0.086,
        '#243e46',
        blocked ? '#efb291' : '#b8ccc7',
        51,
        false,
      );
      if (!project.production) {
        const progress = clamp(project.workDone / Math.max(1, project.workTotal), 0, 1);
        this.label(
          this.productionCards,
          project.status === 'review'
            ? 'ORIGINAL COMMISSION / READY'
            : `ORIGINAL COMMISSION / ${Math.round(progress * 100)}%`,
          3.29,
          0.3,
          0.85,
          y,
          0.09,
          '#3d5d60',
          '#e4edc8',
          47,
          false,
        );
        this.box(this.productionCards, 3.2, 0.035, 0.012, 0.85, y - 0.18, 0.09, '#567477');
        if (progress > 0)
          this.box(
            this.productionCards,
            3.2 * progress,
            0.035,
            0.015,
            0.85 - 1.6 * (1 - progress),
            y - 0.18,
            0.1,
            '#dce88c',
            true,
          );
        return;
      }
      project.production.stages.slice(0, 3).forEach((stage, column) => {
        const x = -0.29 + column * 1.14,
          progress = clamp(stage.workDone / Math.max(1, stage.workTotal), 0, 1);
        const color =
          stage.status === 'signed'
            ? '#cbdc8a'
            : stage.status === 'approval'
              ? '#dda383'
              : stage.status === 'working'
                ? '#80b5ad'
                : '#435c61';
        const label =
          stage.status === 'signed'
            ? 'SIGNED'
            : stage.status === 'approval'
              ? 'REVIEW'
              : stage.status === 'locked'
                ? 'LOCKED'
                : blocked
                  ? 'ON HOLD'
                  : `${Math.round(progress * 100)}%`;
        this.label(
          this.productionCards,
          label,
          1.02,
          0.29,
          x,
          y,
          0.085,
          color,
          stage.status === 'locked' ? '#bfd0c7' : '#203d43',
          83,
          false,
        );
        this.box(this.productionCards, 1.01, 0.035, 0.012, x, y - 0.18, 0.088, '#567477');
        if (progress > 0)
          this.box(
            this.productionCards,
            1.01 * progress,
            0.035,
            0.015,
            x - 0.505 * (1 - progress),
            y - 0.18,
            0.1,
            color,
            true,
          );
      });
    });
  }
  getProductionBoardLabel(): StudioProductionBoardLabel | null {
    if (!this.snapshot || this.disposed || this.buildMode) return null;
    return { ...this.projectWorld(-1.1, 3.96, -6.43), label: this.productionBoardLabel };
  }
  private storyStage(view: StudioStoryView): StoryStage {
    const cached = this.storyStages.get(view.id);
    if (
      cached &&
      cached.view.place === view.place &&
      cached.view.workerIds.join() === view.workerIds.join() &&
      cached.view.visitor?.name === view.visitor?.name
    ) {
      cached.view = view;
      return cached;
    }
    const snapshot = this.snapshot!,
      state = snapshot.state;
    const worker = state.workers.find((worker) => worker.id === view.workerIds[0]);
    const furniture =
      view.place === 'entrance'
        ? undefined
        : view.place === 'desk'
          ? (state.furniture.find((item) => item.id === worker?.deskId) ??
            state.furniture.find((item) => item.kind === 'desk'))
          : state.furniture.find((item) => item.kind === view.place);
    const center = furniture
      ? this.furniture.get(furniture.id)!.root.position.clone()
      : new THREE.Vector3(xOf(0.5), 0.055, zOf(snapshot.rows - 1));
    const entry = this.nearestFree({ col: 0, row: snapshot.rows - 1 }),
      candidates: Cell[] = [];
    for (let row = 0; row < snapshot.rows; row++)
      for (let col = 0; col < snapshot.cols; col++) {
        const cell = { col, row };
        if (
          this.free(cell) &&
          ((col === entry.col && row === entry.row) || this.findPath(entry, cell).length)
        )
          candidates.push(cell);
      }
    const count = view.workerIds.length + (view.visitor ? 1 : 0);
    const score = (cell: Cell) => {
      const dx = xOf(cell.col) - center.x,
        dz = zOf(cell.row) - center.z,
        front = dx * Math.sin(0.7) + dz * Math.cos(0.7);
      // Camera-facing aisles win over equally near tiles behind monitors or the coffee counter.
      return Math.hypot(dx, dz) + Math.max(0, -front) * 2 - front * 0.2;
    };
    candidates.sort((a, b) => score(a) - score(b) || b.row - a.row || a.col - b.col);
    // Every participant owns a different reachable aisle tile; furniture footprints are never used as standing marks.
    const slots = candidates.slice(0, count),
      focus = new THREE.Vector3(0, 0.75, 0);
    if (slots.length) {
      for (const cell of slots) {
        focus.x += xOf(cell.col) / slots.length;
        focus.z += zOf(cell.row) / slots.length;
      }
    } else focus.copy(center);
    const stage = { view, slots, center: focus };
    this.storyStages.set(view.id, stage);
    return stage;
  }
  private activeStories(): StudioStoryView[] {
    const state = this.snapshot?.state;
    if (!state) return [];
    const now = (state.day - 1) * 480 + state.minute;
    const moments = (state.stories?.moments ?? []).filter(
      (moment) => moment.starts <= now && moment.ends > now,
    );
    const views = moments.flatMap((moment) => {
      const view = this.storyViews.find((view) => view.id === moment.storyId);
      return view ? [{ ...view, workerIds: [...moment.workerIds], place: moment.place }] : [];
    });
    // The story adapter owns the duration of paid mentoring, including the quiet work after its opening conversation.
    const continuing = getActiveStudioMoment(state);
    if (continuing && !views.some((view) => view.id === continuing.id)) views.push(continuing);
    return views;
  }
  private storyForWorker(workerId: string): StudioStoryView | null {
    return this.storyByWorker.get(workerId) ?? null;
  }
  private rebuildStoryLookup(activeViews: StudioStoryView[] = this.activeStories()) {
    this.storyByWorker.clear();
    for (const view of activeViews)
      for (const workerId of view.workerIds)
        if (!this.storyByWorker.has(workerId)) this.storyByWorker.set(workerId, view);
    if (this.focusedStory)
      for (const workerId of this.focusedStory.workerIds)
        this.storyByWorker.set(workerId, this.focusedStory);
    const state = this.snapshot?.state,
      stories = state?.stories,
      moments = stories?.moments ?? [];
    this.lastMomentCount = moments.length;
    this.lastMomentId = moments[0]?.id ?? '';
    let nextAt = Infinity;
    const now = state ? (state.day - 1) * 480 + state.minute : 0;
    for (const m of moments) {
      if (m.starts > now && m.starts < nextAt) nextAt = m.starts;
      if (m.ends > now && m.ends < nextAt) nextAt = m.ends;
    }
    if (stories?.arcs) {
      for (const a of stories.arcs) {
        if (a.status === 'waiting' && a.step === 1 && a.nextAt > now && a.nextAt < nextAt)
          nextAt = a.nextAt;
      }
    }
    this.nextStoryEventAt = nextAt;
  }
  private computeLiveProjectSignature(): string {
    let sig = '';
    for (const p of this.liveProjectsById.values()) {
      const stage = p.production?.stages.find(
        (st) => st.status === 'working' || st.status === 'approval',
      );
      sig += `${p.id}:${p.status}:${p.production?.change?.status ?? ''}:${stage?.id ?? ''}:${stage?.status ?? ''}|`;
    }
    return sig;
  }
  private rebuildActiveSessions(): boolean {
    const state = this.snapshot?.state,
      sessions = state?.life?.sessions;
    if (!state || !sessions?.length) {
      const changed = this.activeSessionByWorker.size > 0 || this.lastSessionKey !== '';
      if (changed) {
        this.activeSessionByWorker.clear();
        this.lastSessionKey = '';
      }
      return changed;
    }
    const now = (state.day - 1) * 480 + state.minute;
    let key = '';
    for (const s of sessions) if (s.starts <= now && s.ends > now) key += `${s.id}|`;
    if (key === this.lastSessionKey) return false;
    this.lastSessionKey = key;
    this.activeSessionByWorker.clear();
    for (const s of sessions)
      if (s.starts <= now && s.ends > now)
        for (const id of s.workerIds)
          if (!this.activeSessionByWorker.has(id)) this.activeSessionByWorker.set(id, s);
    return true;
  }
  private rebuildWorkingDesks() {
    this.workingDeskIds.clear();
    const state = this.snapshot?.state;
    if (!state) return;
    for (const worker of state.workers) {
      if (!worker.deskId || worker.onBreak || !worker.projectId) continue;
      if (this.activeSessionByWorker.has(worker.id) || this.storyByWorker.has(worker.id)) continue;
      const project = this.liveProjectsById.get(worker.projectId);
      if (project && this.workAvailable(project)) this.workingDeskIds.add(worker.deskId);
    }
  }
  private syncStories() {
    const state = this.snapshot?.state;
    if (!state) return;
    this.storyViews = getStudioStoryViews(state);
    for (const key of this.storyStages.keys())
      if (!this.storyViews.some((view) => view.id === key) && this.focusedStory?.id !== key)
        this.storyStages.delete(key);
    if (this.focusedStory) {
      const fresh = this.storyViews.find((view) => view.id === this.focusedStory!.id);
      if (fresh) this.focusedStory = fresh;
    }
    const activeViews = this.activeStories();
    this.rebuildStoryLookup(activeViews);
    const active = this.focusedStory ?? activeViews.find((view) => view.visitor) ?? null;
    const key = active?.visitor
      ? `${active.id}:${active.visitor.name}:${active.visitor.color}`
      : '';
    if (key !== this.visitorKey) {
      if (this.visitor) this.world.remove(this.visitor.root);
      this.visitor = null;
      this.visitorKey = key;
      if (active?.visitor) {
        const visitor = active.visitor;
        this.visitor = this.makeWorker({
          id: `visitor-${active.id}`,
          name: visitor.name,
          role: visitor.role,
          color: visitor.color,
          trait: 'Visitor',
          skills: { analysis: 0, design: 0, engineering: 0, people: 0 },
          salary: 0,
          hireFee: 0,
          morale: 60,
          fatigue: 0,
          projectId: null,
          deskId: null,
          onBreak: false,
          founder: false,
          warningDays: 0,
        });
        this.visitor.root.userData.workerId = undefined;
        this.visitor.root.userData.storyVisitor = active.id;
        // A long jacket, lapel and contrasting document case distinguish a visitor from the team.
        this.box(this.visitor.body, 0.47, 0.2, 0.3, 0, 0.61, 0, visitor.color);
        this.box(this.visitor.body, 0.055, 0.24, 0.022, -0.06, 0.94, 0.157, '#f0e4c8').rotation.z =
          0.17;
        this.visitor.portfolio.children[0].scale.set(0.4, 0.07, 0.32);
        const entry = this.nearestFree({ col: 0, row: this.snapshot!.rows - 1 });
        this.visitor.root.position.set(xOf(entry.col), 0.055, zOf(entry.row));
        this.world.add(this.visitor.root);
      }
    }
    if (this.visitor && active) this.routeStory(this.visitor, active, active.workerIds.length);
    const memories = (state.stories?.arcs ?? [])
      .filter((arc) => arc.status === 'resolved')
      .flatMap((arc) => arc.memories.slice(-1))
      .slice(-4);
    const memoryKey = JSON.stringify(
      memories.map((memory) => [memory.day, memory.title, memory.tone]),
    );
    if (memoryKey !== this.memoryKey) {
      this.memoryKey = memoryKey;
      this.clearOwnedText(this.memoryDisplay);
      if (!memories.length)
        this.label(
          this.memoryDisplay,
          'A studio becomes its people.',
          2.45,
          0.27,
          0,
          0.12,
          0,
          '#29434a',
          '#b8ccc1',
          43,
          false,
        );
      memories.forEach((memory, i) => {
        const group = new THREE.Group();
        group.position.y = i * 0.37;
        this.memoryDisplay.add(group);
        this.box(
          group,
          2.43,
          0.31,
          0.025,
          0,
          0,
          0,
          memory.tone === 'good' ? '#6b8170' : memory.tone === 'bad' ? '#96705e' : '#64787a',
        );
        this.label(
          group,
          `D${memory.day} / ${memory.title}`.slice(0, 41),
          2.32,
          0.235,
          0,
          0,
          0.019,
          memory.tone === 'good' ? '#6b8170' : memory.tone === 'bad' ? '#96705e' : '#64787a',
          '#f3efd6',
          39,
          false,
        );
      });
    }
  }
  private clearOwnedText(group: THREE.Group) {
    group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object.geometry !== this.boxGeo) object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material])
        if (material instanceof THREE.MeshBasicMaterial && material.map) {
          material.map.dispose();
          material.dispose();
        }
    });
    group.clear();
  }
  private routeStory(
    actor: WorkerVisual,
    view: StudioStoryView,
    index = view.workerIds.indexOf(actor.data.id),
  ) {
    const stage = this.storyStage(view),
      cell = stage.slots[index];
    if (!cell) return false;
    actor.story = view;
    actor.session = null;
    actor.working = false;
    actor.holding = view.place === 'meeting' || !!view.visitor;
    const destination = `story:${view.id}:${view.chapter}:${cell.col},${cell.row}`;
    if (actor.destination === destination) return true;
    const restore = actor.activity === 'Arriving',
      point = new THREE.Vector3(xOf(cell.col), 0.055, zOf(cell.row));
    let from = this.cellAt(actor.root.position),
      exit: THREE.Vector3[] = [];
    if (!this.free(from)) {
      from = this.nearestFree(from);
      exit = [new THREE.Vector3(xOf(from.col), 0.055, zOf(from.row))];
    }
    actor.path = [
      ...exit,
      ...this.findPath(from, cell).map(
        (cell) => new THREE.Vector3(xOf(cell.col), 0.055, zOf(cell.row)),
      ),
    ];
    if (!actor.path.length || actor.path[actor.path.length - 1].distanceTo(point) > 0.08)
      actor.path.push(point);
    actor.destination = destination;
    actor.activity =
      view.kind === 'mentorship' && view.status === 'waiting'
        ? 'Learning together'
        : view.place === 'coffee'
          ? 'Coffee conversation'
          : view.visitor
            ? 'Meeting a visitor'
            : 'A quiet conversation';
    actor.sitting = false;
    const other = stage.slots[(index + 1) % stage.slots.length];
    actor.arrivalYaw = Math.atan2(
      (other ? xOf(other.col) : stage.center.x) - point.x,
      (other ? zOf(other.row) : stage.center.z) - point.z,
    );
    actor.targetYaw = actor.arrivalYaw;
    actor.storyArrivalBy = this.time + 1.35;
    if (restore || this.reducedMotion) {
      actor.root.position.copy(point);
      actor.root.rotation.y = actor.arrivalYaw;
      actor.path = [];
    }
    return true;
  }
  focusStory(view: StudioStoryView | null): void {
    if (!this.snapshot || this.disposed) return;
    if (view) {
      if (!this.focusedStory)
        this.savedCamera = {
          focus: this.focus.clone(),
          angle: this.angle,
          elevation: this.elevation,
          zoom: this.cameraZoom,
        };
      this.focusedStory = view;
      this.canopy.visible = false;
      const stage = this.storyStage(view);
      this.cameraTarget = {
        focus: stage.center.clone(),
        angle: 0.7,
        elevation: 0.72,
        zoom: this.width < this.height ? 2.7 : 2.1,
      };
      for (const actor of this.workers.values())
        if (view.workerIds.includes(actor.data.id)) {
          actor.destination = '';
          this.routeStory(actor, view);
          const point = actor.path.at(-1);
          if (point) actor.root.position.copy(point);
          actor.path = [];
          actor.root.rotation.y = actor.arrivalYaw;
        }
    } else {
      this.focusedStory = null;
      this.canopy.visible = true;
      this.cameraTarget = this.savedCamera;
      this.savedCamera = null;
      for (const actor of this.workers.values())
        if (actor.story) {
          actor.story = null;
          actor.destination = '';
          actor.path = [];
        }
    }
    this.syncStories();
    this.rebuildActiveSessions();
    this.rebuildWorkingDesks();
    if (!view) {
      for (const actor of this.workers.values()) this.routeWorker(actor);
      this.routingDirty = false;
    } else this.routingDirty = true;
    if (view && this.visitor) {
      const point = this.visitor.path.at(-1);
      if (point) this.visitor.root.position.copy(point);
      this.visitor.path = [];
      this.visitor.root.rotation.y = this.visitor.arrivalYaw;
    }
    if (this.reducedMotion && this.cameraTarget) {
      this.focus.copy(this.cameraTarget.focus);
      this.angle = this.cameraTarget.angle;
      this.elevation = this.cameraTarget.elevation;
      this.cameraZoom = this.cameraTarget.zoom;
      this.storyFraming = view ? 1 : 0;
      this.updateCamera();
    }
  }
  getStoryMarker(): { x: number; y: number; title: string; storyId: string } | null {
    if (!this.snapshot || this.disposed || this.buildMode || this.focusedStory) return null;
    const active = this.activeStories(),
      view =
        active.find((view) => view.status === 'decision') ??
        active[0] ??
        this.storyViews.find((view) => view.status === 'decision');
    if (!view) return null;
    const stage = this.storyStage(view);
    return {
      ...this.projectWorld(stage.center.x, 2.0, stage.center.z),
      title: view.title,
      storyId: view.id,
    };
  }
  private buildGrid() {
    for (let i = 0; i <= 10; i++)
      this.box(this.grid, 0.025, 0.012, 13.6, -8.5 + i * CELL, 0.052, 0, '#f1f5c9', true);
    for (let j = 0; j <= 8; j++)
      this.box(this.grid, 17, 0.012, 0.025, 0, 0.053, -6.8 + j * CELL, '#f1f5c9', true);
  }
  private updateLease() {
    const snap = this.snapshot!;
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 10; col++) {
        const active = col < snap.cols && row < snap.rows;
        this.floorTiles[row * 10 + col].material = this.material(
          active
            ? ['#c9a97b', '#d0b184', '#c4a275'][(col + row * 3) % 3]
            : (col + row) % 2
              ? '#87928b'
              : '#8e9990',
        );
      }
    this.construction.clear();
    this.leaseRails.clear();
    if (snap.state.expansion >= 2) return;
    // Every locked band has physical crate groups. Leasing removes the partitions and reveals clean floor.
    const zones =
      snap.state.expansion === 0
        ? [
            { c: 7.1, r: 2.7 },
            { c: 3.7, r: 6.5 },
            { c: 8.1, r: 6.4 },
          ]
        : [
            { c: 8.9, r: 3.4 },
            { c: 4.6, r: 7 },
          ];
    zones.forEach((cell, i) => {
      const x = xOf(cell.c),
        z = zOf(cell.r);
      this.box(this.construction, 1.27, 0.84, 0.86, x, 0.46, z, '#ad946e');
      this.box(this.construction, 1.35, 0.11, 0.94, x, 0.92, z, '#cfb082');
      for (const dx of [-0.4, 0.4])
        this.box(this.construction, 0.1, 0.88, 0.02, x + dx, 0.47, z + 0.441, '#725d44');
      this.box(this.construction, 0.57, 0.43, 0.61, x + 0.25, 1.19, z - 0.03, '#c1ae85');
      this.box(this.construction, 0.05, 0.44, 0.62, x + 0.27, 1.19, z - 0.03, '#e2e77c');
      const cone = new THREE.Mesh(this.coneGeo, this.material('#e4a450'));
      cone.scale.set(0.18, 0.48, 0.18);
      cone.position.set(x - 0.88, 0.3, z + 0.43);
      this.construction.add(cone);
      this.box(this.construction, 0.42, 0.05, 0.42, x - 0.88, 0.07, z + 0.43, '#384d51');
      if (i === 0)
        this.label(
          this.construction,
          'ROOM TO GROW',
          1.7,
          0.38,
          x,
          1.92,
          z - 0.3,
          '#ddea78',
          '#243b41',
          65,
        );
    });
    const bx = -8.5 + snap.cols * CELL,
      bz = -6.8 + snap.rows * CELL;
    for (let j = 0; j < snap.rows; j += 2) {
      this.box(this.leaseRails, 0.055, 1.02, 0.055, bx, 0.53, zOf(j), '#e3e881');
      this.box(
        this.leaseRails,
        0.025,
        0.06,
        Math.min(3.4, bz - (zOf(j) - 0.8)),
        bx,
        0.98,
        zOf(j) + 0.75,
        '#dce17b',
      );
    }
    for (let i = 0; i < snap.cols; i += 2) {
      this.box(this.leaseRails, 0.055, 1.02, 0.055, xOf(i), 0.53, bz, '#e3e881');
      this.box(
        this.leaseRails,
        Math.min(3.4, bx - (xOf(i) - 0.8)),
        0.06,
        0.025,
        xOf(i) + 0.75,
        0.98,
        bz,
        '#dce17b',
      );
    }
  }
  private chair(parent: THREE.Object3D, x: number, z: number, angle = 0, color = '#536e71') {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = angle;
    parent.add(g);
    this.box(g, 0.53, 0.095, 0.5, 0, 0.49, 0, color);
    this.box(g, 0.53, 0.5, 0.09, 0, 0.74, 0.21, color);
    this.cylinder(g, 0.05, 0.32, 0, 0.28, 0, '#273d42');
    this.box(g, 0.6, 0.05, 0.08, 0, 0.11, 0, '#273d42');
    this.box(g, 0.08, 0.05, 0.56, 0, 0.11, 0, '#273d42');
    return g;
  }
  private model(kind: StudioFurnitureKind): FurnitureVisual {
    const root = new THREE.Group(),
      screens: THREE.Mesh[] = [],
      leaves: THREE.Group[] = [];
    if (kind === 'desk') {
      this.box(root, 2.92, 0.12, 0.83, 0, 0.82, -0.23, '#e0ccaa');
      for (const x of [-1.24, 1.24]) {
        this.box(root, 0.095, 0.75, 0.68, x, 0.43, -0.25, '#3e5355');
      }
      this.box(root, 1.08, 0.035, 0.49, -0.42, 0.898, -0.25, '#546c67');
      this.box(root, 0.96, 0.61, 0.08, -0.42, 1.23, -0.48, '#20373f');
      screens.push(this.box(root, 0.86, 0.49, 0.014, -0.42, 1.245, -0.432, '#84c5bd', true));
      this.box(root, 0.1, 0.19, 0.08, -0.42, 0.96, -0.48, '#2b4248');
      this.box(root, 0.35, 0.025, 0.2, -0.42, 0.9, -0.46, '#2b4248');
      this.box(root, 0.69, 0.035, 0.2, -0.42, 0.93, 0.02, '#dde5d6');
      for (let i = 0; i < 3; i++)
        this.box(
          root,
          0.52 - i * 0.1,
          0.018,
          0.014,
          -0.45,
          1.35 - i * 0.09,
          -0.422,
          '#d8f1d4',
          true,
        );
      this.box(root, 0.38, 0.055, 0.48, 0.75, 0.91, -0.25, '#d9e87f');
      this.box(root, 0.33, 0.014, 0.43, 0.75, 0.944, -0.25, '#f8ecd4');
      this.cylinder(root, 0.09, 0.17, 1.12, 0.96, -0.5, '#d1886b');
      this.cylinder(root, 0.14, 0.025, 0.38, 0.912, -0.48, '#53665d');
      this.box(root, 0.035, 0.54, 0.035, 0.38, 1.18, -0.48, '#53665d');
      this.box(root, 0.32, 0.055, 0.21, 0.29, 1.44, -0.4, '#a79d72').rotation.z = -0.2;
      this.box(root, 0.26, 0.019, 0.16, 0.29, 1.408, -0.4, '#f6db95', true);
      this.chair(root, -0.42, 0.56, 0);
      this.box(root, 0.5, 0.67, 0.65, 1.15, 0.41, -0.24, '#c5cbb7');
      this.box(root, 0.13, 0.045, 0.025, 1.15, 0.56, 0.098, '#4f6562');
    } else if (kind === 'meeting') {
      this.box(root, 2.18, 0.11, 1.58, 0, 0.8, 0, '#d9c59e');
      for (const x of [-0.77, 0.77]) this.box(root, 0.16, 0.76, 1.0, x, 0.41, 0, '#40565a');
      this.chair(root, -0.61, 1.11, 0, '#c48466');
      this.chair(root, 0.61, 1.11, 0, '#c48466');
      this.chair(root, -0.61, -1.11, Math.PI, '#c48466');
      this.chair(root, 0.61, -1.11, Math.PI, '#c48466');
      this.box(root, 0.49, 0.035, 0.38, -0.53, 0.88, 0.2, '#e8edcf');
      this.box(root, 0.43, 0.035, 0.34, 0.52, 0.88, -0.17, '#93b7b1');
      this.cylinder(root, 0.1, 0.21, 0, 0.94, 0.04, '#cf8f73');
      const board = new THREE.Group();
      board.position.set(1.37, 0, -0.12);
      board.rotation.y = -Math.PI / 2;
      root.add(board);
      this.box(board, 1.32, 0.93, 0.07, 0, 1.25, 0, '#e8efdc');
      this.box(board, 1.43, 0.065, 0.08, 0, 1.74, 0, '#3d5b5e');
      this.box(board, 0.075, 1.71, 0.075, -0.61, 0.9, 0, '#3d5b5e');
      this.box(board, 0.075, 1.71, 0.075, 0.61, 0.9, 0, '#3d5b5e');
      for (let i = 0; i < 3; i++)
        this.box(
          board,
          0.3,
          0.14,
          0.01,
          -0.38 + i * 0.37,
          1.47 - (i % 2) * 0.28,
          0.043,
          i % 2 ? '#dfa077' : '#b6c974',
        );
      this.box(board, 0.9, 0.025, 0.013, 0, 1.05, 0.043, '#5c867a');
    } else if (kind === 'server') {
      this.box(root, 0.94, 1.85, 0.89, 0, 0.98, 0, '#273d47');
      this.box(root, 0.81, 1.69, 0.025, 0, 0.99, 0.46, '#41545b');
      for (let i = 0; i < 6; i++) {
        this.box(root, 0.72, 0.18, 0.045, 0, 0.34 + i * 0.24, 0.49, '#203238');
        screens.push(
          this.box(
            root,
            0.055,
            0.045,
            0.011,
            -0.24,
            0.34 + i * 0.24,
            0.52,
            i % 2 ? '#c9ed8b' : '#8bd6c9',
            true,
          ),
        );
        this.box(root, 0.4, 0.015, 0.011, 0.08, 0.34 + i * 0.24, 0.52, '#738480');
      }
      this.box(root, 1.01, 0.08, 0.95, 0, 1.94, 0, '#687877');
      this.box(root, 0.09, 1.66, 0.03, 0.36, 1, 0.535, '#788e86');
    } else if (kind === 'lounge') {
      this.box(root, 2.8, 0.1, 1.48, 0, 0.08, 0, '#b3b097');
      this.box(root, 2.51, 0.44, 0.86, 0, 0.36, -0.21, '#bb8065');
      this.box(root, 2.53, 0.56, 0.21, 0, 0.75, -0.61, '#cc9475');
      for (const x of [-1.17, 1.17]) this.box(root, 0.2, 0.4, 0.91, x, 0.65, -0.15, '#ca8e71');
      for (const x of [-0.73, 0, 0.73]) this.box(root, 0.66, 0.15, 0.73, x, 0.61, -0.14, '#d3a180');
      this.box(root, 0.45, 0.35, 0.12, -0.67, 0.9, -0.42, '#dce18f').rotation.z = -0.2;
      this.cylinder(root, 0.5, 0.06, 0.54, 0.39, 0.79, '#e3d4b0');
      this.cylinder(root, 0.07, 0.3, 0.54, 0.2, 0.79, '#435f5c');
      this.box(root, 0.29, 0.035, 0.25, 0.5, 0.45, 0.74, '#e6e9c8');
    } else if (kind === 'coffee') {
      this.box(root, 1.14, 0.83, 0.74, 0, 0.48, -0.1, '#bfbea3');
      this.box(root, 1.27, 0.09, 0.85, 0, 0.94, -0.08, '#ded6b5');
      this.box(root, 0.6, 0.53, 0.48, -0.13, 1.23, -0.12, '#314b51');
      this.box(root, 0.45, 0.07, 0.52, -0.13, 1.48, -0.11, '#496365');
      this.box(root, 0.25, 0.06, 0.08, -0.13, 1.19, 0.155, '#d7dfd1');
      this.cylinder(root, 0.09, 0.16, -0.13, 1.09, 0.22, '#ede7cc');
      this.box(root, 0.39, 0.03, 0.25, -0.13, 1.01, 0.2, '#253e44');
      this.cylinder(root, 0.095, 0.2, 0.4, 1.08, -0.2, '#c9916d');
      this.box(root, 0.1, 0.07, 0.019, -0.13, 1.34, 0.135, '#d1e977', true);
      this.box(root, 0.4, 0.035, 0.022, 0, 0.65, 0.284, '#5d6d66');
      this.box(root, 0.04, 0.64, 0.022, 0, 0.47, 0.284, '#879485');
    } else {
      this.cylinder(root, 0.34, 0.49, 0, 0.3, 0, '#ba8465');
      this.cylinder(root, 0.37, 0.07, 0, 0.55, 0, '#d0a17c');
      this.cylinder(root, 0.29, 0.025, 0, 0.588, 0, '#584f35');
      this.cylinder(root, 0.035, 0.96, 0, 1.03, 0, '#60714a');
      for (let i = 0; i < 5; i++) {
        const leaf = new THREE.Group();
        const angle = i * 2.399;
        leaf.position.set(Math.cos(angle) * 0.17, 0.87 + i * 0.15, Math.sin(angle) * 0.17);
        leaf.rotation.y = angle;
        root.add(leaf);
        leaves.push(leaf);
        const blade = this.sphere(
          leaf,
          0.32,
          0.09,
          0.17,
          0.11,
          0.04,
          0,
          i % 2 ? '#5c8155' : '#809b62',
        );
        blade.rotation.z = 0.3 + (i % 2) * 0.3;
      }
    }
    return { root, screens, leaves, data: { id: '', kind, col: 0, row: 0, rotation: 0 } };
  }
  private positionFurniture(visual: FurnitureVisual, data: StudioFurniture) {
    const [baseW, baseH] = SIZES[data.kind],
      w = data.rotation ? baseH : baseW,
      h = data.rotation ? baseW : baseH;
    visual.root.position.set(xOf(data.col + (w - 1) / 2), 0.055, zOf(data.row + (h - 1) / 2));
    visual.root.rotation.y = data.rotation ? Math.PI / 2 : 0;
    visual.root.userData.furnitureId = data.id;
    visual.data = { ...data };
  }
  sync(snapshot: StudioSnapshot) {
    this.snapshot = snapshot;
    this.syncProductionBoard(snapshot);
    this.deliveryTokens.forEach((token, index) => {
      token.visible = index < Math.min(8, snapshot.state.delivered);
    });
    const clients = [...(snapshot.state.life?.clients ?? [])]
      .filter((client) => client.delivered > 0)
      .sort((a, b) => b.delivered - a.delivered || a.name.localeCompare(b.name));
    this.clientTiles.forEach((tile, index) => {
      const client = clients[index];
      tile.material = this.material(
        !client
          ? '#526466'
          : client.trust >= 65
            ? '#dfe993'
            : client.trust >= 35
              ? '#d8b07e'
              : '#bd8070',
      );
    });
    const activeIds = new Set((snapshot.state.life?.sessions ?? []).map((session) => session.id));
    for (const key of this.sessionSlots.keys())
      if (!activeIds.has(key)) this.sessionSlots.delete(key);
    if (this.expansion !== snapshot.state.expansion) {
      this.expansion = snapshot.state.expansion;
      this.updateLease();
      this.focus.set(xOf((snapshot.cols - 1) / 2) + 0.2, 0.5, zOf((snapshot.rows - 1) / 2) + 0.4);
      this.updateCamera();
    }
    let layoutChanged = false;
    this.furnitureById.clear();
    this.furnitureByKind.clear();
    this.screenFurniture.length = 0;
    this.leafFurniture.length = 0;
    this.plantCount = 0;
    const furnitureIds = new Set<string>();
    for (const item of snapshot.state.furniture) {
      furnitureIds.add(item.id);
      this.furnitureById.set(item.id, item);
      if (!this.furnitureByKind.has(item.kind)) this.furnitureByKind.set(item.kind, item);
      if (item.kind === 'plant') this.plantCount++;
    }
    for (const [id, visual] of this.furniture)
      if (!furnitureIds.has(id)) {
        this.world.remove(visual.root);
        this.furniture.delete(id);
        layoutChanged = true;
      }
    for (const item of snapshot.state.furniture) {
      let visual = this.furniture.get(item.id);
      if (!visual) {
        visual = this.model(item.kind);
        this.furniture.set(item.id, visual);
        this.world.add(visual.root);
        layoutChanged = true;
      }
      if (
        visual.data.col !== item.col ||
        visual.data.row !== item.row ||
        visual.data.rotation !== item.rotation
      )
        layoutChanged = true;
      this.positionFurniture(visual, item);
      if (visual.screens.length) this.screenFurniture.push(visual);
      if (visual.leaves.length) this.leafFurniture.push(visual);
    }
    this.blocked.clear();
    for (const item of snapshot.state.furniture) {
      const [bw, bh] = SIZES[item.kind],
        w = item.rotation ? bh : bw,
        h = item.rotation ? bw : bh;
      for (let r = item.row; r < item.row + h; r++)
        for (let c = item.col; c < item.col + w; c++) this.blocked.add(`${c},${r}`);
    }
    const workerIds = new Set<string>();
    let moraleSum = 0;
    for (const data of snapshot.state.workers) {
      workerIds.add(data.id);
      moraleSum += data.morale;
    }
    this.averageMorale = snapshot.state.workers.length
      ? moraleSum / snapshot.state.workers.length
      : 60;
    for (const [id, actor] of this.workers)
      if (!workerIds.has(id)) {
        this.world.remove(actor.root);
        this.workers.delete(id);
      }
    for (const data of snapshot.state.workers) {
      let actor = this.workers.get(data.id);
      if (!actor) {
        actor = this.makeWorker(data);
        this.workers.set(data.id, actor);
        this.world.add(actor.root);
        const start = this.nearestFree({ col: 0, row: snapshot.rows - 1 });
        actor.root.position.set(xOf(start.col), 0.055, zOf(start.row));
      }
      actor.data = data;
      if (layoutChanged) {
        actor.destination = '';
        actor.path = [];
        actor.wait = 0;
      }
    }
    this.liveProjectsById.clear();
    for (const p of snapshot.state.projects)
      if (p.status === 'active' || p.status === 'review') this.liveProjectsById.set(p.id, p);
    this.liveProjectSignature = this.computeLiveProjectSignature();
    if (layoutChanged) {
      this.sessionSlots.clear();
      this.storyStages.clear();
    }
    this.syncStories();
    this.rebuildActiveSessions();
    this.rebuildWorkingDesks();
    for (const actor of this.workers.values()) this.routeWorker(actor);
    this.routingDirty = false;
    this.updateAtmosphere(this.time);
    this.updateSelection();
  }
  private makeWorker(data: StudioWorker): WorkerVisual {
    const root = new THREE.Group(),
      body = new THREE.Group(),
      head = new THREE.Group();
    root.userData.workerId = data.id;
    root.add(body);
    body.add(head);
    const seed = hash(data.id),
      skin = ['#d7a17b', '#a46e4f', '#edbf96', '#bd8c6a'][seed % 4],
      hair = ['#42352d', '#6c4f35', '#2f3939', '#835e3f'][seed % 4];
    this.box(body, 0.43, 0.51, 0.28, 0, 0.89, 0, data.color);
    this.box(body, 0.29, 0.045, 0.025, 0, 1.09, 0.155, '#e5e6d4');
    this.cylinder(head, 0.17, 0.31, 0, 1.29, 0, skin);
    this.sphere(head, 0.176, 0.105, 0.169, 0, 1.445, -0.012, hair);
    this.box(head, 0.29, 0.1, 0.16, 0, 1.445, -0.055, hair);
    for (const x of [-0.064, 0.064]) this.box(head, 0.027, 0.031, 0.014, x, 1.31, 0.16, '#333735');
    const leftArm = new THREE.Group(),
      rightArm = new THREE.Group();
    leftArm.position.set(-0.28, 1.09, 0);
    rightArm.position.set(0.28, 1.09, 0);
    body.add(leftArm, rightArm);
    for (const arm of [leftArm, rightArm]) {
      this.box(arm, 0.14, 0.33, 0.16, 0, -0.16, 0, data.color);
      this.box(arm, 0.12, 0.15, 0.13, 0, -0.39, 0, skin);
    }
    const leftLeg = new THREE.Group(),
      rightLeg = new THREE.Group();
    leftLeg.position.set(-0.11, 0.64, 0);
    rightLeg.position.set(0.11, 0.64, 0);
    body.add(leftLeg, rightLeg);
    for (const leg of [leftLeg, rightLeg]) {
      this.box(leg, 0.16, 0.49, 0.2, 0, -0.25, 0, '#33474b');
      this.box(leg, 0.18, 0.11, 0.3, 0, -0.51, 0.044, '#e1dfca');
    }
    const cup = new THREE.Group();
    cup.position.set(0, -0.39, 0.04);
    rightArm.add(cup);
    this.cylinder(cup, 0.072, 0.13, 0, 0.015, 0, '#e4deba');
    cup.visible = false;
    const book = new THREE.Group();
    body.add(book);
    book.position.set(0, 1.0, 0.39);
    book.rotation.x = 0.35;
    this.box(book, 0.4, 0.045, 0.28, 0, 0, 0, '#dce793');
    this.box(book, 0.36, 0.013, 0.25, 0, 0.03, 0, '#f7efda');
    this.box(book, 0.018, 0.017, 0.24, 0, 0.044, 0, '#aebc8c');
    book.visible = false;
    const phone = new THREE.Group();
    body.add(phone);
    phone.position.set(0.24, 1.28, 0.08);
    phone.rotation.z = -0.12;
    this.box(phone, 0.055, 0.24, 0.12, 0, 0, 0, '#263c44');
    this.box(phone, 0.01, 0.16, 0.087, 0.033, 0.01, 0, '#a6d1ba', true);
    phone.visible = false;
    const portfolio = new THREE.Group();
    body.add(portfolio);
    portfolio.position.set(-0.08, 0.99, 0.37);
    portfolio.rotation.x = 0.35;
    this.box(portfolio, 0.38, 0.045, 0.31, 0, 0, 0, '#b98266');
    this.box(portfolio, 0.32, 0.018, 0.26, 0, 0.033, 0, '#f5edd8');
    for (let i = 0; i < 3; i++)
      this.box(
        portfolio,
        0.07,
        0.008,
        0.06 + i * 0.05,
        -0.1 + i * 0.1,
        0.049,
        0.065 - i * 0.025,
        ['#739f99', '#d8cc8e', '#a9ba74'][i],
      );
    portfolio.visible = false;
    const shadow = this.cylinder(root, 0.31, 0.014, 0, 0.025, 0, '#a68c65');
    shadow.scale.z = 0.26;
    return {
      root,
      body,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      cup,
      book,
      phone,
      portfolio,
      working: false,
      holding: false,
      shadow,
      data,
      path: [],
      destination: '',
      activity: 'Arriving',
      wait: 0,
      sitting: false,
      targetYaw: 0,
      arrivalYaw: 0,
      session: null,
      story: null,
      storyArrivalBy: 0,
      sessionArrivalBy: 0,
      sessionRouteSpeed: 1,
      phase: (seed % 100) / 13,
      seed,
      routineBucket: -1,
    };
  }
  private free(cell: Cell) {
    return (
      !!this.snapshot &&
      cell.col >= 0 &&
      cell.row >= 0 &&
      cell.col < this.snapshot.cols &&
      cell.row < this.snapshot.rows &&
      !this.blocked.has(`${cell.col},${cell.row}`)
    );
  }
  private nearestFree(cell: Cell) {
    if (this.free(cell)) return cell;
    let best = { col: 0, row: 0 },
      distance = Infinity;
    for (let row = 0; row < (this.snapshot?.rows ?? 5); row++)
      for (let col = 0; col < (this.snapshot?.cols ?? 6); col++)
        if (this.free({ col, row })) {
          const d = Math.abs(col - cell.col) + Math.abs(row - cell.row);
          if (d < distance) {
            best = { col, row };
            distance = d;
          }
        }
    return best;
  }
  private cellAt(position: THREE.Vector3): Cell {
    return { col: Math.floor(position.x / CELL + 5), row: Math.floor(position.z / CELL + 4) };
  }
  private findPath(start: Cell, target: Cell): Cell[] {
    if (!this.free(target)) return [];
    const queue: Cell[] = [start],
      seen = new Set([`${start.col},${start.row}`]),
      previous = new Map<string, Cell>();
    let found = false;
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i];
      if (cell.col === target.col && cell.row === target.row) {
        found = true;
        break;
      }
      for (const [dc, dr] of [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ]) {
        const next = { col: cell.col + dc, row: cell.row + dr },
          key = `${next.col},${next.row}`;
        if (this.free(next) && !seen.has(key)) {
          seen.add(key);
          previous.set(key, cell);
          queue.push(next);
        }
      }
    }
    if (!found) return [];
    const result: Cell[] = [];
    let current = target;
    while (current.col !== start.col || current.row !== start.row) {
      result.push(current);
      current = previous.get(`${current.col},${current.row}`)!;
    }
    return result.reverse();
  }
  private furnitureAccess(
    item: StudioFurniture,
    from: Cell,
  ): { cell: Cell; point: THREE.Vector3; face: number; sit: boolean } | null {
    const visual = this.furniture.get(item.id)!;
    const [bw, bh] = SIZES[item.kind],
      w = item.rotation ? bh : bw,
      h = item.rotation ? bw : bh;
    const preferred = item.rotation
      ? { col: item.col + w, row: item.row }
      : { col: item.col, row: item.row + h };
    const cells: Cell[] = [];
    for (let c = item.col; c < item.col + w; c++) {
      cells.push({ col: c, row: item.row + h }, { col: c, row: item.row - 1 });
    }
    for (let r = item.row; r < item.row + h; r++) {
      cells.push({ col: item.col + w, row: r }, { col: item.col - 1, row: r });
    }
    const candidates = cells
      .filter((c) => this.free(c))
      .sort((a, b) => {
        const pa = a.col === preferred.col && a.row === preferred.row ? -8 : 0,
          pb = b.col === preferred.col && b.row === preferred.row ? -8 : 0;
        return (
          Math.abs(a.col - from.col) +
          Math.abs(a.row - from.row) +
          pa -
          Math.abs(b.col - from.col) -
          Math.abs(b.row - from.row) -
          pb
        );
      });
    const cell = candidates.find(
      (c) => (c.col === from.col && c.row === from.row) || this.findPath(from, c).length > 0,
    );
    if (!cell) return null;
    // Only an unobstructed front approach enters the reserved chair area; all other interactions stay in the aisle.
    const canSit = item.kind === 'desk' && cell.col === preferred.col && cell.row === preferred.row;
    const point = canSit
      ? new THREE.Vector3(-0.42, 0, 0.58)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), visual.root.rotation.y)
          .add(visual.root.position)
      : new THREE.Vector3(xOf(cell.col), 0.055, zOf(cell.row));
    const face = canSit
      ? Math.PI + visual.root.rotation.y
      : Math.atan2(visual.root.position.x - point.x, visual.root.position.z - point.z);
    return { cell, point, face, sit: canSit };
  }
  private activeSession(workerId: string): StudioSession | null {
    return this.activeSessionByWorker.get(workerId) ?? null;
  }
  private mediationSlots(session: StudioSession, item: StudioFurniture): Cell[] {
    const cached = this.sessionSlots.get(session.id);
    if (cached) return cached;
    const [bw, bh] = SIZES[item.kind],
      w = item.rotation ? bh : bw,
      h = item.rotation ? bw : bh;
    const entry = this.nearestFree({ col: 0, row: this.snapshot!.rows - 1 }),
      candidates: Cell[] = [];
    const reachable = (cell: Cell) =>
      this.free(cell) &&
      ((cell.col === entry.col && cell.row === entry.row) || this.findPath(entry, cell).length > 0);
    for (let c = item.col; c < item.col + w; c++)
      for (const row of [item.row + h, item.row - 1])
        if (reachable({ col: c, row })) candidates.push({ col: c, row });
    for (let r = item.row; r < item.row + h; r++)
      for (const col of [item.col + w, item.col - 1])
        if (reachable({ col, row: r })) candidates.push({ col, row: r });
    // A table may have only one open edge. Use another reachable aisle tile rather than stack coworkers.
    if (candidates.length < session.workerIds.length) {
      const extra: Cell[] = [];
      for (let row = 0; row < this.snapshot!.rows; row++)
        for (let col = 0; col < this.snapshot!.cols; col++)
          if (reachable({ col, row }) && !candidates.some((c) => c.col === col && c.row === row))
            extra.push({ col, row });
      extra.sort(
        (a, b) =>
          Math.abs(a.col - item.col) +
          Math.abs(a.row - item.row) -
          Math.abs(b.col - item.col) -
          Math.abs(b.row - item.row),
      );
      candidates.push(...extra.slice(0, session.workerIds.length - candidates.length));
    }
    const slots: Cell[] = [];
    if (candidates.length) slots.push(candidates.shift()!);
    while (candidates.length && slots.length < session.workerIds.length) {
      candidates.sort(
        (a, b) =>
          Math.min(...slots.map((s) => Math.abs(b.col - s.col) + Math.abs(b.row - s.row))) -
          Math.min(...slots.map((s) => Math.abs(a.col - s.col) + Math.abs(a.row - s.row))),
      );
      slots.push(candidates.shift()!);
    }
    this.sessionSlots.set(session.id, slots);
    return slots;
  }
  private workAvailable(project: StudioProject) {
    return (
      project.status === 'active' &&
      (!project.production ||
        (project.production.change?.status !== 'pending' &&
          project.production.stages.some((stage) => stage.status === 'working')))
    );
  }
  private pinboardAccess(actor: WorkerVisual, from: Cell, session: StudioSession | null = null) {
    const snapshot = this.snapshot!,
      entry = this.nearestFree({ col: 0, row: snapshot.rows - 1 }),
      cells: Cell[] = [];
    for (let row = 0; row < snapshot.rows; row++)
      for (let col = 0; col < snapshot.cols; col++) {
        const cell = { col, row };
        if (
          this.free(cell) &&
          ((col === entry.col && row === entry.row) || this.findPath(entry, cell).length)
        )
          cells.push(cell);
      }
    // Distinct reachable front-of-board positions keep held projects visibly gathered without overlaps.
    cells.sort(
      (a, b) => Math.abs(a.col - 4) + a.row * 2 - Math.abs(b.col - 4) - b.row * 2 || a.col - b.col,
    );
    const waiting =
      session?.workerIds ??
      snapshot.state.workers
        .filter((worker) => {
          const project = snapshot.state.projects.find((p) => p.id === worker.projectId);
          return (
            project &&
            !this.workAvailable(project) &&
            project.status !== 'delivered' &&
            project.status !== 'lost' &&
            !worker.onBreak
          );
        })
        .map((worker) => worker.id);
    const cell = cells[Math.max(0, waiting.indexOf(actor.data.id)) % Math.max(1, cells.length)];
    if (
      !cell ||
      !((cell.col === from.col && cell.row === from.row) || this.findPath(from, cell).length)
    )
      return null;
    const point = new THREE.Vector3(xOf(cell.col), 0.055, zOf(cell.row));
    return { cell, point, face: Math.atan2(-1.1 - point.x, -6.51 - point.z), sit: false };
  }
  private routeWorker(actor: WorkerVisual, simulationSpeed = 1) {
    if (!this.snapshot) return;
    const state = this.snapshot.state,
      data = actor.data,
      seed = actor.seed;
    const routine = Math.floor((state.minute + (seed % 31)) / 27) % 5;
    actor.routineBucket = routine;
    const story = this.storyForWorker(data.id);
    if (story && this.routeStory(actor, story)) return;
    actor.story = null;
    let activity = 'Thinking',
      target: StudioFurniture | undefined,
      atBoard = false;
    const project = data.projectId ? this.liveProjectsById.get(data.projectId) : undefined;
    const stage = project?.production?.stages.find(
      (stage) => stage.status === 'working' || stage.status === 'approval',
    );
    const session = this.activeSession(data.id),
      restoreSession = !!session && actor.activity === 'Arriving';
    actor.session = session;
    actor.working = false;
    actor.holding = false;
    if (session?.kind === 'training') {
      target = data.deskId ? this.furnitureById.get(data.deskId) : undefined;
      activity = `Practicing ${session.skill ?? 'skills'}`;
    } else if (session?.kind === 'mediation') {
      target = this.furnitureByKind.get('meeting');
      activity = 'Team conversation';
    } else if (session?.kind === 'project-review') {
      target = this.furnitureByKind.get('meeting');
      atBoard = !target;
      const reviewing = (
        session.projectId
          ? (this.liveProjectsById.get(session.projectId) ??
            state.projects.find((project) => project.id === session.projectId))
          : undefined
      )?.production?.stages.find((stage) => stage.id === session.stageId);
      activity = `Reviewing ${reviewing?.title.toLowerCase() ?? 'commission'}`;
      actor.holding = true;
    } else if (session?.kind === 'client-care') {
      target = this.furnitureByKind.get('coffee') ?? this.furnitureByKind.get('lounge');
      activity = `Calling ${session.client ?? 'a client'}`;
    } else if (data.onBreak) {
      target = this.furnitureByKind.get('lounge') ?? this.furnitureByKind.get('coffee');
      activity = 'Taking a break';
    } else if (project && !this.workAvailable(project)) {
      atBoard = true;
      actor.holding = true;
      activity =
        project.production?.change?.status === 'pending'
          ? 'Waiting for scope decision'
          : stage?.status === 'approval'
            ? `${stage.title} ready for review`
            : 'Ready to deliver';
    } else if (project && data.deskId) {
      target = this.furnitureById.get(data.deskId);
      actor.working = true;
      activity = stage
        ? `${stage.skill[0].toUpperCase() + stage.skill.slice(1)} · ${stage.title}`
        : 'Working';
    } else if (routine === 0) {
      target = this.furnitureByKind.get('coffee');
      activity = 'Coffee break';
    } else if (routine === 1) {
      target = this.furnitureByKind.get('meeting');
      activity = 'Sketching ideas';
    } else {
      target =
        (data.deskId ? this.furnitureById.get(data.deskId) : undefined) ??
        this.furnitureByKind.get('lounge');
      activity = 'Planning';
    }
    const destination = `${target?.id ?? (atBoard ? 'production-board' : 'idle')}:${session?.id ?? activity}`;
    if (actor.destination === destination) return;
    let start = this.cellAt(actor.root.position);
    const exit: THREE.Vector3[] = [];
    if (!this.free(start)) {
      // A worker seated inside their own desk footprint first retraces to its open front aisle.
      const previous = this.furnitureById.get(actor.destination.split(':')[0]);
      const access = previous ? this.furnitureAccess(previous, this.nearestFree(start)) : null;
      const free = access?.cell ?? this.nearestFree(start);
      exit.push(new THREE.Vector3(xOf(free.col), 0.055, zOf(free.row)));
      start = free;
    }
    actor.sitting = false;
    actor.activity = activity;
    actor.destination = destination;
    let access = atBoard
      ? this.pinboardAccess(actor, start, session)
      : target
        ? this.furnitureAccess(target, start)
        : null;
    if (target && (session?.kind === 'mediation' || session?.kind === 'project-review')) {
      const slots = this.mediationSlots(session, target),
        index = session.workerIds.indexOf(data.id),
        cell = slots[index];
      if (cell) {
        const other = slots.length > 1 ? slots[(index + 1) % slots.length] : null,
          point = new THREE.Vector3(xOf(cell.col), 0.055, zOf(cell.row));
        const center = this.furniture.get(target.id)!.root.position;
        access = {
          cell,
          point,
          face: Math.atan2(
            (other ? xOf(other.col) : center.x) - point.x,
            (other ? zOf(other.row) : center.z) - point.z,
          ),
          sit: false,
        };
      }
    }
    if (access) {
      const cells = this.findPath(start, access.cell);
      actor.path = [...exit, ...cells.map((c) => new THREE.Vector3(xOf(c.col), 0.055, zOf(c.row)))];
      if (!actor.path.length || actor.path[actor.path.length - 1].distanceTo(access.point) > 0.08)
        actor.path.push(access.point);
      actor.targetYaw = access.face;
      actor.arrivalYaw = access.face;
      actor.sitting = access.sit;
      actor.wait = 16 + (seed % 12);
      if (session) {
        const remaining =
          (session.ends - ((state.day - 1) * 480 + state.minute)) / (4 * simulationSpeed);
        actor.sessionArrivalBy =
          this.time + Math.max(0.01, Math.min(1.2 / simulationSpeed, remaining * 0.22));
        actor.sessionRouteSpeed = simulationSpeed;
        // A restored save represents a meeting already in progress, not workers entering the office again.
        if (restoreSession) {
          actor.root.position.copy(access.point);
          actor.root.rotation.y = access.face;
          actor.path = [];
        }
      }
      return;
    }
    const possible: Cell[] = [];
    for (let row = 0; row < this.snapshot.rows; row++)
      for (let col = 0; col < this.snapshot.cols; col++)
        if (this.free({ col, row })) possible.push({ col, row });
    const targetCell =
      possible[(seed + Math.floor(state.minute / 30)) % Math.max(1, possible.length)] ?? start;
    actor.path = [
      ...exit,
      ...this.findPath(start, targetCell).map(
        (c) => new THREE.Vector3(xOf(c.col), 0.055, zOf(c.row)),
      ),
    ];
    actor.wait = 20;
    actor.arrivalYaw = ((seed % 6) * Math.PI) / 3;
    actor.targetYaw = actor.arrivalYaw;
  }
  update(dt: number, time: number, simulationSpeed = 1) {
    if (this.disposed) return;
    this.time = time;
    dt = clamp(dt, 0, 0.1);
    simulationSpeed = clamp(simulationSpeed, 1, 4);
    this.updateAtmosphere(time);
    if (this.cameraTarget) {
      const amount = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 4.2),
        target = this.cameraTarget;
      this.focus.lerp(target.focus, amount);
      this.angle += (target.angle - this.angle) * amount;
      this.elevation += (target.elevation - this.elevation) * amount;
      this.cameraZoom += (target.zoom - this.cameraZoom) * amount;
      this.storyFraming += ((this.focusedStory ? 1 : 0) - this.storyFraming) * amount;
      this.updateCamera();
      if (
        !this.focusedStory &&
        this.focus.distanceTo(target.focus) < 0.003 &&
        Math.abs(this.cameraZoom - target.zoom) < 0.003 &&
        this.storyFraming < 0.003
      ) {
        this.cameraTarget = null;
        this.storyFraming = 0;
        this.updateCamera();
      }
    }
    const state = this.snapshot?.state;
    let dynamicChanged = this.routingDirty;
    if (state) {
      const now = (state.day - 1) * 480 + state.minute;
      const moments = state.stories?.moments;
      const momentCount = moments?.length ?? 0;
      const momentId = moments?.[0]?.id ?? '';
      if (
        momentCount !== this.lastMomentCount ||
        momentId !== this.lastMomentId ||
        now >= this.nextStoryEventAt
      ) {
        this.syncStories();
        dynamicChanged = true;
      }
      if (this.rebuildActiveSessions()) dynamicChanged = true;
      if (this.liveProjectsById.size) {
        const projSig = this.computeLiveProjectSignature();
        if (projSig !== this.liveProjectSignature) {
          this.liveProjectSignature = projSig;
          dynamicChanged = true;
        }
      }
      if (dynamicChanged) {
        this.rebuildWorkingDesks();
        this.routingDirty = false;
      }
    }
    const animateActor = (actor: WorkerVisual) => {
      actor.wait -= dt;
      if (actor === this.visitor) {
        if (dynamicChanged && actor.story)
          this.routeStory(actor, actor.story, actor.story.workerIds.length);
      } else if (state) {
        const routine = Math.floor((state.minute + (actor.seed % 31)) / 27) % 5;
        if (dynamicChanged || routine !== actor.routineBucket)
          this.routeWorker(actor, simulationSpeed);
      }
      const walking = actor.path.length > 0;
      if (walking) {
        let step = (actor.data.onBreak ? 0.92 : 1.16) * dt;
        if (actor.session) {
          if (actor.sessionRouteSpeed !== simulationSpeed) {
            actor.sessionArrivalBy =
              time +
              (Math.max(0, actor.sessionArrivalBy - time) * actor.sessionRouteSpeed) /
                simulationSpeed;
            actor.sessionRouteSpeed = simulationSpeed;
          }
          let distance = 0,
            previous = actor.root.position;
          for (const point of actor.path) {
            distance += previous.distanceTo(point);
            previous = point;
          }
          const now = this.snapshot
            ? (this.snapshot.state.day - 1) * 480 + this.snapshot.state.minute
            : actor.session.starts;
          const remaining = (actor.session.ends - now) / (4 * simulationSpeed);
          const budget = Math.min(actor.sessionArrivalBy - time, remaining * 0.22);
          step = Math.max(step, budget <= dt ? distance + 0.001 : (distance * dt) / budget);
        }
        if (actor.story) {
          let distance = 0,
            previous = actor.root.position;
          for (const point of actor.path) {
            distance += previous.distanceTo(point);
            previous = point;
          }
          const budget = actor.storyArrivalBy - time;
          step = Math.max(step, budget <= dt ? distance + 0.001 : (distance * dt) / budget);
        }
        // Carry unused movement through corners; otherwise high speed spends a frame on every waypoint.
        while (step > 0 && actor.path.length) {
          const next = actor.path[0],
            direction = next.clone().sub(actor.root.position);
          direction.y = 0;
          const distance = direction.length();
          if (distance <= step) {
            actor.root.position.copy(next);
            actor.path.shift();
            step -= distance;
          } else {
            direction.multiplyScalar(step / distance);
            actor.root.position.add(direction);
            actor.targetYaw = Math.atan2(direction.x, direction.z);
            step = 0;
          }
        }
      }
      if (!actor.path.length) actor.targetYaw = actor.arrivalYaw;
      const yawDiff = Math.atan2(
        Math.sin(actor.targetYaw - actor.root.rotation.y),
        Math.cos(actor.targetYaw - actor.root.rotation.y),
      );
      actor.root.rotation.y += yawDiff * Math.min(1, dt * 12);
      const phase = time * 7 + actor.phase,
        work = !walking && actor.working;
      const seated = !walking && actor.sitting;
      const mentoring =
        !walking && actor.story?.kind === 'mentorship' && actor.story.status === 'waiting';
      const training = (!walking && actor.session?.kind === 'training') || mentoring,
        conversation =
          !walking &&
          (!!actor.story ||
            actor.session?.kind === 'mediation' ||
            actor.session?.kind === 'project-review'),
        calling = !walking && actor.session?.kind === 'client-care';
      actor.body.position.y = seated
        ? -0.16
        : walking
          ? Math.abs(Math.sin(phase)) * 0.035
          : this.reducedMotion
            ? 0
            : Math.sin(time * 1.8 + actor.phase) * 0.015;
      actor.body.rotation.x = training
        ? -0.09
        : work
          ? -0.065
          : actor.data.fatigue > 78
            ? -0.085
            : 0;
      actor.leftLeg.rotation.x = seated ? -1.28 : walking ? Math.sin(phase) * 0.5 : 0;
      actor.rightLeg.rotation.x = seated ? -1.28 : walking ? -Math.sin(phase) * 0.5 : 0;
      actor.leftArm.rotation.x =
        training || actor.holding
          ? -1.2
          : conversation
            ? -0.6 + Math.sin(time * 2.1 + actor.phase) * 0.25
            : work
              ? -1.32 + Math.sin(time * 12 + actor.phase) * 0.07
              : walking
                ? -Math.sin(phase) * 0.42
                : 0;
      actor.rightArm.rotation.x = calling
        ? -2.55
        : training
          ? -1.2
          : conversation
            ? -0.45 + Math.sin(time * 2.1 + actor.phase + 2) * 0.25
            : work
              ? -1.35 + Math.sin(time * 12 + actor.phase + 1) * 0.07
              : walking
                ? Math.sin(phase) * 0.42
                : actor.activity.includes('Coffee')
                  ? -1.0 + Math.sin(time * 1.7) * 0.2
                  : 0;
      actor.head.rotation.y =
        walking || this.reducedMotion ? 0 : Math.sin(time * 0.7 + actor.phase) * 0.1;
      actor.head.rotation.x = training
        ? 0.14
        : conversation && !this.reducedMotion
          ? Math.sin(time * 2 + actor.phase) * 0.035
          : 0;
      actor.book.visible = training;
      actor.portfolio.visible = actor.holding;
      actor.phone.visible = calling;
      actor.cup.visible = !walking && actor.activity.includes('Coffee');
    };
    for (const actor of this.workers.values()) animateActor(actor);
    if (this.visitor) animateActor(this.visitor);
    const deskActiveColor = this.atmosphere.period === 'evening' ? '#edcf9d' : '#a0d4c5';
    for (const visual of this.screenFurniture) {
      const isServer = visual.data.kind === 'server';
      const working = !isServer && this.workingDeskIds.has(visual.data.id);
      for (let i = 0; i < visual.screens.length; i++) {
        const screen = visual.screens[i];
        screen.material = this.material(
          isServer
            ? this.reducedMotion || Math.sin(time * 3 + i * 2) > 0.25
              ? '#c9ed8b'
              : '#729996'
            : working
              ? deskActiveColor
              : '#688e92',
          true,
        );
      }
    }
    const leafBase = -(this.averageMorale < 30 ? 0.21 : 0) + (this.plantCount > 3 ? 0.04 : 0);
    for (const visual of this.leafFurniture) {
      for (let i = 0; i < visual.leaves.length; i++)
        visual.leaves[i].rotation.z =
          (this.reducedMotion ? 0 : Math.sin(time * 1.1 + i) * 0.038) + leafBase;
    }
    if (this.selection.visible)
      this.selection.position.y = 0.05 + (this.reducedMotion ? 0 : Math.sin(time * 3) * 0.015);
  }
  render() {
    if (!this.disposed) this.renderer.render(this.scene, this.camera);
  }
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    if (this.focusedStory && this.cameraTarget)
      this.cameraTarget.zoom = this.width < this.height ? 2.7 : 2.1;
    this.renderer.setSize(this.width, this.height, false);
    this.updateCamera();
  }
  private updateCamera() {
    const aspect = this.width / this.height;
    const full = this.snapshot?.state.expansion === 2;
    const middle = this.snapshot?.state.expansion === 1;
    const halfHeight =
      Math.max(full ? 10.8 : middle ? 9.4 : 8.4, (full ? 11.8 : middle ? 10.1 : 8.6) / aspect) /
      this.cameraZoom;
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    const radius = 31;
    this.camera.position.set(
      this.focus.x + Math.sin(this.angle) * radius,
      this.focus.y + radius * this.elevation,
      this.focus.z + Math.cos(this.angle) * radius,
    );
    // Shift the *frustum*, not the characters: dialogue occupies the lower/left edge without changing their world positions.
    if (this.storyFraming > 0.001)
      this.camera.setViewOffset(
        this.width,
        this.height,
        -this.width * (this.width > this.height ? 0.18 : 0) * this.storyFraming,
        this.height * (this.width > this.height ? 0.09 : 0.25) * this.storyFraming,
        this.width,
        this.height,
      );
    else this.camera.clearViewOffset();
    this.camera.lookAt(this.focus);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
  rotate(delta: number) {
    if (this.focusedStory) return;
    this.cameraTarget = null;
    this.angle = clamp(this.angle + delta, 0.12, 1.44);
    this.updateCamera();
  }
  zoom(delta: number) {
    if (this.focusedStory) return;
    this.cameraTarget = null;
    this.cameraZoom = clamp(this.cameraZoom + delta, 0.7, 2.3);
    this.updateCamera();
  }
  pan(dx: number, dz: number) {
    if (this.focusedStory) return;
    this.cameraTarget = null;
    this.focus.x = clamp(this.focus.x + dx, -5, 5);
    this.focus.z = clamp(this.focus.z + dz, -4, 4);
    this.updateCamera();
  }
  resetCamera() {
    if (this.focusedStory) this.focusStory(null);
    this.cameraTarget = null;
    this.storyFraming = 0;
    this.angle = 0.77;
    this.elevation = 1.02;
    this.cameraZoom = 1;
    this.focus.set(
      xOf(((this.snapshot?.cols ?? 6) - 1) / 2) + 0.2,
      0.5,
      zOf(((this.snapshot?.rows ?? 5) - 1) / 2) + 0.4,
    );
    this.updateCamera();
  }
  project(col: number, row: number, height = 0) {
    return this.projectWorld(xOf(col), height, zOf(row));
  }
  private projectWorld(x: number, y: number, z: number) {
    this.projection.set(x, y, z).project(this.camera);
    return {
      x: (this.projection.x * 0.5 + 0.5) * this.width,
      y: (-0.5 * this.projection.y + 0.5) * this.height,
    };
  }
  getWorkers(): StudioWorkerLabel[] {
    return [...this.workers.values()].map((actor) => {
      const p = this.projectWorld(
        actor.root.position.x,
        actor.root.position.y + 1.8,
        actor.root.position.z,
      );
      const project = actor.data.projectId
        ? (this.liveProjectsById.get(actor.data.projectId) ??
          this.snapshot?.state.projects.find((p) => p.id === actor.data.projectId))
        : undefined;
      const session = actor.session,
        now = this.snapshot ? (this.snapshot.state.day - 1) * 480 + this.snapshot.state.minute : 0;
      const stage = project?.production?.stages.find(
        (stage) => stage.status === 'working' || stage.status === 'approval',
      );
      const progress = session
        ? clamp((now - session.starts) / Math.max(1, session.ends - session.starts), 0, 1)
        : stage
          ? clamp(stage.workDone / Math.max(1, stage.workTotal), 0, 1)
          : project
            ? clamp(project.workDone / Math.max(1, project.workTotal), 0, 1)
            : 0;
      return {
        id: actor.data.id,
        ...p,
        activity: actor.path.length ? `Walking · ${actor.activity.toLowerCase()}` : actor.activity,
        progress,
      };
    });
  }
  pick(clientX: number, clientY: number): StudioPick | null {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.raycaster.setFromCamera(
      new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      ),
      this.camera,
    );
    if (!this.raycaster.ray.intersectPlane(this.rayPlane, this.rayHit)) return null;
    const cell = this.cellAt(this.rayHit);
    const inBounds = cell.col >= 0 && cell.row >= 0 && cell.col < 10 && cell.row < 8;
    const result: StudioPick = { ...cell };
    if (!this.buildMode) {
      this.world.updateMatrixWorld(true);
      const targets = [...this.workers.values()]
        .map((a) => a.root)
        .concat([...this.furniture.values()].map((f) => f.root));
      const hits = this.raycaster.intersectObjects(targets, true);
      for (const hit of hits) {
        let object: THREE.Object3D | null = hit.object;
        while (object) {
          if (object.userData.workerId) {
            const actor = this.workers.get(object.userData.workerId);
            return {
              ...(actor ? this.cellAt(actor.root.position) : cell),
              workerId: object.userData.workerId,
            };
          }
          if (object.userData.furnitureId) {
            const item = this.furniture.get(object.userData.furnitureId)?.data;
            return {
              ...(item ? { col: item.col, row: item.row } : cell),
              furnitureId: object.userData.furnitureId,
            };
          }
          object = object.parent;
        }
      }
    } else {
      result.furnitureId = this.snapshot?.state.furniture.find((item) => {
        const [bw, bh] = SIZES[item.kind],
          w = item.rotation ? bh : bw,
          h = item.rotation ? bw : bh;
        return (
          cell.col >= item.col &&
          cell.col < item.col + w &&
          cell.row >= item.row &&
          cell.row < item.row + h
        );
      })?.id;
    }
    return inBounds ? result : null;
  }
  setBuildMode(value: boolean) {
    this.buildMode = value;
    this.grid.visible = value;
    if (!value) this.clearGhost();
  }
  setSelection(id: string | null) {
    this.selected = id;
    this.updateSelection();
  }
  private updateSelection() {
    const visual = this.selected ? this.furniture.get(this.selected) : null;
    this.selection.visible = !!visual;
    if (!visual) return;
    const [bw, bh] = SIZES[visual.data.kind],
      w = (visual.data.rotation ? bh : bw) * CELL,
      h = (visual.data.rotation ? bw : bh) * CELL;
    this.selection.position.set(visual.root.position.x, 0.05, visual.root.position.z);
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 ? -1 : 1,
        sz = i < 2 ? -1 : 1;
      this.selectionCorners[i * 2].position.set(sx * (w / 2 - 0.25), 0.025, sz * (h / 2 - 0.04));
      this.selectionCorners[i * 2].rotation.y = 0;
      this.selectionCorners[i * 2 + 1].position.set(
        sx * (w / 2 - 0.04),
        0.025,
        sz * (h / 2 - 0.25),
      );
      this.selectionCorners[i * 2 + 1].rotation.y = Math.PI / 2;
    }
  }
  setGhost(kind: StudioFurnitureKind, col: number, row: number, rotation: 0 | 1, valid: boolean) {
    if (!this.ghost || this.ghostKind !== kind) {
      this.clearGhost();
      this.ghost = this.model(kind).root;
      this.ghostKind = kind;
      this.ghost.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.material = this.ghostMaterial;
          object.castShadow = false;
          object.receiveShadow = false;
          object.renderOrder = 4;
        }
      });
      this.world.add(this.ghost);
    }
    const [bw, bh] = SIZES[kind],
      w = rotation ? bh : bw,
      h = rotation ? bw : bh;
    this.ghost.position.set(xOf(col + (w - 1) / 2), 0.075, zOf(row + (h - 1) / 2));
    this.ghost.rotation.y = rotation ? Math.PI / 2 : 0;
    this.ghostMaterial.color.set(valid ? '#e2f782' : '#ed9378');
  }
  clearGhost() {
    if (this.ghost) this.world.remove(this.ghost);
    this.ghost = null;
    this.ghostKind = null;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clearProductionCards();
    this.clearOwnedText(this.memoryDisplay);
    this.motionQuery?.removeEventListener('change', this.motionChanged);
    this.canvas.removeEventListener('webglcontextlost', this.contextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.contextRestored);
    const geometries = new Set<THREE.BufferGeometry>(),
      materials = new Set<THREE.Material>();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        geometries.add(object.geometry);
        for (const m of Array.isArray(object.material) ? object.material : [object.material])
          materials.add(m);
      }
    });
    for (const g of [this.boxGeo, this.cylinderGeo, this.sphereGeo, this.coneGeo])
      geometries.add(g);
    for (const mat of this.materials.values()) materials.add(mat);
    materials.add(this.ghostMaterial);
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.renderer.dispose();
    this.furniture.clear();
    this.furnitureById.clear();
    this.furnitureByKind.clear();
    this.screenFurniture.length = 0;
    this.leafFurniture.length = 0;
    this.liveProjectsById.clear();
    this.activeSessionByWorker.clear();
    this.storyByWorker.clear();
    this.workingDeskIds.clear();
    this.workers.clear();
    this.scene.clear();
  }
}
