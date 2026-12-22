import * as THREE from 'three';

/**
 * [VIS-12.1] Bộ nhận diện thị giác đô thị nhiệt đới Việt Nam
 * ("Vietnamese Tropical Urban Identity")
 */
export const VIETNAMESE_URBAN_PALETTE = {
  // Kiến trúc di sản & nhà phố
  colonialCream: 0xf4e3b2,
  colonialOchre: 0xe6c88a,
  colonialSand: 0xe9d8b4,
  terracottaPlaster: 0xd99b7e,
  mintShophouse: 0xbfe3d0,
  skyShophouse: 0xc2def0,
  pastelWhite: 0xf6f3ea,

  // Mái ngói đất nung ấm
  terracottaWarm: 0xa8382b,
  terracottaBurnt: 0xc2410c,
  terracottaDeep: 0x7c2d12,
  slateRoof: 0x334155,

  // Kính phản quang xanh ngọc & cao ốc
  emeraldGlass: 0x0f766e,
  tealGlass: 0x0d9488,
  jadeGlass: 0x14b8a6,
  navyOfficeGlass: 0x0f3b57,

  // Bê tông, đá lát & vật liệu hiện đại
  concreteLight: 0xdbe2ea,
  concreteMid: 0x94a3b8,
  concreteDark: 0x475569,
  granitePaver: 0xb6b0a6,
  terracottaPaver: 0xb4533c,

  // Gỗ nhiệt đới & tre
  teakWood: 0x854d0e,
  darkTimber: 0x5c3a1e,
  bambooTan: 0xc49a5c,

  // Tán cây nhiệt đới đa sắc độ
  canopyDeep: 0x14532d,
  canopyRich: 0x15803d,
  canopyLush: 0x16a34a,
  canopySunlit: 0x22c55e,
  canopyYoung: 0x4ade80,
  bangLangPurple: 0x9333ea,
  hoangYenGold: 0xfacc15,

  // Chi tiết kim loại & chiếu sáng
  stainlessSteel: 0xdce4ee,
  wroughtIron: 0x1e293b,
  brassGold: 0xd97706,
  warmWindowGlow: 0xffcf6e,
  cyanLedGlow: 0x06b6d4,
} as const;

export type FacadeVariant =
  | 'tube_house'
  | 'mini_apt'
  | 'shophouse'
  | 'civic_colonial'
  | 'clean_modern'
  | 'industrial_clad';

export type RoofTileVariant =
  | 'terracotta_yinyang'
  | 'slate_tile'
  | 'corrugated_metal';

export type GlassCurtainVariant =
  | 'emerald_teal'
  | 'sky_azure'
  | 'mall_atrium'
  | 'civic_glass';

export type ConcreteVariant =
  | 'cast_concrete'
  | 'courtyard_paver'
  | 'stone_walkway'
  | 'industrial_slab';

export type WoodPlankVariant = 'teak_pier' | 'warm_bench' | 'shutter_wood';

export interface BuildingFacadeTextureOptions {
  variant?: FacadeVariant;
  baseColorHex?: string;
  trimColorHex?: string;
  shutterColorHex?: string;
  floors?: number;
  cols?: number;
  seed?: number;
  repeatX?: number;
  repeatY?: number;
  maxAnisotropy?: number;
}

export interface RoofTileTextureOptions {
  variant?: RoofTileVariant;
  baseColorHex?: string;
  ridgeColorHex?: string;
  repeatX?: number;
  repeatY?: number;
  maxAnisotropy?: number;
}

export interface GlassCurtainTextureOptions {
  variant?: GlassCurtainVariant;
  mullionColorHex?: string;
  repeatX?: number;
  repeatY?: number;
  maxAnisotropy?: number;
}

export interface ConcreteTextureOptions {
  variant?: ConcreteVariant;
  baseColorHex?: string;
  repeatX?: number;
  repeatY?: number;
  maxAnisotropy?: number;
}

export interface WoodPlankTextureOptions {
  variant?: WoodPlankVariant;
  baseColorHex?: string;
  repeatX?: number;
  repeatY?: number;
  maxAnisotropy?: number;
}

export interface FacadeTextureBundle {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  emissiveMap: THREE.Texture;
}

export interface SurfaceTextureBundle {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

const facadeBundleCache = new Map<string, FacadeTextureBundle>();
const roofBundleCache = new Map<string, SurfaceTextureBundle>();
const glassBundleCache = new Map<string, FacadeTextureBundle>();
const concreteBundleCache = new Map<string, SurfaceTextureBundle>();
const woodBundleCache = new Map<string, SurfaceTextureBundle>();

interface CanvasSurface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

function createCanvasSurface(width: number, height: number): CanvasSurface | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function createHeadlessFallbackTexture(
  r: number,
  g: number,
  b: number,
  isColor: boolean
): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, 255, r, g, b, 255, r, g, b, 255, r, g, b, 255]);
  const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  return tex;
}

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function shadeHex(hex: string, delta: number): string {
  const [r, g, b] = parseHexToRgb(hex);
  return `rgb(${clampByte(r + delta)},${clampByte(g + delta)},${clampByte(b + delta)})`;
}

function seededNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Sinh bộ texture mặt tiền công trình (Albedo + Bump + Roughness + Emissive cửa sổ đêm)
 */
export function createBuildingFacadeTexture(
  options: BuildingFacadeTextureOptions = {}
): FacadeTextureBundle {
  const variant = options.variant ?? 'tube_house';
  const baseColorHex =
    options.baseColorHex ??
    (variant === 'civic_colonial'
      ? '#edd89c'
      : variant === 'mini_apt'
      ? '#e2dac8'
      : variant === 'shophouse'
      ? '#e6d3ab'
      : variant === 'clean_modern'
      ? '#d5dee8'
      : variant === 'industrial_clad'
      ? '#8b99ab'
      : '#ebd69c');
  const trimColorHex =
    options.trimColorHex ??
    (variant === 'civic_colonial'
      ? '#fef9e7'
      : variant === 'industrial_clad'
      ? '#475569'
      : variant === 'clean_modern'
      ? '#b8c4d4'
      : '#ebe5d5');
  const shutterColorHex =
    options.shutterColorHex ??
    (variant === 'civic_colonial' || variant === 'tube_house'
      ? '#166534'
      : variant === 'shophouse'
      ? '#0f766e'
      : '#334155');
  const floors = Math.max(2, Math.min(8, options.floors ?? (variant === 'mini_apt' ? 5 : 4)));
  const cols = Math.max(2, Math.min(6, options.cols ?? (variant === 'tube_house' ? 2 : 4)));
  const seed = options.seed ?? 1;
  const repeatX = options.repeatX ?? 1;
  const repeatY = options.repeatY ?? 1;
  const maxAnisotropy = options.maxAnisotropy ?? 4;

  const key = `facade:${variant}:${baseColorHex}:${trimColorHex}:${shutterColorHex}:${floors}:${cols}:${seed}:${repeatX}:${repeatY}`;
  const cached = facadeBundleCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorSurf = createCanvasSurface(size, size);
  const bumpSurf = createCanvasSurface(size, size);
  const roughSurf = createCanvasSurface(size, size);
  const emSurf = createCanvasSurface(size, size);

  if (!colorSurf || !bumpSurf || !roughSurf || !emSurf) {
    const [r, g, b] = parseHexToRgb(baseColorHex);
    const bundle: FacadeTextureBundle = {
      map: createHeadlessFallbackTexture(r, g, b, true),
      bumpMap: createHeadlessFallbackTexture(128, 128, 128, false),
      roughnessMap: createHeadlessFallbackTexture(200, 200, 200, false),
      emissiveMap: createHeadlessFallbackTexture(0, 0, 0, true),
    };
    facadeBundleCache.set(key, bundle);
    return bundle;
  }

  const { ctx } = colorSurf;
  const bCtx = bumpSurf.ctx;
  const rCtx = roughSurf.ctx;
  const eCtx = emSurf.ctx;

  // 1. Nền vữa sơn tường / tôn công nghiệp
  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  // Vữa sơn nhám ~0.82 (210/255), tôn sơn ~0.58 (148/255)
  const wallRoughVal = variant === 'industrial_clad' ? 148 : 210;
  rCtx.fillStyle = `rgb(${wallRoughVal},${wallRoughVal},${wallRoughVal})`;
  rCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // Hạt vữa sơn / gân đứng tôn nhà xưởng
  if (variant === 'industrial_clad') {
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? shadeHex(baseColorHex, -18) : shadeHex(baseColorHex, 12);
      ctx.fillRect(x, 0, 3, size);
      bCtx.fillStyle = x % 16 === 0 ? '#606060' : '#bdbdbd';
      bCtx.fillRect(x, 0, 3, size);
    }
  } else {
    for (let i = 0; i < 420; i++) {
      const nx = Math.floor(seededNoise(i, 1, seed) * size);
      const ny = Math.floor(seededNoise(i, 2, seed) * size);
      const d = seededNoise(i, 3, seed) > 0.5 ? 10 : -12;
      ctx.fillStyle = shadeHex(baseColorHex, d);
      ctx.fillRect(nx, ny, 2, 2);
      bCtx.fillStyle = d > 0 ? '#a4a4a4' : '#787878';
      bCtx.fillRect(nx, ny, 2, 2);
    }
  }

  // 2. Chỉ phào ngang giữa các tầng & vệt thời tiết nhiệt đới nhẹ
  const floorH = size / floors;
  const colW = size / cols;
  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;
    // Phào chỉ phân tầng
    ctx.fillStyle = trimColorHex;
    ctx.fillRect(0, fy, size, 4);
    ctx.fillStyle = 'rgba(30, 27, 24, 0.14)';
    ctx.fillRect(0, fy + 4, size, 3);

    bCtx.fillStyle = '#dadada';
    bCtx.fillRect(0, fy, size, 4);
    bCtx.fillStyle = '#505050';
    bCtx.fillRect(0, fy + 4, size, 2);

    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, fy, size, 4);

    // Các ô cửa sổ + cửa chớp Việt Nam (louvered shutters)
    for (let c = 0; c < cols; c++) {
      const cx = c * colW;
      const winW = Math.max(12, colW * (variant === 'tube_house' ? 0.44 : 0.48));
      const winH = Math.max(16, floorH * 0.56);
      const wx = cx + (colW - winW) * 0.5;
      const wy = fy + (floorH - winH) * 0.52;

      // Khung hốc cửa (recessed frame)
      ctx.fillStyle = trimColorHex;
      ctx.fillRect(wx - 3, wy - 3, winW + 6, winH + 6);
      bCtx.fillStyle = '#d8d8d8';
      bCtx.fillRect(wx - 3, wy - 3, winW + 6, winH + 6);

      // Cánh cửa chớp hai bên cho nhà ống / hành chính cổ
      if (variant === 'tube_house' || variant === 'civic_colonial' || variant === 'shophouse') {
        const shutterW = Math.max(4, winW * 0.24);
        ctx.fillStyle = shutterColorHex;
        ctx.fillRect(wx - shutterW - 1, wy, shutterW, winH);
        ctx.fillRect(wx + winW + 1, wy, shutterW, winH);

        // Nan chớp ngang
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        bCtx.fillStyle = '#b4b4b4';
        for (let ly = wy + 3; ly < wy + winH - 2; ly += 4) {
          ctx.fillRect(wx - shutterW, ly, shutterW - 1, 1.5);
          ctx.fillRect(wx + winW + 2, ly, shutterW - 1, 1.5);
          bCtx.fillRect(wx - shutterW, ly, shutterW - 1, 1.5);
          bCtx.fillRect(wx + winW + 2, ly, shutterW - 1, 1.5);
        }
      }

      // Lõi kính cửa sổ phản chiếu nhẹ ban ngày
      const glassGrad = ctx.createLinearGradient(wx, wy, wx + winW, wy + winH);
      glassGrad.addColorStop(0, '#1e3a4c');
      glassGrad.addColorStop(0.55, '#0f293a');
      glassGrad.addColorStop(1, '#33657a');
      ctx.fillStyle = glassGrad;
      ctx.fillRect(wx, wy, winW, winH);

      // Thanh chia đố cửa sổ
      ctx.fillStyle = trimColorHex;
      ctx.fillRect(wx + winW * 0.5 - 1, wy, 2, winH);
      ctx.fillRect(wx, wy + winH * 0.45, winW, 2);

      // Hốc cửa lùi vào trên bumpMap, kính bóng mịn trên roughnessMap (~0.18 = 46/255)
      bCtx.fillStyle = '#383838';
      bCtx.fillRect(wx, wy, winW, winH);
      rCtx.fillStyle = '#2e2e2e';
      rCtx.fillRect(wx, wy, winW, winH);

      // EmissiveMap ban đêm: ánh sáng vàng ấm trong phần lớn cửa sổ
      const litChance = seededNoise(c + 1, f + 1, seed * 7 + floors);
      if (litChance > 0.34) {
        eCtx.fillStyle = litChance > 0.78 ? '#fef08a' : '#f59e0b';
        eCtx.fillRect(wx + 1, wy + 1, winW - 2, winH - 2);
        // Đường đố tối nhẹ trên emissive để giữ chiều sâu cửa sổ ban đêm
        eCtx.fillStyle = '#291a03';
        eCtx.fillRect(wx + winW * 0.5 - 1, wy, 2, winH);
      }
    }
  }

  // Chân tường tiếp đất (plinth weathering) tránh nhìn bẹt
  const plinthGrad = ctx.createLinearGradient(0, size - 16, 0, size);
  plinthGrad.addColorStop(0, 'rgba(30,27,24,0)');
  plinthGrad.addColorStop(1, 'rgba(30,27,24,0.28)');
  ctx.fillStyle = plinthGrad;
  ctx.fillRect(0, size - 16, size, 16);

  const bundle: FacadeTextureBundle = {
    map: configureTexture(colorSurf.canvas, true, repeatX, repeatY, maxAnisotropy),
    bumpMap: configureTexture(bumpSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
    roughnessMap: configureTexture(roughSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
    emissiveMap: configureTexture(emSurf.canvas, true, repeatX, repeatY, maxAnisotropy),
  };
  facadeBundleCache.set(key, bundle);
  return bundle;
}

/**
 * Sinh bộ texture mái ngói đất nung / mái tôn (Albedo + Bump + Roughness)
 */
export function createRoofTileTexture(
  options: RoofTileTextureOptions = {}
): SurfaceTextureBundle {
  const variant = options.variant ?? 'terracotta_yinyang';
  const baseColorHex =
    options.baseColorHex ??
    (variant === 'slate_tile'
      ? '#334155'
      : variant === 'corrugated_metal'
      ? '#64748b'
      : '#a8382b');
  const ridgeColorHex =
    options.ridgeColorHex ??
    (variant === 'slate_tile'
      ? '#1e293b'
      : variant === 'corrugated_metal'
      ? '#475569'
      : '#7c2d12');
  const repeatX = options.repeatX ?? 2;
  const repeatY = options.repeatY ?? 2;
  const maxAnisotropy = options.maxAnisotropy ?? 4;

  const key = `roof:${variant}:${baseColorHex}:${ridgeColorHex}:${repeatX}:${repeatY}`;
  const cached = roofBundleCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorSurf = createCanvasSurface(size, size);
  const bumpSurf = createCanvasSurface(size, size);
  const roughSurf = createCanvasSurface(size, size);

  if (!colorSurf || !bumpSurf || !roughSurf) {
    const [r, g, b] = parseHexToRgb(baseColorHex);
    const bundle: SurfaceTextureBundle = {
      map: createHeadlessFallbackTexture(r, g, b, true),
      bumpMap: createHeadlessFallbackTexture(128, 128, 128, false),
      roughnessMap: createHeadlessFallbackTexture(185, 185, 185, false),
    };
    roofBundleCache.set(key, bundle);
    return bundle;
  }

  const { ctx } = colorSurf;
  const bCtx = bumpSurf.ctx;
  const rCtx = roughSurf.ctx;

  ctx.fillStyle = ridgeColorHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = variant === 'corrugated_metal' ? '#707070' : '#c0c0c0';
  rCtx.fillRect(0, 0, size, size);

  if (variant === 'corrugated_metal') {
    for (let x = 0; x < size; x += 12) {
      ctx.fillStyle = shadeHex(baseColorHex, 18);
      ctx.fillRect(x, 0, 6, size);
      ctx.fillStyle = shadeHex(baseColorHex, -22);
      ctx.fillRect(x + 6, 0, 6, size);

      bCtx.fillStyle = '#e0e0e0';
      bCtx.fillRect(x, 0, 6, size);
      bCtx.fillStyle = '#404040';
      bCtx.fillRect(x + 6, 0, 6, size);

      rCtx.fillStyle = '#585858';
      rCtx.fillRect(x, 0, 6, size);
      rCtx.fillStyle = '#868686';
      rCtx.fillRect(x + 6, 0, 6, size);
    }
  } else {
    const rows = 10;
    const cols = 10;
    const rowH = size / rows;
    const colW = size / cols;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const xShift = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * colW + xShift;
        const delta = Math.round((seededNoise(c, r, 19) - 0.5) * 34);
        ctx.fillStyle = shadeHex(baseColorHex, delta);
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x + 1, y + 1, colW - 2, rowH - 2, 5);
        } else {
          ctx.rect(x + 1, y + 1, colW - 2, rowH - 2);
        }
        ctx.fill();

        // Viền bóng xếp lớp ngói
        ctx.fillStyle = 'rgba(20, 8, 4, 0.34)';
        ctx.fillRect(x + 1, y + rowH - 4, colW - 2, 3);

        // Chiều nổi viên ngói trên bumpMap
        const bGrad = bCtx.createLinearGradient(x, y, x, y + rowH);
        bGrad.addColorStop(0, '#a0a0a0');
        bGrad.addColorStop(0.7, '#ececec');
        bGrad.addColorStop(1, '#303030');
        bCtx.fillStyle = bGrad;
        bCtx.fillRect(x + 1.5, y + 1.5, colW - 3, rowH - 3);

        // Độ nhám biến thiên nhẹ giữa thân ngói gốm và khe rêu
        const rByte = clampByte(162 + seededNoise(c + 4, r, 5) * 44);
        rCtx.fillStyle = `rgb(${rByte},${rByte},${rByte})`;
        rCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 5);
      }
    }
  }

  const bundle: SurfaceTextureBundle = {
    map: configureTexture(colorSurf.canvas, true, repeatX, repeatY, maxAnisotropy),
    bumpMap: configureTexture(bumpSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
    roughnessMap: configureTexture(roughSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
  };
  roofBundleCache.set(key, bundle);
  return bundle;
}

/**
 * Sinh bộ texture mặt dựng kính phản quang xanh ngọc (Emerald-Teal Glass Curtain)
 * cho Chung cư cao cấp, Văn phòng, R&D và TTTM
 */
export function createGlassCurtainTexture(
  options: GlassCurtainTextureOptions = {}
): FacadeTextureBundle {
  const variant = options.variant ?? 'emerald_teal';
  const mullionColorHex =
    options.mullionColorHex ??
    (variant === 'mall_atrium'
      ? '#334155'
      : variant === 'sky_azure'
      ? '#1e293b'
      : '#134e4a');
  const repeatX = options.repeatX ?? 1;
  const repeatY = options.repeatY ?? 1;
  const maxAnisotropy = options.maxAnisotropy ?? 4;

  const key = `glass:${variant}:${mullionColorHex}:${repeatX}:${repeatY}`;
  const cached = glassBundleCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorSurf = createCanvasSurface(size, size);
  const bumpSurf = createCanvasSurface(size, size);
  const roughSurf = createCanvasSurface(size, size);
  const emSurf = createCanvasSurface(size, size);

  if (!colorSurf || !bumpSurf || !roughSurf || !emSurf) {
    const bundle: FacadeTextureBundle = {
      map: createHeadlessFallbackTexture(15, 118, 110, true),
      bumpMap: createHeadlessFallbackTexture(128, 128, 128, false),
      roughnessMap: createHeadlessFallbackTexture(38, 38, 38, false),
      emissiveMap: createHeadlessFallbackTexture(0, 0, 0, true),
    };
    glassBundleCache.set(key, bundle);
    return bundle;
  }

  const { ctx } = colorSurf;
  const bCtx = bumpSurf.ctx;
  const rCtx = roughSurf.ctx;
  const eCtx = emSurf.ctx;

  // Khung đố nhôm kính
  ctx.fillStyle = mullionColorHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#dcdcdc';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#707070';
  rCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const cols = variant === 'mall_atrium' ? 6 : 8;
  const rows = variant === 'mall_atrium' ? 6 : 12;
  const cellW = size / cols;
  const cellH = size / rows;
  const padX = 3;
  const padY = 2.5;

  for (let r = 0; r < rows; r++) {
    const isSpandrelBand = variant !== 'mall_atrium' && r % 3 === 2;
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + padX;
      const wy = r * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 2;

      if (isSpandrelBand) {
        // Dải sàn bê tông/nhôm ốp giữa các tầng
        ctx.fillStyle = variant === 'sky_azure' ? '#1e3a5f' : '#0b4f4a';
        ctx.fillRect(wx, wy, ww, wh);
        bCtx.fillStyle = '#a8a8a8';
        bCtx.fillRect(wx, wy, ww, wh);
        rCtx.fillStyle = '#5a5a5a';
        rCtx.fillRect(wx, wy, ww, wh);
      } else {
        const grad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        if (variant === 'emerald_teal') {
          grad.addColorStop(0, '#5eead4');
          grad.addColorStop(0.45, '#0d9488');
          grad.addColorStop(1, '#115e59');
        } else if (variant === 'civic_glass') {
          grad.addColorStop(0, '#99f6e4');
          grad.addColorStop(0.5, '#0f766e');
          grad.addColorStop(1, '#1e3a5f');
        } else if (variant === 'mall_atrium') {
          grad.addColorStop(0, '#bae6fd');
          grad.addColorStop(0.5, '#2dd4bf');
          grad.addColorStop(1, '#0284c7');
        } else {
          grad.addColorStop(0, '#7dd3fc');
          grad.addColorStop(0.5, '#0284c7');
          grad.addColorStop(1, '#0f3b57');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(wx, wy, ww, wh);

        // Vệt phản quang chéo đặc trưng kính cao ốc
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.moveTo(wx + 1, wy + wh * 0.45);
        ctx.lineTo(wx + ww * 0.55, wy + 1);
        ctx.lineTo(wx + ww * 0.8, wy + 1);
        ctx.lineTo(wx + 1, wy + wh * 0.72);
        ctx.closePath();
        ctx.fill();

        bCtx.fillStyle = '#626262';
        bCtx.fillRect(wx, wy, ww, wh);
        rCtx.fillStyle = '#222222';
        rCtx.fillRect(wx, wy, ww, wh);

        const hash = seededNoise(c + 3, r + 5, 41);
        if (hash > 0.35) {
          eCtx.fillStyle =
            hash > 0.8
              ? '#fef08a'
              : variant === 'mall_atrium' && hash < 0.48
              ? '#99f6e4'
              : '#fbbf24';
          eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        }
      }
    }
  }

  const bundle: FacadeTextureBundle = {
    map: configureTexture(colorSurf.canvas, true, repeatX, repeatY, maxAnisotropy),
    bumpMap: configureTexture(bumpSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
    roughnessMap: configureTexture(roughSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
    emissiveMap: configureTexture(emSurf.canvas, true, repeatX, repeatY, maxAnisotropy),
  };
  glassBundleCache.set(key, bundle);
  return bundle;
}

/**
 * Sinh bộ texture bê tông kiến trúc & sân gạch lát (Albedo + Bump + Roughness)
 */
export function createConcreteTexture(
  options: ConcreteTextureOptions = {}
): SurfaceTextureBundle {
  const variant = options.variant ?? 'cast_concrete';
  const baseColorHex =
    options.baseColorHex ??
    (variant === 'courtyard_paver'
      ? '#c7b8a1'
      : variant === 'stone_walkway'
      ? '#cbd5e1'
      : variant === 'industrial_slab'
      ? '#64748b'
      : '#cbd5e1');
  const repeatX = options.repeatX ?? 2;
  const repeatY = options.repeatY ?? 2;
  const maxAnisotropy = options.maxAnisotropy ?? 4;

  const key = `concrete:${variant}:${baseColorHex}:${repeatX}:${repeatY}`;
  const cached = concreteBundleCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorSurf = createCanvasSurface(size, size);
  const bumpSurf = createCanvasSurface(size, size);
  const roughSurf = createCanvasSurface(size, size);

  if (!colorSurf || !bumpSurf || !roughSurf) {
    const [r, g, b] = parseHexToRgb(baseColorHex);
    const bundle: SurfaceTextureBundle = {
      map: createHeadlessFallbackTexture(r, g, b, true),
      bumpMap: createHeadlessFallbackTexture(128, 128, 128, false),
      roughnessMap: createHeadlessFallbackTexture(210, 210, 210, false),
    };
    concreteBundleCache.set(key, bundle);
    return bundle;
  }

  const { ctx } = colorSurf;
  const bCtx = bumpSurf.ctx;
  const rCtx = roughSurf.ctx;

  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  // Hạt khoáng bê tông
  for (let i = 0; i < 650; i++) {
    const x = Math.floor(seededNoise(i, 1, 7) * size);
    const y = Math.floor(seededNoise(i, 2, 7) * size);
    const d = seededNoise(i, 3, 7) > 0.5 ? 14 : -14;
    ctx.fillStyle = shadeHex(baseColorHex, d);
    ctx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = d > 0 ? '#a8a8a8' : '#747474';
    bCtx.fillRect(x, y, 2, 2);
  }

  if (variant === 'courtyard_paver' || variant === 'stone_walkway') {
    const step = variant === 'courtyard_paver' ? 32 : 64;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const shift = (Math.floor(y / step) % 2) * (step * 0.5);
        const px = (x + shift) % size;
        const shade = Math.round((seededNoise(x, y, 13) - 0.5) * 20);
        ctx.fillStyle = shadeHex(baseColorHex, shade);
        ctx.fillRect(px + 2, y + 2, step - 4, step - 4);
        bCtx.fillStyle = '#b6b6b6';
        bCtx.fillRect(px + 2, y + 2, step - 4, step - 4);
        bCtx.strokeStyle = '#404040';
        bCtx.lineWidth = 2;
        bCtx.strokeRect(px + 1, y + 1, step - 2, step - 2);
      }
    }
  } else {
    // Mạch khe co giãn bê tông cốt thép & lỗ ty cốp pha
    const panelStep = 64;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.2)';
    ctx.lineWidth = 2;
    bCtx.strokeStyle = '#424242';
    bCtx.lineWidth = 2;
    for (let p = 0; p <= size; p += panelStep) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(p, 0);
      bCtx.lineTo(p, size);
      bCtx.moveTo(0, p);
      bCtx.lineTo(size, p);
      bCtx.stroke();
    }
    if (variant === 'cast_concrete') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      bCtx.fillStyle = '#383838';
      for (let y = 16; y < size; y += panelStep) {
        for (let x = 16; x < size; x += panelStep) {
          ctx.fillRect(x, y, 3, 3);
          ctx.fillRect(x + 32, y, 3, 3);
          bCtx.fillRect(x, y, 3, 3);
          bCtx.fillRect(x + 32, y, 3, 3);
        }
      }
    }
  }

  const bundle: SurfaceTextureBundle = {
    map: configureTexture(colorSurf.canvas, true, repeatX, repeatY, maxAnisotropy),
    bumpMap: configureTexture(bumpSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
    roughnessMap: configureTexture(roughSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
  };
  concreteBundleCache.set(key, bundle);
  return bundle;
}

/**
 * Sinh bộ texture ván gỗ nhiệt đới cho cầu gỗ, ghế công viên, mái hiên (Albedo + Bump + Roughness)
 */
export function createWoodPlankTexture(
  options: WoodPlankTextureOptions = {}
): SurfaceTextureBundle {
  const variant = options.variant ?? 'teak_pier';
  const baseColorHex =
    options.baseColorHex ??
    (variant === 'warm_bench'
      ? '#92400e'
      : variant === 'shutter_wood'
      ? '#78350f'
      : '#854d0e');
  const repeatX = options.repeatX ?? 2;
  const repeatY = options.repeatY ?? 2;
  const maxAnisotropy = options.maxAnisotropy ?? 4;

  const key = `wood:${variant}:${baseColorHex}:${repeatX}:${repeatY}`;
  const cached = woodBundleCache.get(key);
  if (cached) return cached;

  const size = 256;
  const colorSurf = createCanvasSurface(size, size);
  const bumpSurf = createCanvasSurface(size, size);
  const roughSurf = createCanvasSurface(size, size);

  if (!colorSurf || !bumpSurf || !roughSurf) {
    const [r, g, b] = parseHexToRgb(baseColorHex);
    const bundle: SurfaceTextureBundle = {
      map: createHeadlessFallbackTexture(r, g, b, true),
      bumpMap: createHeadlessFallbackTexture(128, 128, 128, false),
      roughnessMap: createHeadlessFallbackTexture(196, 196, 196, false),
    };
    woodBundleCache.set(key, bundle);
    return bundle;
  }

  const { ctx } = colorSurf;
  const bCtx = bumpSurf.ctx;
  const rCtx = roughSurf.ctx;

  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#9a9a9a';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, size, size);

  const plankH = 32;
  for (let py = 0; py < size; py += plankH) {
    const plankDelta = Math.round((seededNoise(py, 1, 31) - 0.5) * 26);
    ctx.fillStyle = shadeHex(baseColorHex, plankDelta);
    ctx.fillRect(0, py + 1, size, plankH - 2);

    // Thớ gỗ dọc
    for (let g = 0; g < 18; g++) {
      const gy = py + 3 + Math.floor(seededNoise(g, py, 17) * (plankH - 6));
      ctx.fillStyle =
        g % 2 === 0 ? shadeHex(baseColorHex, plankDelta - 18) : shadeHex(baseColorHex, plankDelta + 14);
      ctx.fillRect(0, gy, size, 1.5);
      bCtx.fillStyle = g % 2 === 0 ? '#787878' : '#b2b2b2';
      bCtx.fillRect(0, gy, size, 1.5);
    }

    // Khe ghép ván gỗ
    ctx.fillStyle = '#291708';
    ctx.fillRect(0, py, size, 2);
    bCtx.fillStyle = '#282828';
    bCtx.fillRect(0, py, size, 2);
    rCtx.fillStyle = '#efefef';
    rCtx.fillRect(0, py, size, 2);
  }

  const bundle: SurfaceTextureBundle = {
    map: configureTexture(colorSurf.canvas, true, repeatX, repeatY, maxAnisotropy),
    bumpMap: configureTexture(bumpSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
    roughnessMap: configureTexture(roughSurf.canvas, false, repeatX, repeatY, maxAnisotropy),
  };
  woodBundleCache.set(key, bundle);
  return bundle;
}

/**
 * Thư viện vật liệu PBR dùng chung (SharedMaterialLibrary)
 * - Cache vật liệu theo key cố định để tối đa hóa tái sử dụng giữa các công trình và giữ Draw Calls thấp.
 * - Mọi vật liệu được đánh dấu `userData.isSharedCachedMaterial = true` để không bị dispose nhầm.
 */
export class SharedMaterialLibrary {
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly nightReactive = new Map<
    THREE.MeshStandardMaterial,
    { base: number; boost: number }
  >();
  private nightFactor = 0;

  getNightFactor(): number {
    return this.nightFactor;
  }

  getOrCreate(
    key: string,
    factory: () => THREE.MeshStandardMaterial,
    nightConfig?: { base: number; boost: number }
  ): THREE.MeshStandardMaterial {
    const existing = this.materials.get(key);
    if (existing) return existing;
    const mat = factory();
    mat.userData.isSharedCachedMaterial = true;
    mat.userData.sharedMaterialKey = key;
    if (nightConfig) {
      mat.emissiveIntensity = nightConfig.base + this.nightFactor * nightConfig.boost;
      this.nightReactive.set(mat, nightConfig);
    }
    this.materials.set(key, mat);
    return mat;
  }

  getStandard(
    color: number,
    roughness: number,
    metalness = 0.08,
    emissive = 0x000000,
    emissiveIntensity = 0
  ): THREE.MeshStandardMaterial {
    const key = `std:${color.toString(16)}:${roughness.toFixed(2)}:${metalness.toFixed(2)}:${emissive.toString(16)}:${emissiveIntensity.toFixed(2)}`;
    return this.getOrCreate(
      key,
      () =>
        new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness,
          emissive,
          emissiveIntensity,
        })
    );
  }

  getFacadeMaterial(
    options: BuildingFacadeTextureOptions = {}
  ): THREE.MeshStandardMaterial {
    const variant = options.variant ?? 'tube_house';
    const baseColorHex = options.baseColorHex ?? '#f2e0ad';
    const shutterColorHex = options.shutterColorHex ?? '#166534';
    const floors = options.floors ?? 4;
    const cols = options.cols ?? 2;
    const seed = options.seed ?? 1;
    const repeatX = options.repeatX ?? 1;
    const repeatY = options.repeatY ?? 1;
    const key = `mat:facade:${variant}:${baseColorHex}:${shutterColorHex}:${floors}:${cols}:${seed}:${repeatX}:${repeatY}`;

    return this.getOrCreate(
      key,
      () => {
        const bundle = createBuildingFacadeTexture(options);
        return new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: bundle.map,
          bumpMap: bundle.bumpMap,
          bumpScale: 0.024,
          roughnessMap: bundle.roughnessMap,
          roughness: 0.92,
          metalness: variant === 'industrial_clad' ? 0.35 : 0.06,
          emissive: new THREE.Color(VIETNAMESE_URBAN_PALETTE.warmWindowGlow),
          emissiveMap: bundle.emissiveMap,
          emissiveIntensity: 0.06,
        });
      },
      { base: 0.06, boost: 2.55 }
    );
  }

  getRoofTileMaterial(
    options: RoofTileTextureOptions = {}
  ): THREE.MeshStandardMaterial {
    const variant = options.variant ?? 'terracotta_yinyang';
    const baseColorHex = options.baseColorHex ?? '#a8382b';
    const repeatX = options.repeatX ?? 2;
    const repeatY = options.repeatY ?? 2;
    const key = `mat:roof:${variant}:${baseColorHex}:${repeatX}:${repeatY}`;

    return this.getOrCreate(key, () => {
      const bundle = createRoofTileTexture(options);
      return new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bundle.map,
        bumpMap: bundle.bumpMap,
        bumpScale: variant === 'corrugated_metal' ? 0.032 : 0.042,
        roughnessMap: bundle.roughnessMap,
        roughness: variant === 'corrugated_metal' ? 0.55 : 0.78,
        metalness: variant === 'corrugated_metal' ? 0.45 : 0.08,
      });
    });
  }

  getGlassCurtainMaterial(
    options: GlassCurtainTextureOptions = {}
  ): THREE.MeshStandardMaterial {
    const variant = options.variant ?? 'emerald_teal';
    const repeatX = options.repeatX ?? 1;
    const repeatY = options.repeatY ?? 1;
    const key = `mat:glass:${variant}:${repeatX}:${repeatY}`;

    return this.getOrCreate(
      key,
      () => {
        const bundle = createGlassCurtainTexture(options);
        return new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: bundle.map,
          bumpMap: bundle.bumpMap,
          bumpScale: 0.014,
          roughnessMap: bundle.roughnessMap,
          roughness: 0.22,
          metalness: 0.78,
          envMapIntensity: 1.45,
          emissive: new THREE.Color(VIETNAMESE_URBAN_PALETTE.warmWindowGlow),
          emissiveMap: bundle.emissiveMap,
          emissiveIntensity: 0.16,
        });
      },
      { base: 0.16, boost: 2.85 }
    );
  }

  getConcreteMaterial(
    options: ConcreteTextureOptions = {}
  ): THREE.MeshStandardMaterial {
    const variant = options.variant ?? 'cast_concrete';
    const baseColorHex = options.baseColorHex ?? '#cbd5e1';
    const repeatX = options.repeatX ?? 2;
    const repeatY = options.repeatY ?? 2;
    const key = `mat:concrete:${variant}:${baseColorHex}:${repeatX}:${repeatY}`;

    return this.getOrCreate(key, () => {
      const bundle = createConcreteTexture(options);
      return new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bundle.map,
        bumpMap: bundle.bumpMap,
        bumpScale: 0.025,
        roughnessMap: bundle.roughnessMap,
        roughness: 0.92,
        metalness: 0.08,
      });
    });
  }

  getWoodPlankMaterial(
    options: WoodPlankTextureOptions = {}
  ): THREE.MeshStandardMaterial {
    const variant = options.variant ?? 'teak_pier';
    const baseColorHex = options.baseColorHex ?? '#854d0e';
    const repeatX = options.repeatX ?? 2;
    const repeatY = options.repeatY ?? 2;
    const key = `mat:wood:${variant}:${baseColorHex}:${repeatX}:${repeatY}`;

    return this.getOrCreate(key, () => {
      const bundle = createWoodPlankTexture(options);
      return new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bundle.map,
        bumpMap: bundle.bumpMap,
        bumpScale: 0.03,
        roughnessMap: bundle.roughnessMap,
        roughness: 0.88,
        metalness: 0.05,
      });
    });
  }

  updateNightIntensity(nightFactor: number): void {
    const clamped = Math.max(0, Math.min(1, nightFactor));
    this.nightFactor = clamped;
    for (const [mat, cfg] of this.nightReactive.entries()) {
      mat.emissiveIntensity = cfg.base + clamped * cfg.boost;
    }
  }

  dispose(): void {
    this.materials.forEach(m=>m.dispose());
    this.materials.clear();
    this.nightReactive.clear();
  }

  getStats(): {
    materialCount: number;
    nightMaterialCount: number;
    textureBundleCount: number;
  } {
    return {
      materialCount: this.materials.size,
      nightMaterialCount: this.nightReactive.size,
      textureBundleCount:
        facadeBundleCache.size +
        roofBundleCache.size +
        glassBundleCache.size +
        concreteBundleCache.size +
        woodBundleCache.size,
    };
  }
}

export const sharedMaterialLibrary = new SharedMaterialLibrary();

export function releaseSurfaceLibrary() {
  sharedMaterialLibrary.dispose();
  const textures = new Set<THREE.Texture>();
  for (const cache of [facadeBundleCache,roofBundleCache,glassBundleCache,concreteBundleCache,woodBundleCache]) {
    for(const bundle of cache.values()){
      for(const value of Object.values(bundle)) if(value instanceof THREE.Texture) textures.add(value);
    }
    cache.clear();
  }
  textures.forEach(t=>t.dispose());
}
