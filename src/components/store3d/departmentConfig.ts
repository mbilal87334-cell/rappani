import type { Product } from '../../App';

export const RETAIL_PALETTE = {
  warmCream: '#F7F1E5',
  softIvory: '#FFFBF2',
  darkCocoa: '#2E1E16',
  espresso: '#1F140E',
  goldenYellow: '#D4AF37',
  amberGlow: '#F5C451',
  earthyBrown: '#6D4C3D',
  terracottaOak: '#A47148',
  marbleLight: '#F4EDE0',
  marbleCheck: '#EADEC9',
};

export interface MallBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  eyeHeight: number;
  promenadeHalfWidth: number;
  wallHeight: number;
  ceilingHeight: number;
  entranceZ: number;
}

export const DEFAULT_MALL_BOUNDS: MallBounds = {
  minX: -19.0,
  maxX: 19.0,
  minZ: -17.5,
  maxZ: 17.5,
  eyeHeight: 1.72,
  promenadeHalfWidth: 4.2,
  wallHeight: 5.8,
  ceilingHeight: 6.4,
  entranceZ: 17.5,
};

export interface ProductSlotPlacement {
  product: Product;
  departmentId: string;
  position: [number, number, number];
  rotationY: number;
  tiltX: number;
  scale: number;
  slotKind: 'wall' | 'gondola' | 'endcap' | 'promo';
}

export interface RackUnitSpec {
  kind: 'wall' | 'gondola' | 'endcap';
  center: [number, number, number];
  length: number;
  depth: number;
  tiers: number;
  rotationY: number;
}

export interface PromoIslandSpec {
  center: [number, number, number];
  radius: number;
  label: string;
}

export interface CheckoutLaneSpec {
  center: [number, number, number];
  rotationY: number;
  laneNumber: number;
}

export interface DepartmentDef {
  id: string;
  name: string;
  shortLabel: string;
  tagline: string;
  description: string;
  accentHex: string;
  side: 'left' | 'right';
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  center: [number, number, number];
  viewPos: [number, number, number];
  lookAt: [number, number, number];
  signPos: [number, number, number];
  racks: RackUnitSpec[];
  products: Product[];
}

export interface MegaMallPlan {
  bounds: MallBounds;
  departments: DepartmentDef[];
  productSlots: ProductSlotPlacement[];
  promoIslands: PromoIslandSpec[];
  checkoutLanes: CheckoutLaneSpec[];
  productSlotById: Map<string, ProductSlotPlacement>;
  totalRealProducts: number;
  displayedIn3DCount: number;
}

interface PresetMeta {
  canonicalName: string;
  tagline: string;
  description: string;
  accentHex: string;
  keywords: string[];
}

const KNOWN_CATEGORY_PRESETS: PresetMeta[] = [
  {
    canonicalName: 'Stationery',
    tagline: 'Writing & Study Aisle',
    description: 'Pens, pencils, notebooks, erasers, sharpeners, files, school & office essentials.',
    accentHex: '#C9A227',
    keywords: ['stationery', 'stationary', 'pen', 'pencil', 'notebook', 'book', 'paper', 'file', 'scale', 'eraser', 'sharpener', 'office', 'school', 'marker', 'diary'],
  },
  {
    canonicalName: 'Fancy Items',
    tagline: 'Jewellery & Boutique Gifts',
    description: 'Hair accessories, bangles, jewellery, decorative accents, fashion pieces & gifts.',
    accentHex: '#D47B6A',
    keywords: ['fancy', 'gift', 'hair', 'clip', 'bangle', 'jewel', 'jewelry', 'jewellery', 'ring', 'perfume', 'beauty', 'ribbon', 'bow', 'watch', 'wallet', 'decoration', 'birthday', 'cosmetic'],
  },
  {
    canonicalName: 'Art & Craft',
    tagline: 'Creative Colours Studio',
    description: 'Drawing books, acrylic paints, brushes, craft kits, colour pencils & DIY supplies.',
    accentHex: '#C87D3B',
    keywords: ['art', 'craft', 'drawing', 'sketch', 'paint', 'brush', 'color', 'colour', 'crayon', 'canvas', 'clay', 'origami', 'glue', 'sticker', 'glitter', 'diy'],
  },
  {
    canonicalName: 'Toys',
    tagline: 'Wonderland Play Zone',
    description: 'Soft toys, cars, dolls, educational puzzles, board games & building sets.',
    accentHex: '#D99B26',
    keywords: ['toy', 'toys', 'game', 'puzzle', 'doll', 'car', 'plush', 'teddy', 'kids', 'play', 'block', 'lego', 'robot', 'balloon'],
  },
  {
    canonicalName: 'Sports Items',
    tagline: 'Active Athletics Corner',
    description: 'Cricket gear, badminton rackets, balls, fitness accessories & outdoor sports.',
    accentHex: '#8F5A3C',
    keywords: ['sport', 'sports', 'bat', 'ball', 'cricket', 'badminton', 'football', 'shuttle', 'chess', 'carrom', 'skipping', 'racket', 'fitness', 'outdoor'],
  },
  {
    canonicalName: 'Home & Utility',
    tagline: 'Everyday Living Market',
    description: 'Water bottles, lunch boxes, bags, organizers, pins, snacks & home essentials.',
    accentHex: '#6D4C3D',
    keywords: ['home', 'utility', 'bottle', 'lunch', 'box', 'bag', 'pouch', 'pin', 'stand', 'holder', 'storage', 'clean', 'tiffin', 'umbrella', 'snack', 'snacks', 'grocery'],
  },
];

const EXTRA_ACCENT_PALETTE = [
  '#A47148',
  '#B85D43',
  '#5E7C6B',
  '#7B6188',
  '#B8860B',
  '#9C6644',
  '#4A7C7E',
  '#A0522D',
];

function slugifyId(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'general'
  );
}

function normalizeCategoryLabel(rawName: string): string {
  const cleaned = (rawName || '').trim();
  if (!cleaned) return 'General Collection';
  const low = cleaned.toLowerCase();
  if (low === 'stationary' || low === 'stationery') return 'Stationery';
  if (low === 'fancy' || low === 'fancy items') return 'Fancy Items';
  if (low === 'art & craft' || low === 'art and craft' || low === 'arts & crafts') return 'Art & Craft';
  if (low === 'sport' || low === 'sports' || low === 'sports items') return 'Sports Items';
  if (low === 'home' || low === 'utility' || low === 'home & utility') return 'Home & Utility';
  if (low === 'toy' || low === 'toys') return 'Toys';
  return cleaned;
}

function findPresetMeta(label: string): PresetMeta | undefined {
  const low = label.toLowerCase();
  return KNOWN_CATEGORY_PRESETS.find(
    (p) =>
      p.canonicalName.toLowerCase() === low ||
      p.keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(low))
  );
}

export function planMegaMallLayout(
  products: Product[],
  apiCategories: Array<{ id?: string; name?: string; description?: string }> = []
): MegaMallPlan {
  const visibleProducts = products.filter((p) => p.isVisible !== false);
  const categoryNameById = new Map<string, string>();
  const categoryDescByNormName = new Map<string, string>();

  // Collect canonical department buckets dynamically from apiCategories AND real products
  const deptBuckets = new Map<string, { name: string; description?: string; products: Product[] }>();

  const ensureBucket = (rawName: string, desc?: string) => {
    const canonical = normalizeCategoryLabel(rawName);
    const key = canonical.toLowerCase();
    if (!deptBuckets.has(key)) {
      deptBuckets.set(key, { name: canonical, description: desc, products: [] });
    } else if (desc && !deptBuckets.get(key)!.description) {
      deptBuckets.get(key)!.description = desc;
    }
    return deptBuckets.get(key)!;
  };

  for (const cat of apiCategories) {
    if (!cat?.name) continue;
    const canonical = normalizeCategoryLabel(cat.name);
    if (cat.id) categoryNameById.set(cat.id, canonical);
    if (cat.description) categoryDescByNormName.set(canonical.toLowerCase(), cat.description);
    ensureBucket(canonical, cat.description);
  }

  for (const p of visibleProducts) {
    const resolvedName =
      ((p as any).categoryId && categoryNameById.get((p as any).categoryId)) ||
      p.category ||
      '';
    const targetName = resolvedName.trim()
      ? normalizeCategoryLabel(resolvedName)
      : (() => {
          const text = `${p.name || ''} ${p.brand || ''} ${p.description || ''}`.toLowerCase();
          const preset = KNOWN_CATEGORY_PRESETS.find((pr) =>
            pr.keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(text))
          );
          return preset ? preset.canonicalName : 'General Collection';
        })();
    const bucket = ensureBucket(targetName, categoryDescByNormName.get(targetName.toLowerCase()));
    bucket.products.push(p);
  }

  // Keep all populated categories + explicitly defined presets if store has very few items
  let orderedBuckets = Array.from(deptBuckets.values()).filter(
    (b) => b.products.length > 0 || apiCategories.some((c) => normalizeCategoryLabel(c.name || '') === b.name)
  );
  if (orderedBuckets.length === 0) {
    orderedBuckets = KNOWN_CATEGORY_PRESETS.map((pr) => ({
      name: pr.canonicalName,
      description: pr.description,
      products: [],
    }));
  }

  // Sort: populated first, preserving standard order among known presets, then highest SKU count
  orderedBuckets.sort((a, b) => {
    const aPop = a.products.length > 0 ? 1 : 0;
    const bPop = b.products.length > 0 ? 1 : 0;
    if (aPop !== bPop) return bPop - aPop;
    const aIdx = KNOWN_CATEGORY_PRESETS.findIndex((k) => k.canonicalName === a.name);
    const bIdx = KNOWN_CATEGORY_PRESETS.findIndex((k) => k.canonicalName === b.name);
    if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
    if (aIdx !== -1) return -1;
    if (bIdx !== -1) return 1;
    return b.products.length - a.products.length;
  });

  // Cap physical rows only if absurdly huge (> 24 depts), folding extras cleanly? Usually <= 20 categories
  const bayRowCount = Math.max(3, Math.ceil(orderedBuckets.length / 2));
  const bayRowDepth = 9.0; // 7.4m active bay + 1.6m cross walkway
  const southEntranceBuffer = 6.5; // Checkout + Trolleys + Entrance lobby
  const northHeaderBuffer = 3.5;

  const totalDepth = Math.max(35, bayRowCount * bayRowDepth + southEntranceBuffer + northHeaderBuffer);
  const halfD = totalDepth / 2;
  const minZ = -halfD;
  const maxZ = halfD;
  const minX = -19.2;
  const maxX = 19.2;
  const promenadeHalfWidth = 4.2;

  const bounds: MallBounds = {
    minX,
    maxX,
    minZ,
    maxZ,
    eyeHeight: 1.72,
    promenadeHalfWidth,
    wallHeight: 5.8,
    ceilingHeight: 6.4,
    entranceZ: maxZ,
  };

  // Global physical 3D product ceiling (~960 interactive shelf items for buttery 60FPS WebGL)
  const MAX_3D_PRODUCTS = 960;
  let globalPlaced = 0;

  // Promo Islands down the Central Promenade: Featured & Discounted live products
  const promoPool = visibleProducts
    .filter((p) => p.isFeatured || (p.originalPrice && p.originalPrice > p.price))
    .slice(0, 24);
  const fallbackPromoPool = promoPool.length > 0 ? promoPool : visibleProducts.slice(0, 18);

  const promoCount = Math.max(2, Math.min(4, Math.floor((totalDepth - 13) / 8)));
  const promoIslands: PromoIslandSpec[] = [];
  for (let i = 0; i < promoCount; i++) {
    const zPos = minZ + 6.5 + i * 7.8;
    if (zPos < maxZ - 7.5) {
      promoIslands.push({
        center: [0, 0, zPos],
        radius: 1.65,
        label: i === 0 ? 'Bestsellers Island' : i === 1 ? 'Hot Deals & Offers' : 'New Arrivals Table',
      });
    }
  }

  // Express Checkout Lanes near South Atrium
  const checkoutLanes: CheckoutLaneSpec[] = [
    { center: [3.2, 0, maxZ - 3.6], rotationY: Math.PI, laneNumber: 1 },
    { center: [6.4, 0, maxZ - 3.6], rotationY: Math.PI, laneNumber: 2 },
  ];

  const departments: DepartmentDef[] = [];
  const productSlots: ProductSlotPlacement[] = [];
  const productSlotById = new Map<string, ProductSlotPlacement>();

  // Helper to place shelf cards tightly along a rack face
  const populateRackFace = (
    items: Product[],
    startIdx: number,
    deptId: string,
    rackCenter: [number, number, number],
    length: number,
    faceDirX: number,
    faceDirZ: number,
    tiers: number,
    spacing = 0.68
  ): number => {
    const cols = Math.max(1, Math.floor((length - 0.5) / spacing));
    const usableWidth = (cols - 1) * spacing;
    let placedHere = 0;

    // Right vector along rack face
    const tangentX = -faceDirZ;
    const tangentZ = faceDirX;
    const rotY = Math.atan2(faceDirX, faceDirZ);

    for (let t = tiers - 1; t >= 0 && startIdx + placedHere < items.length; t--) {
      const shelfY = 0.56 + t * 0.66;
      for (let c = 0; c < cols && startIdx + placedHere < items.length; c++) {
        if (globalPlaced >= MAX_3D_PRODUCTS) return placedHere;
        const offsetAlong = -usableWidth / 2 + c * spacing;
        const px = rackCenter[0] + tangentX * offsetAlong + faceDirX * 0.36;
        const pz = rackCenter[2] + tangentZ * offsetAlong + faceDirZ * 0.36;
        const prod = items[startIdx + placedHere];

        const slot: ProductSlotPlacement = {
          product: prod,
          departmentId: deptId,
          position: [px, shelfY + 0.28, pz],
          rotationY: rotY,
          tiltX: t === 0 ? -0.14 : -0.05,
          scale: 1,
          slotKind: faceDirX !== 0 ? (Math.abs(rackCenter[0]) > 16 ? 'wall' : 'endcap') : 'gondola',
        };
        productSlots.push(slot);
        if (!productSlotById.has(prod.id)) {
          productSlotById.set(prod.id, slot);
        }
        placedHere++;
        globalPlaced++;
      }
    }
    return placedHere;
  };

  orderedBuckets.forEach((bucket, index) => {
    const rowIdx = Math.floor(index / 2);
    const side: 'left' | 'right' = index % 2 === 0 ? 'left' : 'right';
    const sideSign = side === 'left' ? -1 : 1;

    const zStart = minZ + northHeaderBuffer + rowIdx * bayRowDepth;
    const zCenter = zStart + bayRowDepth * 0.48;
    const xInner = sideSign * (promenadeHalfWidth + 0.8); // ±5.0
    const xOuter = sideSign * (Math.abs(minX) - 0.6); // ±18.6
    const bayMinX = Math.min(xInner, xOuter);
    const bayMaxX = Math.max(xInner, xOuter);
    const bayCenterX = (xInner + xOuter) / 2;

    const preset = findPresetMeta(bucket.name);
    const id = slugifyId(bucket.name);
    const accentHex =
      preset?.accentHex || EXTRA_ACCENT_PALETTE[index % EXTRA_ACCENT_PALETTE.length];

    const deptItems = bucket.products;
    const count = deptItems.length;

    // Dynamically size gondolas based on how many real products live in this department (avoid empty racks!)
    const racks: RackUnitSpec[] = [];
    const tiersPerGondola = count > 24 ? 4 : 3;

    // 1. End-Cap display facing the main boulevard
    const endCapX = sideSign * (promenadeHalfWidth + 1.45);
    const endCapSpec: RackUnitSpec = {
      kind: 'endcap',
      center: [endCapX, 0, zCenter],
      length: 2.2,
      depth: 0.72,
      tiers: 3,
      rotationY: 0,
    };
    racks.push(endCapSpec);

    // 2. Primary Gondola Aisle 1 (always present so every department has an inviting showcase aisle)
    const gondolaLen = 8.6;
    const gondolaCenterX = sideSign * 11.4;
    const gondolaZ1 = count > 18 ? zCenter - 1.75 : zCenter;
    racks.push({
      kind: 'gondola',
      center: [gondolaCenterX, 0, gondolaZ1],
      length: gondolaLen,
      depth: 1.05,
      tiers: tiersPerGondola,
      rotationY: 0,
    });

    // 3. Secondary Gondola Aisle 2 (added automatically when dept has > 55 real products!)
    if (count > 55) {
      racks.push({
        kind: 'gondola',
        center: [gondolaCenterX, 0, zCenter + 1.75],
        length: gondolaLen,
        depth: 1.05,
        tiers: 4,
        rotationY: 0,
      });
    }

    // 4. Perimeter Wall-Mounted Display Bay (always present along outer mall wall if > 6 items, holding up to 40 items)
    const wallX = sideSign * (Math.abs(minX) - 0.95);
    const wallSpec: RackUnitSpec = {
      kind: 'wall',
      center: [wallX, 0, zCenter],
      length: 6.4,
      depth: 0.75,
      tiers: count > 36 ? 4 : 3,
      rotationY: 0,
    };
    if (count > 6 || racks.length <= 2) {
      racks.push(wallSpec);
    }

    // Populate End-Cap -> Primary Gondola (front & back) -> Secondary Gondola -> Wall Bay sequentially
    let cursor = 0;

    // End-cap faces inward toward Promenade (-sideSign on X)
    cursor += populateRackFace(
      deptItems,
      cursor,
      id,
      [endCapSpec.center[0], 0, endCapSpec.center[2]],
      endCapSpec.length,
      -sideSign,
      0,
      endCapSpec.tiers,
      0.66
    );

    // Gondola 1 Front (+Z) & Back (-Z)
    const gondolas = racks.filter((r) => r.kind === 'gondola');
    for (const g of gondolas) {
      cursor += populateRackFace(deptItems, cursor, id, [g.center[0], 0, g.center[2] + 0.14], g.length, 0, 1, g.tiers, 0.66);
      cursor += populateRackFace(deptItems, cursor, id, [g.center[0], 0, g.center[2] - 0.14], g.length, 0, -1, g.tiers, 0.66);
    }

    // Wall Rack faces inward (-sideSign on X)
    if (racks.some((r) => r.kind === 'wall')) {
      cursor += populateRackFace(
        deptItems,
        cursor,
        id,
        [wallSpec.center[0], 0, wallSpec.center[2]],
        wallSpec.length,
        -sideSign,
        0,
        wallSpec.tiers,
        0.66
      );
    }

    // Camera entry viewpoint: stands inside the promenade entrance of the department aisle, looking across the end-cap and down the stocked gondola
    const viewX = sideSign * 3.1;
    const viewZ = zCenter + 1.45;
    const lookX = sideSign * 11.2;
    const lookZ = zCenter - 0.4;

    departments.push({
      id,
      name: bucket.name,
      shortLabel: bucket.name,
      tagline: preset?.tagline || `${bucket.name} Pavilion`,
      description:
        bucket.description ||
        preset?.description ||
        `Browse all curated ${bucket.name} products directly from Rappani Store's live inventory.`,
      accentHex,
      side,
      bounds: {
        minX: bayMinX,
        maxX: bayMaxX,
        minZ: zCenter - bayRowDepth * 0.45,
        maxZ: zCenter + bayRowDepth * 0.45,
      },
      center: [bayCenterX, 0, zCenter],
      viewPos: [viewX, bounds.eyeHeight, viewZ],
      lookAt: [lookX, 1.45, lookZ],
      signPos: [sideSign * 6.8, 4.15, zCenter],
      racks,
      products: deptItems,
    });
  });

  // Populate Centre Promotional Islands with Featured / Discounted items (6 items per octagonal island)
  let promoCursor = 0;
  for (const island of promoIslands) {
    const itemsOnTable = Math.min(8, Math.max(4, fallbackPromoPool.length - promoCursor));
    for (let k = 0; k < itemsOnTable && promoCursor < fallbackPromoPool.length; k++) {
      if (globalPlaced >= MAX_3D_PRODUCTS) break;
      const prod = fallbackPromoPool[promoCursor++];
      const angle = (k / itemsOnTable) * Math.PI * 2;
      const r = island.radius * 0.72;
      const px = island.center[0] + Math.sin(angle) * r;
      const pz = island.center[2] + Math.cos(angle) * r;
      const deptId = departments[0]?.id || 'featured';
      const slot: ProductSlotPlacement = {
        product: prod,
        departmentId: deptId,
        position: [px, 1.18, pz],
        rotationY: angle,
        tiltX: -0.22,
        scale: 1.08,
        slotKind: 'promo',
      };
      productSlots.push(slot);
      if (!productSlotById.has(prod.id)) {
        productSlotById.set(prod.id, slot);
      }
      globalPlaced++;
    }
  }

  return {
    bounds,
    departments,
    productSlots,
    promoIslands,
    checkoutLanes,
    productSlotById,
    totalRealProducts: visibleProducts.length,
    displayedIn3DCount: productSlots.length,
  };
}
