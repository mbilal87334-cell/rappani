import type { Product } from '../../App';

export interface DepartmentDef {
  id: string;
  name: string;
  shortLabel: string;
  tagline: string;
  description: string;
  accentHex: string;
  // Position in 3D world space inside the open-roof building
  center: [number, number, number];
  // Ideal first-person camera standing spot & look target when entering department
  viewPos: [number, number, number];
  lookAt: [number, number, number];
  keywords: string[];
}

export const RETAIL_PALETTE = {
  warmCream: '#F7F1E5',
  softIvory: '#FFFBF2',
  darkCocoa: '#2E1E16',
  espresso: '#1F140E',
  goldenYellow: '#D4AF37',
  amberGlow: '#F5C451',
  earthyBrown: '#6D4C3D',
  terracottaOak: '#A47148',
};

export const ROOM_BOUNDS = {
  minX: -10.8,
  maxX: 10.8,
  minZ: -8.0,
  maxZ: 6.2,
  eyeHeight: 1.75,
};

export const STORE_DEPARTMENTS: DepartmentDef[] = [
  {
    id: 'stationery',
    name: 'Stationery',
    shortLabel: 'Stationery',
    tagline: 'Writing & Study Atelier',
    description: 'Fine notebooks, fountain & gel pens, desk organizers, Geometry sets and office essentials.',
    accentHex: '#C9A227',
    center: [-7.2, 0, -4.6],
    viewPos: [-5.1, ROOM_BOUNDS.eyeHeight, -2.0],
    lookAt: [-7.8, 1.35, -5.4],
    keywords: ['stationery', 'stationary', 'pen', 'pencil', 'notebook', 'book', 'paper', 'file', 'scale', 'eraser', 'office', 'school', 'marker', 'diary'],
  },
  {
    id: 'fancy',
    name: 'Fancy Items',
    shortLabel: 'Fancy Items',
    tagline: 'Luxury Gifts & Accessories',
    description: 'Curated fancy accessories, celebratory gift boxes, cosmetics, ribbons and boutique keepsakes.',
    accentHex: '#D47B6A',
    center: [0, 0, -4.6],
    viewPos: [0, ROOM_BOUNDS.eyeHeight, -1.6],
    lookAt: [0, 1.35, -5.4],
    keywords: ['fancy', 'gift', 'hair', 'clip', 'bangle', 'jewel', 'ring', 'perfume', 'beauty', 'ribbon', 'bow', 'teddy', 'watch', 'wallet', 'decoration', 'birthday'],
  },
  {
    id: 'art-craft',
    name: 'Art & Craft',
    shortLabel: 'Art & Craft',
    tagline: 'Creative Studio',
    description: 'Sketch pads, acrylic colors, brush sets, glitter papers, origami and DIY craft essentials.',
    accentHex: '#C87D3B',
    center: [7.2, 0, -4.6],
    viewPos: [5.1, ROOM_BOUNDS.eyeHeight, -2.0],
    lookAt: [7.8, 1.35, -5.4],
    keywords: ['art', 'craft', 'sketch', 'paint', 'brush', 'color', 'crayon', 'canvas', 'clay', 'origami', 'glue', 'sticker', 'glitter', 'chart'],
  },
  {
    id: 'toys',
    name: 'Toys',
    shortLabel: 'Toys',
    tagline: 'Wonderland Play Zone',
    description: 'Educational blocks, soft plush companions, board games, RC cars and joyful kids favorites.',
    accentHex: '#D99B26',
    center: [-7.2, 0, 2.2],
    viewPos: [-4.9, ROOM_BOUNDS.eyeHeight, 2.2],
    lookAt: [-7.8, 1.3, 2.2],
    keywords: ['toy', 'toys', 'game', 'puzzle', 'doll', 'car', 'plush', 'teddy', 'kids', 'play', 'block', 'lego', 'robot', 'balloon'],
  },
  {
    id: 'sports',
    name: 'Sports Items',
    shortLabel: 'Sports Items',
    tagline: 'Active Play Corner',
    description: 'Cricket gear, badminton rackets, footballs, skipping ropes and indoor-outdoor athletic kits.',
    accentHex: '#8F5A3C',
    center: [0, 0, 2.2],
    viewPos: [0, ROOM_BOUNDS.eyeHeight, 5.1],
    lookAt: [0, 1.35, 1.6],
    keywords: ['sport', 'sports', 'bat', 'ball', 'cricket', 'badminton', 'football', 'shuttle', 'chess', 'carrom', 'skipping', 'racket', 'fitness'],
  },
  {
    id: 'home-utility',
    name: 'Home & Utility',
    shortLabel: 'Home & Utility',
    tagline: 'Everyday Living',
    description: 'Practical storage pouches, water bottles, lunch boxes, pins, organizers and daily essentials.',
    accentHex: '#6D4C3D',
    center: [7.2, 0, 2.2],
    viewPos: [4.9, ROOM_BOUNDS.eyeHeight, 2.2],
    lookAt: [7.8, 1.3, 2.2],
    keywords: ['home', 'utility', 'bottle', 'lunch', 'box', 'bag', 'pouch', 'pin', 'clip', 'stand', 'holder', 'storage', 'clean', 'tiffin', 'umbrella', 'snack', 'snacks'],
  },
];

export function classifyProductToDepartment(
  product: Product,
  apiCategories: Array<{ id?: string; name?: string }> = []
): string {
  const matchedCat = apiCategories.find(
    (c) => c.id === (product as any).categoryId || c.name === product.category
  );
  const categoryText = `${matchedCat?.name || ''} ${product.category || ''}`.toLowerCase().trim();

  // 1. Prioritize direct Category name / keyword match first
  if (categoryText) {
    for (const dept of STORE_DEPARTMENTS) {
      if (
        categoryText.includes(dept.name.toLowerCase()) ||
        dept.keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(categoryText))
      ) {
        return dept.id;
      }
    }
  }

  // 2. Fall back to whole-word matching on full product metadata
  const haystack = `${categoryText} ${product.name || ''} ${product.brand || ''} ${
    product.description || ''
  }`.toLowerCase();

  for (const dept of STORE_DEPARTMENTS) {
    if (dept.keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(haystack))) {
      return dept.id;
    }
  }

  // Fallback deterministic distribution across departments if category is generic
  const sum = Array.from(product.id || product.name || 'a').reduce(
    (acc, ch) => acc + ch.charCodeAt(0),
    0
  );
  return STORE_DEPARTMENTS[sum % STORE_DEPARTMENTS.length].id;
}

export function groupProductsByDepartment(
  products: Product[],
  apiCategories: Array<{ id?: string; name?: string }> = []
): Record<string, Product[]> {
  const grouped: Record<string, Product[]> = {};
  for (const dept of STORE_DEPARTMENTS) {
    grouped[dept.id] = [];
  }
  for (const p of products) {
    if (p.isVisible === false) continue;
    const deptId = classifyProductToDepartment(p, apiCategories);
    if (!grouped[deptId]) grouped[deptId] = [];
    grouped[deptId].push(p);
  }
  return grouped;
}
