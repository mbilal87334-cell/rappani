import * as THREE from 'three';
import type { Product } from '../../App';
import {
  DepartmentDef,
  MegaMallPlan,
  ProductSlotPlacement,
  RETAIL_PALETTE,
} from './departmentConfig';

export interface SceneSwitchState {
  interiorLights: boolean;
  exteriorLights: boolean;
  displayLights: boolean;
  doorOpen: boolean;
  isNight: boolean;
}

export interface InteractiveTarget {
  mesh: THREE.Object3D;
  kind: 'department' | 'product';
  departmentId: string;
  product?: Product;
}

export interface StoreSceneHandles {
  root: THREE.Group;
  interactiveTargets: InteractiveTarget[];
  productMeshes: Map<string, THREE.Mesh>;
  departmentPads: Map<string, THREE.Mesh>;
  updateFrame: (
    state: SceneSwitchState,
    dt: number,
    view: { isOverview: boolean; cameraPos: THREE.Vector3; activeDeptId: string | null }
  ) => { loadedTextures: number; totalSlots: number };
  setHoveredTarget: (target: InteractiveTarget | null) => void;
  setHighlightedProductIds: (ids: Set<string>) => void;
  dispose: () => void;
}

function makeSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  textHex: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = textHex;
  ctx.font = 'bold 38px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), canvas.width / 2, 58, canvas.width - 48);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 112, canvas.width - 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawProductCardCanvas(
  product: Product,
  accentHex: string,
  loadedImg: HTMLImageElement | null
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 176;
  canvas.height = 216;
  const ctx = canvas.getContext('2d')!;

  // Clean Luxury Card Face
  ctx.fillStyle = '#FFFDF7';
  ctx.fillRect(0, 0, 176, 216);

  // Colored accent top header strip matching department
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 176, 7);

  // Subtle card border
  ctx.strokeStyle = '#DFC99B';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 172, 212);

  // Product Photo Box
  ctx.fillStyle = '#F5EFE2';
  ctx.fillRect(10, 12, 156, 126);

  if (loadedImg && loadedImg.naturalWidth > 0) {
    const pad = 6;
    const maxW = 156 - pad * 2;
    const maxH = 126 - pad * 2;
    const ratio = Math.min(maxW / loadedImg.naturalWidth, maxH / loadedImg.naturalHeight);
    const drawW = loadedImg.naturalWidth * ratio;
    const drawH = loadedImg.naturalHeight * ratio;
    const dx = 10 + (156 - drawW) / 2;
    const dy = 12 + (126 - drawH) / 2;
    ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
  } else {
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 42px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((product.name || 'R').charAt(0).toUpperCase(), 88, 75);
  }

  // Discount % Ribbon
  const hasDiscount = Boolean(product.originalPrice && product.originalPrice > product.price);
  if (hasDiscount && product.originalPrice) {
    const pct = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);
    if (pct > 0) {
      ctx.fillStyle = '#B91C1C';
      ctx.fillRect(10, 12, 54, 20);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`-${pct}%`, 37, 22);
    }
  }

  // Out of Stock Tag
  if (product.stock !== undefined && product.stock <= 0) {
    ctx.fillStyle = 'rgba(31, 20, 14, 0.78)';
    ctx.fillRect(10, 114, 156, 24);
    ctx.fillStyle = '#F5C451';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OUT OF STOCK', 88, 126);
  }

  // Product Name (clean 2-line wrap / trim)
  ctx.fillStyle = '#2E1E16';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const rawName = (product.name || 'Rappani Item').trim();
  const line1 = rawName.slice(0, 18);
  ctx.fillText(line1, 88, 156, 158);
  if (rawName.length > 18) {
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = '#6D4C3D';
    ctx.fillText(rawName.slice(18, 36), 88, 173, 158);
  }

  // Price Pill
  ctx.fillStyle = '#2E1E16';
  ctx.fillRect(14, 185, 148, 25);
  ctx.fillStyle = '#F5C451';
  ctx.font = 'bold 15px system-ui, sans-serif';
  const sellingText = `₹${Math.round(product.price || 0)}`;
  if (hasDiscount && product.originalPrice) {
    ctx.fillText(sellingText, 64, 198);
    ctx.fillStyle = '#D6C7B2';
    ctx.font = '12px system-ui, sans-serif';
    const mrp = `₹${Math.round(product.originalPrice)}`;
    ctx.fillText(mrp, 124, 198);
  } else {
    ctx.fillText(sellingText, 88, 198);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function buildStoreScene(
  scene: THREE.Scene,
  plan: MegaMallPlan,
  getOptimizedImageUrl: (url: string, width?: number) => string,
  lowEndDevice = false
): StoreSceneHandles {
  const root = new THREE.Group();
  scene.add(root);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const { bounds, departments, productSlots, promoIslands, checkoutLanes } = plan;
  const hallWidth = bounds.maxX - bounds.minX;
  const hallDepth = bounds.maxZ - bounds.minZ;
  const halfW = hallWidth / 2;

  // ---------- ARCHITECTURAL MATERIALS ----------
  const matCreamWall = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.warmCream, roughness: 0.84, metalness: 0.04 })
  );
  const matIvoryPlaster = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.softIvory, roughness: 0.78, metalness: 0.05 })
  );
  const matCocoa = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.darkCocoa, roughness: 0.5, metalness: 0.14 })
  );
  const matEarthy = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.earthyBrown, roughness: 0.68, metalness: 0.08 })
  );
  const matOak = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.terracottaOak, roughness: 0.58, metalness: 0.08 })
  );
  const matBrass = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.goldenYellow, roughness: 0.28, metalness: 0.78 })
  );
  const matSteel = track(
    new THREE.MeshStandardMaterial({ color: '#A8A39B', roughness: 0.3, metalness: 0.82 })
  );
  const matConveyor = track(
    new THREE.MeshStandardMaterial({ color: '#242220', roughness: 0.75, metalness: 0.1 })
  );
  const matGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: '#F5EFE4',
      transparent: true,
      opacity: 0.32,
      roughness: 0.08,
      metalness: 0.05,
    })
  );
  const matSkylight = track(
    new THREE.MeshStandardMaterial({
      color: '#FFF9EC',
      emissive: '#FFEAC2',
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.65,
      roughness: 0.2,
    })
  );
  const matInteriorLamp = track(
    new THREE.MeshStandardMaterial({
      color: '#FFF2C6',
      emissive: '#FFD97D',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    })
  );
  const matExteriorLamp = track(
    new THREE.MeshStandardMaterial({
      color: '#FFE9A8',
      emissive: '#FFCC55',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    })
  );
  const matDisplayStrip = track(
    new THREE.MeshStandardMaterial({
      color: '#FFF7DF',
      emissive: '#FFE18A',
      emissiveIntensity: 1.25,
      roughness: 0.2,
    })
  );
  const matFoliage = track(
    new THREE.MeshStandardMaterial({ color: '#3E6B48', roughness: 0.78 })
  );
  const matMarbleLight = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.marbleLight, roughness: 0.32, metalness: 0.06 })
  );
  const matMarbleCheck = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.marbleCheck, roughness: 0.34, metalness: 0.06 })
  );
  const matCardBack = track(
    new THREE.MeshStandardMaterial({ color: '#FFFBF2', roughness: 0.65, metalness: 0.04 })
  );

  // ---------- LIGHTING RIG ----------
  const hemiLight = new THREE.HemisphereLight('#FFF5DF', '#8E6D4E', 1.15);
  root.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#FFF3DC', 1.65);
  sunLight.position.set(22, 34, 24);
  if (!lowEndDevice) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 110;
    const sc = Math.max(halfW, hallDepth / 2) + 8;
    sunLight.shadow.camera.left = -sc;
    sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc;
    sunLight.shadow.camera.bottom = -sc;
    sunLight.shadow.bias = -0.0005;
  }
  root.add(sunLight);

  const interiorLights: THREE.PointLight[] = [];
  const exteriorLights: THREE.PointLight[] = [];
  const displayLights: THREE.PointLight[] = [];

  // ---------- EXTERIOR PLAZA & FOUNDATION ----------
  const outerGround = new THREE.Mesh(
    track(new THREE.BoxGeometry(hallWidth + 24, 0.3, hallDepth + 24)),
    track(new THREE.MeshStandardMaterial({ color: '#D7C4A5', roughness: 0.92 }))
  );
  outerGround.position.set(0, -0.2, 2);
  outerGround.receiveShadow = !lowEndDevice;
  root.add(outerGround);

  // South Plaza Entrance Walkway Pavers (Instanced)
  const paverGeo = track(new THREE.BoxGeometry(1.45, 0.06, 1.45));
  const paverMatrices: THREE.Matrix4[] = [];
  for (let px = -9.5; px <= 9.5; px += 1.65) {
    for (let pz = bounds.entranceZ + 0.9; pz <= bounds.entranceZ + 9.2; pz += 1.65) {
      paverMatrices.push(new THREE.Matrix4().makeTranslation(px, -0.02, pz));
    }
  }
  const instPavers = new THREE.InstancedMesh(paverGeo, matEarthy, paverMatrices.length);
  paverMatrices.forEach((m, i) => instPavers.setMatrixAt(i, m));
  instPavers.receiveShadow = !lowEndDevice;
  root.add(instPavers);

  // ---------- INTERIOR MALL TERRAZZO / MARBLE FLOOR ----------
  const baseFloor = new THREE.Mesh(
    track(new THREE.BoxGeometry(hallWidth + 0.6, 0.28, hallDepth + 0.6)),
    matMarbleLight
  );
  baseFloor.position.set(0, -0.02, 0);
  baseFloor.receiveShadow = !lowEndDevice;
  root.add(baseFloor);

  // Checkered Central Boulevard Floor Tiles (Instanced)
  const tileGeo = track(new THREE.BoxGeometry(1.9, 0.03, 1.9));
  const tileMatrices: THREE.Matrix4[] = [];
  let rowBit = 0;
  for (let tz = bounds.minZ + 1.2; tz <= bounds.maxZ - 1.2; tz += 2.0) {
    let colBit = rowBit % 2;
    for (let tx = -bounds.promenadeHalfWidth + 0.6; tx <= bounds.promenadeHalfWidth - 0.6; tx += 2.0) {
      if (colBit % 2 === 0) {
        tileMatrices.push(new THREE.Matrix4().makeTranslation(tx, 0.125, tz));
      }
      colBit++;
    }
    rowBit++;
  }
  if (tileMatrices.length > 0) {
    const instTiles = new THREE.InstancedMesh(tileGeo, matMarbleCheck, tileMatrices.length);
    tileMatrices.forEach((m, i) => instTiles.setMatrixAt(i, m));
    instTiles.receiveShadow = !lowEndDevice;
    root.add(instTiles);
  }

  // Brass Promenade Runway Strips running North-South
  [-bounds.promenadeHalfWidth, bounds.promenadeHalfWidth].forEach((bx) => {
    const brassStrip = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.14, 0.035, hallDepth - 1.2)),
      matBrass
    );
    brassStrip.position.set(bx, 0.128, 0);
    root.add(brassStrip);
  });

  // ---------- MALL WALLS & ARCHITECTURAL COLUMNS ----------
  const wallH = bounds.wallHeight;
  const wallThick = 0.42;

  // Back North Wall
  const northWall = new THREE.Mesh(
    track(new THREE.BoxGeometry(hallWidth + 0.6, wallH, wallThick)),
    matCreamWall
  );
  northWall.position.set(0, 0.12 + wallH / 2, bounds.minZ);
  root.add(northWall);

  // West & East Side Walls
  const sideWallGeo = track(new THREE.BoxGeometry(wallThick, wallH, hallDepth + 0.6));
  const westWall = new THREE.Mesh(sideWallGeo, matCreamWall);
  westWall.position.set(bounds.minX, 0.12 + wallH / 2, 0);
  const eastWall = new THREE.Mesh(sideWallGeo, matCreamWall);
  eastWall.position.set(bounds.maxX, 0.12 + wallH / 2, 0);
  root.add(westWall, eastWall);

  // Dark Cocoa Baseboard Trim on Perimeter Walls
  const baseNorth = new THREE.Mesh(
    track(new THREE.BoxGeometry(hallWidth + 0.7, 0.45, wallThick + 0.1)),
    matCocoa
  );
  baseNorth.position.set(0, 0.34, bounds.minZ);
  const baseSideGeo = track(new THREE.BoxGeometry(wallThick + 0.1, 0.45, hallDepth + 0.7));
  const baseWest = new THREE.Mesh(baseSideGeo, matCocoa);
  baseWest.position.set(bounds.minX, 0.34, 0);
  const baseEast = new THREE.Mesh(baseSideGeo, matCocoa);
  baseEast.position.set(bounds.maxX, 0.34, 0);
  root.add(baseNorth, baseWest, baseEast);

  // ---------- GRAND SOUTH GLASS ENTRANCE FACADE & ANIMATED DOUBLE DOORS ----------
  const doorOpeningHalf = 3.2; // 6.4m wide grand entrance!
  const southSegW = (hallWidth - doorOpeningHalf * 2) / 2;

  [-1, 1].forEach((side) => {
    const segCenterX = side * (doorOpeningHalf + southSegW / 2);
    const wingWall = new THREE.Mesh(
      track(new THREE.BoxGeometry(southSegW, wallH, wallThick)),
      matIvoryPlaster
    );
    wingWall.position.set(segCenterX, 0.12 + wallH / 2, bounds.entranceZ);

    // Tall Storefront Showcase Window Frame in each wing
    const winGlass = new THREE.Mesh(
      track(new THREE.BoxGeometry(southSegW - 2.4, 3.2, 0.12)),
      matGlass
    );
    winGlass.position.set(segCenterX, 2.25, bounds.entranceZ + 0.12);

    const winSill = new THREE.Mesh(
      track(new THREE.BoxGeometry(southSegW - 2.1, 0.25, 0.56)),
      matCocoa
    );
    winSill.position.set(segCenterX, 0.55, bounds.entranceZ + 0.08);
    root.add(wingWall, winGlass, winSill);
  });

  // Grand Entrance Archway Header & Main Illuminated Mall Marquee
  const headerBeam = new THREE.Mesh(
    track(new THREE.BoxGeometry(doorOpeningHalf * 2 + 1.4, 2.1, 0.85)),
    matCocoa
  );
  headerBeam.position.set(0, 4.9, bounds.entranceZ + 0.1);
  root.add(headerBeam);

  const marqueeCanopy = new THREE.Mesh(
    track(new THREE.BoxGeometry(doorOpeningHalf * 2 + 2.8, 0.35, 3.4)),
    matBrass
  );
  marqueeCanopy.position.set(0, 3.75, bounds.entranceZ + 1.55);
  root.add(marqueeCanopy);

  const mainSignTex = track(
    makeSignTexture(
      'RAPPANI STORE',
      `MEGA SHOPPING MALL  •  ${productSlots.length}+ LIVE PRODUCTS`,
      '#2E1E16',
      '#FFFBF2',
      '#F5C451'
    )
  );
  const mainSignMat = track(
    new THREE.MeshStandardMaterial({
      map: mainSignTex,
      emissiveMap: mainSignTex,
      emissive: '#FFE099',
      emissiveIntensity: 0.9,
      roughness: 0.3,
    })
  );
  const mainSignBoard = new THREE.Mesh(
    track(new THREE.BoxGeometry(doorOpeningHalf * 2 + 1.2, 1.55, 0.16)),
    mainSignMat
  );
  mainSignBoard.position.set(0, 5.05, bounds.entranceZ + 0.55);
  root.add(mainSignBoard);

  // Dual Wide Glass Pivoting Entrance Doors
  const doorW = doorOpeningHalf - 0.15;
  const doorH = 3.45;
  const leftDoorPivot = new THREE.Group();
  leftDoorPivot.position.set(-doorOpeningHalf, 0.12, bounds.entranceZ);
  const rightDoorPivot = new THREE.Group();
  rightDoorPivot.position.set(doorOpeningHalf, 0.12, bounds.entranceZ);

  const buildDoorLeaf = (sign: number) => {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(doorW, doorH, 0.12)), matCocoa);
    frame.position.set(sign * (doorW / 2), doorH / 2, 0);
    const pane = new THREE.Mesh(
      track(new THREE.BoxGeometry(doorW - 0.32, doorH - 0.42, 0.14)),
      matGlass
    );
    pane.position.set(sign * (doorW / 2), doorH / 2, 0);
    const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.9, 0.24)), matBrass);
    handle.position.set(sign * (doorW - 0.28), 1.45, 0);
    g.add(frame, pane, handle);
    return g;
  };
  leftDoorPivot.add(buildDoorLeaf(1));
  rightDoorPivot.add(buildDoorLeaf(-1));
  root.add(leftDoorPivot, rightDoorPivot);

  // Outdoor Plaza Avenue Lamps & Entry Planters
  [-5.2, 5.2].forEach((lx) => {
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.14, 3.8, 10)), matCocoa);
    post.position.set(lx, 1.9, bounds.entranceZ + 5.2);
    const globe = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 12, 10)), matExteriorLamp);
    globe.position.set(lx, 3.9, bounds.entranceZ + 5.2);
    const lgt = new THREE.PointLight('#FFDF9E', 2.0, 18, 1.5);
    lgt.position.set(lx, 3.9, bounds.entranceZ + 5.2);
    root.add(post, globe, lgt);
    exteriorLights.push(lgt);

    // Entrance Planters
    const pot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.55, 0.42, 0.72, 12)), matEarthy);
    pot.position.set(lx * 0.72, 0.45, bounds.entranceZ + 1.8);
    const bush = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.65, 1)), matFoliage);
    bush.position.set(lx * 0.72, 1.15, bounds.entranceZ + 1.8);
    root.add(pot, bush);
  });

  // ---------- CEILING CANOPY & SKYLIGHTS (Hidden in Overview Mode for Architectural Cutaway) ----------
  const ceilingGroup = new THREE.Group();
  root.add(ceilingGroup);

  const ceilingY = bounds.ceilingHeight;
  const beamGeo = track(new THREE.BoxGeometry(hallWidth, 0.28, 0.34));
  const beamMatrices: THREE.Matrix4[] = [];
  for (let bz = bounds.minZ + 2; bz <= bounds.maxZ - 2; bz += 5.5) {
    beamMatrices.push(new THREE.Matrix4().makeTranslation(0, ceilingY, bz));
  }
  const instBeams = new THREE.InstancedMesh(beamGeo, matCocoa, beamMatrices.length);
  beamMatrices.forEach((m, i) => instBeams.setMatrixAt(i, m));
  ceilingGroup.add(instBeams);

  // Translucent Atrium Skylight Strips running down Promenade
  for (let sz = bounds.minZ + 4; sz <= bounds.maxZ - 4; sz += 6.5) {
    const skyPanel = new THREE.Mesh(
      track(new THREE.BoxGeometry(bounds.promenadeHalfWidth * 1.8, 0.08, 4.4)),
      matSkylight
    );
    skyPanel.position.set(0, ceilingY + 0.16, sz);
    ceilingGroup.add(skyPanel);

    // Hanging Chandelier Drop Light
    const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8)), matBrass);
    rod.position.set(0, ceilingY - 0.5, sz);
    const lampRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.55, 0.4, 0.25, 14)), matInteriorLamp);
    lampRing.position.set(0, ceilingY - 1.05, sz);
    ceilingGroup.add(rod, lampRing);

    const pLight = new THREE.PointLight('#FFF0CC', 2.2, 18, 1.4);
    pLight.position.set(0, ceilingY - 1.2, sz);
    root.add(pLight);
    interiorLights.push(pLight);
  }

  // Structural Atrium Brass-Capped Columns flanking the Central Boulevard (Instanced)
  const colGeo = track(new THREE.CylinderGeometry(0.24, 0.28, ceilingY, 12));
  const colMatrices: THREE.Matrix4[] = [];
  for (let cz = bounds.minZ + 4; cz <= bounds.maxZ - 4; cz += 9.0) {
    [-bounds.promenadeHalfWidth - 0.2, bounds.promenadeHalfWidth + 0.2].forEach((cx) => {
      colMatrices.push(new THREE.Matrix4().makeTranslation(cx, ceilingY / 2, cz));
    });
  }
  const instCols = new THREE.InstancedMesh(colGeo, matCocoa, colMatrices.length);
  colMatrices.forEach((m, i) => instCols.setMatrixAt(i, m));
  root.add(instCols);

  // ---------- SHOPPING TROLLEYS & BASKET CORRAL (South Left Entrance) ----------
  const trolleyBaseGeo = track(new THREE.BoxGeometry(0.62, 0.45, 0.92));
  const trolleyFrameGeo = track(new THREE.BoxGeometry(0.66, 0.08, 0.96));
  const trolleyMatrices: THREE.Matrix4[] = [];
  for (let ti = 0; ti < 4; ti++) {
    trolleyMatrices.push(new THREE.Matrix4().makeTranslation(-3.4, 0.58, bounds.entranceZ - 2.6 - ti * 0.72));
  }
  const instTrolleyBaskets = new THREE.InstancedMesh(trolleyBaseGeo, matSteel, trolleyMatrices.length);
  const instTrolleyRims = new THREE.InstancedMesh(trolleyFrameGeo, matBrass, trolleyMatrices.length);
  trolleyMatrices.forEach((m, i) => {
    instTrolleyBaskets.setMatrixAt(i, m);
    instTrolleyRims.setMatrixAt(i, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.24, 0)));
  });
  root.add(instTrolleyBaskets, instTrolleyRims);

  // Basket Stack next to trolleys
  const basketStack = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.75, 0.42)), matEarthy);
  basketStack.position.set(-2.35, 0.5, bounds.entranceZ - 2.2);
  root.add(basketStack);

  // ---------- MULTI-LANE CHECKOUT COUNTERS (South Right) ----------
  checkoutLanes.forEach((lane) => {
    const cg = new THREE.Group();
    cg.position.set(lane.center[0], 0.12, lane.center[2]);
    cg.rotation.y = lane.rotationY;

    const counterBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 0.98, 2.8)), matCocoa);
    counterBody.position.set(0, 0.49, 0);
    const conveyor = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.06, 2.2)), matConveyor);
    conveyor.position.set(0, 1.0, 0.1);
    const posStand = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.42, 0.14)), matSteel);
    posStand.position.set(-0.34, 1.18, -0.5);
    const posScreen = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.3, 0.06)), matInteriorLamp);
    posScreen.position.set(-0.34, 1.4, -0.45);
    const lanePole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8)), matBrass);
    lanePole.position.set(0.42, 1.9, -0.95);
    const laneSignTex = track(
      makeSignTexture(`EXPRESS ${lane.laneNumber}`, 'CHECKOUT', '#2E1E16', '#FFFBF2', '#F5C451')
    );
    const laneSign = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.85, 0.4, 0.1)),
      track(new THREE.MeshStandardMaterial({ map: laneSignTex }))
    );
    laneSign.position.set(0.42, 2.85, -0.95);

    cg.add(counterBody, conveyor, posStand, posScreen, lanePole, laneSign);
    root.add(cg);
  });

  // ---------- CENTRE PROMOTIONAL DISPLAY ISLANDS ----------
  promoIslands.forEach((island) => {
    const ig = new THREE.Group();
    ig.position.set(island.center[0], 0.12, island.center[2]);

    const lowerTier = new THREE.Mesh(
      track(new THREE.CylinderGeometry(island.radius, island.radius + 0.12, 0.72, 8)),
      matCocoa
    );
    lowerTier.position.y = 0.36;
    const brassTrim = new THREE.Mesh(
      track(new THREE.CylinderGeometry(island.radius + 0.06, island.radius + 0.06, 0.08, 8)),
      matBrass
    );
    brassTrim.position.y = 0.74;
    const topDeck = new THREE.Mesh(
      track(new THREE.CylinderGeometry(island.radius * 0.62, island.radius * 0.66, 0.35, 8)),
      matOak
    );
    topDeck.position.y = 0.94;

    const signTex = track(
      makeSignTexture(island.label, 'LIVE OFFERS & PICKS', '#2E1E16', '#FFFBF2', '#F5C451')
    );
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 8)), matBrass);
    pole.position.y = 1.75;
    const topper = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.5, 0.48, 0.1)),
      track(new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: '#FFDF9E', emissiveIntensity: 0.4 }))
    );
    topper.position.y = 2.48;

    ig.add(lowerTier, brassTrim, topDeck, pole, topper);
    root.add(ig);
  });

  // ---------- COLLECT INSTANCED RACK & SHELF ARCHITECTURE FOR ALL DEPARTMENTS ----------
  const interactiveTargets: InteractiveTarget[] = [];
  const productMeshes = new Map<string, THREE.Mesh>();
  const departmentPads = new Map<string, THREE.Mesh>();

  const shelfBoardMatrices: THREE.Matrix4[] = [];
  const gondolaCoreMatrices: THREE.Matrix4[] = [];
  const uprightMatrices: THREE.Matrix4[] = [];
  const priceRailMatrices: THREE.Matrix4[] = [];
  const ledStripMatrices: THREE.Matrix4[] = [];

  const unitBoxGeo = track(new THREE.BoxGeometry(1, 1, 1));

  departments.forEach((dept: DepartmentDef) => {
    const bw = dept.bounds.maxX - dept.bounds.minX;
    const bd = dept.bounds.maxZ - dept.bounds.minZ;
    const [cx, , cz] = dept.center;

    // 1. Subtle Warm Carpet / Accent Department Floor Zone + Interactive Clickable Floor Pad
    const padMat = track(
      new THREE.MeshStandardMaterial({
        color: dept.accentHex,
        roughness: 0.72,
        transparent: true,
        opacity: 0.14,
      })
    );
    const padMesh = new THREE.Mesh(track(new THREE.BoxGeometry(bw - 0.5, 0.025, bd - 0.5)), padMat);
    padMesh.position.set(cx, 0.132, cz);
    padMesh.userData = { kind: 'department', departmentId: dept.id };
    root.add(padMesh);
    departmentPads.set(dept.id, padMesh);
    interactiveTargets.push({ mesh: padMesh, kind: 'department', departmentId: dept.id });

    // 2. Overhead Hanging Aisle Category Signboard facing Main Promenade + Aisles
    const deptSignTex = track(
      makeSignTexture(dept.name, `${dept.products.length} PRODUCTS  •  ${dept.tagline}`, '#2E1E16', '#FFFBF2', dept.accentHex)
    );
    const signBoard = new THREE.Mesh(
      track(new THREE.BoxGeometry(3.4, 0.96, 0.16)),
      track(
        new THREE.MeshStandardMaterial({
          map: deptSignTex,
          emissiveMap: deptSignTex,
          emissive: '#FFE8B0',
          emissiveIntensity: 0.42,
          roughness: 0.35,
        })
      )
    );
    signBoard.position.set(dept.signPos[0], dept.signPos[1], dept.signPos[2]);
    // Rotate toward center promenade cleanly
    signBoard.rotation.y = dept.side === 'left' ? Math.PI / 2 - 0.18 : -Math.PI / 2 + 0.18;
    signBoard.userData = { kind: 'department', departmentId: dept.id };
    root.add(signBoard);
    interactiveTargets.push({ mesh: signBoard, kind: 'department', departmentId: dept.id });

    // Add 1 warm aisle light per department zone (light count bounded nicely)
    if (displayLights.length < 18) {
      const dl = new THREE.PointLight('#FFE8B6', 1.45, 13.5, 1.5);
      dl.position.set(cx, 3.85, cz);
      root.add(dl);
      displayLights.push(dl);
    }

    // 3. Register Gondolas, End-Caps & Wall Racks into shared InstancedMesh matrices
    dept.racks.forEach((rack) => {
      const isAlongZ = rack.kind === 'wall' || rack.kind === 'endcap';
      const sizeX = isAlongZ ? rack.depth : rack.length;
      const sizeZ = isAlongZ ? rack.length : rack.depth;
      const rx = rack.center[0];
      const rz = rack.center[2];
      const rackHeight = 0.56 + rack.tiers * 0.66;

      // Central solid dark cocoa backboard core
      const coreScaleX = isAlongZ ? 0.14 : rack.length - 0.1;
      const coreScaleZ = isAlongZ ? rack.length - 0.1 : 0.14;
      gondolaCoreMatrices.push(
        new THREE.Matrix4()
          .makeTranslation(rx, rackHeight / 2 + 0.12, rz)
          .scale(new THREE.Vector3(coreScaleX, rackHeight, coreScaleZ))
      );

      // Bottom Oak Deck Plinth
      shelfBoardMatrices.push(
        new THREE.Matrix4()
          .makeTranslation(rx, 0.34, rz)
          .scale(new THREE.Vector3(sizeX, 0.44, sizeZ))
      );

      // Upper Display Shelves + Brass Price Rails
      for (let t = 0; t < rack.tiers; t++) {
        const sy = 0.56 + t * 0.66;
        shelfBoardMatrices.push(
          new THREE.Matrix4()
            .makeTranslation(rx, sy, rz)
            .scale(new THREE.Vector3(sizeX, 0.06, sizeZ))
        );
        // Brass edge rail
        if (rack.kind === 'gondola') {
          [-sizeZ / 2, sizeZ / 2].forEach((oz) => {
            priceRailMatrices.push(
              new THREE.Matrix4()
                .makeTranslation(rx, sy - 0.01, rz + oz)
                .scale(new THREE.Vector3(sizeX, 0.05, 0.04))
            );
          });
        } else {
          const inward = dept.side === 'left' ? 1 : -1;
          priceRailMatrices.push(
            new THREE.Matrix4()
              .makeTranslation(rx + inward * (sizeX / 2), sy - 0.01, rz)
              .scale(new THREE.Vector3(0.04, 0.05, sizeZ))
          );
        }
      }

      // Top LED Display Valance Strip
      ledStripMatrices.push(
        new THREE.Matrix4()
          .makeTranslation(rx, rackHeight + 0.1, rz)
          .scale(new THREE.Vector3(sizeX * 0.96, 0.07, sizeZ * 0.92))
      );

      // Brass End Uprights
      const endOffsets = [-rack.length / 2 + 0.08, rack.length / 2 - 0.08];
      endOffsets.forEach((off) => {
        const ux = isAlongZ ? rx : rx + off;
        const uz = isAlongZ ? rz + off : rz;
        uprightMatrices.push(
          new THREE.Matrix4()
            .makeTranslation(ux, rackHeight / 2 + 0.12, uz)
            .scale(new THREE.Vector3(0.09, rackHeight, 0.09))
        );
      });
    });
  });

  const addInstancedBoxes = (matrices: THREE.Matrix4[], mat: THREE.Material, castShadow = false) => {
    if (matrices.length === 0) return;
    const im = new THREE.InstancedMesh(unitBoxGeo, mat, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = castShadow && !lowEndDevice;
    im.receiveShadow = !lowEndDevice;
    root.add(im);
  };

  addInstancedBoxes(gondolaCoreMatrices, matCocoa, true);
  addInstancedBoxes(shelfBoardMatrices, matOak, true);
  addInstancedBoxes(uprightMatrices, matBrass, false);
  addInstancedBoxes(priceRailMatrices, matBrass, false);
  addInstancedBoxes(ledStripMatrices, matDisplayStrip, false);

  // ---------- BUILD INSTANCED PRODUCT BACKINGS + INTERACTIVE DISPLAY FACES (UP TO ~960 ITEMS) ----------
  const cardBackMatrices: THREE.Matrix4[] = [];
  const priceEaselMatrices: THREE.Matrix4[] = [];
  const faceGeo = track(new THREE.PlaneGeometry(0.56, 0.68));
  const sharedInitialMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FFF9EC',
      roughness: 0.45,
      metalness: 0.05,
    })
  );

  interface SlotState {
    slot: ProductSlotPlacement;
    faceMesh: THREE.Mesh;
    accentHex: string;
    cardRendered: boolean;
    photoRequested: boolean;
    photoApplied: boolean;
  }

  const slotStates: SlotState[] = [];
  const deptColorById = new Map(departments.map((d) => [d.id, d.accentHex]));

  productSlots.forEach((slot) => {
    const [px, py, pz] = slot.position;
    const s = slot.scale;
    const rotQ = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(slot.tiltX, slot.rotationY, 0, 'YXZ')
    );

    // 3D Packaging Backing Box (batched via InstancedMesh!)
    const backOffset = new THREE.Vector3(0, 0, -0.042 * s).applyQuaternion(rotQ);
    cardBackMatrices.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(px, py, pz).add(backOffset),
        rotQ,
        new THREE.Vector3(0.56 * s, 0.68 * s, 0.08 * s)
      )
    );

    // Shelf Brass Price Easel below card
    priceEaselMatrices.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(px, py - 0.34 * s, pz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, slot.rotationY, 0)),
        new THREE.Vector3(0.42 * s, 0.05 * s, 0.14 * s)
      )
    );

    // Front Interactive Display Plane
    const faceMesh = new THREE.Mesh(faceGeo, sharedInitialMat);
    faceMesh.position.set(px, py, pz);
    faceMesh.rotation.set(slot.tiltX, slot.rotationY, 0, 'YXZ');
    faceMesh.scale.setScalar(s);
    faceMesh.userData = {
      kind: 'product',
      product: slot.product,
      departmentId: slot.departmentId,
    };
    root.add(faceMesh);

    if (!productMeshes.has(slot.product.id)) {
      productMeshes.set(slot.product.id, faceMesh);
    }
    interactiveTargets.push({
      mesh: faceMesh,
      kind: 'product',
      departmentId: slot.departmentId,
      product: slot.product,
    });

    slotStates.push({
      slot,
      faceMesh,
      accentHex: deptColorById.get(slot.departmentId) || '#C9A227',
      cardRendered: false,
      photoRequested: false,
      photoApplied: false,
    });
  });

  addInstancedBoxes(cardBackMatrices, matCardBack, false);
  addInstancedBoxes(priceEaselMatrices, matBrass, false);

  // ---------- ASYNC PRIORITY IMAGE & TEXTURE STREAMER ----------
  const imgPromiseCache = new Map<string, Promise<HTMLImageElement | null>>();
  let inFlightLoads = 0;
  const MAX_CONCURRENT_IMG = 6;
  let totalTexturesUpgraded = 0;

  const loadImageWithCorsFallback = (rawUrl: string): Promise<HTMLImageElement | null> => {
    if (!rawUrl) return Promise.resolve(null);
    if (imgPromiseCache.has(rawUrl)) return imgPromiseCache.get(rawUrl)!;

    const p = new Promise<HTMLImageElement | null>((resolve) => {
      const optUrl = getOptimizedImageUrl(rawUrl, 256);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => {
        // Fallback through our SSRF-safe server CORS proxy for external image CDNs
        if (optUrl.startsWith('http://') || optUrl.startsWith('https://')) {
          const proxyImg = new Image();
          proxyImg.crossOrigin = 'anonymous';
          proxyImg.onload = () => resolve(proxyImg);
          proxyImg.onerror = () => resolve(null);
          proxyImg.src = `/api/image-proxy?url=${encodeURIComponent(optUrl)}`;
        } else {
          resolve(null);
        }
      };
      img.src = optUrl;
    });

    imgPromiseCache.set(rawUrl, p);
    return p;
  };

  let highlightedIds = new Set<string>();
  let currentHovered: InteractiveTarget | null = null;
  let currentDoorAngle = 0;
  let ceilingVisible = true;

  const daySkyColor = new THREE.Color('#EFE6D5');
  const nightSkyColor = new THREE.Color('#131118');
  const daySunColor = new THREE.Color('#FFF3DC');
  const nightMoonColor = new THREE.Color('#7B93C9');

  const applyHighlightMaterial = (mesh: THREE.Mesh, isHovered: boolean, isSearchMatch: boolean) => {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat === sharedInitialMat) return;
    if (isHovered) {
      mat.emissive.set('#D4AF37');
      mat.emissiveIntensity = 0.36;
      mesh.scale.setScalar(1.08);
    } else if (isSearchMatch) {
      mat.emissive.set('#F59E0B');
      mat.emissiveIntensity = 0.42;
      mesh.scale.setScalar(1.09);
    } else {
      mat.emissive.set('#000000');
      mat.emissiveIntensity = 0;
      const baseScale = slotStates.find((s) => s.faceMesh === mesh)?.slot.scale || 1;
      mesh.scale.setScalar(baseScale);
    }
  };

  const setHoveredTarget = (target: InteractiveTarget | null) => {
    if (currentHovered && currentHovered.mesh instanceof THREE.Mesh) {
      if (currentHovered.kind === 'product' && currentHovered.product) {
        applyHighlightMaterial(
          currentHovered.mesh,
          false,
          highlightedIds.has(currentHovered.product.id)
        );
      } else if (currentHovered.kind === 'department') {
        const m = currentHovered.mesh.material as THREE.MeshStandardMaterial;
        m.emissiveIntensity = 0.42;
      }
    }
    currentHovered = target;
    if (target && target.mesh instanceof THREE.Mesh) {
      if (target.kind === 'product') {
        applyHighlightMaterial(target.mesh, true, false);
      } else if (target.kind === 'department') {
        const m = target.mesh.material as THREE.MeshStandardMaterial;
        m.emissiveIntensity = 0.85;
      }
    }
  };

  const setHighlightedProductIds = (ids: Set<string>) => {
    highlightedIds = ids;
    for (const s of slotStates) {
      const isMatch = ids.has(s.slot.product.id);
      const isHov = currentHovered?.mesh === s.faceMesh;
      applyHighlightMaterial(s.faceMesh, isHov, isMatch);
    }
  };

  const stepProgressiveStreaming = (cameraPos: THREE.Vector3, activeDeptId: string | null) => {
    // 1. Render crisp product label CanvasTextures in non-blocking micro-batches (12 per frame)
    let renderedThisFrame = 0;
    const unrendered = slotStates.filter((s) => !s.cardRendered);
    if (unrendered.length > 0) {
      // Prioritize active department, promo tables, and nearest products
      unrendered.sort((a, b) => {
        const aPri = (a.slot.departmentId === activeDeptId ? -1000 : 0) + (a.slot.slotKind === 'promo' ? -500 : 0);
        const bPri = (b.slot.departmentId === activeDeptId ? -1000 : 0) + (b.slot.slotKind === 'promo' ? -500 : 0);
        if (aPri !== bPri) return aPri - bPri;
        const da = cameraPos.distanceToSquared(new THREE.Vector3(...a.slot.position));
        const db = cameraPos.distanceToSquared(new THREE.Vector3(...b.slot.position));
        return da - db;
      });

      for (let i = 0; i < Math.min(12, unrendered.length); i++) {
        const st = unrendered[i];
        const cardTex = track(drawProductCardCanvas(st.slot.product, st.accentHex, null));
        const mat = track(
          new THREE.MeshStandardMaterial({
            map: cardTex,
            roughness: 0.4,
            metalness: 0.05,
          })
        );
        st.faceMesh.material = mat;
        st.cardRendered = true;
        if (highlightedIds.has(st.slot.product.id)) {
          applyHighlightMaterial(st.faceMesh, false, true);
        }
        renderedThisFrame++;
      }
    }

    // 2. Fetch real photos cleanly for rendered cards (throttled at MAX_CONCURRENT_IMG = 6)
    if (renderedThisFrame === 0 && inFlightLoads < MAX_CONCURRENT_IMG) {
      const candidates = slotStates.filter(
        (s) => s.cardRendered && !s.photoRequested && Boolean(s.slot.product.image)
      );
      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          const aPri = (a.slot.departmentId === activeDeptId ? -1000 : 0) + (a.slot.slotKind === 'promo' ? -600 : 0);
          const bPri = (b.slot.departmentId === activeDeptId ? -1000 : 0) + (b.slot.slotKind === 'promo' ? -600 : 0);
          if (aPri !== bPri) return aPri - bPri;
          const da = cameraPos.distanceToSquared(new THREE.Vector3(...a.slot.position));
          const db = cameraPos.distanceToSquared(new THREE.Vector3(...b.slot.position));
          return da - db;
        });

        while (inFlightLoads < MAX_CONCURRENT_IMG && candidates.length > 0) {
          const st = candidates.shift()!;
          st.photoRequested = true;
          inFlightLoads++;
          loadImageWithCorsFallback(st.slot.product.image)
            .then((img) => {
              if (img && st.faceMesh.material instanceof THREE.MeshStandardMaterial) {
                const mat = st.faceMesh.material;
                const oldMap = mat.map;
                const newTex = track(drawProductCardCanvas(st.slot.product, st.accentHex, img));
                mat.map = newTex;
                mat.needsUpdate = true;
                if (oldMap) oldMap.dispose();
                st.photoApplied = true;
                totalTexturesUpgraded++;
              }
            })
            .finally(() => {
              inFlightLoads = Math.max(0, inFlightLoads - 1);
            });
        }
      }
    }
  };

  const updateFrame = (
    state: SceneSwitchState,
    dt: number,
    view: { isOverview: boolean; cameraPos: THREE.Vector3; activeDeptId: string | null }
  ) => {
    const lerpSpeed = Math.min(1, dt * 6);

    // Toggle architectural cutaway ceiling smoothly (open in Overview, enclosed skylit ceiling in Walk Mode)
    const shouldShowCeiling = !view.isOverview;
    if (ceilingVisible !== shouldShowCeiling) {
      ceilingVisible = shouldShowCeiling;
      ceilingGroup.visible = ceilingVisible;
    }

    // 1. Interior Lights
    const intTarget = state.interiorLights ? (state.isNight ? 3.2 : 2.1) : 0;
    for (const l of interiorLights) {
      l.intensity += (intTarget - l.intensity) * lerpSpeed;
    }
    matInteriorLamp.emissiveIntensity += ((state.interiorLights ? 1.8 : 0.05) - matInteriorLamp.emissiveIntensity) * lerpSpeed;

    // 2. Exterior Lights
    const extTarget = state.exteriorLights ? (state.isNight ? 3.0 : 1.6) : 0;
    for (const l of exteriorLights) {
      l.intensity += (extTarget - l.intensity) * lerpSpeed;
    }
    matExteriorLamp.emissiveIntensity += ((state.exteriorLights ? 1.6 : 0.05) - matExteriorLamp.emissiveIntensity) * lerpSpeed;
    mainSignMat.emissiveIntensity += ((state.exteriorLights ? 0.95 : 0.1) - mainSignMat.emissiveIntensity) * lerpSpeed;

    // 3. Display Lights
    const dispTarget = state.displayLights ? (state.isNight ? 2.3 : 1.45) : 0;
    for (const l of displayLights) {
      l.intensity += (dispTarget - l.intensity) * lerpSpeed;
    }
    matDisplayStrip.emissiveIntensity += ((state.displayLights ? 1.4 : 0.05) - matDisplayStrip.emissiveIntensity) * lerpSpeed;

    // 4. Double Storefront Entrance Doors
    const targetAngle = state.doorOpen ? 1.42 : 0;
    currentDoorAngle += (targetAngle - currentDoorAngle) * lerpSpeed;
    leftDoorPivot.rotation.y = -currentDoorAngle;
    rightDoorPivot.rotation.y = currentDoorAngle;

    // 5. Day / Night Atmosphere
    const targetBg = state.isNight ? nightSkyColor : daySkyColor;
    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(targetBg, lerpSpeed);
    }
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.lerp(targetBg, lerpSpeed);
      scene.fog.density += ((state.isNight ? 0.0085 : 0.0045) - scene.fog.density) * lerpSpeed;
    }
    sunLight.color.lerp(state.isNight ? nightMoonColor : daySunColor, lerpSpeed);
    sunLight.intensity += ((state.isNight ? 0.45 : 1.65) - sunLight.intensity) * lerpSpeed;
    hemiLight.intensity += ((state.isNight ? 0.4 : 1.15) - hemiLight.intensity) * lerpSpeed;

    // 6. Progressive Non-Blocking Label & Image Streaming
    stepProgressiveStreaming(view.cameraPos, view.activeDeptId);

    const renderedCount = slotStates.filter((s) => s.cardRendered).length;
    return { loadedTextures: Math.max(renderedCount, totalTexturesUpgraded), totalSlots: slotStates.length };
  };

  const dispose = () => {
    scene.remove(root);
    imgPromiseCache.clear();
    for (const item of disposables) {
      try {
        item.dispose();
      } catch {
        // ignore disposal cleanup error
      }
    }
  };

  return {
    root,
    interactiveTargets,
    productMeshes,
    departmentPads,
    updateFrame,
    setHoveredTarget,
    setHighlightedProductIds,
    dispose,
  };
}
