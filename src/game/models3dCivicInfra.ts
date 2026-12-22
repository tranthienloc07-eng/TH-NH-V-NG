import { facadeKit } from './visArchitecture';
import * as THREE from 'three';
import { TileData } from './types';
import {
  computeFactoryVisualState,
  computeTileCapacityRatio,
  getRicePaddySeasonPalette,
  ProductionVisualContext,
} from './productionVisuals';
import { BuildingBuildHelpers } from './models3dUrban';
import {
  sharedMaterialLibrary,
  VIETNAMESE_URBAN_PALETTE,
} from './visualIdentity';

function addCourtyardBase(
  group: THREE.Group,
  key: string,
  width: number,
  depth: number,
  height: number,
  variant: 'cast_concrete' | 'industrial_slab' | 'stone_walkway' | 'courtyard_paver',
  s: number,
  h: BuildingBuildHelpers,
  maxAnisotropy: number,
  repeat = 3
): THREE.Mesh {
  const mat = sharedMaterialLibrary.getConcreteMaterial({
    variant,
    repeatX: repeat,
    repeatY: repeat,
    maxAnisotropy,
  });
  const base = new THREE.Mesh(
    h.getCachedGeometry(key, () => new THREE.BoxGeometry(width, height, depth)),
    mat
  );
  base.position.set(0, height * 0.5, 0);
  group.add(base);
  return base;
}

export function buildCivicInfraStructure(
  group: THREE.Group,
  tile: TileData,
  s: number,
  maxAnisotropy: number,
  visualCtx: ProductionVisualContext,
  h: BuildingBuildHelpers
): boolean {
  const type = tile.type;
  const { trim, fascia: addFascia, loadingBay, variant } = facadeKit(group,tile,s,h);

  if (type === 'agr_farm') {
    const isWaterFarm = tile.elevation === -1;
    const capacityRatio = computeTileCapacityRatio(
      tile,
      visualCtx.utilityLoadPercent
    );
    const activeAerator =
      capacityRatio > 0 && !tile.isFlooded && tile.constructionRemainingDays <= 0;
    const teakMat = sharedMaterialLibrary.getWoodPlankMaterial({
      variant: 'teak_pier',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const darkTimberMat = sharedMaterialLibrary.getWoodPlankMaterial({
      variant: 'shutter_wood',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const roofMat = h.getRedTileRoofMat(maxAnisotropy);
    const cageMeshMat = sharedMaterialLibrary.getStandard(0x1e293b, 0.52, 0.65);
    const floatMat = sharedMaterialLibrary.getStandard(0x0284c7, 0.42, 0.25);

    if (isWaterFarm) {
      // Lồng bè nuôi trồng thủy sản trên sông: phao nổi, sàn gỗ tếch, lưới lồng, chòi canh và guồng quạt nước quay động
      const pier = new THREE.Mesh(
        h.getCachedGeometry('agr_water_pier', () =>
          new THREE.BoxGeometry(3.52 * s, 0.1 * s, 0.56 * s)
        ),
        teakMat
      );
      pier.position.set(0, 0.08 * s, 0);
      group.add(pier);

      const crossPier = new THREE.Mesh(
        h.getCachedGeometry('agr_water_cross_pier', () =>
          new THREE.BoxGeometry(0.46 * s, 0.1 * s, 3.36 * s)
        ),
        teakMat
      );
      crossPier.position.set(-0.92 * s, 0.08 * s, 0);
      group.add(crossPier);

      const postGeo = h.getCachedGeometry('agr_water_piling', () =>
        new THREE.CylinderGeometry(0.04 * s, 0.045 * s, 0.36 * s, 6)
      );
      for (const px of [-1.62 * s, -0.92 * s, 0.45 * s, 1.62 * s]) {
        for (const pz of [-1.45 * s, 0, 1.45 * s]) {
          const post = new THREE.Mesh(postGeo, darkTimberMat);
          post.position.set(px, 0.12 * s, pz);
          group.add(post);
        }
      }

      const cageOffsets: [number, number][] = [
        [0.45 * s, -0.92 * s],
        [1.22 * s, -0.92 * s],
        [0.45 * s, 0.92 * s],
        [1.22 * s, 0.92 * s],
      ];
      const cageRimGeo = h.getCachedGeometry('agr_water_cage_rim', () =>
        new THREE.BoxGeometry(0.68 * s, 0.1 * s, 0.72 * s)
      );
      const cageWaterGeo = h.getCachedGeometry('agr_water_cage_pool', () =>
        new THREE.BoxGeometry(0.56 * s, 0.05 * s, 0.6 * s)
      );
      const poolWaterMat = sharedMaterialLibrary.getStandard(
        0x0284c7,
        0.16,
        0.18
      );
      for (const [cx, cz] of cageOffsets) {
        const rim = new THREE.Mesh(cageRimGeo, teakMat);
        rim.position.set(cx, 0.06 * s, cz);
        group.add(rim);

        const netFrame = new THREE.Mesh(
          h.getCachedGeometry('agr_water_net', () =>
            new THREE.BoxGeometry(0.62 * s, 0.07 * s, 0.66 * s)
          ),
          cageMeshMat
        );
        netFrame.position.set(cx, 0.09 * s, cz);
        group.add(netFrame);

        const pond = new THREE.Mesh(cageWaterGeo, poolWaterMat);
        pond.position.set(cx, 0.11 * s, cz);
        group.add(pond);
      }

      // Phao nổi dưới sàn cầu gỗ
      const barrelGeo = h.getCachedGeometry('agr_water_barrel', () => {
        const g = new THREE.CylinderGeometry(0.08 * s, 0.08 * s, 0.28 * s, 8);
        g.rotateZ(Math.PI / 2);
        return g;
      });
      for (const bx of [-0.92 * s, 0.45 * s, 1.25 * s]) {
        const barrel = new THREE.Mesh(barrelGeo, floatMat);
        barrel.position.set(bx, 0.02 * s, 0.26 * s);
        group.add(barrel);
      }

      // Chòi gác lợp ngói đất nung
      const hut = new THREE.Mesh(
        h.getCachedGeometry('agr_water_hut', () =>
          new THREE.BoxGeometry(0.84 * s, 0.64 * s, 0.84 * s)
        ),
        sharedMaterialLibrary.getFacadeMaterial({
          variant: 'civic_colonial',
          repeatX: 1,
          repeatY: 1,
          maxAnisotropy,
        })
      );
      hut.position.set(-0.92 * s, 0.45 * s, -0.92 * s);
      group.add(hut);
      // Chòi canh bè cá: hiên gỗ hẹp, không chạm mô hình guồng nước.
      trim(-0.92,0.68,-0.42,0.92,0.055,0.24);
      for (const x of [-1.27,-0.57]) trim(x,0.4,-0.36,0.05,0.55,0.05,0x895637);

      const hutRoof = new THREE.Mesh(
        h.getCachedGeometry('agr_water_hut_roof', () => {
          const g = new THREE.ConeGeometry(0.74 * s, 0.42 * s, 4);
          g.rotateY(Math.PI / 4);
          return g;
        }),
        roofMat
      );
      hutRoof.position.set(-0.92 * s, 0.96 * s, -0.92 * s);
      group.add(hutRoof);

      // Thuyền gỗ neo cạnh bè cá
      const boatHull = new THREE.Mesh(
        h.getCachedGeometry('agr_water_boat', () =>
          new THREE.BoxGeometry(0.32 * s, 0.14 * s, 0.96 * s)
        ),
        darkTimberMat
      );
      boatHull.position.set(-1.42 * s, 0.07 * s, 0.85 * s);
      group.add(boatHull);

      // Guồng quạt nước quay động trên mặt bè
      h.addPaddleWheelAerator(group, 0.84 * s, 0.01 * s, 0.92 * s, s, activeAerator);
      if (tile.isUpgraded) {
        h.addPaddleWheelAerator(group, 0.84 * s, 0.01 * s, -0.92 * s, s, activeAerator);
      }
      return true;
    }

    // Trang trại đất liền: Kết hợp ruộng lúa theo mùa, ao nuôi thủy sản khung bờ bê tông, cầu gỗ & guồng quạt nước
    group.add(h.getContactShadowMesh(1.92 * s));
    const seasonPalette = getRicePaddySeasonPalette(visualCtx.season);
    const mudMat = sharedMaterialLibrary.getStandard(0x78553a, 0.92, 0.02);
    const bundMat = sharedMaterialLibrary.getStandard(
      seasonPalette.bundHex,
      0.88,
      0.04
    );
    const waterMat = sharedMaterialLibrary.getStandard(
      0x0284c7,
      0.16,
      0.16
    );
    const pondBorderMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'industrial_slab',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });

    const groundBase = new THREE.Mesh(
      h.getCachedGeometry('agr_land_ground', () =>
        new THREE.BoxGeometry(3.8 * s, 0.08 * s, 3.8 * s)
      ),
      mudMat
    );
    groundBase.position.set(0, 0.04 * s, 0);
    group.add(groundBase);

    // 3 dải ruộng lúa phía Tây (-X) thay đổi sắc thái theo mùa
    const stripGeo = h.getCachedGeometry('agr_paddy_strip', () =>
      new THREE.BoxGeometry(1.56 * s, 0.07 * s, 0.56 * s)
    );
    const bundGeo = h.getCachedGeometry('agr_paddy_bund', () =>
      new THREE.BoxGeometry(1.62 * s, 0.1 * s, 0.09 * s)
    );
    for (let i = 0; i < 3; i++) {
      const stripZ = (-1.18 + i * 0.72) * s;
      const strip = new THREE.Mesh(
        stripGeo,
        sharedMaterialLibrary.getStandard(seasonPalette.strips[i], 0.8, 0.04)
      );
      strip.position.set(-0.92 * s, 0.11 * s, stripZ);
      group.add(strip);

      const bund = new THREE.Mesh(bundGeo, bundMat);
      bund.position.set(-0.92 * s, 0.12 * s, stripZ + 0.34 * s);
      group.add(bund);
    }

    // Ao nuôi thủy sản có bờ bê tông, cầu gỗ tếch và guồng quạt nước phía Đông (+X)
    const pondFrame = new THREE.Mesh(
      h.getCachedGeometry('agr_pond_frame', () =>
        new THREE.BoxGeometry(1.68 * s, 0.14 * s, 1.88 * s)
      ),
      pondBorderMat
    );
    pondFrame.position.set(0.88 * s, 0.11 * s, 0.72 * s);
    group.add(pondFrame);

    const pondWater = new THREE.Mesh(
      h.getCachedGeometry('agr_pond_water', () =>
        new THREE.BoxGeometry(1.42 * s, 0.06 * s, 1.62 * s)
      ),
      waterMat
    );
    pondWater.position.set(0.88 * s, 0.16 * s, 0.72 * s);
    group.add(pondWater);

    // Cầu gỗ tếch bắc ra giữa ao
    const woodenJetty = new THREE.Mesh(
      h.getCachedGeometry('agr_pond_jetty', () =>
        new THREE.BoxGeometry(0.86 * s, 0.07 * s, 0.3 * s)
      ),
      teakMat
    );
    woodenJetty.position.set(0.45 * s, 0.22 * s, 0.72 * s);
    group.add(woodenJetty);

    // Guồng quạt nước tạo oxy quay động trên mặt ao
    h.addPaddleWheelAerator(group, 1.02 * s, 0.18 * s, 0.72 * s, s, activeAerator);

    // Nhà kho nông sản tường vàng kem mái ngói đất nung ở góc Đông Bắc
    const warehouse = new THREE.Mesh(
      h.getCachedGeometry('agr_barn_body', () =>
        new THREE.BoxGeometry(1.48 * s, 0.82 * s, 1.08 * s)
      ),
      sharedMaterialLibrary.getFacadeMaterial({
        variant: 'civic_colonial',
        repeatX: 2,
        repeatY: 1,
        maxAnisotropy,
      })
    );
    warehouse.position.set(0.92 * s, 0.49 * s, -1.04 * s);
    group.add(warehouse);
    loadingBay(12,0.92,-0.5,0.74);
    for (const x of [0.29,1.55]) trim(x,0.48,-0.49,0.075,0.8,0.09,0x895637);

    const warehouseRoof = new THREE.Mesh(
      h.getCachedGeometry('agr_barn_roof', () => {
        const g = new THREE.ConeGeometry(1.06 * s, 0.46 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      roofMat
    );
    warehouseRoof.scale.set(1.12, 1, 0.82);
    warehouseRoof.position.set(0.92 * s, 1.12 * s, -1.04 * s);
    group.add(warehouseRoof);

    // Bao thóc / thùng nông sản tỷ lệ theo công suất
    const crateGeo = h.getCachedGeometry('agr_cargo_crate', () =>
      new THREE.BoxGeometry(0.28 * s, 0.2 * s, 0.28 * s)
    );
    const cargoCount = capacityRatio >= 0.65 ? 3 : capacityRatio >= 0.25 ? 2 : 0;
    const crateColors = [0xf59e0b, 0x84cc16, 0xd97706];
    for (let c = 0; c < cargoCount; c++) {
      const crate = new THREE.Mesh(
        crateGeo,
        sharedMaterialLibrary.getStandard(crateColors[c], 0.72, 0.05)
      );
      crate.position.set((-1.32 + c * 0.42) * s, 0.18 * s, 1.24 * s);
      group.add(crate);
    }

    // Nâng cấp nông trại công nghệ cao: Silo thóc trụ tròn + nhà kính thủy canh + máy cày
    if (tile.isUpgraded) {
      const silo = new THREE.Mesh(
        h.getCachedGeometry('agr_silo_v2', () =>
          new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 1.1 * s, 12)
        ),
        sharedMaterialLibrary.getStandard(0xe2e8f0, 0.32, 0.65)
      );
      silo.position.set(-0.02 * s, 0.63 * s, -1.12 * s);
      group.add(silo);

      const siloDome = new THREE.Mesh(
        h.getCachedGeometry('agr_silo_dome', () =>
          new THREE.ConeGeometry(0.26 * s, 0.24 * s, 12)
        ),
        sharedMaterialLibrary.getStandard(0x16a34a, 0.5, 0.2)
      );
      siloDome.position.set(-0.02 * s, 1.3 * s, -1.12 * s);
      group.add(siloDome);

      const greenhouse = new THREE.Mesh(
        h.getCachedGeometry('agr_greenhouse', () =>
          new THREE.BoxGeometry(0.92 * s, 0.42 * s, 0.68 * s)
        ),
        sharedMaterialLibrary.getGlassCurtainMaterial({
          variant: 'emerald_teal',
          repeatX: 1,
          repeatY: 1,
          maxAnisotropy,
        })
      );
      greenhouse.position.set(-1.12 * s, 0.29 * s, 1.18 * s);
      group.add(greenhouse);
    }

    // Nhà màng vòm trắng (White arched greenhouse tunnel) đặc trưng nông nghiệp hiện đại
    const archGh = new THREE.Mesh(
      h.getCachedGeometry('agr_white_arch_gh', () => {
        const g = new THREE.CylinderGeometry(
          0.32 * s,
          0.32 * s,
          0.96 * s,
          12,
          1,
          false,
          0,
          Math.PI
        );
        g.rotateZ(Math.PI / 2);
        return g;
      }),
      sharedMaterialLibrary.getStandard(0xf1f5f9, 0.34, 0.15)
    );
    archGh.position.set(-1.12 * s, 0.1 * s, -1.06 * s);
    group.add(archGh);

    h.addRoundedCanopyTree(group, 1.56 * s, -0.32 * s, s, 0.62, 0, 0.08 * s);
    return true;
  }

  if (type === 'ind_factory') {
    group.add(h.getContactShadowMesh(2.05 * s));
    const fState = computeFactoryVisualState(tile, visualCtx.utilityLoadPercent);

    const concreteMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'industrial_slab',
      repeatX: 3,
      repeatY: 3,
      maxAnisotropy,
    });
    const metalWallMat = sharedMaterialLibrary.getStandard(0x64748b, 0.46, 0.55);
    const roofMetalMat = sharedMaterialLibrary.getStandard(0x3b82f6, 0.36, 0.68);
    const skylightMat = sharedMaterialLibrary.getStandard(
      0xbae6fd,
      0.16,
      0.2,
      0xe0f2fe,
      0.22
    );
    const siloSteelMat = sharedMaterialLibrary.getStandard(0xcbd5e1, 0.28, 0.78);
    const chimneyMat = sharedMaterialLibrary.getStandard(0x475569, 0.6, 0.35);
    const stripeMat = sharedMaterialLibrary.getStandard(0xdc2626, 0.5, 0.15);
    const gantryMat = sharedMaterialLibrary.getStandard(0xd97706, 0.4, 0.55);

    const slab = addCourtyardBase(
      group,
      'ind_factory_slab',
      3.82 * s,
      3.82 * s,
      0.14 * s,
      'industrial_slab',
      s,
      h,
      maxAnisotropy,
      3
    );
    slab.position.y = 0.07 * s;

    // Nhà xưởng chính tường thép
    const hall = new THREE.Mesh(
      h.getCachedGeometry('ind_factory_hall', () =>
        new THREE.BoxGeometry(2.38 * s, 1.24 * s, 2.08 * s)
      ),
      metalWallMat
    );
    hall.position.set(-0.42 * s, 0.76 * s, -0.22 * s);
    loadingBay(13,-0.42,0.82,1.12);
    for (const x of [-1.42,0.58]) {
      for (let k=0; k<4; k++) trim(x,0.74+k*0.11,0.84,0.28,0.05,0.095,0x91c5af,true);
    }
    group.add(hall);

    // Mái vòm cong nửa trụ (Barrel Vault Roof) + cửa lấy sáng trên đỉnh (Clerestory Skylight)
    const vaultGeo = h.getCachedGeometry('ind_factory_vault_roof', () => {
      const g = new THREE.CylinderGeometry(
        1.08 * s,
        1.08 * s,
        2.44 * s,
        14,
        1,
        false,
        0,
        Math.PI
      );
      g.rotateZ(Math.PI / 2);
      return g;
    });
    const vaultRoof = new THREE.Mesh(vaultGeo, roofMetalMat);
    vaultRoof.scale.set(1, 0.48, 1);
    vaultRoof.position.set(-0.42 * s, 1.38 * s, -0.22 * s);
    group.add(vaultRoof);

    // Dải cửa lấy sáng clerestory chạy dọc đỉnh vòm
    const monitor = new THREE.Mesh(
      h.getCachedGeometry('ind_factory_skylight_monitor', () =>
        new THREE.BoxGeometry(1.96 * s, 0.22 * s, 0.48 * s)
      ),
      skylightMat
    );
    monitor.position.set(-0.42 * s, 1.88 * s, -0.22 * s);
    group.add(monitor);

    // 2 Bồn chứa Silo trụ đứng inox + đường ống dẫn
    const siloGeo = h.getCachedGeometry('ind_factory_silo', () =>
      new THREE.CylinderGeometry(0.28 * s, 0.28 * s, 1.45 * s, 12)
    );
    const siloCapGeo = h.getCachedGeometry('ind_factory_silo_cap', () =>
      new THREE.ConeGeometry(0.3 * s, 0.24 * s, 12)
    );
    for (let si = 0; si < 2; si++) {
      const sz = (-0.98 + si * 0.72) * s;
      const silo = new THREE.Mesh(siloGeo, siloSteelMat);
      silo.position.set(1.28 * s, 0.86 * s, sz);
      group.add(silo);

      const cap = new THREE.Mesh(siloCapGeo, gantryMat);
      cap.position.set(1.28 * s, 1.7 * s, sz);
      group.add(cap);
    }

    // Gờ mái răng cưa lấy sáng (Sawtooth industrial roof profile)
    const sawGeo = h.getCachedGeometry('ind_factory_sawtooth', () =>
      new THREE.CylinderGeometry(0.18 * s, 0.18 * s, 1.88 * s, 3)
    );
    for (const sz of [-0.62 * s, -0.22 * s, 0.18 * s]) {
      const tooth = new THREE.Mesh(sawGeo, roofMetalMat);
      tooth.rotation.z = Math.PI / 2;
      tooth.position.set(-0.42 * s, 1.52 * s, sz);
      group.add(tooth);
    }

    const pipeBridge = new THREE.Mesh(
      h.getCachedGeometry('ind_factory_pipe', () =>
        new THREE.BoxGeometry(0.68 * s, 0.1 * s, 0.14 * s)
      ),
      siloSteelMat
    );
    pipeBridge.position.set(0.92 * s, 1.24 * s, -0.62 * s);
    group.add(pipeBridge);

    // Giàn ống dẫn công nghiệp song song nối 2 silo
    const pipeCylGeo = h.getCachedGeometry('ind_factory_pipe_cyl', () =>
      new THREE.CylinderGeometry(0.045 * s, 0.045 * s, 0.78 * s, 8)
    );
    for (const py of [0.95 * s, 1.15 * s]) {
      const p = new THREE.Mesh(pipeCylGeo, gantryMat);
      p.rotation.x = Math.PI / 2;
      p.position.set(1.28 * s, py, -0.62 * s);
      group.add(p);
    }

    // 2 Ống khói công nghiệp cao vút có vạch cảnh báo đỏ/trắng + giữ nguyên contract smokeLocalPositions
    const stackOffsets = [-1.18 * s, -0.58 * s];
    const smokePositions: { x: number; y: number; z: number }[] = [];
    for (const sx of stackOffsets) {
      const stack = new THREE.Mesh(
        h.getCachedGeometry('ind_factory_stack', () =>
          new THREE.CylinderGeometry(0.14 * s, 0.22 * s, 2.58 * s, 10)
        ),
        chimneyMat
      );
      stack.position.set(sx, 1.43 * s, -1.36 * s);
      group.add(stack);

      const band = new THREE.Mesh(
        h.getCachedGeometry('ind_factory_stack_band', () =>
          new THREE.CylinderGeometry(0.155 * s, 0.165 * s, 0.34 * s, 10)
        ),
        stripeMat
      );
      band.position.set(sx, 2.38 * s, -1.36 * s);
      group.add(band);

      smokePositions.push({ x: sx, y: 2.74 * s, z: -1.36 * s });
    }
    group.userData.smokeLocalPositions = smokePositions;
    group.userData.smokeEnabled = fState.smokeEnabled;
    group.userData.factoryBeaconStatus = fState.beaconStatus;

    // Cần trục cổng trục (Gantry Crane) trên bãi container
    const legGeo = h.getCachedGeometry('ind_gantry_leg', () =>
      new THREE.BoxGeometry(0.08 * s, 0.96 * s, 0.08 * s)
    );
    for (const gx of [-1.45 * s, 0.35 * s]) {
      for (const gz of [1.02 * s, 1.56 * s]) {
        const leg = new THREE.Mesh(legGeo, gantryMat);
        leg.position.set(gx, 0.62 * s, gz);
        group.add(leg);
      }
    }
    const gantryBeam = new THREE.Mesh(
      h.getCachedGeometry('ind_gantry_beam', () =>
        new THREE.BoxGeometry(1.98 * s, 0.11 * s, 0.66 * s)
      ),
      gantryMat
    );
    gantryBeam.position.set(-0.55 * s, 1.12 * s, 1.29 * s);
    group.add(gantryBeam);

    // Container hàng hóa thay đổi theo công suất thực tế
    const containerGeo = h.getCachedGeometry('ind_container', () =>
      new THREE.BoxGeometry(0.56 * s, 0.32 * s, 0.34 * s)
    );
    const containerColors = [0x0284c7, 0xd97706, 0x16a34a, 0xdc2626];
    const activeContainerCount =
      fState.capacityRatio >= 0.7
        ? 4
        : fState.capacityRatio >= 0.35
        ? 2
        : fState.capacityRatio >= 0.1
        ? 1
        : 0;
    for (let ci = 0; ci < activeContainerCount; ci++) {
      const col = ci % 2;
      const layer = Math.floor(ci / 2);
      const container = new THREE.Mesh(
        containerGeo,
        sharedMaterialLibrary.getStandard(containerColors[ci], 0.52, 0.35)
      );
      container.position.set(
        (-0.92 + col * 0.72) * s,
        (0.3 + layer * 0.34) * s,
        1.28 * s
      );
      group.add(container);
    }

    // Trạm bảo vệ & đèn tín hiệu trạng thái cổng xưởng
    const guardHouse = new THREE.Mesh(
      h.getCachedGeometry('ind_guardhouse', () =>
        new THREE.BoxGeometry(0.54 * s, 0.46 * s, 0.48 * s)
      ),
      concreteMat
    );
    guardHouse.position.set(1.22 * s, 0.37 * s, 1.32 * s);
    group.add(guardHouse);

    const beaconHex =
      fState.beaconStatus === 'green'
        ? 0x22c55e
        : fState.beaconStatus === 'amber'
        ? 0xf59e0b
        : 0xef4444;
    const beaconBulb = new THREE.Mesh(
      h.getCachedGeometry('ind_beacon_bulb', () =>
        new THREE.SphereGeometry(0.11 * s, 10, 8)
      ),
      sharedMaterialLibrary.getStandard(beaconHex, 0.2, 0.25, beaconHex, 0.95)
    );
    beaconBulb.position.set(1.22 * s, 0.76 * s, 1.32 * s);
    group.add(beaconBulb);

    return true;
  }

  if (type === 'ind_food') {
    group.add(h.getContactShadowMesh(1.98 * s));
    const capacityRatio = computeTileCapacityRatio(
      tile,
      visualCtx.utilityLoadPercent
    );
    const active = capacityRatio > 0;

    addCourtyardBase(
      group,
      'ind_food_slab',
      3.78 * s,
      3.78 * s,
      0.14 * s,
      'industrial_slab',
      s,
      h,
      maxAnisotropy,
      3
    );

    const cleanBodyMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'clean_modern',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const hygieneGreenMat = sharedMaterialLibrary.getStandard(0x16a34a, 0.42, 0.25);
    const skylightMat = sharedMaterialLibrary.getStandard(
      0xd9f99d,
      0.18,
      0.18,
      0xbef264,
      active ? 0.28 : 0.05
    );
    const stainlessMat = sharedMaterialLibrary.getStandard(0xe2e8f0, 0.24, 0.85);

    const mainHall = new THREE.Mesh(
      h.getCachedGeometry('ind_food_hall', () =>
        new THREE.BoxGeometry(2.34 * s, 1.15 * s, 1.98 * s)
      ),
      cleanBodyMat
    );
    mainHall.position.set(-0.46 * s, 0.715 * s, -0.32 * s);
    loadingBay(13,-0.46,0.67,1.04);
    trim(-0.46,1.22,0.68,2.36,0.085,0.11,0x0f766e);
    group.add(mainHall);

    // Mái vòm xưởng chế biến sạch có dải lấy sáng dọc đỉnh
    const foodVault = new THREE.Mesh(
      h.getCachedGeometry('ind_food_vault', () => {
        const g = new THREE.CylinderGeometry(
          0.98 * s,
          0.98 * s,
          2.4 * s,
          12,
          1,
          false,
          0,
          Math.PI
        );
        g.rotateZ(Math.PI / 2);
        return g;
      }),
      hygieneGreenMat
    );
    foodVault.scale.set(1, 0.44, 1);
    foodVault.position.set(-0.46 * s, 1.28 * s, -0.32 * s);
    group.add(foodVault);

    const skylight = new THREE.Mesh(
      h.getCachedGeometry('ind_food_skylight', () =>
        new THREE.BoxGeometry(1.88 * s, 0.16 * s, 0.42 * s)
      ),
      skylightMat
    );
    skylight.position.set(-0.46 * s, 1.72 * s, -0.32 * s);
    group.add(skylight);

    // Ống khói hơi sạch
    const steamPipe = new THREE.Mesh(
      h.getCachedGeometry('ind_food_steam_pipe', () =>
        new THREE.CylinderGeometry(0.11 * s, 0.15 * s, 1.85 * s, 10)
      ),
      stainlessMat
    );
    steamPipe.position.set(-1.35 * s, 1.06 * s, -1.16 * s);
    group.add(steamPipe);

    // 3 Silo inox nguyên liệu nông sản
    const siloGeo = h.getCachedGeometry('ind_food_silo', () =>
      new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 1.38 * s, 12)
    );
    const domeGeo = h.getCachedGeometry('ind_food_silo_dome', () =>
      new THREE.ConeGeometry(0.26 * s, 0.22 * s, 12)
    );
    for (let i = 0; i < 3; i++) {
      const sz = (-1.1 + i * 0.65) * s;
      const silo = new THREE.Mesh(siloGeo, stainlessMat);
      silo.position.set(1.24 * s, 0.83 * s, sz);
      group.add(silo);

      const dome = new THREE.Mesh(domeGeo, hygieneGreenMat);
      dome.position.set(1.24 * s, 1.62 * s, sz);
      group.add(dome);
    }

    // Sân bốc xếp hàng thực phẩm xuất khẩu theo công suất
    const cartonGeo = h.getCachedGeometry('ind_food_carton', () =>
      new THREE.BoxGeometry(0.46 * s, 0.28 * s, 0.36 * s)
    );
    const cartonCount = capacityRatio >= 0.7 ? 3 : capacityRatio >= 0.3 ? 2 : 0;
    const cartonColors = [0xf59e0b, 0x22c55e, 0xeab308];
    for (let c = 0; c < cartonCount; c++) {
      const carton = new THREE.Mesh(
        cartonGeo,
        sharedMaterialLibrary.getStandard(cartonColors[c], 0.58, 0.08)
      );
      carton.position.set((-1.05 + c * 0.62) * s, 0.28 * s, 1.2 * s);
      group.add(carton);
    }

    return true;
  }

  if (type === 'ind_fdi') {
    group.add(h.getContactShadowMesh(2.0 * s));
    const capacityRatio = computeTileCapacityRatio(
      tile,
      visualCtx.utilityLoadPercent
    );
    addCourtyardBase(
      group,
      'ind_fdi_plaza',
      3.8 * s,
      3.8 * s,
      0.12 * s,
      'cast_concrete',
      s,
      h,
      maxAnisotropy,
      3
    );

    const cleanLabMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'clean_modern',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const glassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'emerald_teal',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const frameMat = sharedMaterialLibrary.getStandard(0x1e293b, 0.35, 0.65);
    const ledMat = h.getFdiLedMaterial();

    // Khối phòng sạch (Cleanroom)
    const cleanroom = new THREE.Mesh(
      h.getCachedGeometry('ind_fdi_cleanroom', () =>
        new THREE.BoxGeometry(2.38 * s, 1.32 * s, 2.08 * s)
      ),
      cleanLabMat
    );
    cleanroom.position.set(-0.46 * s, 0.78 * s, -0.18 * s);
    group.add(cleanroom);

    const glassWrap = new THREE.Mesh(
      h.getCachedGeometry('ind_fdi_glass_wrap', () =>
        new THREE.BoxGeometry(2.44 * s, 0.56 * s, 2.14 * s)
      ),
      glassMat
    );
    glassWrap.position.set(-0.46 * s, 0.96 * s, -0.18 * s);
    group.add(glassWrap);
    addFascia(14,-0.52,1.06,0.89,1.52,0.22);
    for (let k=0; k<5; k++) trim(-1.49+k*0.49,0.44,0.875,0.055,0.58,0.1);

    const ledBand = new THREE.Mesh(
      h.getCachedGeometry('ind_fdi_led_band', () =>
        new THREE.BoxGeometry(2.48 * s, 0.09 * s, 2.18 * s)
      ),
      ledMat
    );
    ledBand.position.set(-0.46 * s, 1.46 * s, -0.18 * s);
    group.add(ledBand);

    // Tháp R&D trụ kính bên Đông
    const rdTower = new THREE.Mesh(
      h.getCachedGeometry('ind_fdi_rd_tower', () =>
        new THREE.CylinderGeometry(0.64 * s, 0.7 * s, 2.52 * s, 16)
      ),
      glassMat
    );
    rdTower.position.set(1.06 * s, 1.38 * s, -0.45 * s);
    group.add(rdTower);

    const rdCrown = new THREE.Mesh(
      h.getCachedGeometry('ind_fdi_rd_crown', () =>
        new THREE.TorusGeometry(0.64 * s, 0.06 * s, 8, 20)
      ),
      ledMat
    );
    rdCrown.rotation.x = Math.PI / 2;
    rdCrown.position.set(1.06 * s, 2.64 * s, -0.45 * s);
    group.add(rdCrown);

    // Dàn pin năng lượng mặt trời trên mái cleanroom
    const solarGeo = h.getCachedGeometry('ind_fdi_solar', () =>
      new THREE.BoxGeometry(0.68 * s, 0.05 * s, 0.95 * s)
    );
    const solarMat = sharedMaterialLibrary.getStandard(0x1d4ed8, 0.2, 0.72);
    for (let sx = -1.05; sx <= 0.15; sx += 0.6) {
      const panel = new THREE.Mesh(solarGeo, solarMat);
      panel.rotation.x = -0.22;
      panel.position.set(sx * s, 1.56 * s, -0.18 * s);
      group.add(panel);
    }

    // Xe chuyên gia & container công nghệ cao trước sân
    const crateCount = capacityRatio >= 0.65 ? 3 : capacityRatio >= 0.25 ? 2 : 1;
    const carGeo = h.getCachedGeometry('ind_fdi_car', () =>
      new THREE.BoxGeometry(0.28 * s, 0.18 * s, 0.5 * s)
    );
    for (let i = 0; i < crateCount; i++) {
      const car = new THREE.Mesh(
        carGeo,
        sharedMaterialLibrary.getStandard(
          i % 2 === 0 ? 0xf8fafc : 0x334155,
          0.35,
          0.55
        )
      );
      car.position.set((-1.05 + i * 0.56) * s, 0.21 * s, 1.32 * s);
      group.add(car);
    }

    const entranceCanopy = new THREE.Mesh(
      h.getCachedGeometry('ind_fdi_canopy', () =>
        new THREE.BoxGeometry(1.18 * s, 0.08 * s, 0.55 * s)
      ),
      frameMat
    );
    entranceCanopy.position.set(0.82 * s, 0.78 * s, 0.96 * s);
    group.add(entranceCanopy);

    h.addRoundedCanopyTree(group, 1.52 * s, 1.36 * s, s, 0.68, 1, 0.12 * s);
    return true;
  }

  if (type === 'pub_admin') {
    group.add(h.getContactShadowMesh(2.0 * s));
    addCourtyardBase(
      group,
      'pub_admin_courtyard',
      3.78 * s,
      3.78 * s,
      0.12 * s,
      'stone_walkway',
      s,
      h,
      maxAnisotropy,
      3
    );

    const wallMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'civic_colonial',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const trimMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.pastelWhite,
      0.68,
      0.06
    );
    const roofMat = h.getRedTileRoofMat(maxAnisotropy);

    // Khối chính hành chính công
    const palace = new THREE.Mesh(
      h.getCachedGeometry('pub_admin_palace', () =>
        new THREE.BoxGeometry(3.08 * s, 1.28 * s, 2.08 * s)
      ),
      wallMat
    );
    palace.position.set(0, 0.76 * s, -0.22 * s);
    group.add(palace);

    const cornice = new THREE.Mesh(
      h.getCachedGeometry('pub_admin_cornice', () =>
        new THREE.BoxGeometry(3.2 * s, 0.11 * s, 2.2 * s)
      ),
      trimMat
    );
    cornice.position.set(0, 1.44 * s, -0.22 * s);
    group.add(cornice);

    // Sảnh cột hành chính bề thế phía trước
    const porticoSteps = new THREE.Mesh(
      h.getCachedGeometry('pub_admin_steps', () =>
        new THREE.BoxGeometry(1.54 * s, 0.14 * s, 0.68 * s)
      ),
      trimMat
    );
    porticoSteps.position.set(0, 0.19 * s, 1.05 * s);
    group.add(porticoSteps);

    const colGeo = h.getCachedGeometry('pub_admin_col', () =>
      new THREE.CylinderGeometry(0.08 * s, 0.095 * s, 1.12 * s, 10)
    );
    for (const cx of [-0.56 * s, -0.19 * s, 0.19 * s, 0.56 * s]) {
      const col = new THREE.Mesh(colGeo, trimMat);
      col.position.set(cx, 0.82 * s, 1.18 * s);
      group.add(col);
    }

    const porticoRoof = new THREE.Mesh(
      h.getCachedGeometry('pub_admin_portico_roof', () => {
        const g = new THREE.ConeGeometry(0.95 * s, 0.44 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      roofMat
    );
    porticoRoof.scale.set(1.22, 1, 0.7);
    porticoRoof.position.set(0, 1.56 * s, 1.06 * s);
    group.add(porticoRoof);
    trim(0,1.32,1.37,1.57,0.12,0.35,0xf4e3b2);
    addFascia(8,0,1.26,1.54,0.98,0.174);
    for (const side of [-1,1]) {
      trim(side*0.68,1.21,1.42,0.095,0.18,0.22);
      trim(side*0.68,1.14,1.3,0.095,0.14,0.27);
    }

    // Mái ngói dốc 2 tầng uy nghi
    const mainRoof = new THREE.Mesh(
      h.getCachedGeometry('pub_admin_main_roof', () => {
        const g = new THREE.ConeGeometry(2.15 * s, 0.72 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      roofMat
    );
    mainRoof.scale.set(1.25, 1, 0.86);
    mainRoof.position.set(0, 1.84 * s, -0.22 * s);
    group.add(mainRoof);

    // Cột cờ Tổ Quốc trước sảnh
    const flagpole = new THREE.Mesh(
      h.getCachedGeometry('pub_admin_flagpole', () =>
        new THREE.CylinderGeometry(0.03 * s, 0.045 * s, 2.45 * s, 8)
      ),
      sharedMaterialLibrary.getStandard(0xe2e8f0, 0.25, 0.8)
    );
    flagpole.position.set(0, 1.34 * s, 1.56 * s);
    flagpole.userData.isRoofAccessory = true;
    group.add(flagpole);

    const flag = new THREE.Mesh(
      h.getCachedGeometry('pub_admin_flag', () =>
        new THREE.BoxGeometry(0.62 * s, 0.4 * s, 0.03 * s)
      ),
      h.getVietnameseFlagMaterial(maxAnisotropy)
    );
    flag.position.set(0.32 * s, 2.34 * s, 1.56 * s);
    flag.userData.isRoofAccessory = true;
    group.add(flag);

    h.addRoundedCanopyTree(group, -1.48 * s, 1.32 * s, s, 0.68, 0, 0.12 * s);
    h.addRoundedCanopyTree(group, 1.48 * s, 1.32 * s, s, 0.68, 1, 0.12 * s);
    return true;
  }

  if (type === 'pub_edu_med' || type === 'pub_hospital') {
    group.add(h.getContactShadowMesh(2.0 * s));
    addCourtyardBase(
      group,
      'pub_hospital_courtyard',
      3.78 * s,
      3.78 * s,
      0.1 * s,
      'stone_walkway',
      s,
      h,
      maxAnisotropy,
      3
    );

    const facadeMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'clean_modern',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const glassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'sky_azure',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const crossMat = sharedMaterialLibrary.getStandard(
      0xdc2626,
      0.32,
      0.15,
      0xdc2626,
      0.45
    );
    const canopyMat = sharedMaterialLibrary.getStandard(0xe2e8f0, 0.42, 0.35);

    const wing = new THREE.Mesh(
      h.getCachedGeometry('pub_hosp_wing', () =>
        new THREE.BoxGeometry(3.26 * s, 1.35 * s, 1.72 * s)
      ),
      facadeMat
    );
    wing.position.set(0, 0.775 * s, -0.35 * s);
    group.add(wing);

    const tower = new THREE.Mesh(
      h.getCachedGeometry('pub_hosp_tower', () =>
        new THREE.BoxGeometry(1.78 * s, 2.75 * s, 1.58 * s)
      ),
      glassMat
    );
    tower.position.set(0, 1.475 * s, -0.32 * s);
    group.add(tower);

    // Sảnh đón xe cấp cứu
    const ambCanopy = new THREE.Mesh(
      h.getCachedGeometry('pub_hosp_canopy', () =>
        new THREE.BoxGeometry(1.48 * s, 0.1 * s, 0.86 * s)
      ),
      canopyMat
    );
    ambCanopy.position.set(0, 0.68 * s, 0.92 * s);
    group.add(ambCanopy);
    addFascia(10,0,0.75,1.35,1.24,0.18);
    for (const side of [-1,1]) {
      for (const y of [0.76,1.35]) trim(side*1.26,y,0.56,0.72,0.055,0.21,0x0f766e);
    }

    for (const px of [-0.62 * s, 0.62 * s]) {
      const pillar = new THREE.Mesh(
        h.getCachedGeometry('pub_hosp_pillar', () =>
          new THREE.CylinderGeometry(0.06 * s, 0.06 * s, 0.58 * s, 8)
        ),
        canopyMat
      );
      pillar.position.set(px, 0.39 * s, 1.24 * s);
      group.add(pillar);
    }

    // Chữ thập đỏ trên mặt đứng tháp chính
    const crossV = new THREE.Mesh(
      h.getCachedGeometry('pub_hosp_cross_v', () =>
        new THREE.BoxGeometry(0.22 * s, 0.68 * s, 0.1 * s)
      ),
      crossMat
    );
    crossV.position.set(0, 2.28 * s, 0.5 * s);
    group.add(crossV);
    const crossH = new THREE.Mesh(
      h.getCachedGeometry('pub_hosp_cross_h', () =>
        new THREE.BoxGeometry(0.68 * s, 0.22 * s, 0.1 * s)
      ),
      crossMat
    );
    crossH.position.set(0, 2.28 * s, 0.5 * s);
    group.add(crossH);

    // Bãi đỗ trực thăng y tế trên mái
    const helipad = new THREE.Mesh(
      h.getCachedGeometry('pub_hosp_helipad', () =>
        new THREE.CylinderGeometry(0.62 * s, 0.62 * s, 0.06 * s, 16)
      ),
      sharedMaterialLibrary.getStandard(0x475569, 0.72, 0.1)
    );
    helipad.position.set(0, 2.88 * s, -0.32 * s);
    group.add(helipad);

    h.addRoundedCanopyTree(group, -1.44 * s, 1.28 * s, s, 0.66, 0, 0.1 * s);
    h.addRoundedCanopyTree(group, 1.44 * s, 1.28 * s, s, 0.66, 2, 0.1 * s);
    return true;
  }

  if (type === 'priv_hospital') {
    group.add(h.getContactShadowMesh(2.0 * s));
    addCourtyardBase(
      group,
      'priv_hospital_plaza',
      3.78 * s,
      3.78 * s,
      0.1 * s,
      'stone_walkway',
      s,
      h,
      maxAnisotropy,
      3
    );

    const podiumMat = sharedMaterialLibrary.getStandard(0x1e293b, 0.42, 0.38);
    const glassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'emerald_teal',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const emeraldCrossMat = sharedMaterialLibrary.getStandard(
      0x10b981,
      0.24,
      0.25,
      0x10b981,
      0.55
    );

    const podium = new THREE.Mesh(
      h.getCachedGeometry('priv_hosp_podium', () =>
        new THREE.BoxGeometry(3.2 * s, 0.92 * s, 2.68 * s)
      ),
      podiumMat
    );
    podium.position.set(0, 0.56 * s, -0.1 * s);
    addFascia(10,0,0.84,1.24,1.33,0.2);
    trim(0,0.69,1.42,1.84,0.072,0.46);
    for (const x of [-0.82,0.82]) trim(x,0.39,1.56,0.09,0.58,0.09);
    group.add(podium);

    const tower = new THREE.Mesh(
      h.getCachedGeometry('priv_hosp_tower', () =>
        new THREE.CylinderGeometry(1.06 * s, 1.12 * s, 2.48 * s, 16)
      ),
      glassMat
    );
    tower.position.set(0, 2.26 * s, -0.1 * s);
    group.add(tower);

    const helipad = new THREE.Mesh(
      h.getCachedGeometry('priv_hosp_helipad', () =>
        new THREE.CylinderGeometry(0.84 * s, 0.84 * s, 0.08 * s, 16)
      ),
      sharedMaterialLibrary.getStandard(0x334155, 0.65, 0.2)
    );
    helipad.position.set(0, 3.54 * s, -0.1 * s);
    group.add(helipad);

    const crossV = new THREE.Mesh(
      h.getCachedGeometry('priv_hosp_cross_v', () =>
        new THREE.BoxGeometry(0.2 * s, 0.66 * s, 0.1 * s)
      ),
      emeraldCrossMat
    );
    crossV.position.set(0, 2.25 * s, 1.06 * s);
    group.add(crossV);
    const crossH = new THREE.Mesh(
      h.getCachedGeometry('priv_hosp_cross_h', () =>
        new THREE.BoxGeometry(0.66 * s, 0.2 * s, 0.1 * s)
      ),
      emeraldCrossMat
    );
    crossH.position.set(0, 2.25 * s, 1.06 * s);
    group.add(crossH);

    h.addBalconyPlanterStrip(group, 0, 1.08 * s, 1.14 * s, 2.0 * s, s);
    h.addRoundedCanopyTree(group, -1.45 * s, 1.4 * s, s, 0.65, 1, 0.1 * s);
    h.addRoundedCanopyTree(group, 1.45 * s, 1.4 * s, s, 0.65, 2, 0.1 * s);
    return true;
  }

  if (type === 'pub_school') {
    group.add(h.getContactShadowMesh(1.96 * s));
    addCourtyardBase(
      group,
      'pub_school_yard',
      3.78 * s,
      3.78 * s,
      0.1 * s,
      'courtyard_paver',
      s,
      h,
      maxAnisotropy,
      3
    );

    const wallMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'civic_colonial',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const roofMat = h.getRedTileRoofMat(maxAnisotropy);
    const pillarMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.pastelWhite,
      0.66,
      0.06
    );

    // Dãy phòng học chữ U đặc trưng trường công lập Việt Nam
    const backWing = new THREE.Mesh(
      h.getCachedGeometry('pub_school_back', () =>
        new THREE.BoxGeometry(3.22 * s, 1.12 * s, 1.1 * s)
      ),
      wallMat
    );
    backWing.position.set(0, 0.66 * s, -1.0 * s);
    group.add(backWing);
    addFascia(9,0,1.045,-0.34,1.18,0.18);
    // Dải hiên hành lang che nắng nối hai cánh lớp học.
    trim(0,0.92,-0.34,2.3,0.06,0.27);
    for (const x of [-1.27,1.27]) trim(x,0.66,1.12,0.63,0.064,0.23);

    const backRoof = new THREE.Mesh(
      h.getCachedGeometry('pub_school_back_roof', () => {
        const g = new THREE.ConeGeometry(1.56 * s, 0.48 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      roofMat
    );
    backRoof.scale.set(1.56, 1, 0.6);
    backRoof.position.set(0, 1.45 * s, -1.0 * s);
    group.add(backRoof);

    const sideWingGeo = h.getCachedGeometry('pub_school_side', () =>
      new THREE.BoxGeometry(0.88 * s, 1.02 * s, 1.56 * s)
    );
    const sideRoofGeo = h.getCachedGeometry('pub_school_side_roof', () => {
      const g = new THREE.ConeGeometry(0.95 * s, 0.42 * s, 4);
      g.rotateY(Math.PI / 4);
      return g;
    });
    for (const sx of [-1.16 * s, 1.16 * s]) {
      const side = new THREE.Mesh(sideWingGeo, wallMat);
      side.position.set(sx, 0.61 * s, 0.25 * s);
      group.add(side);

      const sRoof = new THREE.Mesh(sideRoofGeo, roofMat);
      sRoof.scale.set(0.75, 1, 1.24);
      sRoof.position.set(sx, 1.32 * s, 0.25 * s);
      group.add(sRoof);
    }

    // Hành lang cột trước dãy chính
    const colGeo = h.getCachedGeometry('pub_school_col', () =>
      new THREE.CylinderGeometry(0.055 * s, 0.065 * s, 0.98 * s, 8)
    );
    for (let cx = -1.2; cx <= 1.21; cx += 0.6) {
      const col = new THREE.Mesh(colGeo, pillarMat);
      col.position.set(cx * s, 0.59 * s, -0.4 * s);
      group.add(col);
    }

    const flagpole = new THREE.Mesh(
      h.getCachedGeometry('pub_school_flagpole', () =>
        new THREE.CylinderGeometry(0.025 * s, 0.035 * s, 2.05 * s, 8)
      ),
      sharedMaterialLibrary.getStandard(0xe2e8f0, 0.3, 0.75)
    );
    flagpole.position.set(0, 1.12 * s, 0.55 * s);
    flagpole.userData.isRoofAccessory = true;
    group.add(flagpole);

    const flag = new THREE.Mesh(
      h.getCachedGeometry('pub_school_flag', () =>
        new THREE.BoxGeometry(0.46 * s, 0.3 * s, 0.03 * s)
      ),
      h.getVietnameseFlagMaterial(maxAnisotropy)
    );
    flag.position.set(0.24 * s, 1.98 * s, 0.55 * s);
    flag.userData.isRoofAccessory = true;
    group.add(flag);

    h.addRoundedCanopyTree(group, -1.42 * s, 1.42 * s, s, 0.64, 0, 0.1 * s);
    h.addRoundedCanopyTree(group, 1.42 * s, 1.42 * s, s, 0.64, 1, 0.1 * s);
    return true;
  }

  if (type === 'priv_school') {
    group.add(h.getContactShadowMesh(1.96 * s));
    addCourtyardBase(
      group,
      'priv_school_plaza',
      3.78 * s,
      3.78 * s,
      0.1 * s,
      'stone_walkway',
      s,
      h,
      maxAnisotropy,
      3
    );

    const modernMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'clean_modern',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const glassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'mall_atrium',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });

    const wing = new THREE.Mesh(
      h.getCachedGeometry('priv_school_wing', () =>
        new THREE.BoxGeometry(3.1 * s, 1.38 * s, 1.88 * s)
      ),
      modernMat
    );
    wing.position.set(0, 0.79 * s, -0.35 * s);
    group.add(wing);

    const atrium = new THREE.Mesh(
      h.getCachedGeometry('priv_school_atrium', () =>
        new THREE.BoxGeometry(2.15 * s, 1.56 * s, 1.52 * s)
      ),
      glassMat
    );
    atrium.position.set(0, 0.88 * s, 0.08 * s);
    group.add(atrium);
    addFascia(9,0,1.37,0.84,1.42,0.2);
    for (const x of [-0.94,-0.78,0.78,0.94]) trim(x,0.82,0.86,0.075,1.44,0.14);
    trim(0,0.78,0.97,1.33,0.075,0.35);

    const dome = new THREE.Mesh(
      h.getCachedGeometry('priv_school_dome', () =>
        new THREE.SphereGeometry(
          0.72 * s,
          16,
          10,
          0,
          Math.PI * 2,
          0,
          Math.PI / 2
        )
      ),
      sharedMaterialLibrary.getStandard(0xf59e0b, 0.25, 0.65)
    );
    dome.position.set(0, 1.66 * s, 0.05 * s);
    group.add(dome);

    h.addRoundedCanopyTree(group, -1.42 * s, 1.32 * s, s, 0.66, 1, 0.1 * s);
    h.addRoundedCanopyTree(group, 1.42 * s, 1.32 * s, s, 0.66, 2, 0.1 * s);
    return true;
  }

  if (type === 'pub_security') {
    group.add(h.getContactShadowMesh(1.92 * s));
    addCourtyardBase(
      group,
      'pub_security_apron',
      3.78 * s,
      3.78 * s,
      0.1 * s,
      'industrial_slab',
      s,
      h,
      maxAnisotropy,
      3
    );

    const stationMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'clean_modern',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const fireBayMat = sharedMaterialLibrary.getStandard(0xdc2626, 0.45, 0.2);
    const slateMat = sharedMaterialLibrary.getStandard(0x1e293b, 0.45, 0.35);

    const station = new THREE.Mesh(
      h.getCachedGeometry('pub_sec_station', () =>
        new THREE.BoxGeometry(2.88 * s, 1.24 * s, 2.02 * s)
      ),
      stationMat
    );
    station.position.set(0, 0.72 * s, -0.25 * s);
    group.add(station);

    const roofTrim = new THREE.Mesh(
      h.getCachedGeometry('pub_sec_trim', () =>
        new THREE.BoxGeometry(3.0 * s, 0.16 * s, 2.12 * s)
      ),
      slateMat
    );
    roofTrim.position.set(0, 1.42 * s, -0.25 * s);
    group.add(roofTrim);

    // 3 Cửa gara xe cứu hỏa đỏ
    const bayGeo = h.getCachedGeometry('pub_sec_fire_bay', () =>
      new THREE.BoxGeometry(0.68 * s, 0.72 * s, 0.12 * s)
    );
    for (let bi = -1; bi <= 1; bi++) {
      const bay = new THREE.Mesh(bayGeo, fireBayMat);
      bay.position.set(bi * 0.85 * s, 0.48 * s, 0.78 * s);
      group.add(bay);
    }

    // Tháp quan sát PCCC
    const watchTower = new THREE.Mesh(
      h.getCachedGeometry('pub_sec_tower', () =>
        new THREE.BoxGeometry(0.76 * s, 2.45 * s, 0.76 * s)
      ),
      fireBayMat
    );
    watchTower.position.set(-1.12 * s, 1.32 * s, -0.78 * s);
    group.add(watchTower);

    const beacon = new THREE.Mesh(
      h.getCachedGeometry('pub_sec_beacon', () =>
        new THREE.SphereGeometry(0.18 * s, 10, 8)
      ),
      sharedMaterialLibrary.getStandard(0xef4444, 0.18, 0.25, 0xef4444, 0.92)
    );
    beacon.position.set(-1.12 * s, 2.68 * s, -0.78 * s);
    beacon.userData.isRoofAccessory = true;
    group.add(beacon);

    h.addRoundedCanopyTree(group, 1.42 * s, 1.28 * s, s, 0.62, 0, 0.1 * s);
    return true;
  }

  if (type === 'park') {
    group.add(h.getContactShadowMesh(1.94 * s));
    const lawnMat = sharedMaterialLibrary.getStandard(0x16a34a, 0.86, 0.02);
    const lawn = new THREE.Mesh(
      h.getCachedGeometry('park_lawn_v2', () =>
        new THREE.BoxGeometry(3.8 * s, 0.1 * s, 3.8 * s)
      ),
      lawnMat
    );
    lawn.position.set(0, 0.05 * s, 0);
    group.add(lawn);

    const pathMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'stone_walkway',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const pathNS = new THREE.Mesh(
      h.getCachedGeometry('park_path_ns', () =>
        new THREE.BoxGeometry(0.62 * s, 0.05 * s, 3.74 * s)
      ),
      pathMat
    );
    pathNS.position.set(0, 0.11 * s, 0);
    group.add(pathNS);
    const pathWE = new THREE.Mesh(
      h.getCachedGeometry('park_path_we', () =>
        new THREE.BoxGeometry(3.74 * s, 0.05 * s, 0.62 * s)
      ),
      pathMat
    );
    pathWE.position.set(0, 0.11 * s, 0);
    group.add(pathWE);

    // Đài phun nước trung tâm nhiều tầng
    const fountainRim = new THREE.Mesh(
      h.getCachedGeometry('park_fountain_rim', () =>
        new THREE.CylinderGeometry(0.68 * s, 0.74 * s, 0.2 * s, 16)
      ),
      sharedMaterialLibrary.getStandard(0xd6d3d1, 0.7, 0.08)
    );
    fountainRim.position.set(0, 0.2 * s, 0);
    group.add(fountainRim);

    const fountainWater = new THREE.Mesh(
      h.getCachedGeometry('park_fountain_water', () =>
        new THREE.CylinderGeometry(0.56 * s, 0.56 * s, 0.08 * s, 16)
      ),
      sharedMaterialLibrary.getStandard(0x38bdf8, 0.14, 0.22, 0x0284c7, 0.18)
    );
    fountainWater.position.set(0, 0.28 * s, 0);
    group.add(fountainWater);

    const spire = new THREE.Mesh(
      h.getCachedGeometry('park_fountain_spire', () =>
        new THREE.CylinderGeometry(0.1 * s, 0.18 * s, 0.56 * s, 10)
      ),
      sharedMaterialLibrary.getStandard(0xf8fafc, 0.6, 0.1)
    );
    spire.position.set(0, 0.52 * s, 0);
    group.add(spire);

    // Ghế gỗ công viên quanh đài phun nước
    const benchMat = sharedMaterialLibrary.getWoodPlankMaterial({
      variant: 'warm_bench',
      repeatX: 1,
      repeatY: 1,
      maxAnisotropy,
    });
    const benchGeo = h.getCachedGeometry('park_bench', () =>
      new THREE.BoxGeometry(0.48 * s, 0.14 * s, 0.18 * s)
    );
    for (const [bx, bz, rot] of [
      [-0.95 * s, 0.45 * s, Math.PI / 2],
      [0.95 * s, -0.45 * s, Math.PI / 2],
      [-0.45 * s, -0.95 * s, 0],
      [0.45 * s, 0.95 * s, 0],
    ]) {
      const bench = new THREE.Mesh(benchGeo, benchMat);
      bench.rotation.y = rot;
      bench.position.set(bx, 0.2 * s, bz);
      group.add(bench);
    }

    // 4 cụm cây nhiệt đới đa sắc độ (Me Tây, Bằng Lăng tím, Dừa nhiệt đới)
    const treeSpecs: [number, number, number, number][] = [
      [-1.12 * s, -1.12 * s, 1.05, 0], // Me Tây
      [1.14 * s, -1.08 * s, 0.95, 2],  // Bằng Lăng tím
      [-1.1 * s, 1.12 * s, 0.92, 3],   // Dừa nhiệt đới
      [1.12 * s, 1.12 * s, 1.0, 1],    // Tán nhiệt đới trung
    ];
    for (const [tx, tz, tScale, variant] of treeSpecs) {
      h.addRoundedCanopyTree(group, tx, tz, s, tScale, variant, 0.1 * s);
    }
    return true;
  }

  if (type === 'clinic') {
    // Bưu Điện Văn Hóa & Dịch Vụ Công (Vàng kem kiến trúc Pháp + Mái ngói đỏ + Tháp đồng hồ)
    group.add(h.getContactShadowMesh(1.94 * s));
    addCourtyardBase(
      group,
      'clinic_post_apron',
      3.72 * s,
      3.72 * s,
      0.1 * s,
      'courtyard_paver',
      s,
      h,
      maxAnisotropy,
      3
    );

    const yellowWallMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'civic_colonial',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const creamTrimMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.pastelWhite,
      0.66,
      0.06
    );
    const roofTileMat = h.getRedTileRoofMat(maxAnisotropy);

    const hallBody = new THREE.Mesh(
      h.getCachedGeometry('clinic_post_hall', () =>
        new THREE.BoxGeometry(2.84 * s, 1.24 * s, 2.02 * s)
      ),
      yellowWallMat
    );
    hallBody.position.set(0, 0.72 * s, -0.1 * s);
    group.add(hallBody);

    const fascia = new THREE.Mesh(
      h.getCachedGeometry('clinic_post_fascia', () =>
        new THREE.BoxGeometry(2.96 * s, 0.1 * s, 2.12 * s)
      ),
      creamTrimMat
    );
    fascia.position.set(0, 1.38 * s, -0.1 * s);
    group.add(fascia);

    const hippedRoof = new THREE.Mesh(
      h.getCachedGeometry('clinic_post_roof', () => {
        const g = new THREE.ConeGeometry(2.02 * s, 0.68 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      roofTileMat
    );
    hippedRoof.scale.set(1.22, 1, 0.88);
    hippedRoof.position.set(0, 1.76 * s, -0.1 * s);
    group.add(hippedRoof);

    // Hàng cột sảnh hiên trước
    const pillarGeo = h.getCachedGeometry('clinic_post_pillar', () =>
      new THREE.CylinderGeometry(0.065 * s, 0.08 * s, 1.05 * s, 8)
    );
    for (const px of [-0.95 * s, -0.45 * s, 0.45 * s, 0.95 * s]) {
      const col = new THREE.Mesh(pillarGeo, creamTrimMat);
      col.position.set(px, 0.62 * s, 1.02 * s);
      group.add(col);
    }

    // Tháp đồng hồ Bưu điện nổi bật
    const clockTower = new THREE.Mesh(
      h.getCachedGeometry('clinic_post_clock_tower', () =>
        new THREE.BoxGeometry(0.72 * s, 2.32 * s, 0.68 * s)
      ),
      yellowWallMat
    );
    clockTower.position.set(0, 1.26 * s, 0.86 * s);
    group.add(clockTower);

    const towerCap = new THREE.Mesh(
      h.getCachedGeometry('clinic_post_tower_cap', () => {
        const g = new THREE.ConeGeometry(0.62 * s, 0.56 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      roofTileMat
    );
    towerCap.position.set(0, 2.7 * s, 0.86 * s);
    group.add(towerCap);

    const dial = new THREE.Mesh(
      h.getCachedGeometry('clinic_post_dial', () =>
        new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 0.07 * s, 14)
      ),
      sharedMaterialLibrary.getStandard(0xfef9c3, 0.3, 0.1, 0xfef08a, 0.55)
    );
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0, 2.02 * s, 1.22 * s);
    group.add(dial);
    // The legacy save key "clinic" denotes the post office.
    addFascia(11,0,1.36,1.2,0.66,0.15);

    const postBox = new THREE.Mesh(
      h.getCachedGeometry('clinic_postbox', () =>
        new THREE.BoxGeometry(0.22 * s, 0.44 * s, 0.22 * s)
      ),
      sharedMaterialLibrary.getStandard(0xdc2626, 0.4, 0.25)
    );
    postBox.position.set(1.25 * s, 0.32 * s, 1.25 * s);
    group.add(postBox);

    h.addRoundedCanopyTree(group, -1.42 * s, 1.32 * s, s, 0.62, 0, 0.1 * s);
    return true;
  }

  if (type === 'community') {
    group.add(h.getContactShadowMesh(1.94 * s));
    addCourtyardBase(
      group,
      'community_courtyard',
      3.72 * s,
      3.72 * s,
      0.1 * s,
      'courtyard_paver',
      s,
      h,
      maxAnisotropy,
      3
    );

    const wallMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'civic_colonial',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const roofMat = h.getRedTileRoofMat(maxAnisotropy);
    const crimsonMat = sharedMaterialLibrary.getStandard(0x991b1b, 0.55, 0.12);

    const hall = new THREE.Mesh(
      h.getCachedGeometry('community_hall', () =>
        new THREE.BoxGeometry(2.86 * s, 1.18 * s, 2.06 * s)
      ),
      wallMat
    );
    hall.position.set(0, 0.69 * s, -0.1 * s);
    group.add(hall);

    const lowerRoof = new THREE.Mesh(
      h.getCachedGeometry('community_lower_roof', () => {
        const g = new THREE.ConeGeometry(2.08 * s, 0.54 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      roofMat
    );
    lowerRoof.scale.set(1.24, 1, 0.9);
    lowerRoof.position.set(0, 1.54 * s, -0.1 * s);
    group.add(lowerRoof);

    const upperRoof = new THREE.Mesh(
      h.getCachedGeometry('community_upper_roof', () => {
        const g = new THREE.ConeGeometry(1.18 * s, 0.42 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      roofMat
    );
    upperRoof.scale.set(1.18, 1, 0.85);
    upperRoof.position.set(0, 1.92 * s, -0.1 * s);
    group.add(upperRoof);

    const colGeo = h.getCachedGeometry('community_col', () =>
      new THREE.CylinderGeometry(0.065 * s, 0.08 * s, 1.08 * s, 8)
    );
    for (const px of [-0.95 * s, -0.35 * s, 0.35 * s, 0.95 * s]) {
      const col = new THREE.Mesh(colGeo, crimsonMat);
      col.position.set(px, 0.64 * s, 1.02 * s);
      group.add(col);
    }

    const flagpole = new THREE.Mesh(
      h.getCachedGeometry('community_flagpole', () =>
        new THREE.CylinderGeometry(0.025 * s, 0.035 * s, 2.15 * s, 8)
      ),
      sharedMaterialLibrary.getStandard(0xe2e8f0, 0.28, 0.8)
    );
    flagpole.position.set(-1.35 * s, 1.18 * s, 1.38 * s);
    flagpole.userData.isRoofAccessory = true;
    group.add(flagpole);

    const flag = new THREE.Mesh(
      h.getCachedGeometry('community_flag', () =>
        new THREE.BoxGeometry(0.48 * s, 0.32 * s, 0.03 * s)
      ),
      h.getVietnameseFlagMaterial(maxAnisotropy)
    );
    flag.position.set(-1.11 * s, 2.08 * s, 1.38 * s);
    flag.userData.isRoofAccessory = true;
    group.add(flag);

    h.addRoundedCanopyTree(group, 1.44 * s, 1.35 * s, s, 0.68, 2, 0.1 * s);
    return true;
  }

  if (type === 'infra_train_station') {
    group.add(h.getContactShadowMesh(2.04 * s));
    addCourtyardBase(
      group,
      'train_station_apron',
      3.84 * s,
      3.84 * s,
      0.1 * s,
      'stone_walkway',
      s,
      h,
      maxAnisotropy,
      3
    );

    const timberMat = sharedMaterialLibrary.getWoodPlankMaterial({
      variant: 'shutter_wood',
      repeatX: 1,
      repeatY: 1,
      maxAnisotropy,
    });
    const steelMat = sharedMaterialLibrary.getStandard(0x475569, 0.32, 0.78);
    const terminalMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'clean_modern',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const canopyGlassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'mall_atrium',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });

    // Đường ray & tà vẹt gỗ phía Bắc
    const sleeperGeo = h.getCachedGeometry('train_sleeper', () =>
      new THREE.BoxGeometry(0.14 * s, 0.05 * s, 0.85 * s)
    );
    for (let sx = -1.65; sx <= 1.66; sx += 0.36) {
      const sleeper = new THREE.Mesh(sleeperGeo, timberMat);
      sleeper.position.set(sx * s, 0.125 * s, -1.16 * s);
      group.add(sleeper);
    }
    const railGeo = h.getCachedGeometry('train_rail', () =>
      new THREE.BoxGeometry(3.84 * s, 0.06 * s, 0.07 * s)
    );
    for (const rz of [-1.42 * s, -0.9 * s]) {
      const rail = new THREE.Mesh(railGeo, steelMat);
      rail.position.set(0, 0.16 * s, rz);
      group.add(rail);
    }

    // Sân ga & nhà ga chính
    const platform = new THREE.Mesh(
      h.getCachedGeometry('train_platform', () =>
        new THREE.BoxGeometry(3.64 * s, 0.24 * s, 1.38 * s)
      ),
      sharedMaterialLibrary.getConcreteMaterial({
        variant: 'cast_concrete',
        repeatX: 3,
        repeatY: 2,
        maxAnisotropy,
      })
    );
    platform.position.set(0, 0.22 * s, -0.02 * s);
    group.add(platform);

    const terminalHall = new THREE.Mesh(
      h.getCachedGeometry('train_hall', () =>
        new THREE.BoxGeometry(2.74 * s, 1.24 * s, 1.15 * s)
      ),
      terminalMat
    );
    terminalHall.position.set(0.26 * s, 0.72 * s, 0.92 * s);
    group.add(terminalHall);

    // Mái vòm thép-kính che sân ga
    const canopyArch = new THREE.Mesh(
      h.getCachedGeometry('train_canopy_arch', () => {
        const g = new THREE.CylinderGeometry(
          0.74 * s,
          0.74 * s,
          3.48 * s,
          12,
          1,
          false,
          0,
          Math.PI
        );
        g.rotateZ(Math.PI / 2);
        return g;
      }),
      canopyGlassMat
    );
    canopyArch.scale.set(1, 0.48, 1);
    canopyArch.position.set(0, 1.28 * s, -0.42 * s);
    group.add(canopyArch);

    // Tháp đồng hồ ga tàu
    const clockTower = new THREE.Mesh(
      h.getCachedGeometry('train_clock_tower', () =>
        new THREE.BoxGeometry(0.62 * s, 2.36 * s, 0.62 * s)
      ),
      sharedMaterialLibrary.getStandard(0x7c2d12, 0.55, 0.18)
    );
    clockTower.position.set(-1.32 * s, 1.28 * s, 0.92 * s);
    group.add(clockTower);

    const clockFace = new THREE.Mesh(
      h.getCachedGeometry('train_clock_face', () =>
        new THREE.CylinderGeometry(0.22 * s, 0.22 * s, 0.08 * s, 12)
      ),
      sharedMaterialLibrary.getStandard(0xfef9c3, 0.25, 0.15, 0xfef08a, 0.65)
    );
    clockFace.rotation.x = Math.PI / 2;
    clockFace.position.set(-1.32 * s, 2.02 * s, 1.24 * s);
    group.add(clockFace);

    return true;
  }

  if (type === 'research_institute') {
    group.add(h.getContactShadowMesh(1.98 * s));
    addCourtyardBase(
      group,
      'research_plaza',
      3.78 * s,
      3.78 * s,
      0.1 * s,
      'cast_concrete',
      s,
      h,
      maxAnisotropy,
      3
    );

    const modernMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'clean_modern',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const glassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'civic_glass',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });

    const labWing = new THREE.Mesh(
      h.getCachedGeometry('research_lab_wing', () =>
        new THREE.BoxGeometry(2.08 * s, 1.62 * s, 1.98 * s)
      ),
      modernMat
    );
    labWing.position.set(0.68 * s, 0.91 * s, -0.05 * s);
    group.add(labWing);

    const glassTower = new THREE.Mesh(
      h.getCachedGeometry('research_tower', () =>
        new THREE.CylinderGeometry(0.84 * s, 0.9 * s, 2.38 * s, 16)
      ),
      glassMat
    );
    glassTower.position.set(-0.78 * s, 1.29 * s, -0.22 * s);
    group.add(glassTower);

    const dome = new THREE.Mesh(
      h.getCachedGeometry('research_dome', () =>
        new THREE.SphereGeometry(
          0.74 * s,
          16,
          10,
          0,
          Math.PI * 2,
          0,
          Math.PI / 2
        )
      ),
      sharedMaterialLibrary.getStandard(0x0ea5e9, 0.22, 0.72)
    );
    dome.position.set(-0.78 * s, 2.48 * s, -0.22 * s);
    group.add(dome);

    const telescope = new THREE.Mesh(
      h.getCachedGeometry('research_scope', () =>
        new THREE.CylinderGeometry(0.08 * s, 0.1 * s, 0.68 * s, 8)
      ),
      sharedMaterialLibrary.getStandard(0xf8fafc, 0.3, 0.7)
    );
    telescope.rotation.z = Math.PI / 4;
    telescope.position.set(-0.35 * s, 2.9 * s, -0.22 * s);
    telescope.userData.isRoofAccessory = true;
    group.add(telescope);

    // Tấm pin năng lượng mặt trời trên mái khu lab
    const solarMat = sharedMaterialLibrary.getStandard(0x1e3a8a, 0.22, 0.75);
    const solar = new THREE.Mesh(
      h.getCachedGeometry('research_solar', () =>
        new THREE.BoxGeometry(1.45 * s, 0.06 * s, 1.15 * s)
      ),
      solarMat
    );
    solar.rotation.x = -0.2;
    solar.position.set(0.68 * s, 1.82 * s, -0.05 * s);
    group.add(solar);

    // Ăng-ten chảo radar quan trắc trên mái cánh phòng thí nghiệm
    const radarMast = new THREE.Mesh(
      h.getCachedGeometry('research_radar_mast', () =>
        new THREE.CylinderGeometry(0.045 * s, 0.06 * s, 0.44 * s, 8)
      ),
      sharedMaterialLibrary.getStandard(0xcbd5e1, 0.25, 0.82)
    );
    radarMast.position.set(1.28 * s, 1.94 * s, -0.68 * s);
    group.add(radarMast);

    const radarDish = new THREE.Mesh(
      h.getCachedGeometry('research_radar_dish', () =>
        new THREE.SphereGeometry(0.3 * s, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42)
      ),
      sharedMaterialLibrary.getStandard(0xf8fafc, 0.22, 0.78)
    );
    radarDish.rotation.x = Math.PI * 0.72;
    radarDish.rotation.z = -0.35;
    radarDish.position.set(1.28 * s, 2.2 * s, -0.68 * s);
    radarDish.userData.isRoofAccessory = true;
    group.add(radarDish);

    h.addRoundedCanopyTree(group, -1.42 * s, 1.38 * s, s, 0.66, 2, 0.1 * s);
    return true;
  }

  if (type === 'national_university') {
    // Đại học Quốc Gia: Khối học thuật bề thế, 2 cánh kính nằm gọn trong ranh ô (<= 1.85*s)
    group.add(h.getContactShadowMesh(2.04 * s));
    addCourtyardBase(
      group,
      'uni_courtyard',
      3.8 * s,
      3.8 * s,
      0.1 * s,
      'stone_walkway',
      s,
      h,
      maxAnisotropy,
      3
    );

    const lawnMat = sharedMaterialLibrary.getStandard(0x16a34a, 0.85, 0.03);
    const lawnGeo = h.getCachedGeometry('uni_lawn_pad', () =>
      new THREE.BoxGeometry(1.08 * s, 0.04 * s, 0.68 * s)
    );
    for (const lx of [-1.22 * s, 1.22 * s]) {
      const lawn = new THREE.Mesh(lawnGeo, lawnMat);
      lawn.position.set(lx, 0.12 * s, 1.38 * s);
      group.add(lawn);
    }

    const colonialHallMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'civic_colonial',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const wingGlassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'sky_azure',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const pillarMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.pastelWhite,
      0.66,
      0.08
    );

    const mainHall = new THREE.Mesh(
      h.getCachedGeometry('uni_main_hall', () =>
        new THREE.BoxGeometry(2.12 * s, 1.98 * s, 1.62 * s)
      ),
      colonialHallMat
    );
    mainHall.position.set(0, 1.09 * s, -0.35 * s);
    addFascia(15,0,1.68,0.46,1.54,0.24);
    trim(0,1.49,0.56,2.18,0.09,0.39);
    for (const x of [-1.38,1.38]) {
      const count = 3 + variant%3;
      for (let k=0; k<count; k++) {
        trim(x-0.32+k*0.64/(count-1),0.91,0.98,0.048,1.42,0.13);
      }
    }
    group.add(mainHall);

    // 4 cột hành chính sảnh chính
    const colGeo = h.getCachedGeometry('uni_col', () =>
      new THREE.CylinderGeometry(0.065 * s, 0.075 * s, 1.36 * s, 8)
    );
    for (const cx of [-0.55 * s, -0.18 * s, 0.18 * s, 0.55 * s]) {
      const col = new THREE.Mesh(colGeo, pillarMat);
      col.position.set(cx, 0.78 * s, 0.56 * s);
      group.add(col);
    }

    // 2 cánh giảng đường bên đặt ở ±1.38*s (rộng 0.84*s -> biên tối đa 1.80*s < 1.92*s)
    const wingGeo = h.getCachedGeometry('uni_side_wing_v2', () =>
      new THREE.BoxGeometry(0.84 * s, 1.56 * s, 1.72 * s)
    );
    for (const sx of [-1.38 * s, 1.38 * s]) {
      const wing = new THREE.Mesh(wingGeo, wingGlassMat);
      wing.position.set(sx, 0.88 * s, 0.1 * s);
      group.add(wing);
    }

    // Tháp trung tâm & mái vòm đồng thau
    const bellTower = new THREE.Mesh(
      h.getCachedGeometry('uni_tower', () =>
        new THREE.BoxGeometry(0.92 * s, 0.96 * s, 0.92 * s)
      ),
      sharedMaterialLibrary.getStandard(0x7c3aed, 0.45, 0.3)
    );
    bellTower.position.set(0, 2.56 * s, -0.35 * s);
    group.add(bellTower);

    const brassDome = new THREE.Mesh(
      h.getCachedGeometry('uni_dome', () =>
        new THREE.SphereGeometry(
          0.54 * s,
          16,
          10,
          0,
          Math.PI * 2,
          0,
          Math.PI / 2
        )
      ),
      sharedMaterialLibrary.getStandard(
        VIETNAMESE_URBAN_PALETTE.brassGold,
        0.26,
        0.72
      )
    );
    brassDome.position.set(0, 3.04 * s, -0.35 * s);
    group.add(brassDome);

    // Mặt đồng hồ phát sáng ban đêm trên tháp ĐH Quốc Gia
    const uniClock = new THREE.Mesh(
      h.getCachedGeometry('uni_clock_face', () =>
        new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 0.06 * s, 14)
      ),
      sharedMaterialLibrary.getStandard(0xfef9c3, 0.2, 0.1, 0xffd166, 0.9)
    );
    uniClock.rotation.x = Math.PI / 2;
    uniClock.position.set(0, 2.58 * s, 0.13 * s);
    group.add(uniClock);

    // Cổng chào tri thức phía trước sân trường
    const gatePostGeo = h.getCachedGeometry('uni_gate_post', () =>
      new THREE.BoxGeometry(0.14 * s, 0.68 * s, 0.14 * s)
    );
    for (const gx of [-0.52 * s, 0.52 * s]) {
      const post = new THREE.Mesh(gatePostGeo, pillarMat);
      post.position.set(gx, 0.44 * s, 1.56 * s);
      group.add(post);
    }
    const gateBeam = new THREE.Mesh(
      h.getCachedGeometry('uni_gate_beam', () =>
        new THREE.BoxGeometry(1.36 * s, 0.15 * s, 0.2 * s)
      ),
      sharedMaterialLibrary.getStandard(
        VIETNAMESE_URBAN_PALETTE.brassGold,
        0.28,
        0.72
      )
    );
    gateBeam.position.set(0, 0.82 * s, 1.56 * s);
    group.add(gateBeam);

    h.addRoundedCanopyTree(group, -1.46 * s, 1.44 * s, s, 0.65, 2, 0.1 * s);
    h.addRoundedCanopyTree(group, 1.46 * s, 1.44 * s, s, 0.65, 0, 0.1 * s);
    return true;
  }

  if (type === 'util_power_water') {
    group.add(h.getContactShadowMesh(1.96 * s));
    addCourtyardBase(
      group,
      'util_slab',
      3.78 * s,
      3.78 * s,
      0.12 * s,
      'industrial_slab',
      s,
      h,
      maxAnisotropy,
      3
    );

    const concreteMat = sharedMaterialLibrary.getStandard(0xcbd5e1, 0.68, 0.12);
    const steelMat = sharedMaterialLibrary.getStandard(0x475569, 0.4, 0.72);
    const waterMat = sharedMaterialLibrary.getStandard(
      0x0284c7,
      0.14,
      0.24,
      0x0ea5e9,
      0.25
    );
    const copperMat = sharedMaterialLibrary.getStandard(0xb45309, 0.32, 0.72);
    const insulatorMat = sharedMaterialLibrary.getStandard(0xf8fafc, 0.25, 0.35);

    // Bể lắng lọc nước sạch
    const basinWall = new THREE.Mesh(
      h.getCachedGeometry('util_basin_wall', () =>
        new THREE.CylinderGeometry(0.92 * s, 0.98 * s, 0.46 * s, 18)
      ),
      concreteMat
    );
    basinWall.position.set(-0.78 * s, 0.35 * s, -0.58 * s);
    group.add(basinWall);

    const basinWater = new THREE.Mesh(
      h.getCachedGeometry('util_basin_water', () =>
        new THREE.CylinderGeometry(0.78 * s, 0.78 * s, 0.08 * s, 18)
      ),
      waterMat
    );
    basinWater.position.set(-0.78 * s, 0.56 * s, -0.58 * s);
    group.add(basinWater);

    // Tổ hợp máy biến áp + cánh tản nhiệt + sứ cách điện cao áp
    const trafoBody = new THREE.Mesh(
      h.getCachedGeometry('util_trafo_body', () =>
        new THREE.BoxGeometry(1.16 * s, 0.84 * s, 1.04 * s)
      ),
      sharedMaterialLibrary.getStandard(0x334155, 0.44, 0.58)
    );
    trafoBody.position.set(0.92 * s, 0.54 * s, 0.64 * s);
    group.add(trafoBody);

    const finGeo = h.getCachedGeometry('util_trafo_fin', () =>
      new THREE.BoxGeometry(0.06 * s, 0.66 * s, 0.14 * s)
    );
    for (let fi = -2; fi <= 2; fi++) {
      const fin = new THREE.Mesh(finGeo, steelMat);
      fin.position.set((0.92 + fi * 0.2) * s, 0.52 * s, 1.2 * s);
      group.add(fin);
    }

    const insulatorGeo = h.getCachedGeometry('util_insulator', () =>
      new THREE.CylinderGeometry(0.055 * s, 0.08 * s, 0.38 * s, 8)
    );
    for (const ix of [0.64 * s, 0.92 * s, 1.2 * s]) {
      const ins = new THREE.Mesh(insulatorGeo, insulatorMat);
      ins.position.set(ix, 1.15 * s, 0.64 * s);
      group.add(ins);
    }

    // Dàn pin mặt trời nghiêng
    const solarMat = sharedMaterialLibrary.getStandard(0x1d4ed8, 0.2, 0.75);
    const solarPanel = new THREE.Mesh(
      h.getCachedGeometry('util_solar_panel', () =>
        new THREE.BoxGeometry(1.38 * s, 0.06 * s, 0.92 * s)
      ),
      solarMat
    );
    solarPanel.rotation.x = -0.3;
    solarPanel.position.set(-0.78 * s, 0.44 * s, 0.98 * s);
    group.add(solarPanel);

    // Tháp nước cao áp trên chân trụ thép
    const legGeo = h.getCachedGeometry('util_tower_leg', () =>
      new THREE.CylinderGeometry(0.055 * s, 0.08 * s, 1.48 * s, 6)
    );
    for (const lx of [0.66 * s, 1.18 * s]) {
      for (const lz of [-1.08 * s, -0.56 * s]) {
        const leg = new THREE.Mesh(legGeo, steelMat);
        leg.position.set(lx, 0.86 * s, lz);
        group.add(leg);
      }
    }
    const tankDrum = new THREE.Mesh(
      h.getCachedGeometry('util_tank_drum', () =>
        new THREE.CylinderGeometry(0.56 * s, 0.5 * s, 0.74 * s, 14)
      ),
      sharedMaterialLibrary.getStandard(0x0284c7, 0.34, 0.48)
    );
    tankDrum.position.set(0.92 * s, 1.94 * s, -0.82 * s);
    group.add(tankDrum);

    const tankCap = new THREE.Mesh(
      h.getCachedGeometry('util_tank_cap', () =>
        new THREE.ConeGeometry(0.58 * s, 0.3 * s, 14)
      ),
      concreteMat
    );
    tankCap.position.set(0.92 * s, 2.46 * s, -0.82 * s);
    group.add(tankCap);

    if (tile.isUpgraded) {
      // Nâng cấp Lv.2: Tháp điện cao thế giàn thép + cuộn đồng công suất lớn
      const pylonMast = new THREE.Mesh(
        h.getCachedGeometry('util_pylon_mast', () =>
          new THREE.CylinderGeometry(0.1 * s, 0.28 * s, 2.2 * s, 4)
        ),
        steelMat
      );
      pylonMast.position.set(-0.78 * s, 1.22 * s, 0.98 * s);
      pylonMast.userData.isRoofAccessory = true;
      group.add(pylonMast);

      const crossArm = new THREE.Mesh(
        h.getCachedGeometry('util_pylon_arm', () =>
          new THREE.BoxGeometry(1.18 * s, 0.08 * s, 0.1 * s)
        ),
        steelMat
      );
      crossArm.position.set(-0.78 * s, 2.02 * s, 0.98 * s);
      crossArm.userData.isRoofAccessory = true;
      group.add(crossArm);

      const copperCoil = new THREE.Mesh(
        h.getCachedGeometry('util_copper_coil', () =>
          new THREE.CylinderGeometry(0.16 * s, 0.16 * s, 0.32 * s, 10)
        ),
        copperMat
      );
      copperCoil.position.set(0.24 * s, 0.28 * s, 0.64 * s);
      group.add(copperCoil);
    }

    return true;
  }

  if (type === 'showbiz_stadium') {
    group.add(h.getContactShadowMesh(2.05 * s));
    addCourtyardBase(
      group,
      'stadium_plaza',
      3.82 * s,
      3.82 * s,
      0.1 * s,
      'stone_walkway',
      s,
      h,
      maxAnisotropy,
      3
    );

    const bowlMat = sharedMaterialLibrary.getStandard(0x1e293b, 0.52, 0.35);
    const seatingMat = sharedMaterialLibrary.getStandard(0x334155, 0.72, 0.15);
    const pitchMat = sharedMaterialLibrary.getStandard(0x16a34a, 0.78, 0.04);
    const roofRingMat = sharedMaterialLibrary.getStandard(0xdbe2ea, 0.34, 0.65);
    const crownLedMat = sharedMaterialLibrary.getStandard(
      0xf59e0b,
      0.22,
      0.55,
      0xf59e0b,
      0.72
    );

    // Thân khán đài hình chậu giật cấp lõm xuống mặt sân cỏ
    const bowl = new THREE.Mesh(
      h.getCachedGeometry('stadium_bowl_lathe_v3', () => {
        const pts = [
          new THREE.Vector2(1.24 * s, 0.08 * s),
          new THREE.Vector2(1.56 * s, 0.08 * s),
          new THREE.Vector2(1.8 * s, 1.16 * s),
          new THREE.Vector2(1.52 * s, 1.16 * s),
          new THREE.Vector2(1.38 * s, 0.72 * s),
          new THREE.Vector2(1.26 * s, 0.3 * s),
          new THREE.Vector2(1.24 * s, 0.08 * s),
        ];
        return new THREE.LatheGeometry(pts, 24);
      }),
      bowlMat
    );
    group.add(bowl);

    // Bậc khán đài trung gian
    const tierRing = new THREE.Mesh(
      h.getCachedGeometry('stadium_tier_ring', () =>
        new THREE.TorusGeometry(1.4 * s, 0.09 * s, 6, 24)
      ),
      seatingMat
    );
    tierRing.rotation.x = Math.PI / 2;
    tierRing.position.set(0, 0.66 * s, 0);
    group.add(tierRing);

    // Mặt sân cỏ chìm bên trong lòng khán đài + vạch vôi trắng
    const pitch = new THREE.Mesh(
      h.getCachedGeometry('stadium_pitch_v3', () =>
        new THREE.CylinderGeometry(1.26 * s, 1.26 * s, 0.16 * s, 24)
      ),
      pitchMat
    );
    pitch.position.set(0, 0.18 * s, 0);
    group.add(pitch);

    const centerCircle = new THREE.Mesh(
      h.getCachedGeometry('stadium_center_circle', () =>
        new THREE.TorusGeometry(0.32 * s, 0.025 * s, 6, 18)
      ),
      sharedMaterialLibrary.getStandard(0xf8fafc, 0.6, 0.05)
    );
    centerCircle.rotation.x = Math.PI / 2;
    centerCircle.position.set(0, 0.27 * s, 0);
    group.add(centerCircle);

    const canopyRing = new THREE.Mesh(
      h.getCachedGeometry('stadium_canopy_ring_v3', () =>
        new THREE.TorusGeometry(1.62 * s, 0.16 * s, 8, 28)
      ),
      roofRingMat
    );
    canopyRing.rotation.x = Math.PI / 2;
    canopyRing.position.set(0, 1.32 * s, 0);
    group.add(canopyRing);

    const crownLed = new THREE.Mesh(
      h.getCachedGeometry('stadium_crown_led_v3', () =>
        new THREE.TorusGeometry(1.76 * s, 0.055 * s, 8, 28)
      ),
      crownLedMat
    );
    crownLed.rotation.x = Math.PI / 2;
    crownLed.position.set(0, 1.38 * s, 0);
    group.add(crownLed);

    // 4 cột đèn pha sân vận động
    const mastGeo = h.getCachedGeometry('stadium_mast', () =>
      new THREE.CylinderGeometry(0.045 * s, 0.065 * s, 1.72 * s, 6)
    );
    const lampGeo = h.getCachedGeometry('stadium_lamp', () =>
      new THREE.BoxGeometry(0.26 * s, 0.14 * s, 0.12 * s)
    );
    const lampMat = sharedMaterialLibrary.getStandard(
      0xfef9c3,
      0.15,
      0.2,
      0xfef08a,
      0.9
    );
    for (const [mx, mz, rotY] of [
      [-1.42 * s, -1.42 * s, Math.PI / 4],
      [1.42 * s, -1.42 * s, -Math.PI / 4],
      [-1.42 * s, 1.42 * s, (3 * Math.PI) / 4],
      [1.42 * s, 1.42 * s, (-3 * Math.PI) / 4],
    ]) {
      const mast = new THREE.Mesh(mastGeo, roofRingMat);
      mast.position.set(mx, 0.96 * s, mz);
      mast.userData.isRoofAccessory = true;
      group.add(mast);

      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.rotation.y = rotY;
      lamp.position.set(mx, 1.84 * s, mz);
      lamp.userData.isRoofAccessory = true;
      group.add(lamp);
    }

    return true;
  }

  return false;
}
