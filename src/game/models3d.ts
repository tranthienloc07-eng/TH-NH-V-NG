import { releaseMerged } from './visBatch';
import { disposeSignAtlas } from './visAtlas';
import { releaseSurfaceLibrary } from './visualIdentity';
export { optimizeBuilding } from './visBatch';
import * as THREE from 'three';
import {
  DEFAULT_PRODUCTION_VISUAL_CONTEXT,
  ProductionVisualContext,
} from './productionVisuals';
import { CityLevel, RoadConnections, TileData, TileType, VehicleType } from './types';
import {
  sharedMaterialLibrary,
  VIETNAMESE_URBAN_PALETTE,
} from './visualIdentity';
import {
  BuildingBuildHelpers,
  buildUrbanResComStructure,
} from './models3dUrban';
import { buildCivicInfraStructure } from './models3dCivicInfra';
import {
  classifyRoadTopology,
  MONSOON_ROAD_ROUGHNESS_RATIO,
  ROAD_CURB_ELEVATION_UNITS,
} from './constants';

export const TILE_WORLD_SIZE = 3.2;

export interface RiverBankConnections {
  northLand: boolean;
  southLand: boolean;
  westLand: boolean;
  eastLand: boolean;
}

let sharedMicroBumpTex: THREE.Texture | null = null;
let sharedAsphaltBumpTex: THREE.Texture | null = null;
let sharedWaterNormalTex: THREE.Texture | null = null;
let sharedRedTileRoofTex: THREE.Texture | null = null;
let sharedRedTileBumpTex: THREE.Texture | null = null;
let sharedContactShadowMat: THREE.MeshBasicMaterial | null = null;
let sharedShadowDiscGeo: THREE.CircleGeometry | null = null;

const roadTexCache = new Map<string, THREE.Texture>();
const nightWindowMaterials = new Set<THREE.MeshStandardMaterial>();
const streetlightBulbMaterials = new Set<THREE.MeshStandardMaterial>();
let currentNightFactor = 0;

function createFallbackDataTexture(
  r: number,
  g: number,
  b: number,
  a = 255,
  isColor = false
): THREE.DataTexture {
  const tex = new THREE.DataTexture(
    new Uint8Array([r, g, b, a, r, g, b, a, r, g, b, a, r, g, b, a]),
    2,
    2,
    THREE.RGBAFormat
  );
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createCanvas2D(
  width: number,
  height: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

export function getMicroBumpTexture(maxAnisotropy = 4): THREE.Texture {
  if (sharedMicroBumpTex) return sharedMicroBumpTex;
  const surf = createCanvas2D(128, 128);
  if (!surf) {
    sharedMicroBumpTex = createFallbackDataTexture(128, 128, 128);
    return sharedMicroBumpTex;
  }
  const { canvas, ctx } = surf;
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
export function getAsphaltBumpTexture(maxAnisotropy = 4): THREE.Texture {
  if (sharedAsphaltBumpTex) return sharedAsphaltBumpTex;
  const surf = createCanvas2D(128, 128);
  if (!surf) {
    sharedAsphaltBumpTex = createFallbackDataTexture(128, 128, 128);
    return sharedAsphaltBumpTex;
  }
  const { canvas, ctx } = surf;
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
export function getWaterNormalTexture(maxAnisotropy = 4): THREE.Texture {
  if (sharedWaterNormalTex) return sharedWaterNormalTex;
  const surf = createCanvas2D(256, 256);
  if (!surf) {
    sharedWaterNormalTex = createFallbackDataTexture(128, 128, 255);
    return sharedWaterNormalTex;
  }
  const size = 256;
  const { canvas, ctx } = surf;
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
 * Texture mái ngói đỏ Việt Nam (Vietnamese Terracotta Roof Tiles) — dùng SharedMaterialLibrary/visualIdentity
 */
export function getVietnameseRedTileRoofTexture(
  maxAnisotropy = 4
): { map: THREE.Texture; bumpMap: THREE.Texture } {
  if (sharedRedTileRoofTex && sharedRedTileBumpTex) {
    return { map: sharedRedTileRoofTex, bumpMap: sharedRedTileBumpTex };
  }
  const roofMat = sharedMaterialLibrary.getRoofTileMaterial({
    variant: 'terracotta_yinyang',
    baseColorHex: '#a8382b',
    ridgeColorHex: '#7c2d12',
    repeatX: 2,
    repeatY: 2,
    maxAnisotropy,
  });
  sharedRedTileRoofTex = roofMat.map!;
  sharedRedTileBumpTex = roofMat.bumpMap!;
  return { map: sharedRedTileRoofTex, bumpMap: sharedRedTileBumpTex };
}

/**
 * Texture mặt tiền cao ốc (res_high, com_office, com_mall) — kính phản quang xanh ngọc & hiện đại
 */
export function getHighriseFacadeMaterial(
  variant: 'res_high' | 'com_office' | 'com_mall',
  maxAnisotropy = 4
): THREE.MeshStandardMaterial {
  const glassVariant =
    variant === 'res_high'
      ? 'emerald_teal'
      : variant === 'com_mall'
      ? 'mall_atrium'
      : 'sky_azure';
  return sharedMaterialLibrary.getGlassCurtainMaterial({
    variant: glassVariant,
    repeatX: 1,
    repeatY: variant === 'com_office' ? 2 : 1,
    maxAnisotropy,
  });
}

let sharedWarmNightWindowMat: THREE.MeshStandardMaterial | null = null;
let sharedFdiLedMat: THREE.MeshStandardMaterial | null = null;

/**
 * Vật liệu ô cửa sổ kính phát sáng vàng ấm nổi bật vào ban đêm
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
 * Dải đèn LED xanh dương/cyan công nghệ cao cho Tổ Hợp FDI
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
 * Cập nhật cường độ sáng đèn cửa sổ tòa nhà, dải LED FDI, vật liệu visualIdentity & bóng đèn đường
 */
export function updateCityLightsEmissiveIntensity(nightFactor: number): void {
  const clamped = Math.max(0, Math.min(1, nightFactor));
  currentNightFactor = clamped;

  sharedMaterialLibrary.updateNightIntensity(clamped);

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
 */
export function getConnectedRoadTexture(
  conn: RoadConnections,
  isHighway: boolean,
  maxAnisotropy = 4
): THREE.Texture {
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

  const surf = createCanvas2D(256, 256);
  if (!surf) {
    const tex = createFallbackDataTexture(37, 43, 51, 255, true);
    roadTexCache.set(key, tex);
    return tex;
  }
  const { canvas, ctx } = surf;

  ctx.fillStyle = isHighway ? '#64748b' : '#9c9284';
  ctx.fillRect(0, 0, 256, 256);

  if (!isHighway) {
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

  ctx.fillStyle = isHighway ? '#cbd5e1' : '#d6d3d1';
  if (fullNS) {
    ctx.fillRect(margin - 5, 0, roadWidth + 10, 256);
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

    if (connCount >= 3) {
      // Vạch sơn trắng qua đường cho người đi bộ tại nút giao (T-junction & 4-way crossroad)
      ctx.fillStyle = '#f8fafc';
      for (let pos = margin + 10; pos < 256 - margin - 10; pos += 16) {
        if (n) ctx.fillRect(pos, margin + 3, 9, 17);
        if (s) ctx.fillRect(pos, 256 - margin - 20, 9, 17);
        if (w) ctx.fillRect(margin + 3, pos, 17, 9);
        if (e) ctx.fillRect(256 - margin - 20, pos, 17, 9);
      }
      // Vạch dừng xe (stop line) màu trắng sắc nét trước vạch qua đường
      ctx.fillStyle = '#ffffff';
      if (n) ctx.fillRect(margin + 6, Math.max(2, margin - 6), 128 - margin - 10, 4);
      if (s) ctx.fillRect(132, Math.min(250, 256 - margin + 2), 128 - margin - 10, 4);
      if (w) ctx.fillRect(Math.max(2, margin - 6), 132, 4, 128 - margin - 10);
      if (e) ctx.fillRect(Math.min(250, 256 - margin + 2), margin + 6, 4, 128 - margin - 10);
    }
  }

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
    const surf = createCanvas2D(64, 64);
    let tex: THREE.Texture;
    if (surf) {
      const { canvas, ctx } = surf;
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(41, 28, 23, 0.58)');
      grad.addColorStop(0.58, 'rgba(34, 24, 27, 0.32)');
      grad.addColorStop(1, 'rgba(8, 12, 18, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      tex = new THREE.CanvasTexture(canvas);
    } else {
      tex = createFallbackDataTexture(8, 12, 18, 80);
    }
    sharedContactShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    sharedContactShadowMat.userData.isSharedCachedMaterial = true;
  }
  const m = new THREE.Mesh(sharedShadowDiscGeo, sharedContactShadowMat);
  m.scale.set(radius, 1, radius);
  m.position.y = 0.015;
  m.castShadow = false;
  m.receiveShadow = false;
  m.userData.isContactShadow = true;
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

function getRedTileRoofMat(maxAnisotropy = 4): THREE.MeshStandardMaterial {
  return sharedMaterialLibrary.getRoofTileMaterial({
    variant: 'terracotta_yinyang',
    baseColorHex: '#a8382b',
    ridgeColorHex: '#7c2d12',
    repeatX: 2,
    repeatY: 2,
    maxAnisotropy,
  });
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
let currentRoadWetness = 0;

/**
 * [VIS-3D-2026.12] Cập nhật độ ướt mặt đường nhựa trong Mùa Mưa Bão:
 * Khi wetness = 1.0, hạ roughness mặt đường xuống đúng 40% giá trị khô để tạo phản chiếu ánh đèn & bầu trời.
 */
export function updateRoadWeatherWetness(wetness: number): void {
  const w = Math.max(0, Math.min(1, wetness));
  currentRoadWetness = w;
  const roughMult = 1 - (1 - MONSOON_ROAD_ROUGHNESS_RATIO) * w;
  for (const mat of roadMatCache.values()) {
    const baseRough = (mat.userData.baseRoughness as number | undefined) ?? 0.75;
    const baseMetal = (mat.userData.baseMetalness as number | undefined) ?? 0.1;
    mat.roughness = Number((baseRough * roughMult).toFixed(3));
    mat.metalness = Number(Math.min(0.62, baseMetal + w * 0.26).toFixed(3));
    mat.envMapIntensity = Number((1.0 + w * 0.95).toFixed(2));
  }
}

export function getCurrentRoadWeatherWetness(): number {
  return currentRoadWetness;
}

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
    const baseRoughness = isHighway ? 0.65 : 0.75;
    const baseMetalness = isHighway ? 0.16 : 0.1;
    const roughMult =
      1 - (1 - MONSOON_ROAD_ROUGHNESS_RATIO) * currentRoadWetness;
    m = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getConnectedRoadTexture(conn, isHighway, maxAnisotropy),
      bumpMap: getAsphaltBumpTexture(maxAnisotropy),
      bumpScale: 0.028,
      roughness: Number((baseRoughness * roughMult).toFixed(3)),
      metalness: Number(
        Math.min(0.62, baseMetalness + currentRoadWetness * 0.26).toFixed(3)
      ),
      envMapIntensity: Number((1.0 + currentRoadWetness * 0.95).toFixed(2)),
    });
    m.userData.isSharedCachedMaterial = true;
    m.userData.baseRoughness = baseRoughness;
    m.userData.baseMetalness = baseMetalness;
    roadMatCache.set(key, m);
  }
  return m;
}

let sharedVietnamFlagMat: THREE.MeshStandardMaterial | null = null;
function getVietnameseFlagMaterial(maxAnisotropy = 4): THREE.MeshStandardMaterial {
  if (sharedVietnamFlagMat) return sharedVietnamFlagMat;
  const surf = createCanvas2D(128, 86);
  let tex: THREE.Texture;
  if (surf) {
    const { canvas, ctx } = surf;
    ctx.fillStyle = '#da251d';
    ctx.fillRect(0, 0, 128, 86);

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

    const canvasTex = new THREE.CanvasTexture(canvas);
    canvasTex.colorSpace = THREE.SRGBColorSpace;
    canvasTex.anisotropy = maxAnisotropy;
    tex = canvasTex;
  } else {
    tex = createFallbackDataTexture(218, 37, 29, 255, true);
  }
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
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      if (mesh.geometry && !mesh.geometry.userData?.isSharedCachedGeometry && !releaseMerged(mesh.geometry)) {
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
 * Cây xanh nhiệt đới đa sắc độ & nhiều tầng tán (Me Tây, Bằng Lăng tím, Dừa Nước ven sông)
 */
function addRoundedCanopyTree(
  group: THREE.Group,
  tx: number,
  tz: number,
  s: number,
  tScale: number,
  colorVariant = 0,
  baseY = 0
): void {
  const species = Math.abs(colorVariant) % 3;
  if (species === 2) {
    // Cây Dừa Nước / Cọ nhiệt đới nhiều tàu lá xòe
    addTropicalPalmTree(group, tx, tz, s, tScale, baseY);
    return;
  }

  const trunkH = 0.64 * s * tScale;
  const trunkGeo = getCachedGeometry('tree_trunk_cyl', () =>
    new THREE.CylinderGeometry(0.075 * s, 0.125 * s, 0.64 * s, 8)
  );
  const trunkMat = sharedMaterialLibrary.getStandard(
    VIETNAMESE_URBAN_PALETTE.darkTimber,
    0.88,
    0.04
  );
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.scale.set(tScale, tScale, tScale);
  trunk.position.set(tx, baseY + trunkH / 2, tz);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const mainFoliageGeo = getCachedGeometry('tree_canopy_main', () =>
    new THREE.DodecahedronGeometry(0.54 * s, 1)
  );
  const subFoliageGeo = getCachedGeometry('tree_canopy_sub', () =>
    new THREE.DodecahedronGeometry(0.38 * s, 1)
  );
  const topFoliageGeo = getCachedGeometry('tree_canopy_top', () =>
    new THREE.DodecahedronGeometry(0.32 * s, 1)
  );

  const isBangLang = species === 1;
  const isMeTay = species === 0;

  const baseHue = isMeTay
    ? VIETNAMESE_URBAN_PALETTE.canopyDeep
    : VIETNAMESE_URBAN_PALETTE.canopyRich;
  const midHue = isMeTay
    ? VIETNAMESE_URBAN_PALETTE.canopyLush
    : VIETNAMESE_URBAN_PALETTE.canopySunlit;
  const topHue = isBangLang
    ? VIETNAMESE_URBAN_PALETTE.bangLangPurple
    : VIETNAMESE_URBAN_PALETTE.canopyYoung;

  // Tầng 1: Tán rộng dạng ô (Me Tây tán rộng)
  const spreadX = isMeTay ? 1.28 : 1.06;
  const lowerCanopy = new THREE.Mesh(
    mainFoliageGeo,
    sharedMaterialLibrary.getStandard(baseHue, 0.8, 0.04)
  );
  lowerCanopy.scale.set(spreadX * tScale, 0.72 * tScale, spreadX * tScale);
  lowerCanopy.position.set(tx, baseY + trunkH + 0.24 * s * tScale, tz);
  lowerCanopy.castShadow = true;
  lowerCanopy.receiveShadow = true;
  group.add(lowerCanopy);

  // Tầng 2: Cụm tán lệch tạo nhịp tự nhiên
  const leftCluster = new THREE.Mesh(
    subFoliageGeo,
    sharedMaterialLibrary.getStandard(midHue, 0.76, 0.04)
  );
  leftCluster.scale.set(1.05 * tScale, 0.82 * tScale, 1.05 * tScale);
  leftCluster.position.set(
    tx - 0.25 * s * tScale,
    baseY + trunkH + 0.44 * s * tScale,
    tz + 0.14 * s * tScale
  );
  leftCluster.castShadow = true;
  leftCluster.receiveShadow = true;
  group.add(leftCluster);

  const rightCluster = new THREE.Mesh(
    subFoliageGeo,
    sharedMaterialLibrary.getStandard(midHue, 0.76, 0.04)
  );
  rightCluster.scale.set(0.95 * tScale, 0.8 * tScale, 0.95 * tScale);
  rightCluster.position.set(
    tx + 0.25 * s * tScale,
    baseY + trunkH + 0.42 * s * tScale,
    tz - 0.15 * s * tScale
  );
  rightCluster.castShadow = true;
  rightCluster.receiveShadow = true;
  group.add(rightCluster);

  // Tầng 3: Chóp tán / chùm hoa Bằng Lăng tím hoặc lá non
  const topCanopy = new THREE.Mesh(
    topFoliageGeo,
    sharedMaterialLibrary.getStandard(topHue, 0.72, 0.05)
  );
  topCanopy.scale.set(tScale, 0.85 * tScale, tScale);
  topCanopy.position.set(tx, baseY + trunkH + 0.68 * s * tScale, tz);
  topCanopy.castShadow = true;
  topCanopy.receiveShadow = true;
  group.add(topCanopy);
}

function addTropicalPalmTree(
  group: THREE.Group,
  tx: number,
  tz: number,
  s: number,
  tScale: number,
  baseY = 0
): void {
  const trunkH = 0.88 * s * tScale;
  const trunk = new THREE.Mesh(
    getCachedGeometry('palm_trunk', () =>
      new THREE.CylinderGeometry(0.055 * s, 0.095 * s, 0.88 * s, 7)
    ),
    sharedMaterialLibrary.getStandard(VIETNAMESE_URBAN_PALETTE.teakWood, 0.88, 0.04)
  );
  trunk.scale.set(tScale, tScale, tScale);
  trunk.position.set(tx, baseY + trunkH * 0.5, tz);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const frondGeo = getCachedGeometry('palm_frond', () => {
    const g = new THREE.ConeGeometry(0.16 * s, 0.64 * s, 4);
    g.translate(0, 0.32 * s, 0);
    g.rotateZ(Math.PI / 2.65);
    return g;
  });
  const frondMatA = sharedMaterialLibrary.getStandard(
    VIETNAMESE_URBAN_PALETTE.canopyRich,
    0.72,
    0.05
  );
  const frondMatB = sharedMaterialLibrary.getStandard(
    VIETNAMESE_URBAN_PALETTE.canopySunlit,
    0.72,
    0.05
  );

  for (let i = 0; i < 6; i++) {
    const frond = new THREE.Mesh(frondGeo, i % 2 === 0 ? frondMatA : frondMatB);
    frond.scale.set(tScale, tScale, tScale);
    frond.position.set(tx, baseY + trunkH * 0.96, tz);
    frond.rotation.y = (i * Math.PI) / 3 + 0.25;
    frond.castShadow = true;
    frond.receiveShadow = true;
    group.add(frond);
  }
}

function addBalconyPlanterStrip(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  width: number,
  s: number,
  flowerHex?: number
): void {
  const box = new THREE.Mesh(
    getCachedGeometry(`planter_box_${Math.round(width * 100)}`, () =>
      new THREE.BoxGeometry(width, 0.1 * s, 0.13 * s)
    ),
    sharedMaterialLibrary.getStandard(VIETNAMESE_URBAN_PALETTE.terracottaPaver, 0.82, 0.04)
  );
  box.position.set(x, y, z);
  group.add(box);

  const foliage = new THREE.Mesh(
    getCachedGeometry(`planter_leaf_${Math.round(width * 100)}`, () =>
      new THREE.BoxGeometry(width * 0.92, 0.11 * s, 0.12 * s)
    ),
    sharedMaterialLibrary.getStandard(VIETNAMESE_URBAN_PALETTE.canopySunlit, 0.78, 0.03)
  );
  foliage.position.set(x, y + 0.08 * s, z);
  group.add(foliage);

  if (flowerHex) {
    const blossom = new THREE.Mesh(
      getCachedGeometry('planter_flower_dot', () =>
        new THREE.BoxGeometry(0.11 * s, 0.06 * s, 0.13 * s)
      ),
      sharedMaterialLibrary.getStandard(flowerHex, 0.65, 0.04)
    );
    blossom.position.set(x, y + 0.12 * s, z);
    group.add(blossom);
  }
}

function addPaddleWheelAerator(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  s: number,
  active: boolean
): void {
  const assembly = new THREE.Group();
  assembly.position.set(x, y, z);

  const floatMat = sharedMaterialLibrary.getStandard(0x0284c7, 0.45, 0.2);
  const frameMat = sharedMaterialLibrary.getStandard(0x334155, 0.45, 0.65);
  const paddleMat = sharedMaterialLibrary.getStandard(0xfacc15, 0.4, 0.15);

  const pontoonGeo = getCachedGeometry('paddle_pontoon', () =>
    new THREE.BoxGeometry(0.14 * s, 0.09 * s, 0.62 * s)
  );
  for (const px of [-0.28 * s, 0.28 * s]) {
    const pontoon = new THREE.Mesh(pontoonGeo, floatMat);
    pontoon.position.set(px, 0.045 * s, 0);
    assembly.add(pontoon);
  }

  const motorBox = new THREE.Mesh(
    getCachedGeometry('paddle_motor', () =>
      new THREE.BoxGeometry(0.24 * s, 0.16 * s, 0.22 * s)
    ),
    frameMat
  );
  motorBox.position.set(0, 0.11 * s, -0.22 * s);
  assembly.add(motorBox);

  const rotor = new THREE.Group();
  rotor.position.set(0, 0.14 * s, 0.08 * s);
  const axle = new THREE.Mesh(
    getCachedGeometry('paddle_axle', () => {
      const g = new THREE.CylinderGeometry(0.03 * s, 0.03 * s, 0.56 * s, 8);
      g.rotateZ(Math.PI / 2);
      return g;
    }),
    frameMat
  );
  rotor.add(axle);

  const bladeGeo = getCachedGeometry('paddle_blade', () =>
    new THREE.BoxGeometry(0.42 * s, 0.14 * s, 0.025 * s)
  );
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(bladeGeo, paddleMat);
    blade.rotation.x = (b * Math.PI) / 4;
    rotor.add(blade);
  }

  assembly.add(rotor);
  group.add(assembly);

  if (active) {
    if (!group.userData.paddleWheels) {
      group.userData.paddleWheels = [];
    }
    group.userData.paddleWheels.push(rotor);
  }
}

function finalizeStructureGroupShadows(group: THREE.Group, type: TileType): void {
  if (
    type === 'river_water' ||
    type === 'road_alley' ||
    type === 'road_urban' ||
    type === 'road_ring' ||
    type === 'road_highway'
  ) {
    return;
  }
  group.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData?.isContactShadow) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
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

const BUILDING_BUILD_HELPERS: BuildingBuildHelpers = {
  getCachedGeometry,
  getContactShadowMesh,
  getWarmNightWindowMaterial,
  getFdiLedMaterial,
  getRedTileRoofMat,
  getHighriseFacadeMaterial,
  getVietnameseFlagMaterial,
  addRoundedCanopyTree,
  addBalconyPlanterStrip,
  addPaddleWheelAerator,
};

const _scratchArchChildBox = new THREE.Box3();

/**
 * Item 6: Bổ sung chi tiết kiến trúc đô thị theo City Level 1 → 5 (chỉ ở chế độ Tả thực).
 * Dùng bounding box của khối kiến trúc chính (bỏ qua bóng tiếp xúc và ăng-ten/chóp mái)
 * để thiết bị trên mái bám sát trần công trình chính.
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

  // Các mẫu VIS-03 có mái dốc, sân đáp, guồng nước hoặc thiết bị riêng.
  // Chỉ đặt cụm kỹ thuật bổ sung trên mặt sàn được đánh dấu, tránh khoảng
  // trống giữa hai tháp. Giữ cách dựng cũ cho các mẫu ngoài gói kiến trúc.
  const hasCustomRoof = group.userData.architectureVariant !== undefined;
  const deck = hasCustomRoof && group.children.find(c => c.userData.roofDeck);
  if (hasCustomRoof && !deck) return;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  group.traverse((child) => {
    if (deck && child !== deck) return;
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.userData?.isContactShadow || mesh.userData?.isRoofAccessory) return;
    if (!mesh.geometry.boundingBox) {
      mesh.geometry.computeBoundingBox();
    }
    if (mesh.geometry.boundingBox) {
      _scratchArchChildBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      box.union(_scratchArchChildBox);
    }
  });
  if (box.isEmpty()) return;

  const topY = box.max.y;
  const width = box.max.x - box.min.x;
  const depth = box.max.z - box.min.z;
  if (width < 0.6 * s || depth < 0.6 * s) return;

  const cx = (box.min.x + box.max.x) * 0.5;
  const cz = (box.min.z + box.max.z) * 0.5;
  const inset = deck ? 0 : 0.28 * s;

  // Level 2: bồn nước inox trên mái.
  if (cityLevel >= 2) {
    const tank = new THREE.Mesh(
      getCachedGeometry('city_lv2_water_tank', () =>
        new THREE.CylinderGeometry(0.13 * s, 0.13 * s, 0.26 * s, 10)
      ),
      getMat(0xdbeafe, 0.35, 0.45)
    );
    tank.position.set(cx + width * 0.28 - inset, topY + 0.13 * s, cz - depth * 0.22);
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
        cx - width * 0.24 + i * (deck ? 0.28 : 0.34) * s,
        topY + 0.08 * s,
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
    mast.position.set(cx - width * 0.26, topY + 0.425 * s, cz - depth * 0.26);
    mast.castShadow = true;
    mast.userData.isRoofAccessory = true;
    group.add(mast);

    const beacon = new THREE.Mesh(
      getCachedGeometry('city_lv4_antenna_beacon', () =>
        new THREE.SphereGeometry(0.045 * s, 8, 6)
      ),
      getMat(0xef4444, 0.3, 0.2, 0xef4444, 0.9)
    );
    beacon.position.set(cx - width * 0.26, topY + 0.88 * s, cz - depth * 0.26);
    beacon.userData.isRoofAccessory = true;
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
    spire.position.set(cx + width * 0.26, topY + 0.21 * s, cz + depth * 0.24);
    spire.castShadow = true;
    spire.userData.isRoofAccessory = true;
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

  const handledUrban = buildUrbanResComStructure(
    group,
    tile,
    s,
    maxAnisotropy,
    BUILDING_BUILD_HELPERS
  );
  const handledCivicInfra =
    !handledUrban &&
    buildCivicInfraStructure(
      group,
      tile,
      s,
      maxAnisotropy,
      visualCtx,
      BUILDING_BUILD_HELPERS
    );

  if (handledUrban || handledCivicInfra) {
    // Khối công trình đã được dựng bằng hệ thống procedural trong models3dUrban / models3dCivicInfra.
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

      // [VIS-MODEL-ROAD-2026.14] Bó vỉa hè lát gạch nâng cao đúng 0.06 đơn vị theo topology tự động (N/S/E/W)
      const roadTopY = isRing ? 0.14 * s : 0.1 * s;
      const curbH = ROAD_CURB_ELEVATION_UNITS;
      const curbW = isRing ? 0.24 : 0.34;
      const curbEdge = TILE_WORLD_SIZE * 0.5 - curbW * 0.5;
      const curbMat = sharedMaterialLibrary.getConcreteMaterial({
        variant: 'courtyard_paver',
        baseColorHex: isRing ? '#94a3b8' : '#b8afa2',
        repeatX: 2,
        repeatY: 1,
        maxAnisotropy,
      });
      const topo = classifyRoadTopology(roadConn);
      group.userData.roadTopology = topo;
      const curbCornerGeo = getCachedGeometry(
        isRing ? 'road_curb_corner_ring' : 'road_curb_corner_urban',
        () => new THREE.BoxGeometry(curbW, curbH, curbW)
      );
      const curbStripNSGeo = getCachedGeometry(
        isRing ? 'road_curb_ns_ring' : 'road_curb_ns_urban',
        () => new THREE.BoxGeometry(curbW, curbH, TILE_WORLD_SIZE)
      );
      const curbStripWEGeo = getCachedGeometry(
        isRing ? 'road_curb_we_ring' : 'road_curb_we_urban',
        () => new THREE.BoxGeometry(TILE_WORLD_SIZE, curbH, curbW)
      );
      const curbY = roadTopY + curbH * 0.5;
      if (topo === 'straight_ns') {
        for (const sx of [-1, 1]) {
          const strip = new THREE.Mesh(curbStripNSGeo, curbMat);
          strip.position.set(sx * curbEdge, curbY, 0);
          strip.receiveShadow = true;
          group.add(strip);
        }
      } else if (topo === 'straight_we') {
        for (const sz of [-1, 1]) {
          const strip = new THREE.Mesh(curbStripWEGeo, curbMat);
          strip.position.set(0, curbY, sz * curbEdge);
          strip.receiveShadow = true;
          group.add(strip);
        }
      } else {
        // 4 góc bó vỉa cho khúc cua / ngã ba / ngã tư + cạnh liền ở phía không có đường nối
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const c = new THREE.Mesh(curbCornerGeo, curbMat);
            c.position.set(sx * curbEdge, curbY, sz * curbEdge);
            c.receiveShadow = true;
            group.add(c);
          }
        }
        if (!roadConn.north) {
          const strip = new THREE.Mesh(curbStripWEGeo, curbMat);
          strip.position.set(0, curbY, -curbEdge);
          strip.receiveShadow = true;
          group.add(strip);
        }
        if (!roadConn.south) {
          const strip = new THREE.Mesh(curbStripWEGeo, curbMat);
          strip.position.set(0, curbY, curbEdge);
          strip.receiveShadow = true;
          group.add(strip);
        }
        if (!roadConn.west) {
          const strip = new THREE.Mesh(curbStripNSGeo, curbMat);
          strip.position.set(-curbEdge, curbY, 0);
          strip.receiveShadow = true;
          group.add(strip);
        }
        if (!roadConn.east) {
          const strip = new THREE.Mesh(curbStripNSGeo, curbMat);
          strip.position.set(curbEdge, curbY, 0);
          strip.receiveShadow = true;
          group.add(strip);
        }
      }

      // Cột đèn đường dọc theo road_urban và road_ring
      addRoadStreetlightPost(
        group,
        isRing ? 0 : 1.52 * s,
        roadTopY + curbH * 0.4,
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

  // Đồng bộ bật castShadow & receiveShadow cho toàn bộ mesh công trình (bỏ qua contact shadow, đường & lòng sông)
  finalizeStructureGroupShadows(group, type);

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

// Scene-level assets survive tile replacement and region switches. Only the
// last unmount may invalidate these caches (including ghost preview maps).
let viewportCount = 0;
export function retainBuildingAssets() {
  viewportCount++;
  let released = false;
  return () => {
    if(released) return;
    released=true;
    if(--viewportCount) return;
    geoCache.forEach(g=>g.dispose());
    geoCache.clear();
    for(const cache of [matCache,roadMatCache]){
      cache.forEach(m=>m.dispose());
      cache.clear();
    }
    roadTexCache.forEach(t=>t.dispose());
    roadTexCache.clear();
    sharedShadowDiscGeo?.dispose();
    sharedShadowDiscGeo=null;
    sharedContactShadowMat?.map?.dispose();
    sharedContactShadowMat?.dispose();
    sharedContactShadowMat=null;
    sharedVietnamFlagMat?.map?.dispose();
    sharedVietnamFlagMat?.dispose();
    sharedVietnamFlagMat=null;
    nightWindowMaterials.forEach(m=>m.dispose());
    streetlightBulbMaterials.forEach(m=>m.dispose());
    nightWindowMaterials.clear();
    streetlightBulbMaterials.clear();
    sharedStreetlightBulbMat=sharedFdiLedMat=sharedWarmNightWindowMat=null;
    sharedMicroBumpTex?.dispose();
    sharedAsphaltBumpTex?.dispose();
    sharedWaterNormalTex?.dispose();
    sharedMicroBumpTex=sharedAsphaltBumpTex=sharedWaterNormalTex=null;
    sharedRedTileRoofTex=sharedRedTileBumpTex=null;
    releaseSurfaceLibrary();
    disposeSignAtlas();
  };
}
