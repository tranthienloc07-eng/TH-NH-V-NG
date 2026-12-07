export type GameStateMode = 'title' | 'playing' | 'paused' | 'gameover';

export type HeatmapMode =
  | 'none'
  | 'land_value'
  | 'welfare'
  | 'utilities'
  | 'drainage';

export type SeasonType = 'dry' | 'monsoon' | 'high_tide';

export type GraphicsQualityTier = 'low' | 'medium' | 'high';

export interface AudioSettings {
  muted: boolean;
  sfxVolume: number;     // 0.0 - 1.0
  ambientVolume: number; // 0.0 - 1.0
}

export type WealthLevel = 'low' | 'mid' | 'high';

export type RoadJunctionType =
  | 'isolated'
  | 'straight_ns'
  | 'straight_we'
  | 'corner'
  | 't_junction'
  | 'crossroad';

export type TileCategory =
  | 'terrain'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'public'
  | 'road'
  | 'gateway';

export type TileType =
  | 'empty_land'
  | 'lowland_marsh'
  | 'river_water'
  | 'res_low'          // Nhà Ống Phố Cổ (Sức chứa 15 người, 100% Phổ thông)
  | 'res_mid'          // Chung Cư Mini (Sức chứa 120 người, 40% PT / 50% TC / 10% BC)
  | 'res_high'         // CC Cao Cấp (Sức chứa 200 người, 0% PT / 45% TC / 55% BC)
  | 'com_street'       // Hàng quán nhỏ lẻ & Shophouse mặt tiền
  | 'com_market'       // Chợ truyền thống
  | 'com_mall'         // Siêu thị & Trung tâm thương mại lớn
  | 'com_office'       // Văn phòng Tài chính (18 Tỷ, Upkeep 0.3 Tỷ, cần lao động educated cao, sinh CIT/PIT lớn khi PCI >= 65)
  | 'agr_farm'         // Nông lâm nghiệp & Thủy hải sản (Nuôi 180 dân/nông trại)
  | 'ind_food'         // Xưởng Chế biến Thực phẩm (4.5 Tỷ, Upkeep 0.1 Tỷ, nhận bonus từ agr_farm)
  | 'ind_factory'      // Nhà máy sản xuất công nghiệp (Gây ô nhiễm bán kính 2 ô giảm -4 Hạnh phúc mỗi ô dân cư)
  | 'ind_fdi'          // Khu công nghệ cao FDI
  | 'pub_admin'        // UBND & Trung tâm hành chính công
  | 'pub_hospital'     // Bệnh viện Công lập (Ngân sách nhà nước bù lỗ, đảm bảo an sinh tối đa)
  | 'priv_hospital'    // Bệnh viện Tư nhân (Doanh nghiệp tự chủ, thu viện phí & đóng thuế CIT)
  | 'pub_school'       // Trường học Công lập (Nhà nước cấp phí vận hành, tăng hạnh phúc & an sinh)
  | 'priv_school'      // Trường Quốc tế / Tư thục (Thu học phí cao, đóng thuế CIT, cần thu nhập dân cư tương xứng)
  | 'pub_edu_med'      // Tổ hợp Y tế & Giáo dục (tương thích ngược)
  | 'pub_security'     // Trạm Công an & Cứu hỏa PCCC
  | 'util_power_water' // Công trình Thủy lợi, Điện sạch & Xử lý rác
  | 'showbiz_stadium'  // Tổ hợp Sân vận động & Nhà hát Showbiz
  | 'park'             // Công viên / Cây xanh (+4 An Sinh bán kính 2 ô)
  | 'clinic'           // Bưu Điện & Dịch Vụ Công (+6 An Sinh bán kính 4 ô, +2% PCI)
  | 'community'        // Nhà Văn hóa phường (+10 An Sinh bán kính 4 ô)
  | 'infra_train_station' // Ga Tàu liên vùng Lv.5 (Giao thương & điều phối nhân lực liên vùng)
  | 'research_institute' // Viện Nghiên Cứu (90 Bằng cấp · 60 Trung cấp · 0 Phổ thông = 150)
  | 'national_university' // Đại học Quốc Gia (150 Bằng cấp · 70 Trung cấp · 0 Phổ thông = 220)
  | 'road_alley'       // Đường đất / Đường hẻm nhỏ (5 - 10 Triệu VNĐ / ô)
  | 'road_urban'       // Đường nhựa nhỏ / đô thị (50 - 80 Triệu VNĐ / ô)
  | 'road_ring'        // Đường Vành Đai (0.22 Tỷ / ô, Upkeep 0.01 Tỷ / ô / tháng, không nối trực tiếp road_alley)
  | 'road_highway'     // Quốc lộ / Cao tốc trên cao
  | 'gateway_port'     // Cảng biển quốc tế & Trung tâm Logistics
  | 'gateway_station'; // Ga tàu hỏa & Sân bay liên vùng

export type ToolId =
  | 'inspect'
  | 'res_low'
  | 'res_mid'
  | 'res_high'
  | 'com_street'
  | 'com_market'
  | 'com_mall'
  | 'com_office'
  | 'agr_farm'
  | 'ind_food'
  | 'ind_factory'
  | 'ind_fdi'
  | 'pub_admin'
  | 'pub_hospital'
  | 'priv_hospital'
  | 'pub_school'
  | 'priv_school'
  | 'pub_edu_med'
  | 'pub_security'
  | 'util_power_water'
  | 'showbiz_stadium'
  | 'park'
  | 'clinic'
  | 'community'
  | 'infra_train_station'
  | 'research_institute'
  | 'national_university'
  | 'road_alley'
  | 'road_urban'
  | 'road_ring'
  | 'road_highway'
  | 'sub_drainage'     // Hệ thống cống ngầm thoát nước chống ngập (1 - 2 ngày)
  | 'act_clearance'    // Đền bù giải tỏa mặt bằng (Land Clearance)
  | 'act_reserve_land';// Khoanh Quỹ Đất Công (Land Banking)

export type CompensationLevel = 'low' | 'fair' | 'generous';

export type DifficultyLevel = 'easy' | 'hard' | 'expert';

export type TransitLevel = 0 | 1 | 2;

export type SidewalkPolicy = 'ban' | 'informal' | 'licensed';

export type VehicleType = 'car' | 'bus' | 'truck' | 'motorbike';

export interface RoadConnections {
  north: boolean;
  south: boolean;
  west: boolean;
  east: boolean;
  junctionType?: RoadJunctionType;
  orientation?: RoadOrientation;
}

export type RoadOrientation = 'NS' | 'EW';

export interface RoadConnectionsMask {
  north: boolean;
  south: boolean;
  west: boolean;
  east: boolean;
}

export interface LaborTierCounts {
  unskilled: number; // Lao động phổ thông
  skilled: number;   // Lao động trung cấp
  educated: number;  // Lao động có bằng cấp (Bác sĩ, Kỹ sư, Giảng viên)
}

export interface MonthlyCitEntry {
  monthLabel: string;         // Nhãn tháng (ví dụ: "T1/2026" hoặc "T2 (Mùa Khô)")
  seasonLabel: string;        // Mùa vụ ("Mùa Khô" | "Mùa Mưa Bão" | "Triều Cường")
  grossOutputBillion: number; // Sản lượng gộp trong tháng (Tỷ VNĐ)
  citRate: number;            // Thuế suất TNDN áp dụng (%)
  citRevenueBillion: number;  // Doanh thu Thuế TNDN (CIT) thu được (Tỷ VNĐ)
  efficiencyPercent: number;  // Hiệu suất kinh tế của phân khu (0 - 100%)
  isHistorical: boolean;      // true = Dữ liệu lịch sử đã chốt cuối tháng, false = Dự báo theo tháng
}

export interface EntityLedgerRecord {
  instanceId: string;
  customName: string;
  tileType: TileType;
  x: number;
  z: number;
  occupantsOrWorkers: string;
  revenue: number;
  taxCIT: number;
  taxPIT: number;
  maintenanceCost: number;
  spontaneousSurchargeTax?: number;
  isSpontaneous?: boolean;
  netIncome: number;
}

export interface LedgerEntry {
  id: string;
  day: number;
  month: number;
  year: number;
  season: SeasonType;
  entryType: 'daily_build' | 'monthly_settlement';
  summary: string;
  totalRevenue: number;
  totalTaxCIT: number;
  totalTaxPIT: number;
  totalSpontaneousSurchargeTax?: number;
  totalMaintenanceCost: number;
  buildingMaintenanceCost: number; // Tổng phí duy trì của các công trình kiến trúc, dịch vụ, kinh tế
  infraMaintenanceCost: number;    // Tổng phí duy trì của đường bộ road_* và cống ngầm sub_drainage
  welfareAndFloodCost: number;
  fdiBonus: number;
  monthlyPropertyTax?: number;     // Thuế BĐS định kỳ từ res_high và com_* (Tỷ VNĐ)
  monthlyLandUseRevenue?: number;  // Thu tiền sử dụng đất 1 lần khi xây res_high, com_mall, com_office (Tỷ VNĐ)
  monthlyBankNet?: number;         // Dòng tiền ròng từ Ngân hàng Đô thị (Vay/Trả nợ/Gửi tiết kiệm, Tỷ VNĐ)
  netIncome: number;
  treasuryAfter: number;
  roadAndDrainageTileCount: number;
  activeEntityCount: number;
  entityBreakdown: EntityLedgerRecord[];
}

export interface BankLoan {
  id: string;
  principal: number;
  remainingPrincipal: number;
  monthlyRatePercent: number;
  totalMonths: number;
  remainingMonths: number;
  collateralTile?: { x: number; z: number };
}

export interface BankDeposit {
  id: string;
  amount: number;
  monthlyRatePercent: number;
  totalMonths: number;
  remainingMonths: number;
  accruedInterest: number;
}

export interface TileData {
  x: number;
  z: number;
  type: TileType;
  elevation: number;        // 0 = vùng trũng ven sông, 1 = đất bằng, 2 = gò cao
  landValue: number;        // Khung giá đất (Tỷ VNĐ, đất hoang khởi điểm 0.0005 - 0.001 Tỷ = 500k - 1 Triệu VNĐ)
  isReservedPublicLand?: boolean; // Đã khoanh quỹ đất công (giảm 70% phí GPMB cho công trình công/đường bộ)
  reservedCostPaid?: number;      // Số tiền đặt cọc đã chi khi khoanh quỹ đất công (Tỷ VNĐ)
  publicLandAgeDays?: number;     // ECON04.0: Số ngày tồn tại của ô đất công đã khoanh (< 60 ngày bị giảm hoàn vốn)
  auctionRemainingDays?: number;  // ECON04.0: Số ngày đếm ngược còn lại của phiên đấu giá đất công
  auctionTotalDays?: number;      // ECON04.0: Tổng thời gian phiên đấu giá đất công
  hasDrainage: boolean;     // Đã hoàn thiện cống ngầm thoát nước chưa
  drainageRemainingDays?: number; // Thời gian thi công lắp ống thoát nước (1 ngày)
  isDrainageUpgraded?: boolean;   // Cống nâng cấp tại chỗ Cấp 2 (1 ô tâm + 6 ô xung quanh)
  drainageCoveredBy?: { x: number; z: number } | null; // Tọa độ cống Cấp 2 đang bảo vệ ô này
  isFlooded: boolean;       // Đang bị ngập do mưa bão / triều cường
  ownershipType?: 'public_ppp' | 'spontaneous'; // Phân loại Công - Tư vs Tự phát (đấu giá đất)
  isSpontaneous?: boolean;  // Công trình tư nhân tự phát từ Đấu giá Đất Đỏ
  sidewalkVendors: boolean; // Có hàng quán vỉa hè tự phát hay không
  disputeTurns: number;     // Số tháng chậm tiến độ do khiếu kiện đền bù thấp
  supplyRatio: number;      // Tỷ lệ nhận đủ hàng từ chuỗi cung ứng (0.0 - 1.0)
  level: number;
  isUpgraded?: boolean;     // Đã nâng cấp tại chỗ (IE01: Nhà máy Điện Nước 1.000 hộ | IE02: Nông trường / Trang trại Thủy sản +70%)

  // --- Định danh Thực thể & Thuộc tính Tài chính (Entity Identity & Accounting) ---
  instanceId?: string;      // InstanceID duy nhất (ví dụ: "BLD-001")
  customName?: string;      // CustomName mặc định hệ thống tự sinh (ví dụ: "Chợ Truyền Thống #1")
  displayName?: string;     // NM01: Tên định danh Việt Nam sinh tự động theo tọa độ/mã số hoặc do người chơi đặt
  isCustomRenamed?: boolean;// NM01: true nếu người chơi đã tự đổi tên thủ công
  isFlagBoulevard?: boolean;// GV12: Đường Cờ Tổ Quốc (chỉ áp dụng cho road_urban)
  revenue?: number;         // Doanh thu / Sản lượng gộp tháng (Tỷ VNĐ)
  taxPIT?: number;          // Thuế TNCN trích từ cư dân / nhân sự tại công trình (Tỷ VNĐ)
  taxCIT?: number;          // Thuế TNDN trích từ sản lượng doanh nghiệp / chợ (Tỷ VNĐ)
  maintenanceCost?: number; // Phí duy trì / bảo dưỡng hạ tầng của công trình (Tỷ VNĐ)
  netIncome?: number;       // Thu nhập ngân sách ròng (taxPIT + taxCIT - maintenanceCost, Tỷ VNĐ)

  // --- Tách biệt Vỏ & Lõi (BuildingData & Construction) ---
  constructionTotalDays: number;     // Tổng số ngày cần để xây dựng hoàn thiện
  constructionRemainingDays: number; // Số ngày xây dựng còn lại (0 = đã hoàn thiện)
  maxCapacity: number;               // Sức chứa cư dân tối đa (Nhà Ống Phố Cổ: 15, Chung Cư Mini: 120, CC Cao Cấp: 200)
  currentOccupants: number;          // Số người đang ở thực tế (khởi tạo = 0 khi vừa xây xong)
  occupantsByTier: LaborTierCounts;  // Phân tầng cư dân đang cư trú thực tế trong tòa nhà
  minimumWealthLevel: WealthLevel;   // Phân tầng BĐS ('high' cấm lao động phổ thông vào ở)

  // --- Liên kết Dân cư với Nơi làm việc (Job Pathfinding) ---
  requiredWorkers: LaborTierCounts;  // Nhu cầu nhân sự tối đa (Job Slots: 20 - 50 người cho Bệnh viện/Trường học...)
  assignedWorkers: LaborTierCounts;  // Nhân sự thực tế đã tìm được việc tại công trình này
  junctionType?: RoadJunctionType;   // Loại nút giao đường bộ tự động bắt dính (Snapping)
  roadAxis?: 'EW' | 'NS' | 'JUNCTION'; // ROAD01.2: Trục đường khi tắt "Nối đường" tự động
  citHistory?: MonthlyCitEntry[];    // Lịch sử doanh thu Thuế TNDN (CIT) theo từng tháng của công trình
  lowEfficiencyMonths?: number;      // Số tháng liên tiếp công trình kinh tế chạy < 50% công suất
  localSupplyIndex?: number;         // Chỉ số chuỗi cung ứng cục bộ bán kính 5 ô (0 - 100%, không cộng dồn khi đặt cạnh nhau)
  roadOrientation?: RoadOrientation;
  roadConnectionsMask?: RoadConnectionsMask;

  // --- NU01: Hệ Thống Đại Học Quốc Gia & RI01: Viện Nghiên Cứu Công Lập ---
  universityOwnershipMode?: 'public' | 'private';
  universityOwnershipLocked?: boolean;
  universityTuitionMultiplier?: number;
  universityEnrolledStudents?: LaborTierCounts;
  universitySubsidizedByResearch?: boolean;
  universitySubsidizedInstituteName?: string;
  riSelectedSubsidyCoords?: { x: number; z: number }[];
  riAutoRenew?: boolean;
  riTechTransferActive?: boolean;
  riExchangeSentCountThisCycle?: number;
  riExchangeSentBreakdown?: LaborTierCounts;
  riShortageAlerts?: string[];
  subsidyNote?: string;
}

export interface TileDetailedReport {
  instanceId: string;
  customName: string;
  displayName?: string;
  isCustomRenamed?: boolean;
  isFlagBoulevard?: boolean;
  title: string;
  categoryLabel: string;
  connectedToRoad: boolean;
  isUnderConstruction: boolean;
  constructionRemainingDays: number;
  constructionTotalDays: number;
  maxCapacity: number;
  currentOccupants: number;
  minimumWealthLevel: WealthLevel;
  requiredWorkersTotal: number;
  assignedWorkersTotal: number;
  requiredWorkers: LaborTierCounts;
  assignedWorkers: LaborTierCounts;
  staffingRatio: number;
  missingWorkersWarning: string | null;
  totalStaffOrPop: number;
  unskilledCount: number;
  skilledCount: number;
  educatedCount: number;
  dominantLaborLabel: string;
  corporateTaxKey: keyof MacroPolicies | null;
  corporateTaxLabel: string;
  corporateTaxRate: number;
  revenue: number;
  grossOutputBillion: number;
  taxCIT: number;
  corporateTaxRevenue: number;
  potentialMaxCitRevenue: number;
  economicEfficiencyPercent: number;
  taxPIT: number;
  pitTaxRevenue: number;
  isSpontaneous?: boolean;
  spontaneousSurchargeTax?: number;
  spontaneousSurchargeRatePercent?: number;
  maintenanceCost: number;
  netIncome: number;
  netEconomicContribution: number;
  monthlyCitBreakdown: MonthlyCitEntry[];
  junctionType?: RoadJunctionType;
  sectorOwnership?: 'public' | 'private'; // Phân hóa dòng tài chính: Công lập (bù lỗ ngân sách) vs Tư nhân (đóng thuế CIT)
  residentIncomeSuitabilityPercent?: number; // Mức độ tương xứng thu nhập dân cư đối với dịch vụ Y tế/Giáo dục tư nhân (0-100%)
  isPublicUtilityOrService?: boolean;     // true với công trình Công (util_power_water, pub_admin, pub_hospital, pub_school, pub_security, pub_edu_med)
  publicServiceBadgeLabel?: string;       // Nhãn công suất góc phải cột 2 (thay cho "Hiệu suất 0%")
  publicServiceSummaryLabel?: string;     // Nhãn công suất phục vụ chính (ví dụ: "Phục vụ: X/Y công trình · Tải Z%" hoặc "Hiệu lực thu thuế: 100% (Chống thất thoát)")
  publicServiceDetailLabel?: string;      // Mô tả hiệu ứng công ích của công trình công
  localSupplyIndex?: number;              // Chỉ số cung ứng cục bộ bán kính 5 ô (0 - 100%)
  universityOwnershipMode?: 'public' | 'private';
  universityOwnershipLocked?: boolean;
  universityTuitionMultiplier?: number;
  universityEnrolledStudents?: LaborTierCounts;
  universitySubsidizedByResearch?: boolean;
  universitySubsidizedInstituteName?: string;
  riSelectedSubsidyCoords?: { x: number; z: number }[];
  riAutoRenew?: boolean;
  riTechTransferActive?: boolean;
  riExchangeSentCountThisCycle?: number;
  riExchangeSentBreakdown?: LaborTierCounts;
  riShortageAlerts?: string[];
  totalLinkedStudents?: number;
  linkedUniversitiesCount?: number;
}

export interface MacroPolicies {
  // Thuế Thu nhập Cá nhân lũy tiến (PIT: 0% - 35%)
  pitLow: number;       // Lao động phổ thông
  pitMid: number;       // Lao động trung cấp
  pitEducated: number;  // Lao động có bằng cấp (>25% gây Chảy máu chất xám)

  // Thuế Thu nhập Doanh nghiệp (CIT: 5% - 30%)
  citAgri: number;      // Nông lâm thủy sản
  citIndustry: number;  // Công nghiệp sản xuất
  citMarket: number;    // Chợ truyền thống, thương mại & dịch vụ tư nhân (Y tế/Giáo dục tư)
  citFdi: number;       // FDI Công nghệ cao (ảnh hưởng trực tiếp đến chỉ số PCI)
  citShowbiz: number;   // Ngành giải trí & sự kiện Showbiz

  // Chính sách Đền bù Giải tỏa & An sinh Xã hội
  compensationLevel: CompensationLevel;
  welfareLevel: number; // Ngân sách trợ cấp người có công, giảm nghèo, thất nghiệp (0 - 100)

  // Điều tiết Giao thông Vi mô & Đặc thù bản địa (tương thích ngược + nâng cấp Tab [G])
  greenLightMainRatio: number;   // (Tương thích ngược) Chu kỳ đèn xanh trục chính
  allowSidewalkEconomy: boolean; // (Tương thích ngược) Cho phép hàng quán vỉa hè
  banPeakHeavyTrucks: boolean;   // (Tương thích ngược) Cấm xe tải nặng giờ cao điểm
  subsidizeBusTransit: boolean;  // (Tương thích ngược) Trợ giá tuyến xe Bus

  transitLevel?: TransitLevel;       // 0: Tự phát | 1: Bus Trợ giá (-0.15 Tỷ/th) | 2: BRT Nhanh (-0.4 Tỷ/th)
  enableTollbooth?: boolean;         // Thu phí trạm BOT 30.000 VNĐ/lượt ô tô/tải trên đường chính để bù đắp upkeep đường
  sidewalkPolicy?: SidewalkPolicy;   // 'ban' (Cấm vỉa hè) | 'informal' (Tự phát) | 'licensed' (Cấp phép thu phí vỉa hè, giữ PCCC 100%)
  banTrucksInResidential?: boolean;  // Cấm xe tải đi vào đường hẻm & đường sát khu dân cư
}

export interface LaborBreakdown {
  unskilled: number; // Tiểu thương, bán hàng rong, công nhân thời vụ
  skilled: number;   // Nhân viên dịch vụ, kỹ thuật viên, hành chính
  educated: number;  // Kỹ sư FDI, chuyên gia công nghệ cao, y bác sĩ, Showbiz
  employedUnskilled: number;
  employedSkilled: number;
  employedEducated: number;
  totalJobSlots: number;
  totalEmployed: number;
  housingCapacity: number;
  brainDrainActive: boolean;
}

export interface MacroMetrics {
  population: number;
  housingCapacity: number;
  labor: LaborBreakdown;
  pci: number;                    // Chỉ số Năng lực Cạnh tranh cấp tỉnh (0 - 100)
  pciInfraScore: number;          // Điểm Hạ tầng (trọng số 40%)
  pciAdminScore: number;          // Điểm Hiệu quả Hành chính (trọng số 30%)
  pciTaxScore: number;            // Điểm Ưu đãi Thuế FDI (trọng số 30%)
  trafficSpeedIndex: number;      // Chỉ số tốc độ lưu thông (0 - 100%)
  supplyChainIndex: number;       // Hiệu suất chuỗi cung ứng Logistics (0 - 100%)
  floodedTileCount: number;       // Số phân khu đang ngập lụt
  drainageCoverage: number;       // Tỷ lệ bao phủ cống ngầm thoát nước (%)
  socialStability: number;        // Chỉ số An sinh & Trật tự xã hội (0 - 100%)
  happiness: number;              // Độ hài lòng người dân (0 - 100%)
  monthlyRevenue: number;         // Thu ngân sách tháng (Tỷ VNĐ)
  monthlyExpense: number;         // Chi ngân sách tháng (Tỷ VNĐ)
  netBalance: number;             // Cân đối ngân sách tháng (Tỷ VNĐ)
  crimeRisk: number;              // Nguy cơ tội phạm & khiếu kiện (0 - 100%)
  emergencyAccessCoverage: number;// Khả năng tiếp cận cứu hỏa/cứu thương (%)
  underConstructionCount: number; // Số công trình đang thi công
  staffShortageBuildings: number; // Số công trình đang thiếu nhân sự (ví dụ Bệnh viện thiếu bác sĩ)
  canTriggerConcert: boolean;     // Đủ điều kiện tổ chức Đại nhạc hội Showbiz hay chưa
  concertBlockReason: string | null; // Lý do khóa nút Đại nhạc hội (chống hack tiền đầu game)
  canExpandRegion: boolean;       // Đạt điều kiện dân số & ngân sách mở rộng vùng 9x9
  emigrationRatePercent: number;  // Tỷ lệ di cư rời thành phố trong khủng hoảng (% mỗi tháng)
  utilityActiveStations?: number;       // Số trạm Điện/Nước hoàn thiện và có nhân sự
  utilityCapacityPop?: number;          // Công suất cấp điện/nước tối đa cho dân cư (250 dân / trạm)
  utilityCapacityBuildings?: number;    // Công suất cấp điện/nước tối đa cho công trình (20 công trình / trạm)
  utilityDemandPop?: number;            // Tổng dân số đang tiêu thụ điện/nước
  utilityDemandBuildings?: number;      // Số công trình đang tiêu thụ điện/nước
  utilityLoadPercent?: number;          // Tỷ lệ tải hệ thống Điện/Nước (%)
  isUtilityOverloaded?: boolean;        // Đang quá tải Điện/Nước (utilityLoadPercent > 100%)
  hasActivePublicAdmin?: boolean;       // Thành phố có UBND hoạt động đủ nhân sự hay không
  taxCollectionEfficiencyPercent?: number; // Hiệu lực thu thuế (100% khi có UBND đủ nhân sự, 88% khi thất thoát 12%)
  foodSupplyPercent?: number;           // Tỷ lệ tự chủ lương thực từ agr_farm (180 dân / nông trại, 306 nếu nâng cấp)
  foodCapacityPop?: number;             // Sức nuôi tối đa của các agr_farm đang hoạt động
  tollboothRevenue?: number;            // Doanh thu trạm thu phí BOT bù đắp phí bảo trì đường (Tỷ/tháng)
  transitUpkeep?: number;               // Chi phí trợ giá Bus / BRT (Tỷ/tháng)
  sidewalkLicenseRevenue?: number;      // Phí cấp phép kinh doanh vỉa hè có trật tự (Tỷ/tháng)
  pollutionPenaltyHappiness?: number;   // Điểm trừ Hạnh phúc do ô nhiễm từ ind_factory gần khu dân cư
  totalRegionalPopulation?: number;     // Tổng dân số gộp trên toàn bộ các vùng đã mở khóa
  totalRegionalJobs?: number;           // Tổng việc làm gộp trên toàn bộ các vùng đã mở khóa
  monthlyPropertyTax?: number;          // Thuế BĐS định kỳ từ res_high và com_* (Tỷ/tháng)
  monthlySpontaneousSurchargeTax?: number; // ECON04.0: Tổng thuế phụ thu đặc biệt công trình Tự phát (Tỷ/tháng)
  monthlyLandUseRevenue?: number;       // Tiền sử dụng đất 1 lần thu trong tháng (Tỷ/tháng)
  monthlyBankNet?: number;              // Dòng tiền ngân hàng dự kiến trong tháng (Tỷ/tháng)
  highLandValueResLowWithoutTransit?: number; // Số ô res_low tại vùng giá đất > 8 Tỷ nhưng chưa bật Bus/BRT
  tradePowerPopBonus?: number;          // Công suất Điện/Nước dân cư nhận qua giao thương liên vùng (CE02)
  tradePowerBuildingsBonus?: number;    // Công suất Điện/Nước công trình nhận qua giao thương liên vùng (CE02)
  tradeSupplyChainBonus?: number;       // Điểm cộng Chuỗi cung ứng từ giao thương Nông/CN liên vùng (CE02)
  tradeExportRevenue?: number;          // Doanh thu xuất khẩu liên vùng đã tính thuế (Tỷ/tháng)
  tradeImportFee?: number;              // Phí vận chuyển giao thương liên vùng (Tỷ/tháng)
  flagBoulevardCount?: number;          // GV12: Tổng số ô Đường Cờ Tổ Quốc
  flagBoulevardClusterCount?: number;   // GV12: Số cụm Đường Cờ Tổ Quốc liền kề >= 6 ô (+1 PCI mỗi cụm)
  flagBoulevardHappinessBonus?: number; // GV12: Điểm cộng Hạnh phúc từ Đường Cờ Tổ Quốc (tối đa +10)
  welfareBreakdown?: WelfareBreakdown;  // MDP-01: Phân rã nguồn cộng/trừ An Sinh
  dailyFloodDamageCost?: number;        // MDP-01: Chi phí khắc phục ngập úng rải đều theo ngày
  monthlyFloodDamageCost?: number;      // MDP-01: Tổng chi phí ngập tháng đã khóa trần 35% doanh thu gộp
  agroClusters?: AgroClusterPool[];     // SUP-ECON-AGRO-001: Cụm nông thủy sản liên kết
  unprotectedUrbanTileCount?: number;   // Số ô đô thị chưa được cống bảo vệ
  immigrationReductionPercent?: number; // % van giảm nhập cư tổng hợp (0 - 100)
  immigrationValveReason?: string;      // Mô tả trạng thái điều tiết nhập cư
  tieredImmigrationValves?: TieredImmigrationValves; // SUP-FIX-06.1: Van nhập cư độc lập 3 tầng (Phổ thông / Trung cấp / Bằng cấp)
  publicSectorPayrollOffset?: number;   // SUP-FIX-06.4: Khấu trừ PIT khối công lập (Tỷ VNĐ/tháng)
}

export interface ImmigrationTierValveDetail {
  tier: keyof LaborTierCounts;
  label: 'Phổ thông' | 'Trung cấp' | 'Bằng cấp';
  status: 'open' | 'throttled' | 'closed';
  reductionPercent: number;
  valveFactor: number;
  supplyCount: number;
  demandCount: number;
  employedCount: number;
  idleCount: number;
  unemploymentRatePercent: number;
  idleToDemandPercent: number;
  openHousingSlots: number;
  reason: string;
}

export interface TieredImmigrationValves {
  unskilled: ImmigrationTierValveDetail;
  skilled: ImmigrationTierValveDetail;
  educated: ImmigrationTierValveDetail;
  overallReductionPercent: number;
  summaryLabel: string;
}

export type CrisisType = 'welfare' | 'budget' | 'flood' | 'composite';

export interface CityCrisisEvaluation {
  inCrisis: boolean;
  hasActiveCrisisCondition: boolean;
  shouldClearCrisis: boolean;
  crisisType: CrisisType | undefined;
  checks: {
    budgetBreached: boolean;
    welfareBreached: boolean;
    happinessBreached: boolean;
    utilityOverloaded: boolean;
    utilitySevereBreached: boolean;
    floodBreached: boolean;
    operationalShortage: boolean;
    operationalSevereBreached: boolean;
    emptyCityDrainageGuard: boolean;
  };
  recoveryChecks: {
    isWelfareHappyReady: boolean;
    isCashflowReady: boolean;
    isFloodCleared: boolean;
    isUtilitySafe: boolean;
    isOperationalSafe: boolean;
  };
  blockingReasons: string[];
  activeBreaches: string[];
}

export type PlacementStatusLevel = 'optimal' | 'warning' | 'blocked';

export interface PlacementStatusResult {
  level: PlacementStatusLevel;
  colorHex: string;
  label: string;
  reason: string | null;
}

export interface AgroClusterPool {
  id: string;
  farmCoords: { x: number; z: number }[];
  farmCount: number;
  upgradedCount: number;
  totalFoodCapacityPop: number;
  localBufferCapacity: number;
  supplyRadius: number;
}

export interface WelfareSourceBreakdownItem {
  id: string;
  label: string;
  delta: number;
  category: 'bonus' | 'penalty' | 'policy';
  availableAtCurrentLevel: boolean;
}

export interface WelfareBreakdown {
  score: number;
  items: WelfareSourceBreakdownItem[];
  availableActions: string[];
}

export interface BuildingFinancialPreview {
  costBillion: number;
  costLabel: string;
  upkeepBillion: number;
  upkeepLabel: string;
  requiredWorkersTotal: number;
  workersLabel: string;
  expectedMonthlyTaxOrOutputBillion: number;
  expectedTaxOrOutputLabel: string;
  paybackMonths: number | null;
  paybackLabel: string;
  isPublicInvestment: boolean;
}

export interface PlacementRiskEvaluation {
  hasRisk: boolean;
  missingWorkersTotal: number;
  missingByTier: LaborTierCounts;
  expectedMonthlyUpkeep: number;
  expectedMonthlyRevenueContribution: number;
  expectedMonthlyNetDeficit: number;
  upkeepToRevenuePercent: number;
  isWorkerShortageRisk: boolean;
  isUpkeepOverThresholdRisk: boolean;
  reasons: string[];
  warningTitle: string;
  warningMessage: string;
}

export interface ToolMetadata {
  id: ToolId;
  name: string;
  shortName: string;
  category: 'zoning' | 'infra' | 'road' | 'special';
  cost: number;           // Chi phí đầu tư xây dựng cơ bản (Tỷ VNĐ, ví dụ 0.008 = 8 Triệu VNĐ)
  constructionDays: number; // Thời gian xây dựng hoàn thiện (Ngày)
  keyHint: string;
  roleClue: string;
  prerequisiteLabel: string; // Điều kiện bắt buộc để xây dựng công trình này
  description: string;
}

export interface RunSnapshot {
  outcome: 'victory' | 'defeat';
  reason: string;
  month: number;
  year: number;
  treasury: number;
  population: number;
  pci: number;
  socialStability: number;
}

export type RegionBiome =
  | 'river_delta'
  | 'archipelago'
  | 'lowland_valley'
  | 'rocky_highland';

export type TradeResourceType = 'power_water' | 'agri' | 'industry' | 'labor';

export interface InterRegionTradeRoute {
  id: string;
  fromRegionKey: string;
  toRegionKey: string;
  resourceType: TradeResourceType;
  laborTier?: keyof LaborTierCounts;
  active: boolean;
}

export interface RegionSector {
  rx: number; // Tọa độ vùng trên bản đồ
  rz: number;
  name: string;
  biome?: RegionBiome;
  unlocked: boolean;
  population: number;
  grid: TileData[][];
}

export type RegionId = 1 | 2 | 3 | 4 | 5;

export interface SharedClock {
  day: number;
  month: number;
  year: number;
  season: SeasonType;
}

export interface RegionState {
  regionId: RegionId;
  regionKey: string;
  rx: number;
  rz: number;
  name: string;
  biome: RegionBiome;
  unlocked: boolean;
  cityLevel: CityLevel;
  grid: TileData[][];
  policies: MacroPolicies;
  metrics: MacroMetrics;
  activeConcertMonths: number;
  isCrisis: boolean;
  crisisType?: CrisisType;
  crisisTimer: number;
  crisisMonthsElapsed: number;
  consecutiveNegativeBudgetMonths: number;
  lastEmigratedCount: number;
  latestSettlementReport: LedgerEntry | null;
  hasUnreadSettlement: boolean;
  globalLedger: LedgerEntry[];
  onboardingStep: number;
  onboardingCompleted: boolean;
  completedQuests: string[];
  nextInstanceSeq: number;
  lastDisasterGrantYear?: number | null;
  floodPaidThisMonth?: number;
  advisors?: AdvisorBriefing | null;
  alerts?: string[];
  researchShortageAlerts?: ResearchShortageAlert[];
}

export interface ResearchShortageAlert {
  id: string;
  riX: number;
  riZ: number;
  riName: string;
  message: string;
  month: number;
  year: number;
}

export interface GlobalCityState {
  sharedTreasury: number;
  sharedClock: SharedClock;
  activeRegionId: RegionId;
  regions: Record<string, RegionState>;
  tradeRoutes: InterRegionTradeRoute[];
  loans: BankLoan[];
  deposits: BankDeposit[];
}

export type CityLevel = 1 | 2 | 3 | 4 | 5;

export interface CityLevelSpec {
  level: CityLevel;
  title: string;
  minPopulation: number;
  minTreasury?: number;
  unlockSummary: string;
}

export interface OnboardingQuestSpec {
  step: number;
  id: string;
  title: string;
  objective: string;
  mechanicExplanation: string;
  targetCount: number;
  recommendedTool?: ToolId;
}

export interface DevModeConfig {
  enabled: boolean;
  forceFullWelfare: boolean;
  forceFullUtilities: boolean;
  pinnedCityLevel?: CityLevel | null;
}

export interface CityGameState {
  mode: GameStateMode;
  difficulty: DifficultyLevel; // Độ khó: 'easy' (80 Tỷ, -20% Upkeep) | 'hard' (50 Tỷ Chuẩn) | 'expert' (32 Tỷ, +30% giải tỏa, crisisTimer=2)
  endlessMode?: boolean;       // Đã chọn "Tiếp tục chơi Endless" sau khi đạt Chiến thắng
  day: number;      // Ngày trong tháng (1..30), mỗi chu kỳ 5-8 giây thực tế tăng 1 ngày
  month: number;
  year: number;
  treasury: number; // Ngân sách thành phố (Tỷ VNĐ, khởi điểm 50 Tỷ VNĐ)
  sharedTreasury?: number; // Ngân sách dùng chung 5 vùng (đồng bộ với treasury)
  sharedClock?: SharedClock; // Đồng hồ thời gian dùng chung 5 vùng
  bestPci: number;
  season: SeasonType;
  activeConcertMonths: number;
  selectedTool: ToolId;
  selectedTile: { x: number; z: number } | null;
  activeRegion: { rx: number; rz: number }; // Tọa độ vùng đang điều hành (mặc định 4,4)
  activeRegionId?: RegionId;                // ID vùng đang điều hành (1..5)
  unlockedRegions: string[];                // Danh sách khóa "rx,rz" đã mở (tối đa MAX_REGIONS = 5)
  regionBiomes?: Record<string, RegionBiome>; // Quần xã địa hình của từng vùng đã mở
  regionGrids: Record<string, TileData[][]>;
  regions?: Record<string, RegionState>;    // Dữ liệu độc lập hoàn toàn cho từng vùng (1..5)
  tradeRoutes?: InterRegionTradeRoute[];    // Các tuyến giao thương liên vùng (CE02 / MUP01-TRADE)
  grid: TileData[][];
  policies: MacroPolicies;
  metrics: MacroMetrics;
  lastEventBanner: string;
  snapshot: RunSnapshot | null;

  // --- Hệ thống Cảnh báo Khủng hoảng Cuối Tháng (End-of-Month Crisis & Grace Period) ---
  isCrisis: boolean;                        // Đang trong trạng thái Khủng hoảng (IsCrisis)
  crisisType?: CrisisType;                  // Phân loại khủng hoảng để CrU01 kiểm tra phục hồi tức thì
  crisisTimer: number;                      // Bộ đếm ngược số tháng Khủng hoảng (CrisisTimer: 3 -> 0)
  crisisMonthsElapsed: number;              // Số tháng khủng hoảng đã trôi qua (mỗi tháng PCI -5, Emigration +10%)
  consecutiveNegativeBudgetMonths: number;  // Số tháng liên tiếp Ngân sách < 0 (đạt 2 tháng sẽ kích hoạt Crisis)
  lastEmigratedCount: number;               // Số người dân di cư rời bỏ thành phố trong kỳ khủng hoảng gần nhất

  // --- Hệ thống Sổ cái (GlobalLedger), Chu kỳ Thời gian (Time Tick) & Thông báo Quyết toán ---
  nextInstanceSeq: number;                  // Bộ đếm sinh InstanceID tự động cho từng công trình
  globalLedger: LedgerEntry[];              // Mảng dữ liệu toàn cục lưu lịch sử dòng tiền ngày/tháng
  latestSettlementReport: LedgerEntry | null; // Báo cáo Quyết toán Cuối tháng mới nhất
  hasUnreadSettlement: boolean;             // Có dữ liệu quyết toán mới chưa đọc (hiển thị Chấm than đỏ trên Icon HUD)
  dayTickIntervalMs: number;                // Thời gian trôi 1 ngày trong game (6000ms = 6 giây/ngày hoặc 120000ms)
  autoRoadConnect?: boolean;                // ROAD01.2: Công tắc "Nối đường" (mặc định true)
  interRegionTradeUnlocked?: boolean;       // REG05.0: Đã mở khóa Giao thương Liên Vùng toàn cục

  // --- Hệ thống Cấp Độ Thành Phố (City Level 1-5), Mở Khóa Tính Năng & Nhiệm Vụ Tân Thủ (Onboarding Quests) ---
  cityLevel: CityLevel;                     // Cấp độ đô thị hiện tại (1..5), khởi tạo = 1
  onboardingStep: number;                   // Bước nhiệm vụ tân thủ hiện tại (1..5)
  onboardingCompleted: boolean;             // Đã hoàn thành toàn bộ chuỗi nhiệm vụ khởi nghiệp chưa
  completedQuests: string[];                // Danh sách ID các nhiệm vụ đã hoàn thành
  loans: BankLoan[];                        // Danh sách khoản vay Ngân hàng Đô thị đang hoạt động
  deposits: BankDeposit[];                  // Danh sách sổ tiết kiệm Ngân hàng Đô thị đang gửi
  lastDisasterGrantYear?: number | null;    // DeP-FN02: Năm gần nhất đã nhận Trợ cấp Cứu trợ Thiên tai TW tại vùng này
  floodPaidThisMonth?: number;              // MDP-01: Tổng chi phí ngập úng đã trừ rải đều trong tháng hiện tại
  advisors?: AdvisorBriefing | null;        // Cố vấn độc lập của vùng hiện tại
  alerts?: string[];                        // Danh sách cảnh báo độc lập của vùng hiện tại
  researchShortageAlerts?: ResearchShortageAlert[]; // RI01: Cảnh báo thiếu sinh viên trao đổi ngày 25/30
  lastSavedAt?: string | null;              // Thời điểm Auto-Save gần nhất
  devMode?: DevModeConfig;                  // Dev Mode (ẩn trong Hướng dẫn chơi)
  budgetInsufficientNonce?: number;         // SFX-AUDIO-2026.15: Nonce đồng bộ rung ngân sách & tiếng bíp thiếu tiền
}

export type AmbienceZoneType =
  | 'nature'
  | 'waterfront'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'traffic'
  | 'showbiz';

export interface AmbienceProfile {
  dominantZone: AmbienceZoneType;
  zoneLabel: string;
  focusGridX: number;
  focusGridZ: number;
  populationDensity: number;    // 0.0 - 1.0
  trafficIntensity: number;     // 0.0 - 1.0
  commercialIntensity: number;  // 0.0 - 1.0
  industryIntensity: number;    // 0.0 - 1.0
  natureWaterIntensity: number; // 0.0 - 1.0
}

export interface CreditLimitInfo {
  cityLevel: CityLevel;
  pci: number;
  baseDebtCap: number;
  pciMultiplier: number;
  effectiveDebtCap: number;
  maxActiveLoans: number;
  totalDebt: number;
  activeLoanCount: number;
  remainingBorrowCapacity: number;
  debtRatio: number;
  grossMonthlyTaxRevenue: number;
  monthlyDebtService: number;
  maxAllowedDebtService: number;
  dsrRatioPercent: number;
  baseMonthlyRatePercent: number;
  nextLoanRatePercent: number;
  steppedRatePenaltyPercent: number;
  constructionSurchargePercent: number;
  needsRestructuring: boolean;
}

export interface LoanEligibilityResult {
  allowed: boolean;
  reason: string | null;
  effectiveRatePercent: number;
  newMonthlyPayment: number;
  projectedDebtService: number;
}

export type AdvisorProblemCategory =
  | 'all'
  | 'staff'
  | 'supply'
  | 'efficiency'
  | 'flood';

export interface AdvisorProblemBuilding {
  instanceId: string;
  customName: string;
  tileType: TileType;
  x: number;
  z: number;
  category: Exclude<AdvisorProblemCategory, 'all'>;
  issueSummary: string;
  /** ADV-FLOOD-01: Toạ độ đích để camera bay tới (phân khu ngập gom cụm). */
  targetTile?: { x: number; z: number };
  quickFixToolId?: ToolId;
  quickFixLabel?: string;
}

export interface AdvisorRecommendation {
  id: string;
  priority: 'urgent' | 'high' | 'opportunity';
  title: string;
  analysis: string;
  actionLabel: string;
  actionType: 'select_tool' | 'adjust_policy' | 'open_drawer';
  toolId?: ToolId;
  policyKey?: keyof MacroPolicies;
  policyValue?: number | boolean | CompensationLevel | TransitLevel | SidewalkPolicy;
  drawerTab?: 'economy' | 'traffic';
  locked?: boolean;
  requiredUnlockLabel?: string;
  targetTile?: { x: number; z: number };
  clusterSize?: number;
  affectedBuildings?: number;
}

export interface AdvisorBriefing {
  month: number;
  year: number;
  seasonLabel: string;
  healthGrade: 'A' | 'B' | 'C' | 'D' | 'Crisis';
  headline: string;
  financialSummary: string;
  topTaxContributor: string | null;
  heaviestUpkeepEntity: string | null;
  diagnostics: string[];
  problemBuildings?: AdvisorProblemBuilding[];
  recommendations: AdvisorRecommendation[];
}

