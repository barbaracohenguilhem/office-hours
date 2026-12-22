import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SoftwareRenderer } from './software-renderer.ts';
import type { StudioSnapshot, StudioFurniture, StudioFurnitureKind, StudioWorker, StudioSession, StudioProject } from './studio-contract.ts';
import type { StudioStoryView } from './studio-stories-contract.ts';
import { getStudioStoryViews, getActiveStudioMoment } from './studio-stories.ts';
import { studioEmptyDeskStory } from './studio-world-voice.ts';

const CELL = 1.7;
const SIZES: Record<StudioFurnitureKind, [number, number]> = { desk:[2,1],meeting:[2,2],server:[1,1],lounge:[2,1],coffee:[1,1],plant:[1,1] };
const xOf = (col:number) => (col-4.5)*CELL;
const zOf = (row:number) => (row-3.5)*CELL;
const clamp = (n:number,min:number,max:number) => Math.max(min,Math.min(max,n));
const hash = (s:string) => [...s].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);
type Cell = {col:number;row:number};
type WorkerVisual = {root:THREE.Group; body:THREE.Group; head:THREE.Group; leftArm:THREE.Group;rightArm:THREE.Group;leftLeg:THREE.Group;rightLeg:THREE.Group;cup:THREE.Group;book:THREE.Group;phone:THREE.Group;portfolio:THREE.Group;working:boolean;holding:boolean;shadow:THREE.Mesh; data:StudioWorker; path:THREE.Vector3[]; destination:string; activity:string; wait:number; sitting:boolean; targetYaw:number;arrivalYaw:number;session:StudioSession|null; story:StudioStoryView|null; storyArrivalBy:number; sessionArrivalBy:number; sessionRouteSpeed:number; phase:number;};
type FurnitureVisual = {root:THREE.Group; screens:THREE.Mesh[]; leaves:THREE.Group[]; vacatedProp?:THREE.Group; lampGlow?:THREE.Mesh; data:StudioFurniture};
export interface StudioPick {col:number;row:number;furnitureId?:string;workerId?:string;keepsakeShelf?:boolean;}
export interface StudioWorkerLabel {id:string;x:number;y:number;activity:string;progress:number;}
export interface StudioProductionBoardLabel {x:number;y:number;label:string;}
export interface StudioEmptyDeskLabel {furnitureId:string;x:number;y:number;label:string;kind:'resigned'|'rival'|'dismissed';}
export interface StudioAtmosphere {label:string;period:'morning'|'afternoon'|'evening';weather:'clear'|'rain';}
type StoryStage = {view:StudioStoryView;slots:Cell[];center:THREE.Vector3};
type CameraState = {focus:THREE.Vector3;angle:number;elevation:number;zoom:number};
type ProductionCardSlot = {canvas:HTMLCanvasElement;ctx:CanvasRenderingContext2D;texture:THREE.CanvasTexture;material:THREE.MeshBasicMaterial;mesh:THREE.Mesh;signature:string;};
type ProductionRowPool = {
  title:ProductionCardSlot|null;
  subtitle:ProductionCardSlot|null;
  legacy:ProductionCardSlot|null;
  legacyTrack:THREE.Mesh|null;
  legacyFill:THREE.Mesh|null;
  stages:(ProductionCardSlot|null)[];
  stageTracks:(THREE.Mesh|null)[];
  stageFills:(THREE.Mesh|null)[];
};

/** Original, deliberately low-poly studio diorama. Game rules live exclusively in StudioEngine. */
export class StudioScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-16,16,11,-11,.1,180);
  readonly renderer: THREE.WebGLRenderer | SoftwareRenderer;
  private world = new THREE.Group();
  private canopy = new THREE.Group();
  private furniture = new Map<string,FurnitureVisual>();
  private workers = new Map<string,WorkerVisual>();
  private floorTiles:THREE.Mesh[] = [];
  private construction = new THREE.Group();
  private leaseRails = new THREE.Group();
  private grid = new THREE.Group();
  private ghost:THREE.Group|null = null;
  private ghostKind:StudioFurnitureKind|null = null;
  private ghostMaterial = new THREE.MeshBasicMaterial({color:'#e9fa6e',transparent:true,opacity:.48,depthWrite:false});
  private selection = new THREE.Group();
  private selected:string|null = null;
  private selectionCorners:THREE.Mesh[]=[];
  private snapshot:StudioSnapshot|null = null;
  private boxGeo = new THREE.BoxGeometry(1,1,1);
  private cylinderGeo = new THREE.CylinderGeometry(1,1,1,8);
  private sphereGeo = new THREE.SphereGeometry(1,8,5);
  private coneGeo = new THREE.ConeGeometry(1,1,7);
  private sharedGeometries = new Set<THREE.BufferGeometry>([this.boxGeo,this.cylinderGeo,this.sphereGeo,this.coneGeo]);
  private floorInstanced:THREE.InstancedMesh|null = null;
  private cityWindowsInstanced:THREE.InstancedMesh|null = null;
  private rainInstanced:THREE.InstancedMesh|null = null;
  private instanceDummy = new THREE.Object3D();
  private instanceColor = new THREE.Color();
  private productionEmptySlots:(ProductionCardSlot|null)[] = [null,null];
  private productionRowPools:ProductionRowPool[] = Array.from({length:3},()=>({title:null,subtitle:null,legacy:null,legacyTrack:null,legacyFill:null,stages:[null,null,null],stageTracks:[null,null,null],stageFills:[null,null,null]}));
  private materials = new Map<string,THREE.MeshStandardMaterial|THREE.MeshBasicMaterial>();
  private textures:THREE.Texture[]=[];
  private raycaster = new THREE.Raycaster();
  private rayPlane = new THREE.Plane(new THREE.Vector3(0,1,0),-.03);
  private rayHit = new THREE.Vector3();
  private projection = new THREE.Vector3();
  private width=1; private height=1;
  private angle=.77; private elevation=1.02; private cameraZoom=1;
  private focus = new THREE.Vector3(-.65,.5,-.45);
  private blocked = new Set<string>();
  private buildMode=false;
  private time=0;
  private disposed=false;
  private expansion=-1;
  private lights:THREE.Mesh[]=[];
  private deliveryTokens:THREE.Group[]=[];
  private clientTiles:THREE.Mesh[]=[];
  private sessionSlots=new Map<string,Cell[]>();
  private productionBoard=new THREE.Group();
  private productionCards=new THREE.Group();
  private productionBoardKey='';
  private productionBoardLabel='Open production board';
  private sun=new THREE.DirectionalLight('#ffeac1',3.1);
  private hemisphere=new THREE.HemisphereLight('#fff5dc','#738687',2.4);
  private fill=new THREE.DirectionalLight('#d6eff1',1);
  private sky:THREE.Mesh|null=null;
  private cityWindows:THREE.Mesh[]=[];
  private sunlight=new THREE.Group();
  private sunPatches:THREE.Mesh[]=[];
  private rain=new THREE.Group();
  private rainDrops:THREE.Mesh[]=[];
  private atmosphere:StudioAtmosphere={label:'Morning light',period:'morning',weather:'clear'};
  private atmosphereKey='';
  private storyViews:StudioStoryView[]=[];
  private storyStages=new Map<string,StoryStage>();
  private focusedStory:StudioStoryView|null=null;
  private visitor:WorkerVisual|null=null;
  private visitorKey='';
  private savedCamera:CameraState|null=null;
  private cameraTarget:CameraState|null=null;
  private storyFraming=0;
  private memoryDisplay=new THREE.Group();
  private memoryKey='';
  private keepsakeShelfGroup=new THREE.Group();
  private keepsakeShelfKey='';
  private shelfGlow:THREE.Mesh|null=null;
  private woodTileMat:THREE.MeshStandardMaterial|null=null;
  private woodTileAltMat:THREE.MeshStandardMaterial|null=null;
  private brickMat:THREE.MeshStandardMaterial|null=null;
  private envRT:THREE.WebGLRenderTarget|null=null;
  private rimLight=new THREE.DirectionalLight('#fff2d6',0.85);
  private reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  private motionQuery=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  private motionChanged=(event:MediaQueryListEvent)=>{this.reducedMotion=event.matches;};
  private contextLost = (event:Event) => {event.preventDefault();this.canvas.dataset.context='lost';};
  private contextRestored = () => {delete this.canvas.dataset.context;this.resize();};

  private canvas:HTMLCanvasElement;
  constructor(canvas:HTMLCanvasElement) {
    this.canvas=canvas;
    const attrs:WebGLContextAttributes={antialias:true,alpha:false,powerPreference:'high-performance'};
    let gl:WebGL2RenderingContext|null=null;
    try { gl=canvas.getContext('webgl2',attrs); } catch { /* Canvas rendering remains available. */ }
    if(gl) this.renderer=new THREE.WebGLRenderer({canvas,context:gl,...attrs});
    else this.renderer=new SoftwareRenderer(canvas);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.15;
    this.renderer.shadowMap.enabled=!(this.renderer instanceof SoftwareRenderer);
    this.renderer.shadowMap.type=THREE.PCFShadowMap;
    this.scene.background=new THREE.Color('#d9e0db');
    this.scene.fog=new THREE.Fog('#d9e0db',38,84);
    if(this.renderer instanceof THREE.WebGLRenderer){
      const gl=this.renderer.getContext();
      const dbg=gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr=dbg?String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)||''):'';
      const isSoftwareGl=/swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr);
      if(!isSoftwareGl){
        const pmrem=new THREE.PMREMGenerator(this.renderer);
        const roomEnv=new RoomEnvironment();
        this.envRT=pmrem.fromScene(roomEnv,0.04);
        this.scene.environment=this.envRT.texture;
        this.scene.environmentIntensity=0.38;
        roomEnv.dispose();
        pmrem.dispose();
      }
    }
    this.scene.add(this.hemisphere);
    const sun=this.sun;
    sun.position.set(-7,20,-6);sun.castShadow=true;
    sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-16,right:16,top:13,bottom:-13,near:.5,far:60});
    sun.shadow.normalBias=.04;sun.shadow.bias=-.0001;sun.shadow.radius=2.5;this.scene.add(sun);
    this.fill.position.set(13,8,12);this.scene.add(this.fill);
    this.rimLight.position.set(4,12,-14);this.scene.add(this.rimLight);
    this.scene.add(this.world);
    this.buildProceduralMaterials();
    this.buildArchitecture();
    this.buildAtmosphere();
    this.buildProductionBoard();
    this.world.add(this.grid,this.construction,this.leaseRails,this.selection);
    this.buildGrid();this.grid.visible=false;
    for(let i=0;i<8;i++) this.selectionCorners.push(this.box(this.selection,.48,.035,.055,0,.12,0,'#eef778',true));
    this.selection.visible=false;
    this.canvas.addEventListener('webglcontextlost',this.contextLost);
    this.canvas.addEventListener('webglcontextrestored',this.contextRestored);
    this.motionQuery?.addEventListener('change',this.motionChanged);
    this.resize();
  }
  private buildProceduralMaterials() {
    const maxAniso=Math.min(4,this.renderer.capabilities.getMaxAnisotropy());
    const makeWood=(base:string,grain:string,seam:string)=>{
      const c=document.createElement('canvas');c.width=256;c.height=256;const ctx=c.getContext('2d')!;
      ctx.fillStyle=base;ctx.fillRect(0,0,256,256);
      for(let i=0;i<4;i++){
        const y=i*64;
        ctx.fillStyle=i%2===0?'rgba(255,248,230,0.06)':'rgba(85,55,30,0.045)';
        ctx.fillRect(0,y,256,64);
        ctx.strokeStyle=grain;ctx.globalAlpha=0.22;ctx.lineWidth=1.5;
        for(let g=0;g<9;g++){
          ctx.beginPath();const gy=y+6+g*6.2;ctx.moveTo(0,gy);
          ctx.bezierCurveTo(85,gy+Math.sin(i+g)*2.2,170,gy-Math.cos(i*2+g)*2,256,gy);ctx.stroke();
        }
        ctx.globalAlpha=1;ctx.fillStyle=seam;ctx.fillRect(0,y,256,2);
      }
      ctx.fillStyle=seam;ctx.globalAlpha=0.35;ctx.fillRect(126,0,2,64);ctx.fillRect(62,64,2,64);ctx.fillRect(190,128,2,64);ctx.fillRect(102,192,2,64);
      const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=maxAniso;this.textures.push(t);
      return new THREE.MeshStandardMaterial({map:t,roughness:.76,metalness:.03});
    };
    this.woodTileMat=makeWood('#cca97c','#9c754b','#8e6942');
    this.woodTileAltMat=makeWood('#c5a072','#966e46','#85603a');
    const bc=document.createElement('canvas');bc.width=256;bc.height=256;const bctx=bc.getContext('2d')!;
    bctx.fillStyle='#d2ad8e';bctx.fillRect(0,0,256,256);
    const bh=32,bw=64;
    for(let row=0;row<8;row++){
      const ox=row%2?bw/2:0;
      for(let col=-1;col<5;col++){
        const shade=['#b47f65','#ae7960','#b9856c','#a9745b'][(row*3+col+8)%4];
        bctx.fillStyle=shade;bctx.fillRect(col*bw+ox+2,row*bh+2,bw-4,bh-4);
        bctx.fillStyle='rgba(255,235,215,0.08)';bctx.fillRect(col*bw+ox+2,row*bh+2,bw-4,4);
      }
    }
    const bt=new THREE.CanvasTexture(bc);bt.colorSpace=THREE.SRGBColorSpace;bt.wrapS=bt.wrapT=THREE.RepeatWrapping;bt.repeat.set(3,1);bt.anisotropy=maxAniso;this.textures.push(bt);
    this.brickMat=new THREE.MeshStandardMaterial({map:bt,roughness:.88,metalness:.02});
  }
  private material(color:string,basic=false) {
    const key=`${color}/${basic}`;
    if(!this.materials.has(key))this.materials.set(key,basic?new THREE.MeshBasicMaterial({color}):new THREE.MeshStandardMaterial({color,roughness:.83,metalness:.02}));
    return this.materials.get(key)!;
  }
  private box(parent:THREE.Object3D,w:number,h:number,d:number,x:number,y:number,z:number,color:string,basic=false) {
    const mesh=new THREE.Mesh(this.boxGeo,this.material(color,basic));mesh.scale.set(w,h,d);mesh.position.set(x,y,z);mesh.castShadow=h>.12;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  private cylinder(parent:THREE.Object3D,r:number,h:number,x:number,y:number,z:number,color:string) {
    const mesh=new THREE.Mesh(this.cylinderGeo,this.material(color));mesh.scale.set(r,h,r);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  private sphere(parent:THREE.Object3D,rx:number,ry:number,rz:number,x:number,y:number,z:number,color:string) {
    const mesh=new THREE.Mesh(this.sphereGeo,this.material(color));mesh.scale.set(rx,ry,rz);mesh.position.set(x,y,z);mesh.castShadow=true;parent.add(mesh);return mesh;
  }
  private label(parent:THREE.Object3D,text:string,w:number,h:number,x:number,y:number,z:number,background='#213b43',color='#eef4c6',fontSize=64,tracked=true) {
    const c=document.createElement('canvas');c.width=768;c.height=Math.round(768*h/w);
    const ctx=c.getContext('2d')!;ctx.fillStyle=background;ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle=color;ctx.textBaseline='middle';ctx.font=`700 ${fontSize}px Arial, sans-serif`;ctx.fillText(text,32,c.height/2,c.width-64);
    const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;if(tracked)this.textures.push(texture);
    const mat=new THREE.MeshBasicMaterial({map:texture});const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);
    mesh.position.set(x,y,z);mesh.userData.keep=true;parent.add(mesh);return mesh;
  }
  private get isWebGL() {return !(this.renderer instanceof SoftwareRenderer);}
  private disposeOwnedGeometry(root:THREE.Object3D,disposeMappedMaterials=false) {
    const geometries=new Set<THREE.BufferGeometry>();
    const materials=new Set<THREE.MeshBasicMaterial>();
    root.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      if(!this.sharedGeometries.has(object.geometry))geometries.add(object.geometry);
      if(disposeMappedMaterials) {
        for(const mat of Array.isArray(object.material)?object.material:[object.material]) {
          if(mat instanceof THREE.MeshBasicMaterial&&mat.map)materials.add(mat);
        }
      }
    });
    geometries.forEach(g=>g.dispose());
    materials.forEach(m=>{m.map?.dispose();m.dispose();});
  }
  private bakeStatic(root:THREE.Object3D) {
    if(!this.isWebGL)return;
    root.updateMatrixWorld(true);
    const rootInv=root.matrixWorld.clone().invert();
    const localMatrix=new THREE.Matrix4();
    const groups=new Map<string,{material:THREE.Material;geometries:THREE.BufferGeometry[];meshes:THREE.Mesh[];cast:boolean;receive:boolean}>();
    root.traverse(obj=>{
      if(!(obj instanceof THREE.Mesh)||obj instanceof THREE.InstancedMesh||Array.isArray(obj.material))return;
      let p:THREE.Object3D|null=obj;
      while(p&&p!==root){if(p.userData.keep)return;p=p.parent;}
      const geometry=obj.geometry.clone();
      localMatrix.multiplyMatrices(rootInv,obj.matrixWorld);
      geometry.applyMatrix4(localMatrix);
      const key=`${obj.material.uuid}/${obj.castShadow?1:0}/${obj.receiveShadow?1:0}`;
      const bucket=groups.get(key)??{material:obj.material,geometries:[] as THREE.BufferGeometry[],meshes:[] as THREE.Mesh[],cast:obj.castShadow,receive:obj.receiveShadow};
      bucket.geometries.push(geometry);bucket.meshes.push(obj);groups.set(key,bucket);
    });
    for(const value of groups.values()) {
      const merged=mergeGeometries(value.geometries,false);
      for(const g of value.geometries)g.dispose();
      if(!merged)continue;
      const mesh=new THREE.Mesh(merged,value.material);
      mesh.castShadow=value.cast;mesh.receiveShadow=value.receive;
      root.add(mesh);
      for(const orig of value.meshes) {
        if(!this.sharedGeometries.has(orig.geometry))orig.geometry.dispose();
        orig.removeFromParent();
      }
    }
  }
  private buildArchitecture() {
    // The cutaway stays open on the camera side; a window wall makes the unleased space tangible.
    const backdrop=new THREE.Group();backdrop.userData.softwareBackdrop=true;this.world.add(backdrop);
    this.sky=this.box(backdrop,27,10,.15,0,3.5,-12.6,'#d9e8de',true);
    this.sky.userData.keep=true;
    // Two quiet city layers give the window actual depth without a particle or texture budget.
    for(let i=0;i<9;i++) {
      const h=3+(i*7%5)*.52,x=-11.1+i*2.8;
      this.box(backdrop,2.05,h,.75,x,h/2-.35,-11.3,i%2?'#bdcbc5':'#c6d2c9');
      this.box(backdrop,.08,.8,.08,x+.6,h,-11.2,'#a5bab4');
    }
    if(this.isWebGL) {
      this.cityWindowsInstanced=new THREE.InstancedMesh(this.boxGeo,new THREE.MeshBasicMaterial({color:'#ffffff'}),33);
      this.cityWindowsInstanced.castShadow=true;this.cityWindowsInstanced.receiveShadow=true;
      this.cityWindowsInstanced.userData.keep=true;
      backdrop.add(this.cityWindowsInstanced);
    }
    for(let i=0;i<11;i++) {
      const h=1.4+(i*13%9)*.24,x=-8.4+i*1.72;
      this.box(backdrop,1.25,h,.48,x,h/2-.1,-8.3,i%2?'#a1b4b4':'#b7c6bd');
      for(let j=0;j<3;j++) {
        if(this.cityWindowsInstanced) {
          const idx=i*3+j;
          this.instanceDummy.position.set(x-.34+j*.34,h-.6,-8.045);this.instanceDummy.rotation.set(0,0,0);this.instanceDummy.scale.set(.13,.38,.02);this.instanceDummy.updateMatrix();
          this.cityWindowsInstanced.setMatrixAt(idx,this.instanceDummy.matrix);
          this.cityWindowsInstanced.setColorAt(idx,this.instanceColor.set('#e8eedb'));
        } else {
          this.cityWindows.push(this.box(backdrop,.13,.38,.02,x-.34+j*.34,h-.6,-8.045,'#e8eedb',true));
        }
      }
    }
    if(this.cityWindowsInstanced) {
      this.cityWindowsInstanced.instanceMatrix.needsUpdate=true;
      if(this.cityWindowsInstanced.instanceColor)this.cityWindowsInstanced.instanceColor.needsUpdate=true;
    }
    this.box(this.world,17.55,.4,14.15,0,-.28,0,'#20353d');
    this.box(this.world,17.7,.11,.13,0,-.07,7.08,'#c6d1c6');
    this.box(this.world,.13,.11,14.2,8.82,-.07,0,'#c6d1c6');
    if(this.isWebGL) {
      const floorMat=this.woodTileMat
        ?new THREE.MeshStandardMaterial({map:this.woodTileMat.map,roughness:.76,metalness:.03})
        :new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.83,metalness:.02});
      this.floorInstanced=new THREE.InstancedMesh(this.boxGeo,floorMat,80);
      this.floorInstanced.castShadow=false;this.floorInstanced.receiveShadow=true;
      this.floorInstanced.userData.keep=true;
      this.world.add(this.floorInstanced);
    }
    for(let row=0;row<8;row++) for(let col=0;col<10;col++) {
      const color=['#c9a97b','#d0b184','#c4a275'][(col+row*3)%3];
      if(this.floorInstanced) {
        const idx=row*10+col;
        this.instanceDummy.position.set(xOf(col),-.025,zOf(row));this.instanceDummy.rotation.set(0,0,0);this.instanceDummy.scale.set(CELL-.017,.09,CELL-.017);this.instanceDummy.updateMatrix();
        this.floorInstanced.setMatrixAt(idx,this.instanceDummy.matrix);
        this.floorInstanced.setColorAt(idx,this.instanceColor.set(this.woodTileMat?((col+row)%2?'#f7f3eb':'#ffffff'):color));
      } else {
        const tile=this.box(this.world,CELL-.017,.09,CELL-.017,xOf(col),-.025,zOf(row),color);
        if(this.woodTileMat&&this.woodTileAltMat)tile.material=(col+row)%2?this.woodTileMat:this.woodTileAltMat;
        this.floorTiles.push(tile);
      }
    }
    if(this.floorInstanced) {
      this.floorInstanced.instanceMatrix.needsUpdate=true;
      if(this.floorInstanced.instanceColor)this.floorInstanced.instanceColor.needsUpdate=true;
    }
    const backWall=this.box(this.world,17.4,.95,.3,0,.49,-6.97,'#ae7961');
    const sideWall=this.box(this.world,.28,2.05,13.8,-8.63,1.03,0,'#b8886c');
    if(this.brickMat){backWall.material=this.brickMat;sideWall.material=this.brickMat;}
    // Subtle dark timber baseboard trim anchors walls cleanly to the oak floor.
    this.box(this.world,17.36,.1,.04,0,.07,-6.805,'#2a4146');
    this.box(this.world,.04,.1,13.7,-8.47,.07,0,'#2a4146');
    for(let i=0;i<5;i++) {
      const x=-8.48+i*4.24;
      this.box(this.world,.24,4.1,.43,x,2.03,-6.9,'#26434a');
      if(i<4) {
        const mid=x+2.12;
        this.box(this.world,4.02,.12,.18,mid,1.04,-6.75,'#263f46');
        this.box(this.world,4.02,.13,.18,mid,3.94,-6.75,'#263f46');
        this.box(this.world,.075,2.8,.09,mid,2.5,-6.8,'#35515a');
        this.box(this.world,4.01,.07,.09,mid,2.54,-6.8,'#35515a');
        this.box(this.world,4.12,.09,.55,mid,1.01,-6.64,'#d7c9ae');
      }
    }
    this.box(this.world,17.45,.26,.45,0,4.04,-6.91,'#1d343c');
    // The close conversational shot cuts away this removable ceiling layer.
    this.canopy.userData.keep=true;
    this.world.add(this.canopy);
    // Slim back-wall track sconces wash every board and the keepsake shelf without blocking them.
    for(const tx of [-5.8,-1.1,3.4,6.25]) {
      this.box(this.canopy,.22,.08,.18,tx,3.96,-6.62,'#344c52');
      const light=this.box(this.canopy,.18,.025,.12,tx,3.91,-6.58,'#fff4c2',true);
      light.userData.keep=true;
      this.lights.push(light);
    }
    this.bakeStatic(this.canopy);
    // Left wall pinboard and oversized studio identity are integrated into the building.
    const sign=this.label(this.world,'THE NEXT CHAPTER',4.1,.54,-5.98,3.32,-6.62,'#dcec78','#203840',49);
    sign.rotation.y=0;
    this.label(this.world,'INDEPENDENT WORKS  /  EST. TODAY',3.9,.22,-5.98,2.9,-6.60,'#203840','#dce7d8',37);
    this.box(this.world,.1,1.05,2.1,-8.39,1.32,-3.8,'#a97752');
    for(let i=0;i<4;i++) {
      const pin=this.box(this.world,.018,.38,.37,-8.32,1.24+(i%2)*.3,-4.4+i*.34,i%2?'#e9ebce':'#e9b788');
      pin.rotation.x=(i-1.5)*.07;
    }
    // Thin citrus edge path leads from the entrance toward the first work area.
    for(let col=0;col<6;col++)this.box(this.world,.63,.012,.075,xOf(col),.04,zOf(4)+.69,'#e3ec7c',true);
    this.box(this.world,1.6,.045,.06,6.15,.055,6.75,'#e6f17b',true);
    this.label(this.world,'10 / A LIFE IN WORK',2.8,.31,5.5,.38,6.84,'#233b43','#dce78c',48);
    // The wall records delivered work. These fixed meshes never grow with a long save.
    this.box(this.world,2.82,.98,.06,3.42,2.72,-6.57,'#314b51');
    this.label(this.world,'CLIENT STORIES',2.55,.24,3.42,3.03,-6.532,'#314b51','#eff0cf',53);
    for(let i=0;i<8;i++) {
      const clientTile=this.box(this.world,.5,.23,.026,2.43+(i%4)*.66,2.74-Math.floor(i/4)*.31,-6.515,'#526466');
      clientTile.userData.keep=true;
      this.clientTiles.push(clientTile);
      const token=new THREE.Group();token.position.set(2.25+i*.33,1.02,-6.59);token.userData.keep=true;this.world.add(token);
      this.box(token,.22,.06,.24,0,.04,0,'#31494d');
      this.box(token,.045,.2,.045,0,.16,0,'#d7c46e');
      const award=this.box(token,.16,.16,.07,0,.29,0,'#e2e89c');award.rotation.z=Math.PI/4;
      token.visible=false;this.deliveryTokens.push(token);
    }
    // Upgraded keepsake shelf: oiled oak plank, brass brackets, crisp front fascia plaque, and clickable 3D keepsakes.
    const shelfPlank=this.box(this.world,2.88,.14,.56,6.25,1.03,-6.44,'#bf9b6c');
    shelfPlank.userData.keepsakeShelf=true;
    for(const bx of [5.12,7.38]){
      this.box(this.world,.065,.24,.065,bx,.88,-6.58,'#b59656');
      this.box(this.world,.065,.05,.4,bx,.94,-6.45,'#c8a863');
    }
    this.box(this.world,2.76,.024,.024,6.25,1.115,-6.18,'#d4b46c');
    const shelfSign=this.label(this.world,'THINGS WE REMEMBER',2.18,.125,6.25,1.028,-6.155,'#223940','#ebf0bc',62);
    shelfSign.userData.keepsakeShelf=true;
    this.shelfGlow=this.box(this.world,2.35,.03,.06,6.25,1.11,-6.64,'#ffe4a6',true);
    this.shelfGlow.material=new THREE.MeshBasicMaterial({color:'#ffe4a6',transparent:true,opacity:.32});
    this.shelfGlow.userData.keep=true;
    this.keepsakeShelfGroup.position.set(6.25,1.105,-6.41);
    this.keepsakeShelfGroup.userData.keepsakeShelf=true;
    this.keepsakeShelfGroup.userData.keep=true;
    this.world.add(this.keepsakeShelfGroup);
    this.memoryDisplay.position.set(6.25,2.08,-6.42);this.memoryDisplay.userData.keep=true;this.world.add(this.memoryDisplay);
    this.bakeStatic(this.world);
  }
  private buildAtmosphere() {
    this.world.add(this.sunlight,this.rain);this.rain.userData.softwareBackdrop=true;
    const sunMaterial=new THREE.MeshBasicMaterial({color:'#fff0b0',transparent:true,opacity:.25,depthWrite:false});
    // The window crossbars remain negative space, so the light is visibly cast through windows.
    for(let window=0;window<4;window++)for(let pane=0;pane<2;pane++) {
      const patch=new THREE.Mesh(new THREE.PlaneGeometry(1.63,3.0),sunMaterial);
      patch.rotation.x=-Math.PI/2;patch.rotation.z=-.12;
      patch.position.set(-6.38+window*4.24+(pane?1:-1)*.87,.081,-3.45);
      patch.renderOrder=1;this.sunlight.add(patch);this.sunPatches.push(patch);
    }
    // Thirty-two short rain strokes sit beyond the glazing, not between the player and the room.
    const rainMaterial=new THREE.MeshBasicMaterial({color:'#a9c1ca',transparent:true,opacity:.64,depthWrite:false});
    if(this.isWebGL) {
      this.rainInstanced=new THREE.InstancedMesh(this.boxGeo,rainMaterial,32);
      for(let i=0;i<32;i++) {
        this.instanceDummy.position.set(-8.25+(i*1.873)%16.5,1.1+(i*.673)%3,-7.72-(i%3)*.14);
        this.instanceDummy.rotation.set(0,0,-.16);
        this.instanceDummy.scale.set(.019,.18+(i%4)*.055,.014);
        this.instanceDummy.updateMatrix();
        this.rainInstanced.setMatrixAt(i,this.instanceDummy.matrix);
      }
      this.rainInstanced.instanceMatrix.needsUpdate=true;
      this.rain.add(this.rainInstanced);
    } else {
      for(let i=0;i<32;i++) {
        const drop=new THREE.Mesh(this.boxGeo,rainMaterial);drop.scale.set(.019,.18+(i%4)*.055,.014);
        drop.position.set(-8.25+(i*1.873)%16.5,1.1+(i*.673)%3,-7.72-(i%3)*.14);drop.rotation.z=-.16;
        this.rain.add(drop);this.rainDrops.push(drop);
      }
    }
    this.rain.visible=false;
  }
  getAtmosphere():StudioAtmosphere {return {...this.atmosphere};}
  private updateAtmosphere(time:number) {
    const state=this.snapshot?.state;if(!state)return;
    const minute=clamp(state.minute,0,480),rain=(hash(`weather:${state.seed}:${state.day}`)%5)<2;
    const period:StudioAtmosphere['period']=minute<180?'morning':minute<365?'afternoon':'evening';
    this.atmosphere={period,weather:rain?'rain':'clear',label:rain?(period==='evening'?'Rain after hours':'Rain at the windows'):period==='morning'?'Morning light':period==='afternoon'?'Afternoon in the studio':'The last light'};
    const bucket=Math.floor(minute/20),key=`${rain}/${bucket}`;
    if(this.atmosphereKey!==key) {
      this.atmosphereKey=key;
      const late=clamp((bucket*20-260)/220,0,1),gold=clamp((bucket*20-210)/170,0,1);
      const background=new THREE.Color(rain?'#b8c9cb':'#d8e2dc').lerp(new THREE.Color(rain?'#617689':'#b49d90'),late);
      (this.scene.background as THREE.Color).copy(background);
      if(this.scene.fog instanceof THREE.Fog){this.scene.fog.color.copy(background);this.scene.fog.near=rain?28:38;this.scene.fog.far=rain?70:84;}
      if(this.sky)(this.sky.material as THREE.MeshBasicMaterial).color.set(rain?'#b8c8cd':'#d8eadb').lerp(new THREE.Color(rain?'#6c8291':'#d8a187'),late);
      this.sun.color.set('#ffecc4').lerp(new THREE.Color('#ffbe7d'),gold);this.sun.intensity=(rain?1.55:3.2)*(1-late*.58);
      this.sun.position.set(-8+minute/45,20-minute/43,-6);
      this.rimLight.color.set('#fff2d6').lerp(new THREE.Color('#f7bc85'),gold);this.rimLight.intensity=rain?.45:.85+gold*.35;
      this.hemisphere.color.set('#fff6e0').lerp(new THREE.Color('#c2d3e2'),late);this.hemisphere.intensity=2.45-late*.6;
      this.fill.intensity=1.05+late*.32;
      if(this.shelfGlow)(this.shelfGlow.material as THREE.MeshBasicMaterial).opacity=period==='evening'?.82:rain?.6:.32;
      if(this.cityWindowsInstanced) {
        for(let i=0;i<33;i++) {
          this.cityWindowsInstanced.setColorAt(i,this.instanceColor.set(late>.48&&i%3!==0?'#f5cc88':rain?'#cbdcdf':'#e8eedb'));
        }
        if(this.cityWindowsInstanced.instanceColor)this.cityWindowsInstanced.instanceColor.needsUpdate=true;
      } else {
        this.cityWindows.forEach((window,i)=>{window.material=this.material(late>.48&&i%3!==0?'#f5cc88':rain?'#cbdcdf':'#e8eedb',true);});
      }
      for(const lamp of this.lights)lamp.material=this.material(period==='evening'?'#ffd995':'#fff6c5',true);
      const patchMaterial=this.sunPatches[0].material as THREE.MeshBasicMaterial;
      patchMaterial.color.set(gold>.5?'#ffc982':'#fff0b0');patchMaterial.opacity=rain?.045:.21+(1-late)*.055;
      this.sunPatches.forEach((patch,i)=>{patch.position.z=-4.05+minute/165;patch.position.x=-6.38+Math.floor(i/2)*4.24+(i%2?1:-1)*.87-minute/670;patch.scale.y=.78+minute/470;});
      this.rain.visible=rain;
    }
    if(rain&&!this.reducedMotion) {
      if(this.rainInstanced) {
        for(let i=0;i<32;i++) {
          this.instanceDummy.position.set(-8.25+(i*1.873)%16.5,1.1+((i*.673-time*2.1)%3+3)%3,-7.72-(i%3)*.14);
          this.instanceDummy.rotation.set(0,0,-.16);
          this.instanceDummy.scale.set(.019,.18+(i%4)*.055,.014);
          this.instanceDummy.updateMatrix();
          this.rainInstanced.setMatrixAt(i,this.instanceDummy.matrix);
        }
        this.rainInstanced.instanceMatrix.needsUpdate=true;
      } else {
        this.rainDrops.forEach((drop,i)=>{drop.position.y=1.1+((i*.673-time*2.1)%3+3)%3;});
      }
    }
  }
  private buildProductionBoard() {
    // A fixed architectural fixture: stage cards are readable from the original cutaway camera.
    this.productionBoard.position.set(-1.1,2.51,-6.51);this.world.add(this.productionBoard);
    this.box(this.productionBoard,5.65,2.49,.11,0,0,0,'#243e46');
    this.box(this.productionBoard,5.78,.09,.16,0,1.27,0,'#d7c69e');
    this.box(this.productionBoard,5.78,.09,.16,0,-1.27,0,'#d7c69e');
    for(const x of [-2.87,2.87])this.box(this.productionBoard,.075,2.5,.16,x,0,0,'#d7c69e');
    this.label(this.productionBoard,'LIVE COMMISSIONS',5.36,.35,0,1.01,.065,'#243e46','#e4ed9c',44);
    const names=['DISCOVER','MAKE','HAND OVER'];
    names.forEach((name,i)=>this.label(this.productionBoard,name,1.03,.23,-.29+i*1.14,.58,.07,'#243e46','#b8ccc7',65));
    this.label(this.productionBoard,'CLIENT / PROJECT',1.64,.23,-1.83,.58,.07,'#243e46','#b8ccc7',58);
    this.box(this.productionBoard,5.36,.022,.02,0,.39,.074,'#50686a');
    this.productionCards.userData.keep=true;
    this.productionBoard.add(this.productionCards);
    this.bakeStatic(this.productionBoard);
  }
  private createCardSlot(w:number,h:number,x:number,y:number,z:number):ProductionCardSlot {
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=Math.round(768*h/w);
    const ctx=canvas.getContext('2d')!;
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const material=new THREE.MeshBasicMaterial({map:texture});
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),material);
    mesh.position.set(x,y,z);mesh.visible=false;this.productionCards.add(mesh);
    return {canvas,ctx,texture,material,mesh,signature:''};
  }
  private updateCardSlot(slot:ProductionCardSlot,text:string,background:string,color:string,fontSize:number) {
    slot.mesh.visible=true;
    const signature=`${text}\0${background}\0${color}\0${fontSize}`;
    if(slot.signature===signature)return;
    slot.signature=signature;
    const {canvas,ctx}=slot;
    ctx.fillStyle=background;ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle=color;ctx.textBaseline='middle';ctx.font=`700 ${fontSize}px Arial, sans-serif`;ctx.fillText(text,32,canvas.height/2,canvas.width-64);
    slot.texture.needsUpdate=true;
  }
  private createBarMesh(w:number,h:number,d:number,x:number,y:number,z:number,color:string,basic=false) {
    const mesh=this.box(this.productionCards,w,h,d,x,y,z,color,basic);
    mesh.visible=false;return mesh;
  }
  private hideProductionCards() {
    for(const slot of this.productionEmptySlots)if(slot)slot.mesh.visible=false;
    for(const row of this.productionRowPools) {
      if(row.title)row.title.mesh.visible=false;
      if(row.subtitle)row.subtitle.mesh.visible=false;
      if(row.legacy)row.legacy.mesh.visible=false;
      if(row.legacyTrack)row.legacyTrack.visible=false;
      if(row.legacyFill)row.legacyFill.visible=false;
      for(const stage of row.stages)if(stage)stage.mesh.visible=false;
      for(const track of row.stageTracks)if(track)track.visible=false;
      for(const fill of row.stageFills)if(fill)fill.visible=false;
    }
  }
  private disposeProductionCards() {
    const disposeSlot=(slot:ProductionCardSlot|null)=>{
      if(!slot)return;
      slot.mesh.geometry.dispose();slot.texture.dispose();slot.material.dispose();
    };
    for(let i=0;i<this.productionEmptySlots.length;i++){disposeSlot(this.productionEmptySlots[i]);this.productionEmptySlots[i]=null;}
    for(const row of this.productionRowPools) {
      disposeSlot(row.title);row.title=null;
      disposeSlot(row.subtitle);row.subtitle=null;
      disposeSlot(row.legacy);row.legacy=null;
      row.legacyTrack=null;row.legacyFill=null;
      for(let i=0;i<row.stages.length;i++){disposeSlot(row.stages[i]);row.stages[i]=null;row.stageTracks[i]=null;row.stageFills[i]=null;}
    }
    this.productionCards.clear();
  }
  private syncProductionBoard(snapshot:StudioSnapshot) {
    const projects=snapshot.state.projects.filter(project=>project.status==='active'||project.status==='review').slice(0,3);
    const waiting=projects.filter(project=>project.production?.change?.status==='pending'||project.production?.stages.some(stage=>stage.status==='approval')).length;
    this.productionBoardLabel=waiting?`Production board · ${waiting} decision${waiting===1?'':'s'}`:'Production board';
    const key=JSON.stringify(projects.map(project=>[project.id,project.status,project.production?.change?.status??'',project.production?.stages.map(stage=>[stage.id,stage.status,Math.floor(10*stage.workDone/Math.max(1,stage.workTotal))])??Math.floor(10*project.workDone/Math.max(1,project.workTotal))]));
    if(key===this.productionBoardKey)return;this.productionBoardKey=key;
    this.hideProductionCards();
    if(!projects.length) {
      const headline=this.productionEmptySlots[0]??(this.productionEmptySlots[0]=this.createCardSlot(5.05,.47,0,-.05,.08));
      const subline=this.productionEmptySlots[1]??(this.productionEmptySlots[1]=this.createCardSlot(5.05,.33,0,-.57,.08));
      this.updateCardSlot(headline,'MAKE YOUR NEXT CHAPTER','#243e46','#e3eaba',43);
      this.updateCardSlot(subline,'Win a brief. Build it together. Earn the next one.','#243e46','#b8ccc7',36);
      return;
    }
    projects.forEach((project,row)=>{
      const y=.09-row*.48,blocked=project.production?.change?.status==='pending',pool=this.productionRowPools[row];
      const short=project.brief.client.replace(/\b(?:Studio|Company|Collective)\b/g,'').trim().slice(0,23);
      const titleSlot=pool.title??(pool.title=this.createCardSlot(1.64,.2,-1.83,y+.09,.086));
      this.updateCardSlot(titleSlot,short,'#243e46','#eef0d5',63);
      const subtitle=blocked?'SCOPE DECISION':project.status==='review'?'READY TO DELIVER':project.brief.title.slice(0,29);
      const subtitleSlot=pool.subtitle??(pool.subtitle=this.createCardSlot(1.64,.14,-1.83,y-.11,.086));
      this.updateCardSlot(subtitleSlot,subtitle,'#243e46',blocked?'#efb291':'#b8ccc7',51);
      if(!project.production) {
        const progress=clamp(project.workDone/Math.max(1,project.workTotal),0,1);
        const legacySlot=pool.legacy??(pool.legacy=this.createCardSlot(3.29,.3,.85,y,.09));
        this.updateCardSlot(legacySlot,project.status==='review'?'ORIGINAL COMMISSION / READY':`ORIGINAL COMMISSION / ${Math.round(progress*100)}%`,'#3d5d60','#e4edc8',47);
        const track=pool.legacyTrack??(pool.legacyTrack=this.createBarMesh(3.2,.035,.012,.85,y-.18,.09,'#567477'));
        track.visible=true;
        const fill=pool.legacyFill??(pool.legacyFill=this.createBarMesh(3.2,.035,.015,.85,y-.18,.1,'#dce88c',true));
        if(progress>0){fill.visible=true;fill.scale.set(3.2*progress,.035,.015);fill.position.set(.85-1.6*(1-progress),y-.18,.1);fill.material=this.material('#dce88c',true);}
        else fill.visible=false;
        return;
      }
      project.production.stages.slice(0,3).forEach((stage,column)=>{
        const x=-.29+column*1.14,progress=clamp(stage.workDone/Math.max(1,stage.workTotal),0,1);
        const color=stage.status==='signed'?'#cbdc8a':stage.status==='approval'?'#dda383':stage.status==='working'?'#80b5ad':'#435c61';
        const label=stage.status==='signed'?'SIGNED':stage.status==='approval'?'REVIEW':stage.status==='locked'?'LOCKED':blocked?'ON HOLD':`${Math.round(progress*100)}%`;
        const stageSlot=pool.stages[column]??(pool.stages[column]=this.createCardSlot(1.02,.29,x,y,.085));
        this.updateCardSlot(stageSlot,label,color,stage.status==='locked'?'#bfd0c7':'#203d43',83);
        const track=pool.stageTracks[column]??(pool.stageTracks[column]=this.createBarMesh(1.01,.035,.012,x,y-.18,.088,'#567477'));
        track.visible=true;
        const fill=pool.stageFills[column]??(pool.stageFills[column]=this.createBarMesh(1.01,.035,.015,x,y-.18,.1,color,true));
        if(progress>0){fill.visible=true;fill.scale.set(1.01*progress,.035,.015);fill.position.set(x-.505*(1-progress),y-.18,.1);fill.material=this.material(color,true);}
        else fill.visible=false;
      });
    });
  }
  getProductionBoardLabel():StudioProductionBoardLabel|null {
    if(!this.snapshot||this.disposed||this.buildMode)return null;
    return {...this.projectWorld(-1.1,5.05,-6.51),label:this.productionBoardLabel};
  }
  private storyStage(view:StudioStoryView):StoryStage {
    const cached=this.storyStages.get(view.id);if(cached&&cached.view.place===view.place&&cached.view.workerIds.join()===view.workerIds.join()&&cached.view.visitor?.name===view.visitor?.name){cached.view=view;return cached;}
    const snapshot=this.snapshot!,state=snapshot.state;
    const worker=state.workers.find(worker=>worker.id===view.workerIds[0]);
    const furniture=view.place==='entrance'?undefined:view.place==='desk'?state.furniture.find(item=>item.id===worker?.deskId)??state.furniture.find(item=>item.kind==='desk'):state.furniture.find(item=>item.kind===view.place);
    const center=furniture?this.furniture.get(furniture.id)!.root.position.clone():new THREE.Vector3(xOf(.5),.055,zOf(snapshot.rows-1));
    const entry=this.nearestFree({col:0,row:snapshot.rows-1}),candidates:Cell[]=[];
    for(let row=0;row<snapshot.rows;row++)for(let col=0;col<snapshot.cols;col++){
      const cell={col,row};if(this.free(cell)&&(col===entry.col&&row===entry.row||this.findPath(entry,cell).length))candidates.push(cell);
    }
    const count=view.workerIds.length+(view.visitor?1:0);
    const score=(cell:Cell)=>{
      const dx=xOf(cell.col)-center.x,dz=zOf(cell.row)-center.z,front=dx*Math.sin(.7)+dz*Math.cos(.7);
      // Camera-facing aisles win over equally near tiles behind monitors or the coffee counter.
      return Math.hypot(dx,dz)+Math.max(0,-front)*2-front*.2;
    };
    candidates.sort((a,b)=>score(a)-score(b)||b.row-a.row||a.col-b.col);
    // Every participant owns a different reachable aisle tile; furniture footprints are never used as standing marks.
    const slots=candidates.slice(0,count),focus=new THREE.Vector3(0,.75,0);
    if(slots.length){for(const cell of slots){focus.x+=xOf(cell.col)/slots.length;focus.z+=zOf(cell.row)/slots.length;}}
    else focus.copy(center);
    const stage={view,slots,center:focus};this.storyStages.set(view.id,stage);return stage;
  }
  private activeStories():StudioStoryView[] {
    const state=this.snapshot?.state;if(!state)return [];
    const now=(state.day-1)*480+state.minute;
    const moments=(state.stories?.moments??[]).filter(moment=>moment.starts<=now&&moment.ends>now);
    const views=moments.flatMap(moment=>{const view=this.storyViews.find(view=>view.id===moment.storyId);return view?[{...view,workerIds:[...moment.workerIds],place:moment.place}]:[];});
    // The story adapter owns the duration of paid mentoring, including the quiet work after its opening conversation.
    const continuing=getActiveStudioMoment(state);if(continuing&&!views.some(view=>view.id===continuing.id))views.push(continuing);
    return views;
  }
  private storyForWorker(workerId:string):StudioStoryView|null {
    if(this.focusedStory?.workerIds.includes(workerId))return this.focusedStory;
    return this.activeStories().find(view=>view.workerIds.includes(workerId))??null;
  }
  private syncStories() {
    const state=this.snapshot?.state;if(!state)return;
    this.storyViews=getStudioStoryViews(state);
    for(const key of this.storyStages.keys())if(!this.storyViews.some(view=>view.id===key)&&this.focusedStory?.id!==key)this.storyStages.delete(key);
    if(this.focusedStory){const fresh=this.storyViews.find(view=>view.id===this.focusedStory!.id);if(fresh)this.focusedStory=fresh;}
    const active=this.focusedStory??this.activeStories().find(view=>view.visitor)??null;
    const key=active?.visitor?`${active.id}:${active.visitor.name}:${active.visitor.color}`:'';
    if(key!==this.visitorKey) {
      if(this.visitor)this.world.remove(this.visitor.root);this.visitor=null;this.visitorKey=key;
      if(active?.visitor) {
        const visitor=active.visitor;
        this.visitor=this.makeWorker({id:`visitor-${active.id}`,name:visitor.name,role:visitor.role,color:visitor.color,trait:'Visitor',skills:{analysis:0,design:0,engineering:0,people:0},salary:0,hireFee:0,morale:60,fatigue:0,projectId:null,deskId:null,onBreak:false,founder:false,warningDays:0});
        this.visitor.root.userData.workerId=undefined;this.visitor.root.userData.storyVisitor=active.id;
        // A long jacket, lapel and contrasting document case distinguish a visitor from the team.
        this.box(this.visitor.body,.47,.2,.3,0,.61,0,visitor.color);
        this.box(this.visitor.body,.055,.24,.022,-.06,.94,.157,'#f0e4c8').rotation.z=.17;
        this.visitor.portfolio.children[0].scale.set(.4,.07,.32);
        const entry=this.nearestFree({col:0,row:this.snapshot!.rows-1});this.visitor.root.position.set(xOf(entry.col),.055,zOf(entry.row));
        this.world.add(this.visitor.root);
      }
    }
    if(this.visitor&&active)this.routeStory(this.visitor,active,active.workerIds.length);
    const memories=(state.stories?.arcs??[]).filter(arc=>arc.status==='resolved').flatMap(arc=>arc.memories.slice(-1)).slice(-3);
    const memoryKey=JSON.stringify(memories.map(memory=>[memory.day,memory.title,memory.tone]));
    if(memoryKey!==this.memoryKey) {
      this.memoryKey=memoryKey;this.clearOwnedText(this.memoryDisplay);
      if(!memories.length)this.label(this.memoryDisplay,'A studio becomes its people.',2.45,.25,0,.02,0,'#29434a','#b8ccc1',42,false);
      memories.forEach((memory,i)=>{
        const group=new THREE.Group();group.position.y=i*.34;this.memoryDisplay.add(group);
        this.box(group,2.43,.29,.025,0,0,0,memory.tone==='good'?'#6b8170':memory.tone==='bad'?'#96705e':'#64787a');
        this.label(group,`D${memory.day} / ${memory.title}`.slice(0,41),2.32,.22,0,0,.019,memory.tone==='good'?'#6b8170':memory.tone==='bad'?'#96705e':'#64787a','#f3efd6',38,false);
      });
    }
    this.syncKeepsakesShelf(state);
  }
  private syncKeepsakesShelf(state: StudioSnapshot['state']) {
    const keepsakes=state.legacy?.keepsakes??[];
    const key=keepsakes.map(k=>`${k.person}:${k.day}:${k.used?1:0}`).join('|');
    if(key===this.keepsakeShelfKey)return;
    this.keepsakeShelfKey=key;
    this.keepsakeShelfGroup.clear();
    if(!keepsakes.length){
      // Quiet empty frame hint until the player brings keepsakes over from Meridian.
      const g=new THREE.Group();g.userData.keepsakeShelf=true;
      const dot=this.box(g,.52,.04,.34,0,.02,0,'#8f9d95');dot.userData.keepsakeShelf=true;
      const card=this.box(g,.44,.012,.26,0,.045,0,'#efe8d2');card.userData.keepsakeShelf=true;
      this.keepsakeShelfGroup.add(g);
      return;
    }
    const order:['maya','theo','jules','leon']=['maya','theo','jules','leon'];
    const sorted=[...keepsakes].sort((a,b)=>order.indexOf(a.person)-order.indexOf(b.person));
    const spacing=Math.min(.64,2.05/Math.max(1,sorted.length));
    const startX=-((sorted.length-1)*spacing)/2;
    sorted.forEach((k,idx)=>{
      const g=new THREE.Group();g.position.set(startX+idx*spacing,0,0);g.userData.keepsakeShelf=true;
      if(k.person==='maya'){
        this.box(g,.44,.44,.045,0,.22,-.04,'#785d44');
        this.box(g,.37,.37,.022,0,.22,-.01,'#f7ecd2');
        for(const mx of [-.085,.07]){this.box(g,.095,.078,.012,mx,.205,.01,'#6f8f86');}
        this.box(g,.28,.014,.012,0,.135,.01,'#bc8d6e');
      } else if(k.person==='theo'){
        const bowl=new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(.055,0),new THREE.Vector2(.125,.028),new THREE.Vector2(.22,.16),new THREE.Vector2(.195,.16),new THREE.Vector2(.1,.045),new THREE.Vector2(.048,.025)],14),this.material('#7498a8'));
        bowl.position.set(0,.01,.01);bowl.rotation.z=.12;bowl.castShadow=true;g.add(bowl);
      } else if(k.person==='jules'){
        this.box(g,.44,.28,.19,0,.14,0,'#a87750');
        this.box(g,.21,.17,.02,-.06,.14,.10,'#544d42');
        this.sphere(g,.038,.038,.022,.12,.16,.105,'#e9c273');
        const ant=new THREE.Mesh(new THREE.CylinderGeometry(.009,.009,.28,6),this.material('#95a39e'));
        ant.position.set(.19,.37,-.02);ant.rotation.z=-.38;g.add(ant);
      } else {
        this.box(g,.46,.28,.075,0,.14,0,'#55635c');
        this.box(g,.38,.15,.016,0,.16,.042,'#e0bd77');
        for(const rx of [-.095,.095]){const r=new THREE.Mesh(new THREE.CylinderGeometry(.044,.044,.02,10),this.material('#635446'));r.rotation.x=Math.PI/2;r.position.set(rx,.16,.056);g.add(r);}
        this.box(g,.19,.025,.014,0,.06,.045,'#d9cba4');
      }
      g.scale.setScalar(1.12);
      g.traverse(o=>{if(o instanceof THREE.Mesh){o.userData.keepsakeShelf=true;o.castShadow=true;}});
      this.keepsakeShelfGroup.add(g);
    });
  }
  private clearOwnedText(group:THREE.Group) {
    group.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      if(object.geometry!==this.boxGeo)object.geometry.dispose();
      for(const material of Array.isArray(object.material)?object.material:[object.material])if(material instanceof THREE.MeshBasicMaterial&&material.map){material.map.dispose();material.dispose();}
    });group.clear();
  }
  private routeStory(actor:WorkerVisual,view:StudioStoryView,index=view.workerIds.indexOf(actor.data.id)) {
    const stage=this.storyStage(view),cell=stage.slots[index];if(!cell)return false;
    actor.story=view;actor.session=null;actor.working=false;actor.holding=view.place==='meeting'||!!view.visitor;
    const destination=`story:${view.id}:${view.chapter}:${cell.col},${cell.row}`;
    if(actor.destination===destination)return true;
    const restore=actor.activity==='Arriving',point=new THREE.Vector3(xOf(cell.col),.055,zOf(cell.row));
    let from=this.cellAt(actor.root.position),exit:THREE.Vector3[]=[];
    if(!this.free(from)){from=this.nearestFree(from);exit=[new THREE.Vector3(xOf(from.col),.055,zOf(from.row))];}
    actor.path=[...exit,...this.findPath(from,cell).map(cell=>new THREE.Vector3(xOf(cell.col),.055,zOf(cell.row)))];
    if(!actor.path.length||actor.path[actor.path.length-1].distanceTo(point)>.08)actor.path.push(point);
    actor.destination=destination;actor.activity=view.kind==='mentorship'&&view.status==='waiting'?'Learning together':view.place==='coffee'?'Coffee conversation':view.visitor?'Meeting a visitor':'A quiet conversation';actor.sitting=false;
    const other=stage.slots[(index+1)%stage.slots.length];
    actor.arrivalYaw=Math.atan2((other?xOf(other.col):stage.center.x)-point.x,(other?zOf(other.row):stage.center.z)-point.z);actor.targetYaw=actor.arrivalYaw;actor.storyArrivalBy=this.time+1.35;
    if(restore||this.reducedMotion){actor.root.position.copy(point);actor.root.rotation.y=actor.arrivalYaw;actor.path=[];}
    return true;
  }
  focusStory(view:StudioStoryView|null):void {
    if(!this.snapshot||this.disposed)return;
    if(view) {
      if(!this.focusedStory)this.savedCamera={focus:this.focus.clone(),angle:this.angle,elevation:this.elevation,zoom:this.cameraZoom};
      this.focusedStory=view;this.canopy.visible=false;const stage=this.storyStage(view);
      this.cameraTarget={focus:stage.center.clone(),angle:.7,elevation:.72,zoom:this.width<this.height?2.7:2.1};
      for(const actor of this.workers.values())if(view.workerIds.includes(actor.data.id)){
        actor.destination='';this.routeStory(actor,view);
        const point=actor.path.at(-1);if(point)actor.root.position.copy(point);actor.path=[];actor.root.rotation.y=actor.arrivalYaw;
      }
    } else {
      this.focusedStory=null;this.canopy.visible=true;this.cameraTarget=this.savedCamera;this.savedCamera=null;
      for(const actor of this.workers.values())if(actor.story){actor.story=null;actor.destination='';actor.path=[];}
    }
    this.syncStories();
    if(view&&this.visitor){const point=this.visitor.path.at(-1);if(point)this.visitor.root.position.copy(point);this.visitor.path=[];this.visitor.root.rotation.y=this.visitor.arrivalYaw;}
    if(this.reducedMotion&&this.cameraTarget){this.focus.copy(this.cameraTarget.focus);this.angle=this.cameraTarget.angle;this.elevation=this.cameraTarget.elevation;this.cameraZoom=this.cameraTarget.zoom;this.storyFraming=view?1:0;this.updateCamera();}
  }
  getStoryMarker():{x:number;y:number;title:string;storyId:string}|null {
    if(!this.snapshot||this.disposed||this.buildMode||this.focusedStory)return null;
    const active=this.activeStories(),view=active.find(view=>view.status==='decision')??active[0]??this.storyViews.find(view=>view.status==='decision');if(!view)return null;
    const stage=this.storyStage(view);
    return {...this.projectWorld(stage.center.x,2.0,stage.center.z),title:view.title,storyId:view.id};
  }
  private buildGrid() {
    for(let i=0;i<=10;i++)this.box(this.grid,.025,.012,13.6,-8.5+i*CELL,.052,0,'#f1f5c9',true);
    for(let j=0;j<=8;j++)this.box(this.grid,17,.012,.025,0,.053,-6.8+j*CELL,'#f1f5c9',true);
    this.bakeStatic(this.grid);
  }
  private updateLease() {
    const snap=this.snapshot!;
    for(let row=0;row<8;row++)for(let col=0;col<10;col++) {
      const active=col<snap.cols&&row<snap.rows;
      const color=active?['#c9a97b','#d0b184','#c4a275'][(col+row*3)%3]:((col+row)%2?'#87928b':'#8e9990');
      if(this.floorInstanced) {
        this.floorInstanced.setColorAt(row*10+col,this.instanceColor.set(active&&this.woodTileMat?((col+row)%2?'#f7f3eb':'#ffffff'):color));
      } else if(active&&this.woodTileMat&&this.woodTileAltMat) {
        this.floorTiles[row*10+col].material=(col+row)%2?this.woodTileMat:this.woodTileAltMat;
      } else {
        this.floorTiles[row*10+col].material=this.material(color);
      }
    }
    if(this.floorInstanced?.instanceColor)this.floorInstanced.instanceColor.needsUpdate=true;
    this.disposeOwnedGeometry(this.construction,true);this.disposeOwnedGeometry(this.leaseRails);
    this.construction.clear();this.leaseRails.clear();
    if(snap.state.expansion>=2)return;
    // Every locked band has physical crate groups. Leasing removes the partitions and reveals clean floor.
    const zones=snap.state.expansion===0?[{c:7.1,r:2.7},{c:3.7,r:6.5},{c:8.1,r:6.4}]:[{c:8.9,r:3.4},{c:4.6,r:7}];
    zones.forEach((cell,i)=>{
      const x=xOf(cell.c),z=zOf(cell.r);
      this.box(this.construction,1.27,.84,.86,x,.46,z,'#ad946e');
      this.box(this.construction,1.35,.11,.94,x,.92,z,'#cfb082');
      for(const dx of [-.4,.4])this.box(this.construction,.1,.88,.02,x+dx,.47,z+.441,'#725d44');
      this.box(this.construction,.57,.43,.61,x+.25,1.19,z-.03,'#c1ae85');
      this.box(this.construction,.05,.44,.62,x+.27,1.19,z-.03,'#e2e77c');
      const cone=new THREE.Mesh(this.coneGeo,this.material('#e4a450'));cone.scale.set(.18,.48,.18);cone.position.set(x-.88,.3,z+.43);this.construction.add(cone);
      this.box(this.construction,.42,.05,.42,x-.88,.07,z+.43,'#384d51');
      if(i===0)this.label(this.construction,'ROOM TO GROW',1.7,.38,x,1.92,z-.3,'#ddea78','#243b41',65,false);
    });
    const bx=-8.5+snap.cols*CELL,bz=-6.8+snap.rows*CELL;
    for(let j=0;j<snap.rows;j+=2) {
      this.box(this.leaseRails,.055,1.02,.055,bx,.53,zOf(j),'#e3e881');
      this.box(this.leaseRails,.025,.06,Math.min(3.4,bz-(zOf(j)-.8)),bx,.98,zOf(j)+.75,'#dce17b');
    }
    for(let i=0;i<snap.cols;i+=2) {
      this.box(this.leaseRails,.055,1.02,.055,xOf(i),.53,bz,'#e3e881');
      this.box(this.leaseRails,Math.min(3.4,bx-(xOf(i)-.8)),.06,.025,xOf(i)+.75,.98,bz,'#dce17b');
    }
    this.bakeStatic(this.construction);this.bakeStatic(this.leaseRails);
  }
  private chair(parent:THREE.Object3D,x:number,z:number,angle=0,color='#536e71') {
    const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=angle;parent.add(g);
    this.box(g,.53,.095,.5,0,.49,0,color);this.box(g,.53,.5,.09,0,.74,.21,color);
    this.cylinder(g,.05,.32,0,.28,0,'#273d42');
    this.box(g,.6,.05,.08,0,.11,0,'#273d42');this.box(g,.08,.05,.56,0,.11,0,'#273d42');
    return g;
  }
  private model(kind:StudioFurnitureKind):FurnitureVisual {
    const root=new THREE.Group(),screens:THREE.Mesh[]=[],leaves:THREE.Group[]=[];
    let vacatedProp:THREE.Group|undefined,lampGlow:THREE.Mesh|undefined;
    if(kind==='desk') {
      this.box(root,2.92,.12,.83,0,.82,-.23,'#e0ccaa');
      for(const x of [-1.24,1.24]){this.box(root,.095,.75,.68,x,.43,-.25,'#3e5355');}
      this.box(root,1.08,.035,.49,-.42,.898,-.25,'#546c67');
      this.box(root,.96,.61,.08,-.42,1.23,-.48,'#20373f');
      const screen=this.box(root,.86,.49,.014,-.42,1.245,-.432,'#84c5bd',true);screen.userData.keep=true;screens.push(screen);
      this.box(root,.1,.19,.08,-.42,.96,-.48,'#2b4248');
      this.box(root,.35,.025,.2,-.42,.9,-.46,'#2b4248');
      this.box(root,.69,.035,.2,-.42,.93,.02,'#dde5d6');
      for(let i=0;i<3;i++)this.box(root,.52-i*.1,.018,.014,-.45,1.35-i*.09,-.422,'#d8f1d4',true);
      this.box(root,.38,.055,.48,.75,.91,-.25,'#d9e87f');
      this.box(root,.33,.014,.43,.75,.944,-.25,'#f8ecd4');
      this.cylinder(root,.09,.17,1.12,.96,-.5,'#d1886b');
      this.cylinder(root,.14,.025,.38,.912,-.48,'#53665d');
      this.box(root,.035,.54,.035,.38,1.18,-.48,'#53665d');
      this.box(root,.32,.055,.21,.29,1.44,-.4,'#a79d72').rotation.z=-.2;
      lampGlow=this.box(root,.26,.019,.16,.29,1.408,-.4,'#f6db95',true);lampGlow.userData.keep=true;
      this.chair(root,-.42,.56,0);
      this.box(root,.5,.67,.65,1.15,.41,-.24,'#c5cbb7');
      this.box(root,.13,.045,.025,1.15,.56,.098,'#4f6562');
      // Subtle physical trace shown when a former teammate has vacated this workstation.
      vacatedProp=new THREE.Group();vacatedProp.visible=false;vacatedProp.userData.keep=true;root.add(vacatedProp);
      this.box(vacatedProp,.48,.28,.36,.78,1.02,-.24,'#c6ad86');
      this.box(vacatedProp,.5,.05,.38,.78,1.17,-.24,'#d8c29a');
      this.box(vacatedProp,.3,.018,.22,-.4,.925,-.22,'#f7efda').rotation.y=.18;
      this.box(vacatedProp,.18,.006,.025,-.4,.938,-.24,'#9c5642').rotation.y=.18;
    } else if(kind==='meeting') {
      this.box(root,2.18,.11,1.58,0,.8,0,'#d9c59e');
      for(const x of [-.77,.77])this.box(root,.16,.76,1.0,x,.41,0,'#40565a');
      this.chair(root,-.61,1.11,0,'#c48466');this.chair(root,.61,1.11,0,'#c48466');
      this.chair(root,-.61,-1.11,Math.PI,'#c48466');this.chair(root,.61,-1.11,Math.PI,'#c48466');
      this.box(root,.49,.035,.38,-.53,.88,.2,'#e8edcf');this.box(root,.43,.035,.34,.52,.88,-.17,'#93b7b1');
      this.cylinder(root,.1,.21,0,.94,.04,'#cf8f73');
      const board=new THREE.Group();board.position.set(1.37,0,-.12);board.rotation.y=-Math.PI/2;root.add(board);
      this.box(board,1.32,.93,.07,0,1.25,0,'#e8efdc');
      this.box(board,1.43,.065,.08,0,1.74,0,'#3d5b5e');
      this.box(board,.075,1.71,.075,-.61,.9,0,'#3d5b5e');this.box(board,.075,1.71,.075,.61,.9,0,'#3d5b5e');
      for(let i=0;i<3;i++)this.box(board,.3,.14,.01,-.38+i*.37,1.47-(i%2)*.28,.043,i%2?'#dfa077':'#b6c974');
      this.box(board,.9,.025,.013,0,1.05,.043,'#5c867a');
    } else if(kind==='server') {
      this.box(root,.94,1.85,.89,0,.98,0,'#273d47');
      this.box(root,.81,1.69,.025,0,.99,.46,'#41545b');
      for(let i=0;i<6;i++) {
        this.box(root,.72,.18,.045,0,.34+i*.24,.49,'#203238');
        const led=this.box(root,.055,.045,.011,-.24,.34+i*.24,.52,i%2?'#c9ed8b':'#8bd6c9',true);led.userData.keep=true;screens.push(led);
        this.box(root,.4,.015,.011,.08,.34+i*.24,.52,'#738480');
      }
      this.box(root,1.01,.08,.95,0,1.94,0,'#687877');
      this.box(root,.09,1.66,.03,.36,1,.535,'#788e86');
    } else if(kind==='lounge') {
      this.box(root,2.8,.1,1.48,0,.08,0,'#b3b097');
      this.box(root,2.51,.44,.86,0,.36,-.21,'#bb8065');
      this.box(root,2.53,.56,.21,0,.75,-.61,'#cc9475');
      for(const x of [-1.17,1.17])this.box(root,.2,.4,.91,x,.65,-.15,'#ca8e71');
      for(const x of [-.73,0,.73])this.box(root,.66,.15,.73,x,.61,-.14,'#d3a180');
      this.box(root,.45,.35,.12,-.67,.9,-.42,'#dce18f').rotation.z=-.2;
      this.cylinder(root,.5,.06,.54,.39,.79,'#e3d4b0');this.cylinder(root,.07,.3,.54,.2,.79,'#435f5c');
      this.box(root,.29,.035,.25,.5,.45,.74,'#e6e9c8');
    } else if(kind==='coffee') {
      this.box(root,1.14,.83,.74,0,.48,-.1,'#bfbea3');
      this.box(root,1.27,.09,.85,0,.94,-.08,'#ded6b5');
      this.box(root,.6,.53,.48,-.13,1.23,-.12,'#314b51');
      this.box(root,.45,.07,.52,-.13,1.48,-.11,'#496365');
      this.box(root,.25,.06,.08,-.13,1.19,.155,'#d7dfd1');
      this.cylinder(root,.09,.16,-.13,1.09,.22,'#ede7cc');
      this.box(root,.39,.03,.25,-.13,1.01,.2,'#253e44');
      this.cylinder(root,.095,.2,.4,1.08,-.2,'#c9916d');
      this.box(root,.1,.07,.019,-.13,1.34,.135,'#d1e977',true);
      this.box(root,.4,.035,.022,0,.65,.284,'#5d6d66');
      this.box(root,.04,.64,.022,0,.47,.284,'#879485');
    } else {
      this.cylinder(root,.34,.49,0,.3,0,'#ba8465');this.cylinder(root,.37,.07,0,.55,0,'#d0a17c');
      this.cylinder(root,.29,.025,0,.588,0,'#584f35');
      this.cylinder(root,.035,.96,0,1.03,0,'#60714a');
      for(let i=0;i<5;i++) {
        const leaf=new THREE.Group();const angle=i*2.399;leaf.position.set(Math.cos(angle)*.17,.87+i*.15,Math.sin(angle)*.17);leaf.rotation.y=angle;leaf.userData.keep=true;root.add(leaf);leaves.push(leaf);
        const blade=this.sphere(leaf,.32,.09,.17,.11,.04,0,i%2?'#5c8155':'#809b62');blade.rotation.z=.3+(i%2)*.3;
      }
    }
    this.bakeStatic(root);
    return {root,screens,leaves,vacatedProp,lampGlow,data:{id:'',kind,col:0,row:0,rotation:0}};
  }
  private positionFurniture(visual:FurnitureVisual,data:StudioFurniture) {
    const [baseW,baseH]=SIZES[data.kind],w=data.rotation?baseH:baseW,h=data.rotation?baseW:baseH;
    visual.root.position.set(xOf(data.col+(w-1)/2),.055,zOf(data.row+(h-1)/2));
    visual.root.rotation.y=data.rotation?Math.PI/2:0;visual.root.userData.furnitureId=data.id;visual.data={...data};
  }
  sync(snapshot:StudioSnapshot) {
    this.snapshot=snapshot;
    this.syncProductionBoard(snapshot);
    this.deliveryTokens.forEach((token,index)=>{token.visible=index<Math.min(8,snapshot.state.delivered);});
    const clients=[...(snapshot.state.life?.clients??[])].filter(client=>client.delivered>0).sort((a,b)=>b.delivered-a.delivered||a.name.localeCompare(b.name));
    this.clientTiles.forEach((tile,index)=>{const client=clients[index];tile.material=this.material(!client?'#526466':client.trust>=65?'#dfe993':client.trust>=35?'#d8b07e':'#bd8070');});
    const activeIds=new Set((snapshot.state.life?.sessions??[]).map(session=>session.id));
    for(const key of this.sessionSlots.keys())if(!activeIds.has(key))this.sessionSlots.delete(key);
    if(this.expansion!==snapshot.state.expansion){
      this.expansion=snapshot.state.expansion;this.updateLease();
      this.focus.set(xOf((snapshot.cols-1)/2)+.2,.5,zOf((snapshot.rows-1)/2)+.4);
      this.updateCamera();
    }
    let layoutChanged=false;
    for(const [id,visual] of this.furniture)if(!snapshot.state.furniture.some(f=>f.id===id)){this.disposeOwnedGeometry(visual.root);this.world.remove(visual.root);this.furniture.delete(id);layoutChanged=true;}
    for(const item of snapshot.state.furniture) {
      let visual=this.furniture.get(item.id);
      if(!visual){visual=this.model(item.kind);this.furniture.set(item.id,visual);this.world.add(visual.root);layoutChanged=true;}
      if(visual.data.col!==item.col||visual.data.row!==item.row||visual.data.rotation!==item.rotation)layoutChanged=true;
      this.positionFurniture(visual,item);
    }
    this.blocked.clear();
    for(const item of snapshot.state.furniture){const [bw,bh]=SIZES[item.kind],w=item.rotation?bh:bw,h=item.rotation?bw:bh;for(let r=item.row;r<item.row+h;r++)for(let c=item.col;c<item.col+w;c++)this.blocked.add(`${c},${r}`);}
    for(const [id,actor]of this.workers)if(!snapshot.state.workers.some(w=>w.id===id)){this.world.remove(actor.root);this.workers.delete(id);}
    for(const data of snapshot.state.workers) {
      let actor=this.workers.get(data.id);
      if(!actor) {
        actor=this.makeWorker(data);this.workers.set(data.id,actor);this.world.add(actor.root);
        const start=this.nearestFree({col:0,row:snapshot.rows-1});actor.root.position.set(xOf(start.col),.055,zOf(start.row));
      }
      actor.data=data;
      if(layoutChanged){actor.destination='';actor.path=[];actor.wait=0;}
    }
    if(layoutChanged){this.sessionSlots.clear();this.storyStages.clear();}
    this.syncStories();this.updateAtmosphere(this.time);
    this.updateSelection();
  }
  private makeWorker(data:StudioWorker):WorkerVisual {
    const root=new THREE.Group(),body=new THREE.Group(),head=new THREE.Group();root.userData.workerId=data.id;root.add(body);body.add(head);
    const seed=hash(data.id),skin=['#d7a17b','#a46e4f','#edbf96','#bd8c6a'][seed%4],hair=['#42352d','#6c4f35','#2f3939','#835e3f'][seed%4];
    this.box(body,.43,.51,.28,0,.89,0,data.color);this.box(body,.29,.045,.025,0,1.09,.155,'#e5e6d4');
    this.cylinder(head,.17,.31,0,1.29,0,skin);this.sphere(head,.176,.105,.169,0,1.445,-.012,hair);
    this.box(head,.29,.1,.16,0,1.445,-.055,hair);
    for(const x of [-.064,.064])this.box(head,.027,.031,.014,x,1.31,.16,'#333735');
    const leftArm=new THREE.Group(),rightArm=new THREE.Group();leftArm.position.set(-.28,1.09,0);rightArm.position.set(.28,1.09,0);body.add(leftArm,rightArm);
    for(const arm of [leftArm,rightArm]){this.box(arm,.14,.33,.16,0,-.16,0,data.color);this.box(arm,.12,.15,.13,0,-.39,0,skin);}
    const leftLeg=new THREE.Group(),rightLeg=new THREE.Group();leftLeg.position.set(-.11,.64,0);rightLeg.position.set(.11,.64,0);body.add(leftLeg,rightLeg);
    for(const leg of [leftLeg,rightLeg]){this.box(leg,.16,.49,.2,0,-.25,0,'#33474b');this.box(leg,.18,.11,.3,0,-.51,.044,'#e1dfca');}
    const cup=new THREE.Group();cup.position.set(0,-.39,.04);rightArm.add(cup);this.cylinder(cup,.072,.13,0,.015,0,'#e4deba');cup.visible=false;
    const book=new THREE.Group();body.add(book);book.position.set(0,1.0,.39);book.rotation.x=.35;
    this.box(book,.4,.045,.28,0,0,0,'#dce793');this.box(book,.36,.013,.25,0,.03,0,'#f7efda');
    this.box(book,.018,.017,.24,0,.044,0,'#aebc8c');book.visible=false;
    const phone=new THREE.Group();body.add(phone);phone.position.set(.24,1.28,.08);phone.rotation.z=-.12;
    this.box(phone,.055,.24,.12,0,0,0,'#263c44');this.box(phone,.01,.16,.087,.033,.01,0,'#a6d1ba',true);phone.visible=false;
    const portfolio=new THREE.Group();body.add(portfolio);portfolio.position.set(-.08,.99,.37);portfolio.rotation.x=.35;
    this.box(portfolio,.38,.045,.31,0,0,0,'#b98266');
    this.box(portfolio,.32,.018,.26,0,.033,0,'#f5edd8');
    for(let i=0;i<3;i++)this.box(portfolio,.07,.008,.06+i*.05,-.1+i*.1,.049,.065-i*.025,['#739f99','#d8cc8e','#a9ba74'][i]);
    portfolio.visible=false;
    const shadow=this.cylinder(root,.31,.014,0,.025,0,'#a68c65');shadow.scale.z=.26;
    return {root,body,head,leftArm,rightArm,leftLeg,rightLeg,cup,book,phone,portfolio,working:false,holding:false,shadow,data,path:[],destination:'',activity:'Arriving',wait:0,sitting:false,targetYaw:0,arrivalYaw:0,session:null,story:null,storyArrivalBy:0,sessionArrivalBy:0,sessionRouteSpeed:1,phase:(seed%100)/13};
  }
  private free(cell:Cell) {return !!this.snapshot&&cell.col>=0&&cell.row>=0&&cell.col<this.snapshot.cols&&cell.row<this.snapshot.rows&&!this.blocked.has(`${cell.col},${cell.row}`);}
  private nearestFree(cell:Cell) {
    if(this.free(cell))return cell;
    let best={col:0,row:0},distance=Infinity;
    for(let row=0;row<(this.snapshot?.rows??5);row++)for(let col=0;col<(this.snapshot?.cols??6);col++)if(this.free({col,row})) {
      const d=Math.abs(col-cell.col)+Math.abs(row-cell.row);if(d<distance){best={col,row};distance=d;}
    }
    return best;
  }
  private cellAt(position:THREE.Vector3):Cell {return {col:Math.floor(position.x/CELL+5),row:Math.floor(position.z/CELL+4)};}
  private findPath(start:Cell,target:Cell):Cell[] {
    if(!this.free(target))return [];
    const queue:Cell[]=[start],seen=new Set([`${start.col},${start.row}`]),previous=new Map<string,Cell>();
    let found=false;
    for(let i=0;i<queue.length;i++) {
      const cell=queue[i];if(cell.col===target.col&&cell.row===target.row){found=true;break;}
      for(const [dc,dr]of [[0,1],[1,0],[0,-1],[-1,0]]){
        const next={col:cell.col+dc,row:cell.row+dr},key=`${next.col},${next.row}`;
        if(this.free(next)&&!seen.has(key)){seen.add(key);previous.set(key,cell);queue.push(next);}
      }
    }
    if(!found)return [];
    const result:Cell[]=[];let current=target;
    while(current.col!==start.col||current.row!==start.row){result.push(current);current=previous.get(`${current.col},${current.row}`)!;}
    return result.reverse();
  }
  private furnitureAccess(item:StudioFurniture,from:Cell):{cell:Cell;point:THREE.Vector3;face:number;sit:boolean}|null {
    const visual=this.furniture.get(item.id)!;
    const [bw,bh]=SIZES[item.kind],w=item.rotation?bh:bw,h=item.rotation?bw:bh;
    const preferred=item.rotation?{col:item.col+w,row:item.row}:{col:item.col,row:item.row+h};
    const cells:Cell[]=[];
    for(let c=item.col;c<item.col+w;c++){cells.push({col:c,row:item.row+h},{col:c,row:item.row-1});}
    for(let r=item.row;r<item.row+h;r++){cells.push({col:item.col+w,row:r},{col:item.col-1,row:r});}
    const candidates=cells.filter(c=>this.free(c)).sort((a,b)=>{
      const pa=a.col===preferred.col&&a.row===preferred.row?-8:0,pb=b.col===preferred.col&&b.row===preferred.row?-8:0;
      return Math.abs(a.col-from.col)+Math.abs(a.row-from.row)+pa-Math.abs(b.col-from.col)-Math.abs(b.row-from.row)-pb;
    });
    const cell=candidates.find(c=>c.col===from.col&&c.row===from.row||this.findPath(from,c).length>0);if(!cell)return null;
    // Only an unobstructed front approach enters the reserved chair area; all other interactions stay in the aisle.
    const canSit=item.kind==='desk'&&cell.col===preferred.col&&cell.row===preferred.row;
    const point=canSit?new THREE.Vector3(-.42,0,.58).applyAxisAngle(new THREE.Vector3(0,1,0),visual.root.rotation.y).add(visual.root.position):new THREE.Vector3(xOf(cell.col),.055,zOf(cell.row));
    const face=canSit?Math.PI+visual.root.rotation.y:Math.atan2(visual.root.position.x-point.x,visual.root.position.z-point.z);
    return {cell,point,face,sit:canSit};
  }
  private activeSession(workerId:string):StudioSession|null {
    const state=this.snapshot?.state;if(!state)return null;
    const now=(state.day-1)*480+state.minute;
    return state.life?.sessions.find(session=>session.workerIds.includes(workerId)&&session.starts<=now&&session.ends>now)??null;
  }
  private mediationSlots(session:StudioSession,item:StudioFurniture):Cell[] {
    const cached=this.sessionSlots.get(session.id);if(cached)return cached;
    const [bw,bh]=SIZES[item.kind],w=item.rotation?bh:bw,h=item.rotation?bw:bh;
    const entry=this.nearestFree({col:0,row:this.snapshot!.rows-1}),candidates:Cell[]=[];
    const reachable=(cell:Cell)=>this.free(cell)&&(cell.col===entry.col&&cell.row===entry.row||this.findPath(entry,cell).length>0);
    for(let c=item.col;c<item.col+w;c++)for(const row of [item.row+h,item.row-1])if(reachable({col:c,row}))candidates.push({col:c,row});
    for(let r=item.row;r<item.row+h;r++)for(const col of [item.col+w,item.col-1])if(reachable({col,row:r}))candidates.push({col,row:r});
    // A table may have only one open edge. Use another reachable aisle tile rather than stack coworkers.
    if(candidates.length<session.workerIds.length) {
      const extra:Cell[]=[];
      for(let row=0;row<this.snapshot!.rows;row++)for(let col=0;col<this.snapshot!.cols;col++)if(reachable({col,row})&&!candidates.some(c=>c.col===col&&c.row===row))extra.push({col,row});
      extra.sort((a,b)=>Math.abs(a.col-item.col)+Math.abs(a.row-item.row)-Math.abs(b.col-item.col)-Math.abs(b.row-item.row));
      candidates.push(...extra.slice(0,session.workerIds.length-candidates.length));
    }
    const slots:Cell[]=[];if(candidates.length)slots.push(candidates.shift()!);
    while(candidates.length&&slots.length<session.workerIds.length) {
      candidates.sort((a,b)=>Math.min(...slots.map(s=>Math.abs(b.col-s.col)+Math.abs(b.row-s.row)))-Math.min(...slots.map(s=>Math.abs(a.col-s.col)+Math.abs(a.row-s.row))));
      slots.push(candidates.shift()!);
    }
    this.sessionSlots.set(session.id,slots);return slots;
  }
  private workAvailable(project:StudioProject) {
    return project.status==='active'&&(!project.production||(project.production.change?.status!=='pending'&&project.production.stages.some(stage=>stage.status==='working')));
  }
  private pinboardAccess(actor:WorkerVisual,from:Cell,session:StudioSession|null=null) {
    const snapshot=this.snapshot!,entry=this.nearestFree({col:0,row:snapshot.rows-1}),cells:Cell[]=[];
    for(let row=0;row<snapshot.rows;row++)for(let col=0;col<snapshot.cols;col++) {
      const cell={col,row};if(this.free(cell)&&(col===entry.col&&row===entry.row||this.findPath(entry,cell).length))cells.push(cell);
    }
    // Distinct reachable front-of-board positions keep held projects visibly gathered without overlaps.
    cells.sort((a,b)=>Math.abs(a.col-4)+a.row*2-Math.abs(b.col-4)-b.row*2||a.col-b.col);
    const waiting=session?.workerIds??snapshot.state.workers.filter(worker=>{
      const project=snapshot.state.projects.find(p=>p.id===worker.projectId);
      return project&&!this.workAvailable(project)&&project.status!=='delivered'&&project.status!=='lost'&&!worker.onBreak;
    }).map(worker=>worker.id);
    const cell=cells[Math.max(0,waiting.indexOf(actor.data.id))%Math.max(1,cells.length)];
    if(!cell||!(cell.col===from.col&&cell.row===from.row||this.findPath(from,cell).length))return null;
    const point=new THREE.Vector3(xOf(cell.col),.055,zOf(cell.row));
    return {cell,point,face:Math.atan2(-1.1-point.x,-6.51-point.z),sit:false};
  }
  private routeWorker(actor:WorkerVisual,simulationSpeed=1) {
    if(!this.snapshot)return;
    const story=this.storyForWorker(actor.data.id);if(story&&this.routeStory(actor,story))return;actor.story=null;
    const state=this.snapshot.state,data=actor.data,seed=hash(data.id);
    const routine=Math.floor((state.minute+seed%31)/27)%5;
    let activity='Thinking',target:StudioFurniture|undefined,atBoard=false;
    const project=state.projects.find(p=>p.id===data.projectId&&(p.status==='active'||p.status==='review'));
    const stage=project?.production?.stages.find(stage=>stage.status==='working'||stage.status==='approval');
    const session=this.activeSession(data.id),restoreSession=!!session&&actor.activity==='Arriving';actor.session=session;actor.working=false;actor.holding=false;
    if(session?.kind==='training') {target=state.furniture.find(f=>f.id===data.deskId);activity=`Practicing ${session.skill??'skills'}`;}
    else if(session?.kind==='mediation') {target=state.furniture.find(f=>f.kind==='meeting');activity='Team conversation';}
    else if(session?.kind==='project-review') {
      target=state.furniture.find(f=>f.kind==='meeting');atBoard=!target;
      const reviewing=state.projects.find(project=>project.id===session.projectId)?.production?.stages.find(stage=>stage.id===session.stageId);
      activity=`Reviewing ${reviewing?.title.toLowerCase()??'commission'}`;actor.holding=true;
    }
    else if(session?.kind==='client-care') {target=state.furniture.find(f=>f.kind==='coffee')??state.furniture.find(f=>f.kind==='lounge');activity=`Calling ${session.client??'a client'}`;}
    else if(data.onBreak) {target=state.furniture.find(f=>f.kind==='lounge')??state.furniture.find(f=>f.kind==='coffee');activity='Taking a break';}
    else if(project&&!this.workAvailable(project)) {
      atBoard=true;actor.holding=true;
      activity=project.production?.change?.status==='pending'?'Waiting for scope decision':stage?.status==='approval'?`${stage.title} ready for review`:'Ready to deliver';
    }
    else if(project&&data.deskId) {
      target=state.furniture.find(f=>f.id===data.deskId);actor.working=true;
      activity=stage?`${stage.skill[0].toUpperCase()+stage.skill.slice(1)} · ${stage.title}`:'Working';
    }
    else if(routine===0){target=state.furniture.find(f=>f.kind==='coffee');activity='Coffee break';}
    else if(routine===1){target=state.furniture.find(f=>f.kind==='meeting');activity='Sketching ideas';}
    else {target=state.furniture.find(f=>f.id===data.deskId)??state.furniture.find(f=>f.kind==='lounge');activity='Planning';}
    const destination=`${target?.id??(atBoard?'production-board':'idle')}:${session?.id??activity}`;
    if(actor.destination===destination)return;
    let start=this.cellAt(actor.root.position);
    const exit:THREE.Vector3[]=[];
    if(!this.free(start)) {
      // A worker seated inside their own desk footprint first retraces to its open front aisle.
      const previous=state.furniture.find(f=>f.id===actor.destination.split(':')[0]);
      const access=previous?this.furnitureAccess(previous,this.nearestFree(start)):null;
      const free=access?.cell??this.nearestFree(start);
      exit.push(new THREE.Vector3(xOf(free.col),.055,zOf(free.row)));start=free;
    }
    actor.sitting=false;actor.activity=activity;actor.destination=destination;
    let access=atBoard?this.pinboardAccess(actor,start,session):target?this.furnitureAccess(target,start):null;
    if(target&&(session?.kind==='mediation'||session?.kind==='project-review')) {
      const slots=this.mediationSlots(session,target),index=session.workerIds.indexOf(data.id),cell=slots[index];
      if(cell) {
        const other=slots.length>1?slots[(index+1)%slots.length]:null,point=new THREE.Vector3(xOf(cell.col),.055,zOf(cell.row));
        const center=this.furniture.get(target.id)!.root.position;
        access={cell,point,face:Math.atan2((other?xOf(other.col):center.x)-point.x,(other?zOf(other.row):center.z)-point.z),sit:false};
      }
    }
    if(access) {
      const cells=this.findPath(start,access.cell);
      actor.path=[...exit,...cells.map(c=>new THREE.Vector3(xOf(c.col),.055,zOf(c.row)))];
      if(!actor.path.length||actor.path[actor.path.length-1].distanceTo(access.point)>.08)actor.path.push(access.point);
      actor.targetYaw=access.face;actor.arrivalYaw=access.face;actor.sitting=access.sit;actor.wait=16+(seed%12);
      if(session) {
        const remaining=(session.ends-((state.day-1)*480+state.minute))/(4*simulationSpeed);
        actor.sessionArrivalBy=this.time+Math.max(.01,Math.min(1.2/simulationSpeed,remaining*.22));actor.sessionRouteSpeed=simulationSpeed;
        // A restored save represents a meeting already in progress, not workers entering the office again.
        if(restoreSession){actor.root.position.copy(access.point);actor.root.rotation.y=access.face;actor.path=[];}
      }
      return;
    }
    const possible:Cell[]=[];
    for(let row=0;row<this.snapshot.rows;row++)for(let col=0;col<this.snapshot.cols;col++)if(this.free({col,row}))possible.push({col,row});
    const targetCell=possible[(seed+Math.floor(state.minute/30))%Math.max(1,possible.length)]??start;
    actor.path=[...exit,...this.findPath(start,targetCell).map(c=>new THREE.Vector3(xOf(c.col),.055,zOf(c.row)))];actor.wait=20;actor.arrivalYaw=(seed%6)*Math.PI/3;actor.targetYaw=actor.arrivalYaw;
  }
  update(dt:number,time:number,simulationSpeed=1) {
    if(this.disposed)return;this.time=time;dt=clamp(dt,0,.1);simulationSpeed=clamp(simulationSpeed,1,4);
    this.updateAtmosphere(time);
    if(this.cameraTarget) {
      const amount=this.reducedMotion?1:1-Math.exp(-dt*4.2),target=this.cameraTarget;
      this.focus.lerp(target.focus,amount);this.angle+=(target.angle-this.angle)*amount;this.elevation+=(target.elevation-this.elevation)*amount;this.cameraZoom+=(target.zoom-this.cameraZoom)*amount;
      this.storyFraming+=((this.focusedStory?1:0)-this.storyFraming)*amount;this.updateCamera();
      if(!this.focusedStory&&this.focus.distanceTo(target.focus)<.003&&Math.abs(this.cameraZoom-target.zoom)<.003&&this.storyFraming<.003){this.cameraTarget=null;this.storyFraming=0;this.updateCamera();}
    }
    const actors=[...this.workers.values()];if(this.visitor)actors.push(this.visitor);
    for(const actor of actors) {
      actor.wait-=dt;
      if(actor===this.visitor&&actor.story)this.routeStory(actor,actor.story,actor.story.workerIds.length);else this.routeWorker(actor,simulationSpeed);
      const walking=actor.path.length>0;
      if(walking) {
        let step=(actor.data.onBreak?.92:1.16)*dt;
        if(actor.session) {
          if(actor.sessionRouteSpeed!==simulationSpeed) {
            actor.sessionArrivalBy=time+Math.max(0,actor.sessionArrivalBy-time)*actor.sessionRouteSpeed/simulationSpeed;
            actor.sessionRouteSpeed=simulationSpeed;
          }
          let distance=0,previous=actor.root.position;
          for(const point of actor.path){distance+=previous.distanceTo(point);previous=point;}
          const now=this.snapshot?((this.snapshot.state.day-1)*480+this.snapshot.state.minute):actor.session.starts;
          const remaining=(actor.session.ends-now)/(4*simulationSpeed);
          const budget=Math.min(actor.sessionArrivalBy-time,remaining*.22);
          step=Math.max(step,budget<=dt?distance+.001:distance*dt/budget);
        }
        if(actor.story) {
          let distance=0,previous=actor.root.position;for(const point of actor.path){distance+=previous.distanceTo(point);previous=point;}
          const budget=actor.storyArrivalBy-time;step=Math.max(step,budget<=dt?distance+.001:distance*dt/budget);
        }
        // Carry unused movement through corners; otherwise high speed spends a frame on every waypoint.
        while(step>0&&actor.path.length) {
          const next=actor.path[0],direction=next.clone().sub(actor.root.position);direction.y=0;
          const distance=direction.length();
          if(distance<=step){actor.root.position.copy(next);actor.path.shift();step-=distance;}
          else{direction.multiplyScalar(step/distance);actor.root.position.add(direction);actor.targetYaw=Math.atan2(direction.x,direction.z);step=0;}
        }
      }
      if(!actor.path.length)actor.targetYaw=actor.arrivalYaw;
      const yawDiff=Math.atan2(Math.sin(actor.targetYaw-actor.root.rotation.y),Math.cos(actor.targetYaw-actor.root.rotation.y));actor.root.rotation.y+=yawDiff*Math.min(1,dt*12);
      const phase=time*7+actor.phase,work=!walking&&actor.working;
      const seated=!walking&&actor.sitting;
      const mentoring=!walking&&actor.story?.kind==='mentorship'&&actor.story.status==='waiting';
      const training=!walking&&actor.session?.kind==='training'||mentoring,conversation=!walking&&(!!actor.story||actor.session?.kind==='mediation'||actor.session?.kind==='project-review'),calling=!walking&&actor.session?.kind==='client-care';
      actor.body.position.y=seated?-.16:walking?Math.abs(Math.sin(phase))*.035:this.reducedMotion?0:Math.sin(time*1.8+actor.phase)*.015;
      actor.body.rotation.x=training?-.09:work?-.065:actor.data.fatigue>78?-.085:0;
      actor.leftLeg.rotation.x=seated?-1.28:walking?Math.sin(phase)*.5:0;
      actor.rightLeg.rotation.x=seated?-1.28:walking?-Math.sin(phase)*.5:0;
      actor.leftArm.rotation.x=(training||actor.holding)?-1.2:conversation?-.6+Math.sin(time*2.1+actor.phase)*.25:work?-1.32+Math.sin(time*12+actor.phase)*.07:walking?-Math.sin(phase)*.42:0;
      actor.rightArm.rotation.x=calling?-2.55:training?-1.2:conversation?-.45+Math.sin(time*2.1+actor.phase+2)*.25:work?-1.35+Math.sin(time*12+actor.phase+1)*.07:walking?Math.sin(phase)*.42:actor.activity.includes('Coffee')?-1.0+Math.sin(time*1.7)*.2:0;
      actor.head.rotation.y=walking||this.reducedMotion?0:Math.sin(time*.7+actor.phase)*.1;actor.head.rotation.x=training?.14:conversation&&!this.reducedMotion?Math.sin(time*2+actor.phase)*.035:0;
      actor.book.visible=training;actor.portfolio.visible=actor.holding;actor.phone.visible=calling;actor.cup.visible=!walking&&actor.activity.includes('Coffee');
    }
    const plants=this.snapshot?.state.furniture.filter(f=>f.kind==='plant').length??0;
    const morale=(this.snapshot?.state.workers.reduce((sum,w)=>sum+w.morale,0)??60)/(this.snapshot?.state.workers.length||1);
    for(const visual of this.furniture.values()) {
      const occupant=this.snapshot?.state.workers.find(worker=>worker.deskId===visual.data.id);
      const working=!!occupant&&(()=>{
        const project=this.snapshot?.state.projects.find(project=>project.id===occupant.projectId);
        return !occupant.onBreak&&!this.activeSession(occupant.id)&&!this.storyForWorker(occupant.id)&&!!project&&this.workAvailable(project);
      })();
      const deskStory=visual.data.kind==='desk'&&!occupant&&this.snapshot?studioEmptyDeskStory(this.snapshot.state,visual.data.id):null;
      const vacated=!!deskStory&&(deskStory.visualKind==='resigned'||deskStory.visualKind==='rival'||deskStory.visualKind==='dismissed');
      if(visual.vacatedProp)visual.vacatedProp.visible=vacated;
      if(visual.lampGlow)visual.lampGlow.material=this.material(occupant?'#f6db95':'#6f7768',!!occupant);
      for(let i=0;i<visual.screens.length;i++){
        const screen=visual.screens[i];
        const color=visual.data.kind==='server'?(this.reducedMotion||Math.sin(time*3+i*2)>.25?'#c9ed8b':'#729996'):working?(this.atmosphere.period==='evening'?'#edcf9d':'#a0d4c5'):!occupant&&visual.data.kind==='desk'?(vacated?'#2d4046':'#455c61'):'#688e92';
        screen.material=this.material(color,true);
      }
      for(let i=0;i<visual.leaves.length;i++)visual.leaves[i].rotation.z=(this.reducedMotion?0:Math.sin(time*1.1+i)*.038)-(morale<30?.21:0)+(plants>3?.04:0);
    }
    if(this.selection.visible)this.selection.position.y=.05+(this.reducedMotion?0:Math.sin(time*3)*.015);
  }
  render() {if(!this.disposed)this.renderer.render(this.scene,this.camera);}
  resize() {
    const rect=this.canvas.getBoundingClientRect();this.width=Math.max(1,rect.width);this.height=Math.max(1,rect.height);
    if(this.focusedStory&&this.cameraTarget)this.cameraTarget.zoom=this.width<this.height?2.7:2.1;
    this.renderer.setSize(this.width,this.height,false);this.updateCamera();
  }
  private updateCamera() {
    const aspect=this.width/this.height;
    const full=this.snapshot?.state.expansion===2;
    const middle=this.snapshot?.state.expansion===1;
    const halfHeight=Math.max(full?10.8:middle?9.4:8.4,(full?11.8:middle?10.1:8.6)/aspect)/this.cameraZoom;
    this.camera.left=-halfHeight*aspect;this.camera.right=halfHeight*aspect;this.camera.top=halfHeight;this.camera.bottom=-halfHeight;
    const radius=31;this.camera.position.set(this.focus.x+Math.sin(this.angle)*radius,this.focus.y+radius*this.elevation,this.focus.z+Math.cos(this.angle)*radius);
    // Shift the *frustum*, not the characters: dialogue occupies the lower/left edge without changing their world positions.
    if(this.storyFraming>.001)this.camera.setViewOffset(this.width,this.height,-this.width*(this.width>this.height?.18:0)*this.storyFraming,this.height*(this.width>this.height?.09:.25)*this.storyFraming,this.width,this.height);
    else this.camera.clearViewOffset();
    this.camera.lookAt(this.focus);this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
  }
  rotate(delta:number) {if(this.focusedStory)return;this.cameraTarget=null;this.angle=clamp(this.angle+delta,.12,1.44);this.updateCamera();}
  zoom(delta:number) {if(this.focusedStory)return;this.cameraTarget=null;this.cameraZoom=clamp(this.cameraZoom+delta,.7,2.3);this.updateCamera();}
  resetCamera() {if(this.focusedStory)this.focusStory(null);this.cameraTarget=null;this.storyFraming=0;this.angle=.77;this.elevation=1.02;this.cameraZoom=1;this.focus.set(xOf(((this.snapshot?.cols??6)-1)/2)+.2,.5,zOf(((this.snapshot?.rows??5)-1)/2)+.4);this.updateCamera();}
  project(col:number,row:number,height=0) {return this.projectWorld(xOf(col),height,zOf(row));}
  private projectWorld(x:number,y:number,z:number) {
    this.projection.set(x,y,z).project(this.camera);return{x:(this.projection.x*.5+.5)*this.width,y:(-.5*this.projection.y+.5)*this.height};
  }
  getWorkers():StudioWorkerLabel[] {
    return [...this.workers.values()].map(actor=>{
      const p=this.projectWorld(actor.root.position.x,actor.root.position.y+1.8,actor.root.position.z);
      const project=this.snapshot?.state.projects.find(p=>p.id===actor.data.projectId);
      const session=actor.session,now=this.snapshot?((this.snapshot.state.day-1)*480+this.snapshot.state.minute):0;
      const stage=project?.production?.stages.find(stage=>stage.status==='working'||stage.status==='approval');
      const progress=session?clamp((now-session.starts)/Math.max(1,session.ends-session.starts),0,1):stage?clamp(stage.workDone/Math.max(1,stage.workTotal),0,1):project?clamp(project.workDone/Math.max(1,project.workTotal),0,1):0;
      return{id:actor.data.id,...p,activity:actor.path.length?`Walking · ${actor.activity.toLowerCase()}`:actor.activity,progress};
    });
  }
  getEmptyDeskLabels():StudioEmptyDeskLabel[] {
    if(!this.snapshot||this.disposed||this.buildMode||this.focusedStory)return [];
    const results:StudioEmptyDeskLabel[]=[];
    for(const visual of this.furniture.values()){
      if(visual.data.kind!=='desk')continue;
      if(this.snapshot.state.workers.some(w=>w.deskId===visual.data.id))continue;
      const story=studioEmptyDeskStory(this.snapshot.state,visual.data.id);
      if(story.visualKind!=='resigned'&&story.visualKind!=='rival'&&story.visualKind!=='dismissed')continue;
      const p=this.projectWorld(visual.root.position.x,visual.root.position.y+1.45,visual.root.position.z);
      results.push({furnitureId:visual.data.id,...p,label:story.label,kind:story.visualKind});
    }
    return results;
  }
  pick(clientX:number,clientY:number):StudioPick|null {
    const rect=this.canvas.getBoundingClientRect();if(!rect.width||!rect.height)return null;
    this.raycaster.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,-((clientY-rect.top)/rect.height)*2+1),this.camera);
    if(!this.raycaster.ray.intersectPlane(this.rayPlane,this.rayHit))return null;
    const cell=this.cellAt(this.rayHit);
    const inBounds=cell.col>=0&&cell.row>=0&&cell.col<10&&cell.row<8;
    const result:StudioPick={...cell};
    if(!this.buildMode) {
      this.world.updateMatrixWorld(true);
      const targets=[...this.workers.values()].map(a=>a.root).concat([...this.furniture.values()].map(f=>f.root)).concat([this.keepsakeShelfGroup]);
      const hits=this.raycaster.intersectObjects(targets,true);
      for(const hit of hits) {
        let object:THREE.Object3D|null=hit.object;
        while(object){
          if(object.userData.keepsakeShelf)return {...cell,keepsakeShelf:true};
          if(object.userData.workerId){const actor=this.workers.get(object.userData.workerId);return {...(actor?this.cellAt(actor.root.position):cell),workerId:object.userData.workerId};}
          if(object.userData.furnitureId){const item=this.furniture.get(object.userData.furnitureId)?.data;return {...(item?{col:item.col,row:item.row}:cell),furnitureId:object.userData.furnitureId};}
          object=object.parent;
        }
      }
    } else {
      result.furnitureId=this.snapshot?.state.furniture.find(item=>{const [bw,bh]=SIZES[item.kind],w=item.rotation?bh:bw,h=item.rotation?bw:bh;return cell.col>=item.col&&cell.col<item.col+w&&cell.row>=item.row&&cell.row<item.row+h;})?.id;
    }
    return inBounds?result:null;
  }
  setBuildMode(value:boolean){this.buildMode=value;this.grid.visible=value;if(!value)this.clearGhost();}
  setSelection(id:string|null) {this.selected=id;this.updateSelection();}
  private updateSelection() {
    const visual=this.selected?this.furniture.get(this.selected):null;this.selection.visible=!!visual;
    if(!visual)return;
    const [bw,bh]=SIZES[visual.data.kind],w=(visual.data.rotation?bh:bw)*CELL,h=(visual.data.rotation?bw:bh)*CELL;
    this.selection.position.set(visual.root.position.x,.05,visual.root.position.z);
    for(let i=0;i<4;i++) {
      const sx=i%2?-1:1,sz=i<2?-1:1;
      this.selectionCorners[i*2].position.set(sx*(w/2-.25),.025,sz*(h/2-.04));this.selectionCorners[i*2].rotation.y=0;
      this.selectionCorners[i*2+1].position.set(sx*(w/2-.04),.025,sz*(h/2-.25));this.selectionCorners[i*2+1].rotation.y=Math.PI/2;
    }
  }
  setGhost(kind:StudioFurnitureKind,col:number,row:number,rotation:0|1,valid:boolean) {
    if(!this.ghost||this.ghostKind!==kind) {
      this.clearGhost();this.ghost=this.model(kind).root;this.ghostKind=kind;
      this.ghost.traverse(object=>{if(object instanceof THREE.Mesh){object.material=this.ghostMaterial;object.castShadow=false;object.receiveShadow=false;object.renderOrder=4;}});this.world.add(this.ghost);
    }
    const [bw,bh]=SIZES[kind],w=rotation?bh:bw,h=rotation?bw:bh;
    this.ghost.position.set(xOf(col+(w-1)/2),.075,zOf(row+(h-1)/2));this.ghost.rotation.y=rotation?Math.PI/2:0;
    this.ghostMaterial.color.set(valid?'#e2f782':'#ed9378');
  }
  clearGhost(){if(this.ghost){this.disposeOwnedGeometry(this.ghost);this.world.remove(this.ghost);}this.ghost=null;this.ghostKind=null;}
  dispose() {
    if(this.disposed)return;this.disposed=true;
    this.clearGhost();
    this.disposeProductionCards();this.clearOwnedText(this.memoryDisplay);this.disposeOwnedGeometry(this.construction,true);
    this.floorInstanced?.dispose();this.cityWindowsInstanced?.dispose();this.rainInstanced?.dispose();
    this.motionQuery?.removeEventListener('change',this.motionChanged);
    this.canvas.removeEventListener('webglcontextlost',this.contextLost);this.canvas.removeEventListener('webglcontextrestored',this.contextRestored);
    const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
    this.scene.traverse(object=>{if(object instanceof THREE.Mesh){geometries.add(object.geometry);for(const m of Array.isArray(object.material)?object.material:[object.material])materials.add(m);}});
    for(const g of [this.boxGeo,this.cylinderGeo,this.sphereGeo,this.coneGeo])geometries.add(g);
    for(const mat of this.materials.values())materials.add(mat);materials.add(this.ghostMaterial);
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());this.textures.forEach(t=>t.dispose());this.envRT?.dispose();this.renderer.dispose();
    this.furniture.clear();this.workers.clear();this.scene.clear();
  }
}
