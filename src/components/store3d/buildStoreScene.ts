import * as THREE from 'three';
import type { Product } from '../../App';
import {
  DepartmentDef,
  RETAIL_PALETTE,
  STORE_DEPARTMENTS,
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
  updateSwitches: (state: SceneSwitchState, dt: number) => void;
  setHoveredTarget: (target: InteractiveTarget | null) => void;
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
  ctx.font = 'bold 42px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), canvas.width / 2, 62, canvas.width - 48);

  ctx.fillStyle = accentHex;
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 114, canvas.width - 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeProductCardTexture(product: Product): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 300;
  const ctx = canvas.getContext('2d')!;

  // Warm Ivory Card Back
  ctx.fillStyle = '#FFFBF2';
  ctx.fillRect(0, 0, 256, 300);

  // Brass Inner Frame
  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 284);

  // Soft Cream Image Panel Placeholder
  ctx.fillStyle = '#F3E9D8';
  ctx.fillRect(22, 22, 212, 178);

  // Subtle decorative monogram while photo loads
  ctx.fillStyle = '#C9A227';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((product.name || 'R').charAt(0).toUpperCase(), 128, 110);

  // Product Title
  ctx.fillStyle = '#2E1E16';
  ctx.font = 'bold 20px system-ui, sans-serif';
  const cleanName = String(product.name || 'Item').slice(0, 20);
  ctx.fillText(cleanName, 128, 224, 220);

  // Price Badge Pill
  ctx.fillStyle = '#2E1E16';
  ctx.fillRect(48, 246, 160, 34);
  ctx.fillStyle = '#F5C451';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(`₹${Math.round(product.price || 0)}`, 128, 263);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildStoreScene(
  scene: THREE.Scene,
  groupedProducts: Record<string, Product[]>,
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

  // ---------- MATERIALS (Warm Cream, Dark Cocoa, Golden Brass, Earthy Brown) ----------
  const matCreamWall = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.warmCream, roughness: 0.85, metalness: 0.04 })
  );
  const matIvoryPlaster = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.softIvory, roughness: 0.8, metalness: 0.05 })
  );
  const matCocoa = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.darkCocoa, roughness: 0.55, metalness: 0.12 })
  );
  const matEarthy = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.earthyBrown, roughness: 0.7, metalness: 0.08 })
  );
  const matOak = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.terracottaOak, roughness: 0.62, metalness: 0.08 })
  );
  const matBrass = track(
    new THREE.MeshStandardMaterial({ color: RETAIL_PALETTE.goldenYellow, roughness: 0.28, metalness: 0.78 })
  );
  const matGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: '#F5EFE4',
      transparent: true,
      opacity: 0.38,
      roughness: 0.12,
      metalness: 0.1,
    })
  );
  const matPlaza = track(
    new THREE.MeshStandardMaterial({ color: '#DED4C2', roughness: 0.92, metalness: 0.02 })
  );
  const matGrass = track(
    new THREE.MeshStandardMaterial({ color: '#536A47', roughness: 0.92, metalness: 0.0 })
  );

  // Emissive / Switch-Controlled Materials
  const matInteriorLamp = track(
    new THREE.MeshStandardMaterial({
      color: '#FFF4D6',
      emissive: '#FFBE4F',
      emissiveIntensity: 1.5,
      roughness: 0.25,
    })
  );
  const matExteriorLamp = track(
    new THREE.MeshStandardMaterial({
      color: '#FFE9B8',
      emissive: '#FFA73B',
      emissiveIntensity: 1.4,
      roughness: 0.3,
    })
  );
  const matDisplayStrip = track(
    new THREE.MeshStandardMaterial({
      color: '#FFF7DF',
      emissive: '#FFD67A',
      emissiveIntensity: 1.2,
      roughness: 0.3,
    })
  );

  // ---------- LIGHTING RIG ----------
  const hemiLight = new THREE.HemisphereLight('#FFF8EC', '#6D4C3D', 1.15);
  root.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#FFF3DC', 1.7);
  sunLight.position.set(16, 26, 18);
  sunLight.castShadow = !lowEndDevice;
  if (!lowEndDevice) {
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 70;
    sunLight.shadow.camera.left = -18;
    sunLight.shadow.camera.right = 18;
    sunLight.shadow.camera.top = 18;
    sunLight.shadow.camera.bottom = -18;
    sunLight.shadow.bias = -0.0005;
  }
  root.add(sunLight);

  const fillLight = new THREE.DirectionalLight('#DCE8FF', 0.45);
  fillLight.position.set(-16, 14, -14);
  root.add(fillLight);

  const interiorLights: THREE.PointLight[] = [];
  const exteriorLights: THREE.PointLight[] = [];
  const displayLights: THREE.PointLight[] = [];

  // ---------- EXTERIOR PLAZA & GARDEN ----------
  const groundMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(90, 90)), matGrass);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = -0.25;
  groundMesh.receiveShadow = !lowEndDevice;
  root.add(groundMesh);

  const plinthGeo = track(new THREE.BoxGeometry(26.5, 0.4, 21.5));
  const plinth = new THREE.Mesh(plinthGeo, matPlaza);
  plinth.position.set(0, -0.08, 0.6);
  plinth.receiveShadow = !lowEndDevice;
  root.add(plinth);

  // Instanced Exterior Cobblestone Pavers
  const paverGeo = track(new THREE.BoxGeometry(1.15, 0.06, 0.72));
  const paverCols = 10;
  const paverRows = 5;
  const paverMesh = new THREE.InstancedMesh(paverGeo, matEarthy, paverCols * paverRows);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let r = 0; r < paverRows; r++) {
    for (let c = 0; c < paverCols; c++) {
      dummy.position.set(-5.8 + c * 1.28 + (r % 2 === 0 ? 0.25 : -0.25), 0.14, 7.6 + r * 0.85);
      dummy.updateMatrix();
      paverMesh.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  paverMesh.receiveShadow = !lowEndDevice;
  root.add(paverMesh);

  // Showroom Interior Floor + Instanced Checkered Oak Inlays
  const floorBase = new THREE.Mesh(track(new THREE.BoxGeometry(23.2, 0.24, 16.4)), matCreamWall);
  floorBase.position.set(0, 0.02, -1.0);
  floorBase.receiveShadow = !lowEndDevice;
  root.add(floorBase);

  const tileGeo = track(new THREE.BoxGeometry(1.85, 0.02, 1.85));
  const tileCoords: Array<[number, number]> = [];
  for (let gx = -5; gx <= 5; gx++) {
    for (let gz = -4; gz <= 3; gz++) {
      if ((gx + gz) % 2 === 0) tileCoords.push([gx * 1.98, gz * 1.95]);
    }
  }
  const floorTiles = new THREE.InstancedMesh(tileGeo, matOak, tileCoords.length);
  tileCoords.forEach(([x, z], idx) => {
    dummy.position.set(x, 0.15, z - 0.1);
    dummy.updateMatrix();
    floorTiles.setMatrixAt(idx, dummy.matrix);
  });
  floorTiles.receiveShadow = !lowEndDevice;
  root.add(floorTiles);

  // Central Golden Brass Aisle Carpet Runner
  const runnerMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.5, 0.03, 14.4)),
    track(new THREE.MeshStandardMaterial({ color: '#8A3B2B', roughness: 0.88 }))
  );
  runnerMesh.position.set(0, 0.155, -0.5);
  root.add(runnerMesh);

  const runnerTrim = new THREE.Mesh(track(new THREE.BoxGeometry(2.68, 0.022, 14.55)), matBrass);
  runnerTrim.position.set(0, 0.15, -0.5);
  root.add(runnerTrim);

  // ---------- OPEN-ROOF RETAIL DOLLHOUSE ARCHITECTURE ----------
  const wallHeight = 4.3;

  // Back North Wall (z = -9.1)
  const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(23.2, wallHeight, 0.45)), matCreamWall);
  backWall.position.set(0, wallHeight / 2 + 0.1, -9.05);
  backWall.castShadow = !lowEndDevice;
  backWall.receiveShadow = !lowEndDevice;
  root.add(backWall);

  // Cocoa Wainscoting Strip along interior back wall
  const backTrim = new THREE.Mesh(track(new THREE.BoxGeometry(22.8, 0.9, 0.12)), matCocoa);
  backTrim.position.set(0, 0.55, -8.78);
  root.add(backTrim);

  // Left West & Right East Low-Cutaway Architectural Walls (Open dollhouse visibility!)
  const sideWallGeo = track(new THREE.BoxGeometry(0.45, wallHeight * 0.78, 16.4));
  const leftWall = new THREE.Mesh(sideWallGeo, matCreamWall);
  leftWall.position.set(-11.4, (wallHeight * 0.78) / 2 + 0.1, -1.0);
  leftWall.castShadow = !lowEndDevice;
  root.add(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, matCreamWall);
  rightWall.position.set(11.4, (wallHeight * 0.78) / 2 + 0.1, -1.0);
  rightWall.castShadow = !lowEndDevice;
  root.add(rightWall);

  // Front South Facade (left wing, right wing, arched portico & double entrance doors)
  const frontWingGeo = track(new THREE.BoxGeometry(8.9, wallHeight, 0.48));
  const frontLeftWing = new THREE.Mesh(frontWingGeo, matCreamWall);
  frontLeftWing.position.set(-6.95, wallHeight / 2 + 0.1, 7.0);
  frontLeftWing.castShadow = !lowEndDevice;
  root.add(frontLeftWing);

  const frontRightWing = new THREE.Mesh(frontWingGeo, matCreamWall);
  frontRightWing.position.set(6.95, wallHeight / 2 + 0.1, 7.0);
  frontRightWing.castShadow = !lowEndDevice;
  root.add(frontRightWing);

  // Storefront Display Windows on Front Wings
  const windowFrameGeo = track(new THREE.BoxGeometry(5.8, 2.2, 0.6));
  const glassPaneGeo = track(new THREE.BoxGeometry(5.4, 1.9, 0.52));
  [-7.1, 7.1].forEach((wx) => {
    const frame = new THREE.Mesh(windowFrameGeo, matCocoa);
    frame.position.set(wx, 1.75, 7.0);
    root.add(frame);
    const glass = new THREE.Mesh(glassPaneGeo, matGlass);
    glass.position.set(wx, 1.75, 7.0);
    root.add(glass);
  });

  // Entrance Header Arch & Storefront Brand Signage Plaque
  const porticoHeader = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 1.35, 0.72)), matCocoa);
  porticoHeader.position.set(0, 3.85, 7.05);
  porticoHeader.castShadow = !lowEndDevice;
  root.add(porticoHeader);

  const mainSignTex = track(
    makeSignTexture('RAPPANI STORE', 'TIRUNELVELI BOUTIQUE EMPORIUM', '#1F140E', '#FFFBF2', '#D4AF37')
  );
  const mainSignMat = track(
    new THREE.MeshStandardMaterial({
      map: mainSignTex,
      emissiveMap: mainSignTex,
      emissive: '#FFD97D',
      emissiveIntensity: 0.7,
      roughness: 0.35,
    })
  );
  const mainSignMesh = new THREE.Mesh(track(new THREE.BoxGeometry(4.9, 1.05, 0.1)), mainSignMat);
  mainSignMesh.position.set(0, 3.88, 7.43);
  root.add(mainSignMesh);

  // Animated Double Entrance Doors (Pivoting smoothly via doorOpen switch!)
  const leftDoorPivot = new THREE.Group();
  leftDoorPivot.position.set(-2.35, 0.14, 7.0);
  root.add(leftDoorPivot);

  const rightDoorPivot = new THREE.Group();
  rightDoorPivot.position.set(2.35, 0.14, 7.0);
  root.add(rightDoorPivot);

  const buildDoorLeaf = (sign: number) => {
    const leaf = new THREE.Group();
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 3.05, 0.14)), matCocoa);
    frame.position.set(sign * 1.15, 1.52, 0);
    const pane = new THREE.Mesh(track(new THREE.BoxGeometry(1.85, 2.35, 0.16)), matGlass);
    pane.position.set(sign * 1.15, 1.65, 0);
    const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 10)), matBrass);
    handle.position.set(sign * 2.05, 1.45, 0.13);
    leaf.add(frame, pane, handle);
    return leaf;
  };
  leftDoorPivot.add(buildDoorLeaf(1));
  rightDoorPivot.add(buildDoorLeaf(-1));

  // Open-Roof Architectural Timber Beams & Crown Moulding
  [-6.8, -2.2, 2.4, 6.8].forEach((bx) => {
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.28, 16.4)), matCocoa);
    beam.position.set(bx, 4.45, -1.0);
    beam.castShadow = !lowEndDevice;
    root.add(beam);
  });

  // Interior Warm Brass Chandeliers
  const chandelierSpots: Array<[number, number]> = [
    [-7.0, -4.5],
    [0, -4.5],
    [7.0, -4.5],
    [-7.0, 2.2],
    [0, 2.2],
    [7.0, 2.2],
  ];
  chandelierSpots.forEach(([lx, lz], idx) => {
    const cord = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 8)), matBrass);
    cord.position.set(lx, 4.05, lz);
    const shade = new THREE.Mesh(track(new THREE.ConeGeometry(0.45, 0.28, 14)), matCocoa);
    shade.position.set(lx, 3.62, lz);
    const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 12, 10)), matInteriorLamp);
    bulb.position.set(lx, 3.48, lz);
    root.add(cord, shade, bulb);

    // Use real PointLights on alternate key fixtures to keep GPU shader budget light
    if (idx % 2 === 0 || !lowEndDevice) {
      const pt = new THREE.PointLight('#FFCF7D', 2.4, 12, 1.5);
      pt.position.set(lx, 3.35, lz);
      root.add(pt);
      interiorLights.push(pt);
    }
  });

  // Exterior Streetlamps & Planter Pots
  [-3.8, 3.8].forEach((sx) => {
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.14, 3.5, 10)), matCocoa);
    post.position.set(sx, 1.85, 8.2);
    const globe = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 12, 10)), matExteriorLamp);
    globe.position.set(sx, 3.72, 8.2);
    root.add(post, globe);

    const extPt = new THREE.PointLight('#FFB347', 2.0, 12, 1.5);
    extPt.position.set(sx, 3.6, 8.5);
    root.add(extPt);
    exteriorLights.push(extPt);

    // Botanical Planter Pot
    const pot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.3, 0.65, 12)), matEarthy);
    pot.position.set(sx * 1.35, 0.44, 7.75);
    const bush = new THREE.Mesh(track(new THREE.SphereGeometry(0.55, 12, 10)), matGrass);
    bush.position.set(sx * 1.35, 0.98, 7.75);
    root.add(pot, bush);
  });

  // ---------- 6 INTERACTIVE DEPARTMENTS + REAL PRODUCT DISPLAY SHELVES ----------
  const interactiveTargets: InteractiveTarget[] = [];
  const productMeshes = new Map<string, THREE.Mesh>();
  const departmentPads = new Map<string, THREE.Mesh>();
  const textureLoader = new THREE.TextureLoader();
  textureLoader.setCrossOrigin('anonymous');

  // Collect all shelf upright pillars into a single InstancedMesh for performance
  const pillarMatrices: THREE.Matrix4[] = [];
  const pillarGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 2.25, 8));

  STORE_DEPARTMENTS.forEach((dept: DepartmentDef) => {
    const deptProducts = groupedProducts[dept.id] || [];
    const [dx, , dz] = dept.center;

    // 1. Clickable Interactive Floor Zone Pad
    const padMat = track(
      new THREE.MeshStandardMaterial({
        color: dept.accentHex,
        roughness: 0.72,
        metalness: 0.15,
        emissive: dept.accentHex,
        emissiveIntensity: 0.06,
      })
    );
    const pad = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.04, 4.9)), padMat);
    pad.position.set(dx, 0.16, dz);
    pad.receiveShadow = !lowEndDevice;
    pad.userData = { kind: 'department', departmentId: dept.id };
    root.add(pad);
    departmentPads.set(dept.id, pad);
    interactiveTargets.push({ mesh: pad, kind: 'department', departmentId: dept.id });

    // 2. Department Overhead Arch Signboard
    const deptSignTex = track(
      makeSignTexture(
        dept.name,
        `${deptProducts.length} Live Item${deptProducts.length === 1 ? '' : 's'}`,
        '#2E1E16',
        '#FFFBF2',
        dept.accentHex
      )
    );
    const deptSignMat = track(
      new THREE.MeshStandardMaterial({
        map: deptSignTex,
        emissiveMap: deptSignTex,
        emissive: '#FFF0C2',
        emissiveIntensity: 0.35,
        roughness: 0.4,
      })
    );
    const signBoard = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.85, 0.14)), deptSignMat);
    signBoard.position.set(dx, 2.95, dz - 1.95);
    signBoard.userData = { kind: 'department', departmentId: dept.id };
    root.add(signBoard);
    interactiveTargets.push({ mesh: signBoard, kind: 'department', departmentId: dept.id });

    // 3. Retail Shelving Display Unit (Cocoa wood + Brass brackets + Spotlight strip)
    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(dx, 0.16, dz - 1.65);
    root.add(shelfGroup);

    const shelfPlankGeo = track(new THREE.BoxGeometry(4.6, 0.1, 0.95));
    const lowerShelf = new THREE.Mesh(shelfPlankGeo, matCocoa);
    lowerShelf.position.set(0, 0.82, 0);
    lowerShelf.castShadow = !lowEndDevice;
    const upperShelf = new THREE.Mesh(shelfPlankGeo, matCocoa);
    upperShelf.position.set(0, 1.82, 0);
    upperShelf.castShadow = !lowEndDevice;
    const basePlinth = new THREE.Mesh(track(new THREE.BoxGeometry(4.7, 0.36, 1.05)), matEarthy);
    basePlinth.position.set(0, 0.18, 0);
    const lightStrip = new THREE.Mesh(track(new THREE.BoxGeometry(4.3, 0.06, 0.08)), matDisplayStrip);
    lightStrip.position.set(0, 2.28, 0.4);
    shelfGroup.add(basePlinth, lowerShelf, upperShelf, lightStrip);

    // Register 4 brass uprights per shelf into batched pillar list
    [-2.2, 2.2].forEach((px) => {
      [-0.4, 0.4].forEach((pz) => {
        const m = new THREE.Matrix4().makeTranslation(dx + px, 0.16 + 1.12, dz - 1.65 + pz);
        pillarMatrices.push(m);
      });
    });

    // Dedicated Display Spotlight per Department
    const dispLight = new THREE.PointLight('#FFE3A3', 1.6, 7.5, 1.6);
    dispLight.position.set(dx, 2.45, dz - 0.85);
    root.add(dispLight);
    displayLights.push(dispLight);

    // 4. Populate Real DB Products onto Upper & Lower Shelf Tiers (up to 8 products per dept)
    const visibleShelfProducts = deptProducts.slice(0, 8);
    const cardGeo = track(new THREE.BoxGeometry(0.86, 0.92, 0.1));
    const pedGeo = track(new THREE.BoxGeometry(0.92, 0.07, 0.56));

    visibleShelfProducts.forEach((product, idx) => {
      const row = idx < 4 ? 0 : 1; // 0 = top tier, 1 = lower tier
      const col = idx % 4;
      const localX = -1.62 + col * 1.08;
      const tierY = row === 0 ? 1.88 : 0.88;

      const pedestal = new THREE.Mesh(pedGeo, matBrass);
      pedestal.position.set(dx + localX, 0.16 + tierY + 0.035, dz - 1.62);
      root.add(pedestal);

      const fallbackTex = track(makeProductCardTexture(product));
      const cardMat = track(
        new THREE.MeshStandardMaterial({
          map: fallbackTex,
          roughness: 0.42,
          metalness: 0.08,
        })
      );

      // Lazily swap in optimized real product photo while keeping frame fallback ready
      if (product.image) {
        const optUrl = getOptimizedImageUrl(product.image, 256);
        textureLoader.load(
          optUrl,
          (loadedTex) => {
            loadedTex.colorSpace = THREE.SRGBColorSpace;
            disposables.push(loadedTex);
            cardMat.map = loadedTex;
            cardMat.needsUpdate = true;
          },
          undefined,
          () => {
            // Keep crisp canvas artwork fallback silently on CORS/network failure
          }
        );
      }

      const prodMesh = new THREE.Mesh(cardGeo, cardMat);
      prodMesh.position.set(dx + localX, 0.16 + tierY + 0.52, dz - 1.56);
      prodMesh.rotation.x = -0.1;
      prodMesh.castShadow = !lowEndDevice;
      prodMesh.userData = { kind: 'product', product, departmentId: dept.id };
      root.add(prodMesh);

      productMeshes.set(product.id, prodMesh);
      interactiveTargets.push({ mesh: prodMesh, kind: 'product', departmentId: dept.id, product });
    });
  });

  // Render all brass shelving uprights in a single InstancedMesh draw call
  if (pillarMatrices.length > 0) {
    const instPillars = new THREE.InstancedMesh(pillarGeo, matBrass, pillarMatrices.length);
    pillarMatrices.forEach((m, i) => instPillars.setMatrixAt(i, m));
    instPillars.castShadow = !lowEndDevice;
    root.add(instPillars);
  }

  // ---------- HOVER HIGHLIGHT & REAL-TIME SWITCH STATE CONTROLLER ----------
  let currentHovered: InteractiveTarget | null = null;
  let currentDoorAngle = 0;

  const daySkyColor = new THREE.Color('#EFE6D5');
  const nightSkyColor = new THREE.Color('#131118');
  const daySunColor = new THREE.Color('#FFF3DC');
  const nightMoonColor = new THREE.Color('#7B93C9');

  const setHoveredTarget = (target: InteractiveTarget | null) => {
    if (currentHovered && currentHovered.mesh instanceof THREE.Mesh) {
      const prevMat = currentHovered.mesh.material as THREE.MeshStandardMaterial;
      if (currentHovered.kind === 'product') {
        prevMat.emissive.set('#000000');
        prevMat.emissiveIntensity = 0;
        currentHovered.mesh.scale.set(1, 1, 1);
      } else if (currentHovered.kind === 'department') {
        prevMat.emissiveIntensity = 0.06;
      }
    }
    currentHovered = target;
    if (target && target.mesh instanceof THREE.Mesh) {
      const mat = target.mesh.material as THREE.MeshStandardMaterial;
      if (target.kind === 'product') {
        mat.emissive.set('#D4AF37');
        mat.emissiveIntensity = 0.25;
        target.mesh.scale.set(1.07, 1.07, 1.07);
      } else if (target.kind === 'department') {
        mat.emissiveIntensity = 0.22;
      }
    }
  };

  const updateSwitches = (state: SceneSwitchState, dt: number) => {
    const lerpSpeed = Math.min(1, dt * 6);

    // 1. Interior Lights
    const intTarget = state.interiorLights ? (state.isNight ? 3.2 : 2.1) : 0;
    for (const l of interiorLights) {
      l.intensity += (intTarget - l.intensity) * lerpSpeed;
    }
    matInteriorLamp.emissiveIntensity += ((state.interiorLights ? 1.8 : 0.05) - matInteriorLamp.emissiveIntensity) * lerpSpeed;

    // 2. Exterior Lights & Facade Signage
    const extTarget = state.exteriorLights ? (state.isNight ? 3.0 : 1.5) : 0;
    for (const l of exteriorLights) {
      l.intensity += (extTarget - l.intensity) * lerpSpeed;
    }
    matExteriorLamp.emissiveIntensity += ((state.exteriorLights ? 1.6 : 0.05) - matExteriorLamp.emissiveIntensity) * lerpSpeed;
    mainSignMat.emissiveIntensity += ((state.exteriorLights ? 0.95 : 0.1) - mainSignMat.emissiveIntensity) * lerpSpeed;

    // 3. Product Display Lights
    const dispTarget = state.displayLights ? (state.isNight ? 2.4 : 1.5) : 0;
    for (const l of displayLights) {
      l.intensity += (dispTarget - l.intensity) * lerpSpeed;
    }
    matDisplayStrip.emissiveIntensity += ((state.displayLights ? 1.4 : 0.05) - matDisplayStrip.emissiveIntensity) * lerpSpeed;

    // 4. Double Storefront Doors Swing Animation
    const targetAngle = state.doorOpen ? 1.42 : 0;
    currentDoorAngle += (targetAngle - currentDoorAngle) * lerpSpeed;
    leftDoorPivot.rotation.y = -currentDoorAngle;
    rightDoorPivot.rotation.y = currentDoorAngle;

    // 5. Day / Night Atmosphere Transition
    const targetBg = state.isNight ? nightSkyColor : daySkyColor;
    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(targetBg, lerpSpeed);
    }
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.lerp(targetBg, lerpSpeed);
      scene.fog.density += ((state.isNight ? 0.015 : 0.008) - scene.fog.density) * lerpSpeed;
    }
    sunLight.color.lerp(state.isNight ? nightMoonColor : daySunColor, lerpSpeed);
    sunLight.intensity += ((state.isNight ? 0.42 : 1.7) - sunLight.intensity) * lerpSpeed;
    hemiLight.intensity += ((state.isNight ? 0.38 : 1.15) - hemiLight.intensity) * lerpSpeed;
  };

  const dispose = () => {
    scene.remove(root);
    for (const item of disposables) {
      try {
        item.dispose();
      } catch {
        // ignore disposal errors
      }
    }
  };

  return {
    root,
    interactiveTargets,
    productMeshes,
    departmentPads,
    updateSwitches,
    setHoveredTarget,
    dispose,
  };
}
