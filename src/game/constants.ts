import {
  AudioSettings,
  BuildingFinancialPreview,
  CityLevel,
  CityLevelSpec,
  DifficultyLevel,
  GraphicsQualityTier,
  LaborTierCounts,
  MacroPolicies,
  OnboardingQuestSpec,
  RegionBiome,
  RoadConnections,
  RoadJunctionType,
  TileData,
  TileType,
  ToolId,
  ToolMetadata,
  TradeResourceType,
  VehicleType,
  WealthLevel,
} from './types';

export interface VehicleKindSpec {
  kind: VehicleType;
  weightPercent: number;
  speedMultiplier: number;
  laneOffset: number;
  label: string;
}

// [VIS-TRAFFIC-PED-2026.14B] Tỷ lệ phân bổ 4 chủng loại phương tiện:
// Xe máy 45% (sát làn phải), Ô tô con 30%, Xe buýt 10%, Xe tải 15%
export const VEHICLE_MIX_SPEC: Record<VehicleType, VehicleKindSpec> = {
  motorbike: {
    kind: 'motorbike',
    weightPercent: 45,
    speedMultiplier: 1.15,
    laneOffset: 0.78,
    label: 'Xe Máy',
  },
  car: {
    kind: 'car',
    weightPercent: 30,
    speedMultiplier: 1.0,
    laneOffset: 0.48,
    label: 'Ô Tô Con',
  },
  bus: {
    kind: 'bus',
    weightPercent: 10,
    speedMultiplier: 0.82,
    laneOffset: 0.48,
    label: 'Xe Buýt',
  },
  truck: {
    kind: 'truck',
    weightPercent: 15,
    speedMultiplier: 0.75,
    laneOffset: 0.48,
    label: 'Xe Tải',
  },
};

export interface GraphicsQualityTierSpec {
  tier: GraphicsQualityTier;
  label: string;
  shadowEnabled: boolean;
  shadowMapSize: number;
  maxVehicles: number;
  maxPedestrians: number;
  pixelRatioCap: number;
  enableWaterFresnel: boolean;
  enableStreetlightPool: boolean;
}

export const GRAPHICS_QUALITY_CAPS: Record<
  GraphicsQualityTier,
  GraphicsQualityTierSpec
> = {
  low: {
    tier: 'low',
    label: 'Thấp',
    shadowEnabled: false,
    shadowMapSize: 0,
    maxVehicles: 90,
    maxPedestrians: 120,
    pixelRatioCap: 1.0,
    enableWaterFresnel: false,
    enableStreetlightPool: false,
  },
  medium: {
    tier: 'medium',
    label: 'Trung bình',
    shadowEnabled: true,
    shadowMapSize: 1024,
    maxVehicles: 180,
    maxPedestrians: 260,
    pixelRatioCap: 1.0,
    enableWaterFresnel: true,
    enableStreetlightPool: true,
  },
  high: {
    tier: 'high',
    label: 'Cao',
    shadowEnabled: true,
    shadowMapSize: 2048,
    maxVehicles: 320,
    maxPedestrians: 450,
    pixelRatioCap: 1.5,
    enableWaterFresnel: true,
    enableStreetlightPool: true,
  },
};

export const GRAPHICS_QUALITY_STORAGE_KEY = 'dtvn_graphics_quality_v1';
export const AUDIO_SETTINGS_STORAGE_KEY = 'dtvn_audio_settings_v1';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  sfxVolume: 0.85,
  ambientVolume: 0.7,
};

export const VEHICLE_PORTAL_APPROACH_TILES = 0.35;
export const VEHICLE_PORTAL_DESPAWN_SECONDS = 0.35;
export const PEDESTRIAN_SIDEWALK_OFFSET_TILES = 0.38;
export const PEDESTRIAN_DOOR_APPROACH_TILES = 0.25;
export const PEDESTRIAN_DOOR_DESPAWN_SECONDS = 0.3;
export const ROAD_CURB_ELEVATION_UNITS = 0.06;
export const MONSOON_ROAD_ROUGHNESS_RATIO = 0.4;

/**
 * [VIS-TRAFFIC-PED-2026.14B] Công thức số lượng xe mục tiêu tỷ lệ thuận với dân số:
 * TargetVehicles = Math.min(Cap_tier, 12 + Math.floor(TotalPopulation / 18))
 */
export function computeTargetVehicleCount(
  totalPopulation: number,
  tier: GraphicsQualityTier
): number {
  const safePop = Math.max(0, Math.floor(totalPopulation || 0));
  const cap = GRAPHICS_QUALITY_CAPS[tier]?.maxVehicles ?? 180;
  return Math.min(cap, 12 + Math.floor(safePop / 18));
}

/**
 * [VIS-TRAFFIC-PED-2026.14B] Công thức mật độ người đi bộ 3D mục tiêu tỷ lệ thuận với dân số:
 * TargetPedestrians = Math.min(PedCap_tier, 15 + Math.floor(TotalPopulation / 12))
 */
export function computeTargetPedestrianCount(
  totalPopulation: number,
  tier: GraphicsQualityTier
): number {
  const safePop = Math.max(0, Math.floor(totalPopulation || 0));
  const cap = GRAPHICS_QUALITY_CAPS[tier]?.maxPedestrians ?? 260;
  return Math.min(cap, 15 + Math.floor(safePop / 12));
}

/**
 * [VIS-3D-2026.12] Tính độ lệch vĩ độ / góc nghiêng quỹ đạo mặt trời theo chu kỳ ngày trong tháng (N1–N30).
 */
export function computeMonthlySolarOrbitOffsets(day: number): {
  azimuthOffsetRad: number;
  zOffsetWorld: number;
  lunarGlowRatio: number;
} {
  const clampedDay = Math.max(1, Math.min(30, Math.round(day || 1)));
  const monthPhase = ((clampedDay - 1) / 30) * Math.PI * 2;
  return {
    azimuthOffsetRad: Math.sin(monthPhase) * 0.16,
    zOffsetWorld: 24 + Math.cos(monthPhase) * 9,
    lunarGlowRatio: 0.5 - 0.5 * Math.cos((clampedDay / 30) * Math.PI * 2),
  };
}

/**
 * [VIS-MODEL-ROAD-2026.14] Phân loại hình học nút giao tự động (Auto-Tiling Road Topology)
 * dựa trên 4 ô lân cận N / S / E / W.
 */
export function classifyRoadTopology(
  conn: RoadConnections
): 'straight_ns' | 'straight_we' | 'corner' | 't_junction' | 'crossroad' {
  const hasNS = conn.north || conn.south;
  const hasWE = conn.west || conn.east;
  const count =
    (conn.north ? 1 : 0) +
    (conn.south ? 1 : 0) +
    (conn.west ? 1 : 0) +
    (conn.east ? 1 : 0);
  if (count >= 4) return 'crossroad';
  if (count === 3) return 't_junction';
  if (count === 2 && hasNS && hasWE) return 'corner';
  if (hasWE && !hasNS) return 'straight_we';
  if (hasNS && !hasWE) return 'straight_ns';
  return conn.orientation === 'EW' ? 'straight_we' : 'straight_ns';
}

export const FLAG_BOULEVARD_UPGRADE_COST_BILLION = 0.03;
export const FLAG_BOULEVARD_GREENERY_UPKEEP_BILLION = 0.004;
export const FLAG_BOULEVARD_HAPPINESS_PER_TILE = 0.5;
export const FLAG_BOULEVARD_HAPPINESS_MAX = 10;
export const FLAG_BOULEVARD_MIN_CLUSTER_FOR_PCI = 6;

// Bản đồ chi tiết 18x18 ô cho mỗi thành phố, tối đa 5 vùng đô thị liên kết
export const GRID_SIZE = 18;
export const REGION_GRID_SIZE = 9;
export const MAX_REGIONS = 5;

// Scale Ngân sách & Nhân khẩu học thực tế theo GDD mới:
// - Ngân sách khởi điểm: 50 Tỷ VNĐ (tương đương vốn doanh nghiệp tầm trung bắt đầu dự án)
// - Giá đền bù giải tỏa đất hoang (BaseEmptyLandPrice): 500.000 VNĐ - 1 Triệu VNĐ / ô (0.0005 - 0.001 Tỷ VNĐ)
// - Mở rộng vùng 9x9: Đạt dân số >= 1.200 người (tương đương 2-3 khu chung cư lấp đầy) & Ngân sách dương >= 10 Tỷ VNĐ
export const STARTING_TREASURY = 50;
export const BASE_EMPTY_LAND_PRICE = 0.0008; // 800.000 VNĐ / ô đất hoang
export const BASE_MARSH_LAND_PRICE = 0.0005; // 500.000 VNĐ / ô đất trũng nông nghiệp
export const EXPANSION_POP_TARGET = 1200;
export const EXPANSION_TREASURY_TARGET = 10;
// REG05.0: Giao thương Liên Vùng & mở khóa vùng mới chỉ yêu cầu
// Thành phố Trung tâm (Vùng 1 / '4,4') đạt CityLevel 5 — không phụ thuộc vùng đang điều hành.
export const INTER_REGION_TRADE_REQUIRED_LEVEL = 5;

export interface DifficultySpecification {
  id: DifficultyLevel;
  label: string;
  shortLabel: string;
  startingTreasury: number;
  upkeepMultiplier: number;
  clearanceCostMultiplier: number;
  initialCrisisTimer: number;
  description: string;
}

export const DIFFICULTY_SPECS: Record<DifficultyLevel, DifficultySpecification> = {
  easy: {
    id: 'easy',
    label: 'Dễ (80 Tỷ · -20% Upkeep)',
    shortLabel: 'Dễ',
    startingTreasury: 80,
    upkeepMultiplier: 0.8,
    clearanceCostMultiplier: 1.0,
    initialCrisisTimer: 3,
    description: 'Ngân sách khởi điểm 80 Tỷ VNĐ, giảm 20% phí duy trì hàng tháng cho mọi công trình và hạ tầng.',
  },
  hard: {
    id: 'hard',
    label: 'Chuẩn (50 Tỷ · Cân Bằng)',
    shortLabel: 'Chuẩn',
    startingTreasury: 50,
    upkeepMultiplier: 1.0,
    clearanceCostMultiplier: 1.0,
    initialCrisisTimer: 3,
    description: 'Ngân sách khởi điểm chuẩn 50 Tỷ VNĐ, chi phí duy trì và đền bù giải tỏa ở mức tiêu chuẩn.',
  },
  expert: {
    id: 'expert',
    label: 'Chuyên Gia (32 Tỷ · +30% Giải Tỏa · Ân Hạn 2 Tháng)',
    shortLabel: 'Chuyên Gia',
    startingTreasury: 32,
    upkeepMultiplier: 1.0,
    clearanceCostMultiplier: 1.3,
    initialCrisisTimer: 2,
    description: 'Ngân sách khởi điểm 32 Tỷ VNĐ, phí đền bù giải tỏa +30%, thời gian ân hạn khủng hoảng rút ngắn còn 2 tháng.',
  },
};

export function getDifficultySpec(difficulty: DifficultyLevel = 'hard'): DifficultySpecification {
  return DIFFICULTY_SPECS[difficulty] ?? DIFFICULTY_SPECS.hard;
}

// Chu kỳ thời gian thực tế (GFX-01): Tạm dừng, Mặc định 6s/N (6000ms), Chậm 120s/N (120000ms)
export const MIN_DAY_TICK_MS = 5000;
export const DEFAULT_DAY_TICK_MS = 6000;
export const MAX_DAY_TICK_MS = 120000;
export const ALLOWED_DAY_TICK_MS = [6000, 120000] as const;

// MDP-01: Cơ chế nâng cấp Cống thoát nước tại chỗ & thấu chi khẩn cấp chống ngập
export const DRAINAGE_BUILD_COST = 0.015; // 15 Triệu VNĐ (Cống Cấp 1: 1 ô)
export const DRAINAGE_UPGRADE_COST = 0.03; // 30 Triệu VNĐ (Nâng cấp Cấp 2: 1 ô tâm + 6 ô xung quanh)
export const DRAINAGE_MONTHLY_UPKEEP = 0.005; // 5 Triệu VNĐ/tháng (giữ nguyên trước và sau nâng cấp)
export const DRAINAGE_UPGRADED_EXTRA_TILES = 6;
export const EMERGENCY_DRAINAGE_OVERDRAFT = -1.5; // Thấu chi khẩn cấp hạ tầng chống ngập tới -1,5 Tỷ VNĐ

// DeP-FN02, ECON-03, ECON04.0 & MUP01-TRADE: Gói cứu trợ thiên tai, Đấu giá Đất Đỏ & Trần sổ tiết kiệm
export const DISASTER_RELIEF_GRANT_BILLION = 2;
export const MAX_SAVINGS_ACCOUNTS = 20;
export const PUBLIC_LAND_MIN_HOLD_DAYS = 60;
export const PUBLIC_LAND_STANDARD_REFUND_RATE = 0.85;
export const PUBLIC_LAND_EARLY_REFUND_RATE = 0.5;
export const PUBLIC_LAND_AUCTION_DURATION_DAYS = 10;
export const SPONTANEOUS_SURCHARGE_TAX_RATE = 0.25;
export const SPONTANEOUS_SURCHARGE_TAX_PERCENT = 25;
/**
 * ECON-03 Rev.1: Hồ sơ công trình tư nhân có thể xuất hiện khi Đấu giá Đất Đỏ.
 * `minCityLevel` giới hạn theo cấp đô thị của vùng; `requiredEducated` yêu cầu
 * nguồn nhân lực Bằng cấp tối thiểu đang sẵn có trong vùng.
 */
export interface PrivateAuctionBuildingEntry {
  type: TileType;
  minCityLevel: CityLevel;
  requiredEducated: number;
}

export const PRIVATE_AUCTION_BUILDING_POOL: PrivateAuctionBuildingEntry[] = [
  // Level 1: Nhà ống / cửa hàng phổ thông
  { type: 'res_low', minCityLevel: 1, requiredEducated: 0 },
  { type: 'com_street', minCityLevel: 1, requiredEducated: 0 },
  { type: 'com_market', minCityLevel: 1, requiredEducated: 0 },
  // Level 2: Chung cư mini
  { type: 'res_mid', minCityLevel: 2, requiredEducated: 0 },
  // Level 3: Siêu thị / trường tư
  { type: 'com_mall', minCityLevel: 3, requiredEducated: 6 },
  { type: 'priv_school', minCityLevel: 3, requiredEducated: 6 },
  // Level 4: Chung cư cao tầng / bệnh viện tư
  { type: 'res_high', minCityLevel: 4, requiredEducated: 0 },
  { type: 'priv_hospital', minCityLevel: 4, requiredEducated: 6 },
  // Level 5: Văn phòng Tài chính
  { type: 'com_office', minCityLevel: 5, requiredEducated: 8 },
];

/** Tỷ lệ phân bổ cư dân cố định theo 3 phân khúc nhà ở (Phổ thông / Trung cấp / Bằng cấp). */
export const RESIDENTIAL_TIER_COMPOSITION: Record<
  'res_low' | 'res_mid' | 'res_high',
  LaborTierCounts
> = {
  res_low: { unskilled: 15, skilled: 0, educated: 0 },
  res_mid: { unskilled: 48, skilled: 60, educated: 12 },
  res_high: { unskilled: 0, skilled: 90, educated: 110 },
};

export interface BuildingSpecification {
  costBillion: number;            // Chi phí xây dựng (Tỷ VNĐ)
  constructionDays: number;       // Số ngày hoàn thiện xây dựng (1-2 ngày cho đường/thủy lợi/nhỏ, 3-5 ngày cho cao tầng)
  maxCapacity: number;            // Sức chứa cư dân tối đa (MaxCapacity, khởi tạo CurrentOccupants = 0)
  minimumWealthLevel: WealthLevel;// Phân tầng BĐS ('high' cấm lao động phổ thông)
  requiredWorkers: LaborTierCounts;// Nhu cầu nhân sự (Job Slots: 20-50 người cho Bệnh viện/Trường học...)
  baseGrossOutputBillion: number; // Doanh thu cơ sở mỗi tháng khi đủ 100% nhân sự (Tỷ VNĐ)
  maintenanceBillion: number;     // Chi phí vận hành mỗi tháng (Tỷ VNĐ)
}

export const BUILDING_SPECS: Record<TileType, BuildingSpecification> = {
  empty_land: {
    costBillion: 0,
    constructionDays: 0,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0,
  },
  lowland_marsh: {
    costBillion: 0,
    constructionDays: 0,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0,
  },
  river_water: {
    costBillion: 0,
    constructionDays: 0,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0,
  },
  // Đường đất / Hẻm nhỏ: 8 Triệu VNĐ / ô (nằm trong khoảng 5 - 10 Triệu VNĐ / ô), hoàn thiện trong 1 ngày
  road_alley: {
    costBillion: 0.008,
    constructionDays: 1,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.001,
  },
  // Đường nhựa nhỏ / đô thị: 65 Triệu VNĐ / ô (nằm trong khoảng 50 - 80 Triệu VNĐ / ô), hoàn thiện trong 1 ngày
  road_urban: {
    costBillion: 0.065,
    constructionDays: 1,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.005,
  },
  // Đường Vành Đai: 220 Triệu VNĐ / ô (0.22 Tỷ), Upkeep 0.01 Tỷ / ô / tháng, không nối trực tiếp road_alley
  road_ring: {
    costBillion: 0.22,
    constructionDays: 1,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.01,
  },
  // Cao tốc / Quốc lộ: 450 Triệu VNĐ / ô, hoàn thiện trong 2 ngày
  road_highway: {
    costBillion: 0.45,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.02,
  },
  // Nhà phố / Nhà ống hẻm nhỏ: Sức chứa 15 người (LABOR02.0), khởi tạo 0/15, hoàn thiện nhanh trong 1 ngày
  res_low: {
    costBillion: 0.8,
    constructionDays: 1,
    maxCapacity: 15,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0,
  },
  // Chung cư mini / thấp tầng: Sức chứa 120 người (30-50 hộ ~ 100-150 người), khởi tạo 0/120, hoàn thiện 3 ngày
  res_mid: {
    costBillion: 8.5,
    constructionDays: 3,
    maxCapacity: 120,
    minimumWealthLevel: 'mid',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0,
  },
  // Chung cư tầm trung / cao cấp: Giá 32 Tỷ VNĐ (mốc 30-35 Tỷ VNĐ), Sức chứa 200 người (LABOR02.0),
  // MinimumWealthLevel = 'high' (Cấm lao động phổ thông, chỉ nhận Lao động trung cấp & Có bằng cấp!)
  res_high: {
    costBillion: 32,
    constructionDays: 5,
    maxCapacity: 200,
    minimumWealthLevel: 'high',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0,
  },
  com_street: {
    costBillion: 1.5,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 12, skilled: 6, educated: 2 }, // 20 nhân sự
    baseGrossOutputBillion: 3.2,
    maintenanceBillion: 0.05,
  },
  // Chợ truyền thống: Cần 30 nhân sự (chủ yếu lao động phổ thông), hoàn thiện 2 ngày
  com_market: {
    costBillion: 2.4,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 22, skilled: 6, educated: 2 }, // 30 nhân sự
    baseGrossOutputBillion: 6.5,
    maintenanceBillion: 0.08,
  },
  // Trung tâm thương mại & Siêu thị: Cần 45 nhân sự, hoàn thiện 4 ngày
  com_mall: {
    costBillion: 14,
    constructionDays: 4,
    maxCapacity: 0,
    minimumWealthLevel: 'mid',
    requiredWorkers: { unskilled: 10, skilled: 25, educated: 10 }, // 45 nhân sự
    baseGrossOutputBillion: 18,
    maintenanceBillion: 0.25,
  },
  // Văn phòng Tài chính: Giá 18 Tỷ, Upkeep 0.3 Tỷ, cần lao động Bằng cấp & Trung cấp, sinh CIT/PIT lớn & hoàn vốn ~15 tháng
  com_office: {
    costBillion: 18,
    constructionDays: 4,
    maxCapacity: 0,
    minimumWealthLevel: 'high',
    requiredWorkers: { unskilled: 0, skilled: 16, educated: 24 }, // 40 nhân sự (0 Phổ thông, 16 Trung cấp, 24 Bằng cấp)
    baseGrossOutputBillion: 12.5,
    maintenanceBillion: 0.3,
  },
  // Nông lâm thủy sản: Công trình nhỏ hoàn thiện 1 ngày, cần 20 nhân sự, nuôi tối đa 180 dân
  agr_farm: {
    costBillion: 0.65,
    constructionDays: 1,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 15, skilled: 4, educated: 1 }, // 20 nhân sự
    baseGrossOutputBillion: 4.2,
    maintenanceBillion: 0.03,
  },
  // Xưởng Chế biến Thực phẩm: Giá 4.5 Tỷ, Upkeep 0.1 Tỷ, nhận bonus từ agr_farm
  ind_food: {
    costBillion: 4.5,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 18, skilled: 9, educated: 3 }, // 30 nhân sự
    baseGrossOutputBillion: 9.2,
    maintenanceBillion: 0.1,
  },
  // Nhà máy sản xuất: Cần 40 nhân sự, hoàn thiện 3 ngày (Gây ô nhiễm bán kính 2 ô giảm -4 Hạnh phúc mỗi ô dân cư)
  ind_factory: {
    costBillion: 9.5,
    constructionDays: 3,
    maxCapacity: 0,
    minimumWealthLevel: 'mid',
    requiredWorkers: { unskilled: 22, skilled: 13, educated: 5 }, // 40 nhân sự
    baseGrossOutputBillion: 14,
    maintenanceBillion: 0.2,
  },
  // Tổ hợp công nghệ cao FDI: Cần 50 nhân sự (35 kỹ sư có bằng cấp, 15 kỹ thuật viên), hoàn thiện 5 ngày
  ind_fdi: {
    costBillion: 28,
    constructionDays: 5,
    maxCapacity: 0,
    minimumWealthLevel: 'high',
    requiredWorkers: { unskilled: 0, skilled: 15, educated: 35 }, // 50 nhân sự
    baseGrossOutputBillion: 36,
    maintenanceBillion: 0.4,
  },
  // UBND & Hành chính công: Cần 25 nhân sự, hoàn thiện 2 ngày
  pub_admin: {
    costBillion: 4.2,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'mid',
    requiredWorkers: { unskilled: 3, skilled: 12, educated: 10 }, // 25 nhân sự
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.35,
  },
  // Tổ hợp Y tế & Giáo dục (tương thích ngược):
  pub_edu_med: {
    costBillion: 12.5,
    constructionDays: 4,
    maxCapacity: 0,
    minimumWealthLevel: 'high',
    requiredWorkers: { unskilled: 5, skilled: 10, educated: 20 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.5,
  },
  // 1A. NHÓM Y TẾ - BỆNH VIỆN CÔNG (Public Hospital):
  // Ngân sách nhà nước bù lỗ (Chi phí duy trì âm hàng tháng - Upkeep), không thu CIT, tối đa hóa An sinh & Hạnh phúc cho mọi tầng lớp
  pub_hospital: {
    costBillion: 11.5,
    constructionDays: 4,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 5, skilled: 10, educated: 20 }, // 35 nhân sự (20 Bác sĩ công lập)
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.42,
  },
  // 1B. NHÓM Y TẾ - BỆNH VIỆN TƯ NHÂN (Private Hospital):
  // Hoạt động như doanh nghiệp thương mại tự chủ tài chính (Upkeep ngân sách = 0), thu viện phí và đóng Thuế TNDN (CIT) trực tiếp vào ngân sách, đòi hỏi dân cư có thu nhập tương xứng
  priv_hospital: {
    costBillion: 16.0,
    constructionDays: 4,
    maxCapacity: 0,
    minimumWealthLevel: 'mid',
    requiredWorkers: { unskilled: 4, skilled: 12, educated: 22 }, // 38 nhân sự (22 Bác sĩ chuyên khoa)
    baseGrossOutputBillion: 7.5,
    maintenanceBillion: 0,
  },
  // 2A. NHÓM GIÁO DỤC - TRƯỜNG HỌC CÔNG (Public School):
  // Tiêu tốn ngân sách vận hành nhà nước (Upkeep âm hàng tháng), không thu CIT, tăng mạnh chỉ số Hạnh phúc & An sinh xã hội
  pub_school: {
    costBillion: 8.5,
    constructionDays: 3,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 4, skilled: 8, educated: 18 }, // 30 nhân sự (18 Giáo viên biên chế)
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.28,
  },
  // 2B. NHÓM GIÁO DỤC - TRƯỜNG QUỐC TẾ / TƯ THỤC (Private / International School):
  // Học phí cao, tự chủ tài chính (Upkeep ngân sách = 0), đóng Thuế TNDN (CIT) trực tiếp vào ngân sách thành phố, đòi hỏi dân cư thu nhập cao
  priv_school: {
    costBillion: 14.0,
    constructionDays: 4,
    maxCapacity: 0,
    minimumWealthLevel: 'high',
    requiredWorkers: { unskilled: 3, skilled: 10, educated: 22 }, // 35 nhân sự (22 Giảng viên quốc tế)
    baseGrossOutputBillion: 6.2,
    maintenanceBillion: 0,
  },
  // Công an & PCCC: Cần 25 nhân sự, hoàn thiện 2 ngày
  pub_security: {
    costBillion: 3.2,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'mid',
    requiredWorkers: { unskilled: 5, skilled: 15, educated: 5 }, // 25 nhân sự
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.3,
  },
  // Công trình Thủy lợi, Điện & Xử lý rác: Chỉ mất 2 ngày hoàn thiện, cần 25 nhân sự
  util_power_water: {
    costBillion: 4.8,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'mid',
    requiredWorkers: { unskilled: 8, skilled: 10, educated: 7 }, // 25 nhân sự
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.35,
  },
  // Tổ hợp Sân vận động & Showbiz (Phím tắt [J]): Cần 40 nhân sự, hoàn thiện 5 ngày
  showbiz_stadium: {
    costBillion: 24,
    constructionDays: 5,
    maxCapacity: 0,
    minimumWealthLevel: 'high',
    requiredWorkers: { unskilled: 8, skilled: 14, educated: 18 }, // 40 nhân sự
    baseGrossOutputBillion: 22,
    maintenanceBillion: 0.45,
  },
  // Công viên / Cây xanh (Lv.1): +4 An Sinh cho cụm dân cư trong bán kính 2 ô
  park: {
    costBillion: 0.35,
    constructionDays: 1,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 2, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.015,
  },
  // BLD01: Bưu Điện & Dịch Vụ Công (giữ key lưu cũ `clinic`) — Lv.1, +6 An Sinh bán kính 4 ô & +2% PCI
  clinic: {
    costBillion: 1.8,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 2, skilled: 2, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.08,
  },
  // Nhà Văn hóa phường (Lv.2): +10 An Sinh trong bán kính phục vụ
  community: {
    costBillion: 2.2,
    constructionDays: 2,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 2, skilled: 4, educated: 2 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.09,
  },
  // Ga Tàu liên vùng (Lv.5): Giao thương & điều phối nhân lực liên vùng
  infra_train_station: {
    costBillion: 26,
    constructionDays: 4,
    maxCapacity: 0,
    minimumWealthLevel: 'mid',
    requiredWorkers: { unskilled: 8, skilled: 14, educated: 8 },
    baseGrossOutputBillion: 2.5,
    maintenanceBillion: 0.35,
  },
  // RI01 - Viện Nghiên Cứu Công Lập: 150 Bằng cấp · 30 Trung cấp · 0 Phổ thông (180 nhân sự)
  research_institute: {
    costBillion: 30,
    constructionDays: 5,
    maxCapacity: 0,
    minimumWealthLevel: 'high',
    requiredWorkers: { unskilled: 0, skilled: 30, educated: 150 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0.55,
  },
  // NU01 - Đại học Quốc Gia: 150 Bằng cấp · 70 Trung cấp · 0 Phổ thông (220 nhân sự, base upkeep 4.5 Tỷ)
  national_university: {
    costBillion: 42,
    constructionDays: 5,
    maxCapacity: 0,
    minimumWealthLevel: 'high',
    requiredWorkers: { unskilled: 0, skilled: 70, educated: 150 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 4.5,
  },
  gateway_port: {
    costBillion: 0,
    constructionDays: 0,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0,
  },
  gateway_station: {
    costBillion: 0,
    constructionDays: 0,
    maxCapacity: 0,
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    baseGrossOutputBillion: 0,
    maintenanceBillion: 0,
  },
};

/**
 * Định dạng tiền tệ Việt Nam thông minh (Hỗ trợ từ 500.000 VNĐ, 8 Triệu VNĐ đến 50 Tỷ VNĐ)
 */
export function formatVnd(billionAmount: number, includeVnd = false): string {
  const abs = Math.abs(billionAmount);
  const sign = billionAmount < 0 ? '-' : '';
  const suffix = includeVnd ? ' VNĐ' : '';

  if (abs === 0) return `0 Tỷ${suffix}`;
  if (abs < 0.001) {
    const dong = Math.round(abs * 1_000_000_000);
    return `${sign}${dong.toLocaleString('vi-VN')} đ`;
  }
  if (abs < 1) {
    const million = Number((abs * 1000).toFixed(1));
    return `${sign}${million.toLocaleString('vi-VN')} Triệu${suffix}`;
  }
  const formattedBillion =
    abs >= 100
      ? Math.round(abs).toLocaleString('vi-VN')
      : Number(abs.toFixed(2)).toLocaleString('vi-VN');
  return `${sign}${formattedBillion} Tỷ${suffix}`;
}

export const TOOLS: ToolMetadata[] = [
  {
    id: 'road_alley',
    name: 'Đường Đất / Hẻm Nhỏ (8 Triệu/ô · 1 Ngày)',
    shortName: 'Đường Hẻm',
    category: 'road',
    cost: BUILDING_SPECS.road_alley.costBillion,
    constructionDays: BUILDING_SPECS.road_alley.constructionDays,
    keyHint: '1',
    roleClue: 'Tự nối ngã 3/ngã 4 · Thi công 1 ngày',
    prerequisiteLabel: 'Đặt tự do trên đất trống',
    description:
      'Chi phí san lấp cơ bản chỉ 8 Triệu VNĐ/ô, hoàn thiện trong 1 ngày. Tự động bắt dính (Snap) tạo ngã ba chữ T hoặc ngã tư khi đặt cạnh đường khác.',
  },
  {
    id: 'road_urban',
    name: 'Đường Nhựa Đô Thị (65 Triệu/ô · 1 Ngày)',
    shortName: 'Đường Nhựa',
    category: 'road',
    cost: BUILDING_SPECS.road_urban.costBillion,
    constructionDays: BUILDING_SPECS.road_urban.constructionDays,
    keyHint: '2',
    roleClue: '4 làn + Vỉa hè · Tự nối T-Junction · 1 ngày',
    prerequisiteLabel: 'Đặt tự do trên đất hoặc bắc cầu qua sông',
    description:
      'Đường nhựa đô thị giá 65 Triệu VNĐ/ô, hoàn thiện trong 1 ngày. Tự động nhận diện đường lân cận để tạo ngã ba chữ T (T-junction) hoặc ngã tư (Cross-intersection).',
  },
  {
    id: 'road_ring',
    name: 'Đường Vành Đai Đô Thị (220 Triệu/ô · 1 Ngày)',
    shortName: 'Đường Vành Đai',
    category: 'road',
    cost: BUILDING_SPECS.road_ring.costBillion,
    constructionDays: BUILDING_SPECS.road_ring.constructionDays,
    keyHint: '3',
    roleClue: 'Đại lộ Vành Đai · Chỉ nối Đường Nhựa/Cao Tốc · +Chuỗi cung ứng',
    prerequisiteLabel: 'Đặt tự do hoặc bắc cầu · Không nối trực tiếp Đường Hẻm [F1 · 1]',
    description:
      'Trục đại lộ vành đai phân luồng xe tải và tăng chỉ số cung ứng cục bộ (Local Supply). Chỉ kết nối với Đường Vành Đai, Đường Nhựa Đô Thị và Cao Tốc — tuyệt đối không đấu nối trực tiếp với Đường Hẻm nhỏ.',
  },
  {
    id: 'road_highway',
    name: 'Cao Tốc Trên Cao (450 Triệu/ô · 2 Ngày)',
    shortName: 'Cao Tốc',
    category: 'road',
    cost: BUILDING_SPECS.road_highway.costBillion,
    constructionDays: BUILDING_SPECS.road_highway.constructionDays,
    keyHint: '4',
    roleClue: '6 làn Logistics · Bắc cầu qua sông · 2 ngày',
    prerequisiteLabel: 'Đặt tự do trên đất hoặc bắc cầu qua sông',
    description:
      'Quốc lộ / Cao tốc trên cao dành cho xe tải nặng & Container, hoàn thiện trong 2 ngày.',
  },
  {
    id: 'res_low',
    name: 'Nhà Ống Phố Cổ (0 / 15 Người · 1 Ngày)',
    shortName: 'Nhà Ống Phố Cổ (15)',
    category: 'zoning',
    cost: BUILDING_SPECS.res_low.costBillion,
    constructionDays: BUILDING_SPECS.res_low.constructionDays,
    keyHint: '1',
    roleClue: 'Sức chứa 0/15 người (100% Phổ thông) · Cần sát Đường [F1 · 1-4]',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Nhà Ống Phố Cổ (MaxCapacity: 15 người, khởi tạo 0/15, 100% lao động Phổ thông). Yêu cầu đặt sát cạnh đường giao thông. Sau 1 ngày xây xong, người lao động Phổ thông sẽ di cư tự nhiên vào ở.',
  },
  {
    id: 'res_mid',
    name: 'Chung Cư Mini (0 / 120 Người · 3 Ngày)',
    shortName: 'Chung Cư Mini (120)',
    category: 'zoning',
    cost: BUILDING_SPECS.res_mid.costBillion,
    constructionDays: BUILDING_SPECS.res_mid.constructionDays,
    keyHint: '2',
    roleClue: '0/120 người (48 PT · 60 TC · 12 BC) · Cần sát Đường [F1 · 1-4]',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Chung Cư Mini tầm thấp (MaxCapacity: 120 người, tỷ lệ chuẩn 40% Phổ thông · 50% Trung cấp · 10% Bằng cấp). Yêu cầu đặt sát đường giao thông.',
  },
  {
    id: 'res_high',
    name: 'CC Cao Cấp (0 / 200 Người · 32 Tỷ · 5 Ngày)',
    shortName: 'CC Cao Cấp (200)',
    category: 'zoning',
    cost: BUILDING_SPECS.res_high.costBillion,
    constructionDays: BUILDING_SPECS.res_high.constructionDays,
    keyHint: '3',
    roleClue: '0/200 người (0 PT · 90 TC · 110 BC) · Cần Đường Nhựa / Vành Đai / Cao Tốc',
    prerequisiteLabel: 'Yêu cầu sát Đường Nhựa [F1 · 2], Vành Đai [F1 · 3] hoặc Cao Tốc [F1 · 4]',
    description:
      'Chung cư cao cấp cao tầng (32 Tỷ VNĐ, MaxCapacity: 200 người, tỷ lệ chuẩn 45% Trung cấp · 55% Bằng cấp). Yêu cầu đặt sát Đường Nhựa/Vành Đai/Cao Tốc và không cho phép Lao động Phổ thông vào ở.',
  },
  {
    id: 'com_market',
    name: 'Chợ Truyền Thống (Cần 30 Nhân Sự · 2 Ngày)',
    shortName: 'Chợ Truyền Thống',
    category: 'zoning',
    cost: BUILDING_SPECS.com_market.costBillion,
    constructionDays: BUILDING_SPECS.com_market.constructionDays,
    keyHint: '4',
    roleClue: 'Job Slots: 30 người · Cần sát Đường [F1 · 1-4]',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Tạo 30 việc làm cho tiểu thương và lao động phổ thông. Bắt buộc phải quy hoạch sát cạnh đường giao thông.',
  },
  {
    id: 'com_mall',
    name: 'Trung Tâm Thương Mại (Cần 45 Nhân Sự · 4 Ngày)',
    shortName: 'TT Thương Mại',
    category: 'zoning',
    cost: BUILDING_SPECS.com_mall.costBillion,
    constructionDays: BUILDING_SPECS.com_mall.constructionDays,
    keyHint: '5',
    roleClue: 'Job Slots: 45 người · Cần Đường Nhựa + Điện [F3 · 7]',
    prerequisiteLabel: 'Yêu cầu sát Đường Nhựa/Vành Đai/Cao Tốc + Thủy Lợi & Điện [F3 · 7]',
    description:
      'Trung tâm thương mại hiện đại cần 45 nhân sự. Yêu cầu đặt sát Đường Nhựa/Vành Đai/Cao Tốc và thành phố đã xây dựng Thủy Lợi & Điện [F3 · 7].',
  },
  {
    id: 'com_office',
    name: 'Văn Phòng Tài Chính (18 Tỷ · Cần 40 Nhân Sự · 4 Ngày)',
    shortName: 'Văn Phòng TC',
    category: 'zoning',
    cost: BUILDING_SPECS.com_office.costBillion,
    constructionDays: BUILDING_SPECS.com_office.constructionDays,
    keyHint: '6',
    roleClue: '25 Trí thức · Thuế CIT/PIT đột biến khi PCI ≥ 65',
    prerequisiteLabel: 'Yêu cầu sát Đường Nhựa/Vành Đai/Cao Tốc + Điện [F3 · 7]',
    description:
      'Cao ốc Văn phòng Tài chính & Ngân hàng cần 40 nhân sự chất lượng cao (25 lao động có bằng cấp). Mang lại nguồn thu CIT và PIT đột biến khi chỉ số PCI đạt từ 65 điểm trở lên.',
  },
  {
    id: 'agr_farm',
    name: 'Nông Lâm & Thủy Hải Sản (Nuôi 180 Dân · 20 Nhân Sự · 1 Ngày)',
    shortName: 'Nông Thủy Sản',
    category: 'zoning',
    cost: BUILDING_SPECS.agr_farm.costBillion,
    constructionDays: BUILDING_SPECS.agr_farm.constructionDays,
    keyHint: '7',
    roleClue: 'Nuôi 180 dân (Nông trường: 306 dân) · Đất hoặc mặt sông · 1 ngày',
    prerequisiteLabel: 'Đặt trên đất trống, đất trũng hoặc mặt sông nuôi thủy sản',
    description:
      'Mỗi vùng canh tác nông thủy sản nuôi 180 dân (nâng cấp Nông trường / Trang trại Thủy sản lên +70% sản lượng & 306 dân) và cung cấp nguyên liệu cho Xưởng Thực phẩm.',
  },
  {
    id: 'ind_food',
    name: 'Xưởng Chế Biến Thực Phẩm (4,5 Tỷ · 30 Nhân Sự · 2 Ngày)',
    shortName: 'Xưởng Thực Phẩm',
    category: 'zoning',
    cost: BUILDING_SPECS.ind_food.costBillion,
    constructionDays: BUILDING_SPECS.ind_food.constructionDays,
    keyHint: '8',
    roleClue: 'Job Slots: 30 người · +Bonus sản lượng gần Nông Trại [F2 · 7]',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Xưởng chế biến nông thủy sản sạch (không gây ô nhiễm nặng như Nhà máy SX), nhận thưởng sản lượng lớn khi đặt trong bán kính cung ứng của Nông Trại [F2 · 7].',
  },
  {
    id: 'ind_factory',
    name: 'Nhà Máy Sản Xuất (Cần 40 Nhân Sự · 3 Ngày)',
    shortName: 'Nhà Máy SX',
    category: 'zoning',
    cost: BUILDING_SPECS.ind_factory.costBillion,
    constructionDays: BUILDING_SPECS.ind_factory.constructionDays,
    keyHint: '9',
    roleClue: 'Job Slots: 40 người · Ô nhiễm -4 Hạnh phúc bán kính 2 ô',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Nhà máy công nghiệp nặng cần 40 công nhân & kỹ thuật viên. Lưu ý: Khói bụi làm giảm -4 điểm Hạnh phúc đối với mỗi ô Khu Dân Cư nằm trong bán kính 2 ô.',
  },
  {
    id: 'ind_fdi',
    name: 'Tổ Hợp Công Nghệ Cao FDI (Cần 50 Kỹ Sư · 5 Ngày)',
    shortName: 'Tổ Hợp FDI',
    category: 'zoning',
    cost: BUILDING_SPECS.ind_fdi.costBillion,
    constructionDays: BUILDING_SPECS.ind_fdi.constructionDays,
    keyHint: '0',
    roleClue: '50 Kỹ sư · Cần Đường Nhựa + Điện [F3 · 7] + PCI ≥ 55',
    prerequisiteLabel: 'Yêu cầu sát Đường Nhựa/Vành Đai/Cao Tốc + Điện [F3 · 7] + PCI ≥ 55',
    description:
      'Nhà máy bán dẫn FDI. Yêu cầu thành phố đã có Thủy Lợi & Điện [F3 · 7], chỉ số PCI ≥ 55 và đặt sát Đường Nhựa/Vành Đai/Cao Tốc.',
  },
  {
    id: 'pub_admin',
    name: 'UBND & Hành Chính Công (Cần 25 Nhân Sự · 2 Ngày)',
    shortName: 'Hành Chính Công',
    category: 'infra',
    cost: BUILDING_SPECS.pub_admin.costBillion,
    constructionDays: BUILDING_SPECS.pub_admin.constructionDays,
    keyHint: '1',
    roleClue: '25 Nhân sự · Xóa 12% thất thoát thuế · +30% Hành chính PCI',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Nâng cao hiệu quả giải quyết thủ tục đầu tư (+PCI) và chống thất thoát 12% thu thuế CIT/PIT của thành phố. Cần 25 cán bộ hành chính & chuyên viên.',
  },
  {
    id: 'pub_hospital',
    name: 'Bệnh Viện Công Lập (Upkeep -420Tr/tháng · +An Sinh Tối Đa · 4 Ngày)',
    shortName: 'Bệnh Viện Công',
    category: 'infra',
    cost: BUILDING_SPECS.pub_hospital.costBillion,
    constructionDays: BUILDING_SPECS.pub_hospital.constructionDays,
    keyHint: '2',
    roleClue: 'Khối Công · Bù lỗ -0.42 Tỷ/th · Tối đa An sinh & Hạnh phúc',
    prerequisiteLabel: 'Yêu cầu đặt sát Đường Nhựa [F1 · 2], Vành Đai [F1 · 3] hoặc Cao Tốc [F1 · 4]',
    description:
      'Bệnh viện Công lập được ngân sách nhà nước bù lỗ (phí duy trì âm 420 Triệu/tháng), phục vụ mọi tầng lớp nhân dân giúp tối đa hóa chỉ số An sinh và Hạnh phúc.',
  },
  {
    id: 'priv_hospital',
    name: 'Bệnh Viện Tư Nhân Quốc Tế (Tự Chủ · Đóng Thuế CIT · 4 Ngày)',
    shortName: 'Bệnh Viện Tư',
    category: 'infra',
    cost: BUILDING_SPECS.priv_hospital.costBillion,
    constructionDays: BUILDING_SPECS.priv_hospital.constructionDays,
    keyHint: '3',
    roleClue: 'Khối Tư · Tự chủ tài chính · Đóng thuế CIT · Cần dân thu nhập khá',
    prerequisiteLabel: 'Yêu cầu đặt sát Đường Nhựa [F1 · 2], Vành Đai [F1 · 3] hoặc Cao Tốc [F1 · 4]',
    description:
      'Bệnh viện Tư nhân hoạt động như doanh nghiệp thương mại: tự thu viện phí (không tốn phí duy trì ngân sách), đóng thuế CIT trực tiếp vào ngân sách nhưng đòi hỏi cư dân có thu nhập tương xứng.',
  },
  {
    id: 'pub_school',
    name: 'Trường Học Công Lập (Upkeep -280Tr/tháng · +Hạnh Phúc · 3 Ngày)',
    shortName: 'Trường Học Công',
    category: 'infra',
    cost: BUILDING_SPECS.pub_school.costBillion,
    constructionDays: BUILDING_SPECS.pub_school.constructionDays,
    keyHint: '4',
    roleClue: 'Khối Công · Phí vận hành -0.28 Tỷ/th · Tăng mạnh Hạnh phúc',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Trường học Công lập sử dụng ngân sách vận hành nhà nước (-280 Triệu/tháng) để phổ cập giáo dục cho mọi gia đình, tăng mạnh chỉ số Hạnh phúc và ổn định xã hội.',
  },
  {
    id: 'priv_school',
    name: 'Trường Quốc Tế / Tư Thục (Học Phí Cao · Đóng Thuế CIT · 4 Ngày)',
    shortName: 'Trường Tư Thục',
    category: 'infra',
    cost: BUILDING_SPECS.priv_school.costBillion,
    constructionDays: BUILDING_SPECS.priv_school.constructionDays,
    keyHint: '5',
    roleClue: 'Khối Tư · Học phí cao · Đóng thuế CIT · Cần dân trí thức/trung lưu',
    prerequisiteLabel: 'Yêu cầu đặt sát Đường Nhựa [F1 · 2], Vành Đai [F1 · 3] hoặc Cao Tốc [F1 · 4]',
    description:
      'Trường Quốc tế / Tư thục thu học phí cao, tự chủ tài chính hoàn toàn và đóng thuế CIT trực tiếp vào ngân sách thành phố, đòi hỏi cư dân có thu nhập trung lưu & trí thức.',
  },
  {
    id: 'pub_security',
    name: 'Công An & PCCC (Cần 25 Nhân Sự · 2 Ngày)',
    shortName: 'Công An & PCCC',
    category: 'infra',
    cost: BUILDING_SPECS.pub_security.costBillion,
    constructionDays: BUILDING_SPECS.pub_security.constructionDays,
    keyHint: '6',
    roleClue: 'Job Slots: 25 người · Cần sát Đường [F1 · 1-4]',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Đảm bảo an ninh trật tự và phòng cháy chữa cháy, hoàn thiện trong 2 ngày. Yêu cầu đặt sát đường giao thông.',
  },
  {
    id: 'util_power_water',
    name: 'Thủy Lợi, Điện & Cấp Thoát Nước (250 Dân / 20 Công Trình · 2 Ngày)',
    shortName: 'Thủy Lợi & Điện',
    category: 'infra',
    cost: BUILDING_SPECS.util_power_water.costBillion,
    constructionDays: BUILDING_SPECS.util_power_water.constructionDays,
    keyHint: '7',
    roleClue: 'Cấp 250 dân & 20 CT (Nâng cấp Nhà máy: 1.000 dân & 60 CT)',
    prerequisiteLabel: 'Đặt tự do trên đất quy hoạch',
    description:
      'Mỗi trạm hoàn thiện cấp công suất 250 dân và 20 công trình (có thể nâng cấp tại chỗ thành Nhà máy Điện Nước: 1.000 hộ dân & 60 công trình). Nếu quá tải (>100%), sản lượng kinh tế giảm 35% và -8 Hạnh phúc.',
  },
  {
    id: 'showbiz_stadium',
    name: 'Sân Vận Động & Showbiz ([F3 · 8] · Concert [J] · 40 Nhân Sự · 5 Ngày)',
    shortName: 'Tổ Hợp Showbiz',
    category: 'infra',
    cost: BUILDING_SPECS.showbiz_stadium.costBillion,
    constructionDays: BUILDING_SPECS.showbiz_stadium.constructionDays,
    keyHint: 'J',
    roleClue: 'Tab [F3 · 8] · Tổ chức Concert [J] · Cần Đường Nhựa + Điện + Dân ≥ 80',
    prerequisiteLabel: 'Yêu cầu sát Đường Nhựa/Vành Đai/Cao Tốc + Điện [F3 · 7] + Dân ≥ 80',
    description:
      'Tổ hợp sự kiện văn hóa giải trí (Tab [F3 · 8], phím tắt Đại Nhạc Hội [J], không trùng WASD). Khi xây xong và có tối thiểu 20/40 nhân sự làm việc mới mở khóa chức năng Tổ chức Đại Nhạc Hội!',
  },
  {
    id: 'park',
    name: 'Công Viên & Cây Xanh (350 Triệu · +4 An Sinh · 1 Ngày)',
    shortName: 'Công Viên',
    category: 'infra',
    cost: BUILDING_SPECS.park.costBillion,
    constructionDays: BUILDING_SPECS.park.constructionDays,
    keyHint: '9',
    roleClue: '+4 An Sinh cho cụm dân cư bán kính 2 ô · Mở khóa Lv.1',
    prerequisiteLabel: 'Đặt tự do trên đất quy hoạch (Lv.1)',
    description:
      'Mảng xanh công cộng giúp điều hòa không khí và tăng +4 điểm An Sinh cho các cụm dân cư trong bán kính 2 ô ngay từ Level 1.',
  },
  {
    id: 'clinic',
    name: 'Bưu Điện & Dịch Vụ Công (1,8 Tỷ · +6 An Sinh · +2% PCI · 2 Ngày)',
    shortName: 'Bưu Điện',
    category: 'infra',
    cost: BUILDING_SPECS.clinic.costBillion,
    constructionDays: BUILDING_SPECS.clinic.constructionDays,
    keyHint: '0',
    roleClue: '4 Nhân sự (2 Phổ thông · 2 Trung cấp) · +6 An Sinh bán kính 4 ô · +2% PCI · Mở khóa Lv.1',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4]',
    description:
      'Bưu Điện & Dịch Vụ Công phục vụ nhu cầu hành chính, bưu chính và dịch vụ công cho người dân, cộng +6 điểm An Sinh trong bán kính 4 ô và +2% chỉ số cạnh tranh PCI cho các hộ kinh doanh/cửa hàng thương mại xung quanh ngay từ Level 1.',
  },
  {
    id: 'community',
    name: 'Nhà Văn Hóa Phường (2,2 Tỷ · +10 An Sinh · 2 Ngày)',
    shortName: 'Nhà Văn Hóa',
    category: 'infra',
    cost: BUILDING_SPECS.community.costBillion,
    constructionDays: BUILDING_SPECS.community.constructionDays,
    keyHint: 'C',
    roleClue: '8 Nhân sự · +10 An Sinh bán kính phục vụ · Mở khóa Lv.2',
    prerequisiteLabel: 'Yêu cầu đặt sát cạnh Đường [F1 · 1-4] · Level 2',
    description:
      'Không gian sinh hoạt cộng đồng phường xã giúp gắn kết dân cư và cộng +10 điểm An Sinh trong bán kính phục vụ (mở khóa Level 2).',
  },
  {
    id: 'infra_train_station',
    name: 'Ga Tàu Liên Vùng (26 Tỷ · Điều Phối Nhân Lực · 4 Ngày)',
    shortName: 'Ga Tàu Lv.5',
    category: 'infra',
    cost: BUILDING_SPECS.infra_train_station.costBillion,
    constructionDays: BUILDING_SPECS.infra_train_station.constructionDays,
    keyHint: '',
    roleClue: 'Tab [F3] · 30 Nhân sự · Mở khóa Giao thương Nhân lực liên vùng · Lv.5',
    prerequisiteLabel: 'Yêu cầu sát Đường Nhựa/Vành Đai/Cao Tốc · Level 5',
    description:
      'Nhà ga đường sắt liên vùng (Level 5) kết nối hành lang vận tải hành khách, mở khóa giao thương điều phối nhân lực giữa 5 vùng.',
  },
  {
    id: 'research_institute',
    name: 'Viện Nghiên Cứu Công Lập (30 Tỷ · 150 Bằng Cấp · 30 Trung Cấp · 5 Ngày)',
    shortName: 'Viện Nghiên Cứu',
    category: 'infra',
    cost: BUILDING_SPECS.research_institute.costBillion,
    constructionDays: BUILDING_SPECS.research_institute.constructionDays,
    keyHint: '',
    roleClue: 'Tab [F3] · 180 nhân sự (150 Bằng cấp · 30 Trung cấp) · Trao đổi SV & Trợ giá ĐHQG · +8% CIT R&D',
    prerequisiteLabel: 'Yêu cầu sát Đường Nhựa/Vành Đai/Cao Tốc · Level 4',
    description:
      'Viện Nghiên Cứu Công Lập liên kết tối đa 3 trường Đại Học trong bán kính 4 ô. Gửi tối thiểu 200 SV/lượt để tài trợ 100% Upkeep cho trường và kích hoạt +8% sản lượng/CIT R&D.',
  },
  {
    id: 'national_university',
    name: 'Đại Học Quốc Gia (42 Tỷ · 150 Bằng Cấp · 70 Trung Cấp · 5 Ngày)',
    shortName: 'Đại Học Quốc Gia',
    category: 'infra',
    cost: BUILDING_SPECS.national_university.costBillion,
    constructionDays: BUILDING_SPECS.national_university.constructionDays,
    keyHint: '',
    roleClue: 'Tab [F3] · Công lập/Tư nhân · Tuyển 1.000 SV (Công) hoặc 350 SV (Tư) · Sinh thuế CIT từ học phí',
    prerequisiteLabel: 'Yêu cầu sát Đường Nhựa/Vành Đai/Cao Tốc · Level 5',
    description:
      'Đại Học Quốc Gia đào tạo nguồn nhân lực chất lượng cao. Chế độ Công lập tuyển tối đa 1.000 SV (+8 An Sinh, +0.2% PCI, Upkeep tính theo giá đất), có thể chuyển đổi 1 chiều sang Tư nhân tuyển 350 SV (0 Upkeep, thuế cao).',
  },
  {
    id: 'sub_drainage',
    name: 'Ống Thoát Nước & Cống Ngầm (15 Triệu/ô · 1 Ngày)',
    shortName: 'Ống Thoát Nước',
    category: 'special',
    cost: DRAINAGE_BUILD_COST,
    constructionDays: 1,
    keyHint: '1',
    roleClue: 'Phím nhanh [V] hoặc [F4 · 1] · Cấp 1: 1 ô · Nâng cấp +30Tr: 7 ô',
    prerequisiteLabel: 'Đặt trên mọi ô đất/công trình (trừ lòng sông) · Hỗ trợ thấu chi -1,5 Tỷ',
    description:
      'Lắp đặt ống cống thoát nước ngầm Cấp 1 (15 Triệu/ô, duy trì 5 Triệu/th, bảo vệ 1 ô). Có thể nâng cấp tại chỗ (+30 Triệu) lên Cấp 2 bảo vệ thêm 6 ô xung quanh mà giữ nguyên phí duy trì.',
  },
  {
    id: 'act_clearance',
    name: 'Đền Bù Giải Tỏa Đất & Công Trình',
    shortName: 'Đền Bù Giải Tỏa',
    category: 'special',
    cost: 0,
    constructionDays: 1,
    keyHint: '2',
    roleClue: 'Tab [F4 · 2] · Đất hoang: 500k - 1 Triệu/ô · Công trình: Theo giá đất',
    prerequisiteLabel: 'Chọn ô đất hoặc công trình cần thu hồi mặt bằng',
    description:
      'Giải tỏa đất nông nghiệp/đất hoang giá chỉ 500.000đ - 1 Triệu VNĐ/ô; giải tỏa công trình kiên cố tính theo khung giá đất thực tế.',
  },
  {
    id: 'act_reserve_land',
    name: 'Khoanh Quỹ Đất Công (Đặt Cọc 100% Giá Đất Hiện Tại)',
    shortName: 'Khoanh Đất Công',
    category: 'special',
    cost: 0,
    constructionDays: 1,
    keyHint: '3',
    roleClue: 'Tab [F4 · 3] · Cần đủ Đường, Điện và Nước · Đấu giá Đất Đỏ / Giảm 70% GPMB',
    prerequisiteLabel: 'Cần đủ Đường, Điện và Nước trước khi khoanh đất công đấu giá',
    description:
      'Đặt cọc 100% giá đất hiện tại để khoanh quỹ đất công (yêu cầu đủ Đường + Điện + Nước). Hỗ trợ mở phiên Đấu giá Đất Đỏ (10N, thu 100% giá đất), giảm 70% GPMB hoặc cầm cố vay 70%. Hủy trước 60 ngày chỉ hoàn 50% cọc (từ 60 ngày hoàn đủ 85%).',
  },
];

export const TILE_LABELS: Record<TileType, string> = {
  empty_land: 'Đất Trống Quy Hoạch',
  lowland_marsh: 'Đất Trũng Nông Nghiệp',
  river_water: 'Sông Thịnh Vượng',
  res_low: 'Nhà Ống Phố Cổ',
  res_mid: 'Chung Cư Mini',
  res_high: 'CC Cao Cấp',
  com_street: 'Dãy Shophouse & Hàng Quán',
  com_market: 'Chợ Truyền Thống',
  com_mall: 'Trung Tâm Thương Mại',
  com_office: 'Cao Ốc Văn Phòng Tài Chính',
  agr_farm: 'Vùng Nông Thủy Hải Sản',
  ind_food: 'Xưởng Chế Biến Thực Phẩm',
  ind_factory: 'Nhà Máy Sản Xuất Công Nghiệp',
  ind_fdi: 'Tổ Hợp Công Nghệ Cao FDI',
  pub_admin: 'UBND & Trung Tâm Hành Chính Công',
  pub_edu_med: 'Bệnh Viện & Trường Học',
  pub_hospital: 'Bệnh Viện Đa Khoa Công Lập',
  priv_hospital: 'Bệnh Viện Đa Khoa Tư Nhân Quốc Tế',
  pub_school: 'Trường Phổ Thông Công Lập',
  priv_school: 'Trường Quốc Tế / Tư Thục Liên Cấp',
  pub_security: 'Trạm Công An & PCCC',
  util_power_water: 'Công Trình Thủy Lợi & Điện Sạch',
  showbiz_stadium: 'Sân Vận Động & Nhà Hát Showbiz',
  park: 'Công Viên & Cây Xanh',
  clinic: 'Bưu Điện & Dịch Vụ Công',
  community: 'Nhà Văn Hóa Phường',
  infra_train_station: 'Ga Tàu Liên Vùng',
  research_institute: 'Viện Nghiên Cứu Nhân Lực',
  national_university: 'Đại Học Quốc Gia',
  road_alley: 'Đường Đất / Hẻm Nhỏ',
  road_urban: 'Đường Nhựa Đô Thị',
  road_ring: 'Đường Vành Đai Đô Thị',
  road_highway: 'Quốc Lộ / Cao Tốc Trên Cao',
  gateway_port: 'Cảng Biển Quốc Tế & Logistics',
  gateway_station: 'Ga Tàu Hỏa & Cửa Ngõ Liên Vùng',
};

export const DEFAULT_CUSTOM_NAME_PREFIX: Record<TileType, string> = {
  empty_land: 'Lô Đất Trống',
  lowland_marsh: 'Đất Trũng Ven Sông',
  river_water: 'Sông Thịnh Vượng',
  road_alley: 'Hẻm Dân Sinh',
  road_urban: 'Đường Nhựa Đô Thị',
  road_ring: 'Đại Lộ Vành Đai',
  road_highway: 'Cao Tốc Liên Vùng',
  res_low: 'Nhà Ống Phố Cổ',
  res_mid: 'Chung Cư Mini An Cư',
  res_high: 'Tháp Chung Cư Thịnh Vượng',
  com_street: 'Dãy Shophouse Mặt Tiền',
  com_market: 'Chợ Truyền Thống',
  com_mall: 'Trung Tâm Thương Mại',
  com_office: 'Tháp Tài Chính Thịnh Vượng',
  agr_farm: 'Nông Trại Thủy Sản',
  ind_food: 'Xưởng Chế Biến Thực Phẩm',
  ind_factory: 'Nhà Máy Chế Biến',
  ind_fdi: 'Tổ Hợp Bán Dẫn FDI',
  pub_admin: 'Trung Tâm Hành Chính UBND',
  pub_edu_med: 'Trạm Y Tế & Trường Học',
  pub_hospital: 'Bệnh Viện Công Lập',
  priv_hospital: 'Bệnh Viện Quốc Tế Tư Nhân',
  pub_school: 'Trường Học Công Lập',
  priv_school: 'Trường Quốc Tế Tư Thục',
  pub_security: 'Trạm Công An & PCCC',
  util_power_water: 'Nhà Máy Thủy Lợi & Điện',
  showbiz_stadium: 'Tổ Hợp Sân Vận Động Showbiz',
  park: 'Công Viên Cây Xanh',
  clinic: 'Bưu Điện & Dịch Vụ Công',
  community: 'Nhà Văn Hóa Phường',
  infra_train_station: 'Ga Tàu Liên Vùng',
  research_institute: 'Viện Nghiên Cứu Thịnh Vượng',
  national_university: 'Đại Học Quốc Gia Thịnh Vượng',
  gateway_port: 'Cảng Biển Quốc Tế',
  gateway_station: 'Ga Đường Sắt Liên Vùng',
};

export function createDefaultPolicies(): MacroPolicies {
  return {
    pitLow: 5,
    pitMid: 10,
    pitEducated: 15,
    citAgri: 8,
    citIndustry: 15,
    citMarket: 10,
    citFdi: 10,
    citShowbiz: 20,
    compensationLevel: 'fair',
    welfareLevel: 45,
    greenLightMainRatio: 58,
    allowSidewalkEconomy: true,
    banPeakHeavyTrucks: false,
    subsidizeBusTransit: true,
    transitLevel: 1,
    enableTollbooth: false,
    sidewalkPolicy: 'informal',
    banTrucksInResidential: false,
  };
}

export function isResidentialTile(type: TileType): boolean {
  return type === 'res_low' || type === 'res_mid' || type === 'res_high';
}

export function isWorkplaceTile(type: TileType): boolean {
  const req = BUILDING_SPECS[type]?.requiredWorkers;
  if (!req) return false;
  return req.unskilled + req.skilled + req.educated > 0;
}

/**
 * LABOR02.0: Tăng định biên lao động Phổ thông thêm +40% tại các cơ sở mà
 * Phổ thông là phân khúc chiếm ưu thế (nhiều hơn cả Trung cấp và Bằng cấp).
 * Chỉ áp dụng cho nhu cầu tuyển dụng/bố trí việc làm, KHÔNG sửa BUILDING_SPECS gốc.
 */
export function getEffectiveRequiredWorkers(
  requiredWorkers: LaborTierCounts
): LaborTierCounts {
  const { unskilled, skilled, educated } = requiredWorkers;
  const isUnskilledDominant =
    unskilled > 0 && unskilled > skilled && unskilled >= educated;
  return {
    unskilled: isUnskilledDominant ? Math.ceil(unskilled * 1.4) : unskilled,
    skilled,
    educated,
  };
}

export function isBuiltStructure(type: TileType): boolean {
  return (
    type !== 'empty_land' &&
    type !== 'lowland_marsh' &&
    type !== 'river_water' &&
    type !== 'gateway_port' &&
    type !== 'gateway_station'
  );
}

export function isRoadTile(type: TileType): boolean {
  return (
    type === 'road_alley' ||
    type === 'road_urban' ||
    type === 'road_ring' ||
    type === 'road_highway'
  );
}

export function isMainArterialRoad(type: TileType): boolean {
  return (
    type === 'road_urban' ||
    type === 'road_ring' ||
    type === 'road_highway'
  );
}

export function isConnectableRoadOrGateway(type: TileType): boolean {
  return (
    isRoadTile(type) ||
    type === 'gateway_port' ||
    type === 'gateway_station'
  );
}

/**
 * Quy tắc kết nối đường bộ:
 * `road_ring` (Đường Vành Đai) chỉ snap/kết nối với `road_ring`, `road_urban`, `road_highway` (và cửa ngõ gateway),
 * TUYỆT ĐỐI KHÔNG kết nối với `road_alley` (Đường Hẻm).
 */
export function canRoadsConnect(typeA: TileType, typeB: TileType): boolean {
  if (!isConnectableRoadOrGateway(typeA) || !isConnectableRoadOrGateway(typeB)) {
    return false;
  }
  if (
    (typeA === 'road_ring' && typeB === 'road_alley') ||
    (typeA === 'road_alley' && typeB === 'road_ring')
  ) {
    return false;
  }
  return true;
}

export function isPublicServiceModule(type: TileType): boolean {
  return (
    type === 'pub_hospital' ||
    type === 'pub_school' ||
    type === 'pub_edu_med' ||
    type === 'pub_admin' ||
    type === 'pub_security' ||
    type === 'park' ||
    type === 'clinic' ||
    type === 'community' ||
    type === 'research_institute' ||
    type === 'national_university'
  );
}

export function isPrivateServiceModule(type: TileType): boolean {
  return type === 'priv_hospital' || type === 'priv_school';
}

export function isEconomicCitModule(type: TileType): boolean {
  return (
    type === 'agr_farm' ||
    type === 'ind_food' ||
    type === 'ind_factory' ||
    type === 'ind_fdi' ||
    type === 'com_street' ||
    type === 'com_market' ||
    type === 'com_mall' ||
    type === 'com_office' ||
    type === 'priv_hospital' ||
    type === 'priv_school' ||
    type === 'showbiz_stadium' ||
    type === 'infra_train_station'
  );
}

/**
 * Minh bạch 5 chỉ số tài chính cho Build Menu & Tooltip (`getBuildingFinancialPreview`):
 * 1. Vốn đầu tư (costLabel)
 * 2. Upkeep/tháng (upkeepLabel)
 * 3. Yêu cầu nhân sự (workersLabel)
 * 4. Thuế/Sản lượng kỳ vọng (expectedTaxOrOutputLabel)
 * 5. Thời gian hoàn vốn (paybackLabel — hoặc "Chi đầu tư công")
 */
export function getBuildingFinancialPreview(
  specOrTool: BuildingSpecification | TileType | ToolId,
  policies: MacroPolicies,
  difficulty: DifficultyLevel = 'hard',
  constructionSurchargePercent = 0
): BuildingFinancialPreview {
  const diffMult = getDifficultySpec(difficulty).upkeepMultiplier;
  const inflationMult = 1 + Math.max(0, constructionSurchargePercent) / 100;

  if (specOrTool === 'sub_drainage') {
    const cost = Number((DRAINAGE_BUILD_COST * inflationMult).toFixed(4));
    const upkeep = Number((DRAINAGE_MONTHLY_UPKEEP * diffMult).toFixed(4));
    return {
      costBillion: cost,
      costLabel: formatVnd(cost),
      upkeepBillion: upkeep,
      upkeepLabel: `${formatVnd(upkeep)}/th`,
      requiredWorkersTotal: 0,
      workersLabel: '0 người (Tự động)',
      expectedMonthlyTaxOrOutputBillion: 0,
      expectedTaxOrOutputLabel: 'Cấp 1: 1 ô · Nâng cấp Cấp 2 (+30Tr): 7 ô',
      paybackMonths: null,
      paybackLabel: 'Chi đầu tư công',
      isPublicInvestment: true,
    };
  }

  if (specOrTool === 'act_reserve_land') {
    return {
      costBillion: 0,
      costLabel: '100% Giá đất ô',
      upkeepBillion: 0,
      upkeepLabel: '0 Tỷ/th',
      requiredWorkersTotal: 0,
      workersLabel: '0 người',
      expectedMonthlyTaxOrOutputBillion: 0,
      expectedTaxOrOutputLabel: '-70% GPMB công / Thế chấp vay 70%',
      paybackMonths: null,
      paybackLabel: 'Chi đầu tư công',
      isPublicInvestment: true,
    };
  }

  if (specOrTool === 'act_clearance' || specOrTool === 'inspect') {
    return {
      costBillion: 0,
      costLabel: 'Theo giá đất',
      upkeepBillion: 0,
      upkeepLabel: '0 Tỷ/th',
      requiredWorkersTotal: 0,
      workersLabel: '0 người',
      expectedMonthlyTaxOrOutputBillion: 0,
      expectedTaxOrOutputLabel: 'Giải phóng mặt bằng',
      paybackMonths: null,
      paybackLabel: 'Chi đầu tư công',
      isPublicInvestment: true,
    };
  }

  let tileType: TileType | null = null;
  let spec: BuildingSpecification;
  if (typeof specOrTool === 'string') {
    tileType = specOrTool as TileType;
    spec = BUILDING_SPECS[tileType] ?? BUILDING_SPECS.empty_land;
  } else {
    spec = specOrTool;
  }

  const costBillion = Number((spec.costBillion * inflationMult).toFixed(4));
  const upkeepBillion = Number((spec.maintenanceBillion * diffMult).toFixed(4));
  const req = getEffectiveRequiredWorkers(spec.requiredWorkers);
  const requiredWorkersTotal = req.unskilled + req.skilled + req.educated;

  let workersLabel = '0 người';
  if (spec.maxCapacity > 0) {
    workersLabel = `Cư trú tối đa ${spec.maxCapacity} dân`;
  } else if (requiredWorkersTotal > 0) {
    const parts: string[] = [];
    if (req.unskilled > 0) parts.push(`${req.unskilled} PT`);
    if (req.skilled > 0) parts.push(`${req.skilled} TC`);
    if (req.educated > 0) parts.push(`${req.educated} BC`);
    workersLabel = `${requiredWorkersTotal} người (${parts.join(' · ')})`;
  }

  // Xác định thuế suất CIT tương ứng
  let citRate = 0;
  if (tileType === 'agr_farm') citRate = policies.citAgri;
  else if (tileType === 'ind_factory' || tileType === 'ind_food') citRate = policies.citIndustry;
  else if (tileType === 'priv_hospital' || tileType === 'priv_school') {
    // Ưu đãi thuế Xã hội hóa Y tế & Giáo dục: bằng 50% thuế Thương mại, tối đa 10% (tối thiểu 5%)
    citRate = Math.min(10, Math.max(5, Math.round(policies.citMarket * 0.5)));
  } else if (
    tileType === 'com_street' ||
    tileType === 'com_market' ||
    tileType === 'com_mall' ||
    tileType === 'com_office' ||
    tileType === 'infra_train_station'
  ) {
    citRate = policies.citMarket;
  } else if (tileType === 'ind_fdi') citRate = policies.citFdi;
  else if (tileType === 'showbiz_stadium') citRate = policies.citShowbiz;
  else if (!tileType && spec.baseGrossOutputBillion > 0) {
    citRate = policies.citMarket;
  }

  // Tính PIT kỳ vọng từ nhân sự hoặc cư dân
  const pitFromStaff =
    req.unskilled * 0.015 * (policies.pitLow / 100) +
    req.skilled * 0.032 * (policies.pitMid / 100) +
    req.educated * 0.068 * (policies.pitEducated / 100);

  if (spec.maxCapacity > 0) {
    // Khu dân cư: đóng góp PIT khi lấp đầy
    let estPit = 0;
    if (spec.minimumWealthLevel === 'high') {
      estPit =
        spec.maxCapacity * 0.55 * 0.032 * (policies.pitMid / 100) +
        spec.maxCapacity * 0.45 * 0.068 * (policies.pitEducated / 100);
    } else if (spec.minimumWealthLevel === 'mid') {
      estPit =
        spec.maxCapacity * 0.45 * 0.015 * (policies.pitLow / 100) +
        spec.maxCapacity * 0.4 * 0.032 * (policies.pitMid / 100) +
        spec.maxCapacity * 0.15 * 0.068 * (policies.pitEducated / 100);
    } else {
      estPit = spec.maxCapacity * 0.8 * 0.015 * (policies.pitLow / 100);
    }
    const netMonthly = Math.max(0.01, estPit - upkeepBillion);
    const paybackMonths = Math.max(1, Math.ceil(costBillion / netMonthly));
    return {
      costBillion,
      costLabel: formatVnd(costBillion),
      upkeepBillion,
      upkeepLabel: upkeepBillion > 0 ? `${formatVnd(upkeepBillion)}/th` : '0 Tỷ/th',
      requiredWorkersTotal: 0,
      workersLabel,
      expectedMonthlyTaxOrOutputBillion: Number(estPit.toFixed(2)),
      expectedTaxOrOutputLabel: `+${formatVnd(estPit)} PIT/th`,
      paybackMonths,
      paybackLabel: `~${paybackMonths} tháng`,
      isPublicInvestment: false,
    };
  }

  if (spec.baseGrossOutputBillion > 0) {
    const expectedCit = spec.baseGrossOutputBillion * (citRate / 100);
    const totalTaxContribution = expectedCit + pitFromStaff;
    const netMonthly = totalTaxContribution - upkeepBillion;
    const paybackMonths =
      netMonthly > 0.01 ? Math.max(1, Math.ceil(costBillion / netMonthly)) : null;

    const isEduMed = tileType === 'priv_hospital' || tileType === 'priv_school';
    return {
      costBillion,
      costLabel: formatVnd(costBillion),
      upkeepBillion,
      upkeepLabel: upkeepBillion > 0 ? `${formatVnd(upkeepBillion)}/th` : '0 Tỷ/th (Tự chủ)',
      requiredWorkersTotal,
      workersLabel,
      expectedMonthlyTaxOrOutputBillion: Number(totalTaxContribution.toFixed(2)),
      expectedTaxOrOutputLabel: isEduMed
        ? `+${formatVnd(totalTaxContribution)}/th (CIT ${citRate}% XHH)`
        : `+${formatVnd(totalTaxContribution)}/th (SL ${formatVnd(spec.baseGrossOutputBillion)})`,
      paybackMonths,
      paybackLabel: paybackMonths !== null ? `~${paybackMonths} tháng` : 'Chưa hoàn vốn',
      isPublicInvestment: false,
    };
  }

  // Công trình công ích / Đường bộ
  let serviceLabel = 'Hạ tầng giao thông';
  if (tileType === 'util_power_water') serviceLabel = 'Cấp 250 dân & 20 công trình';
  else if (tileType === 'pub_admin') serviceLabel = 'Chống thất thoát 12% thuế · +PCI';
  else if (tileType === 'pub_hospital') serviceLabel = '+An sinh & Y tế công lập';
  else if (tileType === 'pub_school') serviceLabel = '+Hạnh phúc & Giáo dục công';
  else if (tileType === 'pub_security') serviceLabel = '+An ninh & PCCC bán kính 5 ô';
  else if (tileType === 'park') serviceLabel = '+4 An Sinh cho cụm dân cư (2 ô)';
  else if (tileType === 'clinic') serviceLabel = '+6 An Sinh & +2% PCI bán kính 4 ô';
  else if (tileType === 'community') serviceLabel = '+10 An Sinh trong bán kính phục vụ';

  return {
    costBillion,
    costLabel: formatVnd(costBillion),
    upkeepBillion,
    upkeepLabel: `${formatVnd(upkeepBillion)}/th`,
    requiredWorkersTotal,
    workersLabel,
    expectedMonthlyTaxOrOutputBillion: Number(pitFromStaff.toFixed(2)),
    expectedTaxOrOutputLabel: serviceLabel,
    paybackMonths: null,
    paybackLabel: 'Chi đầu tư công',
    isPublicInvestment: true,
  };
}

/**
 * Tính hệ số phù hợp thu nhập cư dân (Resident Income Suitability) cho Khối Dịch Vụ Tư Nhân
 * (`priv_hospital` - Bệnh viện Tư nhân & `priv_school` - Trường Quốc tế/Tư thục)
 */
export function calculatePrivateServiceIncomeSuitability(
  type: TileType,
  unskilledPop: number,
  skilledPop: number,
  educatedPop: number
): { multiplier: number; suitabilityPercent: number } {
  if (!isPrivateServiceModule(type)) {
    return { multiplier: 1.0, suitabilityPercent: 100 };
  }
  const totalPop = unskilledPop + skilledPop + educatedPop;
  if (totalPop <= 0) {
    return { multiplier: 0.4, suitabilityPercent: 40 };
  }

  const affluentWeighted =
    type === 'priv_school'
      ? skilledPop * 0.65 + educatedPop * 1.45
      : skilledPop * 0.85 + educatedPop * 1.3;
  const affluentRatio = affluentWeighted / Math.max(20, totalPop);
  const multiplier = Math.max(
    0.42,
    Math.min(1.2, Number((0.42 + affluentRatio * 0.85).toFixed(2)))
  );
  const suitabilityPercent = Math.max(
    35,
    Math.min(100, Math.round((multiplier / 1.05) * 100))
  );
  return { multiplier, suitabilityPercent };
}

export function classifyRoadJunction(
  north: boolean,
  south: boolean,
  west: boolean,
  east: boolean
): RoadJunctionType {
  const count =
    (north ? 1 : 0) + (south ? 1 : 0) + (west ? 1 : 0) + (east ? 1 : 0);
  if (count === 4) return 'crossroad';
  if (count === 3) return 't_junction';
  if (count === 2) {
    if (north && south) return 'straight_ns';
    if (west && east) return 'straight_we';
    return 'corner';
  }
  if (count === 1) {
    return west || east ? 'straight_we' : 'straight_ns';
  }
  return 'isolated';
}

export function hasNeighborOfType(
  grid: TileData[][],
  x: number,
  z: number,
  types: TileType[]
): boolean {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dz] of dirs) {
    const nx = x + dx;
    const nz = z + dz;
    if (nz >= 0 && nz < grid.length && nx >= 0 && nx < grid[0].length) {
      if (types.includes(grid[nz][nx].type)) {
        return true;
      }
    }
  }
  return false;
}

export interface RegionBiomeSpec {
  id: RegionBiome;
  name: string;
  shortBadge: string;
  description: string;
  strengthNote: string;
}

export const REGION_BIOME_SPECS: Record<RegionBiome, RegionBiomeSpec> = {
  river_delta: {
    id: 'river_delta',
    name: 'Đồng Bằng Sông Nước',
    shortBadge: 'Đồng Bằng Sông',
    description: 'Địa hình cân bằng giữa đất cao và dải sông trục + đất trũng phù sa ven bờ.',
    strengthNote: 'Phát triển đô thị đa ngành & cảng sông cân bằng.',
  },
  archipelago: {
    id: 'archipelago',
    name: 'Quần Đảo & Vịnh Biển',
    shortBadge: 'Quần Đảo Biển',
    description: 'Nhiều mặt nước sông biển xen kẽ các cụm đảo nổi.',
    strengthNote: 'Lý tưởng đặt Trang trại Thủy sản IE02 trên mặt nước & cầu dây văng.',
  },
  lowland_valley: {
    id: 'lowland_valley',
    name: 'Thung Lũng Trũng Phù Sa',
    shortBadge: 'Thung Lũng Trũng',
    description: 'Phần lớn là đất trũng màu mỡ giá rẻ xen suối nhỏ, dễ ngập khi triều cường.',
    strengthNote: 'Giải tỏa rẻ, lợi thế nông nghiệp nhưng cần lắp cống ngầm sớm.',
  },
  rocky_highland: {
    id: 'rocky_highland',
    name: 'Cao Nguyên Đá Cao',
    shortBadge: 'Cao Nguyên Đá',
    description: 'Nền địa chất gò cao (elevation = 2) miễn nhiễm ngập lụt tự nhiên.',
    strengthNote: 'An toàn tuyệt đối trước mưa bão & triều cường cho Nhà máy & FDI.',
  },
};

export const TRADE_RESOURCE_LABELS: Record<TradeResourceType, string> = {
  power_water: 'Điện & Nước Sạch',
  agri: 'Lương Thực & Thủy Sản',
  industry: 'Hàng Công Nghiệp & Nguyên Liệu',
  labor: 'Nhân Lực Liên Vùng (Ga Tàu Lv.5)',
};

export const HORIZONTAL_REGION_SLOTS: {
  rx: number;
  rz: number;
  defaultName: string;
  suggestedBiome: RegionBiome;
}[] = [
  { rx: 4, rz: 4, defaultName: 'TP. Thịnh Vượng (Trung Tâm)', suggestedBiome: 'river_delta' },
  { rx: 5, rz: 4, defaultName: 'Đặc Khu Vịnh Biển Đông', suggestedBiome: 'archipelago' },
  { rx: 3, rz: 4, defaultName: 'Thung Lũng Phù Sa Tây', suggestedBiome: 'lowland_valley' },
  { rx: 4, rz: 3, defaultName: 'Cao Nguyên Công Nghệ Bắc', suggestedBiome: 'rocky_highland' },
  { rx: 4, rz: 5, defaultName: 'Đô Thị Ven Sông Nam', suggestedBiome: 'river_delta' },
];

export function getRegionIdFromKey(regionKey: string): 1 | 2 | 3 | 4 | 5 {
  const idx = HORIZONTAL_REGION_SLOTS.findIndex(
    (s) => `${s.rx},${s.rz}` === regionKey
  );
  if (idx >= 0 && idx < 5) {
    return (idx + 1) as 1 | 2 | 3 | 4 | 5;
  }
  return 1;
}

export function getRegionName(
  rx: number,
  rz: number,
  biome?: RegionBiome
): string {
  const slot = HORIZONTAL_REGION_SLOTS.find((s) => s.rx === rx && s.rz === rz);
  if (slot) {
    if (rx === 4 && rz === 4) return slot.defaultName;
    if (biome && REGION_BIOME_SPECS[biome]) {
      return `${slot.defaultName}`;
    }
    return slot.defaultName;
  }
  const names = [
    'Thị Tứ Khởi Nguyên',
    'Quận Cảng Đông Nam',
    'Thung Lũng Bán Dẫn Bắc',
    'Khu Đô Thị Ven Sông',
    'Đặc Khu Kinh Tế Biển',
    'Cao Nguyên Lâm Nghiệp',
    'Đồng Bằng Phù Sa',
    'Bán Đảo Du Lịch Showbiz',
    'Trung Tâm Tài Chính Mới',
  ];
  if (rx === 4 && rz === 4) return 'TP. Thịnh Vượng (Trung Tâm)';
  const idx = Math.abs(rx * 7 + rz * 13) % names.length;
  return `${names[idx]} (${rx + 1},${rz + 1})`;
}

export function generateDefaultBuildingIdentity(
  targetType: TileType,
  seq: number
): { instanceId: string; customName: string } {
  const safeSeq = Math.max(1, seq);
  const instanceId = `BLD-${String(safeSeq).padStart(4, '0')}`;
  const prefix =
    DEFAULT_CUSTOM_NAME_PREFIX[targetType] ?? TILE_LABELS[targetType];
  const customName = `${prefix} #${safeSeq}`;
  return { instanceId, customName };
}

const NM01_NAME_POOLS: Partial<Record<TileType, { prefixes: string[]; suffixes: string[] }>> = {
  res_low: {
    prefixes: ['Nhà Phố', 'Tổ Ấm', 'Nhà Ống', 'Hẻm Nhỏ'],
    suffixes: ['An Hòa', 'Bình Minh', 'Phố Cổ', 'Lộc Phát', 'Hòa Bình', 'Ngọc Lan', 'Thanh Xuân', 'Tân Định'],
  },
  res_mid: {
    prefixes: ['Chung Cư Mini', 'Khu Căn Hộ', 'Cư Xá', 'Tòa Nhà'],
    suffixes: ['An Cư', 'Hạnh Phúc', 'Phú Mỹ', 'Thủ Thiêm', 'Bình An', 'Hưng Thịnh', 'Sông Xanh', 'Ánh Dương'],
  },
  res_high: {
    prefixes: ['Tháp Căn Hộ', 'Khu Đô Thị', 'Cao Ốc', 'Tòa Tháp'],
    suffixes: ['Thịnh Vượng', 'Hoàng Kim', 'Bạch Đằng', 'Tân Cảng', 'Phú Quý', 'Vạn Phúc', 'Ngọc Viễn Đông', 'Ánh Sao'],
  },
  com_street: {
    prefixes: ['Phở Gia Truyền', 'Cà Phê Vỉa Hè', 'Bún Bò Huế', 'Tiệm Tạp Hóa', 'Cơm Tấm', 'Bánh Mì', 'Điểm Tâm Sáng', 'Hiệu Thuốc'],
    suffixes: ['Ba Đời', 'Cô Tư', 'Sài Gòn', 'Hà Nội', 'Hùng Vương', 'Bình Dân', 'Ngõ Nhỏ', 'Hương Quê'],
  },
  com_market: {
    prefixes: ['Chợ Truyền Thống', 'Chợ Dân Sinh', 'Chợ Đầu Mối', 'Chợ Phiên'],
    suffixes: ['Bến Thành', 'Bình Tây', 'Đông Ba', 'Bà Chiểu', 'Cầu Muối', 'Tân Định', 'An Đông', 'Hòa Bình'],
  },
  com_mall: {
    prefixes: ['Trung Tâm Thương Mại', 'Siêu Thị Tổng Hợp', 'Tổ Hợp Mua Sắm', 'Trung Tâm Plaza'],
    suffixes: ['Lạc Việt', 'Thịnh Vượng', 'Sông Hồng', 'Đất Việt', 'Hoàng Gia', 'Tân Cảng', 'Đông Dương', 'Đại Nam'],
  },
  com_office: {
    prefixes: ['Tháp Tài Chính', 'Cao Ốc Văn Phòng', 'Trung Tâm Giao Dịch', 'Tòa Nhà Kinh Doanh'],
    suffixes: ['Thăng Long', 'Việt Capital', 'Bến Nghé', 'Sài Gòn Centre', 'Đông Á', 'Lạc Hồng', 'Phú Mỹ Hưng', 'Bạch Đằng'],
  },
  agr_farm: {
    prefixes: ['Nông Trại Xanh', 'Vườn Cây Ăn Trái', 'Trang Trại Nông Sản', 'Hợp Tác Xã Nông Nghiệp'],
    suffixes: ['Phù Sa', 'Đồng Tháp Mười', 'Cửu Long', 'Tam Nông', 'Vĩnh Long', 'Miệt Vườn', 'Tây Đô', 'Hậu Giang'],
  },
  ind_food: {
    prefixes: ['Xưởng Thực Phẩm', 'Nhà Máy Chế Biến', 'Cơ Sở Đóng Gói', 'Xí Nghiệp Nông Sản'],
    suffixes: ['Hương Việt', 'Đồng Xanh', 'An Toàn', 'Sông Tiền', 'Phù Sa', 'Cửu Long', 'Tinh Hoa', 'Thịnh Phát'],
  },
  ind_factory: {
    prefixes: ['Nhà Máy Sản Xuất', 'Xí Nghiệp Cơ Khí', 'Khu Xưởng Công Nghiệp', 'Xí Nghiệp Chế Tạo'],
    suffixes: ['Thống Nhất', 'Đại Việt', 'Tân Tạo', 'Sóng Thần', 'Hòa Phát', 'Minh Long', 'Trường Hải', 'Bình Dương'],
  },
  ind_fdi: {
    prefixes: ['Tổ Hợp Bán Dẫn', 'Trung Tâm R&D FDI', 'Nhà Máy Công Nghệ Cao', 'Tập Đoàn Điện Tử'],
    suffixes: ['Saigon Hi-Tech', 'Bắc Ninh Tech', 'Việt-Nhật', 'Đông Nam Á', 'Quantum VN', 'Silicon Delta', 'FDI Future', 'Hòa Lạc'],
  },
  pub_admin: {
    prefixes: ['UBND', 'Trung Tâm Hành Chính', 'Trụ Sở Hành Chính Công'],
    suffixes: ['Trung Tâm', 'Bình Thạnh', 'Hoàn Kiếm', 'Hải Châu', 'Ninh Kiều', 'Thủ Đức'],
  },
  pub_hospital: {
    prefixes: ['Bệnh Viện Công Lập', 'Bệnh Viện Đa Khoa'],
    suffixes: ['Chợ Rẫy Mới', 'Bạch Mai Mới', 'Nhân Dân', 'Thống Nhất', 'Trung Ương', 'Hữu Nghị'],
  },
  priv_hospital: {
    prefixes: ['Bệnh Viện Quốc Tế', 'Trung Tâm Y Khoa'],
    suffixes: ['Hạnh Phúc', 'Phương Đông', 'Hoàn Mỹ', 'An Sinh', 'Việt Pháp', 'Tâm Anh'],
  },
  pub_school: {
    prefixes: ['Trường Phổ Thông', 'Trường Công Lập'],
    suffixes: ['Lê Quý Đôn', 'Nguyễn Thị Minh Khai', 'Chu Văn An', 'Trần Phú', 'Nguyễn Du', 'Lý Tự Trọng'],
  },
  priv_school: {
    prefixes: ['Trường Quốc Tế', 'Học Viện Tư Thục'],
    suffixes: ['Á Châu', 'Việt Úc', 'Lạc Hồng', 'Nam Sài Gòn', 'Thịnh Vượng', 'Ngôi Sao'],
  },
  pub_edu_med: {
    prefixes: ['Tổ Hợp Y Tế & Giáo Dục'],
    suffixes: ['Quốc Gia', 'Y Dược', 'Thịnh Vượng', 'Đông Đô'],
  },
  park: {
    prefixes: ['Công Viên', 'Vườn Hoa'],
    suffixes: ['Thống Nhất', 'Tao Đàn', 'Bạch Đằng', 'Gia Định', 'Lê Văn Tám', 'Hòa Bình'],
  },
  clinic: {
    prefixes: ['Bưu Điện', 'Bưu Cục Dịch Vụ Công'],
    suffixes: ['Bình An', 'An Hòa', 'Phú Thọ', 'Tân Định', 'Hòa Thuận', 'Sông Xanh'],
  },
  community: {
    prefixes: ['Nhà Văn Hóa', 'Trung Tâm Sinh Hoạt'],
    suffixes: ['Phường Trung Tâm', 'Đoàn Kết', 'Bình Minh', 'Thịnh Vượng', 'Hòa Bình', 'Phú Mỹ'],
  },
  infra_train_station: {
    prefixes: ['Ga Tàu Liên Vùng', 'Ga Trung Tâm'],
    suffixes: ['Thống Nhất', 'Bắc Nam', 'Sài Gòn Mới', 'Thăng Long', 'Đông Tây'],
  },
  pub_security: {
    prefixes: ['Trạm Công An & PCCC', 'Đội Cảnh Sát PCCC'],
    suffixes: ['Khu Phố Đông', 'Trung Tâm', 'Ven Sông', 'Khu Công Nghiệp', 'Cửa Ngõ', 'Bình An'],
  },
  util_power_water: {
    prefixes: ['Trạm Điện & Thủy Lợi', 'Nhà Máy Điện Nước'],
    suffixes: ['Sông Hồng', 'Đồng Nai', 'Bình An', 'Thủ Đức', 'Phú Mỹ', 'Hòa Bình'],
  },
  showbiz_stadium: {
    prefixes: ['Tổ Hợp Showbiz', 'Sân Vận Động & Nhà Hát'],
    suffixes: ['Mỹ Đình Mới', 'Thống Nhất', 'Ánh Dương', 'Sao Việt', 'Hòa Nhạc Lớn'],
  },
  road_alley: {
    prefixes: ['Hẻm Dân Sinh'],
    suffixes: ['Bình An', 'Cây Xanh', 'Phố Cũ', 'Yên Tĩnh', 'Hòa Thuận', 'Tân Lập'],
  },
  road_urban: {
    prefixes: ['Đường Đô Thị'],
    suffixes: ['Lê Lợi', 'Nguyễn Huệ', 'Hai Bà Trưng', 'Trần Hưng Đạo', 'Điện Biên Phủ', 'Pasteur', 'Lý Thường Kiệt', 'Võ Văn Kiệt'],
  },
  road_ring: {
    prefixes: ['Đại Lộ Vành Đai'],
    suffixes: ['Đông Tây', 'Nam Bắc', 'Thịnh Vượng', 'Phát Triển', 'Liên Khu', 'Công Nghiệp'],
  },
  road_highway: {
    prefixes: ['Cao Tốc Trên Cao'],
    suffixes: ['Bắc Nam', 'Đông Nam Bộ', 'Liên Vùng', 'Long Thành', 'Trung Lương'],
  },
};

export function generateDeterministicVietnameseDisplayName(
  targetType: TileType,
  x: number,
  z: number,
  seqOrInstanceId?: number | string,
  elevation?: number,
  isUpgraded?: boolean,
  existingNames?: Set<string>
): string {
  let numericId = z * GRID_SIZE + x + 1;
  if (typeof seqOrInstanceId === 'number' && Number.isFinite(seqOrInstanceId)) {
    numericId = Math.max(1, Math.floor(seqOrInstanceId));
  } else if (typeof seqOrInstanceId === 'string') {
    const match = seqOrInstanceId.match(/(\d+)/);
    if (match) {
      numericId = Math.max(1, Number(match[1]));
    }
  }

  let pool = NM01_NAME_POOLS[targetType];
  if (targetType === 'agr_farm' && elevation === -1) {
    pool = {
      prefixes: isUpgraded
        ? ['Trang Trại Thủy Sản', 'Hợp Tác Xã Thủy Sản']
        : ['Bè Cá Nước Ngọt', 'Đầm Thủy Sản', 'Trang Trại Thủy Sản'],
      suffixes: ['Phù Sa', 'Cửu Long', 'Sông Hậu', 'Tam Nông', 'Vĩnh Long', 'Tây Đô', 'Rạch Giá', 'Cà Mau'],
    };
  } else if (targetType === 'agr_farm' && isUpgraded) {
    pool = {
      prefixes: ['Nông Trường Xanh', 'Nông Trường Nông Sản'],
      suffixes: ['Phù Sa', 'Đồng Tháp Mười', 'Cửu Long', 'Tam Nông', 'Vĩnh Long', 'Tây Đô'],
    };
  } else if (targetType === 'util_power_water' && isUpgraded) {
    pool = {
      prefixes: ['Nhà Máy Điện Nước'],
      suffixes: ['Sông Hồng', 'Đồng Nai', 'Bình An', 'Thủ Đức', 'Phú Mỹ', 'Hòa Bình'],
    };
  }

  if (!pool) {
    const fallbackPrefix = DEFAULT_CUSTOM_NAME_PREFIX[targetType] ?? TILE_LABELS[targetType];
    return `${fallbackPrefix} #${numericId}`;
  }

  const hash = Math.abs((x + 3) * 73856093 ^ (z + 7) * 19349663 ^ numericId * 83492791);
  const pLen = pool.prefixes.length;
  const sLen = pool.suffixes.length;
  const startP = hash % pLen;
  const startS = Math.floor(hash / pLen) % sLen;

  for (let offset = 0; offset < pLen * sLen; offset++) {
    const prefix = pool.prefixes[(startP + offset) % pLen];
    const suffix = pool.suffixes[(startS + Math.floor(offset / pLen) + offset) % sLen];
    const candidate = `${prefix} ${suffix} #${numericId}`;
    if (!existingNames || !existingNames.has(candidate)) {
      return candidate;
    }
  }

  return `${pool.prefixes[startP]} ${pool.suffixes[startS]} #${numericId} (${x + 1},${z + 1})`;
}

// ============================================================================
// HỆ THỐNG CẤP ĐỘ ĐÔ THỊ (CITY LEVEL 1-5), KHÓA TÍNH NĂNG & NHIỆM VỤ TÂN THỦ
// ============================================================================

export const CITY_LEVEL_SPECS: Record<CityLevel, CityLevelSpec> = {
  1: {
    level: 1,
    title: 'Phường Khởi Nghiệp',
    minPopulation: 0,
    unlockSummary:
      'Đường Hẻm, Đường Đô Thị, Nhà Ống, Chợ Truyền Thống, Nông Trại, Điện Nước, Cống Ngầm & Giải Tỏa.',
  },
  2: {
    level: 2,
    title: 'Đô Thị Loại II',
    minPopulation: 150,
    unlockSummary:
      'Mở khóa Đường Vành Đai, Xưởng Thực Phẩm, Chung Cư Mini, Nhà Văn Hóa, Trường Công, Bệnh Viện Công, Công An PCCC & Thanh trượt Thuế TNCN (PIT).',
  },
  3: {
    level: 3,
    title: 'Đô Thị Loại III',
    minPopulation: 450,
    unlockSummary:
      'Mở khóa Nhà Máy CN, Shophouse, Trường Tư, Bệnh Viện Tư, UBND & Chính sách Đền Bù / An Sinh.',
  },
  4: {
    level: 4,
    title: 'Đô Thị Loại IV',
    minPopulation: 900,
    unlockSummary:
      'Mở khóa Chung Cư Cao Cấp, Văn Phòng Tài Chính, Siêu Thị Mall, Cao Tốc, Khu Công Nghệ Cao FDI & 5 Thanh trượt Thuế CIT.',
  },
  5: {
    level: 5,
    title: 'Đô Thị Hạt Nhân',
    minPopulation: 1200,
    minTreasury: 10,
    unlockSummary:
      'Mở khóa Tổ Hợp Showbiz & Đại Nhạc Hội, Ga Tàu Liên Vùng (Giao thương Nhân lực), cùng Bản Đồ 3D 5 Vùng Đô Thị [E].',
  },
};

export const TOOL_UNLOCK_LEVEL: Record<ToolId, CityLevel> = {
  inspect: 1,
  road_alley: 1,
  road_urban: 1,
  res_low: 1,
  com_market: 1,
  agr_farm: 1,
  util_power_water: 1,
  park: 1,
  clinic: 1,
  sub_drainage: 1,
  act_clearance: 1,
  act_reserve_land: 1,

  road_ring: 2,
  ind_food: 2,
  res_mid: 2,
  community: 2,
  pub_school: 2,
  pub_hospital: 2,
  pub_edu_med: 2,
  pub_security: 2,

  ind_factory: 3,
  com_street: 3,
  priv_school: 3,
  priv_hospital: 3,
  pub_admin: 3,

  res_high: 4,
  com_mall: 4,
  com_office: 4,
  road_highway: 4,
  ind_fdi: 4,

  showbiz_stadium: 5,
  infra_train_station: 5,
  research_institute: 4,
  national_university: 5,
};

export type PolicyLockKey =
  | keyof MacroPolicies
  | 'pit'
  | 'cit'
  | 'bank'
  | 'compensation'
  | 'welfare'
  | 'concert'
  | 'region_9x9';

export const POLICY_UNLOCK_LEVEL: Record<PolicyLockKey, CityLevel> = {
  pit: 2,
  pitLow: 2,
  pitMid: 2,
  pitEducated: 2,
  bank: 2,

  compensation: 3,
  welfare: 3,
  compensationLevel: 3,
  welfareLevel: 3,

  cit: 4,
  citAgri: 4,
  citIndustry: 4,
  citMarket: 4,
  citFdi: 4,
  citShowbiz: 4,

  concert: 5,
  region_9x9: 5,

  greenLightMainRatio: 1,
  allowSidewalkEconomy: 1,
  banPeakHeavyTrucks: 1,
  subsidizeBusTransit: 1,
  transitLevel: 1,
  enableTollbooth: 1,
  sidewalkPolicy: 1,
  banTrucksInResidential: 1,
};

export function isToolUnlockedAtLevel(
  toolId: ToolId,
  cityLevel: CityLevel
): boolean {
  const reqLevel = TOOL_UNLOCK_LEVEL[toolId] ?? 1;
  return cityLevel >= reqLevel;
}

export function getToolUnlockRequirementLabel(toolId: ToolId): string {
  const reqLevel = TOOL_UNLOCK_LEVEL[toolId] ?? 1;
  if (reqLevel <= 1) return 'Đã mở khóa (Level 1)';
  const spec = CITY_LEVEL_SPECS[reqLevel];
  if (reqLevel === 5) {
    return `Mở khóa ở Level 5 (${spec.minPopulation.toLocaleString('vi-VN')} dân & Quỹ ≥ ${spec.minTreasury} Tỷ)`;
  }
  return `Mở khóa ở Level ${reqLevel} (${spec.minPopulation.toLocaleString('vi-VN')} dân)`;
}

export function isPolicyUnlockedAtLevel(
  policyKey: PolicyLockKey,
  cityLevel: CityLevel
): boolean {
  const reqLevel = POLICY_UNLOCK_LEVEL[policyKey] ?? 1;
  return cityLevel >= reqLevel;
}

export function getPolicyUnlockRequirementLabel(
  policyKey: PolicyLockKey
): string {
  const reqLevel = POLICY_UNLOCK_LEVEL[policyKey] ?? 1;
  if (reqLevel <= 1) return 'Đã mở khóa';
  const spec = CITY_LEVEL_SPECS[reqLevel];
  if (reqLevel === 5) {
    return `Mở khóa ở Level 5 — ${spec.title} (${spec.minPopulation.toLocaleString('vi-VN')} dân & Quỹ ≥ ${spec.minTreasury} Tỷ)`;
  }
  return `Mở khóa ở Level ${reqLevel} — ${spec.title} (${spec.minPopulation.toLocaleString('vi-VN')} dân)`;
}

/** Biên độ Trợ cấp An sinh an toàn ở Level 2 (mở toàn dải 0%–100% từ Level 3+). */
export const WELFARE_LV2_MIN = 30;
export const WELFARE_LV2_MAX = 60;

/**
 * Giới hạn mức Trợ cấp An sinh theo cấp đô thị.
 * - Level 2: chỉ cho phép trong biên độ an toàn 30%–60%.
 * - Level 1 hoặc Level 3+: toàn dải 0%–100%.
 */
export function clampWelfareForCityLevel(
  welfareLevel: number,
  cityLevel: CityLevel = 1
): number {
  const min = cityLevel === 2 ? WELFARE_LV2_MIN : 0;
  const max = cityLevel === 2 ? WELFARE_LV2_MAX : 100;
  return Math.max(min, Math.min(max, welfareLevel));
}

export function computeCityLevel(
  population: number,
  treasury: number,
  currentLevel: CityLevel = 1
): CityLevel {
  let target: CityLevel = 1;
  if (population >= 1200 && treasury >= 10) {
    target = 5;
  } else if (population >= 900) {
    target = 4;
  } else if (population >= 450) {
    target = 3;
  } else if (population >= 150) {
    target = 2;
  }
  return Math.max(currentLevel, target) as CityLevel;
}

export const ONBOARDING_QUESTS: OnboardingQuestSpec[] = [
  {
    step: 1,
    id: 'quest_step_1_roads',
    title: 'Bước 1/5: Mở Đường Giao Thông',
    objective: 'Xây ít nhất 3 ô Đường Hẻm [F1 · 1] hoặc Đường Đô Thị [F1 · 2]',
    mechanicExplanation:
      'Mọi công trình nhà ở và kinh tế đều bắt buộc phải nằm cạnh đường giao thông để cư dân và hàng hóa lưu thông.',
    targetCount: 3,
    recommendedTool: 'road_urban',
  },
  {
    step: 2,
    id: 'quest_step_2_housing',
    title: 'Bước 2/5: Đón Cư Dân Đầu Tiên (Nhà Ống)',
    objective: 'Quy hoạch 3 ô Nhà Phố / Nhà Ống [F2 · 1] nằm sát cạnh đường vừa mở',
    mechanicExplanation:
      'Khi xây xong, công trình có 0 người ở và cư dân sẽ dọn vào ở dần qua mỗi ngày.',
    targetCount: 3,
    recommendedTool: 'res_low',
  },
  {
    step: 3,
    id: 'quest_step_3_economy',
    title: 'Bước 3/5: Tạo Dòng Tiền & Việc Làm',
    objective:
      'Xây 1 Chợ Truyền Thống [F2 · 4] (hoặc Nông Trại [F2 · 7]) cạnh đường gần khu dân cư',
    mechanicExplanation:
      'Cung cấp việc làm cho lao động phổ thông và mang lại nguồn Thuế TNDN (CIT) đầu tiên vào Ngày 30 cuối tháng.',
    targetCount: 1,
    recommendedTool: 'com_market',
  },
  {
    step: 4,
    id: 'quest_step_4_drainage',
    title: 'Bước 4/5: Chống Ngập & Chuẩn Bị Triều Cường',
    objective:
      'Lắp đặt 2 ô Cống Ngầm Thoát Nước [V] cho khu dân cư hoặc chợ',
    mechanicExplanation:
      'Ngăn chặn ngập lụt làm tê liệt kinh tế khi thời tiết chuyển sang Mùa Mưa Bão / Triều Cường.',
    targetCount: 2,
    recommendedTool: 'sub_drainage',
  },
  {
    step: 5,
    id: 'quest_step_5_level2',
    title: 'Bước 5/5: Cán Mốc Đô Thị Loại II',
    objective:
      'Đưa tổng dân số chạm mốc 150 người để thăng cấp City Level 2',
    mechanicExplanation:
      'Mở khóa Chung cư Mini, Nhà Văn Hóa, Trường học, Bệnh viện & Bảng điều chỉnh Thuế PIT.',
    targetCount: 150,
  },
];

export function countOnboardingGridStats(grid: TileData[][]): {
  playerRoadTiles: number;
  resLowTiles: number;
  marketOrFarmTiles: number;
  drainedBuiltTiles: number;
} {
  let totalRoadCount = 0;
  let resLowTiles = 0;
  let marketOrFarmTiles = 0;
  let drainedBuiltTiles = 0;

  for (const row of grid) {
    for (const cell of row) {
      if (isRoadTile(cell.type)) {
        totalRoadCount += 1;
      }
      if (cell.type === 'res_low') {
        resLowTiles += 1;
      }
      if (cell.type === 'com_market' || cell.type === 'agr_farm') {
        marketOrFarmTiles += 1;
      }
      if (
        (cell.hasDrainage || (cell.drainageRemainingDays ?? 0) > 0) &&
        cell.type !== 'river_water'
      ) {
        drainedBuiltTiles += 1;
      }
    }
  }

  const playerRoadTiles = totalRoadCount;
  return {
    playerRoadTiles,
    resLowTiles,
    marketOrFarmTiles,
    drainedBuiltTiles,
  };
}

export function evaluateOnboardingProgress(
  grid: TileData[][],
  population: number,
  cityLevel: CityLevel,
  prevCompletedQuests: string[] = []
): {
  onboardingStep: number;
  onboardingCompleted: boolean;
  completedQuests: string[];
  newlyCompletedQuestTitle: string | null;
  currentQuestProgress: { current: number; target: number };
} {
  const stats = countOnboardingGridStats(grid);
  const nextCompleted = new Set<string>(prevCompletedQuests);
  let newlyCompletedQuestTitle: string | null = null;

  const stepChecks: { id: string; title: string; current: number; target: number; done: boolean }[] = [
    {
      id: ONBOARDING_QUESTS[0].id,
      title: ONBOARDING_QUESTS[0].title,
      current: Math.min(3, stats.playerRoadTiles),
      target: 3,
      done: stats.playerRoadTiles >= 3,
    },
    {
      id: ONBOARDING_QUESTS[1].id,
      title: ONBOARDING_QUESTS[1].title,
      current: Math.min(3, stats.resLowTiles),
      target: 3,
      done: stats.resLowTiles >= 3,
    },
    {
      id: ONBOARDING_QUESTS[2].id,
      title: ONBOARDING_QUESTS[2].title,
      current: Math.min(1, stats.marketOrFarmTiles),
      target: 1,
      done: stats.marketOrFarmTiles >= 1,
    },
    {
      id: ONBOARDING_QUESTS[3].id,
      title: ONBOARDING_QUESTS[3].title,
      current: Math.min(2, stats.drainedBuiltTiles),
      target: 2,
      done: stats.drainedBuiltTiles >= 2,
    },
    {
      id: ONBOARDING_QUESTS[4].id,
      title: ONBOARDING_QUESTS[4].title,
      current: Math.min(150, population),
      target: 150,
      done: population >= 150 || cityLevel >= 2,
    },
  ];

  for (const check of stepChecks) {
    if (check.done && !nextCompleted.has(check.id)) {
      nextCompleted.add(check.id);
      newlyCompletedQuestTitle = check.title;
    }
  }

  let activeStepIndex = stepChecks.findIndex((c) => !nextCompleted.has(c.id));
  const onboardingCompleted = activeStepIndex === -1;
  if (activeStepIndex === -1) {
    activeStepIndex = stepChecks.length - 1;
  }

  const activeCheck = stepChecks[activeStepIndex];
  return {
    onboardingStep: activeStepIndex + 1,
    onboardingCompleted,
    completedQuests: Array.from(nextCompleted),
    newlyCompletedQuestTitle,
    currentQuestProgress: {
      current: activeCheck.current,
      target: activeCheck.target,
    },
  };
}

