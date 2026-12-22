import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SoftwareRenderer } from './software-renderer.ts';
import { createFloorProps, type FloorVisualState } from './floor-props.ts';
import type { FloorEngine } from './floor-engine.ts';
import { createNeighborhood } from './neighborhood.ts';
import { CAST, STORIES } from './shared-moments.ts';
import type { HomePose } from './home-scenes.ts';
import type { Person } from './personal-life.ts';
import type { Department } from './office-contract.ts';

export type Station = { id: string; name: string; x: number; z: number; color: string; hint: string };
export const STATIONS: Station[] = [
  { id: 'desk', name: 'Your desk', x: -4.8, z: 1.55, color: '#ee744b', hint: 'Inbox & reports' },
  { id: 'coffee', name: 'Coffee bar', x: -8.25, z: 5.55, color: '#c49568', hint: 'A fresh start' },
  { id: 'water', name: 'Water cooler', x: -10.1, z: 2.8, color: '#75b7c1', hint: 'Stay hydrated' },
  { id: 'printer', name: 'Print station', x: 8.6, z: 1.05, color: '#adb9c7', hint: 'Make it work' },
  { id: 'meeting', name: 'Meeting room', x: 6.1, z: -1.45, color: '#76957a', hint: 'Make your point' },
  { id: 'lounge', name: 'The lounge', x: 5.7, z: 4.2, color: '#d7a45f', hint: 'Lunch & conversation' },
  { id: 'archive', name: 'The archive', x: 0.6, z: -6.35, color: '#c5a697', hint: 'Everything in its place' },
  { id: 'boss', name: 'Manager', x: -8.8, z: -5.15, color: '#c6b666', hint: 'A little direction' },
  { id: 'exit', name: 'Head home', x: 0, z: 7.7, color: '#91b4a0', hint: 'Call it a day' },
];

export type CameraMode = 'overhead' | 'follow';
export type { Department };
export type PlayerActivity = 'idle' | 'typing' | 'coffee' | 'carry' | 'rest' | 'repair' | HomePose;
export type RoomStyle = { layout: 'classic' | 'window' | 'social'; palette: 'sage' | 'clay' | 'ink'; desk: 'minimal' | 'creative' | 'focused' };
export type CoworkerRoutine = { id: string; station: string; activity: string; mood: string | number };
/** Presentation only. The simulation owns encounter timing, discoveries and consequences. */
export type OverheardScene = { id: string; station: string; participants: string[] };
const STUDIO_ELEVATOR: Station = { id: 'department-exit', name: 'Elevator', x: 10.65, z: 3.15, color: '#91b4a0', hint: 'Studio, operations & rooftop' };
const DEPARTMENT_STATIONS: Record<'operations' | 'terrace', Station[]> = {
  operations: [
    { id: 'ops-dispatch', name: 'Dispatch desk', x: -4.2, z: .95, color: '#ca9764', hint: 'Deliveries & incidents' },
    { id: 'ops-review', name: 'Project wall', x: 4.4, z: -3.6, color: '#82a7ad', hint: 'Review the pipeline' },
    { id: 'ops-coffee', name: 'Operations coffee', x: 6, z: 3.15, color: '#b49a74', hint: 'Catch your breath' },
    { id: 'department-exit', name: 'Elevator · studio', x: 0, z: 5.05, color: '#91b4a0', hint: 'Return to your floor' },
  ],
  terrace: [
    { id: 'terrace-bench', name: 'City-view bench', x: -.8, z: -3.7, color: '#dbb774', hint: 'A moment outside' },
    { id: 'terrace-garden', name: 'Rooftop garden', x: -6.35, z: .3, color: '#83a483', hint: 'Room to breathe' },
    { id: 'terrace-coffee', name: 'Rooftop table', x: 3.88, z: 2.3, color: '#c99069', hint: 'Coffee with a view' },
    { id: 'department-exit', name: 'Elevator · studio', x: 0, z: 5.05, color: '#91b4a0', hint: 'Return to your floor' },
  ],
};
type HomePart = { group: THREE.Group; blocks: Rect[]; pivotX: number; pivotZ: number };
type Rect = { x: number; z: number; w: number; d: number };
type Character = { root: THREE.Group; leftLeg: THREE.Group; rightLeg: THREE.Group; leftKnee: THREE.Group; rightKnee: THREE.Group; leftArm: THREE.Group; rightArm: THREE.Group; body: THREE.Group; shirt: THREE.MeshStandardMaterial; phase: number; seated?: boolean };
type NPC = Character & { id: string; origin: THREE.Vector3; route?: THREE.Vector3[]; routeIndex: number; speed: number; routine?: CoworkerRoutine; routineSignature?: string; moodMarker?: THREE.Mesh; speechMarker?: THREE.Group; overheard?: boolean; mug?: THREE.Group; folder?: THREE.Group; arrivalYaw?: number; seatedAtOrigin: boolean };

const PALETTE = {
  oak: '#cba47c', oakLight: '#d8b58c', oakDark: '#b08661', forest: '#32594e', teal: '#547b70',
  ink: '#263c36', cream: '#f4eee2', paper: '#fffcf2', orange: '#e6764e', gold: '#ddb65e',
  steel: '#899b98', mint: '#adc6b8', wall: '#e7e5d9', dark: '#26332f', blue: '#8caeba',
};

/** A complete procedural cutaway world. World X/Z are used by manualMove; use
 * screenMovement() to convert keyboard/joystick screen directions into those axes. */
export class OfficeWorld {
  public renderer: THREE.WebGLRenderer | SoftwareRenderer;
  private scene = new THREE.Scene();
  private overheadCamera = new THREE.OrthographicCamera(-18, 18, 13, -13, 0.1, 150);
  private softwareFollowCamera = new THREE.OrthographicCamera(-8, 8, 5.4, -5.4, .1, 150);
  private followCamera = new THREE.PerspectiveCamera(48, 1, .15, 150);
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
  private isNeighborhood=false;
  private neighborhoodData=createNeighborhood();
  private eveningActors=new Map<string,Character>();
  private cityResidents:Character[]=[];
  private eveningCastSignature='';
  private mementoGroup=new THREE.Group();
  private mementoSignature='';
  private personalHome=new THREE.Group();
  private shelfObjects=new Map<Person,THREE.Group>();
  private shelfStations:Station[]=[];
  private visit:{person:Person;station:'coffee'|'lounge';talking:boolean}|null=null;
  private rememberedCamera:{mode:CameraMode;yaw:number;zoom:number}|null=null;
  private personalHomeSignature='';
  private homeTools=new Map<HomePose,THREE.Group>();
  private homeFog=new THREE.Fog('#d9cbb8',36,86);
  private neighborhoodFog=new THREE.Fog('#5d717c',38,88);
  private fogMode:'office'|'home'|'neighborhood'='office';
  private growing=new THREE.Group();private growth=-2;
  private cat:THREE.Group|null=null;
  private catTail:THREE.Mesh|null=null;
  private catBond=0;
  private floorProps=createFloorProps();
  private floorVisual:FloorVisualState={incident:null,carrying:false,completed:0,tier:0,upgrades:[],active:false};
  private coworkerDeskTells = new Map<string, { screenDim: THREE.Mesh; note: THREE.Mesh; pick: THREE.Mesh; standX: number; standZ: number }>();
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
  private cameraFocusScratch = new THREE.Vector3();
  private lastTimeMinute = NaN;
  private lastTimeHome = false;
  private lastTimeNeighborhood = false;
  private lastCamValid = false;
  private lastCamMode: CameraMode = 'overhead';
  private lastCamWidth = 0;
  private lastCamHeight = 0;
  private lastCamZoom = 0;
  private lastCamYaw = 0;
  private lastCamTargetX = 0;
  private lastCamTargetY = 0;
  private lastCamTargetZ = 0;
  private lastCamHome = false;
  private lastCamNeighborhood = false;
  private lastCamDepartment: Department = 'studio';
  private floorVisualSignature = '';
  private hoverStation = '';
  private disposed = false;
  private playerMoving = false;
  private time = 540;
  private clockHands: THREE.Group[] = [];
  private width = 1;
  private height = 1;
  private pointerMove = (e: PointerEvent) => { this.hoverStation = this.pick(e.clientX, e.clientY)?.station?.id ?? ''; };
  private pointerLeave = () => { this.hoverStation = ''; };

  private canvas: HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // A null WebGL context is common in cloud browsers. Probe first so Three does not
    // emit an initialization error, and keep the original canvas and its input events.
    const attributes: WebGLContextAttributes = { antialias: true, alpha: false, powerPreference: 'high-performance' };
    let gl: WebGL2RenderingContext | null = null;
    try { gl = canvas.getContext('webgl2', attributes); } catch { /* Software rendering remains available. */ }
    if (gl) {
      try { this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: false, powerPreference: 'high-performance' }); }
      catch { this.renderer = new SoftwareRenderer(canvas); }
    } else this.renderer = new SoftwareRenderer(canvas);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (!(this.renderer instanceof SoftwareRenderer)) {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.scene.background = new THREE.Color('#e7e6da');
    this.scene.fog = new THREE.Fog('#e7e6da', 58, 112);
    if (this.renderer instanceof THREE.WebGLRenderer) {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      const isSoftwareGl = /swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr);
      if (!isSoftwareGl) {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const roomEnv = new RoomEnvironment();
        this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
        this.scene.environmentIntensity = 0.36;
        roomEnv.dispose();
        pmrem.dispose();
      }
    }
    this.ambient = new THREE.HemisphereLight('#fff7e7', '#738d82', 2.5);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight('#fff0ca', 3.35);
    this.sun.position.set(2, 19, -11);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -22; this.sun.shadow.camera.right = 22;
    this.sun.shadow.camera.top = 18; this.sun.shadow.camera.bottom = -18;
    this.sun.shadow.camera.near = 0.5; this.sun.shadow.camera.far = 60;
    this.sun.shadow.normalBias = 0.045;
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.radius = 2.8;
    this.scene.add(this.sun);
    const fill = new THREE.DirectionalLight('#dce9ef', 1.12); fill.position.set(-12, 9, 13); this.scene.add(fill);
    const rim = new THREE.DirectionalLight('#ffecc4', 0.85); rim.position.set(14, 10, -14); this.scene.add(rim);
    this.scene.add(this.office, this.home, this.operations, this.terrace);
    this.buildOffice(); this.buildHome(); this.buildDepartments(); this.home.visible = false; this.operations.visible = false; this.terrace.visible = false;
    this.scene.add(this.neighborhoodData.group);this.neighborhoodData.group.visible=false;
    this.bake(this.neighborhoodData.group);
    for(const station of this.neighborhoodData.stations)this.makeStation(station,this.neighborhoodData.group);
    this.label(this.neighborhoodData.group,'AFTERGLOW',-6.1,3.65,-6.55,3.6,.42,'#f7dfad','#395256');
    this.label(this.neighborhoodData.group,'SECOND CHAPTER',4.65,3.3,-7.3,3.4,.34,'#f7dfad','#395256');
    const colors=['#cf7860','#608daa','#c6a44d','#9275a6'];
    for(const [i,id] of ['maya','theo','jules','leon'].entries()){const c=this.character(colors[i],['#d5a17b','#dca984','#966d50','#c49a79'][i],['#503c31','#3c3735','#4f3a29','#322b29'][i],i+1,true);c.root.visible=false;this.neighborhoodData.group.add(c.root);this.eveningActors.set(id,c);}
    const resident=this.character('#a1a98e','#b78965','#433b36',6,true);resident.root.position.set(0,.04,2);this.neighborhoodData.group.add(resident.root);this.cityResidents.push(resident);
    this.home.add(this.mementoGroup);
    this.office.add(this.decor, this.deskDecor); this.home.add(this.homeDecor, this.bedDecor, this.kitchenDecor);
    this.player = this.character('#e6764e', '#dba47f', '#493b32', 0);
    this.player.root.position.set(-3.4, 0.04, 3.5);
    this.scene.add(this.player.root);
    this.office.add(this.floorProps.group);this.player.root.add(this.floorProps.carried);
    this.mug(this.playerMug, 0, -.47, .045, PALETTE.orange);
    this.player.rightArm.add(this.playerMug); this.playerMug.visible = false;
    this.box(this.playerFolder, .08, -.32, .09, .42, .56, .07, PALETTE.gold);
    this.box(this.playerFolder, .08, -.29, .136, .34, .39, .016, PALETTE.paper, false);
    this.box(this.playerFolder, -.03, -.13, .149, .1, .035, .012, PALETTE.forest, false);
    this.player.leftArm.add(this.playerFolder); this.playerFolder.visible = false;
    this.createHomeTools();
    this.makeTargetMarker();
    this.obstacles = this.officeObstacles; this.rebuildGrid();
    canvas.addEventListener('pointermove', this.pointerMove, { passive: true });
    canvas.addEventListener('pointerleave', this.pointerLeave);
    this.resize(); this.setTime(540); this.applyHomeLayout(); this.setRoomStyle(this.roomStyle);
  }

  private markShadowsDirty() {
    if (!(this.renderer instanceof SoftwareRenderer) && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }
  private material(color: string, roughness = 0.8, metalness = 0) {
    const key = `${color}/${roughness}/${metalness}`;
    let mat = this.materials.get(key);
    if (!mat) { mat = new THREE.MeshStandardMaterial({ color, roughness, metalness }); this.materials.set(key, mat); }
    return mat;
  }
  private mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: string | THREE.Material, x: number, y: number, z: number, shadow = true) {
    const m = new THREE.Mesh(geometry, typeof color === 'string' ? this.material(color) : color);
    m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
  }
  private box(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, color: string | THREE.Material, shadow = true) {
    return this.mesh(parent, new THREE.BoxGeometry(w, h, d), color, x, y, z, shadow);
  }
  private cyl(parent: THREE.Object3D, x: number, y: number, z: number, rt: number, rb: number, h: number, color: string, segments = 12) {
    return this.mesh(parent, new THREE.CylinderGeometry(rt, rb, h, segments), color, x, y, z);
  }
  private sphere(parent: THREE.Object3D, x: number, y: number, z: number, r: number, color: string, scale?: number[]) {
    const m = this.mesh(parent, new THREE.SphereGeometry(r, 10, 8), color, x, y, z);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]); return m;
  }
  private rod(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, radius: number, color: string) {
    const delta = b.clone().sub(a), m = this.cyl(parent, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, radius, radius, delta.length(), color, 6);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()); return m;
  }
  private label(parent: THREE.Object3D, text: string, x: number, y: number, z: number, w: number, h: number, bg = PALETTE.forest, fg = PALETTE.cream, font = '700') {
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = Math.max(96, Math.round(1024 * h / w));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = canvas.height * 0.5; ctx.font = `${font} ${size}px Arial, sans-serif`;
    while (ctx.measureText(text).width > 920 && size > 12) { size -= 2; ctx.font = `${font} ${size}px Arial, sans-serif`; }
    ctx.fillText(text, 512, canvas.height / 2 + 2);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy()); this.textures.push(texture);
    const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 });
    const plane = this.mesh(parent, new THREE.PlaneGeometry(w, h), mat, x, y, z, false);
    plane.userData.keep = true; return plane;
  }
  private block(x: number, z: number, w: number, d: number) { this.obstacles.push({ x, z, w, d }); }

  private buildOffice() {
    const o = this.office; this.obstacles = this.officeObstacles;
    this.box(o, 0, -0.33, 0, 24.4, 0.65, 18.4, '#aaa58e');
    this.box(o, 0, -0.06, 0, 24, 0.14, 18, PALETTE.oak);
    // Narrow alternating planks keep a convincing wood scale without a texture download.
    const wood = [PALETTE.oak, PALETTE.oakLight, '#c6a27d', '#d2b089', '#bc9972'];
    for (let row = 0; row < 38; row++) {
      const z = -8.76 + row * 0.47;
      for (let col = 0; col < 6; col++) {
        let x = -10 + col * 4 + (row % 2 ? 2 : 0);
        let w = 3.97; if (x > 11) { x = 11; w = 1.97; } if (x > 12) continue;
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
    this.label(o, 'OFFICE HOURS', -7.9, 2.95, -8.86, 5.5, 0.75, PALETTE.wall, PALETTE.forest, '800');
    this.label(o, 'MAKE A LITTLE PROGRESS.', -7.9, 2.37, -8.85, 4.15, 0.32, PALETTE.wall, '#74867a');
    // City panorama through three tall windows.
    for (let i = 0; i < 3; i++) {
      const x = 1.3 + i * 4;
      this.box(o, x, 2.2, -8.84, 3.55, 2.52, 0.1, '#bcd6d6');
      for (let b = 0; b < 6; b++) {
        const bx = x - 1.5 + b * 0.53, height = 0.55 + ((b * 17 + i * 11) % 9) * 0.13;
        this.box(o, bx, 1.03 + height / 2, -8.76, 0.46, height, 0.04, ['#8ca8a9', '#9db9b7', '#87a19f'][(b + i) % 3], false);
        for (let r = 0; r < Math.floor(height / 0.3); r++) for (let c = 0; c < 2; c++) this.box(o, bx - 0.11 + c * 0.22, 1.2 + r * 0.29, -8.724, 0.075, 0.1, 0.025, '#dae3d6', false);
      }
      this.box(o, x, 2.2, -8.6, 0.075, 2.65, 0.12, PALETTE.cream);
      this.box(o, x, 2.38, -8.58, 3.68, 0.075, 0.14, PALETTE.cream);
      for (const dx of [-1.83, 1.83]) this.box(o, x + dx, 2.2, -8.65, 0.12, 2.7, 0.23, PALETTE.cream);
      for (const yy of [0.84, 3.56]) this.box(o, x, yy, -8.6, 3.8, 0.12, 0.3, PALETTE.cream);
      this.box(o, x, 0.87, -8.39, 3.95, 0.14, 0.65, PALETTE.oakLight);
      // Warm sunlit window patches cast across the oak floor.
      const patchMat = new THREE.MeshBasicMaterial({ color: '#fff1bc', transparent: true, opacity: 0.16, depthWrite: false });
      for (const px of [-0.92, 0.92]) {
        const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 3.6), patchMat);
        patch.rotation.x = -Math.PI / 2;
        patch.rotation.z = -0.08;
        patch.position.set(x + px, 0.045, -5.85);
        patch.renderOrder = 1;
        o.add(patch);
      }
    }
    // The CPU fallback paints the cutaway shell before the interior geometry.
    o.traverse(obj => { if (obj instanceof THREE.Mesh && obj.position.y > .22) obj.userData.softwareBackdrop = true; });
    // Core work zone, a cream carpet quiets the desk cluster.
    this.rug(o, -4.6, -1.5, 10.55, 8, '#a9b4a2', '#83927e');
    this.desk(o, -4.8, -0.5, true, 0);
    this.desk(o, -1.4, -0.5, false, 1);
    this.desk(o, -4.8, -4.25, false, 2);
    this.desk(o, -1.4, -4.25, false, 3);
    this.addCoworkerDeskTell(o, 'maya', -1.4, -0.5, -1.4, 1.35);
    this.addCoworkerDeskTell(o, 'theo', -4.8, -4.25, -4.8, -2.4);
    this.addCoworkerDeskTell(o, 'jules', -1.4, -4.25, -1.4, -2.4);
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
    this.plant(o, -11.1, -7.9, 0.05, 1.32, '#dfd4be'); this.block(-11.1, -7.9, 0.7, 0.7);
    this.plant(o, 11.1, -7.9, 0.05, 1.4, '#d7aa87'); this.block(11.1, -7.9, 0.8, 0.8);
    this.plant(o, 2.3, 1.9, 0.05, 1.15, PALETTE.forest); this.block(2.3, 1.9, 0.7, 0.7);
    this.plant(o, -11.1, 7.85, 0.05, 1.25, PALETTE.orange); this.block(-11.1, 7.85, 0.7, 0.7);
    // Front reception threshold and entry mat.
    this.rug(o, 0, 7.7, 3.25, 1.6, PALETTE.forest, '#769382');
    const welcome = this.label(o, 'SEE YOU TOMORROW', 0, 0.064, 7.7, 2.85, 0.56, PALETTE.forest, '#e6dfc5'); welcome.rotation.x = -Math.PI / 2;
    this.box(o, -2.05, 0.65, 8.64, 0.18, 1.3, 0.2, PALETTE.forest);
    this.box(o, 2.05, 0.65, 8.64, 0.18, 1.3, 0.2, PALETTE.forest);
    this.box(o, -7.1, 0.25, 8.98, 9.6, 0.5, 0.16, PALETTE.cream);
    this.box(o, 7.1, 0.25, 8.98, 9.6, 0.5, 0.16, PALETTE.cream);
    this.clock(o, -11.76, 3.05, -3.8, Math.PI / 2);
    this.poster(o, -11.76, 2.1, 0.2, Math.PI / 2, 'ONE THING', 'AT A TIME', PALETTE.orange);
    this.poster(o, -11.76, 2.1, 4.2, Math.PI / 2, 'TAKE A', 'BREATHER', PALETTE.forest);
    // Simple graphic circles on the office floor guide walking paths.
    for (let i = 0; i < 4; i++) this.cyl(o, -2.2 + i * 0.55, 0.052, 5.65, 0.055, 0.055, 0.01, '#8c9b81', 10);
    // The studio elevator sits on the open east edge, apart from the clock-out door.
    const elevator = new THREE.Group(); elevator.position.set(11.55, 0, 3.15); elevator.rotation.y = -Math.PI / 2; o.add(elevator);
    this.box(elevator, 0, 1.4, 0, 2.25, 2.8, .14, '#60786f');
    this.box(elevator, 0, 1.35, .085, 1.94, 2.5, .035, '#a4b3a9');
    this.box(elevator, 0, 1.35, .11, .035, 2.5, .025, '#697f75');
    this.label(elevator, 'ELEVATOR', 0, 2.65, .13, 1.65, .19, '#60786f');
    this.box(elevator, 1.23, 1.22, .09, .16, .36, .05, PALETTE.gold);
    this.sphere(elevator, 1.23, 1.29, .135, .033, PALETTE.cream);
    this.block(11.55, 3.15, .22, 2.25);
    this.bake(o);
    for (const station of STATIONS) this.makeStation(station);
    this.makeStation(STUDIO_ELEVATOR);
    this.addNPC(-1.4, 0.64, '#577fa0', '#b57958', '#2f302a', true, 0);
    this.addNPC(-4.8, -3.06, '#ddba66', '#efd0b1', '#744d33', true, 1);
    this.addNPC(-1.4, -3.06, '#ac7d85', '#b98365', '#34302d', true, 2);
    this.addNPC(-8.9, -7.35, '#536b65', '#dfb18d', '#63564c', true, 3);
    const walking = this.addNPC(3.3, 0.8, '#9ab2a1', '#6d4938', '#272923', false, 4);
    walking.route = [new THREE.Vector3(3.3, .04, .8), new THREE.Vector3(3.3, .04, 3.3), new THREE.Vector3(0.9, .04, 3.3), new THREE.Vector3(.9, .04, 0.8)];
    this.addNPC(8.3, 5.65, '#ce8761', '#d6a481', '#46342b', true, 5);
  }

  private rug(parent: THREE.Object3D, x: number, z: number, w: number, d: number, color: string, edge: string) {
    this.box(parent, x, 0.044, z, w, 0.032, d, edge, false);
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = color; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(255,250,235,0.09)' : 'rgba(40,55,45,0.06)';
      ctx.fillRect(0, y, 256, 3);
    }
    for (let xx = 0; xx < 256; xx += 16) {
      ctx.fillStyle = 'rgba(255,252,240,0.045)';
      ctx.fillRect(xx, 0, 4, 256);
    }
    ctx.strokeStyle = edge; ctx.globalAlpha = 0.25; ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0 });
    this.box(parent, x, 0.063, z, w - .13, 0.013, d - .13, mat, false);
    for (const s of [-1, 1]) this.box(parent, x + s * (w / 2 - .22), .074, z, .025, .01, d - .4, edge, false);
  }
  private desk(parent: THREE.Object3D, x: number, z: number, yours: boolean, seed: number) {
    this.box(parent, x, 1.04, z, 2.75, .16, 1.5, PALETTE.oakLight);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(parent, x + sx * 1.14, .5, z + sz * .56, .09, 1, .09, PALETTE.cream);
    this.box(parent, x + .95, .45, z - .04, .62, .85, 1.15, '#e3e0d4');
    for (let i = 0; i < 3; i++) { this.box(parent, x + .95, .24 + i * .26, z + .55, .56, .22, .028, '#d5d7c9'); this.box(parent, x + .95, .26 + i * .26, z + .576, .15, .025, .024, PALETTE.steel); }
    this.monitor(parent, x - .14, 1.13, z - .36, yours);
    this.box(parent, x - .2, 1.142, z + .29, .85, .055, .27, '#dce2d9');
    for (let k = 0; k < 9; k++) this.box(parent, x - .55 + k * .084, 1.176, z + .29, .052, .012, .2, '#9bac9f', false);
    this.sphere(parent, x + .42, 1.17, z + .3, .09, PALETTE.cream, [1, .35, 1.5]);
    this.mug(parent, x + .87, 1.135, z + .13, yours ? PALETTE.orange : '#6e9894');
    this.paper(parent, x - .95, 1.14, z + .15, -.1 + seed * .1);
    this.box(parent, x - .92, 1.178, z + .1, .033, .027, .38, PALETTE.orange);
    this.plant(parent, x + 1.04, z - .48, 1.13, .28, '#e5b786');
    if (yours) {
      this.box(parent, x - 1.08, 1.26, z - .39, .34, .27, .045, PALETTE.forest);
      this.box(parent, x - 1.08, 1.27, z - .36, .27, .2, .015, '#d8b48c');
      this.sphere(parent, x - 1.09, 1.29, z - .343, .052, '#5f8170');
    }
    this.chair(parent, x, z + 1.13, PALETTE.forest);
    this.block(x, z, 2.75, 1.5);
  }
  private monitor(parent: THREE.Object3D, x: number, y: number, z: number, yours = false) {
    this.box(parent, x, y + .025, z, .43, .055, .25, PALETTE.steel);
    this.box(parent, x, y + .26, z, .08, .48, .09, PALETTE.steel);
    this.box(parent, x, y + .57, z, 1.2, .72, .09, '#344740');
    this.box(parent, x, y + .59, z + .053, 1.09, .6, .015, yours ? '#b8d0bd' : '#93b5b2', false);
    this.box(parent, x - .41, y + .59, z + .067, .17, .55, .014, '#6f9482', false);
    for (let i = 0; i < 4; i++) this.box(parent, x + .05, y + .79 - i * .115, z + .07, .56 - i * .09, .034, .014, i === 0 ? '#f7efd6' : '#dce8d4', false);
    this.sphere(parent, x + .5, y + .245, z + .06, .017, '#e5ba67');
  }
  private chair(parent: THREE.Object3D, x: number, z: number, color: string, yaw = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; parent.add(g);
    this.cyl(g, 0, .32, 0, .055, .055, .51, PALETTE.steel, 8);
    this.box(g, 0, .62, 0, .73, .16, .68, color);
    this.box(g, 0, .97, .34, .72, .62, .12, color);
    for (const s of [-1, 1]) { this.box(g, s * .42, .77, 0, .07, .32, .08, PALETTE.steel); this.box(g, s * .42, .95, -.04, .08, .055, .39, PALETTE.dark); }
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; this.rod(g, new THREE.Vector3(0, .13, 0), new THREE.Vector3(Math.cos(a) * .42, .13, Math.sin(a) * .42), .028, PALETTE.steel); this.sphere(g, Math.cos(a) * .42, .1, Math.sin(a) * .42, .065, PALETTE.dark); }
  }
  private mug(parent: THREE.Object3D, x: number, y: number, z: number, color: string) {
    this.cyl(parent, x, y + .13, z, .105, .085, .25, color, 12);
    this.cyl(parent, x, y + .26, z, .085, .085, .01, '#694c32', 12);
    const handle = this.mesh(parent, new THREE.TorusGeometry(.065, .018, 5, 10), color, x + .105, y + .145, z); handle.rotation.y = Math.PI / 2;
  }
  private paper(parent: THREE.Object3D, x: number, y: number, z: number, yaw = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; parent.add(g);
    this.box(g, 0, 0, 0, .46, .018, .62, PALETTE.paper, false);
    for (let i = 0; i < 4; i++) this.box(g, -.035, .013, -.15 + .085 * i, .3 - (i % 2) * .07, .005, .013, '#9fae9c', false);
    this.box(g, -.1, .014, -.24, .17, .005, .04, '#dba95d', false);
  }
  private plant(parent: THREE.Object3D, x: number, z: number, y: number, size: number, potColor: string) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(size); parent.add(g);
    this.cyl(g, 0, .21, 0, .27, .2, .42, potColor, 10);
    this.cyl(g, 0, .423, 0, .235, .235, .014, '#514937', 10);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, height = .73 + (i % 3) * .2, dx = Math.cos(a) * .23, dz = Math.sin(a) * .23;
      this.rod(g, new THREE.Vector3(0, .4, 0), new THREE.Vector3(dx, height, dz), .018, '#68815a');
      const leaf = this.sphere(g, dx * 1.45, height, dz * 1.45, .22, ['#547b50', '#6b8d5c', '#86a16d'][i % 3], [.63, 1.15, .43]); leaf.rotation.z = -dx * 2; leaf.rotation.x = dz * 2;
    }
  }
  private shelf(parent: THREE.Object3D, x: number, z: number, w: number, h: number, books = true) {
    this.box(parent, x, h / 2, z, w, h, .6, '#e1d1b1');
    this.box(parent, x, h / 2, z + .315, w - .14, h - .15, .026, '#8c836c');
    for (let row = 0; row < 3; row++) {
      const y = .1 + row * h / 3;
      this.box(parent, x, y, z + .05, w, .09, .76, PALETTE.oakLight);
      if (books) for (let i = 0; i < Math.floor(w / .24) - 1; i++) {
        const bx = x - w / 2 + .24 + i * .24, bh = h / 3 - .15 - (i % 3) * .03;
        this.box(parent, bx, y + bh / 2 + .045, z + .32, .17, bh, .26, ['#6e8e82', '#c19a70', '#afb2a0', '#d7c9a8', '#a6735b'][(row * 2 + i) % 5]);
        this.box(parent, bx, y + bh * .7, z + .458, .1, .024, .006, '#ece4cd', false);
      }
    }
    this.box(parent, x, h, z, w + .06, .08, .77, PALETTE.oakLight);
  }
  private bossDesk(parent: THREE.Object3D) {
    this.rug(parent, -8.75, -6.45, 4.5, 3.6, '#7e9684', '#658474');
    this.box(parent, -8.75, 1.03, -6.23, 3.65, .19, 1.45, PALETTE.oakDark);
    for (const x of [-10.15, -7.35]) this.box(parent, x, .5, -6.23, .22, 1, 1.1, PALETTE.forest);
    this.monitor(parent, -9.25, 1.14, -6.4);
    this.paper(parent, -7.55, 1.15, -6.05, -.2);
    this.mug(parent, -8.02, 1.14, -6.51, PALETTE.cream);
    this.label(parent, 'MANAGER', -8.25, 1.31, -5.66, 1.03, .23, PALETTE.forest);
    this.chair(parent, -8.85, -7.25, PALETTE.forest, Math.PI);
    this.block(-8.75, -6.23, 3.65, 1.45);
  }
  private archive(parent: THREE.Object3D) {
    this.shelf(parent, -1.45, -7.89, 2.25, 1.93);
    this.shelf(parent, 1.1, -7.89, 2.25, 1.93);
    this.block(-.2, -7.89, 4.8, .83);
    this.label(parent, 'THE ARCHIVE', -.2, 2.19, -7.51, 2.15, .31, PALETTE.oakLight, PALETTE.forest);
    this.plant(parent, -2.1, -7.88, 1.98, .45, '#f0dec1');
    this.box(parent, 1.24, 2.06, -7.9, .8, .15, .4, PALETTE.orange);
  }
  private meeting(parent: THREE.Object3D) {
    this.rug(parent, 6.4, -4.55, 8, 6.75, '#b6c5b6', '#8ca99c');
    this.box(parent, 6.4, 1.03, -4.25, 4.7, .18, 2.45, PALETTE.oakLight);
    this.box(parent, 5.1, .5, -4.25, .2, 1, 1.6, PALETTE.forest); this.box(parent, 7.7, .5, -4.25, .2, 1, 1.6, PALETTE.forest);
    this.block(6.4, -4.25, 4.7, 2.45);
    for (let i = 0; i < 3; i++) {
      const x = 4.8 + i * 1.6;
      this.chair(parent, x, -2.45, '#6f9083'); this.chair(parent, x, -6.02, '#6f9083', Math.PI);
      this.paper(parent, x, 1.14, -3.67, .13 * (i - 1)); this.mug(parent, x + .42, 1.14, -4.92, i % 2 ? PALETTE.cream : PALETTE.orange);
    }
    this.box(parent, 6.4, 1.153, -4.28, .7, .035, .48, '#557e74');
    this.cyl(parent, 6.4, 1.19, -4.29, .09, .09, .05, PALETTE.dark, 12);
    // Meeting board is on an easel, visible from the open edge.
    this.box(parent, 10.3, 2.08, -5.75, 2.22, 1.38, .13, PALETTE.forest);
    this.box(parent, 10.3, 2.08, -5.665, 2.05, 1.22, .03, PALETTE.paper);
    for (const x of [9.53, 11.05]) this.box(parent, x, .85, -5.8, .07, 1.7, .07, PALETTE.steel);
    this.label(parent, 'SMALL WINS, BIG IDEAS', 10.3, 2.5, -5.64, 1.81, .25, PALETTE.paper, PALETTE.forest);
    for (let i = 0; i < 3; i++) {
      this.box(parent, 9.68 + i * .6, 2.12, -5.63, .36, .27, .014, [PALETTE.gold, '#a0c0ad', '#dd977e'][i], false);
      this.box(parent, 9.68 + i * .6, 1.76, -5.63, .36, .2, .014, ['#d3d6c3', PALETTE.gold, '#a0c0ad'][i], false);
    }
    this.block(10.3, -5.75, 2.22, .4);
    this.label(parent, 'MEETING ROOM', 6.4, .2, -1.69, 2.7, .3, '#8ca99c', PALETTE.cream).rotation.x = -Math.PI / 2;
    // A waist-height slatted divider gives the room a distinct edge.
    for (let i = 0; i < 11; i++) this.box(parent, 2.64, .65, -7.5 + i * .5, .08, 1.3, .075, PALETTE.oakDark);
    this.box(parent, 2.64, 1.31, -5, .19, .1, 5.3, PALETTE.oakLight); this.block(2.64, -5, .2, 5.3);
  }
  private coffeeBar(parent: THREE.Object3D) {
    this.rug(parent, -8.25, 6.2, 5.3, 4, '#d4c5a5', '#a8a989');
    this.box(parent, -8.25, .55, 7.35, 4.75, 1.1, 1.45, PALETTE.forest);
    this.box(parent, -8.25, 1.15, 7.35, 4.95, .14, 1.6, PALETTE.cream);
    for (let i = 0; i < 4; i++) { this.box(parent, -10 + i * 1.16, .57, 6.61, 1.06, .9, .035, '#41675a'); this.box(parent, -10 + i * 1.16, .89, 6.577, .32, .03, .036, PALETTE.gold); }
    this.box(parent, -9.65, 1.52, 7.3, 1.02, .66, .64, '#c8d0c6');
    this.box(parent, -9.65, 1.64, 6.96, .83, .28, .04, PALETTE.dark);
    this.box(parent, -9.65, 1.41, 6.89, .75, .08, .32, PALETTE.steel);
    for (const x of [-9.91, -9.38]) { this.cyl(parent, x, 1.8, 7.3, .12, .1, .05, PALETTE.gold); this.sphere(parent, x, 1.67, 6.922, .034, '#d7c899'); }
    this.mug(parent, -9.65, 1.27, 6.93, PALETTE.orange);
    this.box(parent, -7.72, 1.22, 7.35, 1.06, .045, .6, '#aab6a8');
    this.box(parent, -7.72, 1.246, 7.35, .86, .024, .42, '#607970');
    this.rod(parent, new THREE.Vector3(-7.72, 1.24, 7.65), new THREE.Vector3(-7.72, 1.62, 7.65), .03, PALETTE.steel);
    this.rod(parent, new THREE.Vector3(-7.72, 1.62, 7.65), new THREE.Vector3(-7.72, 1.62, 7.39), .03, PALETTE.steel);
    this.mug(parent, -6.53, 1.23, 7.2, '#cc9b72'); this.mug(parent, -6.84, 1.23, 7.65, PALETTE.cream);
    this.plant(parent, -10.25, 7.75, 1.23, .38, PALETTE.orange);
    this.label(parent, 'COFFEE & COMPANY', -8.26, .56, 6.566, 2.73, .34, PALETTE.forest);
    this.block(-8.25, 7.35, 4.95, 1.6);
    this.cyl(parent, -5.3, .41, 7.78, .3, .24, .82, PALETTE.steel);
    this.cyl(parent, -5.3, .83, 7.78, .3, .3, .045, PALETTE.dark); this.block(-5.3, 7.78, .6, .6);
  }
  private waterCooler(parent: THREE.Object3D) {
    this.box(parent, -10.72, .64, 1.6, .8, 1.2, .8, PALETTE.cream);
    this.box(parent, -10.72, .68, 2.018, .58, .42, .045, '#a8bdb9');
    for (const x of [-10.88, -10.56]) this.box(parent, x, .83, 2.08, .09, .1, .11, x < -10.7 ? PALETTE.blue : PALETTE.orange);
    this.cyl(parent, -10.72, 1.61, 1.6, .32, .29, .64, '#a4cbcf', 12);
    this.cyl(parent, -10.72, 1.97, 1.6, .19, .28, .1, '#7fa8b2', 12);
    this.cyl(parent, -10.72, 1.25, 1.6, .14, .14, .12, '#7fa8b2', 12);
    for (const y of [1.4, 1.65, 1.85]) this.cyl(parent, -10.72, y, 1.6, .325, .325, .025, '#b4d4d5', 12);
    this.block(-10.72, 1.6, .8, .8);
  }
  private printer(parent: THREE.Object3D) {
    this.box(parent, 9.35, .39, -.2, 2.2, .75, 1.2, '#d8dfd4');
    this.box(parent, 9.13, 1.02, -.2, 1.45, .66, 1.08, '#e8e9df');
    this.box(parent, 9.13, 1.4, -.35, 1.48, .13, .95, '#607971');
    this.box(parent, 9.13, 1.475, -.35, 1.27, .023, .77, '#b9d0c7');
    this.box(parent, 9.13, .98, .368, 1.12, .18, .09, '#596f66');
    this.paper(parent, 9.13, 1.06, .6);
    this.box(parent, 8.71, 1.37, .23, .3, .09, .19, '#7cb0a4');
    this.sphere(parent, 9.68, 1.25, .35, .045, PALETTE.orange);
    this.box(parent, 10.22, .86, -.1, .39, .13, .64, PALETTE.paper);
    this.block(9.35, -.2, 2.2, 1.2);
    this.cyl(parent, 10.95, .39, 1.02, .31, .24, .73, '#7e9c8b', 10); this.block(10.95, 1.02, .62, .62);
    this.label(parent, 'PRINT / REPEAT', 9.34, .38, .415, 1.65, .25, '#d8dfd4', '#57756a');
  }
  private lounge(parent: THREE.Object3D) {
    this.rug(parent, 7.1, 5.7, 7.5, 5.2, '#dfcead', '#b4b395');
    this.sofa(parent, 8.46, 6.6, 3.65, '#6e9180', -Math.PI / 2);
    this.sofa(parent, 6.12, 7.43, 3.5, '#879e85');
    this.box(parent, 6.15, .54, 5.56, 2.45, .12, 1.15, PALETTE.oakLight);
    for (const x of [5.2, 7.1]) for (const z of [5.18, 5.91]) this.box(parent, x, .27, z, .07, .52, .07, PALETTE.forest);
    this.box(parent, 6.2, .63, 5.53, .59, .075, .8, PALETTE.orange);
    this.box(parent, 6.24, .68, 5.57, .55, .035, .72, PALETTE.cream);
    this.mug(parent, 5.35, .62, 5.59, PALETTE.cream);
    this.cyl(parent, 6.94, .67, 5.54, .24, .17, .09, '#e3cf99');
    for (let i = 0; i < 3; i++) this.sphere(parent, 6.8 + .12 * i, .77, 5.54, .075, i % 2 ? PALETTE.orange : '#aac16e');
    this.block(6.15, 5.56, 2.45, 1.15);
    this.plant(parent, 10.5, 7.85, .08, 1.35, PALETTE.cream); this.block(10.5, 7.85, .8, .8);
    // Brass floor lamp.
    this.cyl(parent, 10.4, .08, 4.75, .32, .32, .1, PALETTE.forest);
    this.cyl(parent, 10.4, 1.15, 4.75, .026, .026, 2.25, PALETTE.gold);
    this.cyl(parent, 10.4, 2.29, 4.75, .23, .43, .47, '#eee0bc');
    this.block(10.4, 4.75, .6, .6);
    this.label(parent, 'THE COMMON ROOM', 7.12, .096, 3.43, 3.12, .33, '#dfcead', '#687f68').rotation.x = -Math.PI / 2;
  }
  private sofa(parent: THREE.Object3D, x: number, z: number, w: number, color: string, yaw = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; parent.add(g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(g, sx * (w / 2 - .25), .18, sz * .44, .1, .3, .1, PALETTE.oakDark);
    this.box(g, 0, .48, 0, w, .48, 1.25, color);
    this.box(g, 0, .95, .49, w, .78, .3, color);
    for (const s of [-1, 1]) this.box(g, s * (w / 2 - .14), .83, -.02, .29, .56, 1.28, color);
    for (let i = 0; i < 3; i++) this.box(g, -w / 3 + i * w / 3, .75, -.09, w / 3 - .15, .14, .89, '#92a68d');
    const pillow = this.box(g, -w / 2 + .5, 1.03, .22, .47, .47, .22, PALETTE.gold); pillow.rotation.z = .12;
    const pillow2 = this.box(g, w / 2 - .5, 1.01, .22, .44, .44, .24, '#d19a7c'); pillow2.rotation.z = -.2;
    const isTurn = Math.abs(Math.sin(yaw)) > .5; this.block(x, z, isTurn ? 1.3 : w, isTurn ? w : 1.3);
  }
  private poster(parent: THREE.Object3D, x: number, y: number, z: number, yaw: number, a: string, b: string, color: string) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; g.userData.softwareBackdrop = true; parent.add(g);
    this.box(g, 0, 0, 0, 1.43, 1.88, .07, PALETTE.oakDark);
    this.box(g, 0, 0, .045, 1.3, 1.75, .027, color);
    this.label(g, a, 0, .16, .063, 1.12, .3, color); this.label(g, b, 0, -.17, .063, 1.12, .3, color);
    this.mesh(g, new THREE.CircleGeometry(.2, 24), PALETTE.gold, 0, .57, .07, false);
  }
  private clock(parent: THREE.Object3D, x: number, y: number, z: number, yaw = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; g.userData.softwareBackdrop = true; parent.add(g);
    const rim = this.cyl(g, 0, 0, 0, .41, .41, .08, PALETTE.forest, 32); rim.rotation.x = Math.PI / 2;
    this.mesh(g, new THREE.CircleGeometry(.36, 32), PALETTE.cream, 0, 0, .05);
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; const tick = this.box(g, Math.sin(a) * .3, Math.cos(a) * .3, .06, .024, .055, .008, PALETTE.forest); tick.rotation.z = -a; }
    const hands = new THREE.Group(); hands.userData.keep = true; g.add(hands);
    const hr = new THREE.Group(), min = new THREE.Group(); hands.add(hr, min);
    this.box(hr, 0, .095, .075, .034, .19, .012, PALETTE.forest); this.box(min, 0, .13, .08, .018, .26, .014, PALETTE.orange);
    this.clockHands.push(hands);
  }

  private buildHome() {
    const h = this.home; this.obstacles = this.homeObstacles;
    this.box(h, 0, -.31, 0, 15, .6, 12.2, '#a89a85');
    this.box(h, 0, .01, 0, 14.8, .05, 12, PALETTE.oakLight);
    for (let i = 0; i < 30; i++) this.box(h, 0, .042, -5.82 + i * .4, 14.76, .012, .008, '#b79772', false);
    this.box(h, 0, 1.8, -6, 15, 3.6, .19, '#e6d8c3');
    this.box(h, -7.4, 1.8, 0, .19, 3.6, 12, '#dbd1bd');
    this.box(h, 0, 3.65, -6, 15.1, .12, .28, PALETTE.cream);
    this.box(h, -7.4, 3.65, 0, .28, .12, 12.1, PALETTE.cream);
    // Deep dusk window and glowing city windows.
    this.box(h, -.1, 2.12, -5.86, 4.8, 2.3, .05, '#476a79');
    for (let i = 0; i < 9; i++) {
      const bx = -2.25 + i * .53, bh = .45 + (i * 7 % 5) * .23;
      this.box(h, bx, 1.05 + bh / 2, -5.81, .42, bh, .024, '#344f5a', false);
      for (let j = 0; j < 3; j++) this.box(h, bx + .09 * (j % 2), 1.2 + j * .25, -5.789, .085, .09, .01, j % 2 ? '#e6bf76' : '#9fae99', false);
    }
    for (const x of [-2.56, -.1, 2.36]) this.box(h, x, 2.12, -5.68, .09, 2.42, .2, PALETTE.cream);
    for (const y of [.9, 2.1, 3.34]) this.box(h, -.1, y, -5.68, 5, .09, .2, PALETTE.cream);
    this.box(h, -.1, .89, -5.49, 5.13, .12, .52, PALETTE.oakDark);
    this.label(h, 'AFTER HOURS', -4.9, 2.89, -5.83, 3.4, .64, '#e6d8c3', PALETTE.forest, '800');
    this.label(h, 'A LITTLE ROOM TO RECHARGE.', -4.9, 2.35, -5.82, 3.6, .3, '#e6d8c3', '#8f8c71');
    // Warm amber dusk light cast across the oak floor from the window panes, plus cozy lamp pools.
    const duskPatchMat = new THREE.MeshBasicMaterial({ color: '#ffd89c', transparent: true, opacity: .16, depthWrite: false });
    for (const px of [-1.2, 1.0]) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.1), duskPatchMat);
      beam.rotation.x = -Math.PI / 2; beam.rotation.z = -.08;
      beam.position.set(px, .052, -3.55);
      beam.userData.keep = true; h.add(beam);
    }
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#ffcf86', transparent: true, opacity: .14, depthWrite: false });
    const bedPool = new THREE.Mesh(new THREE.CircleGeometry(1.65, 24), lampGlowMat);
    bedPool.rotation.x = -Math.PI / 2; bedPool.position.set(-6.45, .054, -3.65); bedPool.userData.keep = true; h.add(bedPool);
    h.traverse(obj => { if (obj instanceof THREE.Mesh && obj.position.y > .22) obj.userData.softwareBackdrop = true; });
    // The apartment keeps furniture in movable groups, with matching collision shapes.
    let partStart = h.children.length, blockStart = this.obstacles.length;
    // Sleeping nook.
    this.rug(h, -4.55, -2.55, 4.3, 5.1, '#cab895', '#a99c7f');
    this.box(h, -4.65, .35, -2.8, 3.05, .6, 4.3, PALETTE.oakDark);
    this.box(h, -4.65, .68, -2.75, 2.96, .28, 4.2, PALETTE.cream);
    this.box(h, -4.65, 1.0, -4.95, 3.2, 1.45, .16, PALETTE.forest);
    this.box(h, -4.65, .89, -2.12, 3.0, .2, 2.9, '#8aa699');
    for (let i = 0; i < 9; i++) this.box(h, -4.65, 1.005, -3.35 + i * .31, 2.99, .015, .017, '#6c9182', false);
    this.box(h, -4.65, 1.02, -.72, 3.04, .085, .45, '#d5b17a');
    for (const x of [-5.4, -3.9]) this.box(h, x, .95, -4.13, 1.19, .25, .71, '#faf0d9');
    this.block(-4.65, -2.8, 3.15, 4.4);
    this.box(h, -6.75, .46, -3.9, .72, .9, .79, PALETTE.oakLight); this.block(-6.75, -3.9, .72, .79);
    this.cyl(h, -6.75, 1.05, -3.9, .16, .2, .25, PALETTE.gold); this.cyl(h, -6.75, 1.36, -3.9, .21, .32, .38, '#f2d8aa');
    this.plant(h, -6.75, -5.25, .05, .83, PALETTE.orange);
    this.captureHomePart('bed', partStart, blockStart, -4.65, -2.8);
    partStart = h.children.length; blockStart = this.obstacles.length;
    // Kitchen tucked into right rear.
    this.box(h, 5.17, .55, -4.85, 3.7, 1.1, 1.54, PALETTE.forest);
    this.box(h, 5.17, 1.16, -4.85, 3.9, .12, 1.66, PALETTE.cream);
    for (let i = 0; i < 3; i++) { this.box(h, 3.93 + i * 1.24, .56, -4.058, 1.13, .93, .03, '#537767'); this.box(h, 3.93 + i * 1.24, .95, -4.029, .29, .027, .03, PALETTE.gold); }
    this.box(h, 4.08, 1.24, -4.85, 1.3, .035, 1.12, '#364e45');
    for (const x of [3.78, 4.4]) for (const z of [-5.15, -4.56]) this.cyl(h, x, 1.27, z, .18, .18, .025, '#8b9786', 14);
    this.cyl(h, 3.78, 1.36, -4.56, .21, .19, .19, PALETTE.orange);
    this.box(h, 6.1, 1.24, -4.8, .87, .05, .67, '#9eafa0');
    this.rod(h, new THREE.Vector3(6.1, 1.23, -5.2), new THREE.Vector3(6.1, 1.63, -5.2), .035, PALETTE.steel);
    this.rod(h, new THREE.Vector3(6.1, 1.63, -5.2), new THREE.Vector3(6.1, 1.63, -4.9), .035, PALETTE.steel);
    this.block(5.17, -4.85, 3.9, 1.66);
    this.box(h, 5.3, 2.62, -5.73, 3.6, .09, .5, PALETTE.oakDark);
    this.plant(h, 6.46, -5.69, 2.7, .37, '#ddb181');
    for (let i = 0; i < 4; i++) this.cyl(h, 4.03 + i * .33, 2.85, -5.65, .12, .12, .33, ['#c6b791', '#cf9370', '#99aea0', '#d2c49e'][i]);
    this.mug(h, 5.22, 1.24, -4.49, PALETTE.orange);
    this.captureHomePart('kitchen', partStart, blockStart, 5.17, -4.85);
    partStart = h.children.length; blockStart = this.obstacles.length;
    // Living room.
    this.rug(h, 2.1, 2.39, 8, 5.6, '#e1d0ab', '#b6b28c');
    this.sofa(h, 3.1, 3.66, 4.15, '#aa805e');
    this.box(h, 2.75, .49, 1.52, 2.2, .12, 1.24, PALETTE.oakLight);
    for (const x of [1.9, 3.6]) this.box(h, x, .24, 1.52, .09, .46, .88, PALETTE.forest);
    this.block(2.75, 1.52, 2.2, 1.24);
    this.box(h, 2.4, .61, 1.51, .6, .12, .83, PALETTE.forest);
    this.label(h, 'SLOW DOWN', 2.4, .679, 1.51, .46, .2, PALETTE.forest, PALETTE.cream).rotation.x = -Math.PI / 2;
    this.mug(h, 3.48, .57, 1.68, '#e6d0aa');
    this.captureHomePart('living', partStart, blockStart, 2.1, 2.39);
    partStart = h.children.length; blockStart = this.obstacles.length;
    this.shelf(h, .1, -4.82, 2.05, 1.4); this.block(.1, -4.82, 2.05, .77);
    this.plant(h, .58, -4.81, 1.45, .5, PALETTE.orange);
    this.captureHomePart('shelf', partStart, blockStart, .1, -4.82);
    partStart = h.children.length; blockStart = this.obstacles.length;
    this.box(h, -1.93, .65, -.35, .08, 1.3, 2.78, PALETTE.oakDark); this.block(-1.93, -.35, .12, 2.78);
    for (let i = 0; i < 7; i++) this.box(h, -1.93, 1.78, -1.61 + i * .41, .05, 1.07, .07, PALETTE.oakDark);
    this.captureHomePart('divider', partStart, blockStart, -1.93, -.35);
    this.plant(h, 6.1, 4.8, .05, 1.4, PALETTE.cream); this.block(6.1, 4.8, .8, .8);
    this.plant(h, -6.4, 4.9, .05, 1.13, PALETTE.forest); this.block(-6.4, 4.9, .7, .7);
    partStart = h.children.length; blockStart = this.obstacles.length;
    this.rug(h, -4.5, 2.7, 1.6, 3.1, '#7d9c89', '#688575');
    for (const x of [-4.75, -4.2]) { this.rod(h, new THREE.Vector3(x, .13, 3.5), new THREE.Vector3(x, .13, 3.96), .055, PALETTE.steel); for (const z of [3.5, 3.96]) this.sphere(h, x, .13, z, .13, PALETTE.dark, [1, 1, .6]); }
    this.captureHomePart('exercise', partStart, blockStart, -4.5, 2.7);
    this.poster(h, -7.27, 2.3, 2.4, Math.PI / 2, 'LIFE IS', 'OUT HERE', PALETTE.forest);
    this.clock(h, 6.15, 2.6, -5.62);
    this.homeBaseObstacles = this.obstacles.map(o => ({ ...o }));
    for(const part of this.homeParts.values())this.bake(part.group);
    this.bake(h);
  }


  private captureHomePart(name: string, childStart: number, blockStart: number, pivotX: number, pivotZ: number) {
    const group = new THREE.Group(); group.userData.keep = true; group.name = `home-${name}`;
    const children = this.home.children.slice(childStart); for (const child of children) group.add(child);
    this.home.add(group);
    const blocks = this.obstacles.splice(blockStart).map(b => ({ ...b }));
    this.homeParts.set(name, { group, blocks, pivotX, pivotZ });
  }
  private transformedHomePoint(partName: string, x: number, z: number) {
    const part = this.homeParts.get(partName); if (!part) return { x, z };
    const p = new THREE.Vector3(x, .04, z).applyMatrix4(part.group.matrix); return { x: p.x, z: p.z };
  }
  private applyHomeLayout() {
    for (const part of this.homeParts.values()) { part.group.position.set(0, 0, 0); part.group.rotation.y = 0; }
    if (this.roomStyle.layout === 'window') {
      this.homeParts.get('bed')!.group.position.x = 4.75;
      this.homeParts.get('living')!.group.position.x = -5.2;
      this.homeParts.get('shelf')!.group.position.x = -4.85;
      this.homeParts.get('divider')!.group.position.x = 4.75;
      this.homeParts.get('exercise')!.group.position.x = 9.25;
    } else if (this.roomStyle.layout === 'social') {
      const living = this.homeParts.get('living')!;
      const angle = -Math.PI / 2, c = Math.cos(angle), sn = Math.sin(angle);
      living.group.rotation.y = angle;
      living.group.position.set(living.pivotX - (c * living.pivotX + sn * living.pivotZ), 0, living.pivotZ - (-sn * living.pivotX + c * living.pivotZ));
      this.homeParts.get('divider')!.group.position.z = -1.5;
    }
    this.homeObstacles = this.homeBaseObstacles.map(o => ({ ...o }));
    for (const part of this.homeParts.values()) {
      part.group.updateMatrix();
      const c = Math.abs(Math.cos(part.group.rotation.y)), sn = Math.abs(Math.sin(part.group.rotation.y));
      for (const block of part.blocks) {
        const p = new THREE.Vector3(block.x, 0, block.z).applyMatrix4(part.group.matrix);
        this.homeObstacles.push({ x: p.x, z: p.z, w: block.w * c + block.d * sn, d: block.w * sn + block.d * c });
      }
    }
    this.bedDecor.position.copy(this.homeParts.get('bed')!.group.position); this.bedDecor.rotation.copy(this.homeParts.get('bed')!.group.rotation);
    this.kitchenDecor.position.copy(this.homeParts.get('kitchen')!.group.position); this.kitchenDecor.rotation.copy(this.homeParts.get('kitchen')!.group.rotation);
    // Station coordinates move with the furnishings, so tap, keyboard and menu travel agree.
    const bed = this.transformedHomePoint('bed', -2.65, -2.6);
    const seat = this.transformedHomePoint('living', 4.55, 2.64);
    this.homeStations = [
      { id: 'home-seat', name: 'Your sofa', ...seat, color: '#ca9764', hint: 'Read, rest & unwind' },
      { id: 'home-bed', name: 'Your bed', ...bed, color: '#82a78e', hint: 'Sleep until morning' },
      { id: 'home-kitchen', name: 'Your kitchen', x: 5.15, z: -3.25, color: '#dbb76c', hint: 'Cook something good' },
      { id: 'home-door', name: 'Apartment door', x: -.6, z: 4.95, color: '#88a7a0', hint: 'Evening plans' },
    ];
    const removedMaterials = new Set<THREE.Material>();
    for (const pick of this.picks.filter(p => p.userData.homePick)) { pick.removeFromParent(); (pick as THREE.Mesh).geometry.dispose(); removedMaterials.add((pick as THREE.Mesh).material as THREE.Material); }
    this.picks = this.picks.filter(p => !p.userData.homePick);
    for (const marker of this.rings.filter(r => r.ring.userData.homePick)) { marker.ring.removeFromParent(); marker.dot.removeFromParent(); marker.ring.geometry.dispose(); marker.dot.geometry.dispose(); removedMaterials.add(marker.ring.material as THREE.Material); removedMaterials.add(marker.dot.material as THREE.Material); }
    removedMaterials.forEach(material => material.dispose());
    this.rings = this.rings.filter(r => !r.ring.userData.homePick);
    for (const station of this.homeStations) {
      const pickStart = this.picks.length, ringStart = this.rings.length;
      this.makeStation(station, this.home);
      for (const pick of this.picks.slice(pickStart)) pick.userData.homePick = true;
      for (const marker of this.rings.slice(ringStart)) { marker.ring.userData.homePick = true; marker.dot.userData.homePick = true; }
    }
    if (this.isHome&&!this.isNeighborhood) {
      this.obstacles = this.homeObstacles; this.stop(); this.rebuildGrid();
      if (!this.isClear(this.player.root.position.x, this.player.root.position.z)) {
        const id = this.nearestGrid(this.player.root.position.x, this.player.root.position.z);
        if (id >= 0) this.player.root.position.copy(this.gridPoint(id)); else this.player.root.position.set(-.5, .04, 4.9);
      }
    }
  }
  public setRoomStyle(style: Partial<RoomStyle>) {
    const next: RoomStyle = {
      layout: ['classic','window','social'].includes(style.layout ?? '') ? style.layout! : this.roomStyle.layout,
      palette: ['sage','clay','ink'].includes(style.palette ?? '') ? style.palette! : this.roomStyle.palette,
      desk: ['minimal','creative','focused'].includes(style.desk ?? '') ? style.desk! : this.roomStyle.desk,
    };
    const signature = `${next.layout}/${next.palette}/${next.desk}`; if (signature === this.roomSignature) return;
    if (this.playerActivity === 'rest' || this.playerActivity === 'typing') this.setPlayerActivity('idle');
    this.roomStyle = next; this.roomSignature = signature; this.applyHomeLayout();
    const schemes = {
      sage: { dark: '#32594e', soft: '#8aa699', stripe: '#6c9182', sofa: '#aa805e', wall: '#e6d8c3', side: '#dbd1bd' },
      clay: { dark: '#865447', soft: '#cd9d83', stripe: '#b0806c', sofa: '#b77559', wall: '#edd9c7', side: '#dfc4b3' },
      ink: { dark: '#364e65', soft: '#8aabb8', stripe: '#617f96', sofa: '#536d87', wall: '#e0e3dc', side: '#cbd6d4' },
    };
    const scheme = schemes[next.palette];
    const mapping: Record<string,string> = { '32594e': scheme.dark, '8aa699': scheme.soft, '6c9182': scheme.stripe, 'aa805e': scheme.sofa, 'e6d8c3': scheme.wall, 'dbd1bd': scheme.side, '537767': scheme.dark };
    this.home.traverse(object => {
      if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial) || object.material.map) return;
      const original = object.userData.roomBaseColor ?? object.material.color.getHexString(); object.userData.roomBaseColor = original;
      if (mapping[original]) object.material = this.material(mapping[original]);
    });
    this.deskDecor.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.deskDecor.clear();
    if (next.desk === 'creative') {
      this.box(this.deskDecor, -4.92, 1.126, -.03, 2.12, .018, 1.05, '#d7b16b', false);
      for (let i = 0; i < 4; i++) this.box(this.deskDecor, -5.63 + i * .15, 1.16, -.41, .115, .02, .17, ['#e59177','#8aada3','#e6c66f','#b5a4bb'][i], false);
      this.cyl(this.deskDecor, -3.63, 1.29, -.65, .11, .09, .28, '#bd795b');
      for (let i = 0; i < 3; i++) this.rod(this.deskDecor, new THREE.Vector3(-3.67 + i * .04,1.35,-.65),new THREE.Vector3(-3.7 + i * .075,1.65,-.65),.014,['#dc7856','#628c88','#d0af55'][i]);
      this.box(this.deskDecor, -5.95, 1.2, .01, .35, .09, .4, '#6e8f89');
    } else if (next.desk === 'focused') {
      this.box(this.deskDecor, -4.92, 1.126, -.03, 2.12, .018, 1.05, '#405b6d', false);
      const screen = new THREE.Group(); screen.position.set(-5.74,1.13,-.64); screen.scale.setScalar(.55); screen.rotation.y = .26; this.deskDecor.add(screen); this.monitor(screen,0,0,0,true);
      this.box(this.deskDecor, -3.66, 1.17, -.12, .25, .07, .32, '#ece8d8');
      this.box(this.deskDecor, -3.66, 1.21, -.12, .18, .008, .21, '#8eaa9e', false);
    } else {
      this.box(this.deskDecor,-5.6,1.15,-.13,.32,.04,.43,'#ece8d8');
      this.box(this.deskDecor,-5.6,1.176,-.13,.26,.008,.035,'#9eaf9c',false);
    }
    this.markShadowsDirty();
  }

  private departmentEntrance(parent: THREE.Group) {
    this.rug(parent, 0, 5.03, 2.5, 1.38, PALETTE.forest, '#91b4a0');
    for (const x of [-1.4,1.4]) this.box(parent,x,1.25,5.68,.17,2.5,.2,'#60786f');
    this.box(parent,0,2.55,5.68,2.97,.18,.2,'#60786f');
    this.label(parent,'ELEVATOR  /  STUDIO',0,2.55,5.793,2.58,.15,'#60786f');
    this.box(parent,1.62,1.25,5.58,.13,.32,.05,PALETTE.gold);
    this.sphere(parent,1.62,1.27,5.615,.027,PALETTE.cream);
  }
  private buildDepartments() {
    const o = this.operations; this.obstacles = this.operationsObstacles;
    this.box(o,0,-.3,0,18,.6,12,'#a8aaa0'); this.box(o,0,.012,0,17.8,.035,11.9,'#c7ceca');
    for (let x = -8; x <= 8; x+=1) for (let z = -5; z <= 5; z+=1) this.box(o,x,.035,z,.975,.018,.975,(x+z)%2 ? '#c9cfca':'#bbc6c2',false);
    this.box(o,0,1.8,-6,18,3.6,.18,'#e2e7df'); this.box(o,-9,1.8,0,.18,3.6,12,'#d1ddd6');
    this.label(o,'OPERATIONS',-4.4,2.97,-5.88,6,.63,'#e2e7df','#42635f','800');
    this.label(o,'KEEP THE WHOLE PLACE MOVING.',-4.4,2.4,-5.87,5.7,.26,'#e2e7df','#738d82');
    o.traverse(obj=>{if(obj instanceof THREE.Mesh && obj.position.y>.22)obj.userData.softwareBackdrop=true;});
    this.rug(o,-4.2,-.2,5.4,4.25,'#a5b9b2','#849f96'); this.desk(o,-4.2,-.85,false,2);
    this.shelf(o,-5.5,-4.95,4.1,1.75);this.block(-5.5,-4.95,4.1,.78);
    this.label(o,'OUTGOING / RECEIVED',-5.5,2.03,-4.55,3.4,.25,PALETTE.oakLight,PALETTE.forest);
    for(let i=0;i<3;i++) { this.box(o,-7.45+i*.6,.3,3,.5,.55,.65,['#c09c74','#d4b792','#b59270'][i]); this.box(o,-7.45+i*.6,.585,3,.075,.015,.65,'#e7d6b8',false); this.block(-7.45+i*.6,3,.5,.65); }
    this.box(o,3.9,1.04,-.7,4.5,.16,1.8,'#9baaa3');for(const x of [2.2,5.6])this.box(o,x,.5,-.7,.12,1,1.5,PALETTE.forest);this.block(3.9,-.7,4.5,1.8);
    for(let i=0;i<4;i++){this.paper(o,2.45+i*.9,1.14,-.65,i*.12);this.box(o,2.45+i*.9,1.17,-1.15,.44,.08,.26,['#dba267','#88a7a0','#b8939b','#b7b392'][i]);}
    this.box(o,4.4,2.13,-5.69,6.15,2.37,.12,PALETTE.forest);this.box(o,4.4,2.13,-5.612,5.95,2.17,.025,PALETTE.paper);
    const labels=['QUEUED','IN MOTION','DELIVERED'];for(let col=0;col<3;col++){
      this.label(o,labels[col],2.5+col*1.9,2.97,-5.586,1.62,.25,PALETTE.paper,PALETTE.forest);
      for(let row=0;row<3;row++){this.box(o,2.5+col*1.9,2.44-row*.48,-5.572,1.44,.34,.02,['#e2c078','#aac5b8','#d1a190'][(col+row)%3],false);this.box(o,2.37+col*1.9,2.47-row*.48,-5.554,1.04,.025,.01,'#738a78',false);}
    }
    this.block(4.4,-5.65,6.2,.35);
    this.box(o,6,.58,4.32,2.7,1.13,1.3,PALETTE.forest);this.box(o,6,1.18,4.32,2.85,.12,1.4,PALETTE.cream);this.block(6,4.32,2.85,1.4);
    this.box(o,5.6,1.5,4.35,.67,.55,.52,'#778f87');this.mug(o,5.6,1.27,4.02,PALETTE.orange);this.mug(o,6.65,1.25,4.16,PALETTE.cream);
    this.plant(o,7.85,-4.9,.05,1.1,'#d0b189');this.block(7.85,-4.9,.8,.8);this.plant(o,-7.85,4.75,.05,1.05,'#c58b68');this.block(-7.85,4.75,.8,.8);
    this.clock(o,.1,2.75,-5.82);this.departmentEntrance(o);this.bake(o);for(const station of DEPARTMENT_STATIONS.operations)this.makeStation(station,o);
    const worker=this.character('#7a9698','#bb8b68','#3d3832',6);worker.root.position.set(-4.2,.04,.28);worker.root.rotation.y=Math.PI;worker.seated=true;o.add(worker.root);this.departmentWorkers.push(worker);
    const t=this.terrace;this.obstacles=this.terraceObstacles;
    this.box(t,0,-.3,0,18,.6,12,'#8f9e99');this.box(t,0,.015,0,17.85,.03,11.9,'#cbd1c7');
    for(let x=-8;x<=8;x+=2)for(let z=-5;z<=5;z+=2)this.box(t,x,.036,z,1.965,.012,1.965,((x+z)%4)?'#b7c1b8':'#c7cdbf',false);
    // Distant buildings are a backdrop beyond the guarded rooftop edge.
    for(let i=0;i<13;i++){
      const x=-10+i*1.65,height=2+(i*7%9)*.36;const g=new THREE.Group();g.userData.softwareBackdrop=true;t.add(g);
      this.box(g,x,height/2-1.5,-9.3,1.35,height,1.8,['#9fb8b7','#91adaa','#acc1bb'][i%3],false);
      for(let row=0;row<Math.floor(height/.55);row++)for(let col=0;col<3;col++)this.box(g,x-.4+col*.4,-1.2+row*.55,-8.38,.14,.2,.02,'#d8ded0',false);
    }
    for(let i=0;i<19;i++)this.box(t,-8.6+i*.955,.65,-5.78,.065,1.3,.065,'#5c776b');
    this.box(t,0,1.32,-5.78,17.8,.08,.09,'#5c776b');
    for(let i=0;i<12;i++)this.box(t,-8.75,.65,-5.5+i*.96,.065,1.3,.065,'#5c776b');this.box(t,-8.75,1.32,0,.09,.08,11.8,'#5c776b');
    this.label(t,'THE ROOFTOP',-.7,1.04,-5.72,3.9,.34,'#5c776b');
    this.box(t,-.8,.57,-4.86,4.3,.18,.82,'#c3a077');for(let i=0;i<7;i++)this.box(t,-2.74+i*.64,.7,-4.86,.56,.08,.85,'#d9b78b');
    this.box(t,-.8,1.02,-5.23,4.3,.62,.12,'#b68e63');for(const x of[-2.45,.85])this.box(t,x,.3,-4.86,.13,.6,.75,'#57776b');this.block(-.8,-4.86,4.3,.96);
    for(const z of[-3.4,0,3.4]){this.box(t,-7.7,.43,z,1.45,.8,2.3,'#bba184');this.box(t,-7.7,.85,z,1.33,.04,2.2,'#706954');this.plant(t,-7.7,z-.58,.87,.7,'#9c9e70');this.plant(t,-7.7,z+.58,.87,.75,'#9c9e70');this.block(-7.7,z,1.45,2.3);}
    this.cyl(t,5.1,.89,2.3,.82,.82,.12,'#d2b187',24);this.cyl(t,5.1,.43,2.3,.09,.16,.86,'#5c776b');this.block(5.1,2.3,1.64,1.64);
    this.mug(t,4.77,.96,2.5,PALETTE.orange);this.mug(t,5.42,.96,2.19,'#e4dbbf');this.paper(t,5.09,.97,2.43,.3);
    this.chair(t,5.1,.83,'#85a496',Math.PI);this.chair(t,5.1,3.77,'#85a496');
    this.cyl(t,5.1,1.88,2.3,.028,.035,3.6,'#cab68b');this.cyl(t,5.1,3.59,2.3,.15,1.96,.53,'#ded3ae',12);
    this.plant(t,7.7,-4.6,.05,1.5,'#c0a384');this.block(7.7,-4.6,.95,.95);
    this.plant(t,7.7,4.63,.05,1.2,'#c0a384');this.block(7.7,4.63,.9,.9);
    this.departmentEntrance(t);this.bake(t);for(const station of DEPARTMENT_STATIONS.terrace)this.makeStation(station,t);
  }
  private setRoomVisibility() {
    this.home.visible=this.isHome&&!this.isNeighborhood;this.neighborhoodData.group.visible=this.isNeighborhood;this.office.visible=!this.isHome&&this.department==='studio';this.operations.visible=!this.isHome&&this.department==='operations';this.terrace.visible=!this.isHome&&this.department==='terrace';
    this.obstacles=this.isNeighborhood?this.neighborhoodData.obstacles:this.isHome?this.homeObstacles:this.department==='operations'?this.operationsObstacles:this.department==='terrace'?this.terraceObstacles:this.officeObstacles;
    const bg=this.isNeighborhood?'#293d4d':!this.isHome&&this.department==='terrace'?'#cedfdb':'#e7e6da';this.scene.background=new THREE.Color(bg);if(this.scene.fog instanceof THREE.Fog)this.scene.fog.color.set(bg);
    this.markShadowsDirty();
  }
  public setDepartment(department: Department) {
    if(!['studio','operations','terrace'].includes(department))return;
    if(!this.isHome&&this.department===department)return;
    this.setPlayerActivity('idle');this.isHome=false;this.isNeighborhood=false;this.department=department;this.setRoomVisibility();this.stop();this.rebuildGrid();
    this.player.root.position.set(department==='studio'?0:0,.04,department==='studio'?6.35:4.5);this.player.root.rotation.y=Math.PI;
    this.cameraTarget.copy(this.player.root.position);this.resetCamera();this.setTime(this.time);if(department==='studio')this.refreshCoworkerRoutes();
  }
  public getDepartment(): Department { return this.department; }
  public getHomeStations(): Station[] { const stations=this.homeStations.map(s=>({...s}));if(this.cat?.visible)stations.push({id:'home-cat',name:'Miso',x:-.7,z:2.16,color:'#c69c72',hint:'A little company · 20 min'});stations.push({id:'home-projects',name:'My own projects',x:-1.4,z:4.5,color:'#82986d',hint:'Make something that belongs to you'});return [...stations,...this.shelfStations,{id:'home-window',name:'The window garden',x:1.56,z:-4.18,color:'#82966c',hint:'Your plants and personal projects'}]; }
  public getDepartmentStations(department: Department): Station[] { return (department==='studio'?[...STATIONS,STUDIO_ELEVATOR]:DEPARTMENT_STATIONS[department]).map(s=>({...s})); }
  public getActiveStations(): Station[] { return this.isNeighborhood?this.neighborhoodData.stations.map(s=>({...s})):this.isHome?this.getHomeStations():this.getDepartmentStations(this.department); }
  public setEveningArea(area:'home'|'neighborhood'){
    if(!this.isHome)return;const city=area==='neighborhood';if(city===this.isNeighborhood)return;
    this.setPlayerActivity('idle');this.isNeighborhood=city;this.setRoomVisibility();this.stop();this.rebuildGrid();
    this.player.root.position.set(city?0:-.5,.04,city?6:4.3);this.player.root.rotation.y=Math.PI;
    this.cameraTarget.copy(this.player.root.position);this.resetCamera();this.setTime(this.time);
  }
  public setEveningCast(person:string|null,venue:'cafe'|'park'|'bookshop'|null){
    const signature=`${person}/${venue}`;if(signature===this.eveningCastSignature)return;this.eveningCastSignature=signature;
    for(const [id,c] of this.eveningActors){c.root.visible=id===person&&!!venue;if(c.root.visible&&venue){const p=this.neighborhoodData.gatherings[venue];c.root.position.set(p.x+.72,.04,p.z);c.root.rotation.y=-Math.PI/2;}}
    this.markShadowsDirty();
  }
  private createHomeTools(){
    const prop=(id:HomePose,hand:THREE.Object3D)=>{const g=new THREE.Group();g.visible=false;hand.add(g);this.homeTools.set(id,g);return g;};
    const notebook=prop('sketch',this.player.leftArm);this.box(notebook,.05,-.46,.1,.36,.052,.42,'#ad795a');this.box(notebook,.05,-.45,.1,.33,.045,.39,'#eee3c8');
    const phone=prop('phone',this.player.rightArm);this.box(phone,0,-.47,.07,.12,.22,.032,'#364d4a');this.box(phone,0,-.46,.091,.105,.168,.009,'#97b4a4');
    const guitar=prop('music',this.player.body);this.sphere(guitar,.08,.8,.29,.24,'#b78353',[1.1,1.15,.37]);this.sphere(guitar,-.06,.91,.29,.17,'#b78353',[1,1,.42]);
    const neck=this.box(guitar,-.3,1.06,.29,.52,.067,.06,'#6b4736');neck.rotation.z=-.42;this.sphere(guitar,.045,.86,.374,.073,'#4a3a33',[1,1,.2]);
    const can=prop('garden',this.player.rightArm);this.cyl(can,0,-.48,.11,.105,.12,.21,'#738b80');this.rod(can,new THREE.Vector3(0,-.47,.11),new THREE.Vector3(.2,-.43,.23),.023,'#738b80');
    const spoon=prop('stir',this.player.rightArm);this.rod(spoon,new THREE.Vector3(0,-.47,.06),new THREE.Vector3(0,-.76,.12),.019,'#a67a4c');this.sphere(spoon,0,-.78,.12,.045,'#b58a59',[1,.5,1]);
  }
  public setGardenGrowth(stage:number){
    stage=Math.max(-1,Math.min(4,Math.floor(stage)));if(this.growth===stage)return;this.growth=stage;
    if(!this.growing.parent)this.personalHome.add(this.growing);
    this.growing.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});this.growing.clear();
    if(stage<0){this.markShadowsDirty();return;}
    for(let i=0;i<3;i++){const x=1.0+i*.43;this.cyl(this.growing,x,1.05,-5.44,.15,.11,.22,'#af775c');this.cyl(this.growing,x,1.16,-5.44,.13,.13,.022,'#725a42');
      for(let j=0;j<stage+1;j++){this.sphere(this.growing,x+Math.sin(j*2+i)*.07,1.19+j*.085,-5.43+Math.cos(j*2+i)*.04,.056+j*.009,j%2?'#72905b':'#8aab75',[1,1.5,.6]);}
    }
    this.markShadowsDirty();
  }
  public setPersonalHome(pet:boolean,bond:number,completed:string[]){
    this.catBond=bond;
    const signature=`${pet}/${completed.join('|')}`;if(signature===this.personalHomeSignature)return;this.personalHomeSignature=signature;
    if(!this.personalHome.parent)this.home.add(this.personalHome);
    if(pet&&!this.cat){
      const cat=new THREE.Group();cat.position.set(-.7,.07,1.5);this.personalHome.add(cat);this.cat=cat;
      this.sphere(cat,0,.3,0,.3,'#c6a17b',[1.35,.85,.75]);
      this.sphere(cat,.3,.44,.01,.2,'#c6a17b',[.9,1,.9]);
      this.sphere(cat,.42,.39,.07,.09,'#efdebd',[1,.6,1]);
      for(const z of [-.115,.12]){const ear=this.mesh(cat,new THREE.ConeGeometry(.08,.19,3),'#ad845f',.3,.63,z);ear.rotation.y=Math.PI/4;this.sphere(cat,.43,.49,z*.75,.026,'#394c35');}
      this.sphere(cat,.47,.4,.05,.023,'#8e6654');
      for(const x of [-.19,.2])for(const z of [-.12,.12])this.box(cat,x,.12,z,.1,.19,.1,'#b48f6c');
      this.catTail=this.cyl(cat,-.35,.41,0,.055,.065,.52,'#b99069',8);this.catTail.rotation.z=-.6;
      const station={id:'home-cat',name:'Miso',x:-.7,z:2.16,color:'#c69c72',hint:'A little company · 20 min'};
      cat.traverse(o=>{if(o instanceof THREE.Mesh){o.userData.station=station;this.picks.push(o);}});
      const bowl=this.cyl(this.personalHome,-1.18,.09,1.62,.18,.21,.13,'#6e8d77');bowl.name='miso-bowl';
    }
    if(this.cat)this.cat.visible=pet;const bowl=this.personalHome.getObjectByName('miso-bowl');if(bowl)bowl.visible=pet;
    for(const id of ['zine','garden','music','community'])if(!completed.includes(id)){const previous=this.home.getObjectByName(`made-${id}`);if(previous){previous.removeFromParent();previous.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});}}
    for(const id of completed){if(this.home.getObjectByName(`made-${id}`))continue;const object=new THREE.Group();object.name=`made-${id}`;this.personalHome.add(object);
      if(id==='garden'){/* setGardenGrowth renders the same plants from seed to harvest. */}
      else if(id==='music'){this.sphere(object,-6.75,.6,1.4,.28,'#ba8b55',[1,1.25,.4]);this.sphere(object,-6.75,.92,1.4,.2,'#ba8b55',[1,1,.5]);this.box(object,-6.75,1.23,1.4,.1,.6,.07,'#6e4c37');this.sphere(object,-6.75,.68,1.53,.08,'#53392e');}
      else {const x=id==='zine'?2.8:3.2;this.box(object,x,.61,1.28,.4,.07,.3,id==='zine'?'#d8a36d':'#9db087');const living=this.homeParts.get('living')?.group;if(living)living.add(object);}
    }
    this.markShadowsDirty();
  }
  public setMementos(items:string[]){
    const signature=[...items].sort().join('|');if(signature===this.mementoSignature)return;this.mementoSignature=signature;
    const old=new Set<THREE.BufferGeometry>();this.mementoGroup.traverse(o=>{if(o instanceof THREE.Mesh)old.add(o.geometry);});this.mementoGroup.clear();old.forEach(g=>g.dispose());
    for(const [i,id] of items.slice(0,13).entries()){const col=i%7,row=Math.floor(i/7),x=-6.55+col*.88,y=2.55-row*.83;const color=id.startsWith('craft')?'#dd966d':id.startsWith('connection')?'#9aae8b':id.startsWith('independence')?'#89aebc':'#c9b05f';
      this.box(this.mementoGroup,x,y,-5.82,.62,.69,.085,'#80664f',false);this.box(this.mementoGroup,x,y,-5.765,.5,.57,.024,'#f7eed8',false);
      this.box(this.mementoGroup,x-.08,y+.035,-5.74,.2,.25,.015,color,false);this.box(this.mementoGroup,x+.1,y-.08,-5.72,.14,.12,.015,'#526b68',false);
    }
    this.markShadowsDirty();
  }
  public setKeepsakes(who:Person[]){
    if(!this.shelfObjects.size&&!who.length)return;
    this.shelfStations=[];
    let changed=false;
    for(const [i,person] of CAST.entries()){
      let group=this.shelfObjects.get(person);
      if(!who.includes(person)){if(group&&group.visible){group.visible=false;changed=true;}continue;}
      const x=-1.84+i*1.04;
      const station:Station={id:'home-keepsake:'+person,name:STORIES[person].item,x,z:-3.36,color:'#d6aa78',hint:'Remember how it got here'};
      this.shelfStations.push(station);
      if(group){if(!group.visible){group.visible=true;changed=true;}continue;}
      changed=true;
      group=new THREE.Group();group.position.set(x,2.14,-5.45);this.personalHome.add(group);this.shelfObjects.set(person,group);
      this.box(group,0,0,0,.94,.09,.45,'#b68e62');
      if(person==='maya'){
        this.box(group,0,.36,.01,.65,.6,.055,'#785e45');this.box(group,0,.36,.05,.57,.5,.025,'#f7e7cb');
        for(const a of [-.13,.1]){this.box(group,a,.31,.081,.145,.105,.012,'#729087');const rim=this.mesh(group,new THREE.TorusGeometry(.044,.009,5,8),'#546c60',a+.079,.325,.088,false);rim.scale.x=.8;}
        this.box(group,0,.213,.081,.43,.014,.012,'#bd8e70');
      }else if(person==='theo'){
        const bowl=this.mesh(group,new THREE.LatheGeometry([new THREE.Vector2(.07,0),new THREE.Vector2(.16,.035),new THREE.Vector2(.29,.21),new THREE.Vector2(.265,.21),new THREE.Vector2(.13,.055),new THREE.Vector2(.06,.035)],16),'#7397a7',0,.065,.01);bowl.rotation.z=.12;
      }else if(person==='jules'){
        this.box(group,0,.255,0,.63,.40,.26,'#a87750');this.box(group,-.08,.255,.142,.32,.25,.025,'#544d42');for(let j=0;j<4;j++)this.box(group,-.08,.175+j*.05,.164,.28,.012,.012,'#c39b77');this.sphere(group,.18,.29,.149,.051,'#e8c173');this.box(group,0,.424,.14,.44,.025,.02,'#dbbc80');
        this.rod(group,new THREE.Vector3(.23,.44,0),new THREE.Vector3(.36,.69,-.02),.012,'#8d9c98');
      }else{
        this.box(group,0,.236,0,.64,.37,.09,'#596760');this.box(group,0,.265,.055,.54,.22,.017,'#dfbc76');
        for(const a of [-.14,.14]){const reel=this.mesh(group,new THREE.TorusGeometry(.049,.014,6,10),'#635446',a,.25,.075,false);reel.rotation.z=.3;}
        this.box(group,0,.13,.065,.24,.027,.012,'#d9caa4');
      }
      group.traverse(o=>{if(o instanceof THREE.Mesh){o.userData.station=station;this.picks.push(o);}});
    }
    if(changed)this.markShadowsDirty();
  }
  public startVisit(person:Person,station:'coffee'|'lounge'):boolean{
    if(this.isHome||this.department!=='studio'||this.visit)return false;
    const npc=this.npcs.find(n=>n.id===person),anchor=STATIONS.find(s=>s.id===station);if(!npc||!anchor)return false;
    const here=npc.root.position.clone();if(!this.isClear(here.x,here.z)){const i=this.nearestGrid(here.x,here.z);if(i<0)return false;here.copy(this.gridPoint(i));}
    const route=this.routeBetween(here,anchor.x-.65,anchor.z);if(!route||!this.goTo(anchor.x+.65,anchor.z))return false;
    npc.root.position.copy(here);this.visit={person,station,talking:false};npc.seated=false;npc.overheard=false;npc.route=route.path;npc.routeIndex=0;npc.arrivalYaw=Math.PI/2;
    this.markShadowsDirty();
    return true;
  }
  public finishVisitWalk(){
    if(!this.visit)return;
    const npc=this.npcs.find(n=>n.id===this.visit!.person),end=this.path.at(-1),other=npc?.route?.at(-1);
    if(end)this.player.root.position.copy(end);this.stop();
    if(npc){if(other)npc.root.position.copy(other);npc.route=undefined;npc.routeIndex=0;}
    this.markShadowsDirty();
  }
  public visitReady():boolean{
    if(!this.visit||this.path.length)return false;
    const npc=this.npcs.find(n=>n.id===this.visit!.person);
    if(!npc||npc.route?.length||this.player.root.position.distanceTo(npc.root.position)>2.15)return false;
    const a=this.player.root.position,b=npc.root.position;
    this.player.root.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);npc.root.rotation.y=Math.atan2(a.x-b.x,a.z-b.z);this.visit.talking=true;
    this.markShadowsDirty();
    return true;
  }
  public focusMoment(){
    if(this.rememberedCamera)return;
    this.rememberedCamera={mode:this.cameraMode,yaw:this.yaw,zoom:this.zoomLevel};
    this.yaw=.22;this.zoomLevel=1.65;this.setCameraMode('follow');
  }
  public finishVisit(){
    const v=this.visit;this.visit=null;
    if(v){const npc=this.npcs.find(n=>n.id===v.person);if(npc&&!this.isHome&&this.department==='studio')this.scheduleCoworker(npc);}
    if(this.rememberedCamera){const c=this.rememberedCamera;this.rememberedCamera=null;this.yaw=c.yaw;this.zoomLevel=c.zoom;this.setCameraMode(c.mode);}
  }
  public setFloorScene(view:ReturnType<FloorEngine['getSnapshot']>){
    const a=view.active;
    const upgrades=view.upgrades.filter(u=>u.owned).map(u=>u.id);
    const active=!this.isHome&&this.department==='studio';
    const nextSignature=`${a?.station??''}/${a?.target??''}/${a?.puzzle.kind??''}/${a?.assistant?'h':a?.step??''}/${!!a?.carrying}/${view.successes}/${view.tier}/${upgrades.join(',')}/${active}`;
    this.floorVisual={incident:a?{station:a.station,target:a.target,kind:a.puzzle.kind,status:a.assistant?'helper':a.step===0?'collect':a.step===1?'deliver':'repair',remaining:a.remaining}:null,carrying:!!a?.carrying,completed:view.successes,tier:view.tier,upgrades,active};
    if(nextSignature!==this.floorVisualSignature){this.floorVisualSignature=nextSignature;this.markShadowsDirty();}
  }
  public capturePhoto():Promise<Blob>{this.renderer.render(this.scene,this.camera);return new Promise((resolve,reject)=>this.canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Scene capture failed')),'image/png'));}
  public setCameraMode(mode: CameraMode) {
    if(mode!=='overhead'&&mode!=='follow')return;
    this.cameraMode=mode;this.camera=mode==='follow'?(this.renderer instanceof SoftwareRenderer?this.softwareFollowCamera:this.followCamera):this.overheadCamera;
    if(mode==='follow')this.cameraTarget.copy(this.player.root.position).y=1.0;
    this.positionCamera(true);
  }
  public getCameraMode(): CameraMode { return this.cameraMode; }
  public setPlayerActivity(activity: PlayerActivity) {
    if(!['idle','typing','coffee','carry','rest','repair','sketch','phone','music','garden','pet','stir'].includes(activity)||activity===this.playerActivity)return;
    if(this.standingPosition){this.player.root.position.copy(this.standingPosition);this.standingPosition=null;}
    this.playerActivity=activity;for(const [pose,prop] of this.homeTools)prop.visible=pose===activity;
    if(this.isHome&&!this.isNeighborhood&&['pet','garden','stir'].includes(activity)){const p=this.player.root.position,to=activity==='pet'?[-.7,1.5]:activity==='garden'?[1.56,-5.44]:[4.1,-4.85];this.player.root.rotation.y=Math.atan2(to[0]-p.x,to[1]-p.z);}
    this.playerMug.visible=activity==='coffee';this.playerFolder.visible=activity==='carry';
    if(activity==='repair'&&this.floorVisual.incident){
      const anchors:Record<string,[number,number]>={desk:[-4.8,-.5],printer:[9.13,-.2],meeting:[6.4,-4.28],archive:[.05,-7.89],coffee:[-9.65,7.3],water:[-10.72,1.6]};
      const target=anchors[this.floorVisual.incident.target||this.floorVisual.incident.station];if(target){const p=this.player.root.position;this.player.root.rotation.y=Math.atan2(target[0]-p.x,target[1]-p.z);}
    }
    this.player.body.rotation.set(0,0,0);this.player.leftArm.rotation.z=0;this.player.rightArm.rotation.z=0;
    if(activity==='typing'&&!this.isHome){
      const position=this.department==='operations'?new THREE.Vector3(-4.2,.04,.28):new THREE.Vector3(-4.8,.04,.64);
      if(this.department!=='terrace'&&this.player.root.position.distanceTo(position)<3.5){this.standingPosition=this.player.root.position.clone();this.player.root.position.copy(position);this.player.root.rotation.y=Math.PI;this.stop();}
    }
    if(['rest','sketch','phone','music'].includes(activity)&&this.isHome&&!this.isNeighborhood){
      const seat=this.transformedHomePoint('living',3.1,3.52);this.standingPosition=this.player.root.position.clone();this.player.root.position.set(seat.x,.14,seat.z);this.player.root.rotation.y=Math.PI+(this.homeParts.get('living')?.group.rotation.y??0);this.stop();
    } else if(activity==='rest'&&!this.isHome&&this.department==='terrace'){
      this.standingPosition=this.player.root.position.clone();this.player.root.position.set(-.8,.06,-4.73);this.player.root.rotation.y=0;this.stop();
    } else if(activity==='rest'&&!this.isHome&&this.department==='studio'){
      const lounge=STATIONS.find(s=>s.id==='lounge')!;
      if(Math.hypot(this.player.root.position.x-lounge.x,this.player.root.position.z-lounge.z)<3.8){this.standingPosition=this.player.root.position.clone();this.player.root.position.set(6.12,.14,7.29);this.player.root.rotation.y=Math.PI;this.stop();}
    }
    this.markShadowsDirty();
  }
  public setCoworkerRoutines(routines: CoworkerRoutine[]) {
    if(!Array.isArray(routines))return;
    for(const routine of routines){const npc=this.npcs.find(n=>n.id===routine.id.toLowerCase());if(!npc)continue;
      const signature=`${routine.station}/${routine.activity}/${routine.mood}`;if(npc.routineSignature===signature)continue;
      const scheduleChanged=npc.routine?.station!==routine.station||npc.routine?.activity!==routine.activity;
      npc.routine={...routine};npc.routineSignature=signature;
      if(npc.moodMarker){npc.moodMarker.visible=true;const mood=String(routine.mood).toLowerCase();(npc.moodMarker.material as THREE.MeshBasicMaterial).color.set(/stress|tense|overload|overwhelm|frustrat|tired|worr|anxious|guard|drain/i.test(mood)?'#d98c6a':/happy|bright|energ|inspir|proud|support|content|encourag/i.test(mood)?'#9fc488':'#92b4c1');}
      // Remember schedule changes during a conversation without restarting its route.
      if(scheduleChanged&&!npc.overheard&&!this.isHome&&this.department==='studio')this.scheduleCoworker(npc);
    }
  }
  public setOverheardScene(encounter: OverheardScene | null) {
    const ids = encounter && Array.isArray(encounter.participants)
      ? [...new Set(encounter.participants.filter(id => typeof id === 'string').map(id => id.toLowerCase()))] : [];
    const valid = encounter && typeof encounter.id === 'string' && encounter.id.length > 0
      && ['coffee', 'lounge', 'archive', 'meeting', 'water'].includes(encounter.station)
      && ids.length === 2 && ids.every(id => this.npcs.some(npc => npc.id === id && npc.id !== 'visitor'));
    const scene = valid ? { id: encounter.id, station: encounter.station, participants: ids } : null;
    const signature = scene ? `${scene.id}/${scene.station}/${scene.participants.join('/')}` : '';
    if (signature === this.overheardSignature) return;
    const changed = new Set([...(this.overheardScene?.participants ?? []), ...(scene?.participants ?? [])]);
    this.overheardScene = scene; this.overheardSignature = signature;
    for (const npc of this.npcs) if (changed.has(npc.id)) {
      if (npc.speechMarker) npc.speechMarker.visible = false;
      if (!this.isHome && this.department === 'studio') this.scheduleCoworker(npc);
      else { npc.route = undefined; npc.routeIndex = 0; npc.overheard = false; }
    }
  }
  private refreshCoworkerRoutes(){for(const npc of this.npcs)if(npc.id!=='visitor')this.scheduleCoworker(npc);}
  private scheduleCoworker(npc: NPC){
    if(this.visit?.person===npc.id)return;
    const routine=npc.routine??{id:npc.id,station:npc.id,activity:'Working',mood:'Focused'};
    const index=this.npcs.indexOf(npc);const station=STATIONS.find(s=>s.id===routine.station)??STATIONS[0];
    const floorHelp=/Helping on the floor/.test(routine.activity);
    const ownDesk=!floorHelp&&(routine.station===npc.id||routine.station==='desk'||routine.station==='boss');
    const encounter=this.overheardScene,participant=encounter?.participants.indexOf(npc.id)??-1;
    npc.overheard=participant>=0;
    let x=station.x,z=station.z;
    if(ownDesk){x=npc.origin.x;z=npc.origin.z;}
    else if(floorHelp){x=station.x+.5;z=station.z;}
    else if(routine.station==='meeting'){x=4.8+(index%3)*1.6;z=index<3?-2.45:-6.02;}
    else if(routine.station==='lounge'){x=4.3+(index%3)*1.4;z=3.82+Math.floor(index/3)*.5;}
    else if(routine.station==='coffee'){x=-9.75+(index%4)*.95;z=5.55-Math.floor(index/4)*.55;}
    else{x+=Math.sin(index*2.1)*.7;z+=Math.cos(index*2.1)*.5;}
    if(encounter&&participant>=0){
      const anchor=STATIONS.find(s=>s.id===encounter.station)!;
      // The original interaction point stays open between the two colleagues.
      // These offsets fit all five station aisles; normal pathfinding still validates them.
      x=anchor.x+(participant===0?-.72:.72);z=anchor.z;
    }
    const current=npc.root.position;
    if(!this.isClear(current.x,current.z)){const nearest=this.nearestGrid(current.x,current.z);if(nearest>=0)current.copy(this.gridPoint(nearest));}
    const result=this.routeBetween(current.clone(),x,z);npc.route=result?.path; npc.routeIndex=0;
    npc.seated=!npc.overheard&&ownDesk&&npc.seatedAtOrigin;
    npc.arrivalYaw=npc.overheard?(participant===0?Math.PI/2:-Math.PI/2):ownDesk?(npc.id==='morgan'?0:Math.PI):routine.station==='meeting'?(z>-4?Math.PI:0):routine.station==='lounge'?0:routine.station==='coffee'?0:undefined;
  }
  public getCoworkerPosition(id: string): {x:number;z:number;station:string;activity:string;mood:string|number;department:Department}|null {
    const npc=this.npcs.find(n=>n.id===(id==='boss'?'morgan':id.toLowerCase()));if(!npc)return null;
    return{x:npc.root.position.x,z:npc.root.position.z,station:npc.overheard?this.overheardScene!.station:npc.routine?.station??'desk',activity:npc.overheard?(npc.route?.length?'Joining a conversation':'In a quiet conversation'):npc.routine?.activity??'Working',mood:npc.routine?.mood??'Focused',department:'studio'};
  }
  public getCoworkerStation(id: string): Station|null {
    const npc=this.npcs.find(n=>n.id===(id==='boss'?'morgan':id.toLowerCase()));if(!npc||npc.id==='visitor')return null;
    if(npc.id==='morgan')return{...STATIONS.find(s=>s.id==='boss')!,x:npc.root.position.x,z:npc.root.position.z};
    const names:Record<string,string>={maya:'Maya',theo:'Theo',jules:'Jules',morgan:'Morgan',leon:'Leon'};
    return{id:`npc:${npc.id}`,name:names[npc.id]??npc.id,x:npc.root.position.x,z:npc.root.position.z,color:`#${npc.shirt.color.getHexString()}`,hint:npc.overheard?'In a quiet conversation':npc.routine?.activity??'Catch up with a colleague'};
  }
  public getCoworkerDeskStation(id: string): Station|null {
    const tell=this.coworkerDeskTells.get(id),npc=this.npcs.find(n=>n.id===id);
    if(!tell||!npc||!tell.pick.visible)return null;
    const names:Record<string,string>={maya:'Maya',theo:'Theo',jules:'Jules'};
    return{id:`desk-npc:${id}`,name:`${names[id]??id}’s empty desk`,x:tell.standX,z:tell.standZ,color:`#${npc.shirt.color.getHexString()}`,hint:'See why they stepped away'};
  }
  private addCoworkerDeskTell(parent: THREE.Object3D, id: string, x: number, z: number, standX: number, standZ: number) {
    const g = new THREE.Group(); g.userData.keep = true; parent.add(g);
    const screenDim = this.box(g, x - .14, 1.72, z - .282, 1.07, .58, .016, new THREE.MeshBasicMaterial({ color: '#3b4f4a' }), false);
    screenDim.visible = false;
    const note = this.box(g, x - .18, 1.132, z - .02, .34, .016, .24, new THREE.MeshStandardMaterial({ color: '#f3ebd3', roughness: .9 }), false);
    note.rotation.y = .14; note.visible = false;
    const pick = this.box(g, x, .95, z, 2.75, 1.65, 1.5, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), false);
    pick.userData.deskNpcId = id; pick.visible = false; this.picks.push(pick);
    this.coworkerDeskTells.set(id, { screenDim, note, pick, standX, standZ });
  }

  /** Static geometry is merged per material, reducing hundreds of desk/plant meshes to dozens of draws. */
  private bake(root: THREE.Group) {
    // Keep each convex primitive separate for the CPU painter; GPU rendering still
    // merges static geometry to minimise draw calls.
    if (this.renderer instanceof SoftwareRenderer) return;
    root.updateMatrixWorld(true);
    const groups = new Map<string, { material: THREE.Material; geometries: THREE.BufferGeometry[]; cast: boolean; backdrop: boolean }>();
    const removals: THREE.Mesh[] = [];
    root.traverse(obj => {
      if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
      let p: THREE.Object3D | null = obj, backdrop = false;
      while (p && p !== root) { if (p.userData.keep) return; backdrop ||= !!p.userData.softwareBackdrop; p = p.parent; }
      const geometry = obj.geometry.clone(); geometry.applyMatrix4(obj.matrixWorld);
      // All procedural primitive types share position, normal and UV attributes.
      const key = obj.material.uuid + (backdrop ? '/backdrop' : '/interior');
      const bucket = groups.get(key) ?? { material: obj.material, geometries: [] as THREE.BufferGeometry[], cast: false, backdrop };
      bucket.geometries.push(geometry); bucket.cast ||= obj.castShadow; groups.set(key, bucket); removals.push(obj);
    });
    for (const value of groups.values()) {
      const merged = mergeGeometries(value.geometries, false);
      if (merged) { const mesh = new THREE.Mesh(merged, value.material); mesh.castShadow = value.cast; mesh.receiveShadow = true; mesh.userData.softwareBackdrop = value.backdrop; root.add(mesh); }
      for (const g of value.geometries) g.dispose();
    }
    for (const mesh of removals) { mesh.geometry.dispose(); mesh.removeFromParent(); }
  }
  private makeStation(station: Station, parent = this.office, volumeShape?: number[]) {
    const ringMat = new THREE.MeshBasicMaterial({ color: station.color, transparent: true, opacity: .62, depthWrite: false, side: THREE.DoubleSide });
    const ring = this.mesh(parent, new THREE.RingGeometry(.31, .37, 40), ringMat, station.x, .095, station.z, false); ring.rotation.x = -Math.PI / 2; ring.userData.keep = true;
    const dot = this.mesh(parent, new THREE.OctahedronGeometry(.10), new THREE.MeshStandardMaterial({ color: station.color, emissive: station.color, emissiveIntensity: .12, roughness: .6 }), station.x, .34, station.z, false);
    this.rings.push({ station, ring, dot });
    const volumes: Record<string, number[]> = {
      desk: [-4.8, -.5, 2.9, 1.6, 2.2], coffee: [-8.25, 7.35, 5, 1.8, 1.9], water: [-10.72, 1.6, 1, 1, 2.1],
      printer: [9.35, -.2, 2.5, 1.4, 1.7], meeting: [6.4, -4.25, 4.8, 2.6, 1.5], lounge: [7.8, 6.6, 3.2, 3.7, 1.3],
      archive: [-.2, -7.89, 4.8, .9, 2.3], boss: [-8.75, -6.23, 3.8, 1.6, 1.8], exit: [0, 7.7, 3.2, 1.5, .25],
    };
    const v = volumeShape ?? volumes[station.id] ?? [station.x, station.z, 1, 1, .45];
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const volume = this.box(parent, v[0], v[4] / 2, v[1], v[2], v[4], v[3], mat, false); volume.userData.station = station; this.picks.push(volume);
    const markerPick = this.cyl(parent, station.x, .21, station.z, .57, .57, .4, station.color); markerPick.material = mat; markerPick.castShadow = false; markerPick.userData.station = station; this.picks.push(markerPick);
  }
  private character(color: string, skin: string, hair: string, seed: number, casual=false): Character {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const shirt = new THREE.MeshStandardMaterial({ color, roughness: .95 });
    const torso = this.box(body, 0, 1.0, 0, .49, .54, .3, shirt); torso.geometry.translate(0, .01, 0);
    this.box(body, 0, .76, 0, .46, .09, .31, '#45514a');
    this.cyl(body, 0, 1.34, 0, .072, .077, .12, skin, 8);
    this.sphere(body, 0, 1.56, 0, .225, skin, [.86, 1.09, .85]);
    this.sphere(body, 0, 1.697, -.045, .211, hair, [.98, .6, .92]);
    this.box(body, 0, 1.6, -.176, .32, .24, .075, hair);
    if (seed % 3 === 1) { this.sphere(body, .19, 1.59, -.11, .12, hair); this.sphere(body, -.19, 1.59, -.11, .12, hair); }
    if (seed % 3 === 2) this.sphere(body, 0, 1.56, -.25, .13, hair);
    this.box(body, -.075, 1.57, .178, .03, .034, .014, '#34332e', false); this.box(body, .075, 1.57, .178, .03, .034, .014, '#34332e', false);
    this.box(body, 0, 1.505, .2, .043, .045, .043, skin, false);
    this.box(body, 0, 1.449, .18, .065, .015, .012, '#a16e54', false);
    if (seed === 3 || seed === 0) {
      for (const x of [-.079, .079]) { const glasses = this.mesh(body, new THREE.TorusGeometry(.064, .01, 4, 10), '#4b4e41', x, 1.57, .202, false); glasses.scale.y = .82; }
      this.box(body, 0, 1.573, .207, .032, .012, .015, '#4b4e41', false);
    }
    // Collar, lanyard and a tiny portrait badge are legible even at diorama scale.
    for (const sign of [-1, 1]) { const collar = this.box(body, sign * .078, 1.243, .159, .1, .075, .024, PALETTE.cream, false); collar.rotation.z = sign * -.28; }
    if(!casual){for (const sign of [-1, 1]) { const lanyard = this.box(body, sign * .047, 1.119, .169, .018, .19, .011, '#e6c66f', false); lanyard.rotation.z = sign * -.19; }
    this.box(body, 0, 1.003, .179, .125, .145, .018, PALETTE.cream, false);
    this.box(body, -.025, 1.025, .192, .043, .052, .01, '#86a794', false);
    }
    const leftLeg = new THREE.Group(), rightLeg = new THREE.Group(), leftKnee = new THREE.Group(), rightKnee = new THREE.Group(), leftArm = new THREE.Group(), rightArm = new THREE.Group();
    leftLeg.position.set(-.13, .75, 0); rightLeg.position.set(.13, .75, 0);
    leftArm.position.set(-.29, 1.23, 0); rightArm.position.set(.29, 1.23, 0); body.add(leftLeg, rightLeg, leftArm, rightArm);
    for (const [leg,knee] of [[leftLeg,leftKnee],[rightLeg,rightKnee]]) {
      this.box(leg,0,-.165,0,.185,.33,.23,'#46534d');knee.position.y=-.33;leg.add(knee);
      this.box(knee,0,-.15,0,.175,.3,.22,'#46534d');this.box(knee,0,-.34,.07,.22,.13,.36,'#eee4d1');this.box(knee,0,-.4,.075,.23,.035,.38,'#6b7063');
    }
    for (const arm of [leftArm, rightArm]) { this.box(arm, 0, -.17, 0, .145, .31, .22, shirt); this.box(arm, 0, -.375, .015, .115, .16, .16, skin); this.sphere(arm, 0, -.465, .027, .073, skin, [.8, 1, 1]); }
    const shadow = this.mesh(root, new THREE.CircleGeometry(.37, 28), new THREE.MeshBasicMaterial({ color: '#314139', transparent: true, opacity: .17, depthWrite: false }), 0, .015, 0, false); shadow.rotation.x = -Math.PI / 2;
    return { root, body, leftLeg, rightLeg, leftKnee, rightKnee, leftArm, rightArm, shirt, phase: seed * 1.74 };
  }
  private addNPC(x: number, z: number, color: string, skin: string, hair: string, seated: boolean, seed: number): NPC {
    const c = this.character(color, skin, hair, seed);
    c.root.position.set(x, .045, z); c.root.rotation.y = seed===3?0:Math.PI;
    c.seated = seated;
    if (seated) { c.body.position.y = -.08; c.leftLeg.rotation.x = c.rightLeg.rotation.x = -Math.PI/2; c.leftKnee.rotation.x = c.rightKnee.rotation.x = Math.PI/2; c.leftArm.rotation.x = c.rightArm.rotation.x = -.85; }
    const npc: NPC = { ...c, id: ['maya','theo','jules','morgan','leon','visitor'][seed] ?? `visitor-${seed}`, origin: c.root.position.clone(), routeIndex: 0, speed: 1.45, seatedAtOrigin: seated };
    const moodMarker = this.mesh(c.root, new THREE.OctahedronGeometry(.075), new THREE.MeshBasicMaterial({ color: '#8ebfa4' }), 0, 2.02, 0, false);
    moodMarker.visible = false; npc.moodMarker = moodMarker;
    if(seed<5){
      const speech=new THREE.Group(),ink=new THREE.MeshBasicMaterial({color:PALETTE.cream});
      // Build once and reuse; polling encounters never allocates meshes or textures.
      for(let dot=0;dot<3;dot++)this.mesh(speech,new THREE.SphereGeometry(.055,8,6),ink,(dot-1)*.155,0,0,false);
      speech.position.y=2.1;speech.visible=false;c.root.add(speech);npc.speechMarker=speech;
    }
    const mug = new THREE.Group(); this.mug(mug, 0, -.47, .045, PALETTE.cream); c.rightArm.add(mug); mug.visible = false; npc.mug = mug;
    const folder = new THREE.Group(); this.box(folder, .04, -.33, .075, .36, .51, .06, '#d6b57b'); c.leftArm.add(folder); folder.visible = false; npc.folder = folder;
    if(seed<5){const pick=this.box(c.root,0,.98,0,.77,1.9,.7,new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}),false);pick.userData.npcId=npc.id;this.picks.push(pick);}
    this.office.add(c.root); this.npcs.push(npc); return npc;
  }
  private makeTargetMarker() {
    const mat = new THREE.MeshBasicMaterial({ color: '#f0a35e', transparent: true, opacity: .75, side: THREE.DoubleSide, depthWrite: false });
    const ring = this.mesh(this.targetMarker, new THREE.RingGeometry(.12, .2, 28), mat, 0, .09, 0, false); ring.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; this.box(this.targetMarker, Math.cos(a) * .3, .1, Math.sin(a) * .3, .065, .012, .065, mat, false); }
    this.targetMarker.visible = false; this.scene.add(this.targetMarker);
  }

  private rebuildGrid() {
    this.minX = this.isNeighborhood?-11.4:this.isHome ? -7.03 : this.department === 'studio' ? -11.4 : -8.5; this.maxX = -this.minX;
    this.minZ = this.isNeighborhood?-8.4:this.isHome ? -5.66 : this.department === 'studio' ? -8.4 : -5.7; this.maxZ = this.isNeighborhood?8.4:this.isHome ? 5.65 : this.department === 'studio' ? 8.4 : 5.7;
    this.cols = Math.floor((this.maxX - this.minX) / this.cell) + 1; this.rows = Math.floor((this.maxZ - this.minZ) / this.cell) + 1;
    this.grid = Array.from({ length: this.cols * this.rows }, (_, id) => {
      const x = this.minX + (id % this.cols) * this.cell, z = this.minZ + Math.floor(id / this.cols) * this.cell;
      return this.isClear(x, z);
    });
  }
  private isClear(x: number, z: number) {
    const r = .26;
    return x >= this.minX + r && x <= this.maxX - r && z >= this.minZ + r && z <= this.maxZ - r && !this.obstacles.some(o => Math.abs(x - o.x) < o.w / 2 + r && Math.abs(z - o.z) < o.d / 2 + r);
  }
  private lineClear(a: THREE.Vector3, b: THREE.Vector3) {
    const steps = Math.ceil(a.distanceTo(b) / .14);
    for (let i = 1; i <= steps; i++) { const t = i / steps; if (!this.isClear(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false; }
    return true;
  }
  private gridPoint(id: number) { return new THREE.Vector3(this.minX + id % this.cols * this.cell, .04, this.minZ + Math.floor(id / this.cols) * this.cell); }
  private nearestGrid(x: number, z: number) {
    const cx = Math.round((x - this.minX) / this.cell), cz = Math.round((z - this.minZ) / this.cell);
    let found = -1, dist = Infinity;
    for (let rz = -5; rz <= 5; rz++) for (let rx = -5; rx <= 5; rx++) {
      const ix = cx + rx, iz = cz + rz; if (ix < 0 || iz < 0 || ix >= this.cols || iz >= this.rows) continue;
      const id = iz * this.cols + ix; if (!this.grid[id]) continue;
      const p = this.gridPoint(id), d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < dist) { found = id; dist = d; }
    }
    return found;
  }
  private routeBetween(start: THREE.Vector3, x: number, z: number): { path: THREE.Vector3[]; dest: THREE.Vector3 } | null {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    let route: THREE.Vector3[] = [];
    let dest = new THREE.Vector3(THREE.MathUtils.clamp(x, this.minX + .3, this.maxX - .3), .04, THREE.MathUtils.clamp(z, this.minZ + .3, this.maxZ - .3));
    if (!this.isClear(dest.x, dest.z)) { const id = this.nearestGrid(dest.x, dest.z); if (id < 0) return null; dest = this.gridPoint(id); }
    if (this.lineClear(start, dest)) route = [dest];
    else {
      const startId = this.nearestGrid(start.x, start.z), endId = this.nearestGrid(dest.x, dest.z);
      if (startId < 0 || endId < 0) return null;
      const open = new Set<number>([startId]), came = new Map<number, number>(), g = new Map<number, number>([[startId, 0]]), f = new Map<number, number>();
      const ex = endId % this.cols, ez = Math.floor(endId / this.cols);
      const heuristic = (id: number) => Math.hypot(id % this.cols - ex, Math.floor(id / this.cols) - ez);
      f.set(startId, heuristic(startId)); let reached = false;
      while (open.size) {
        let current = -1, lowest = Infinity; for (const id of open) { const val = f.get(id) ?? Infinity; if (val < lowest) { lowest = val; current = id; } }
        if (current === endId) { reached = true; break; } if (current < 0) break;
        open.delete(current); const cx = current % this.cols, cz = Math.floor(current / this.cols);
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= this.cols || nz >= this.rows) continue;
          const next = nz * this.cols + nx; if (!this.grid[next]) continue;
          if (dx && dz && (!this.grid[cz * this.cols + nx] || !this.grid[nz * this.cols + cx])) continue;
          const score = (g.get(current) ?? Infinity) + (dx && dz ? Math.SQRT2 : 1);
          if (score < (g.get(next) ?? Infinity)) { came.set(next, current); g.set(next, score); f.set(next, score + heuristic(next)); open.add(next); }
        }
      }
      if (!reached) return null;
      const raw: THREE.Vector3[] = [dest]; let curr = endId;
      while (curr !== startId) { raw.unshift(this.gridPoint(curr)); curr = came.get(curr)!; }
      const path: THREE.Vector3[] = []; let origin = start, index = 0;
      while (index < raw.length) { let far = index; while (far + 1 < raw.length && this.lineClear(origin, raw[far + 1])) far++; path.push(raw[far]); origin = raw[far]; index = far + 1; }
      route = path;
    }
    return { path: route, dest };
  }
  public goTo(x: number, z: number): boolean {
    if (this.playerActivity === 'typing' || this.playerActivity === 'rest') this.setPlayerActivity('idle');
    const result = this.routeBetween(this.player.root.position.clone(), x, z);
    if (!result) return false;
    this.path = result.path; this.targetMarker.position.copy(result.dest); this.targetMarker.visible = true; this.markerLife = 1.2; return true;
  }
  public manualMove(dx: number, dz: number, dt: number) {
    if (!Number.isFinite(dx + dz + dt)) return;
    this.path = []; this.targetMarker.visible = false;
    const len = Math.hypot(dx, dz); if (len < .01) return;
    if (this.playerActivity === 'typing' || this.playerActivity === 'rest') this.setPlayerActivity('idle');
    const distance = Math.min(.1, Math.max(0, dt)) * 3.9 / Math.max(1, len);
    const p = this.player.root.position, oldX = p.x, oldZ = p.z;
    // Axis sliding lets the player steer smoothly around furniture instead of sticking to edges.
    if (this.isClear(p.x + dx * distance, p.z)) p.x += dx * distance;
    if (this.isClear(p.x, p.z + dz * distance)) p.z += dz * distance;
    if (Math.hypot(p.x - oldX, p.z - oldZ) > .0001) { this.player.root.rotation.y = Math.atan2(p.x - oldX, p.z - oldZ); this.playerMoving = true; }
  }
  public screenMovement(dx: number, dz: number): { x: number; z: number } {
    return { x: Math.cos(this.yaw) * dx + Math.sin(this.yaw) * dz, z: -Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz };
  }
  public stop() { this.path = []; this.playerMoving = false; this.targetMarker.visible = false; }
  public pick(clientX: number, clientY: number): { station?: Station; x: number; z: number } | null {
    const rect = this.canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return null;
    this.pointer.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    {
      this.scene.updateMatrixWorld(true);
      const visiblePicks = this.picks.filter(object => { let p: THREE.Object3D | null = object; while (p) { if (!p.visible) return false; p = p.parent; } return true; });
      const hits = this.raycaster.intersectObjects(visiblePicks, false);
      if (hits.length) { const hit=hits[0].object;const station: Station|null = hit.userData.npcId?this.getCoworkerStation(hit.userData.npcId):hit.userData.deskNpcId?this.getCoworkerDeskStation(hit.userData.deskNpcId):hit.userData.station; if(station)return { station, x: station.x, z: station.z }; }
    }
    const pos = new THREE.Vector3(); if (!this.raycaster.ray.intersectPlane(this.floorPlane, pos)) return null;
    if (pos.x < this.minX || pos.x > this.maxX || pos.z < this.minZ || pos.z > this.maxZ) return null;
    { const nearby = this.getActiveStations().find(s => Math.hypot(s.x - pos.x, s.z - pos.z) < .7); if (nearby) return { station: nearby, x: nearby.x, z: nearby.z }; }
    return { x: pos.x, z: pos.z };
  }
  public nearestStation(): Station | null {
    const p = this.player.root.position; let nearest: Station | null = null, dist = 1.8;
    const stations=this.getActiveStations();
    if(!this.isHome&&this.department==='studio'){
      for(const npc of this.npcs){const station=this.getCoworkerStation(npc.id);if(station)stations.push(station);}
      for(const id of this.coworkerDeskTells.keys()){const desk=this.getCoworkerDeskStation(id);if(desk)stations.push(desk);}
    }
    for (const s of stations) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < dist) { dist = d; nearest = s; } }
    return nearest;
  }
  public getPlayerPosition() { return { x: this.player.root.position.x, z: this.player.root.position.z }; }
  public getWalkDestination(){const p=this.path.at(-1);return p?{x:p.x,z:p.z}:null;}
  public setPlayerColor(hex: string) { if (/^#[\da-f]{6}$/i.test(hex)) this.player.shirt.color.set(hex); }
  public setTime(minute: number) {
    const nextTime = Number.isFinite(minute) ? minute : 540;
    if (nextTime === this.lastTimeMinute && this.isHome === this.lastTimeHome && this.isNeighborhood === this.lastTimeNeighborhood) return;
    this.lastTimeMinute = nextTime; this.lastTimeHome = this.isHome; this.lastTimeNeighborhood = this.isNeighborhood;
    this.time = nextTime;
    const afternoon = THREE.MathUtils.clamp((this.time - 750) / 400, 0, 1);
    this.sun.color.set(this.isHome ? '#ffc38b' : '#fff0ca').lerp(new THREE.Color('#ffbc83'), this.isHome ? .3 : afternoon * .5);
    this.sun.intensity = this.isHome ? 2.1 : 3.3 - afternoon * .65;
    const sx = 2 + afternoon * 12, sy = 19 - afternoon * 4, sz = -11 + afternoon * 3;
    const sunMoved = Math.abs(this.sun.position.x - sx) > 1e-5 || Math.abs(this.sun.position.y - sy) > 1e-5 || Math.abs(this.sun.position.z - sz) > 1e-5;
    if (sunMoved) {
      this.sun.position.set(sx, sy, sz);
      this.markShadowsDirty();
    }
    this.ambient.intensity = this.isHome ? 2.0 : 2.5;
    const nextFogMode:'office'|'home'|'neighborhood'=this.isNeighborhood?'neighborhood':this.isHome?'home':'office';
    if(nextFogMode!==this.fogMode){
      this.fogMode=nextFogMode;
      this.scene.fog=nextFogMode==='neighborhood'?this.neighborhoodFog:nextFogMode==='home'?this.homeFog:null;
    }
    if(this.isNeighborhood){const night=THREE.MathUtils.clamp((this.time-1080)/240,0,1);this.sun.color.set('#ffc990');this.sun.intensity=2.1-night*.7;this.ambient.color.set('#a8c3de');this.ambient.groundColor.set('#747c6c');this.ambient.intensity=1.8;}
    else if(this.isHome){this.ambient.color.set('#ffeede');this.ambient.groundColor.set('#7d7569');}
    else{this.ambient.color.set('#fff7e7');this.ambient.groundColor.set('#738d82');}
    for (const hands of this.clockHands) { hands.children[0].rotation.z = -(this.time % 720) / 720 * Math.PI * 2; hands.children[1].rotation.z = -(this.time % 60) / 60 * Math.PI * 2; }
  }
  public setHome(home: boolean) {
    if (this.isHome === home&&!(this.isNeighborhood&&!home)) return;
    this.setPlayerActivity('idle'); this.isHome = home;this.isNeighborhood=false; if (!home) this.department = 'studio';
    this.setRoomVisibility();
    this.player.root.position.set(home ? -.5 : -3.4, .04, home ? 2.8 : 3.5); this.player.root.rotation.y = Math.PI;
    this.stop(); this.rebuildGrid(); this.cameraTarget.set(0, .6, 0); this.resetCamera(); this.setTime(this.time);
    if (!home) this.refreshCoworkerRoutes();
  }
  public setDecor(items: string[]) {
    const signature = [...new Set(items)].sort().join('|');
    if (signature === this.decorSignature) return;
    this.decorSignature = signature; this.storedDecor = [...items];
    for (const group of [this.decor, this.homeDecor, this.bedDecor, this.kitchenDecor]) {
      group.traverse(obj => { if (obj instanceof THREE.Mesh) obj.geometry.dispose(); });
      group.clear();
    }
    // Upgrade identifiers can be descriptive; unknown skill purchases need no visual change.
    if (items.some(i => /plant|green/i.test(i))) this.plant(this.decor, -5.94, -.89, 1.15, .55, PALETTE.orange);
    if (items.some(i => /lamp|light/i.test(i))) {
      this.cyl(this.decor, -5.97, 1.17, -.07, .15, .15, .05, PALETTE.gold);
      this.rod(this.decor, new THREE.Vector3(-5.97, 1.18, -.07), new THREE.Vector3(-5.97, 1.75, -.07), .026, PALETTE.gold);
      this.cyl(this.decor, -5.97, 1.76, -.07, .1, .24, .19, PALETTE.forest);
    }
    if (items.some(i => /monitor|screen|keyboard|setup/i.test(i))) { const g = new THREE.Group(); g.position.set(-3.89, 1.13, -.75); g.scale.setScalar(.63); g.rotation.y = -.2; this.decor.add(g); this.monitor(g, 0, 0, 0, true); }
    if (items.some(i => /chair|ergonomic/i.test(i))) this.box(this.decor, -4.8, 1.03, .99, .55, .4, .05, PALETTE.orange);
    if (items.some(i => /art|poster|rug/i.test(i))) { this.rug(this.decor, -4.8, 1.45, 2.15, 1.52, '#d9ba77', '#b4a270'); }
    if (items.includes('headphones')) {
      const band = this.mesh(this.decor, new THREE.TorusGeometry(.16, .026, 6, 16, Math.PI), PALETTE.forest, -5.52, 1.25, -.19); band.rotation.z = .22;
      for (const x of [-5.675, -5.365]) this.box(this.decor, x, 1.25, -.19, .08, .15, .13, PALETTE.orange);
    }
    if (items.includes('bed')) {
      this.box(this.bedDecor, -4.65, 1.065, -.97, 3.065, .11, .7, '#cb915f');
      for (let i = 0; i < 14; i++) this.box(this.bedDecor, -6.04 + i * .214, 1.126, -.97, .025, .016, .69, '#ddb98a', false);
      const cushion = this.box(this.bedDecor, -4.65, 1.23, -4.03, .75, .57, .26, '#d8ac67'); cushion.rotation.x = -.2;
      const bolster = this.cyl(this.bedDecor, -4.65, 1.15, -3.66, .16, .16, 1.44, '#b57c53'); bolster.rotation.z = Math.PI / 2;
    }
    if (items.includes('kitchen')) {
      const h = this.kitchenDecor;
      this.box(h, 5.12, 1.264, -4.59, .76, .06, .73, PALETTE.oakDark);
      for (let i = 0; i < 3; i++) this.sphere(h, 4.95 + i * .13, 1.36, -4.65 + (i % 2) * .12, .095, i % 2 ? '#c6ae57' : '#de8c55');
      this.box(h, 5.29, 1.32, -4.45, .035, .02, .3, '#7e9286');
      this.cyl(h, 4.4, 1.45, -5.15, .25, .23, .34, PALETTE.forest);
      this.cyl(h, 4.4, 1.635, -5.15, .265, .265, .035, PALETTE.gold);
      this.sphere(h, 4.4, 1.68, -5.15, .055, PALETTE.forest);
      this.rod(h, new THREE.Vector3(4.12, 1.49, -5.15), new THREE.Vector3(4.01, 1.49, -5.15), .035, PALETTE.gold);
      this.rod(h, new THREE.Vector3(4.67, 1.49, -5.15), new THREE.Vector3(4.79, 1.49, -5.15), .035, PALETTE.gold);
      this.cyl(h, 6.75, 1.43, -5.01, .115, .105, .36, '#cf9b69');
      for (let i = 0; i < 3; i++) { this.rod(h, new THREE.Vector3(6.72 + i * .04, 1.42, -5.01), new THREE.Vector3(6.63 + i * .1, 1.94, -5.01), .02, PALETTE.oakDark); this.sphere(h, 6.63 + i * .1, 1.94, -5.01, .053, PALETTE.oakDark, [1, 1.6, .5]); }
    }
    if (items.includes('bike')) {
      const g = new THREE.Group(); g.position.set(-6.53, .04, 2.04); g.rotation.z = -.075; this.homeDecor.add(g);
      for (const z of [-.83, .83]) {
        const wheel = this.mesh(g, new THREE.TorusGeometry(.45, .045, 8, 28), '#37483e', 0, .47, z); wheel.rotation.y = Math.PI / 2;
        const rim = this.mesh(g, new THREE.TorusGeometry(.408, .014, 5, 28), '#b9c1ad', 0, .47, z); rim.rotation.y = Math.PI / 2;
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; this.rod(g, new THREE.Vector3(0, .47, z), new THREE.Vector3(0, .47 + Math.cos(a) * .41, z + Math.sin(a) * .41), .008, '#c9ccbb'); }
        this.sphere(g, 0, .47, z, .062, PALETTE.gold);
      }
      const a = new THREE.Vector3(0, .47, -.83), b = new THREE.Vector3(0, .43, -.02), c = new THREE.Vector3(0, 1.05, -.38), d = new THREE.Vector3(0, 1.04, .6), e = new THREE.Vector3(0, .47, .83);
      for (const [from, to] of [[a,b],[b,c],[c,a],[c,d],[d,b],[d,e]]) this.rod(g, from, to, .032, PALETTE.orange);
      this.rod(g, c, new THREE.Vector3(0, 1.24, -.45), .026, PALETTE.steel);
      this.box(g, 0, 1.24, -.47, .22, .07, .36, PALETTE.forest);
      this.rod(g, d, new THREE.Vector3(0, 1.33, .56), .028, PALETTE.steel);
      this.rod(g, new THREE.Vector3(-.26, 1.33, .56), new THREE.Vector3(.26, 1.33, .56), .028, PALETTE.forest);
      this.rod(g, new THREE.Vector3(-.19, .45, -.03), new THREE.Vector3(.19, .45, -.03), .019, PALETTE.steel);
      this.box(g, -.19, .45, -.03, .14, .035, .14, PALETTE.forest); this.box(g, .19, .45, -.03, .14, .035, .14, PALETTE.forest);
      this.box(g, 0, 1.11, .92, .51, .31, .4, '#cba97c');
      for (let i = 0; i < 4; i++) this.box(g, -.24 + i * .16, 1.12, 1.13, .025, .27, .02, '#967d59');
    }
    this.markShadowsDirty();
  }
  public rotate(amount: number) { if (Number.isFinite(amount)) this.yaw += amount; this.positionCamera(true); }
  public zoom(amount: number) { if (Number.isFinite(amount)) this.zoomLevel = THREE.MathUtils.clamp(this.zoomLevel + amount, .6, 2.4); this.positionCamera(true); }
  public resetCamera() { this.yaw = .72; this.zoomLevel = 1; this.positionCamera(true); }
  public resize() {
    const r = this.canvas.getBoundingClientRect(); this.width = Math.max(1, r.width || this.canvas.clientWidth); this.height = Math.max(1, r.height || this.canvas.clientHeight);
    this.renderer.setSize(this.width, this.height, false); this.positionCamera(true);
  }
  private positionCamera(immediate: boolean) {
    const aspect = this.width / this.height;
    if (immediate) {
      if (this.cameraMode === 'follow') this.cameraTarget.set(this.player.root.position.x, 1.0, this.player.root.position.z);
      else if (aspect >= .85 && this.zoomLevel < 1.3) this.cameraTarget.set(0, .65, 0);
    } else if (
      this.lastCamValid &&
      this.lastCamMode === this.cameraMode &&
      this.lastCamWidth === this.width &&
      this.lastCamHeight === this.height &&
      this.lastCamZoom === this.zoomLevel &&
      this.lastCamYaw === this.yaw &&
      this.lastCamTargetX === this.cameraTarget.x &&
      this.lastCamTargetY === this.cameraTarget.y &&
      this.lastCamTargetZ === this.cameraTarget.z &&
      this.lastCamHome === this.isHome &&
      this.lastCamNeighborhood === this.isNeighborhood &&
      this.lastCamDepartment === this.department
    ) {
      return;
    }
    this.lastCamValid = true;
    this.lastCamMode = this.cameraMode;
    this.lastCamWidth = this.width;
    this.lastCamHeight = this.height;
    this.lastCamZoom = this.zoomLevel;
    this.lastCamYaw = this.yaw;
    this.lastCamTargetX = this.cameraTarget.x;
    this.lastCamTargetY = this.cameraTarget.y;
    this.lastCamTargetZ = this.cameraTarget.z;
    this.lastCamHome = this.isHome;
    this.lastCamNeighborhood = this.isNeighborhood;
    this.lastCamDepartment = this.department;
    if(this.cameraMode==='follow'&&this.renderer instanceof SoftwareRenderer){
      // Canvas2D uses a painter, so large near-clipped perspective surfaces can
      // obscure foreground objects. Its close view uses the stable cutaway
      // projection while retaining player tracking, orbit and zoom controls.
      const camera=this.softwareFollowCamera,vertical=(aspect<.85?6.2:5.4)/Math.sqrt(this.zoomLevel);
      camera.left=-vertical*aspect;camera.right=vertical*aspect;camera.top=vertical;camera.bottom=-vertical;camera.zoom=1;
      camera.position.set(this.cameraTarget.x+Math.sin(this.yaw)*30,this.cameraTarget.y+23,this.cameraTarget.z+Math.cos(this.yaw)*30);
      camera.lookAt(this.cameraTarget);camera.updateProjectionMatrix();camera.updateMatrixWorld();return;
    }
    if(this.cameraMode==='follow'){
      const camera=this.followCamera;camera.aspect=aspect;camera.zoom=1;
      // Explicit orbit-follow boundary: turning changes the viewing direction,
      // while movement remains relative to that direction on both input devices.
      const distance=8.7/Math.sqrt(this.zoomLevel),height=5.5/Math.sqrt(this.zoomLevel);
      camera.position.set(this.cameraTarget.x+Math.sin(this.yaw)*distance,this.cameraTarget.y+height,this.cameraTarget.z+Math.cos(this.yaw)*distance);
      // Keep the camera inside the two tall cutaway walls when orbiting behind them.
      if(this.department!=='terrace'||this.isHome){camera.position.x=Math.max(this.minX+.15,camera.position.x);camera.position.z=Math.max(this.minZ+.15,camera.position.z);}
      camera.lookAt(this.cameraTarget);camera.updateProjectionMatrix();camera.updateMatrixWorld();return;
    }
    const camera=this.overheadCamera;
    const size = this.isNeighborhood?14.2:this.isHome ? 9.6 : this.department==='studio'?14.2:11.4;
    const vertical = aspect < .85 ? size * .8 : Math.max(size * .66, size / Math.max(aspect, .1) * 1.09);
    camera.left = -vertical * aspect; camera.right = vertical * aspect; camera.top = vertical; camera.bottom = -vertical;
    camera.zoom = this.zoomLevel;
    const distance = 34, height = 29;
    camera.position.set(this.cameraTarget.x + Math.sin(this.yaw) * distance, this.cameraTarget.y + height, this.cameraTarget.z + Math.cos(this.yaw) * distance);
    camera.lookAt(this.cameraTarget); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  private animateCharacter(character:Character,dt:number,time:number,moving:boolean,activity:PlayerActivity,seated=false,talking=false,carryingCase=false){
    const wave=Math.sin(time*11+character.phase),idle=Math.sin(time*1.7+character.phase),blend=1-Math.exp(-dt*14);
    const repair=activity==='repair'&&!moving,sit=seated&&!moving,typing=activity==='typing'&&!moving;
    const pose=(object:THREE.Object3D,axis:'x'|'y'|'z',value:number)=>{object.rotation[axis]=THREE.MathUtils.lerp(object.rotation[axis],value,blend);};
    pose(character.leftLeg,'x',sit?-Math.PI/2:moving?wave*.55:0);
    pose(character.rightLeg,'x',sit?-Math.PI/2:moving?-wave*.55:0);
    pose(character.leftKnee,'x',sit?Math.PI/2:moving?Math.max(0,-wave)*.5:0);
    pose(character.rightKnee,'x',sit?Math.PI/2:moving?Math.max(0,wave)*.5:0);
    for(const knee of[character.leftKnee,character.rightKnee])knee.scale.y=THREE.MathUtils.lerp(knee.scale.y,sit?1.48:1,blend);
    let left=moving?-wave*.46:idle*.025,right=moving?wave*.46:-idle*.025;
    if(typing){left=-1.3+Math.sin(time*10+character.phase)*.065;right=-1.3+Math.sin(time*11+character.phase)*.055;}
    if(activity==='carry'){if(carryingCase)right=.06;else left=-.72+idle*.02;}
    if(activity==='coffee'){const sip=Math.pow(Math.max(0,Math.sin(time*.9+character.phase)),5);right=-.95-sip*1.25;}
    if(activity==='rest'&&!moving){left=-.2;right=-.2;}
    if(!moving){
      if(activity==='sketch'){left=-.98;right=-1.04+Math.sin(time*7)*.12;}
      if(activity==='phone'){right=-2.25+idle*.025;left=-.18;}
      if(activity==='music'){left=-1.0;right=-.82+Math.sin(time*8)*.14;}
      if(activity==='garden'){right=-1.15+Math.sin(time*2)*.23;left=-.42;}
      if(activity==='pet'){right=-.65+Math.sin(time*3)*.22;left=-.3;}
      if(activity==='stir'){right=-1.11+Math.sin(time*4)*.16;left=-.75;}
    }
    if(repair){left=-1.0+Math.sin(time*5)*.09;right=-1.35+Math.sin(time*9)*.14;}
    if(talking&&!moving){left=-.24+Math.sin(time*1.8+character.phase)*.11;right=-.62+Math.sin(time*2.3+character.phase)*.24;}
    pose(character.leftArm,'x',left);pose(character.rightArm,'x',right);
    pose(character.leftArm,'z',activity==='carry'&&!carryingCase?-.1:talking?-.13:0);pose(character.rightArm,'z',activity==='coffee'?.14:talking?.2:0);
    character.body.position.y=THREE.MathUtils.lerp(character.body.position.y,sit?-.08+idle*.004:moving?Math.abs(wave)*.035:idle*.007,blend);
    character.body.position.z=THREE.MathUtils.lerp(character.body.position.z,typing?.1:0,blend);
    pose(character.body,'x',activity==='pet'?.72:activity==='garden'?.2:repair?.24:typing?.07:activity==='rest'&&sit?-.05:0);pose(character.body,'y',moving?0:Math.sin(time*.5+character.phase)*.015);
  }
  public project(x: number, y: number, z: number) {
    const p = new THREE.Vector3(x, y, z).project(this.camera); return { x: (p.x * .5 + .5) * this.width, y: (-p.y * .5 + .5) * this.height };
  }
  public update(dt: number, time: number, active: boolean) {
    if (this.disposed) return;
    dt = Math.min(.1, Math.max(0, dt));
    if(this.cat?.visible&&this.isHome&&!this.isNeighborhood){this.cat.rotation.y=Math.sin(time*.12)*.35+(this.catBond>60?.15:0);if(this.catTail)this.catTail.rotation.z=-.6+Math.sin(time*1.4)*.2;this.cat.scale.y=1+Math.sin(time*2)*.012;}
    let moving = this.playerMoving; this.playerMoving = false;
    let shadowsDirty = moving;
    if (active && this.path.length) {
      const target = this.path[0], p = this.player.root.position, d = Math.hypot(target.x - p.x, target.z - p.z);
      if (d < .075) { p.x = target.x; p.z = target.z; this.path.shift(); shadowsDirty = true; }
      else { const distance = Math.min(d, dt * 3.55), dx = (target.x - p.x) / d, dz = (target.z - p.z) / d; p.x += dx * distance; p.z += dz * distance; this.player.root.rotation.y = Math.atan2(dx, dz); moving = true; shadowsDirty = true; }
    }
    this.animateCharacter(this.player,dt,time,moving,this.playerActivity,!!this.standingPosition,!!this.visit?.talking&&Math.sin(time)<0,this.floorVisual.carrying);
    if(this.isNeighborhood)for(const c of this.eveningActors.values())if(c.root.visible){const p=this.player.root.position;c.root.rotation.y=Math.atan2(p.x-c.root.position.x,p.z-c.root.position.z);this.animateCharacter(c,dt,time,false,'idle',false,Math.sin(time*.4)>0);}
    if(this.isNeighborhood)for(const c of this.cityResidents){if(active){const z=2+Math.cos(time*.13)*3.8;c.root.rotation.y=z<c.root.position.z?Math.PI:0;c.root.position.z=z;shadowsDirty=true;}this.animateCharacter(c,dt,time,active,'idle');}
    if (!this.isHome && this.department==='studio') for (const npc of this.npcs) {
      let walking=false;
      if (npc.route?.length && active) {
        const target=npc.route[npc.routeIndex],p=npc.root.position,d=Math.hypot(target.x-p.x,target.z-p.z);
        if(d<.06){p.x=target.x;p.z=target.z;npc.routeIndex++;if(npc.routeIndex>=npc.route.length){npc.route=undefined;npc.routeIndex=0;if(npc.arrivalYaw!==undefined)npc.root.rotation.y=npc.arrivalYaw;}shadowsDirty=true;}
        else{const step=Math.min(d,dt*npc.speed),dx=(target.x-p.x)/d,dz=(target.z-p.z)/d;p.x+=dx*step;p.z+=dz*step;npc.root.rotation.y=Math.atan2(dx,dz);walking=true;shadowsDirty=true;}
      }
      const routine=npc.routine,atRest=!npc.route?.length;
      const partner=npc.overheard?this.npcs.find(other=>other.id!==npc.id&&this.overheardScene?.participants.includes(other.id)):undefined;
      const talking=!!partner&&atRest&&!partner.route?.length&&npc.root.position.distanceTo(partner.root.position)<2.1;
      if(talking){const p=partner!.root.position;npc.root.rotation.y=Math.atan2(p.x-npc.root.position.x,p.z-npc.root.position.z);}
      const visiting=this.visit?.person===npc.id;
      const helping=!visiting&&!!routine&&/Helping on the floor/.test(routine.activity);
      const coffee=atRest&&(visiting?this.visit!.station==='coffee':!helping&&!npc.overheard&&(routine?.station==='coffee'||routine?.station==='water'));
      const carry=!visiting&&!npc.overheard&&!coffee&&(walking||/file|deliver|handover|source/i.test(routine?.activity??''));
      const activity:PlayerActivity=helping&&!walking?'repair':coffee?'coffee':carry?'carry':npc.seated&&atRest?'typing':'idle';
      if(npc.mug)npc.mug.visible=coffee;if(npc.folder)npc.folder.visible=carry;
      const speaking=!!(visiting&&this.visit?.talking)||talking&&(Math.floor(time/3.2)%2===(this.overheardScene?.participants.indexOf(npc.id)??0));
      this.animateCharacter(npc,dt,time,walking,activity,!!npc.seated&&atRest,speaking);
      if(npc.speechMarker){
        npc.speechMarker.visible=speaking;npc.speechMarker.position.y=2.12+Math.sin(time*2+npc.phase)*.025;
        npc.speechMarker.quaternion.copy(npc.root.quaternion).invert().multiply(this.camera.quaternion);
      }
      if(npc.moodMarker){npc.moodMarker.visible=!!npc.routine&&!talking;npc.moodMarker.position.y=2.03+Math.sin(time*1.4+npc.phase)*.035;npc.moodMarker.rotation.y=time*.5;}
      const tell=this.coworkerDeskTells.get(npc.id);
      if(tell){
        const away=npc.root.position.distanceTo(npc.origin)>1.25;
        tell.screenDim.visible=away;tell.note.visible=away;tell.pick.visible=away;
        if(away){
          const strained=/stress|tense|overload|overwhelm|frustrat|tired|worr|anxious|guard|drain/i.test(String(npc.routine?.mood??''));
          (tell.note.material as THREE.MeshStandardMaterial).color.set(strained?'#dfa487':'#f3ebd3');
        }
      }
    }
    if(!this.isHome&&this.department==='operations')for(const worker of this.departmentWorkers)this.animateCharacter(worker,dt,time,false,'typing',true);
    for (const { station, ring, dot } of this.rings) {
      const nearby = Math.hypot(station.x - this.player.root.position.x, station.z - this.player.root.position.z) < 1.8;
      const selected = nearby || station.id === this.hoverStation;
      (ring.material as THREE.MeshBasicMaterial).opacity = selected ? .95 : .42;
      ring.scale.setScalar(selected ? 1.18 + Math.sin(time * 3) * .035 : 1);
      dot.position.y = .34 + Math.sin(time * 2 + station.x) * .06; dot.rotation.y = time * .55; dot.scale.setScalar(selected ? 1.35 : 1);
    }
    if (this.targetMarker.visible) { this.markerLife -= dt; this.targetMarker.rotation.y += dt * .9; if (!this.path.length && this.markerLife <= 0) this.targetMarker.visible = false; }
    const follow = this.width / this.height < .85 || this.zoomLevel >= 1.3;
    if (this.cameraMode === 'follow') this.cameraFocusScratch.set(this.player.root.position.x, 1.0, this.player.root.position.z);
    else if (follow) this.cameraFocusScratch.set(this.player.root.position.x * .79, .65, this.player.root.position.z * .79);
    else this.cameraFocusScratch.set(0, .65, 0);
    if (this.cameraTarget.distanceToSquared(this.cameraFocusScratch) > 1e-8) {
      this.cameraTarget.lerp(this.cameraFocusScratch, 1 - Math.exp(-dt * 3));
      if (this.cameraTarget.distanceToSquared(this.cameraFocusScratch) <= 1e-8) this.cameraTarget.copy(this.cameraFocusScratch);
    }
    this.positionCamera(false);
    this.floorVisual.active=!this.isHome&&this.department==='studio';this.floorProps.update(this.floorVisual,time);this.playerFolder.visible=this.playerActivity==='carry'&&!(this.floorVisual.carrying&&this.floorVisual.active);
    if (shadowsDirty) this.markShadowsDirty();
    this.renderer.render(this.scene, this.camera);
  }
  public dispose() {
    this.disposed = true; this.canvas.removeEventListener('pointermove', this.pointerMove); this.canvas.removeEventListener('pointerleave', this.pointerLeave);
    const geometry = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
    this.scene.traverse(obj => { if (obj instanceof THREE.Mesh) { geometry.add(obj.geometry); if (Array.isArray(obj.material)) obj.material.forEach(m => materials.add(m)); else materials.add(obj.material); } });
    geometry.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); this.textures.forEach(t => t.dispose()); this.renderer.dispose();
  }
}
