import * as THREE from 'three';
import {
  computeFactoryVisualState,
  computeTileCapacityRatio,
  DEFAULT_PRODUCTION_VISUAL_CONTEXT,
  getRicePaddySeasonPalette,
  ProductionVisualContext,
} from './productionVisuals';
import { CityLevel, RoadConnections, TileData, TileType, VehicleType } from './types';

export const TILE_WORLD_SIZE = 3.2;

export interface RiverBankConnections {
  northLand: boolean;
  southLand: boolean;
  westLand: boolean;
  eastLand: boolean;
}

let sharedMicroBumpTex: THREE.CanvasTexture | null = null;
let sharedAsphaltBumpTex: THREE.CanvasTexture | null = null;
let sharedWaterNormalTex: THREE.CanvasTexture | null = null;
let sharedRedTileRoofTex: THREE.CanvasTexture | null = null;
let sharedRedTileBumpTex: THREE.CanvasTexture | null = null;
let sharedContactShadowMat: THREE.MeshBasicMaterial | null = null;
let sharedShadowDiscGeo: THREE.CircleGeometry | null = null;

const roadTexCache = new Map<string, THREE.CanvasTexture>();
const facadeTexCache = new Map<
  string,
  { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture }
>();
const facadeMatCache = new Map<string, THREE.MeshStandardMaterial>();
const nightWindowMaterials = new Set<THREE.MeshStandardMaterial>();
const streetlightBulbMaterials = new Set<THREE.MeshStandardMaterial>();
let currentNightFactor = 0;

export function getMicroBumpTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (sharedMicroBumpTex) return sharedMicroBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const v = 110 + ((x * 37 + y * 19) % 36);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  sharedMicroBumpTex = tex;
  return tex;
}

/**
 * Hạt nhựa đường sần (Asphalt Micro-Grain Bump Map) cho road_urban, road_ring, road_highway
 */
export function getAsphaltBumpTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (sharedAsphaltBumpTex) return sharedAsphaltBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#787878';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const hash = ((x * 73 + y * 151 + ((x ^ y) * 31)) & 255) % 64;
      const v = 96 + hash;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  sharedAsphaltBumpTex = tex;
  return tex;
}

/**
 * Procedural Normal Map gợn sóng cho Water shader (three/examples/jsm/objects/Water.js)
 */
export function getWaterNormalTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (sharedWaterNormalTex) return sharedWaterNormalTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      const dx =
        Math.cos(nx * 4 + ny * 2) * 0.45 +
        Math.sin(nx * 8 - ny * 5) * 0.3 +
        Math.cos(nx * 13 + ny * 11) * 0.15;
      const dy =
        Math.sin(ny * 4 - nx * 3) * 0.45 +
        Math.cos(ny * 7 + nx * 6) * 0.3 +
        Math.sin(ny * 12 - nx * 9) * 0.15;
      const r = Math.max(0, Math.min(255, Math.round((dx * 0.5 + 0.5) * 255)));
      const g = Math.max(0, Math.min(255, Math.round((dy * 0.5 + 0.5) * 255)));
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = 242;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  sharedWaterNormalTex = tex;
  return tex;
}

/**
 * Texture mái ngói đỏ Việt Nam (Vietnamese Terracotta Roof Tiles) cho res_low, com_market, pub_school
 */
export function getVietnameseRedTileRoofTexture(
  maxAnisotropy = 4
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  if (sharedRedTileRoofTex && sharedRedTileBumpTex) {
    return { map: sharedRedTileRoofTex, bumpMap: sharedRedTileBumpTex };
  }

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, 128, 128);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, 128, 128);

  const rows = 8;
  const cols = 8;
  const rowH = 128 / rows;
  const colW = 128 / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const xShift = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + xShift;
      const shade = ((r * 7 + c * 13) & 3) * 6;
      ctx.fillStyle = `rgb(${185 + shade}, ${28 + Math.floor(shade / 2)}, ${28})`;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x + 1, y + 1, colW - 2, rowH - 2, 4);
      } else {
        ctx.rect(x + 1, y + 1, colW - 2, rowH - 2);
      }
      ctx.fill();

      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      bCtx.fillStyle = '#d4d4d4';
      bCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 5);
      bCtx.fillStyle = '#383838';
      bCtx.fillRect(x, y + rowH - 3, colW, 3);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = maxAnisotropy;

  sharedRedTileRoofTex = map;
  sharedRedTileBumpTex = bumpMap;
  return { map, bumpMap };
}

/**
 * Texture mặt tiền cao ốc (res_high, com_office, com_mall):
 * Lưới cửa sổ kính phản chiếu (roughness: 0.18, metalness: 0.55) kèm emissiveMap
 * (một số ô cửa sổ sáng đèn vàng ấm để dùng cho ban đêm).
 */
export function getHighriseFacadeMaterial(
  variant: 'res_high' | 'com_office' | 'com_mall',
  maxAnisotropy = 4
): THREE.MeshStandardMaterial {
  const cachedMat = facadeMatCache.get(variant);
  if (cachedMat) return cachedMat;

  let texPair = facadeTexCache.get(variant);
  if (!texPair) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    const emCanvas = document.createElement('canvas');
    emCanvas.width = 256;
    emCanvas.height = 256;
    const emCtx = emCanvas.getContext('2d')!;

    // Nền khung nhôm kính (mullion frame)
    if (variant === 'com_office') {
      ctx.fillStyle = '#0f2942';
    } else if (variant === 'com_mall') {
      ctx.fillStyle = '#1e293b';
    } else {
      ctx.fillStyle = '#334155';
    }
    ctx.fillRect(0, 0, 256, 256);

    emCtx.fillStyle = '#000000';
    emCtx.fillRect(0, 0, 256, 256);

    const cols = variant === 'com_mall' ? 6 : 8;
    const rows = variant === 'com_mall' ? 6 : 12;
    const cellW = 256 / cols;
    const cellH = 256 / rows;
    const padX = 4;
    const padY = 3;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = c * cellW + padX;
        const wy = r * cellH + padY;
        const ww = cellW - padX * 2;
        const wh = cellH - padY * 2;

        // Kính phản chiếu bầu trời ban ngày
        const grad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        if (variant === 'com_office') {
          grad.addColorStop(0, '#38bdf8');
          grad.addColorStop(0.5, '#0284c7');
          grad.addColorStop(1, '#0369a1');
        } else if (variant === 'com_mall') {
          grad.addColorStop(0, '#7dd3fc');
          grad.addColorStop(1, '#0ea5e9');
        } else {
          grad.addColorStop(0, '#bae6fd');
          grad.addColorStop(1, '#0284c7');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(wx, wy, ww, wh);

        // Nhiều ô cửa sổ sáng đèn vàng ấm vào ban đêm (emissiveMap)
        const hash = (r * 31 + c * 17 + (variant === 'com_office' ? 7 : 13)) % 10;
        const isLit = hash <= 6;
        if (isLit) {
          emCtx.fillStyle =
            hash % 3 === 0
              ? '#fde047'
              : variant === 'com_mall' && hash === 5
              ? '#7dd3fc'
              : '#fbbf24';
          emCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        }
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = maxAnisotropy;

    const emissiveMap = new THREE.CanvasTexture(emCanvas);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.wrapS = THREE.RepeatWrapping;
    emissiveMap.wrapT = THREE.RepeatWrapping;
    emissiveMap.anisotropy = maxAnisotropy;

    texPair = { map, emissiveMap };
    facadeTexCache.set(variant, texPair);
  }

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texPair.map,
    roughness: 0.18,
    metalness: 0.55,
    bumpMap: getMicroBumpTexture(maxAnisotropy),
    bumpScale: 0.01,
    emissive: new THREE.Color(0xffd166),
    emissiveMap: texPair.emissiveMap,
    emissiveIntensity: 0.14 + currentNightFactor * 2.65,
  });
  mat.userData.isSharedCachedMaterial = true;
  facadeMatCache.set(variant, mat);
  nightWindowMaterials.add(mat);
  return mat;
}

let sharedWarmNightWindowMat: THREE.MeshStandardMaterial | null = null;
let sharedFdiLedMat: THREE.MeshStandardMaterial | null = null;

/**
 * Vật liệu ô cửa sổ kính phát sáng vàng ấm nổi bật vào ban đêm cho nhà ở (res_low, res_mid, res_high) & thương mại (com_*)
 */
export function getWarmNightWindowMaterial(): THREE.MeshStandardMaterial {
  if (sharedWarmNightWindowMat) return sharedWarmNightWindowMat;
  sharedWarmNightWindowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    roughness: 0.18,
    metalness: 0.25,
    emissive: new THREE.Color(0xfbbf24),
    emissiveIntensity: 0.18 + currentNightFactor * 3.1,
  });
  sharedWarmNightWindowMat.userData.isSharedCachedMaterial = true;
  nightWindowMaterials.add(sharedWarmNightWindowMat);
  return sharedWarmNightWindowMat;
}

/**
 * Dải đèn LED xanh dương/cyan công nghệ cao cho Tổ Hợp FDI — sáng dịu ban ngày và rực sáng về đêm
 */
export function getFdiLedMaterial(): THREE.MeshStandardMaterial {
  if (sharedFdiLedMat) return sharedFdiLedMat;
  sharedFdiLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.16,
    metalness: 0.28,
    emissive: new THREE.Color(0x06b6d4),
    emissiveIntensity: 0.35 + currentNightFactor * 3.2,
  });
  sharedFdiLedMat.userData.isSharedCachedMaterial = true;
  nightWindowMaterials.add(sharedFdiLedMat);
  return sharedFdiLedMat;
}

/**
 * Cập nhật cường độ sáng đèn cửa sổ tòa nhà, dải LED FDI & bóng đèn đường theo pha Ngày/Đêm (0 = Sáng, 1 = Đêm)
 */
export function updateCityLightsEmissiveIntensity(nightFactor: number): void {
  const clamped = Math.max(0, Math.min(1, nightFactor));
  currentNightFactor = clamped;

  const facadeIntensity = 0.14 + clamped * 2.65;
  for (const mat of nightWindowMaterials) {
    if (mat === sharedWarmNightWindowMat) {
      mat.emissiveIntensity = 0.18 + clamped * 3.1;
    } else if (mat === sharedFdiLedMat) {
      mat.emissiveIntensity = 0.35 + clamped * 3.2;
    } else {
      mat.emissiveIntensity = facadeIntensity;
    }
  }

  const bulbIntensity = 0.18 + clamped * 2.4;
  for (const mat of streetlightBulbMaterials) {
    mat.emissiveIntensity = bulbIntensity;
  }
}

/**
 * Tạo texture mặt đường tự động xoay & nối liền theo đúng 4 hướng (north, south, west, east)
 * Bao gồm: hạt nhựa sần (bumpMap), vạch phân làn sắc nét, bó vỉa hè lát gạch và Zebra Crosswalk tại ngã 3/ngã 4.
 */
export function getConnectedRoadTexture(
  conn: RoadConnections,
  isHighway: boolean,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const hasNS = conn.north || conn.south;
  const hasWE = conn.west || conn.east;
  const fallbackEW = !hasNS && !hasWE && conn.orientation === 'EW';
  const fallbackNS = !hasNS && !hasWE && !fallbackEW;

  const n = conn.north || fallbackNS;
  const s = conn.south || fallbackNS;
  const w = conn.west || fallbackEW;
  const e = conn.east || fallbackEW;

  const fullNS = (n || s) && !w && !e;
  const fullWE = (w || e) && !n && !s;

  const key = `${isHighway ? 'hw' : 'ur'}_${n ? 1 : 0}${s ? 1 : 0}${w ? 1 : 0}${e ? 1 : 0}`;
  const cached = roadTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // 1. Nền vỉa hè lát gạch (Urban) hoặc lề bê tông (Highway)
  ctx.fillStyle = isHighway ? '#64748b' : '#9c9284';
  ctx.fillRect(0, 0, 256, 256);

  if (!isHighway) {
    // Hoạ tiết gạch lát vỉa hè (sidewalk paving grid)
    ctx.strokeStyle = 'rgba(68, 64, 60, 0.35)';
    ctx.lineWidth = 1;
    for (let p = 0; p < 256; p += 16) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 256);
      ctx.moveTo(0, p);
      ctx.lineTo(256, p);
      ctx.stroke();
    }
  }

  const margin = isHighway ? 22 : 34;
  const roadWidth = 256 - margin * 2;
  const asphaltColor = isHighway ? '#1e242b' : '#252b33';

  // Bó vỉa hè lát gạch (Curb border)
  ctx.fillStyle = isHighway ? '#cbd5e1' : '#d6d3d1';
  if (fullNS) {
    ctx.fillRect(margin - 5, 0, roadWidth + 10, 256);
    // Viền bó vỉa đỏ-trắng đô thị
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = (y / 32) % 2 === 0 ? '#ef4444' : '#f8fafc';
      ctx.fillRect(margin - 4, y, 4, 32);
      ctx.fillRect(256 - margin, y, 4, 32);
    }
  } else if (fullWE) {
    ctx.fillRect(0, margin - 5, 256, roadWidth + 10);
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? '#ef4444' : '#f8fafc';
      ctx.fillRect(x, margin - 4, 32, 4);
      ctx.fillRect(x, 256 - margin, 32, 4);
    }
  }

  ctx.fillStyle = asphaltColor;

  const connCount = (n ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0) + (e ? 1 : 0);
  const isLCorner = connCount === 2 && (n || s) && (w || e);

  if (fullNS) {
    ctx.fillRect(margin, 0, roadWidth, 256);
    drawNorthSouthMarkings(ctx, 0, 256, isHighway);
  } else if (fullWE) {
    ctx.fillRect(0, margin, 256, roadWidth);
    drawWestEastMarkings(ctx, 0, 256, isHighway);
  } else if (isLCorner) {
    const arcCx = e ? 256 : 0;
    const arcCy = s ? 256 : 0;
    let startAngle = 0;
    let endAngle = Math.PI / 2;
    if (n && e) {
      startAngle = Math.PI / 2;
      endAngle = Math.PI;
    } else if (s && e) {
      startAngle = Math.PI;
      endAngle = Math.PI * 1.5;
    } else if (s && w) {
      startAngle = Math.PI * 1.5;
      endAngle = Math.PI * 2;
    } else {
      startAngle = 0;
      endAngle = Math.PI / 2;
    }

    ctx.save();
    ctx.lineCap = 'butt';

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = roadWidth + 8;
    ctx.beginPath();
    ctx.arc(arcCx, arcCy, 128, startAngle, endAngle);
    ctx.stroke();

    ctx.strokeStyle = asphaltColor;
    ctx.lineWidth = roadWidth;
    ctx.beginPath();
    ctx.arc(arcCx, arcCy, 128, startAngle, endAngle);
    ctx.stroke();

    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 3;
    for (const rOffset of [-2.5, 2.5]) {
      ctx.beginPath();
      ctx.arc(arcCx, arcCy, 128 + rOffset, startAngle, endAngle);
      ctx.stroke();
    }

    const laneOffset = isHighway ? 52 : 46;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 16]);
    for (const lOff of [-laneOffset, laneOffset]) {
      ctx.beginPath();
      ctx.arc(arcCx, arcCy, 128 + lOff, startAngle, endAngle);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // Ngã ba (T-junction) hoặc Ngã tư (Cross-intersection)
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(margin - 4, margin - 4, roadWidth + 8, roadWidth + 8);
    ctx.fillStyle = asphaltColor;
    ctx.fillRect(margin, margin, roadWidth, roadWidth);
    if (n) ctx.fillRect(margin, 0, roadWidth, margin + 4);
    if (s) ctx.fillRect(margin, 256 - margin - 4, roadWidth, margin + 4);
    if (w) ctx.fillRect(0, margin, margin + 4, roadWidth);
    if (e) ctx.fillRect(256 - margin - 4, margin, margin + 4, roadWidth);

    if (n) drawNorthSouthMarkings(ctx, 0, margin, isHighway);
    if (s) drawNorthSouthMarkings(ctx, 256 - margin, 256, isHighway);
    if (w) drawWestEastMarkings(ctx, 0, margin, isHighway);
    if (e) drawWestEastMarkings(ctx, 256 - margin, 256, isHighway);

    // Vạch kẻ trắng qua đường (Zebra Crosswalk) sắc nét tại ngã 3 / ngã 4
    if (connCount >= 3) {
      ctx.fillStyle = '#f8fafc';
      for (let pos = margin + 10; pos < 256 - margin - 10; pos += 16) {
        if (n) ctx.fillRect(pos, margin + 3, 8, 16);
        if (s) ctx.fillRect(pos, 256 - margin - 19, 8, 16);
        if (w) ctx.fillRect(margin + 3, pos, 16, 8);
        if (e) ctx.fillRect(256 - margin - 19, pos, 16, 8);
      }
    }
  }

  // Hạt nhựa đường nhẹ trên bề mặt albedo
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 180; i++) {
    const gx = (i * 53) % 256;
    const gy = (i * 97) % 256;
    ctx.fillRect(gx, gy, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  roadTexCache.set(key, tex);
  return tex;
}

function drawNorthSouthMarkings(
  ctx: CanvasRenderingContext2D,
  yStart: number,
  yEnd: number,
  isHighway: boolean
): void {
  ctx.fillStyle = '#eab308';
  ctx.fillRect(124, yStart, 3, yEnd - yStart);
  ctx.fillRect(129, yStart, 3, yEnd - yStart);

  ctx.fillStyle = '#f8fafc';
  const laneOffset = isHighway ? 52 : 46;
  for (let y = yStart + 8; y < yEnd - 12; y += 36) {
    const dashLen = Math.min(18, yEnd - y);
    ctx.fillRect(128 - laneOffset, y, 3, dashLen);
    ctx.fillRect(128 + laneOffset, y, 3, dashLen);
  }
}

function drawWestEastMarkings(
  ctx: CanvasRenderingContext2D,
  xStart: number,
  xEnd: number,
  isHighway: boolean
): void {
  ctx.fillStyle = '#eab308';
  ctx.fillRect(xStart, 124, xEnd - xStart, 3);
  ctx.fillRect(xStart, 129, xEnd - xStart, 3);

  ctx.fillStyle = '#f8fafc';
  const laneOffset = isHighway ? 52 : 46;
  for (let x = xStart + 8; x < xEnd - 12; x += 36) {
    const dashLen = Math.min(18, xEnd - x);
    ctx.fillRect(x, 128 - laneOffset, dashLen, 3);
    ctx.fillRect(x, 128 + laneOffset, dashLen, 3);
  }
}

function getContactShadowMesh(radius: number): THREE.Mesh {
  if (!sharedShadowDiscGeo) {
    sharedShadowDiscGeo = new THREE.CircleGeometry(1, 20);
    sharedShadowDiscGeo.rotateX(-Math.PI / 2);
    sharedShadowDiscGeo.userData.isSharedCachedGeometry = true;
  }
  if (!sharedContactShadowMat) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(8, 12, 18, 0.55)');
    grad.addColorStop(1, 'rgba(8, 12, 18, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    sharedContactShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }
  const m = new THREE.Mesh(sharedShadowDiscGeo, sharedContactShadowMat);
  m.scale.set(radius, 1, radius);
  m.position.y = 0.02;
  return m;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function getMat(
  color: number,
  roughness: number,
  metalness = 0.08,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const key = `${color}_${roughness}_${metalness}_${emissive}_${emissiveIntensity}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      emissiveIntensity,
      bumpMap: getMicroBumpTexture(),
      bumpScale: 0.015,
    });
    m.userData.isSharedCachedMaterial = true;
    matCache.set(key, m);
  }
  return m;
}

let sharedRedRoofMat: THREE.MeshStandardMaterial | null = null;
function getRedTileRoofMat(maxAnisotropy = 4): THREE.MeshStandardMaterial {
  if (sharedRedRoofMat) return sharedRedRoofMat;
  const { map, bumpMap } = getVietnameseRedTileRoofTexture(maxAnisotropy);
  sharedRedRoofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    bumpMap,
    bumpScale: 0.035,
    roughness: 0.52,
    metalness: 0.12,
  });
  sharedRedRoofMat.userData.isSharedCachedMaterial = true;
  return sharedRedRoofMat;
}

let sharedStreetlightBulbMat: THREE.MeshStandardMaterial | null = null;
function getStreetlightBulbMat(): THREE.MeshStandardMaterial {
  if (sharedStreetlightBulbMat) return sharedStreetlightBulbMat;
  sharedStreetlightBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    roughness: 0.15,
    metalness: 0.2,
    emissive: new THREE.Color(0xffbe55),
    emissiveIntensity: 0.2 + currentNightFactor * 2.1,
  });
  sharedStreetlightBulbMat.userData.isSharedCachedMaterial = true;
  streetlightBulbMaterials.add(sharedStreetlightBulbMat);
  return sharedStreetlightBulbMat;
}

const roadMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getRoadSurfaceMat(
  conn: RoadConnections,
  isHighway: boolean,
  maxAnisotropy: number
): THREE.MeshStandardMaterial {
  const hasNS = conn.north || conn.south;
  const hasWE = conn.west || conn.east;
  const fallbackEW = !hasNS && !hasWE && conn.orientation === 'EW';
  const fallbackNS = !hasNS && !hasWE && !fallbackEW;
  const n = conn.north || fallbackNS;
  const s = conn.south || fallbackNS;
  const w = conn.west || fallbackEW;
  const e = conn.east || fallbackEW;
  const key = `roadmat_${isHighway ? 'hw' : 'ur'}_${n ? 1 : 0}${s ? 1 : 0}${
    w ? 1 : 0
  }${e ? 1 : 0}`;
  let m = roadMatCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getConnectedRoadTexture(conn, isHighway, maxAnisotropy),
      bumpMap: getAsphaltBumpTexture(maxAnisotropy),
      bumpScale: 0.028,
      roughness: isHighway ? 0.65 : 0.75,
      metalness: isHighway ? 0.16 : 0.1,
    });
    m.userData.isSharedCachedMaterial = true;
    roadMatCache.set(key, m);
  }
  return m;
}

let sharedVietnamFlagMat: THREE.MeshStandardMaterial | null = null;
function getVietnameseFlagMaterial(maxAnisotropy = 4): THREE.MeshStandardMaterial {
  if (sharedVietnamFlagMat) return sharedVietnamFlagMat;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 86;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#da251d';
  ctx.fillRect(0, 0, 128, 86);

  // Vẽ ngôi sao vàng 5 cánh sắc nét tại tâm cờ Tổ quốc
  const cx = 64;
  const cy = 43;
  const outerR = 23;
  const innerR = 9;
  ctx.fillStyle = '#ffff00';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  sharedVietnamFlagMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    roughness: 0.52,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  sharedVietnamFlagMat.userData.isSharedCachedMaterial = true;
  return sharedVietnamFlagMat;
}

function addFlagBoulevardDecor(
  group: THREE.Group,
  roadConn: RoadConnections,
  s: number,
  maxAnisotropy: number
): void {
  const poleMat = getMat(0xe2e8f0, 0.25, 0.85);
  const finialMat = getMat(0xfacc15, 0.2, 0.85);
  const flagMat = getVietnameseFlagMaterial(maxAnisotropy);
  const medianMat = getMat(0xcbd5e1, 0.72, 0.12);
  const shrubMat = getMat(0x15803d, 0.78, 0.04);
  const flowerGoldMat = getMat(0xf59e0b, 0.65, 0.05);
  const flowerCoralMat = getMat(0xf43f5e, 0.65, 0.05);

  const poleGeo = getCachedGeometry('gv12_flagpole', () =>
    new THREE.CylinderGeometry(0.022 * s, 0.028 * s, 1.38 * s, 8)
  );
  const finialGeo = getCachedGeometry('gv12_flag_finial', () =>
    new THREE.SphereGeometry(0.036 * s, 8, 8)
  );
  const flagGeo = getCachedGeometry('gv12_flag_cloth', () =>
    new THREE.PlaneGeometry(0.46 * s, 0.3 * s)
  );

  const spawnFlagpole = (
    px: number,
    pz: number,
    flagYaw: number
  ) => {
    const holder = new THREE.Group();
    holder.position.set(px, 0.1 * s, pz);
    // Trụ cờ inox đứng thẳng 90 độ vuông góc mặt vỉa hè (không nghiêng)
    holder.rotation.set(0, 0, 0);

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 0.69 * s;
    holder.add(pole);

    const finial = new THREE.Mesh(finialGeo, finialMat);
    finial.position.y = 1.4 * s;
    holder.add(finial);

    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(
      Math.cos(flagYaw) * 0.23 * s,
      1.2 * s,
      -Math.sin(flagYaw) * 0.23 * s
    );
    flag.rotation.y = flagYaw;
    holder.add(flag);

    group.add(holder);
  };

  const connCount =
    (roadConn.north ? 1 : 0) +
    (roadConn.south ? 1 : 0) +
    (roadConn.west ? 1 : 0) +
    (roadConn.east ? 1 : 0);
  const hasNS = roadConn.north || roadConn.south;
  const hasWE = roadConn.west || roadConn.east;
  const fallbackEW = connCount === 0 && roadConn.orientation === 'EW';
  const isStraightNS =
    (roadConn.north && roadConn.south && !hasWE) ||
    (connCount === 1 && hasNS) ||
    (connCount === 0 && !fallbackEW);
  const isStraightWE =
    (roadConn.west && roadConn.east && !hasNS) ||
    (connCount === 1 && hasWE) ||
    fallbackEW;
  const isCornerOrJunction = !isStraightNS && !isStraightWE;

  // Cắm trụ cờ inox đứng thẳng 90 độ dọc 2 bên vỉa hè (không chắn giao lộ)
  if (isStraightNS) {
    for (const zOff of [-0.72 * s, 0.72 * s]) {
      spawnFlagpole(-1.44 * s, zOff, 0);
      spawnFlagpole(1.44 * s, zOff, Math.PI);
    }
  } else if (isStraightWE) {
    for (const xOff of [-0.72 * s, 0.72 * s]) {
      spawnFlagpole(xOff, -1.44 * s, -Math.PI / 2);
      spawnFlagpole(xOff, 1.44 * s, Math.PI / 2);
    }
  } else {
    // Góc cua / Ngã ba / Ngã tư: đặt trụ cờ đứng thẳng tại 2 góc vỉa hè ngoài làn xe
    spawnFlagpole(-1.42 * s, -1.42 * s, 0);
    spawnFlagpole(1.42 * s, 1.42 * s, Math.PI);
  }

  // Dải phân cách bê tông hẹp giữa đường + bụi cây #15803d + viền hoa thấp (CHỈ trên đoạn thẳng, KHÔNG vẽ tại ngã tư/góc cua)
  if (!isCornerOrJunction) {
    const medianGeo = getCachedGeometry(
      isStraightNS ? 'gv12_median_ns' : 'gv12_median_we',
      () =>
        isStraightNS
          ? new THREE.BoxGeometry(0.18 * s, 0.1 * s, TILE_WORLD_SIZE * 0.94)
          : new THREE.BoxGeometry(TILE_WORLD_SIZE * 0.94, 0.1 * s, 0.18 * s)
    );
    const median = new THREE.Mesh(medianGeo, medianMat);
    median.position.set(0, 0.15 * s, 0);
    median.receiveShadow = true;
    group.add(median);

    const shrubGeo = getCachedGeometry('gv12_shrub', () =>
      new THREE.BoxGeometry(0.14 * s, 0.14 * s, 0.24 * s)
    );
    const flowerGeo = getCachedGeometry('gv12_flower', () =>
      new THREE.BoxGeometry(0.12 * s, 0.06 * s, 0.18 * s)
    );
    for (const offset of [-1.05 * s, 0, 1.05 * s]) {
      const shrub = new THREE.Mesh(shrubGeo, shrubMat);
      if (isStraightNS) {
        shrub.position.set(0, 0.25 * s, offset);
      } else {
        shrub.rotation.y = Math.PI / 2;
        shrub.position.set(offset, 0.25 * s, 0);
      }
      group.add(shrub);
    }
    for (const fOff of [-0.52 * s, 0.52 * s]) {
      const flower = new THREE.Mesh(
        flowerGeo,
        fOff < 0 ? flowerGoldMat : flowerCoralMat
      );
      if (isStraightNS) {
        flower.position.set(0, 0.22 * s, fOff);
      } else {
        flower.rotation.y = Math.PI / 2;
        flower.position.set(fOff, 0.22 * s, 0);
      }
      group.add(flower);
    }
  }
}

/**
 * Geometry Cache theo kích thước & hàm giải phóng bộ nhớ `disposeGroupGeometries`
 * ngăn chặn rò rỉ bộ nhớ GPU khi thêm/xóa công trình, xe cộ và ghost preview.
 */
const geoCache = new Map<string, THREE.BufferGeometry>();

export function getCachedGeometry<T extends THREE.BufferGeometry>(
  key: string,
  factory: () => T
): T {
  let g = geoCache.get(key) as T | undefined;
  if (!g) {
    g = factory();
    g.userData.isSharedCachedGeometry = true;
    geoCache.set(key, g);
  }
  return g;
}

export function disposeGroupGeometries(
  group: THREE.Object3D | null | undefined
): void {
  if (!group) return;
  group.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      if (mesh.geometry && !mesh.geometry.userData?.isSharedCachedGeometry) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        for (const m of mats) {
          if (
            m &&
            !m.userData?.isSharedCachedMaterial &&
            m !== sharedContactShadowMat
          ) {
            m.dispose();
          }
        }
      }
    }
  });
}

export const disposeGroupResources = disposeGroupGeometries;

/**
 * Thêm cột đèn đường dọc theo road_urban, road_ring, road_highway và lưu vị trí bóng đèn
 * để Streetlight PointLight Pool (tối đa 6 đèn gần camera) tự động chiếu sáng ban đêm.
 */
function addRoadStreetlightPost(
  group: THREE.Group,
  x: number,
  yBase: number,
  z: number,
  s: number,
  armDirX = -1
): void {
  const poleH = 1.45 * s;
  const poleGeo = getCachedGeometry('streetlight_pole', () =>
    new THREE.CylinderGeometry(0.035 * s, 0.05 * s, poleH, 8)
  );
  const pole = new THREE.Mesh(poleGeo, getMat(0x64748b, 0.35, 0.75));
  pole.position.set(x, yBase + poleH / 2, z);
  group.add(pole);

  const armGeo = getCachedGeometry('streetlight_arm', () =>
    new THREE.BoxGeometry(0.36 * s, 0.04 * s, 0.05 * s)
  );
  const arm = new THREE.Mesh(armGeo, getMat(0x64748b, 0.35, 0.75));
  arm.position.set(x + armDirX * 0.16 * s, yBase + poleH, z);
  group.add(arm);

  const bulbGeo = getCachedGeometry('streetlight_bulb', () =>
    new THREE.SphereGeometry(0.08 * s, 8, 8)
  );
  const bulb = new THREE.Mesh(bulbGeo, getStreetlightBulbMat());
  const bulbX = x + armDirX * 0.3 * s;
  const bulbY = yBase + poleH - 0.03 * s;
  bulb.position.set(bulbX, bulbY, z);
  group.add(bulb);

  if (!group.userData.streetlightLocalPositions) {
    group.userData.streetlightLocalPositions = [];
  }
  group.userData.streetlightLocalPositions.push({
    x: bulbX,
    y: bulbY,
    z,
  });
}

/**
 * Cây xanh tán tròn nhiều tầng (Multi-layered Rounded Canopy Tree) sử dụng shared cached geometries
 */
function addRoundedCanopyTree(
  group: THREE.Group,
  tx: number,
  tz: number,
  s: number,
  tScale: number,
  colorVariant = 0
): void {
  const trunkH = 0.62 * s * tScale;
  const trunkGeo = getCachedGeometry('tree_trunk_cyl', () =>
    new THREE.CylinderGeometry(0.08 * s, 0.13 * s, 0.62 * s, 8)
  );
  const trunk = new THREE.Mesh(trunkGeo, getMat(0x5c4033, 0.88, 0.04));
  trunk.scale.set(tScale, tScale, tScale);
  trunk.position.set(tx, trunkH / 2, tz);
  trunk.castShadow = true;
  group.add(trunk);

  const mainFoliageGeo = getCachedGeometry('tree_canopy_main', () =>
    new THREE.DodecahedronGeometry(0.56 * s, 1)
  );
  const subFoliageGeo = getCachedGeometry('tree_canopy_sub', () =>
    new THREE.DodecahedronGeometry(0.4 * s, 1)
  );
  const topFoliageGeo = getCachedGeometry('tree_canopy_top', () =>
    new THREE.DodecahedronGeometry(0.34 * s, 1)
  );

  const baseHue =
    colorVariant % 3 === 0
      ? 0x15803d
      : colorVariant % 3 === 1
      ? 0x16a34a
      : 0x166534;
  const midHue = colorVariant % 2 === 0 ? 0x22c55e : 0x16a34a;
  const topHue = 0x4ade80;

  // Tầng 1: Tán chính tròn rộng
  const lowerCanopy = new THREE.Mesh(
    mainFoliageGeo,
    getMat(baseHue, 0.78, 0.05)
  );
  lowerCanopy.scale.set(1.15 * tScale, 0.82 * tScale, 1.15 * tScale);
  lowerCanopy.position.set(tx, trunkH + 0.25 * s * tScale, tz);
  lowerCanopy.castShadow = true;
  lowerCanopy.receiveShadow = true;
  group.add(lowerCanopy);

  // Tầng 2: Tán phụ lệch trái & phải tạo độ phồng tự nhiên
  const leftCluster = new THREE.Mesh(subFoliageGeo, getMat(midHue, 0.75, 0.05));
  leftCluster.scale.set(tScale, 0.88 * tScale, tScale);
  leftCluster.position.set(
    tx - 0.24 * s * tScale,
    trunkH + 0.45 * s * tScale,
    tz + 0.14 * s * tScale
  );
  leftCluster.castShadow = true;
  group.add(leftCluster);

  const rightCluster = new THREE.Mesh(
    subFoliageGeo,
    getMat(midHue, 0.75, 0.05)
  );
  rightCluster.scale.set(0.92 * tScale, 0.85 * tScale, 0.92 * tScale);
  rightCluster.position.set(
    tx + 0.25 * s * tScale,
    trunkH + 0.42 * s * tScale,
    tz - 0.16 * s * tScale
  );
  rightCluster.castShadow = true;
  group.add(rightCluster);

  // Tầng 3: Chóp tán tròn trên cùng
  const topCanopy = new THREE.Mesh(topFoliageGeo, getMat(topHue, 0.72, 0.06));
  topCanopy.scale.set(tScale, 0.9 * tScale, tScale);
  topCanopy.position.set(tx, trunkH + 0.72 * s * tScale, tz);
  topCanopy.castShadow = true;
  group.add(topCanopy);
}

export interface BridgeNeighborContext {
  isBridgeTile: boolean;
  northBridge: boolean;
  southBridge: boolean;
  westBridge: boolean;
  eastBridge: boolean;
  northBridgeDeckY: number;
  southBridgeDeckY: number;
  westBridgeDeckY: number;
  eastBridgeDeckY: number;
  tileSurfaceWorldY: number;
  // MP05.0: Ô đường mặt đất tiếp giáp trực tiếp với cao tốc trên cao.
  northHighway?: boolean;
  southHighway?: boolean;
  westHighway?: boolean;
  eastHighway?: boolean;
}

/**
 * Tạo một thanh dây văng thép mảnh nối từ điểm neo trên đỉnh tháp xuống thành cầu.
 */
function addStayCableSegment(
  group: THREE.Group,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  radius: number,
  mat: THREE.Material
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.05) return;

  const cable = new THREE.Mesh(
    getCachedGeometry('bridge_stay_cable_unit', () =>
      new THREE.CylinderGeometry(1, 1, 1, 6)
    ),
    mat
  );
  cable.scale.set(radius, len, radius);
  cable.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  group.add(cable);
}

/**
 * Dựng khung Cầu Treo Dây Văng (Cable-Stayed Bridge) bắc qua sông cho road_urban / road_ring / road_highway.
 * - Cao độ mặt cầu: y = 1.35 (đáy dầm ở y = 1.15, đảm bảo tĩnh không thông thuyền hoàn toàn bên dưới).
 * - 2 trụ mố bê tông sát 2 mép ngoài luồng sông (chừa khoảng trống chính giữa cho tàu thuyền chạy qua).
 * - 2 tháp chữ A/H cao ~3.2 đơn vị vật liệu sáng 0xe2e8f0, hệ dây văng thép 0xcbd5e1, lan can & đèn đường vàng ấm.
 */
function buildCableStayedRiverBridge(
  group: THREE.Group,
  roadConn: RoadConnections,
  bridgeCtx: BridgeNeighborContext,
  isHighwayOrRing: boolean,
  maxAnisotropy: number,
  s: number
): void {
  const deckTopY = 1.35;
  const deckThickness = 0.2;
  const deckCenterY = deckTopY - deckThickness * 0.5; // 1.25 -> đáy dầm ở y = 1.15
  const halfTile = TILE_WORLD_SIZE * 0.5; // 1.60

  const hasNS =
    roadConn.north ||
    roadConn.south ||
    bridgeCtx.northBridge ||
    bridgeCtx.southBridge;
  const hasWE =
    roadConn.west ||
    roadConn.east ||
    bridgeCtx.westBridge ||
    bridgeCtx.eastBridge;
  const isEW =
    (hasWE && !hasNS) || (!hasNS && !hasWE && roadConn.orientation === 'EW');

  const concretePierMat = getMat(0x94a3b8, 0.72, 0.14);
  const towerLightMat = getMat(0xe2e8f0, 0.38, 0.28);
  const cableSteelMat = getMat(0xcbd5e1, 0.28, 0.78);
  const guardrailMat = getMat(0xe2e8f0, 0.45, 0.32);
  const darkTrimMat = getMat(0x475569, 0.55, 0.42);
  const beaconMat = getMat(0xef4444, 0.25, 0.3, 0xef4444, 0.9);

  // 1. Mặt cầu nhựa (deck top = 1.35, bottom = 1.15)
  const deckMat = getRoadSurfaceMat(roadConn, isHighwayOrRing, maxAnisotropy);
  const deck = new THREE.Mesh(
    getCachedGeometry('bridge_cable_deck', () =>
      new THREE.BoxGeometry(TILE_WORLD_SIZE, deckThickness, TILE_WORLD_SIZE)
    ),
    deckMat
  );
  deck.position.set(0, deckCenterY, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // Dầm hộp bê tông sát mép dưới mặt cầu (đáy tại y = 1.15)
  const girder = new THREE.Mesh(
    getCachedGeometry('bridge_cable_girder', () =>
      new THREE.BoxGeometry(
        TILE_WORLD_SIZE * 0.96,
        0.1,
        TILE_WORLD_SIZE * 0.96
      )
    ),
    concretePierMat
  );
  girder.position.set(0, deckTopY - deckThickness + 0.05, 0);
  group.add(girder);

  // Nhóm nội bộ theo trục dọc mặt cầu (mặc định cầu chạy Bắc-Nam dọc trục Z; nếu cầu chạy Đông-Tây thì xoay Y = PI/2)
  const spanGroup = new THREE.Group();
  if (isEW) {
    spanGroup.rotation.y = Math.PI / 2;
  }
  group.add(spanGroup);

  const deckEdgeX = halfTile - 0.12; // ±1.48 (hai mép thành cầu trái/phải)
  const pierOuterZ = halfTile - 0.18; // ±1.42 (hai mép ngoài luồng sông, để trống hoàn toàn phần giữa cho tàu thuyền)
  const pierHeight = 1.68; // từ y = -0.48 (đáy sông) lên y = 1.20 (gầm dầm cầu)
  const pierCenterY = -0.48 + pierHeight * 0.5;

  const pierGeo = getCachedGeometry('bridge_outer_pier', () =>
    new THREE.BoxGeometry(0.32, pierHeight, 0.28)
  );
  const pierCapGeo = getCachedGeometry('bridge_outer_pier_cap', () =>
    new THREE.BoxGeometry(0.42, 0.14, 0.36)
  );

  // 2. Hai cặp trụ mố bê tông đặt sát 2 mép ngoài luồng sông (chừa khoảng trống chính giữa cho tàu thuyền)
  const zEnds: number[] = [-pierOuterZ, pierOuterZ];
  for (const pz of zEnds) {
    for (const sx of [-1, 1]) {
      const pier = new THREE.Mesh(pierGeo, concretePierMat);
      pier.position.set(sx * (deckEdgeX - 0.06), pierCenterY, pz);
      pier.castShadow = true;
      pier.receiveShadow = true;
      spanGroup.add(pier);

      const cap = new THREE.Mesh(pierCapGeo, darkTrimMat);
      cap.position.set(sx * (deckEdgeX - 0.06), 1.13, pz);
      spanGroup.add(cap);
    }
  }

  // 3. Lan can bảo vệ dọc 2 bên thành cầu (trục Z)
  const railBarGeo = getCachedGeometry('bridge_rail_bar', () =>
    new THREE.BoxGeometry(0.08, 0.18, TILE_WORLD_SIZE)
  );
  const railTopGeo = getCachedGeometry('bridge_rail_top', () =>
    new THREE.BoxGeometry(0.11, 0.06, TILE_WORLD_SIZE)
  );
  for (const sx of [-1, 1]) {
    const railBar = new THREE.Mesh(railBarGeo, guardrailMat);
    railBar.position.set(sx * deckEdgeX, deckTopY + 0.11, 0);
    spanGroup.add(railBar);

    const railTop = new THREE.Mesh(railTopGeo, darkTrimMat);
    railTop.position.set(sx * deckEdgeX, deckTopY + 0.23, 0);
    spanGroup.add(railTop);
  }

  // 4. Hai trụ tháp cầu dây văng chữ A/H cao ~3.2 đơn vị trên mặt cầu (đặt tại 2 mép trụ mố z = ±1.35)
  const towerHeight = 3.2;
  const towerTopY = deckTopY + towerHeight; // 4.55
  const towerZPositions = [-pierOuterZ + 0.06, pierOuterZ - 0.06];

  for (let tIdx = 0; tIdx < towerZPositions.length; tIdx++) {
    const tz = towerZPositions[tIdx];
    const baseHalfX = deckEdgeX - 0.04; // 1.44
    const topHalfX = deckEdgeX - 0.34; // 1.14 (hơi nghiêng chữ A thanh thoát)

    for (const sx of [-1, 1]) {
      addStayCableSegment(
        spanGroup,
        sx * baseHalfX,
        deckTopY - 0.06,
        tz,
        sx * topHalfX,
        towerTopY,
        tz,
        0.1,
        towerLightMat
      );

      // Chóp đèn báo hàng không màu đỏ trên đỉnh mỗi cột tháp
      const beacon = new THREE.Mesh(
        getCachedGeometry('bridge_tower_beacon', () =>
          new THREE.SphereGeometry(0.06, 8, 8)
        ),
        beaconMat
      );
      beacon.position.set(sx * topHalfX, towerTopY + 0.07, tz);
      spanGroup.add(beacon);
    }

    // 2 thanh giằng ngang tạo dáng chữ H/A hiện đại phía trên mặt cầu
    const lowerBeamWidth = (baseHalfX + topHalfX) * 0.92;
    const lowerBeam = new THREE.Mesh(
      getCachedGeometry('bridge_tower_beam_low', () =>
        new THREE.BoxGeometry(1, 0.16, 0.18)
      ),
      towerLightMat
    );
    lowerBeam.scale.set(lowerBeamWidth, 1, 1);
    lowerBeam.position.set(0, deckTopY + 1.85, tz);
    spanGroup.add(lowerBeam);

    const upperBeamWidth = topHalfX * 2.02;
    const upperBeam = new THREE.Mesh(
      getCachedGeometry('bridge_tower_beam_high', () =>
        new THREE.BoxGeometry(1, 0.18, 0.2)
      ),
      towerLightMat
    );
    upperBeam.scale.set(upperBeamWidth, 1, 1);
    upperBeam.position.set(0, towerTopY - 0.28, tz);
    spanGroup.add(upperBeam);

    // 5. Hệ thống dây văng thép mảnh (0xcbd5e1) tỏa hình rẻ quạt từ đỉnh tháp xuống hai bên thành cầu
    const inwardSign = tz < 0 ? 1 : -1;
    const cableAnchors = [
      { ty: towerTopY - 0.18, dz: inwardSign * 1.15 },
      { ty: towerTopY - 0.56, dz: inwardSign * 0.78 },
      { ty: towerTopY - 0.94, dz: inwardSign * 0.42 },
    ];
    for (const sx of [-1, 1]) {
      for (const anchor of cableAnchors) {
        const ratio = (anchor.ty - deckTopY) / towerHeight;
        const anchorX = sx * (baseHalfX + (topHalfX - baseHalfX) * ratio);
        const deckTargetZ = tz + anchor.dz;
        addStayCableSegment(
          spanGroup,
          anchorX,
          anchor.ty,
          tz,
          sx * (deckEdgeX - 0.04),
          deckTopY + 0.12,
          deckTargetZ,
          0.022,
          cableSteelMat
        );
      }
    }
  }

  // 6. Đèn đường vàng ấm dọc 2 bên cầu (tự động phát sáng ban đêm)
  const lampSideOffset = isEW ? 0 : deckEdgeX - 0.14;
  const lampZOffset = isEW ? deckEdgeX - 0.14 : 0;
  addRoadStreetlightPost(
    group,
    lampSideOffset,
    deckTopY,
    lampZOffset,
    s,
    -1
  );
  addRoadStreetlightPost(
    group,
    -lampSideOffset,
    deckTopY,
    -lampZOffset,
    s,
    1
  );
}

/**
 * Dựng cầu bê tông dân sinh trên sông cho `road_alley` (cao độ y = 0.95, kèm lan can và trụ mép).
 */
function buildAlleyCivicRiverBridge(
  group: THREE.Group,
  roadConn: RoadConnections,
  bridgeCtx: BridgeNeighborContext,
  s: number
): void {
  const deckTopY = 0.95;
  const deckThickness = 0.15;
  const deckCenterY = deckTopY - deckThickness * 0.5; // 0.875 -> đáy cầu ở 0.80
  const halfTile = TILE_WORLD_SIZE * 0.5;
  const deckWidth = 1.95 * s;

  const hasNS =
    roadConn.north ||
    roadConn.south ||
    bridgeCtx.northBridge ||
    bridgeCtx.southBridge;
  const hasWE =
    roadConn.west ||
    roadConn.east ||
    bridgeCtx.westBridge ||
    bridgeCtx.eastBridge;
  const isEW =
    (hasWE && !hasNS) || (!hasNS && !hasWE && roadConn.orientation === 'EW');

  const concreteDeckMat = getMat(0xcbd5e1, 0.78, 0.08);
  const concretePierMat = getMat(0x94a3b8, 0.8, 0.1);
  const railMat = getMat(0xe2e8f0, 0.55, 0.2);

  const spanGroup = new THREE.Group();
  if (isEW) {
    spanGroup.rotation.y = Math.PI / 2;
  }
  group.add(spanGroup);

  const deck = new THREE.Mesh(
    getCachedGeometry('bridge_alley_deck', () =>
      new THREE.BoxGeometry(deckWidth, deckThickness, TILE_WORLD_SIZE)
    ),
    concreteDeckMat
  );
  deck.position.set(0, deckCenterY, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  spanGroup.add(deck);

  // Lan can bê tông hai bên mép cầu dân sinh
  const railHalfX = deckWidth * 0.5 - 0.06;
  const railGeo = getCachedGeometry('bridge_alley_rail', () =>
    new THREE.BoxGeometry(0.09, 0.2, TILE_WORLD_SIZE)
  );
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(sx * railHalfX, deckTopY + 0.1, 0);
    spanGroup.add(rail);
  }

  // Trụ bê tông đặt sát 2 mép ngoài luồng sông (chừa khoảng trống chính giữa cho tàu thuyền)
  const pierHeight = 1.3;
  const pierGeo = getCachedGeometry('bridge_alley_pier', () =>
    new THREE.BoxGeometry(0.24, pierHeight, 0.24)
  );
  const pierOuterZ = halfTile - 0.2;
  for (const pz of [-pierOuterZ, pierOuterZ]) {
    for (const sx of [-1, 1]) {
      const pier = new THREE.Mesh(pierGeo, concretePierMat);
      pier.position.set(sx * (railHalfX - 0.08), -0.45 + pierHeight * 0.5, pz);
      pier.castShadow = true;
      spanGroup.add(pier);
    }
  }
}

/**
 * Chuyển các hướng kết nối đường từ hệ trục THẾ GIỚI sang hệ trục LOCAL của nhóm dốc
 * (nhóm dốc xoay `rotation.y = rotY` và trục +Z local luôn hướng về phía cầu).
 * Nhờ đó vạch kẻ làn của texture luôn chạy DỌC theo dốc và nối liền mạch với mặt cầu.
 */
function rotateRoadConnIntoRampSpace(
  conn: RoadConnections,
  rotY: number
): RoadConnections {
  if (Math.abs(rotY) < 1e-6) return conn;
  if (Math.abs(Math.abs(rotY) - Math.PI) < 1e-6) {
    // rotY = PI: +Z local => -Z world (cầu ở phía Bắc) → đảo cả 2 trục.
    return {
      ...conn,
      north: conn.south,
      south: conn.north,
      west: conn.east,
      east: conn.west,
    };
  }
  if (rotY > 0) {
    // rotY = +PI/2: +Z local => +X world (cầu ở phía Đông).
    return {
      ...conn,
      north: conn.east,
      south: conn.west,
      west: conn.south,
      east: conn.north,
    };
  }
  // rotY = -PI/2: +Z local => -X world (cầu ở phía Tây).
  return {
    ...conn,
    north: conn.west,
    south: conn.east,
    west: conn.north,
    east: conn.south,
  };
}

/**
 * Dựng đoạn đường dẫn dốc nghiêng (Approach Ramp) trên ô đường ven bờ (elevation >= 0)
 * nối mượt từ cao độ mặt đường trên bờ (y = 0.05) lên mặt cầu trên sông (y = 1.35 hoặc 0.95).
 */
function buildShoreBridgeApproachRamp(
  group: THREE.Group,
  type: TileType,
  roadConn: RoadConnections,
  bridgeCtx: BridgeNeighborContext,
  maxAnisotropy: number,
  s: number
): boolean {
  const directions: {
    active: boolean;
    dx: number;
    dz: number;
    targetWorldY: number;
    rotY: number;
  }[] = [
    {
      active: bridgeCtx.southBridge,
      dx: 0,
      dz: 1,
      targetWorldY: bridgeCtx.southBridgeDeckY,
      rotY: 0, // +Z là phía cầu
    },
    {
      active: bridgeCtx.northBridge,
      dx: 0,
      dz: -1,
      targetWorldY: bridgeCtx.northBridgeDeckY,
      rotY: Math.PI, // -Z là phía cầu
    },
    {
      active: bridgeCtx.eastBridge,
      dx: 1,
      dz: 0,
      targetWorldY: bridgeCtx.eastBridgeDeckY,
      rotY: Math.PI / 2, // +X là phía cầu
    },
    {
      active: bridgeCtx.westBridge,
      dx: -1,
      dz: 0,
      targetWorldY: bridgeCtx.westBridgeDeckY,
      rotY: -Math.PI / 2, // -X là phía cầu
    },
  ];

  const activeDirs = directions.filter((d) => d.active);
  if (activeDirs.length === 0) return false;

  const isAlley = type === 'road_alley';
  const localBaseY = type === 'road_highway' ? 0.78 : 0.05;
  const concreteWallMat = getMat(0x94a3b8, 0.78, 0.12);
  const railMat = getMat(0xe2e8f0, 0.48, 0.25);

  const rampWidth = isAlley ? 1.95 * s : TILE_WORLD_SIZE;
  const deckThick = isAlley ? 0.14 : 0.18;
  // Phần dư 0.04 được chôn vào mặt đường bộ phía chân dốc để mối nối không bao giờ hở khe.
  const rampExtraLength = 0.04;
  const halfSpan = TILE_WORLD_SIZE * 0.5;

  for (const dir of activeDirs) {
    const localTopY = Math.max(
      localBaseY + 0.1,
      dir.targetWorldY - bridgeCtx.tileSurfaceWorldY
    );
    const deltaY = localTopY - localBaseY;
    // Chiều dài THỰC của mặt dốc (cạnh huyền) + 0.04, không dùng chiều dài chiếu ngang.
    const rampLength = Math.hypot(TILE_WORLD_SIZE, deltaY) + rampExtraLength;
    const slopeAngle = Math.atan2(deltaY, TILE_WORLD_SIZE);
    const sinA = Math.sin(slopeAngle);
    const cosA = Math.cos(slopeAngle);
    const tanA = Math.tan(slopeAngle);
    const midY = (localBaseY + localTopY) * 0.5;

    const rampGroup = new THREE.Group();
    rampGroup.rotation.y = dir.rotY;
    group.add(rampGroup);

    // Vạch kẻ làn phải xoay theo hệ trục LOCAL của dốc thì mới chạy dọc theo dốc
    // và nối liền mạch với mặt cầu (nếu dùng roadConn gốc, dốc Đông/Tây sẽ bị vạch ngang).
    const localRoadConn = rotateRoadConnIntoRampSpace(roadConn, dir.rotY);
    const rampMat = isAlley
      ? getMat(0xcbd5e1, 0.8, 0.08)
      : getRoadSurfaceMat(localRoadConn, type !== 'road_urban', maxAnisotropy);

    // Pháp tuyến hướng lên của mặt dốc sau khi xoay `rotation.x = -slopeAngle`.
    const normalY = cosA;
    const normalZ = -sinA;

    // Tâm MẶT TRÊN của dốc: đúng trung điểm 2 mép
    // (mép chân z = -D/2 -> y = localBaseY, mép đầu z = +D/2 -> y = localTopY),
    // sau đó lùi xuống chân dốc rampExtraLength/2 để phần dư nằm lọt trong mặt đường bộ.
    const topCenterY = midY - rampExtraLength * 0.5 * sinA;
    const topCenterZ = -rampExtraLength * 0.5 * cosA;

    const rampDeck = new THREE.Mesh(
      new THREE.BoxGeometry(rampWidth, deckThick, rampLength),
      rampMat
    );
    // Trừ nửa bề dày theo PHÁP TUYẾN (không phải theo trục Y) → mặt trên đi qua đúng 2 mép dốc:
    // mép trên chạm khít mặt cầu (y = 1.35 / 0.95), mép dưới chạm phẳng mặt đường bộ (y = 0.05).
    rampDeck.position.set(
      0,
      topCenterY - deckThick * 0.5 * normalY,
      topCenterZ - deckThick * 0.5 * normalZ
    );
    rampDeck.rotation.x = -slopeAngle;
    rampDeck.castShadow = true;
    rampDeck.receiveShadow = true;
    rampGroup.add(rampDeck);

    // Bệ nêm bê tông đỡ dưới dốc: tiết diện kín trong mặt phẳng (z, y) rồi đùn theo trục X.
    // Mặt trên bám sát đáy dốc, chân nêm mở xuống y = 0 → hai bên hông khép kín, không lòi góc thừa.
    const underBridgeY = localTopY - deckThick / cosA; // đáy dốc phía cầu
    const underShoreY = localBaseY - deckThick / cosA; // đáy dốc phía bờ
    const wedgeInset = 0.06; // hẹp hơn mặt dốc để không tranh chấp mặt phẳng với hông dốc
    const wedgeWidth = Math.max(0.3, rampWidth - wedgeInset * 2);
    const wedgeTopOffset = 0.008; // ăn nhẹ vào đáy dốc, tránh hở khe & z-fighting

    const wedgeProfile: { z: number; y: number }[] = [];
    if (underShoreY <= 0.0001) {
      // Đáy dốc cắt mặt đất trước khi tới mép ô → tiết diện tam giác.
      const shoreFootZ = Math.min(
        halfSpan - 0.02,
        -halfSpan - underShoreY / Math.max(1e-4, tanA)
      );
      wedgeProfile.push(
        { z: shoreFootZ, y: 0 },
        { z: halfSpan, y: 0 },
        { z: halfSpan, y: underBridgeY + wedgeTopOffset }
      );
    } else {
      // Đáy dốc còn cao hơn mặt đất tại mép ô → tiết diện hình thang khép kín.
      wedgeProfile.push(
        { z: -halfSpan, y: 0 },
        { z: halfSpan, y: 0 },
        { z: halfSpan, y: underBridgeY + wedgeTopOffset },
        { z: -halfSpan, y: underShoreY + wedgeTopOffset }
      );
    }

    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(wedgeProfile[0].z, wedgeProfile[0].y);
    for (let i = 1; i < wedgeProfile.length; i++) {
      wedgeShape.lineTo(wedgeProfile[i].z, wedgeProfile[i].y);
    }
    wedgeShape.closePath();

    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, {
      depth: wedgeWidth,
      bevelEnabled: false,
      steps: 1,
      curveSegments: 1,
    });
    const wedge = new THREE.Mesh(wedgeGeo, concreteWallMat);
    // Tiết diện dựng trong mặt phẳng (z, y) nên xoay -90° quanh Y để đùn dọc trục X,
    // rồi dịch nửa bề rộng để nêm nằm cân giữa tim dốc.
    wedge.rotation.y = -Math.PI / 2;
    wedge.position.x = wedgeWidth * 0.5;
    wedge.receiveShadow = true;
    rampGroup.add(wedge);

    // Lan can nghiêng hai bên thành đường dẫn cầu, đáy lan can nằm đúng trên mặt dốc.
    const railHalfX = rampWidth * 0.5 - 0.08;
    const railHeight = 0.18;
    const railLength = Math.hypot(TILE_WORLD_SIZE, deltaY);
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, railHeight, railLength),
        railMat
      );
      rail.position.set(
        sx * railHalfX,
        midY + railHeight * 0.5 * normalY,
        railHeight * 0.5 * normalZ
      );
      rail.rotation.x = -slopeAngle;
      rampGroup.add(rail);
    }
  }

  return true;
}

/**
 * MP05.0: Dốc chuyển tiếp từ đường mặt đất lên mặt cầu cao tốc (road_highway)
 * tại các ô giao cắt, kèm biển báo lối vào cao tốc 3D đặt gọn bên đầu dốc.
 * Nêm bê tông bên dưới khép kín hoàn toàn khoảng hở giữa mặt đất và mặt cầu.
 */
function buildHighwayTransitionRamp(
  group: THREE.Group,
  type: TileType,
  roadConn: RoadConnections,
  bridgeCtx: BridgeNeighborContext,
  maxAnisotropy: number,
  s: number
): boolean {
  const directions: {
    active: boolean;
    rotY: number;
  }[] = [
    { active: Boolean(bridgeCtx.southHighway), rotY: 0 },
    { active: Boolean(bridgeCtx.northHighway), rotY: Math.PI },
    { active: Boolean(bridgeCtx.eastHighway), rotY: Math.PI / 2 },
    { active: Boolean(bridgeCtx.westHighway), rotY: -Math.PI / 2 },
  ];

  const activeDirs = directions.filter((d) => d.active);
  if (activeDirs.length === 0) return false;

  const isAlley = type === 'road_alley';
  const localBaseY = isAlley ? 0.08 : type === 'road_ring' ? 0.14 : 0.08;
  // Mặt trên sàn cao tốc: tâm 0.9*s + nửa bề dày 0.1*s = 1.0*s
  const localTopY = 1.0 * s;
  const concreteWallMat = getMat(0x94a3b8, 0.78, 0.12);
  const railMat = getMat(0xe2e8f0, 0.48, 0.25);
  const signGreenMat = getMat(0x15803d, 0.5, 0.18, 0x16a34a, 0.28);
  const signWhiteMat = getMat(0xf8fafc, 0.45, 0.1);
  const signPoleMat = getMat(0x64748b, 0.45, 0.55);

  const rampWidth = isAlley ? 1.95 * s : TILE_WORLD_SIZE;
  const deckThick = isAlley ? 0.14 : 0.18;
  const rampExtraLength = 0.04;
  const halfSpan = TILE_WORLD_SIZE * 0.5;

  for (const dir of activeDirs) {
    const deltaY = localTopY - localBaseY;
    const rampLength = Math.hypot(TILE_WORLD_SIZE, deltaY) + rampExtraLength;
    const slopeAngle = Math.atan2(deltaY, TILE_WORLD_SIZE);
    const sinA = Math.sin(slopeAngle);
    const cosA = Math.cos(slopeAngle);
    const midY = (localBaseY + localTopY) * 0.5;

    const rampGroup = new THREE.Group();
    rampGroup.rotation.y = dir.rotY;
    group.add(rampGroup);

    const localRoadConn = rotateRoadConnIntoRampSpace(roadConn, dir.rotY);
    const rampMat = isAlley
      ? getMat(0xcbd5e1, 0.8, 0.08)
      : getRoadSurfaceMat(localRoadConn, type !== 'road_urban', maxAnisotropy);

    const normalY = cosA;
    const normalZ = -sinA;
    const topCenterY = midY - rampExtraLength * 0.5 * sinA;
    const topCenterZ = -rampExtraLength * 0.5 * cosA;

    const rampDeck = new THREE.Mesh(
      new THREE.BoxGeometry(rampWidth, deckThick, rampLength),
      rampMat
    );
    rampDeck.position.set(
      0,
      topCenterY - deckThick * 0.5 * normalY,
      topCenterZ - deckThick * 0.5 * normalZ
    );
    rampDeck.rotation.x = -slopeAngle;
    rampDeck.castShadow = true;
    rampDeck.receiveShadow = true;
    rampGroup.add(rampDeck);

    // Nêm bê tông khép kín bên dưới dốc (từ mặt đất y=0 lên đáy dốc).
    const underBridgeY = localTopY - deckThick / cosA;
    const underShoreY = localBaseY - deckThick / cosA;
    const wedgeInset = 0.06;
    const wedgeWidth = Math.max(0.3, rampWidth - wedgeInset * 2);
    const wedgeTopOffset = 0.008;
    const wedgeProfile: { z: number; y: number }[] = [];
    if (underShoreY <= 0.0001) {
      const shoreFootZ = Math.min(
        halfSpan - 0.02,
        -halfSpan - underShoreY / Math.max(1e-4, Math.tan(slopeAngle))
      );
      wedgeProfile.push(
        { z: shoreFootZ, y: 0 },
        { z: halfSpan, y: 0 },
        { z: halfSpan, y: underBridgeY + wedgeTopOffset }
      );
    } else {
      wedgeProfile.push(
        { z: -halfSpan, y: 0 },
        { z: halfSpan, y: 0 },
        { z: halfSpan, y: underBridgeY + wedgeTopOffset },
        { z: -halfSpan, y: underShoreY + wedgeTopOffset }
      );
    }

    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(wedgeProfile[0].z, wedgeProfile[0].y);
    for (let i = 1; i < wedgeProfile.length; i++) {
      wedgeShape.lineTo(wedgeProfile[i].z, wedgeProfile[i].y);
    }
    wedgeShape.closePath();

    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, {
      depth: wedgeWidth,
      bevelEnabled: false,
      steps: 1,
      curveSegments: 1,
    });
    const wedge = new THREE.Mesh(wedgeGeo, concreteWallMat);
    wedge.rotation.y = -Math.PI / 2;
    wedge.position.x = wedgeWidth * 0.5;
    wedge.receiveShadow = true;
    rampGroup.add(wedge);

    // Lan can nghiêng hai bên thành dốc.
    const railHalfX = rampWidth * 0.5 - 0.08;
    const railHeight = 0.16;
    const railLength = Math.hypot(TILE_WORLD_SIZE, deltaY);
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, railHeight, railLength),
        railMat
      );
      rail.position.set(
        sx * railHalfX,
        midY + railHeight * 0.5 * normalY,
        railHeight * 0.5 * normalZ
      );
      rail.rotation.x = -slopeAngle;
      rampGroup.add(rail);
    }

    // MP05.0: Biển báo lối vào cao tốc 3D (xanh lá, viền trắng, mũi tên chỉ lên dốc).
    const signGroup = new THREE.Group();
    signGroup.position.set(
      rampWidth * 0.5 - 0.35,
      0,
      halfSpan - 0.55
    );

    for (const sx of [-1, 1]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 1.15, 8),
        signPoleMat
      );
      pole.position.set(sx * 0.34, 0.58, 0);
      signGroup.add(pole);
    }

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.5, 0.07),
      signGreenMat
    );
    board.position.set(0, 1.22, 0);
    board.castShadow = true;
    signGroup.add(board);

    const borderTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.035, 0.085),
      signWhiteMat
    );
    borderTop.position.set(0, 1.45, 0);
    signGroup.add(borderTop);
    const borderBottom = borderTop.clone();
    borderBottom.position.y = 0.99;
    signGroup.add(borderBottom);

    // Mũi tên trắng chỉ hướng lên dốc.
    const arrowShaft = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.28, 0.09),
      signWhiteMat
    );
    arrowShaft.position.set(0, 1.22, 0.01);
    signGroup.add(arrowShaft);
    const arrowHead = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.16, 4),
      signWhiteMat
    );
    arrowHead.rotation.y = Math.PI / 4;
    arrowHead.position.set(0, 1.42, 0.01);
    signGroup.add(arrowHead);

    rampGroup.add(signGroup);
  }

  return true;
}

/**
 * Item 6: Bổ sung chi tiết kiến trúc đô thị theo City Level 1 → 5 (chỉ ở chế độ Tả thực).
 * Dùng bounding box của khối công trình để gắn thiết bị trên mái mà không cần
 * biết chính xác vị trí từng khối con.
 */
function addCityLevelArchitectureDetail(
  group: THREE.Group,
  s: number,
  cityLevel: CityLevel,
  type: TileType
): void {
  if (cityLevel <= 1) return;
  if (
    type === 'empty_land' ||
    type === 'lowland_marsh' ||
    type === 'river_water' ||
    type === 'road_alley' ||
    type === 'road_urban' ||
    type === 'road_ring' ||
    type === 'road_highway'
  ) {
    return;
  }

  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return;

  const topY = box.max.y;
  const width = box.max.x - box.min.x;
  const depth = box.max.z - box.min.z;
  if (width < 0.6 * s || depth < 0.6 * s) return;

  const cx = (box.min.x + box.max.x) * 0.5;
  const cz = (box.min.z + box.max.z) * 0.5;
  const inset = 0.28 * s;

  // Level 2: bồn nước inox trên mái.
  if (cityLevel >= 2) {
    const tank = new THREE.Mesh(
      getCachedGeometry('city_lv2_water_tank', () =>
        new THREE.CylinderGeometry(0.13 * s, 0.13 * s, 0.26 * s, 10)
      ),
      getMat(0xdbeafe, 0.35, 0.45)
    );
    tank.position.set(cx + width * 0.28 - inset, topY + 0.14 * s, cz - depth * 0.22);
    tank.castShadow = true;
    group.add(tank);
  }

  // Level 3: cụm điều hòa / thông gió trên mái.
  if (cityLevel >= 3) {
    const hvacGeo = getCachedGeometry('city_lv3_hvac', () =>
      new THREE.BoxGeometry(0.24 * s, 0.16 * s, 0.24 * s)
    );
    const hvacMat = getMat(0xcbd5e1, 0.55, 0.35);
    for (let i = 0; i < 2; i++) {
      const hvac = new THREE.Mesh(hvacGeo, hvacMat);
      hvac.position.set(
        cx - width * 0.24 + i * 0.34 * s,
        topY + 0.09 * s,
        cz + depth * 0.18
      );
      hvac.castShadow = true;
      group.add(hvac);
    }
  }

  // Level 4: cột ăng-ten / ăng-ten viễn thông.
  if (cityLevel >= 4) {
    const mast = new THREE.Mesh(
      getCachedGeometry('city_lv4_antenna_mast', () =>
        new THREE.CylinderGeometry(0.018 * s, 0.03 * s, 0.85 * s, 6)
      ),
      getMat(0x94a3b8, 0.4, 0.6)
    );
    mast.position.set(cx - width * 0.26, topY + 0.44 * s, cz - depth * 0.26);
    mast.castShadow = true;
    group.add(mast);

    const beacon = new THREE.Mesh(
      getCachedGeometry('city_lv4_antenna_beacon', () =>
        new THREE.SphereGeometry(0.045 * s, 8, 6)
      ),
      getMat(0xef4444, 0.3, 0.2, 0xef4444, 0.9)
    );
    beacon.position.set(cx - width * 0.26, topY + 0.9 * s, cz - depth * 0.26);
    group.add(beacon);
  }

  // Level 5: đèn hiệu hàng không / chóp trang trí đô thị hạt nhân.
  if (cityLevel >= 5) {
    const spire = new THREE.Mesh(
      getCachedGeometry('city_lv5_spire', () =>
        new THREE.ConeGeometry(0.1 * s, 0.42 * s, 6)
      ),
      getMat(0xfacc15, 0.3, 0.55, 0xfacc15, 0.7)
    );
    spire.position.set(cx + width * 0.26, topY + 0.24 * s, cz + depth * 0.24);
    spire.castShadow = true;
    group.add(spire);
  }
}

export function buildTileStructureGroup(
  tile: TileData,
  roadConn: RoadConnections,
  maxAnisotropy = 4,
  riverBanks?: RiverBankConnections,
  visualCtx: ProductionVisualContext = DEFAULT_PRODUCTION_VISUAL_CONTEXT,
  bridgeCtx?: BridgeNeighborContext,
  cityLevel: CityLevel = 1
): THREE.Group {
  const group = new THREE.Group();
  const type = tile.type;
  const s = TILE_WORLD_SIZE / 4.0;

  if (type === 'res_low') {
    group.add(getContactShadowMesh(1.85 * s));
    const houseColors = [0xfef08a, 0xbae6fd, 0xfed7aa, 0xe9d5ff];
    const redRoofMat = getRedTileRoofMat(maxAnisotropy);
    const pitchedRoofGeo = getCachedGeometry('res_low_pitched_roof', () => {
      const g = new THREE.ConeGeometry(0.84 * s, 0.44 * s, 4);
      g.rotateY(Math.PI / 4);
      return g;
    });

    for (let i = 0; i < 4; i++) {
      const hx = (-1.1 + (i % 2) * 1.45) * s;
      const hz = (-0.85 + Math.floor(i / 2) * 1.65) * s;
      const hHeight = (1.45 + ((tile.x + tile.z + i) % 3) * 0.45) * s;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.95 * s, hHeight, 1.25 * s),
        getMat(houseColors[i], 0.78, 0.05)
      );
      body.position.set(hx, hHeight / 2, hz);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Mái ngói đỏ Việt Nam vát 4 chiều cho Nhà Ống
      const roof = new THREE.Mesh(pitchedRoofGeo, redRoofMat);
      roof.scale.set(1, 1, 1.22);
      roof.position.set(hx, hHeight + 0.22 * s, hz);
      roof.castShadow = true;
      group.add(roof);

      // Ban công + lan can và mái hiên nhỏ phía trước nhà ống
      const balcony = new THREE.Mesh(
        getCachedGeometry('res_low_balcony', () =>
          new THREE.BoxGeometry(0.76 * s, 0.08 * s, 0.28 * s)
        ),
        getMat(0xe2e8f0, 0.55, 0.25)
      );
      balcony.position.set(hx, hHeight * 0.58, hz + 0.72 * s);
      group.add(balcony);

      const awning = new THREE.Mesh(
        getCachedGeometry('res_low_awning', () =>
          new THREE.BoxGeometry(0.84 * s, 0.05 * s, 0.32 * s)
        ),
        getMat(i % 2 === 0 ? 0x0284c7 : 0x15803d, 0.45, 0.2)
      );
      awning.rotation.x = 0.22;
      awning.position.set(hx, hHeight * 0.35, hz + 0.74 * s);
      group.add(awning);

      // Cửa sổ phát sáng vàng ấm về đêm ở cả mặt trước, mặt sau và tầng trệt
      const warmWinMat = getWarmNightWindowMaterial();
      const winGeo = getCachedGeometry('res_low_win', () =>
        new THREE.BoxGeometry(0.46 * s, 0.3 * s, 0.05 * s)
      );
      const frontUpperWin = new THREE.Mesh(winGeo, warmWinMat);
      frontUpperWin.position.set(hx, hHeight * 0.74, hz + 0.63 * s);
      group.add(frontUpperWin);

      const frontLowerWin = new THREE.Mesh(winGeo, warmWinMat);
      frontLowerWin.position.set(hx, hHeight * 0.24, hz + 0.63 * s);
      group.add(frontLowerWin);

      const backUpperWin = new THREE.Mesh(winGeo, warmWinMat);
      backUpperWin.position.set(hx, hHeight * 0.7, hz - 0.63 * s);
      group.add(backUpperWin);

      const waterTank = new THREE.Mesh(
        getCachedGeometry('res_low_tank', () =>
          new THREE.CylinderGeometry(0.13 * s, 0.13 * s, 0.34 * s, 10)
        ),
        getMat(0xe2e8f0, 0.18, 0.88)
      );
      waterTank.position.set(hx + 0.22 * s, hHeight + 0.28 * s, hz - 0.25 * s);
      group.add(waterTank);
    }
  } else if (type === 'res_mid' || type === 'com_street') {
    group.add(getContactShadowMesh(1.9 * s));
    const isShop = type === 'com_street';
    const colors = isShop
      ? [0xfde047, 0xfda4af, 0x7dd3fc]
      : [0xf8fafc, 0xfef3c7, 0xe0f2fe];
    const redRoofMat = getRedTileRoofMat(maxAnisotropy);
    const warmWinMat = getWarmNightWindowMaterial();
    const midWinGeo = getCachedGeometry('res_mid_win', () =>
      new THREE.BoxGeometry(0.62 * s, 0.34 * s, 0.05 * s)
    );
    const shopFrontGeo = getCachedGeometry('res_mid_shopfront', () =>
      new THREE.BoxGeometry(0.74 * s, 0.48 * s, 0.05 * s)
    );

    for (let i = 0; i < 3; i++) {
      const hx = (-1.15 + i * 1.15) * s;
      const hHeight = (2.1 + ((i + tile.x) % 2) * 0.55) * s;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.98 * s, hHeight, 1.65 * s),
        getMat(colors[i], 0.72, 0.08)
      );
      body.position.set(hx, hHeight / 2, -0.2 * s);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.8 * s, 0.54 * s, 4),
        redRoofMat
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.set(hx, hHeight + 0.26 * s, -0.2 * s);
      roof.castShadow = true;
      group.add(roof);

      // Cửa kính tầng trệt phát sáng ấm áp về đêm
      const shopWin = new THREE.Mesh(shopFrontGeo, warmWinMat);
      shopWin.position.set(hx, 0.36 * s, 0.63 * s);
      group.add(shopWin);

      // Ban công + cửa sổ phát sáng các tầng
      for (let fl = 1; fl <= 2; fl++) {
        const bal = new THREE.Mesh(
          getCachedGeometry('res_mid_balcony', () =>
            new THREE.BoxGeometry(0.82 * s, 0.08 * s, 0.32 * s)
          ),
          getMat(0xcbd5e1, 0.5, 0.3)
        );
        bal.position.set(hx, fl * 0.72 * s + 0.4 * s, 0.72 * s);
        group.add(bal);

        const flWinFront = new THREE.Mesh(midWinGeo, warmWinMat);
        flWinFront.position.set(hx, fl * 0.72 * s + 0.62 * s, 0.63 * s);
        group.add(flWinFront);

        const flWinBack = new THREE.Mesh(midWinGeo, warmWinMat);
        flWinBack.position.set(hx, fl * 0.72 * s + 0.62 * s, -1.03 * s);
        group.add(flWinBack);
      }

      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(0.96 * s, 0.08 * s, 0.45 * s),
        getMat(
          isShop ? 0xdc2626 : 0x0284c7,
          0.4,
          0.2,
          isShop ? 0xf59e0b : 0x000000,
          isShop ? 0.35 : 0
        )
      );
      awning.rotation.x = 0.18;
      awning.position.set(hx, 0.75 * s, 0.75 * s);
      group.add(awning);
    }
    if (tile.sidewalkVendors) {
      addSidewalkVendorStalls(group, s);
    }
  } else if (type === 'res_high') {
    group.add(getContactShadowMesh(2.0 * s));
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(3.3 * s, 0.85 * s, 3.1 * s),
      getMat(0xcbd5e1, 0.65, 0.2)
    );
    podium.position.set(0, 0.425 * s, 0);
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);

    const warmWinMat = getWarmNightWindowMaterial();
    const podiumGlass = new THREE.Mesh(
      getCachedGeometry('res_high_podium_glass', () =>
        new THREE.BoxGeometry(2.85 * s, 0.42 * s, 3.16 * s)
      ),
      warmWinMat
    );
    podiumGlass.position.set(0, 0.42 * s, 0);
    group.add(podiumGlass);

    const highriseGlassMat = getHighriseFacadeMaterial('res_high', maxAnisotropy);

    for (let t = 0; t < 2; t++) {
      const tx = (t === 0 ? -0.82 : 0.82) * s;
      const tz = (t === 0 ? -0.35 : 0.35) * s;
      const th = (t === 0 ? 4.4 : 3.8) * s;

      const towerCore = new THREE.Mesh(
        new THREE.BoxGeometry(1.25 * s, th, 1.45 * s),
        getMat(0xf1f5f9, 0.6, 0.15)
      );
      towerCore.position.set(tx, 0.85 * s + th / 2, tz);
      towerCore.castShadow = true;
      towerCore.receiveShadow = true;
      group.add(towerCore);

      const curtainWall = new THREE.Mesh(
        new THREE.BoxGeometry(1.32 * s, th - 0.22 * s, 1.52 * s),
        highriseGlassMat
      );
      curtainWall.position.set(tx, 0.85 * s + th / 2, tz);
      group.add(curtainWall);

      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(1.36 * s, 0.22 * s, 1.54 * s),
        getMat(0xf59e0b, 0.3, 0.65)
      );
      crown.position.set(tx, 0.85 * s + th + 0.11 * s, tz);
      group.add(crown);
    }
  } else if (type === 'com_market') {
    group.add(getContactShadowMesh(2.0 * s));
    const redRoofMat = getRedTileRoofMat(maxAnisotropy);
    const warmWinMat = getWarmNightWindowMaterial();
    const hall = new THREE.Mesh(
      new THREE.BoxGeometry(3.1 * s, 1.35 * s, 2.7 * s),
      getMat(0xfde68a, 0.78, 0.05)
    );
    hall.position.set(0, 0.675 * s, 0);
    hall.castShadow = true;
    hall.receiveShadow = true;
    group.add(hall);

    // Dải cửa sổ vòm & sảnh chợ phát sáng vàng ấm về đêm
    const marketFrontBand = new THREE.Mesh(
      getCachedGeometry('com_market_win_band', () =>
        new THREE.BoxGeometry(2.65 * s, 0.48 * s, 2.76 * s)
      ),
      warmWinMat
    );
    marketFrontBand.position.set(0, 0.66 * s, 0);
    group.add(marketFrontBand);

    const mainRoof = new THREE.Mesh(
      new THREE.ConeGeometry(2.38 * s, 0.88 * s, 4),
      redRoofMat
    );
    mainRoof.rotation.y = Math.PI / 4;
    mainRoof.position.set(0, 1.76 * s, 0);
    mainRoof.castShadow = true;
    group.add(mainRoof);

    const clockTower = new THREE.Mesh(
      new THREE.BoxGeometry(0.85 * s, 1.25 * s, 0.85 * s),
      getMat(0xfef08a, 0.7, 0.08)
    );
    clockTower.position.set(0, 1.9 * s, 1.05 * s);
    group.add(clockTower);

    const clockFace = new THREE.Mesh(
      getCachedGeometry('com_market_clock_face', () =>
        new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 0.9 * s, 12)
      ),
      warmWinMat
    );
    clockFace.rotation.x = Math.PI / 2;
    clockFace.position.set(0, 2.08 * s, 1.05 * s);
    group.add(clockFace);

    const towerRoof = new THREE.Mesh(
      new THREE.ConeGeometry(0.7 * s, 0.52 * s, 4),
      redRoofMat
    );
    towerRoof.rotation.y = Math.PI / 4;
    towerRoof.position.set(0, 2.76 * s, 1.05 * s);
    group.add(towerRoof);

    addSidewalkVendorStalls(group, s);
  } else if (type === 'com_mall') {
    group.add(getContactShadowMesh(2.05 * s));
    const mallGlassMat = getHighriseFacadeMaterial('com_mall', maxAnisotropy);
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(3.4 * s, 2.1 * s, 3.0 * s),
      mallGlassMat
    );
    base.position.set(0, 1.05 * s, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const atriumDome = new THREE.Mesh(
      new THREE.SphereGeometry(
        1.15 * s,
        20,
        12,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2
      ),
      getMat(0x38bdf8, 0.14, 0.75, 0x0ea5e9, 0.25)
    );
    atriumDome.position.set(0, 2.1 * s, 0);
    group.add(atriumDome);

    const neonSign = new THREE.Mesh(
      new THREE.BoxGeometry(2.4 * s, 0.32 * s, 0.12 * s),
      getMat(0xf43f5e, 0.2, 0.3, 0xf43f5e, 0.85)
    );
    neonSign.position.set(0, 1.75 * s, 1.54 * s);
    group.add(neonSign);
  } else if (type === 'com_office') {
    group.add(getContactShadowMesh(2.1 * s));
    const officeGlassMat = getHighriseFacadeMaterial('com_office', maxAnisotropy);
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(3.3 * s, 1.1 * s, 3.1 * s),
      getMat(0x1e293b, 0.3, 0.65)
    );
    podium.position.set(0, 0.55 * s, 0);
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);

    const mainTower = new THREE.Mesh(
      new THREE.BoxGeometry(1.95 * s, 5.2 * s, 1.95 * s),
      officeGlassMat
    );
    mainTower.position.set(0, 1.1 * s + 2.6 * s, 0);
    mainTower.castShadow = true;
    mainTower.receiveShadow = true;
    group.add(mainTower);

    const goldFins = new THREE.Mesh(
      new THREE.BoxGeometry(2.06 * s, 5.0 * s, 0.35 * s),
      getMat(0xf59e0b, 0.25, 0.78)
    );
    goldFins.position.set(0, 1.1 * s + 2.5 * s, 0);
    group.add(goldFins);

    const spireBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55 * s, 0.85 * s, 0.65 * s, 8),
      getMat(0xf8fafc, 0.2, 0.8)
    );
    spireBase.position.set(0, 6.62 * s, 0);
    group.add(spireBase);

    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03 * s, 0.09 * s, 1.35 * s, 8),
      getMat(0xfacc15, 0.15, 0.9, 0xf59e0b, 0.8)
    );
    spire.position.set(0, 7.55 * s, 0);
    group.add(spire);
  } else if (type === 'agr_farm') {
    const capacityRatio = computeTileCapacityRatio(
      tile,
      visualCtx.utilityLoadPercent
    );
    const palette = getRicePaddySeasonPalette(visualCtx.season);
    const isWaterFarm = tile.elevation === -1;
    const isUpgraded = Boolean(tile.isUpgraded);

    if (isWaterFarm) {
      // IE02 Thủy sản trên mặt nước: Cầu gỗ nổi, lồng bè lưới cá, chòi canh và thuyền cá
      const plankMat = getMat(0x92400e, 0.84, 0.05);
      const floatMat = getMat(0x0284c7, 0.45, 0.25);
      const netMat = getMat(0x0f766e, 0.72, 0.15);

      const mainWalkway = new THREE.Mesh(
        new THREE.BoxGeometry(3.4 * s, 0.1 * s, 0.36 * s),
        plankMat
      );
      mainWalkway.position.set(0, 0.16 * s, 0);
      mainWalkway.castShadow = true;
      group.add(mainWalkway);

      const crossWalkway = new THREE.Mesh(
        new THREE.BoxGeometry(0.32 * s, 0.1 * s, 2.8 * s),
        plankMat
      );
      crossWalkway.position.set(-0.65 * s, 0.16 * s, 0);
      group.add(crossWalkway);

      const cageOffsets: [number, number][] = isUpgraded
        ? [
            [0.65, -0.82],
            [0.65, 0.82],
            [-0.95, 0.82],
            [1.45, -0.82],
            [1.45, 0.82],
          ]
        : [
            [0.55, -0.78],
            [0.55, 0.78],
          ];

      for (const [cx, cz] of cageOffsets) {
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(0.92 * s, 0.12 * s, 0.92 * s),
          floatMat
        );
        frame.position.set(cx * s, 0.15 * s, cz * s);
        group.add(frame);

        const net = new THREE.Mesh(
          new THREE.BoxGeometry(0.74 * s, 0.08 * s, 0.74 * s),
          netMat
        );
        net.position.set(cx * s, 0.12 * s, cz * s);
        group.add(net);
      }

      // Chòi nổi trông coi lồng bè
      const shack = new THREE.Mesh(
        new THREE.BoxGeometry((isUpgraded ? 1.05 : 0.82) * s, 0.68 * s, 0.86 * s),
        getMat(isUpgraded ? 0xd97706 : 0xa16207, 0.8, 0.06)
      );
      shack.position.set(-1.1 * s, 0.48 * s, -0.85 * s);
      shack.castShadow = true;
      group.add(shack);

      const shackRoof = new THREE.Mesh(
        new THREE.BoxGeometry((isUpgraded ? 1.2 : 0.96) * s, 0.14 * s, 1.0 * s),
        getMat(isUpgraded ? 0x0ea5e9 : 0xca8a04, 0.6, 0.2)
      );
      shackRoof.position.set(-1.1 * s, 0.88 * s, -0.85 * s);
      group.add(shackRoof);

      // Thuyền gỗ neo bên cầu cảng nổi
      const boatHull = new THREE.Mesh(
        new THREE.BoxGeometry(0.95 * s, 0.18 * s, 0.36 * s),
        getMat(0x78350f, 0.75, 0.1)
      );
      boatHull.position.set(-1.35 * s, 0.12 * s, 1.15 * s);
      boatHull.rotation.y = 0.25;
      group.add(boatHull);

      if (isUpgraded) {
        // Bồn oxy & đèn hiệu trang trại thủy sản nâng cấp
        const lantern = new THREE.Mesh(
          new THREE.SphereGeometry(0.11 * s, 8, 8),
          getMat(0xfef08a, 0.2, 0.3, 0xf59e0b, 0.9)
        );
        lantern.position.set(-1.1 * s, 1.15 * s, -0.85 * s);
        group.add(lantern);
      }
    } else {
      // 3 ô ruộng lúa bậc màu (chuyển sắc xanh/vàng theo mùa vụ) + bờ đất ngăn ruộng
      const stripGeo = getCachedGeometry('agr_paddy_strip', () =>
        new THREE.BoxGeometry(2.35 * s, 0.12 * s, 0.48 * s)
      );
      const bundGeo = getCachedGeometry('agr_paddy_bund', () =>
        new THREE.BoxGeometry(2.42 * s, 0.15 * s, 0.08 * s)
      );
      const bundMat = getMat(palette.bundHex, 0.9, 0.04);

      for (let i = 0; i < 3; i++) {
        const stripY = (0.06 + i * 0.03) * s;
        const stripZ = (-1.42 + i * 0.56) * s;
        const strip = new THREE.Mesh(
          stripGeo,
          getMat(palette.strips[i], 0.84, 0.03)
        );
        strip.position.set(0.58 * s, stripY, stripZ);
        strip.receiveShadow = true;
        group.add(strip);

        const bund = new THREE.Mesh(bundGeo, bundMat);
        bund.position.set(0.58 * s, stripY + 0.015 * s, stripZ + 0.27 * s);
        group.add(bund);
      }

      // Ao nuôi thủy sản kèm bờ đất, cầu gỗ và guồng quạt nước oxy
      const pondRim = new THREE.Mesh(
        getCachedGeometry('agr_pond_rim', () =>
          new THREE.BoxGeometry(3.62 * s, 0.14 * s, 1.58 * s)
        ),
        bundMat
      );
      pondRim.position.set(0, 0.07 * s, 0.92 * s);
      pondRim.receiveShadow = true;
      group.add(pondRim);

      const fishPond = new THREE.Mesh(
        getCachedGeometry('agr_pond_water', () =>
          new THREE.BoxGeometry(3.32 * s, 0.11 * s, 1.3 * s)
        ),
        getMat(palette.waterHex, 0.14, 0.68)
      );
      fishPond.position.set(0, 0.11 * s, 0.92 * s);
      group.add(fishPond);

      const woodenPier = new THREE.Mesh(
        getCachedGeometry('agr_pond_pier', () =>
          new THREE.BoxGeometry(0.32 * s, 0.08 * s, 0.72 * s)
        ),
        getMat(0x92400e, 0.85, 0.05)
      );
      woodenPier.position.set(-0.95 * s, 0.18 * s, 0.52 * s);
      group.add(woodenPier);

      const aeratorFloat = new THREE.Mesh(
        getCachedGeometry('agr_pond_aerator', () =>
          new THREE.CylinderGeometry(0.14 * s, 0.14 * s, 0.08 * s, 10)
        ),
        getMat(0xf8fafc, 0.35, 0.25)
      );
      aeratorFloat.position.set(0.55 * s, 0.19 * s, 0.95 * s);
      group.add(aeratorFloat);

      // Kho nông sản + mái lá truyền thống (mở rộng thành Nông trường khi nâng cấp IE02)
      const hut = new THREE.Mesh(
        getCachedGeometry('agr_warehouse_body', () =>
          new THREE.BoxGeometry(1.05 * s, 0.76 * s, 1.05 * s)
        ),
        getMat(isUpgraded ? 0xd97706 : 0xa16207, 0.82, 0.08)
      );
      hut.position.set(-1.18 * s, 0.38 * s, -0.95 * s);
      hut.castShadow = true;
      hut.receiveShadow = true;
      group.add(hut);

      const thatchRoof = new THREE.Mesh(
        getCachedGeometry('agr_warehouse_roof', () => {
          const g = new THREE.ConeGeometry(0.88 * s, 0.52 * s, 4);
          g.rotateY(Math.PI / 4);
          return g;
        }),
        getMat(isUpgraded ? 0x15803d : 0xca8a04, 0.82, 0.05)
      );
      thatchRoof.position.set(-1.18 * s, 1.02 * s, -0.95 * s);
      thatchRoof.castShadow = true;
      group.add(thatchRoof);

      if (isUpgraded) {
        // Silo chứa nông sản + nhà kính hiện đại + máy kéo nông trường IE02
        const grainSilo = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28 * s, 0.28 * s, 1.32 * s, 12),
          getMat(0xe2e8f0, 0.3, 0.7)
        );
        grainSilo.position.set(-1.58 * s, 0.66 * s, -1.52 * s);
        grainSilo.castShadow = true;
        group.add(grainSilo);

        const greenhouse = new THREE.Mesh(
          new THREE.BoxGeometry(1.35 * s, 0.44 * s, 0.56 * s),
          getMat(0xbae6fd, 0.15, 0.6)
        );
        greenhouse.position.set(1.05 * s, 0.24 * s, -1.42 * s);
        group.add(greenhouse);

        const tractor = new THREE.Mesh(
          new THREE.BoxGeometry(0.45 * s, 0.28 * s, 0.28 * s),
          getMat(0xef4444, 0.45, 0.3)
        );
        tractor.position.set(-0.35 * s, 0.16 * s, -1.35 * s);
        group.add(tractor);
      }

      // Các bao tải lúa / thùng hàng nông sản trước kho (ẩn/hiện tỷ lệ theo công suất hoạt động)
      const visibleCargoCount =
        capacityRatio <= 0 ? 0 : Math.max(1, Math.round(capacityRatio * 6));
      const sackGeo = getCachedGeometry('agr_rice_sack', () =>
        new THREE.BoxGeometry(0.26 * s, 0.18 * s, 0.32 * s)
      );
      const crateGeo = getCachedGeometry('agr_wood_crate', () =>
        new THREE.BoxGeometry(0.24 * s, 0.24 * s, 0.24 * s)
      );
      const cargoSlots: {
        x: number;
        y: number;
        z: number;
        isCrate: boolean;
        color: number;
      }[] = [
        { x: -1.46 * s, y: 0.09 * s, z: -0.18 * s, isCrate: false, color: 0xe7e5e4 },
        { x: -1.16 * s, y: 0.09 * s, z: -0.18 * s, isCrate: false, color: 0xd6d3d1 },
        { x: -0.84 * s, y: 0.12 * s, z: -0.18 * s, isCrate: true, color: 0xd97706 },
        { x: -1.32 * s, y: 0.26 * s, z: -0.2 * s, isCrate: false, color: 0xfef3c7 },
        { x: -0.84 * s, y: 0.36 * s, z: -0.18 * s, isCrate: true, color: 0xb45309 },
        { x: -1.52 * s, y: 0.12 * s, z: 0.12 * s, isCrate: true, color: 0xd97706 },
      ];
      for (let i = 0; i < visibleCargoCount; i++) {
        const slot = cargoSlots[i];
        const item = new THREE.Mesh(
          slot.isCrate ? crateGeo : sackGeo,
          getMat(slot.color, 0.85, 0.04)
        );
        item.position.set(slot.x, slot.y, slot.z);
        item.castShadow = true;
        group.add(item);
      }
    }
  } else if (type === 'ind_factory') {
    group.add(getContactShadowMesh(2.05 * s));
    const factoryState = computeFactoryVisualState(
      tile,
      visualCtx.utilityLoadPercent
    );

    // Sân bê tông công nghiệp
    const yardPad = new THREE.Mesh(
      getCachedGeometry('factory_yard_pad', () =>
        new THREE.BoxGeometry(3.75 * s, 0.08 * s, 3.75 * s)
      ),
      getMat(0x64748b, 0.88, 0.1)
    );
    yardPad.position.set(0, 0.04 * s, 0);
    yardPad.receiveShadow = true;
    group.add(yardPad);

    // Nhà xưởng chính phía sau
    const hall = new THREE.Mesh(
      getCachedGeometry('factory_main_hall', () =>
        new THREE.BoxGeometry(2.65 * s, 1.48 * s, 1.85 * s)
      ),
      getMat(0x94a3b8, 0.62, 0.35)
    );
    hall.position.set(-0.32 * s, 0.82 * s, -0.45 * s);
    hall.castShadow = true;
    hall.receiveShadow = true;
    group.add(hall);

    // Mái răng cưa nhà xưởng (Sawtooth roof ridges)
    for (let r = 0; r < 3; r++) {
      const ridge = new THREE.Mesh(
        getCachedGeometry('factory_ridge', () =>
          new THREE.ConeGeometry(0.5 * s, 0.4 * s, 4)
        ),
        getMat(0x475569, 0.48, 0.48)
      );
      ridge.rotation.y = Math.PI / 4;
      ridge.scale.set(1.4, 1, 0.82);
      ridge.position.set((-1.05 + r * 0.72) * s, 1.72 * s, -0.45 * s);
      group.add(ridge);
    }

    // 2 Ống khói công nghiệp cao kèm vòng cảnh báo đỏ-trắng & lưu tọa độ đỉnh cho hệ thống hạt khói
    const stackGeo = getCachedGeometry('factory_tall_stack', () =>
      new THREE.CylinderGeometry(0.18 * s, 0.29 * s, 3.45 * s, 12)
    );
    const bandGeo = getCachedGeometry('factory_stack_band', () =>
      new THREE.CylinderGeometry(0.2 * s, 0.22 * s, 0.26 * s, 12)
    );
    const whiteBandGeo = getCachedGeometry('factory_stack_white_band', () =>
      new THREE.CylinderGeometry(0.22 * s, 0.24 * s, 0.22 * s, 12)
    );
    const smokeLocalPositions: { x: number; y: number; z: number }[] = [];
    for (let i = 0; i < 2; i++) {
      const sx = (-1.1 + i * 0.74) * s;
      const sz = -1.32 * s;
      const stack = new THREE.Mesh(stackGeo, getMat(0x475569, 0.55, 0.45));
      stack.position.set(sx, 1.76 * s, sz);
      stack.castShadow = true;
      group.add(stack);

      const bandRed = new THREE.Mesh(
        bandGeo,
        getMat(0xef4444, 0.4, 0.2, 0xef4444, 0.25)
      );
      bandRed.position.set(sx, 3.1 * s, sz);
      group.add(bandRed);

      const bandWhite = new THREE.Mesh(
        whiteBandGeo,
        getMat(0xf8fafc, 0.45, 0.15)
      );
      bandWhite.position.set(sx, 2.84 * s, sz);
      group.add(bandWhite);

      smokeLocalPositions.push({ x: sx, y: 3.55 * s, z: sz });
    }
    group.userData.smokeLocalPositions = smokeLocalPositions;
    group.userData.smokeEnabled = factoryState.smokeEnabled;
    group.userData.factoryBeaconStatus = factoryState.beaconStatus;

    // Bồn chứa hóa chất / nhiên liệu hình trụ nằm ngang + đường ống nối
    const tankCyl = new THREE.Mesh(
      getCachedGeometry('factory_horiz_tank', () => {
        const g = new THREE.CylinderGeometry(0.32 * s, 0.32 * s, 1.3 * s, 12);
        g.rotateX(Math.PI / 2);
        return g;
      }),
      getMat(0xcbd5e1, 0.28, 0.78)
    );
    tankCyl.position.set(1.32 * s, 0.48 * s, -0.52 * s);
    tankCyl.castShadow = true;
    group.add(tankCyl);

    const pipe = new THREE.Mesh(
      getCachedGeometry('factory_pipe', () =>
        new THREE.CylinderGeometry(0.055 * s, 0.055 * s, 0.78 * s, 8)
      ),
      getMat(0xf59e0b, 0.35, 0.7)
    );
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0.95 * s, 0.72 * s, -0.52 * s);
    group.add(pipe);

    // Cần trục giàn ngoài sân (Outdoor Gantry Crane)
    const craneMat = getMat(0xf59e0b, 0.38, 0.55);
    const craneLegGeo = getCachedGeometry('factory_crane_leg', () =>
      new THREE.BoxGeometry(0.1 * s, 1.35 * s, 0.1 * s)
    );
    const craneLegOffsets: [number, number][] = [
      [-0.38, 0.78],
      [-0.38, 1.56],
      [1.48, 0.78],
      [1.48, 1.56],
    ];
    for (const [lx, lz] of craneLegOffsets) {
      const leg = new THREE.Mesh(craneLegGeo, craneMat);
      leg.position.set(lx * s, 0.75 * s, lz * s);
      leg.castShadow = true;
      group.add(leg);
    }
    const craneBeam = new THREE.Mesh(
      getCachedGeometry('factory_crane_beam', () =>
        new THREE.BoxGeometry(2.05 * s, 0.14 * s, 0.9 * s)
      ),
      craneMat
    );
    craneBeam.position.set(0.55 * s, 1.45 * s, 1.17 * s);
    craneBeam.castShadow = true;
    group.add(craneBeam);

    const craneTrolley = new THREE.Mesh(
      getCachedGeometry('factory_crane_trolley', () =>
        new THREE.BoxGeometry(0.36 * s, 0.16 * s, 0.38 * s)
      ),
      getMat(0x334155, 0.4, 0.6)
    );
    craneTrolley.position.set(0.52 * s, 1.31 * s, 1.17 * s);
    group.add(craneTrolley);

    // Bãi Container ngoài sân (ẩn/hiện tỷ lệ theo công suất hoạt động)
    const visibleContainerCount =
      factoryState.capacityRatio <= 0
        ? 0
        : Math.max(1, Math.round(factoryState.capacityRatio * 6));
    const containerGeo = getCachedGeometry('factory_container', () =>
      new THREE.BoxGeometry(0.76 * s, 0.34 * s, 0.34 * s)
    );
    const containerSlots: { x: number; y: number; z: number; color: number }[] = [
      { x: 0.16 * s, y: 0.25 * s, z: 0.96 * s, color: 0x0284c7 },
      { x: 1.0 * s, y: 0.25 * s, z: 0.96 * s, color: 0xdc2626 },
      { x: 0.16 * s, y: 0.25 * s, z: 1.38 * s, color: 0x16a34a },
      { x: 1.0 * s, y: 0.25 * s, z: 1.38 * s, color: 0xea580c },
      { x: 0.16 * s, y: 0.6 * s, z: 0.96 * s, color: 0x2563eb },
      { x: 1.0 * s, y: 0.6 * s, z: 1.38 * s, color: 0xf59e0b },
    ];
    for (let i = 0; i < visibleContainerCount; i++) {
      const slot = containerSlots[i];
      const box = new THREE.Mesh(containerGeo, getMat(slot.color, 0.52, 0.32));
      box.position.set(slot.x, slot.y, slot.z);
      box.castShadow = true;
      group.add(box);
    }

    // Cổng xưởng & Đèn báo trạng thái hoạt động (Xanh = chạy tốt, Vàng = thiếu nhân sự / quá tải nhẹ, Đỏ = đình trệ / quá tải nặng)
    const gatePillarGeo = getCachedGeometry('factory_gate_pillar', () =>
      new THREE.BoxGeometry(0.14 * s, 1.05 * s, 0.14 * s)
    );
    const gateMat = getMat(0x334155, 0.45, 0.55);
    const leftGatePost = new THREE.Mesh(gatePillarGeo, gateMat);
    leftGatePost.position.set(-1.52 * s, 0.58 * s, 1.48 * s);
    group.add(leftGatePost);

    const rightGatePost = new THREE.Mesh(gatePillarGeo, gateMat);
    rightGatePost.position.set(-0.82 * s, 0.58 * s, 1.48 * s);
    group.add(rightGatePost);

    const gateLintel = new THREE.Mesh(
      getCachedGeometry('factory_gate_lintel', () =>
        new THREE.BoxGeometry(0.92 * s, 0.14 * s, 0.18 * s)
      ),
      gateMat
    );
    gateLintel.position.set(-1.17 * s, 1.12 * s, 1.48 * s);
    group.add(gateLintel);

    const beaconHex =
      factoryState.beaconStatus === 'green'
        ? 0x22c55e
        : factoryState.beaconStatus === 'amber'
        ? 0xf59e0b
        : 0xef4444;
    const beaconLamp = new THREE.Mesh(
      getCachedGeometry('factory_status_beacon', () =>
        new THREE.SphereGeometry(0.19 * s, 12, 10)
      ),
      getMat(beaconHex, 0.15, 0.1, beaconHex, 2.6)
    );
    beaconLamp.position.set(-1.17 * s, 1.36 * s, 1.48 * s);
    group.add(beaconLamp);
  } else if (type === 'ind_food') {
    group.add(getContactShadowMesh(2.0 * s));
    const capacityRatio = computeTileCapacityRatio(
      tile,
      visualCtx.utilityLoadPercent
    );

    // Sân bãi sạch tiêu chuẩn chế biến thực phẩm
    const cleanApron = new THREE.Mesh(
      getCachedGeometry('food_clean_apron', () =>
        new THREE.BoxGeometry(3.7 * s, 0.08 * s, 3.7 * s)
      ),
      getMat(0xe2e8f0, 0.78, 0.08)
    );
    cleanApron.position.set(0, 0.04 * s, 0);
    cleanApron.receiveShadow = true;
    group.add(cleanApron);

    // Nhà xưởng mái vòm sạch (Clean vaulted-roof processing hall)
    const foodHall = new THREE.Mesh(
      getCachedGeometry('food_hall_base', () =>
        new THREE.BoxGeometry(2.38 * s, 1.15 * s, 2.08 * s)
      ),
      getMat(0xf8fafc, 0.38, 0.18)
    );
    foodHall.position.set(-0.46 * s, 0.65 * s, -0.35 * s);
    foodHall.castShadow = true;
    foodHall.receiveShadow = true;
    group.add(foodHall);

    // Mái vòm bán trụ sạch bóng kèm gân vòm & giếng trời xanh dịu
    const vaultedRoof = new THREE.Mesh(
      getCachedGeometry('food_vaulted_roof_v2', () => {
        const g = new THREE.CylinderGeometry(
          1.02 * s,
          1.02 * s,
          2.4 * s,
          16,
          1,
          false,
          0,
          Math.PI
        );
        g.rotateZ(Math.PI / 2);
        return g;
      }),
      getMat(0xdbeafe, 0.24, 0.45)
    );
    vaultedRoof.scale.set(1, 0.56, 1);
    vaultedRoof.position.set(-0.46 * s, 1.22 * s, -0.35 * s);
    vaultedRoof.castShadow = true;
    group.add(vaultedRoof);

    // Gân vòm xanh ngọc tạo hình khối mái vòm sắc nét từ góc nhìn Isometric
    const archRibGeo = getCachedGeometry('food_arch_rib', () => {
      const g = new THREE.CylinderGeometry(
        1.06 * s,
        1.06 * s,
        0.1 * s,
        16,
        1,
        false,
        0,
        Math.PI
      );
      g.rotateZ(Math.PI / 2);
      return g;
    });
    const archRibMat = getMat(0x16a34a, 0.32, 0.35);
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(archRibGeo, archRibMat);
      rib.scale.set(1, 0.57, 1);
      rib.position.set((-1.32 + r * 0.86) * s, 1.22 * s, -0.35 * s);
      group.add(rib);
    }

    const hygienicTrim = new THREE.Mesh(
      getCachedGeometry('food_hygienic_trim', () =>
        new THREE.BoxGeometry(2.44 * s, 0.14 * s, 2.14 * s)
      ),
      getMat(0x16a34a, 0.35, 0.25)
    );
    hygienicTrim.position.set(-0.46 * s, 1.2 * s, -0.35 * s);
    group.add(hygienicTrim);

    // Ống thông hơi inox trên mái nhà xưởng
    const steamStack = new THREE.Mesh(
      getCachedGeometry('ind_food_stack', () =>
        new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 0.95 * s, 10)
      ),
      getMat(0xe2e8f0, 0.18, 0.88)
    );
    steamStack.position.set(-1.05 * s, 2.04 * s, -0.82 * s);
    steamStack.castShadow = true;
    group.add(steamStack);

    // 3 Bồn Silo Inox sáng bóng + cầu ống dẫn nguyên liệu trên cao
    const siloBodyGeo = getCachedGeometry('food_silo_body', () =>
      new THREE.CylinderGeometry(0.36 * s, 0.36 * s, 2.08 * s, 14)
    );
    const siloDomeGeo = getCachedGeometry('food_silo_dome', () =>
      new THREE.SphereGeometry(
        0.36 * s,
        12,
        8,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2
      )
    );
    for (let i = 0; i < 3; i++) {
      const sz = (-1.12 + i * 0.8) * s;
      const silo = new THREE.Mesh(siloBodyGeo, getMat(0xe2e8f0, 0.16, 0.9));
      silo.position.set(1.25 * s, 1.12 * s, sz);
      silo.castShadow = true;
      group.add(silo);

      const siloDome = new THREE.Mesh(
        siloDomeGeo,
        getMat(0x22c55e, 0.28, 0.55)
      );
      siloDome.position.set(1.25 * s, 2.16 * s, sz);
      group.add(siloDome);
    }

    const overheadBridge = new THREE.Mesh(
      getCachedGeometry('ind_food_bridge', () =>
        new THREE.BoxGeometry(0.85 * s, 0.14 * s, 0.24 * s)
      ),
      getMat(0x94a3b8, 0.28, 0.8)
    );
    overheadBridge.position.set(0.75 * s, 1.72 * s, -0.35 * s);
    group.add(overheadBridge);

    // Dãy thùng carton hàng hóa xếp trên pallet ở sân bãi phía trước (ẩn/hiện tỷ lệ theo công suất)
    const visiblePalletCount =
      capacityRatio <= 0 ? 0 : Math.max(1, Math.round(capacityRatio * 6));
    const palletGeo = getCachedGeometry('food_pallet', () =>
      new THREE.BoxGeometry(0.48 * s, 0.06 * s, 0.44 * s)
    );
    const cartonGeo = getCachedGeometry('food_carton_box', () =>
      new THREE.BoxGeometry(0.4 * s, 0.3 * s, 0.36 * s)
    );
    const cartonTopGeo = getCachedGeometry('food_carton_top', () =>
      new THREE.BoxGeometry(0.3 * s, 0.22 * s, 0.28 * s)
    );
    const palletMat = getMat(0x92400e, 0.88, 0.05);
    const cartonColors = [0xd97706, 0xc28f57, 0xf59e0b, 0xb45309, 0xd97706, 0xc28f57];

    for (let i = 0; i < visiblePalletCount; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const px = (-1.18 + col * 0.64) * s;
      const pz = (0.98 + row * 0.54) * s;

      const pallet = new THREE.Mesh(palletGeo, palletMat);
      pallet.position.set(px, 0.11 * s, pz);
      group.add(pallet);

      const carton = new THREE.Mesh(
        cartonGeo,
        getMat(cartonColors[i % cartonColors.length], 0.82, 0.04)
      );
      carton.position.set(px, 0.29 * s, pz);
      carton.castShadow = true;
      group.add(carton);

      if (i % 2 === 0) {
        const topBox = new THREE.Mesh(
          cartonTopGeo,
          getMat(0xfde68a, 0.78, 0.04)
        );
        topBox.position.set(px, 0.55 * s, pz);
        group.add(topBox);
      }
    }
  } else if (type === 'ind_fdi') {
    group.add(getContactShadowMesh(2.1 * s));
    const capacityRatio = computeTileCapacityRatio(
      tile,
      visualCtx.utilityLoadPercent
    );
    const fdiLedMat = getFdiLedMaterial();

    // Khuôn viên công nghệ cao lát đá tối màu
    const campusPad = new THREE.Mesh(
      getCachedGeometry('fdi_campus_pad', () =>
        new THREE.BoxGeometry(3.8 * s, 0.08 * s, 3.8 * s)
      ),
      getMat(0x334155, 0.65, 0.25)
    );
    campusPad.position.set(0, 0.04 * s, 0);
    campusPad.receiveShadow = true;
    group.add(campusPad);

    // Khối nhà chính kiến trúc kính xanh hiện đại
    const cleanroom = new THREE.Mesh(
      getCachedGeometry('fdi_cleanroom_body', () =>
        new THREE.BoxGeometry(2.45 * s, 1.62 * s, 1.98 * s)
      ),
      getMat(0xf8fafc, 0.25, 0.45)
    );
    cleanroom.position.set(-0.48 * s, 0.89 * s, -0.45 * s);
    cleanroom.castShadow = true;
    cleanroom.receiveShadow = true;
    group.add(cleanroom);

    // Vỏ kính xanh phản quang bao quanh khối chính
    const blueGlassWrap = new THREE.Mesh(
      getCachedGeometry('fdi_glass_wrap', () =>
        new THREE.BoxGeometry(2.52 * s, 0.96 * s, 2.04 * s)
      ),
      getMat(0x0284c7, 0.1, 0.92, 0x0369a1, 0.28)
    );
    blueGlassWrap.position.set(-0.48 * s, 0.96 * s, -0.45 * s);
    group.add(blueGlassWrap);

    // Dải đèn LED phát sáng ban đêm viền mái khối chính & mặt tiền
    const ledRoofBand = new THREE.Mesh(
      getCachedGeometry('fdi_led_roof_band', () =>
        new THREE.BoxGeometry(2.56 * s, 0.09 * s, 2.08 * s)
      ),
      fdiLedMat
    );
    ledRoofBand.position.set(-0.48 * s, 1.66 * s, -0.45 * s);
    group.add(ledRoofBand);

    const ledVerticalGeo = getCachedGeometry('fdi_led_vertical', () =>
      new THREE.BoxGeometry(0.07 * s, 1.48 * s, 0.06 * s)
    );
    for (let v = 0; v < 2; v++) {
      const strip = new THREE.Mesh(ledVerticalGeo, fdiLedMat);
      strip.position.set((-1.52 + v * 2.08) * s, 0.88 * s, 0.56 * s);
      group.add(strip);
    }

    // Tháp R&D hình trụ kính hiện đại + vòng đèn LED trên đỉnh
    const rdTower = new THREE.Mesh(
      getCachedGeometry('fdi_rd_tower', () =>
        new THREE.CylinderGeometry(0.62 * s, 0.72 * s, 2.95 * s, 16)
      ),
      getHighriseFacadeMaterial('com_office', maxAnisotropy)
    );
    rdTower.position.set(1.02 * s, 1.54 * s, -0.78 * s);
    rdTower.castShadow = true;
    group.add(rdTower);

    const towerLedCrown = new THREE.Mesh(
      getCachedGeometry('fdi_tower_led_crown', () =>
        new THREE.CylinderGeometry(0.65 * s, 0.65 * s, 0.1 * s, 16)
      ),
      fdiLedMat
    );
    towerLedCrown.position.set(1.02 * s, 2.98 * s, -0.78 * s);
    group.add(towerLedCrown);

    // Dàn pin năng lượng mặt trời trên mái
    const solarArray = new THREE.Mesh(
      getCachedGeometry('fdi_solar_array', () =>
        new THREE.BoxGeometry(1.65 * s, 0.08 * s, 1.38 * s)
      ),
      getMat(0x1e3a8a, 0.18, 0.84)
    );
    solarArray.position.set(-0.52 * s, 1.76 * s, -0.45 * s);
    group.add(solarArray);

    // Bãi đỗ ô tô kỹ sư phía trước bên trái (vạch kẻ + xe ô tô đỗ)
    const parkingLot = new THREE.Mesh(
      getCachedGeometry('fdi_parking_pad', () =>
        new THREE.BoxGeometry(1.85 * s, 0.03 * s, 0.96 * s)
      ),
      getMat(0x1e293b, 0.82, 0.1)
    );
    parkingLot.position.set(-0.82 * s, 0.095 * s, 1.24 * s);
    group.add(parkingLot);

    const visibleCars =
      capacityRatio <= 0 ? 0 : Math.max(1, Math.round(capacityRatio * 4));
    const carBodyGeo = getCachedGeometry('fdi_parked_car_body', () =>
      new THREE.BoxGeometry(0.24 * s, 0.13 * s, 0.44 * s)
    );
    const carCabinGeo = getCachedGeometry('fdi_parked_car_cabin', () =>
      new THREE.BoxGeometry(0.2 * s, 0.1 * s, 0.24 * s)
    );
    const carColors = [0xf8fafc, 0x38bdf8, 0x94a3b8, 0xef4444];
    for (let c = 0; c < visibleCars; c++) {
      const cx = (-1.45 + c * 0.42) * s;
      const cz = 1.24 * s;
      const carBody = new THREE.Mesh(
        carBodyGeo,
        getMat(carColors[c % carColors.length], 0.28, 0.65)
      );
      carBody.position.set(cx, 0.18 * s, cz);
      carBody.castShadow = true;
      group.add(carBody);

      const carCabin = new THREE.Mesh(
        carCabinGeo,
        getMat(0x0f172a, 0.15, 0.85)
      );
      carCabin.position.set(cx, 0.28 * s, cz - 0.02 * s);
      group.add(carCabin);
    }

    // Bãi Container xuất khẩu công nghệ cao phía trước bên phải (ẩn/hiện theo công suất)
    const visibleExportContainers =
      capacityRatio <= 0 ? 0 : Math.max(1, Math.round(capacityRatio * 5));
    const exportContGeo = getCachedGeometry('fdi_export_container', () =>
      new THREE.BoxGeometry(0.68 * s, 0.32 * s, 0.32 * s)
    );
    const exportSlots: { x: number; y: number; z: number; color: number }[] = [
      { x: 0.72 * s, y: 0.24 * s, z: 0.92 * s, color: 0x0284c7 },
      { x: 1.46 * s, y: 0.24 * s, z: 0.92 * s, color: 0xf8fafc },
      { x: 0.72 * s, y: 0.24 * s, z: 1.36 * s, color: 0x0ea5e9 },
      { x: 1.46 * s, y: 0.24 * s, z: 1.36 * s, color: 0x14b8a6 },
      { x: 1.08 * s, y: 0.57 * s, z: 1.14 * s, color: 0x0369a1 },
    ];
    for (let i = 0; i < visibleExportContainers; i++) {
      const slot = exportSlots[i];
      const box = new THREE.Mesh(
        exportContGeo,
        getMat(slot.color, 0.32, 0.48)
      );
      box.position.set(slot.x, slot.y, slot.z);
      box.castShadow = true;
      group.add(box);
    }
  } else if (type === 'pub_admin') {
    group.add(getContactShadowMesh(2.0 * s));
    const redRoofMat = getRedTileRoofMat(maxAnisotropy);
    const mainBlock = new THREE.Mesh(
      new THREE.BoxGeometry(3.2 * s, 1.6 * s, 2.0 * s),
      getMat(0xfef08a, 0.72, 0.08)
    );
    mainBlock.position.set(0, 0.8 * s, -0.3 * s);
    mainBlock.castShadow = true;
    mainBlock.receiveShadow = true;
    group.add(mainBlock);

    const redRoof = new THREE.Mesh(
      new THREE.ConeGeometry(2.22 * s, 0.78 * s, 4),
      redRoofMat
    );
    redRoof.rotation.y = Math.PI / 4;
    redRoof.position.set(0, 1.96 * s, -0.3 * s);
    redRoof.castShadow = true;
    group.add(redRoof);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04 * s, 0.06 * s, 2.8 * s, 8),
      getMat(0xe2e8f0, 0.2, 0.85)
    );
    pole.position.set(0, 1.4 * s, 1.35 * s);
    group.add(pole);

    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.65 * s, 0.42 * s, 0.04 * s),
      getMat(0xef4444, 0.4, 0.1, 0xdc2626, 0.35)
    );
    flag.position.set(0.32 * s, 2.55 * s, 1.35 * s);
    group.add(flag);
  } else if (type === 'pub_edu_med' || type === 'pub_hospital') {
    group.add(getContactShadowMesh(2.0 * s));
    const wingA = new THREE.Mesh(
      new THREE.BoxGeometry(3.1 * s, 2.2 * s, 1.3 * s),
      getMat(0xf8fafc, 0.55, 0.15)
    );
    wingA.position.set(0, 1.1 * s, -0.3 * s);
    wingA.castShadow = true;
    group.add(wingA);

    const wingB = new THREE.Mesh(
      new THREE.BoxGeometry(1.4 * s, 2.5 * s, 2.8 * s),
      getMat(0xe0f2fe, 0.45, 0.25)
    );
    wingB.position.set(0, 1.25 * s, 0);
    wingB.castShadow = true;
    group.add(wingB);

    const crossH = new THREE.Mesh(
      new THREE.BoxGeometry(0.75 * s, 0.24 * s, 0.2 * s),
      getMat(0xef4444, 0.3, 0.2, 0xef4444, 0.65)
    );
    crossH.position.set(0, 2.75 * s, 0.8 * s);
    group.add(crossH);

    const crossV = new THREE.Mesh(
      new THREE.BoxGeometry(0.24 * s, 0.75 * s, 0.2 * s),
      getMat(0xef4444, 0.3, 0.2, 0xef4444, 0.65)
    );
    crossV.position.set(0, 2.75 * s, 0.8 * s);
    group.add(crossV);
  } else if (type === 'priv_hospital') {
    group.add(getContactShadowMesh(2.1 * s));
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(3.2 * s, 1.1 * s, 2.6 * s),
      getMat(0xf1f5f9, 0.35, 0.35)
    );
    podium.position.set(0, 0.55 * s, 0);
    podium.castShadow = true;
    group.add(podium);

    const glassTower = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15 * s, 1.25 * s, 3.2 * s, 12),
      getHighriseFacadeMaterial('com_mall', maxAnisotropy)
    );
    glassTower.position.set(0, 1.95 * s, -0.15 * s);
    glassTower.castShadow = true;
    group.add(glassTower);

    const helipad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95 * s, 0.95 * s, 0.1 * s, 16),
      getMat(0x10b981, 0.4, 0.3, 0x10b981, 0.45)
    );
    helipad.position.set(0, 3.6 * s, -0.15 * s);
    group.add(helipad);

    const crossH = new THREE.Mesh(
      new THREE.BoxGeometry(0.75 * s, 0.22 * s, 0.2 * s),
      getMat(0x10b981, 0.2, 0.3, 0x10b981, 0.65)
    );
    crossH.position.set(0, 3.95 * s, 0.65 * s);
    group.add(crossH);

    const crossV = new THREE.Mesh(
      new THREE.BoxGeometry(0.22 * s, 0.75 * s, 0.2 * s),
      getMat(0x10b981, 0.2, 0.3, 0x10b981, 0.65)
    );
    crossV.position.set(0, 3.95 * s, 0.65 * s);
    group.add(crossV);
  } else if (type === 'pub_school') {
    group.add(getContactShadowMesh(2.0 * s));
    const redRoofMat = getRedTileRoofMat(maxAnisotropy);
    const mainHall = new THREE.Mesh(
      new THREE.BoxGeometry(3.2 * s, 1.55 * s, 1.2 * s),
      getMat(0xfde047, 0.7, 0.08)
    );
    mainHall.position.set(0, 0.775 * s, -0.75 * s);
    mainHall.castShadow = true;
    group.add(mainHall);

    // Mái ngói đỏ Việt Nam vát nghiêng cho trường học công lập
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(2.3 * s, 0.58 * s, 4),
      redRoofMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.05, 1, 0.48);
    roof.position.set(0, 1.82 * s, -0.75 * s);
    roof.castShadow = true;
    group.add(roof);

    for (const side of [-1, 1]) {
      const sideWing = new THREE.Mesh(
        new THREE.BoxGeometry(0.95 * s, 1.35 * s, 1.8 * s),
        getMat(0xfef08a, 0.7, 0.08)
      );
      sideWing.position.set(side * 1.12 * s, 0.675 * s, 0.35 * s);
      sideWing.castShadow = true;
      group.add(sideWing);

      const wingRoof = new THREE.Mesh(
        new THREE.BoxGeometry(1.04 * s, 0.18 * s, 1.88 * s),
        redRoofMat
      );
      wingRoof.position.set(side * 1.12 * s, 1.42 * s, 0.35 * s);
      group.add(wingRoof);
    }

    const flagPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04 * s, 0.05 * s, 2.2 * s, 8),
      getMat(0xe2e8f0, 0.25, 0.8)
    );
    flagPole.position.set(0, 1.1 * s, 0.55 * s);
    group.add(flagPole);
  } else if (type === 'priv_school') {
    group.add(getContactShadowMesh(2.1 * s));
    const campusBase = new THREE.Mesh(
      new THREE.BoxGeometry(3.3 * s, 1.3 * s, 2.5 * s),
      getMat(0xf8fafc, 0.35, 0.35)
    );
    campusBase.position.set(0, 0.65 * s, -0.2 * s);
    campusBase.castShadow = true;
    group.add(campusBase);

    const atrium = new THREE.Mesh(
      new THREE.BoxGeometry(2.1 * s, 2.35 * s, 1.6 * s),
      getHighriseFacadeMaterial('com_mall', maxAnisotropy)
    );
    atrium.position.set(-0.35 * s, 1.45 * s, -0.25 * s);
    atrium.castShadow = true;
    group.add(atrium);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.72 * s, 14, 12),
      getMat(0xf59e0b, 0.25, 0.65, 0xd97706, 0.35)
    );
    dome.position.set(0.85 * s, 1.65 * s, 0.35 * s);
    group.add(dome);
  } else if (type === 'pub_security') {
    group.add(getContactShadowMesh(1.9 * s));
    const station = new THREE.Mesh(
      new THREE.BoxGeometry(2.8 * s, 1.4 * s, 2.2 * s),
      getMat(0xfef3c7, 0.65, 0.15)
    );
    station.position.set(0, 0.7 * s, 0);
    station.castShadow = true;
    group.add(station);

    const watchTower = new THREE.Mesh(
      new THREE.BoxGeometry(0.85 * s, 2.8 * s, 0.85 * s),
      getMat(0xdc2626, 0.45, 0.25)
    );
    watchTower.position.set(0.85 * s, 1.4 * s, -0.45 * s);
    watchTower.castShadow = true;
    group.add(watchTower);
  } else if (type === 'park') {
    group.add(getContactShadowMesh(2.0 * s));
    const lawn = new THREE.Mesh(
      getCachedGeometry('park_lawn_pad', () =>
        new THREE.BoxGeometry(3.75 * s, 0.08 * s, 3.75 * s)
      ),
      getMat(0x22c55e, 0.86, 0.04)
    );
    lawn.position.set(0, 0.04 * s, 0);
    lawn.receiveShadow = true;
    group.add(lawn);

    const pathMat = getMat(0xd6d3d1, 0.78, 0.08);
    const pathNS = new THREE.Mesh(
      getCachedGeometry('park_path_ns', () =>
        new THREE.BoxGeometry(0.62 * s, 0.095 * s, 3.68 * s)
      ),
      pathMat
    );
    pathNS.position.set(0, 0.05 * s, 0);
    group.add(pathNS);

    const pathWE = new THREE.Mesh(
      getCachedGeometry('park_path_we', () =>
        new THREE.BoxGeometry(3.68 * s, 0.095 * s, 0.62 * s)
      ),
      pathMat
    );
    pathWE.position.set(0, 0.05 * s, 0);
    group.add(pathWE);

    // Đài phun nước trung tâm
    const fountainRim = new THREE.Mesh(
      getCachedGeometry('park_fountain_rim', () =>
        new THREE.CylinderGeometry(0.76 * s, 0.84 * s, 0.24 * s, 16)
      ),
      getMat(0xe2e8f0, 0.55, 0.15)
    );
    fountainRim.position.set(0, 0.14 * s, 0);
    fountainRim.castShadow = true;
    group.add(fountainRim);

    const fountainWater = new THREE.Mesh(
      getCachedGeometry('park_fountain_water', () =>
        new THREE.CylinderGeometry(0.62 * s, 0.62 * s, 0.26 * s, 16)
      ),
      getMat(0x38bdf8, 0.14, 0.72)
    );
    fountainWater.position.set(0, 0.15 * s, 0);
    group.add(fountainWater);

    const fountainPillar = new THREE.Mesh(
      getCachedGeometry('park_fountain_pillar', () =>
        new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 0.56 * s, 10)
      ),
      getMat(0xf8fafc, 0.42, 0.25)
    );
    fountainPillar.position.set(0, 0.42 * s, 0);
    group.add(fountainPillar);

    // Cây xanh tán tròn nhiều tầng & ghế đá công viên
    const parkTrees: [number, number, number][] = [
      [-1.18 * s, -1.15 * s, 1.05],
      [1.18 * s, -1.12 * s, 0.92],
      [-1.15 * s, 1.15 * s, 0.95],
      [1.15 * s, 1.18 * s, 1.0],
    ];
    parkTrees.forEach(([tx, tz, sc], idx) => {
      addRoundedCanopyTree(group, tx, tz, s, sc, tile.x + tile.z + idx);
    });

    const benchGeo = getCachedGeometry('park_bench', () =>
      new THREE.BoxGeometry(0.55 * s, 0.14 * s, 0.2 * s)
    );
    const benchMat = getMat(0x92400e, 0.75, 0.08);
    for (const [bx, bz] of [
      [0.85 * s, 0.44 * s],
      [-0.85 * s, -0.44 * s],
    ]) {
      const bench = new THREE.Mesh(benchGeo, benchMat);
      bench.position.set(bx, 0.14 * s, bz);
      group.add(bench);
    }
  } else if (type === 'clinic') {
    // BLD01: Bưu Điện & Dịch Vụ Công — tường vàng kem, mái/viền đỏ đặc trưng,
    // tháp đồng hồ mặt trước (không dùng chữ thập đỏ y tế để tránh trùng Bệnh viện).
    group.add(getContactShadowMesh(1.95 * s));
    const baseApron = new THREE.Mesh(
      getCachedGeometry('clinic_apron', () =>
        new THREE.BoxGeometry(3.5 * s, 0.08 * s, 3.5 * s)
      ),
      getMat(0xd6d3d1, 0.82, 0.08)
    );
    baseApron.position.set(0, 0.04 * s, 0);
    baseApron.receiveShadow = true;
    group.add(baseApron);

    const mainBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.65 * s, 1.55 * s, 2.05 * s),
      getMat(0xfef3c7, 0.62, 0.08)
    );
    mainBody.position.set(0, 0.85 * s, -0.25 * s);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    group.add(mainBody);

    // Mái đỏ đặc trưng của Bưu điện Việt Nam
    const postRoof = new THREE.Mesh(
      new THREE.BoxGeometry(2.9 * s, 0.2 * s, 2.25 * s),
      getMat(0xb91c1c, 0.42, 0.18)
    );
    postRoof.position.set(0, 1.72 * s, -0.25 * s);
    postRoof.castShadow = true;
    group.add(postRoof);

    const trimBand = new THREE.Mesh(
      new THREE.BoxGeometry(2.72 * s, 0.18 * s, 2.12 * s),
      getMat(0xdc2626, 0.4, 0.2)
    );
    trimBand.position.set(0, 1.52 * s, -0.25 * s);
    group.add(trimBand);

    // Cửa chính + dải cửa sổ phát sáng ấm
    const winBand = new THREE.Mesh(
      new THREE.BoxGeometry(2.2 * s, 0.38 * s, 2.1 * s),
      getWarmNightWindowMaterial()
    );
    winBand.position.set(0, 1.12 * s, -0.25 * s);
    group.add(winBand);

    // Tháp đồng hồ mặt trước
    const clockTower = new THREE.Mesh(
      getCachedGeometry('clinic_clock_tower', () =>
        new THREE.BoxGeometry(0.56 * s, 1.05 * s, 0.4 * s)
      ),
      getMat(0xfef9c3, 0.6, 0.1)
    );
    clockTower.position.set(0, 2.15 * s, 0.92 * s);
    clockTower.castShadow = true;
    group.add(clockTower);

    const clockFace = new THREE.Mesh(
      getCachedGeometry('clinic_clock_face', () =>
        new THREE.CircleGeometry(0.2 * s, 24)
      ),
      getMat(0xffffff, 0.35, 0.1, 0xfef3c7, 0.45)
    );
    clockFace.position.set(0, 2.24 * s, 1.13 * s);
    group.add(clockFace);

    const clockHandMat = getMat(0x1f2937, 0.5, 0.1);
    const clockHandH = new THREE.Mesh(
      new THREE.BoxGeometry(0.2 * s, 0.03 * s, 0.02 * s),
      clockHandMat
    );
    clockHandH.position.set(0.05 * s, 2.24 * s, 1.14 * s);
    group.add(clockHandH);
    const clockHandV = new THREE.Mesh(
      new THREE.BoxGeometry(0.03 * s, 0.15 * s, 0.02 * s),
      clockHandMat
    );
    clockHandV.position.set(0, 2.29 * s, 1.14 * s);
    group.add(clockHandV);

    const towerRoof = new THREE.Mesh(
      getCachedGeometry('clinic_tower_roof', () => {
        const g = new THREE.ConeGeometry(0.4 * s, 0.36 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      getMat(0xb91c1c, 0.42, 0.18)
    );
    towerRoof.position.set(0, 2.78 * s, 0.92 * s);
    towerRoof.castShadow = true;
    group.add(towerRoof);

    // Hòm thư bưu chính đỏ trước sân
    const mailbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.26 * s, 0.42 * s, 0.24 * s),
      getMat(0xdc2626, 0.4, 0.2)
    );
    mailbox.position.set(-1.05 * s, 0.24 * s, 1.05 * s);
    mailbox.castShadow = true;
    group.add(mailbox);
    const mailboxSlot = new THREE.Mesh(
      new THREE.BoxGeometry(0.18 * s, 0.05 * s, 0.03 * s),
      getMat(0x111827, 0.6, 0.05)
    );
    mailboxSlot.position.set(-1.05 * s, 0.36 * s, 1.18 * s);
    group.add(mailboxSlot);
  } else if (type === 'community') {
    group.add(getContactShadowMesh(2.0 * s));
    const redRoofMat = getRedTileRoofMat(maxAnisotropy);
    const courtyard = new THREE.Mesh(
      getCachedGeometry('community_courtyard', () =>
        new THREE.BoxGeometry(3.6 * s, 0.08 * s, 3.6 * s)
      ),
      getMat(0xd6d3d1, 0.82, 0.08)
    );
    courtyard.position.set(0, 0.04 * s, 0);
    courtyard.receiveShadow = true;
    group.add(courtyard);

    const hall = new THREE.Mesh(
      new THREE.BoxGeometry(2.95 * s, 1.38 * s, 1.85 * s),
      getMat(0xfef08a, 0.68, 0.08)
    );
    hall.position.set(0, 0.75 * s, -0.45 * s);
    hall.castShadow = true;
    hall.receiveShadow = true;
    group.add(hall);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(2.18 * s, 0.68 * s, 4),
      redRoofMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.08, 1, 0.72);
    roof.position.set(0, 1.76 * s, -0.45 * s);
    roof.castShadow = true;
    group.add(roof);

    const hallWindows = new THREE.Mesh(
      new THREE.BoxGeometry(2.35 * s, 0.46 * s, 1.9 * s),
      getWarmNightWindowMaterial()
    );
    hallWindows.position.set(0, 0.78 * s, -0.45 * s);
    group.add(hallWindows);

    // Hàng cột hiên Nhà Văn hóa
    const colGeo = getCachedGeometry('community_pillar', () =>
      new THREE.CylinderGeometry(0.08 * s, 0.09 * s, 1.25 * s, 8)
    );
    const colMat = getMat(0xb91c1c, 0.55, 0.15);
    for (const cx of [-1.15 * s, -0.4 * s, 0.4 * s, 1.15 * s]) {
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(cx, 0.68 * s, 0.55 * s);
      group.add(col);
    }

    // Cột cờ sân Nhà Văn hóa
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035 * s, 0.05 * s, 2.3 * s, 8),
      getMat(0xe2e8f0, 0.22, 0.85)
    );
    pole.position.set(-1.25 * s, 1.15 * s, 1.28 * s);
    group.add(pole);

    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.55 * s, 0.36 * s, 0.04 * s),
      getMat(0xef4444, 0.42, 0.08, 0xdc2626, 0.3)
    );
    flag.position.set(-0.98 * s, 2.1 * s, 1.28 * s);
    group.add(flag);
  } else if (type === 'infra_train_station') {
    group.add(getContactShadowMesh(2.15 * s));
    const platformApron = new THREE.Mesh(
      getCachedGeometry('train_station_apron', () =>
        new THREE.BoxGeometry(3.85 * s, 0.14 * s, 3.85 * s)
      ),
      getMat(0x475569, 0.8, 0.18)
    );
    platformApron.position.set(0, 0.07 * s, 0);
    platformApron.receiveShadow = true;
    group.add(platformApron);

    // Hai tuyến ray thép + tà vẹt gỗ chạy dọc ke ga
    const railMat = getMat(0xcbd5e1, 0.22, 0.9);
    const sleeperMat = getMat(0x78350f, 0.85, 0.06);
    for (let i = -3; i <= 3; i++) {
      const sleeper = new THREE.Mesh(
        getCachedGeometry('train_sleeper', () =>
          new THREE.BoxGeometry(0.18 * s, 0.05 * s, 1.28 * s)
        ),
        sleeperMat
      );
      sleeper.position.set(i * 0.52 * s, 0.16 * s, 0.95 * s);
      group.add(sleeper);
    }
    for (const rz of [0.65 * s, 1.25 * s]) {
      const rail = new THREE.Mesh(
        getCachedGeometry('train_rail_bar', () =>
          new THREE.BoxGeometry(3.82 * s, 0.08 * s, 0.07 * s)
        ),
        railMat
      );
      rail.position.set(0, 0.2 * s, rz);
      group.add(rail);
    }

    // Nhà ga bán vé chính + dải cửa sổ sáng
    const stationHall = new THREE.Mesh(
      new THREE.BoxGeometry(3.2 * s, 1.55 * s, 1.55 * s),
      getMat(0xf1f5f9, 0.42, 0.25)
    );
    stationHall.position.set(0, 0.88 * s, -0.78 * s);
    stationHall.castShadow = true;
    stationHall.receiveShadow = true;
    group.add(stationHall);

    const hallGlass = new THREE.Mesh(
      new THREE.BoxGeometry(2.7 * s, 0.65 * s, 1.62 * s),
      getHighriseFacadeMaterial('com_mall', maxAnisotropy)
    );
    hallGlass.position.set(0, 0.92 * s, -0.78 * s);
    group.add(hallGlass);

    // Mái vòm thép-kính cong phủ ke ga
    const archRoof = new THREE.Mesh(
      getCachedGeometry('train_arch_roof', () => {
        const g = new THREE.CylinderGeometry(
          1.35 * s,
          1.35 * s,
          3.45 * s,
          16,
          1,
          false,
          0,
          Math.PI
        );
        g.rotateZ(Math.PI / 2);
        return g;
      }),
      getMat(0x0284c7, 0.2, 0.62)
    );
    archRoof.scale.set(1, 0.55, 1.15);
    archRoof.position.set(0, 1.68 * s, -0.1 * s);
    archRoof.castShadow = true;
    group.add(archRoof);

    // Tháp đồng hồ & đèn tín hiệu giao thương liên vùng
    const clockTower = new THREE.Mesh(
      new THREE.BoxGeometry(0.62 * s, 2.85 * s, 0.62 * s),
      getMat(0x1e293b, 0.35, 0.55)
    );
    clockTower.position.set(-1.38 * s, 1.5 * s, -1.18 * s);
    clockTower.castShadow = true;
    group.add(clockTower);

    const clockSignal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22 * s, 0.22 * s, 0.66 * s, 12),
      getMat(0xf59e0b, 0.2, 0.3, 0xf59e0b, 0.9)
    );
    clockSignal.rotation.x = Math.PI / 2;
    clockSignal.position.set(-1.38 * s, 2.58 * s, -1.18 * s);
    group.add(clockSignal);
  } else if (type === 'research_institute') {
    group.add(getContactShadowMesh(2.1 * s));
    const researchApron = new THREE.Mesh(
      getCachedGeometry('research_apron', () =>
        new THREE.BoxGeometry(3.7 * s, 0.12 * s, 3.7 * s)
      ),
      getMat(0x334155, 0.78, 0.2)
    );
    researchApron.position.y = 0.06 * s;
    researchApron.receiveShadow = true;
    group.add(researchApron);

    const researchTower = new THREE.Mesh(
      getCachedGeometry('research_tower', () =>
        new THREE.CylinderGeometry(0.9 * s, 1.15 * s, 2.6 * s, 12)
      ),
      getHighriseFacadeMaterial('com_office', maxAnisotropy)
    );
    researchTower.position.set(-0.55 * s, 1.42 * s, -0.35 * s);
    researchTower.castShadow = true;
    researchTower.receiveShadow = true;
    group.add(researchTower);

    const observatoryDome = new THREE.Mesh(
      getCachedGeometry('research_dome', () =>
        new THREE.SphereGeometry(0.82 * s, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)
      ),
      getMat(0x4f46e5, 0.28, 0.58)
    );
    observatoryDome.position.set(-0.55 * s, 2.72 * s, -0.35 * s);
    observatoryDome.castShadow = true;
    group.add(observatoryDome);

    const telescopeTube = new THREE.Mesh(
      getCachedGeometry('research_telescope', () =>
        new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 1.1 * s, 10)
      ),
      getMat(0xe2e8f0, 0.35, 0.7)
    );
    telescopeTube.rotation.z = Math.PI / 3.2;
    telescopeTube.position.set(-0.2 * s, 3.15 * s, -0.35 * s);
    group.add(telescopeTube);

    const labWing = new THREE.Mesh(
      getCachedGeometry('research_lab_wing', () =>
        new THREE.BoxGeometry(1.5 * s, 0.95 * s, 2.5 * s)
      ),
      getMat(0xe0e7ff, 0.42, 0.28)
    );
    labWing.position.set(1.02 * s, 0.54 * s, 0.15 * s);
    labWing.castShadow = true;
    labWing.receiveShadow = true;
    group.add(labWing);

    // Dàn pin mặt trời trên mái cánh phòng thí nghiệm
    const solarMat = getMat(0x1d4ed8, 0.22, 0.82);
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Mesh(
        getCachedGeometry('research_solar_panel', () =>
          new THREE.BoxGeometry(0.36 * s, 0.04 * s, 1.9 * s)
        ),
        solarMat
      );
      panel.position.set((0.68 + i * 0.36) * s, 1.04 * s, 0.15 * s);
      panel.rotation.z = 0.16;
      group.add(panel);
    }
  } else if (type === 'national_university') {
    group.add(getContactShadowMesh(2.35 * s));
    const campusGround = new THREE.Mesh(
      getCachedGeometry('university_campus', () =>
        new THREE.BoxGeometry(3.95 * s, 0.1 * s, 3.95 * s)
      ),
      getMat(0x3f6212, 0.86, 0.04)
    );
    campusGround.position.y = 0.05 * s;
    campusGround.receiveShadow = true;
    group.add(campusGround);

    const mainHall = new THREE.Mesh(
      getCachedGeometry('university_main_hall', () =>
        new THREE.BoxGeometry(2.35 * s, 1.35 * s, 1.55 * s)
      ),
      getMat(0xf8fafc, 0.48, 0.2)
    );
    mainHall.position.set(0, 0.75 * s, -1.0 * s);
    mainHall.castShadow = true;
    mainHall.receiveShadow = true;
    group.add(mainHall);

    const portico = new THREE.Mesh(
      getCachedGeometry('university_portico', () =>
        new THREE.BoxGeometry(1.35 * s, 0.9 * s, 0.42 * s)
      ),
      getMat(0xe2e8f0, 0.5, 0.18)
    );
    portico.position.set(0, 0.5 * s, -0.14 * s);
    group.add(portico);

    for (const sx of [-1, 1]) {
      const columnRow = new THREE.Mesh(
        getCachedGeometry('university_columns', () =>
          new THREE.BoxGeometry(0.16 * s, 1.25 * s, 0.16 * s)
        ),
        getMat(0xf1f5f9, 0.55, 0.1)
      );
      columnRow.position.set(sx * 0.5 * s, 0.68 * s, -0.02 * s);
      group.add(columnRow);

      const wing = new THREE.Mesh(
        getCachedGeometry('university_wing', () =>
          new THREE.BoxGeometry(1.0 * s, 1.05 * s, 2.35 * s)
        ),
        getMat(0x93c5fd, 0.32, 0.45)
      );
      wing.position.set(sx * 1.65 * s, 0.58 * s, 0.35 * s);
      wing.castShadow = true;
      wing.receiveShadow = true;
      group.add(wing);
    }

    const uniTower = new THREE.Mesh(
      getCachedGeometry('university_tower', () =>
        new THREE.BoxGeometry(0.7 * s, 3.1 * s, 0.7 * s)
      ),
      getMat(0x7c3aed, 0.35, 0.35)
    );
    uniTower.position.set(0, 1.6 * s, -1.0 * s);
    uniTower.castShadow = true;
    group.add(uniTower);

    const uniDome = new THREE.Mesh(
      getCachedGeometry('university_dome', () =>
        new THREE.SphereGeometry(0.46 * s, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)
      ),
      getMat(0xfbbf24, 0.3, 0.6)
    );
    uniDome.position.set(0, 3.15 * s, -1.0 * s);
    group.add(uniDome);

    // Hai thảm cỏ & cây cảnh trước sân trường
    for (const sx of [-1, 1]) {
      const lawn = new THREE.Mesh(
        getCachedGeometry('university_lawn', () =>
          new THREE.BoxGeometry(1.3 * s, 0.06 * s, 1.1 * s)
        ),
        getMat(0x4ade80, 0.9, 0.02)
      );
      lawn.position.set(sx * 1.15 * s, 0.12 * s, 1.35 * s);
      group.add(lawn);
    }
    addRoundedCanopyTree(group, -1.45 * s, 1.5 * s, s, 0.85, 7);
    addRoundedCanopyTree(group, 1.45 * s, 1.5 * s, s, 0.85, 11);
  } else if (type === 'util_power_water') {
    group.add(getContactShadowMesh(2.0 * s));
    const isUpgraded = Boolean(tile.isUpgraded);
    const waterBasin = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05 * s, 1.05 * s, 0.55 * s, 16),
      getMat(0x0ea5e9, 0.2, 0.65)
    );
    waterBasin.position.set(-0.7 * s, 0.275 * s, -0.5 * s);
    group.add(waterBasin);

    for (let p = 0; p < 2; p++) {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(1.45 * s, 0.08 * s, 1.1 * s),
        getMat(0x1d4ed8, 0.18, 0.85)
      );
      panel.rotation.x = 0.35;
      panel.position.set(0.85 * s, 0.65 * s, (-0.6 + p * 1.35) * s);
      panel.castShadow = true;
      group.add(panel);
    }

    if (isUpgraded) {
      // IE01 Nhà máy Điện Nước (1.000 hộ): Bồn nước trụ lớn + Trạm biến áp + Tháp điện cao thế
      const tankPedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42 * s, 0.52 * s, 0.9 * s, 12),
        getMat(0x64748b, 0.7, 0.25)
      );
      tankPedestal.position.set(-0.7 * s, 0.85 * s, -0.5 * s);
      group.add(tankPedestal);

      const waterTowerTank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.82 * s, 0.82 * s, 0.85 * s, 16),
        getMat(0xe2e8f0, 0.32, 0.45)
      );
      waterTowerTank.position.set(-0.7 * s, 1.65 * s, -0.5 * s);
      waterTowerTank.castShadow = true;
      group.add(waterTowerTank);

      const towerStripe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.84 * s, 0.84 * s, 0.18 * s, 16),
        getMat(0x0284c7, 0.3, 0.4)
      );
      towerStripe.position.set(-0.7 * s, 1.65 * s, -0.5 * s);
      group.add(towerStripe);

      // Tháp cột điện cao thế khung thép
      const pylonMat = getMat(0x94a3b8, 0.35, 0.78);
      const legOffsets: [number, number][] = [
        [-0.25, -0.25],
        [0.25, -0.25],
        [-0.25, 0.25],
        [0.25, 0.25],
      ];
      for (const [lx, lz] of legOffsets) {
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04 * s, 0.08 * s, 3.1 * s, 6),
          pylonMat
        );
        leg.position.set((0.85 + lx * 0.65) * s, 1.55 * s, (0.75 + lz * 0.65) * s);
        leg.castShadow = true;
        group.add(leg);
      }

      const armLower = new THREE.Mesh(
        new THREE.BoxGeometry(1.15 * s, 0.07 * s, 0.14 * s),
        pylonMat
      );
      armLower.position.set(0.85 * s, 2.35 * s, 0.75 * s);
      group.add(armLower);

      const armUpper = new THREE.Mesh(
        new THREE.BoxGeometry(0.85 * s, 0.07 * s, 0.12 * s),
        pylonMat
      );
      armUpper.position.set(0.85 * s, 2.85 * s, 0.75 * s);
      group.add(armUpper);

      const topBeacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.11 * s, 8, 8),
        getMat(0xef4444, 0.2, 0.3, 0xef4444, 1.2)
      );
      topBeacon.position.set(0.85 * s, 3.18 * s, 0.75 * s);
      group.add(topBeacon);

      const transformer = new THREE.Mesh(
        new THREE.BoxGeometry(0.88 * s, 0.7 * s, 0.75 * s),
        getMat(0x334155, 0.5, 0.6)
      );
      transformer.position.set(-0.85 * s, 0.35 * s, 0.95 * s);
      transformer.castShadow = true;
      group.add(transformer);
    }
  } else if (type === 'showbiz_stadium') {
    group.add(getContactShadowMesh(2.15 * s));
    const stadiumBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75 * s, 1.45 * s, 1.25 * s, 20, 1, true),
      getMat(0xe2e8f0, 0.45, 0.35)
    );
    stadiumBowl.position.set(0, 0.625 * s, 0);
    stadiumBowl.castShadow = true;
    group.add(stadiumBowl);

    const pitch = new THREE.Mesh(
      new THREE.CylinderGeometry(1.38 * s, 1.38 * s, 0.12 * s, 20),
      getMat(0x22c55e, 0.75, 0.05)
    );
    pitch.position.set(0, 0.06 * s, 0);
    group.add(pitch);

    const archRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.65 * s, 0.12 * s, 8, 24),
      getMat(0xf59e0b, 0.25, 0.75, 0xf59e0b, 0.75)
    );
    archRing.rotation.x = Math.PI / 2;
    archRing.position.set(0, 1.32 * s, 0);
    group.add(archRing);
  } else if (
    type === 'road_alley' ||
    type === 'road_urban' ||
    type === 'road_ring' ||
    type === 'road_highway'
  ) {
    // GV-05: Ưu tiên dựng Cầu bắc qua sông khi ô nằm trên lòng sông (elevation === -1)
    if (bridgeCtx?.isBridgeTile) {
      if (type === 'road_alley') {
        buildAlleyCivicRiverBridge(group, roadConn, bridgeCtx, s);
      } else {
        buildCableStayedRiverBridge(
          group,
          roadConn,
          bridgeCtx,
          type === 'road_highway' || type === 'road_ring',
          maxAnisotropy,
          s
        );
      }
    } else if (
      bridgeCtx &&
      (bridgeCtx.northBridge ||
        bridgeCtx.southBridge ||
        bridgeCtx.westBridge ||
        bridgeCtx.eastBridge)
    ) {
      // GV-05: Ô đường ven bờ tiếp giáp trực tiếp với ít nhất 1 ô cầu trên sông -> dựng đường dẫn dốc nghiêng
      buildShoreBridgeApproachRamp(
        group,
        type,
        roadConn,
        bridgeCtx,
        maxAnisotropy,
        s
      );
    } else if (type === 'road_alley') {
      if (
        bridgeCtx &&
        (bridgeCtx.northHighway ||
          bridgeCtx.southHighway ||
          bridgeCtx.westHighway ||
          bridgeCtx.eastHighway)
      ) {
        buildHighwayTransitionRamp(
          group,
          type,
          roadConn,
          bridgeCtx,
          maxAnisotropy,
          s
        );
      }
      const alleyMat = getMat(0xa88b67, 0.9, 0.02);
      const centerHub = new THREE.Mesh(
        new THREE.BoxGeometry(1.65 * s, 0.08 * s, 1.65 * s),
        alleyMat
      );
      centerHub.position.y = 0.04 * s;
      group.add(centerHub);

      const hasAny =
        roadConn.north || roadConn.south || roadConn.west || roadConn.east;
      const fallbackEW = !hasAny && roadConn.orientation === 'EW';
      const fallbackNS = !hasAny && !fallbackEW;
      const n = roadConn.north || fallbackNS;
      const so = roadConn.south || fallbackNS;
      const w = roadConn.west || fallbackEW;
      const e = roadConn.east || fallbackEW;

      if (n) {
        const armN = new THREE.Mesh(
          new THREE.BoxGeometry(1.65 * s, 0.08 * s, 1.45 * s),
          alleyMat
        );
        armN.position.set(0, 0.04 * s, -1.3 * s);
        group.add(armN);
      }
      if (so) {
        const armS = new THREE.Mesh(
          new THREE.BoxGeometry(1.65 * s, 0.08 * s, 1.45 * s),
          alleyMat
        );
        armS.position.set(0, 0.04 * s, 1.3 * s);
        group.add(armS);
      }
      if (w) {
        const armW = new THREE.Mesh(
          new THREE.BoxGeometry(1.45 * s, 0.08 * s, 1.65 * s),
          alleyMat
        );
        armW.position.set(-1.3 * s, 0.04 * s, 0);
        group.add(armW);
      }
      if (e) {
        const armE = new THREE.Mesh(
          new THREE.BoxGeometry(1.45 * s, 0.08 * s, 1.65 * s),
          alleyMat
        );
        armE.position.set(1.3 * s, 0.04 * s, 0);
        group.add(armE);
      }
    } else if (type === 'road_urban' || type === 'road_ring') {
      if (
        bridgeCtx &&
        (bridgeCtx.northHighway ||
          bridgeCtx.southHighway ||
          bridgeCtx.westHighway ||
          bridgeCtx.eastHighway)
      ) {
        buildHighwayTransitionRamp(
          group,
          type,
          roadConn,
          bridgeCtx,
          maxAnisotropy,
          s
        );
      }
      const isRing = type === 'road_ring';
      const roadMat = getRoadSurfaceMat(roadConn, isRing, maxAnisotropy);
      const road = new THREE.Mesh(
        new THREE.BoxGeometry(
          TILE_WORLD_SIZE,
          isRing ? 0.14 * s : 0.1 * s,
          TILE_WORLD_SIZE
        ),
        roadMat
      );
      road.position.y = isRing ? 0.07 * s : 0.05 * s;
      road.receiveShadow = true;
      group.add(road);

      // Cột đèn đường dọc theo road_urban và road_ring
      addRoadStreetlightPost(
        group,
        isRing ? 0 : 1.52 * s,
        0.1 * s,
        isRing ? 0 : -1.1 * s,
        s,
        -1
      );

      if (isRing) {
        const median = new THREE.Mesh(
          new THREE.BoxGeometry(0.28 * s, 0.18 * s, 0.28 * s),
          getMat(0x16a34a, 0.7, 0.1)
        );
        median.position.set(0, 0.16 * s, 0);
        group.add(median);
      } else if (type === 'road_urban' && tile.isFlagBoulevard) {
        addFlagBoulevardDecor(group, roadConn, s, maxAnisotropy);
      }

      const connCount =
        (roadConn.north ? 1 : 0) +
        (roadConn.south ? 1 : 0) +
        (roadConn.west ? 1 : 0) +
        (roadConn.east ? 1 : 0);
      if (connCount >= 3) {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05 * s, 0.06 * s, 1.5 * s, 8),
          getMat(0x475569, 0.4, 0.7)
        );
        pole.position.set(1.45 * s, 0.75 * s, 1.45 * s);
        group.add(pole);

        const lightBox = new THREE.Mesh(
          new THREE.BoxGeometry(0.22 * s, 0.42 * s, 0.22 * s),
          getMat(0x1e293b, 0.3, 0.5, 0x22c55e, 0.85)
        );
        lightBox.position.set(1.45 * s, 1.45 * s, 1.45 * s);
        group.add(lightBox);
      }
    } else if (type === 'road_highway') {
      const pier = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36 * s, 0.45 * s, 0.85 * s, 12),
        getMat(0x94a3b8, 0.75, 0.15)
      );
      pier.position.set(0, 0.425 * s, 0);
      pier.castShadow = true;
      group.add(pier);

      const deckMat = getRoadSurfaceMat(roadConn, true, maxAnisotropy);
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(TILE_WORLD_SIZE, 0.2 * s, TILE_WORLD_SIZE),
        deckMat
      );
      deck.position.y = 0.9 * s;
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      // Cột đèn cao áp trên cầu cao tốc
      addRoadStreetlightPost(group, 1.55 * s, 0.98 * s, 0, s, -1);

      const barrierMat = getMat(0xe2e8f0, 0.6, 0.2);
      const hasNS = roadConn.north || roadConn.south;
      const hasWE = roadConn.west || roadConn.east;
      const fallbackEW = !hasNS && !hasWE && roadConn.orientation === 'EW';
      const isWEOnly = (hasWE && !hasNS) || fallbackEW;
      const isNSOnly =
        (hasNS || (!hasNS && !hasWE)) && !hasWE && !fallbackEW;

      if (isWEOnly) {
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(TILE_WORLD_SIZE, 0.18 * s, 0.12 * s),
            barrierMat
          );
          rail.position.set(0, 1.06 * s, side * (TILE_WORLD_SIZE / 2 - 0.1));
          group.add(rail);
        }
      } else if (isNSOnly) {
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(0.12 * s, 0.18 * s, TILE_WORLD_SIZE),
            barrierMat
          );
          rail.position.set(side * (TILE_WORLD_SIZE / 2 - 0.1), 1.06 * s, 0);
          group.add(rail);
        }
      }
    }
  } else if (type === 'empty_land') {
    // Cây xanh tán tròn nhiều tầng sử dụng shared geometry
    const seed = (tile.x * 31 + tile.z * 17) % 11;
    if (seed <= 6) {
      group.add(getContactShadowMesh(1.15 * s));
      const treePositions =
        seed % 2 === 0
          ? [
              [-0.65 * s, -0.55 * s, 1.02],
              [0.72 * s, 0.48 * s, 0.82],
            ]
          : [[0.15 * s, -0.2 * s, 1.15]];

      for (let idx = 0; idx < treePositions.length; idx++) {
        const [tx, tz, tScale] = treePositions[idx];
        addRoundedCanopyTree(group, tx, tz, s, tScale, seed + idx);
      }

      if (seed % 3 === 0) {
        const rock = new THREE.Mesh(
          getCachedGeometry('empty_land_rock', () =>
            new THREE.DodecahedronGeometry(0.26 * s, 0)
          ),
          getMat(0x64748b, 0.85, 0.12)
        );
        rock.scale.set(1.2, 0.65, 0.95);
        rock.position.set(-0.75 * s, 0.14 * s, 0.68 * s);
        rock.castShadow = true;
        group.add(rock);
      }
    }
  } else if (type === 'lowland_marsh') {
    const seed = (tile.x * 19 + tile.z * 23) % 7;
    if (seed <= 4) {
      for (let i = 0; i < 3; i++) {
        const rx = (-0.65 + i * 0.65) * s;
        const rz = ((seed + i) % 2 === 0 ? -0.45 : 0.45) * s;
        const reedStem = new THREE.Mesh(
          getCachedGeometry('marsh_reed', () =>
            new THREE.CylinderGeometry(0.04 * s, 0.06 * s, 0.52 * s, 5)
          ),
          getMat(0x3f6212, 0.82, 0.05)
        );
        reedStem.position.set(rx, 0.26 * s, rz);
        group.add(reedStem);

        const bush = new THREE.Mesh(
          getCachedGeometry('marsh_bush', () =>
            new THREE.SphereGeometry(0.28 * s, 7, 6)
          ),
          getMat(0x166534, 0.8, 0.06)
        );
        bush.scale.set(1.15, 0.75, 1.15);
        bush.position.set(rx, 0.22 * s, rz);
        bush.castShadow = true;
        group.add(bush);
      }
    }
  } else if (type === 'river_water') {
    // Dải bờ kè đá xám tự nhiên (#52606d, roughness: 0.92, không emissive) dọc mép sông tiếp giáp đất liền
    if (riverBanks) {
      const bankMat = getMat(0x52606d, 0.92, 0.04, 0x000000, 0);
      const capMat = getMat(0x52606d, 0.92, 0.04, 0x000000, 0);
      const edgeOffset = TILE_WORLD_SIZE / 2 - 0.09;
      const wallH = 0.25;

      const addBankEdge = (isNS: boolean, posCoord: number) => {
        const wallGeo = getCachedGeometry(
          isNS ? 'river_bank_ns' : 'river_bank_we',
          () =>
            new THREE.BoxGeometry(
              isNS ? TILE_WORLD_SIZE : 0.18,
              wallH,
              isNS ? 0.18 : TILE_WORLD_SIZE
            )
        );
        const capGeo = getCachedGeometry(
          isNS ? 'river_cap_ns' : 'river_cap_we',
          () =>
            new THREE.BoxGeometry(
              isNS ? TILE_WORLD_SIZE : 0.22,
              0.04,
              isNS ? 0.22 : TILE_WORLD_SIZE
            )
        );
        const wall = new THREE.Mesh(wallGeo, bankMat);
        wall.position.set(
          isNS ? 0 : posCoord,
          wallH / 2,
          isNS ? posCoord : 0
        );
        wall.receiveShadow = true;
        wall.castShadow = false;
        group.add(wall);

        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(
          isNS ? 0 : posCoord,
          wallH + 0.02,
          isNS ? posCoord : 0
        );
        cap.receiveShadow = true;
        cap.castShadow = false;
        group.add(cap);
      };

      if (riverBanks.northLand) addBankEdge(true, -edgeOffset);
      if (riverBanks.southLand) addBankEdge(true, edgeOffset);
      if (riverBanks.westLand) addBankEdge(false, -edgeOffset);
      if (riverBanks.eastLand) addBankEdge(false, edgeOffset);
    }
  }

  // Hiệu ứng giàn giáo & cần cẩu khi công trình đang trong thời gian xây dựng
  if (tile.constructionRemainingDays > 0 && tile.constructionTotalDays > 0) {
    const progress = Math.max(
      0.35,
      1 - tile.constructionRemainingDays / (tile.constructionTotalDays + 0.5)
    );
    group.scale.y = progress;

    const scaffoldMat = getMat(0xf59e0b, 0.5, 0.4, 0xf59e0b, 0.25);
    const corners = [
      [-1.35 * s, -1.35 * s],
      [1.35 * s, -1.35 * s],
      [-1.35 * s, 1.35 * s],
      [1.35 * s, 1.35 * s],
    ];
    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05 * s, 0.05 * s, 1.8 * s, 6),
        scaffoldMat
      );
      post.position.set(cx, 0.9 * s, cz);
      group.add(post);
    }
  }

  if (tile.hasDrainage && type !== 'river_water') {
    const isUpgradedCulvert = Boolean(tile.isDrainageUpgraded);
    const grate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 0.08 * s, 10),
      getMat(
        isUpgradedCulvert ? 0x14b8a6 : 0x06b6d4,
        0.25,
        0.8,
        isUpgradedCulvert ? 0x14b8a6 : 0x06b6d4,
        isUpgradedCulvert ? 0.65 : 0.35
      )
    );
    grate.position.set(-1.5 * s, 0.12 * s, 1.5 * s);
    group.add(grate);

    if (isUpgradedCulvert) {
      const tealCollar = new THREE.Mesh(
        getCachedGeometry('culvert_lv2_teal_collar', () => {
          const t = new THREE.TorusGeometry(0.32 * s, 0.055 * s, 8, 16);
          t.rotateX(Math.PI / 2);
          return t;
        }),
        getMat(0x2dd4bf, 0.18, 0.45, 0x14b8a6, 0.85)
      );
      tealCollar.position.set(-1.5 * s, 0.15 * s, 1.5 * s);
      group.add(tealCollar);
    }
  }

  if (tile.disputeTurns > 0) {
    const signPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06 * s, 0.06 * s, 1.4 * s, 8),
      getMat(0xef4444, 0.4, 0.4)
    );
    signPole.position.set(0, 0.7 * s, 0);
    group.add(signPole);

    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(1.4 * s, 0.65 * s, 0.12 * s),
      getMat(0xdc2626, 0.3, 0.2, 0xef4444, 0.5)
    );
    banner.position.set(0, 1.35 * s, 0);
    group.add(banner);
  }

  // Item 6: chi tiết kiến trúc tăng dần theo City Level (chỉ ở chế độ Tả thực).
  if (visualCtx.detailed) {
    addCityLevelArchitectureDetail(group, s, cityLevel, type);
  }

  return group;
}

export function updateRoadSnapPreviewGroup(
  previewGroup: THREE.Group,
  conn: RoadConnections
): void {
  while (previewGroup.children.length > 0) {
    const child = previewGroup.children[0];
    disposeGroupGeometries(child);
    previewGroup.remove(child);
  }
  const s = TILE_WORLD_SIZE / 4.0;
  const previewMat = getMat(0xfacc15, 0.3, 0.2, 0xfacc15, 0.55);

  const hub = new THREE.Mesh(
    new THREE.BoxGeometry(1.1 * s, 0.08, 1.1 * s),
    previewMat
  );
  hub.position.y = 0.16;
  previewGroup.add(hub);

  const hasAny = conn.north || conn.south || conn.west || conn.east;
  const fallbackEW = !hasAny && conn.orientation === 'EW';
  const fallbackNS = !hasAny && !fallbackEW;
  const n = conn.north || fallbackNS;
  const so = conn.south || fallbackNS;
  const w = conn.west || fallbackEW;
  const e = conn.east || fallbackEW;

  if (n) {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.65 * s, 0.08, 1.45 * s),
      previewMat
    );
    arm.position.set(0, 0.16, -1.2 * s);
    previewGroup.add(arm);
  }
  if (so) {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.65 * s, 0.08, 1.45 * s),
      previewMat
    );
    arm.position.set(0, 0.16, 1.2 * s);
    previewGroup.add(arm);
  }
  if (w) {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(1.45 * s, 0.08, 0.65 * s),
      previewMat
    );
    arm.position.set(-1.2 * s, 0.16, 0);
    previewGroup.add(arm);
  }
  if (e) {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(1.45 * s, 0.08, 0.65 * s),
      previewMat
    );
    arm.position.set(1.2 * s, 0.16, 0);
    previewGroup.add(arm);
  }
}

function addSidewalkVendorStalls(group: THREE.Group, s: number): void {
  const umbrellaColors = [0xef4444, 0x3b82f6, 0xeab308];
  const stoolColors = [0xef4444, 0x2563eb];
  for (let i = 0; i < 3; i++) {
    const vx = (-1.2 + i * 1.2) * s;
    const vz = 1.42 * s;

    const parasol = new THREE.Mesh(
      new THREE.ConeGeometry(0.38 * s, 0.24 * s, 8),
      getMat(umbrellaColors[i], 0.65, 0.05)
    );
    parasol.position.set(vx, 0.62 * s, vz);
    group.add(parasol);

    for (let st = 0; st < 2; st++) {
      const stool = new THREE.Mesh(
        new THREE.BoxGeometry(0.16 * s, 0.18 * s, 0.16 * s),
        getMat(stoolColors[st % 2], 0.5, 0.1)
      );
      stool.position.set(vx + (-0.15 + st * 0.3) * s, 0.09 * s, vz + 0.15 * s);
      group.add(stool);
    }
  }
}

export function createVehicleMesh(
  kind: VehicleType,
  colorVariant = 0
): THREE.Group {
  const g = new THREE.Group();
  const s = 0.85;
  g.add(
    getContactShadowMesh(
      (kind === 'motorbike' ? 0.34 : kind === 'car' ? 0.56 : 0.75) * s
    )
  );

  if (kind === 'motorbike') {
    const motoColors = [0xef4444, 0x10b981, 0x3b82f6, 0xf59e0b];
    const frameColor = motoColors[Math.abs(colorVariant) % motoColors.length];
    const wheelGeo = getCachedGeometry('veh_moto_wheel', () =>
      new THREE.CylinderGeometry(0.11 * s, 0.11 * s, 0.06 * s, 10)
    );
    const wheelMat = getMat(0x0f172a, 0.85, 0.15);
    for (const wx of [-0.18 * s, 0.18 * s]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.11 * s, 0);
      g.add(wheel);
    }

    const chassis = new THREE.Mesh(
      getCachedGeometry('veh_moto_chassis', () =>
        new THREE.BoxGeometry(0.44 * s, 0.18 * s, 0.14 * s)
      ),
      getMat(frameColor, 0.32, 0.45)
    );
    chassis.position.set(0, 0.21 * s, 0);
    g.add(chassis);

    const handlebar = new THREE.Mesh(
      getCachedGeometry('veh_moto_handlebar', () =>
        new THREE.BoxGeometry(0.06 * s, 0.05 * s, 0.24 * s)
      ),
      getMat(0xcbd5e1, 0.3, 0.75)
    );
    handlebar.position.set(0.16 * s, 0.36 * s, 0);
    g.add(handlebar);

    const riderColors = [0x0284c7, 0x059669, 0x475569, 0x7c3aed];
    const riderTorso = new THREE.Mesh(
      getCachedGeometry('veh_moto_torso', () =>
        new THREE.BoxGeometry(0.18 * s, 0.25 * s, 0.15 * s)
      ),
      getMat(riderColors[Math.abs(colorVariant + 1) % riderColors.length], 0.72, 0.05)
    );
    riderTorso.position.set(-0.04 * s, 0.41 * s, 0);
    g.add(riderTorso);

    const helmet = new THREE.Mesh(
      getCachedGeometry('veh_moto_helmet', () =>
        new THREE.SphereGeometry(0.1 * s, 8, 8)
      ),
      getMat(colorVariant % 2 === 0 ? 0xfacc15 : 0xf8fafc, 0.25, 0.3)
    );
    helmet.position.set(-0.01 * s, 0.61 * s, 0);
    g.add(helmet);

    const headlight = new THREE.Mesh(
      getCachedGeometry('veh_moto_headlight', () =>
        new THREE.SphereGeometry(0.048 * s, 8, 8)
      ),
      getMat(0xfef08a, 0.1, 0.2, 0xfef08a, 0.95)
    );
    headlight.position.set(0.23 * s, 0.27 * s, 0);
    g.add(headlight);

    const taillight = new THREE.Mesh(
      getCachedGeometry('veh_moto_taillight', () =>
        new THREE.BoxGeometry(0.03 * s, 0.05 * s, 0.09 * s)
      ),
      getMat(0xef4444, 0.2, 0.2, 0xef4444, 0.85)
    );
    taillight.position.set(-0.23 * s, 0.24 * s, 0);
    g.add(taillight);
  } else if (kind === 'car') {
    const carColors = [0xf8fafc, 0x38bdf8, 0x94a3b8, 0xf43f5e, 0x1e293b];
    const bodyColor = carColors[Math.abs(colorVariant) % carColors.length];

    const body = new THREE.Mesh(
      getCachedGeometry('veh_car_body', () =>
        new THREE.BoxGeometry(0.92 * s, 0.24 * s, 0.44 * s)
      ),
      getMat(bodyColor, 0.28, 0.52)
    );
    body.position.set(0, 0.21 * s, 0);
    body.castShadow = true;
    g.add(body);

    const cabin = new THREE.Mesh(
      getCachedGeometry('veh_car_cabin', () =>
        new THREE.BoxGeometry(0.5 * s, 0.2 * s, 0.38 * s)
      ),
      getMat(bodyColor, 0.28, 0.52)
    );
    cabin.position.set(-0.04 * s, 0.41 * s, 0);
    g.add(cabin);

    const glass = new THREE.Mesh(
      getCachedGeometry('veh_car_glass', () =>
        new THREE.BoxGeometry(0.52 * s, 0.15 * s, 0.39 * s)
      ),
      getMat(0x93c5fd, 0.12, 0.85, 0xfef08a, 0.3)
    );
    glass.position.set(-0.03 * s, 0.4 * s, 0);
    g.add(glass);

    const headlights = new THREE.Mesh(
      getCachedGeometry('veh_car_headlights', () =>
        new THREE.BoxGeometry(0.04 * s, 0.07 * s, 0.34 * s)
      ),
      getMat(0xfef08a, 0.1, 0.2, 0xfef08a, 0.95)
    );
    headlights.position.set(0.46 * s, 0.22 * s, 0);
    g.add(headlights);

    const taillights = new THREE.Mesh(
      getCachedGeometry('veh_car_taillights', () =>
        new THREE.BoxGeometry(0.04 * s, 0.07 * s, 0.34 * s)
      ),
      getMat(0xef4444, 0.2, 0.2, 0xef4444, 0.85)
    );
    taillights.position.set(-0.46 * s, 0.22 * s, 0);
    g.add(taillights);

    const wheelGeo = getCachedGeometry('veh_car_wheel', () =>
      new THREE.CylinderGeometry(0.095 * s, 0.095 * s, 0.065 * s, 10)
    );
    const wheelMat = getMat(0x0f172a, 0.85, 0.15);
    for (const [wx, wz] of [
      [-0.28, -0.21],
      [-0.28, 0.21],
      [0.28, -0.21],
      [0.28, 0.21],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx * s, 0.095 * s, wz * s);
      g.add(w);
    }
  } else if (kind === 'bus') {
    // GV08: Xe Buýt Đô Thị (Xanh dương + sọc vàng BRT + dãy cửa kính sáng + bánh xe)
    const hull = new THREE.Mesh(
      getCachedGeometry('veh_bus_hull', () =>
        new THREE.BoxGeometry(1.32 * s, 0.54 * s, 0.5 * s)
      ),
      getMat(0x0284c7, 0.32, 0.45)
    );
    hull.position.set(0, 0.34 * s, 0);
    hull.castShadow = true;
    g.add(hull);

    const transitStripe = new THREE.Mesh(
      getCachedGeometry('veh_bus_stripe', () =>
        new THREE.BoxGeometry(1.34 * s, 0.1 * s, 0.52 * s)
      ),
      getMat(0xfacc15, 0.25, 0.35, 0xf59e0b, 0.35)
    );
    transitStripe.position.set(0, 0.22 * s, 0);
    g.add(transitStripe);

    const roofAc = new THREE.Mesh(
      getCachedGeometry('veh_bus_ac', () =>
        new THREE.BoxGeometry(0.74 * s, 0.11 * s, 0.36 * s)
      ),
      getMat(0xf8fafc, 0.5, 0.2)
    );
    roofAc.position.set(-0.05 * s, 0.65 * s, 0);
    g.add(roofAc);

    const windows = new THREE.Mesh(
      getCachedGeometry('veh_bus_win', () =>
        new THREE.BoxGeometry(1.24 * s, 0.2 * s, 0.52 * s)
      ),
      getMat(0xbae6fd, 0.12, 0.85, 0xfef08a, 0.65)
    );
    windows.position.set(0.02 * s, 0.42 * s, 0);
    g.add(windows);

    const wheelGeo = getCachedGeometry('veh_bus_wheel', () =>
      new THREE.CylinderGeometry(0.11 * s, 0.11 * s, 0.08 * s, 10)
    );
    const wheelMat = getMat(0x0f172a, 0.85, 0.15);
    for (const [wx, wz] of [
      [-0.42, -0.24],
      [-0.42, 0.24],
      [0.42, -0.24],
      [0.42, 0.24],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx * s, 0.11 * s, wz * s);
      g.add(w);
    }
  } else {
    // GV08: Xe Tải Chở Hàng (Đầu kéo cam + thùng container trắng sọc đỏ + bánh xe)
    const cab = new THREE.Mesh(
      getCachedGeometry('veh_truck_cab', () =>
        new THREE.BoxGeometry(0.46 * s, 0.5 * s, 0.48 * s)
      ),
      getMat(0xf97316, 0.36, 0.45)
    );
    cab.position.set(0.46 * s, 0.32 * s, 0);
    cab.castShadow = true;
    g.add(cab);

    const windshield = new THREE.Mesh(
      getCachedGeometry('veh_truck_win', () =>
        new THREE.BoxGeometry(0.06 * s, 0.2 * s, 0.42 * s)
      ),
      getMat(0x93c5fd, 0.15, 0.8, 0xfef08a, 0.35)
    );
    windshield.position.set(0.68 * s, 0.4 * s, 0);
    g.add(windshield);

    const container = new THREE.Mesh(
      getCachedGeometry('veh_truck_box', () =>
        new THREE.BoxGeometry(0.98 * s, 0.6 * s, 0.5 * s)
      ),
      getMat(0xf8fafc, 0.5, 0.25)
    );
    container.position.set(-0.28 * s, 0.38 * s, 0);
    container.castShadow = true;
    g.add(container);

    const cargoStripe = new THREE.Mesh(
      getCachedGeometry('veh_truck_stripe', () =>
        new THREE.BoxGeometry(1.0 * s, 0.12 * s, 0.52 * s)
      ),
      getMat(0xdc2626, 0.45, 0.3)
    );
    cargoStripe.position.set(-0.28 * s, 0.38 * s, 0);
    g.add(cargoStripe);

    const wheelGeo = getCachedGeometry('veh_truck_wheel', () =>
      new THREE.CylinderGeometry(0.11 * s, 0.11 * s, 0.08 * s, 10)
    );
    const wheelMat = getMat(0x0f172a, 0.85, 0.15);
    for (const [wx, wz] of [
      [-0.56, -0.24],
      [-0.56, 0.24],
      [-0.08, -0.24],
      [-0.08, 0.24],
      [0.44, -0.24],
      [0.44, 0.24],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx * s, 0.11 * s, wz * s);
      g.add(w);
    }
  }

  return g;
}

/**
 * Tạo mô hình 3D Tàu Thủy (Cargo Ship chở container & Commercial Ship chở khách)
 * di chuyển dọc theo sông Thịnh Vượng.
 * Chiều cao đỉnh cabin / đèn tàu được giới hạn nghiêm ngặt <= 0.55 đơn vị để 100% tàu chui lọt
 * mượt mà dưới gầm cầu vượt sông (y >= 1.15 với cầu dây văng và y >= 0.80 với cầu dân sinh).
 */
export function createWaterShipMesh(
  kind: 'cargo' | 'commercial'
): THREE.Group {
  const g = new THREE.Group();
  const s = 0.85;

  if (kind === 'cargo') {
    // Thân tàu chở hàng container (Cargo Barge / Ship)
    const hull = new THREE.Mesh(
      getCachedGeometry('ship_cargo_hull', () =>
        new THREE.BoxGeometry(0.76 * s, 0.22 * s, 2.05 * s)
      ),
      getMat(0x1e293b, 0.55, 0.35)
    );
    hull.position.set(0, 0.1 * s, 0);
    hull.castShadow = true;
    g.add(hull);

    // Mũi tàu vát nhọn (Bow)
    const bow = new THREE.Mesh(
      getCachedGeometry('ship_cargo_bow', () => {
        const cone = new THREE.ConeGeometry(0.52 * s, 0.52 * s, 4);
        cone.rotateX(Math.PI / 2);
        cone.rotateZ(Math.PI / 4);
        return cone;
      }),
      getMat(0x991b1b, 0.5, 0.3)
    );
    bow.scale.set(1, 0.9, 0.55);
    bow.position.set(0, 0.11 * s, 1.24 * s);
    bow.castShadow = true;
    g.add(bow);

    // Đài chỉ huy phía đuôi tàu (đỉnh tại 0.54 * 0.85 = 0.459 <= 0.55)
    const bridge = new THREE.Mesh(
      getCachedGeometry('ship_cargo_bridge', () =>
        new THREE.BoxGeometry(0.6 * s, 0.34 * s, 0.46 * s)
      ),
      getMat(0xf8fafc, 0.4, 0.2)
    );
    bridge.position.set(0, 0.37 * s, -0.72 * s);
    bridge.castShadow = true;
    g.add(bridge);

    // Các kiện Container nhiều màu sắc xếp trên boong tàu (đỉnh tại 0.45 * 0.85 = 0.38)
    const containerColors = [0xef4444, 0x0284c7, 0xf59e0b, 0x16a34a];
    for (let i = 0; i < 3; i++) {
      const box = new THREE.Mesh(
        getCachedGeometry('ship_cargo_container', () =>
          new THREE.BoxGeometry(0.56 * s, 0.24 * s, 0.44 * s)
        ),
        getMat(containerColors[i % containerColors.length], 0.5, 0.35)
      );
      box.position.set(0, 0.32 * s, (-0.18 + i * 0.48) * s);
      box.castShadow = true;
      g.add(box);
    }

    // Đèn dẫn đường mũi tàu phát sáng ban đêm (đỉnh tại 0.62 * 0.85 = 0.527 <= 0.55)
    const navLight = new THREE.Mesh(
      getCachedGeometry('ship_nav_light', () =>
        new THREE.SphereGeometry(0.055 * s, 8, 8)
      ),
      getStreetlightBulbMat()
    );
    navLight.position.set(0, 0.58 * s, -0.68 * s);
    g.add(navLight);
  } else {
    // Tàu du lịch thương mại (đỉnh mái tại 0.52 * 0.85 = 0.442 <= 0.55)
    const hull = new THREE.Mesh(
      getCachedGeometry('ship_comm_hull', () =>
        new THREE.BoxGeometry(0.68 * s, 0.2 * s, 1.68 * s)
      ),
      getMat(0xf8fafc, 0.35, 0.25)
    );
    hull.position.set(0, 0.1 * s, 0);
    hull.castShadow = true;
    g.add(hull);

    // Khoang kính hành khách phát sáng lung linh ban đêm
    const cabin = new THREE.Mesh(
      getCachedGeometry('ship_comm_cabin', () =>
        new THREE.BoxGeometry(0.56 * s, 0.24 * s, 1.18 * s)
      ),
      getMat(0x38bdf8, 0.15, 0.75, 0xffd166, 0.65)
    );
    cabin.position.set(0, 0.31 * s, -0.05 * s);
    cabin.castShadow = true;
    g.add(cabin);

    // Mái che boong thượng (Sun deck)
    const sunDeck = new THREE.Mesh(
      getCachedGeometry('ship_comm_roof', () =>
        new THREE.BoxGeometry(0.6 * s, 0.05 * s, 1.24 * s)
      ),
      getMat(0xf59e0b, 0.35, 0.4, 0xf59e0b, 0.35)
    );
    sunDeck.position.set(0, 0.46 * s, -0.05 * s);
    g.add(sunDeck);
  }

  return g;
}

export interface BuildingLocatorPinHandle {
  group: THREE.Group;
  pinMat: THREE.MeshStandardMaterial;
  wireMat: THREE.LineBasicMaterial;
  dispose: () => void;
}

/**
 * EA02 + ADV-FLOOD-01: Tạo Pin định vị 3D nổi bật (kim cương vàng hổ phách #facc15 + viền trắng + vòng hào quang)
 * để đánh dấu công trình hoặc cụm ngập được chọn từ Bảng Cố Vấn Kinh Tế.
 */
export function createBuildingLocatorPin(): BuildingLocatorPinHandle {
  const group = new THREE.Group();
  const pinGeo = new THREE.OctahedronGeometry(0.56, 0);
  pinGeo.scale(0.95, 1.55, 0.95);
  const pinMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.95,
    transparent: true,
    opacity: 0.92,
    roughness: 0.18,
    metalness: 0.15,
  });
  const pinMesh = new THREE.Mesh(pinGeo, pinMat);
  pinMesh.renderOrder = 22;

  const edgeGeo = new THREE.EdgesGeometry(pinGeo);
  const wireMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
  });
  const wire = new THREE.LineSegments(edgeGeo, wireMat);
  wire.renderOrder = 23;
  pinMesh.add(wire);

  const haloGeo = new THREE.RingGeometry(0.72, 0.98, 24);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -0.82;
  halo.renderOrder = 21;

  group.add(pinMesh);
  group.add(halo);

  return {
    group,
    pinMat,
    wireMat,
    dispose: () => {
      pinGeo.dispose();
      pinMat.dispose();
      edgeGeo.dispose();
      wireMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
    },
  };
}
