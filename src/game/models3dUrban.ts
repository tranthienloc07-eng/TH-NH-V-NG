import { facadeKit } from './visArchitecture';
import { signFace } from './visAtlas';
import * as THREE from 'three';
import { TileData } from './types';
import {
  sharedMaterialLibrary,
  VIETNAMESE_URBAN_PALETTE,
} from './visualIdentity';

export interface BuildingBuildHelpers {
  getCachedGeometry: <T extends THREE.BufferGeometry>(
    key: string,
    factory: () => T
  ) => T;
  getContactShadowMesh: (radius: number) => THREE.Mesh;
  getWarmNightWindowMaterial: () => THREE.MeshStandardMaterial;
  getFdiLedMaterial: () => THREE.MeshStandardMaterial;
  getRedTileRoofMat: (maxAnisotropy?: number) => THREE.MeshStandardMaterial;
  getHighriseFacadeMaterial: (
    variant: 'res_high' | 'com_office' | 'com_mall',
    maxAnisotropy?: number
  ) => THREE.MeshStandardMaterial;
  getVietnameseFlagMaterial: (maxAnisotropy?: number) => THREE.MeshStandardMaterial;
  addRoundedCanopyTree: (
    group: THREE.Group,
    tx: number,
    tz: number,
    s: number,
    tScale: number,
    colorVariant?: number,
    baseY?: number
  ) => void;
  addBalconyPlanterStrip: (
    group: THREE.Group,
    x: number,
    y: number,
    z: number,
    width: number,
    s: number,
    flowerHex?: number
  ) => void;
  addPaddleWheelAerator: (
    group: THREE.Group,
    x: number,
    y: number,
    z: number,
    s: number,
    active: boolean
  ) => void;
}

export function addSidewalkVendorStalls(
  group: THREE.Group,
  s: number,
  h: BuildingBuildHelpers
): void {
  const umbrellaColors = [0xe11d48, 0x0284c7, 0xd97706];
  const stoolColors = [0xdc2626, 0x2563eb];
  const poleMat = sharedMaterialLibrary.getStandard(
    VIETNAMESE_URBAN_PALETTE.wroughtIron,
    0.5,
    0.6
  );

  for (let i = 0; i < 3; i++) {
    const vx = (-1.15 + i * 1.15) * s;
    const vz = 1.48 * s;

    const standPole = new THREE.Mesh(
      h.getCachedGeometry('vendor_pole', () =>
        new THREE.CylinderGeometry(0.025 * s, 0.03 * s, 0.56 * s, 6)
      ),
      poleMat
    );
    standPole.position.set(vx, 0.32 * s, vz);
    group.add(standPole);

    const parasol = new THREE.Mesh(
      h.getCachedGeometry('vendor_parasol', () =>
        new THREE.ConeGeometry(0.36 * s, 0.22 * s, 8)
      ),
      sharedMaterialLibrary.getStandard(umbrellaColors[i], 0.65, 0.05)
    );
    parasol.position.set(vx, 0.64 * s, vz);
    group.add(parasol);

    for (let st = 0; st < 2; st++) {
      const stool = new THREE.Mesh(
        h.getCachedGeometry('vendor_stool', () =>
          new THREE.BoxGeometry(0.14 * s, 0.16 * s, 0.14 * s)
        ),
        sharedMaterialLibrary.getStandard(stoolColors[st % 2], 0.52, 0.08)
      );
      stool.position.set(vx + (-0.14 + st * 0.28) * s, 0.11 * s, vz + 0.14 * s);
      group.add(stool);
    }
  }
}

export function buildUrbanResComStructure(
  group: THREE.Group,
  tile: TileData,
  s: number,
  maxAnisotropy: number,
  h: BuildingBuildHelpers
): boolean {
  const type = tile.type;
  if (!type.startsWith('res_') && !type.startsWith('com_')) return false;
  const { variant, trim, fascia } = facadeKit(group,tile,s,h);

  if (type === 'res_low') {
    group.add(h.getContactShadowMesh(1.92 * s));
    const paverMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'courtyard_paver',
      baseColorHex: '#c6bfb2',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const basePlinth = new THREE.Mesh(
      h.getCachedGeometry('res_low_plinth', () =>
        new THREE.BoxGeometry(3.76 * s, 0.08 * s, 3.76 * s)
      ),
      paverMat
    );
    basePlinth.position.set(0, 0.04 * s, 0);
    group.add(basePlinth);

    const redRoofMat = h.getRedTileRoofMat(maxAnisotropy);
    const ironMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.wroughtIron,
      0.45,
      0.7
    );
    const slabMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.concreteLight,
      0.68,
      0.12
    );
    const steelMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.stainlessSteel,
      0.2,
      0.85
    );
    const facadePalettes = [
      { base: '#f4e3b2', shutter: '#14532d', awning: 0x0f766e, flower: 0xf43f5e },
      { base: '#91c5af', shutter: '#895637', awning: 0xa8382b, flower: 0xfacc15 },
      { base: '#e7bc76', shutter: '#0f766e', awning: 0xb8372e, flower: 0xfb7185 },
      { base: '#e3edee', shutter: '#326a83', awning: 0x326a83, flower: 0xf59e0b },
    ];

    const lowerRoofGeo = h.getCachedGeometry('res_low_roof_tier1', () => {
      const g = new THREE.ConeGeometry(0.76 * s, 0.32 * s, 4);
      g.rotateY(Math.PI / 4);
      return g;
    });
    const upperRoofGeo = h.getCachedGeometry('res_low_roof_tier2', () => {
      const g = new THREE.ConeGeometry(0.5 * s, 0.28 * s, 4);
      g.rotateY(Math.PI / 4);
      return g;
    });
    const balSlabGeo = h.getCachedGeometry('res_low_bal_slab', () =>
      new THREE.BoxGeometry(0.74 * s, 0.06 * s, 0.26 * s)
    );
    const railBarGeo = h.getCachedGeometry('res_low_rail_bar', () =>
      new THREE.BoxGeometry(0.74 * s, 0.03 * s, 0.03 * s)
    );
    const railPostGeo = h.getCachedGeometry('res_low_rail_post', () =>
      new THREE.BoxGeometry(0.03 * s, 0.16 * s, 0.03 * s)
    );
    const shutterGeo = h.getCachedGeometry('res_low_shutter', () =>
      new THREE.BoxGeometry(0.11 * s, 0.34 * s, 0.05 * s)
    );
    const awningGeo = h.getCachedGeometry('res_low_awning_v2', () =>
      new THREE.BoxGeometry(0.84 * s, 0.05 * s, 0.34 * s)
    );

    for (let i = 0; i < 4; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const hx = (-0.94 + col * 1.88) * s;
      const hz = (-0.92 + row * 1.84) * s;
      const floors = 3 + ((variant + col + (variant === 4 ? 0 : row)) % 2);
      const hHeight = floors * 0.67 * s;
      const style = (i + variant) % facadePalettes.length;
      const pal = facadePalettes[style];

      const facadeMat = sharedMaterialLibrary.getFacadeMaterial({
        variant: 'tube_house',
        baseColorHex: pal.base,
        shutterColorHex: pal.shutter,
        floors,
        cols: 2,
        seed: style + 1,
        maxAnisotropy,
      });

      const body = new THREE.Mesh(
        h.getCachedGeometry(`res_low_body_${floors}`, () =>
          new THREE.BoxGeometry(0.9 * s, hHeight, 1.36 * s)
        ),
        facadeMat
      );
      body.position.set(hx, 0.08 * s + hHeight * 0.5, hz);
      group.add(body);

      // Mái ngói giật cấp 2 tầng Việt Nam
      const roofTier1 = new THREE.Mesh(lowerRoofGeo, redRoofMat);
      roofTier1.scale.set(1.02, 1, 1.34);
      roofTier1.position.set(hx, 0.08 * s + hHeight + 0.16 * s, hz);
      group.add(roofTier1);

      const atticBlock = new THREE.Mesh(
        h.getCachedGeometry('res_low_attic', () =>
          new THREE.BoxGeometry(0.56 * s, 0.28 * s, 0.72 * s)
        ),
        slabMat
      );
      atticBlock.position.set(hx, 0.08 * s + hHeight + 0.22 * s, hz - 0.1 * s);
      group.add(atticBlock);

      const roofTier2 = new THREE.Mesh(upperRoofGeo, redRoofMat);
      roofTier2.scale.set(1, 1, 1.18);
      roofTier2.position.set(hx, 0.08 * s + hHeight + 0.48 * s, hz - 0.1 * s);
      group.add(roofTier2);
      // Đường gờ vữa và gối đỡ bồn đặt trên mái dốc.
      trim(hx/s, 0.08 + hHeight/s, hz/s, 0.98, 0.072, 1.43, 0xf4e3b2);
      const back = row === 1 ? -1 : 1;
      trim(hx/s+0.22, hHeight/s+0.18, hz/s+back*0.42, 0.26, 0.2, 0.26, 0xf4e3b2, true);

      // Mái hiên tầng trệt phía mặt đường
      const frontSign = row === 1 ? 1 : -1;
      const frontZ = hz + frontSign * 0.69 * s;

      const awning = new THREE.Mesh(
        awningGeo,
        sharedMaterialLibrary.getStandard(pal.awning, 0.5, 0.15)
      );
      awning.rotation.x = frontSign * 0.24;
      awning.position.set(hx, 0.56 * s, hz + frontSign * 0.78 * s);
      group.add(awning);

      // Ban công, lan can sắt, cửa chớp & bồn cây xanh tầng trên
      const balY = 0.08 * s + 2 * 0.67 * s;
      const balSlab = new THREE.Mesh(balSlabGeo, slabMat);
      balSlab.position.set(hx, balY, hz + frontSign * 0.78 * s);
      group.add(balSlab);

      const railTop = new THREE.Mesh(railBarGeo, ironMat);
      railTop.position.set(hx, balY + 0.16 * s, hz + frontSign * 0.89 * s);
      group.add(railTop);

      for (const rx of [-0.3 * s, 0, 0.3 * s]) {
        const post = new THREE.Mesh(railPostGeo, ironMat);
        post.position.set(hx + rx, balY + 0.09 * s, hz + frontSign * 0.89 * s);
        group.add(post);
      }

      // Cửa chớp nổi hai bên cửa sổ ban công
      const shutterMat = sharedMaterialLibrary.getStandard(
        Number.parseInt(pal.shutter.slice(1), 16),
        0.72,
        0.05
      );
      for (const sx of [-0.26 * s, 0.26 * s]) {
        const sh = new THREE.Mesh(shutterGeo, shutterMat);
        sh.position.set(hx + sx, balY + 0.22 * s, frontZ + frontSign * 0.02 * s);
        group.add(sh);
      }

      // Bồn hoa & cây xanh trước ban công
      h.addBalconyPlanterStrip(
        group,
        hx,
        balY + 0.08 * s,
        hz + frontSign * 0.86 * s,
        0.58 * s,
        s,
        pal.flower
      );

      // Bồn nước inox trên sân thượng sau
      const tank = new THREE.Mesh(
        h.getCachedGeometry('res_low_inox_tank', () =>
          new THREE.CylinderGeometry(0.11 * s, 0.11 * s, 0.28 * s, 10)
        ),
        steelMat
      );
      tank.position.set(hx + 0.22 * s, 0.08 * s + hHeight + 0.34 * s, hz - frontSign * 0.42 * s);
      group.add(tank);

      // Cục nóng điều hòa (Outdoor AC unit) gắn mặt tiền lệch tầng
      const acUnit = new THREE.Mesh(
        h.getCachedGeometry('res_low_ac_unit', () =>
          new THREE.BoxGeometry(0.18 * s, 0.13 * s, 0.09 * s)
        ),
        sharedMaterialLibrary.getStandard(0xe2e8f0, 0.48, 0.35)
      );
      acUnit.position.set(hx - 0.24 * s, balY - 0.12 * s, frontZ + frontSign * 0.06 * s);
      group.add(acUnit);

      // Biển chữ trên mái hiên, đọc đúng từ cả hai phía phố.
      const signBox = new THREE.Mesh(
        h.getCachedGeometry('res_low_shop_sign', () =>
          new THREE.BoxGeometry(0.46 * s, 0.12 * s, 0.05 * s)
        ),
        sharedMaterialLibrary.getStandard(
          i % 2 === 0 ? 0xfef3c7 : 0xe0f2fe,
          0.32,
          0.12,
          0xffcf6e,
          0.35
        )
      );
      signBox.position.set(hx, 0.68 * s, frontZ + frontSign * 0.04 * s);
      group.add(signBox);
      const shopName = signFace((variant+i)%6,0.44*s,0.109*s);
      shopName.rotation.y = frontSign < 0 ? Math.PI : 0;
      shopName.position.set(hx,0.68*s,frontZ+frontSign*0.069*s);
      group.add(shopName);
      // Lam đứng che nắng tầng trên, số nhịp thay đổi theo mặt tiền.
      if (floors === 4) {
        for (let k = -1; k <= 1; k++) {
          trim(hx/s+0.25*k,2.42,frontZ/s+frontSign*0.04,0.045,0.56,0.12,0xf4e3b2,true);
        }
      }
    }
    return true;
  }

  if (type === 'res_mid') {
    group.add(h.getContactShadowMesh(1.96 * s));
    const courtyardMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'courtyard_paver',
      baseColorHex: '#bfb8aa',
      repeatX: 3,
      repeatY: 3,
      maxAnisotropy,
    });
    const concreteMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'cast_concrete',
      baseColorHex: '#dce2ea',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const steelMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.stainlessSteel,
      0.22,
      0.86
    );
    const acMat = sharedMaterialLibrary.getStandard(0xcbd5e1, 0.55, 0.25);
    const acGrillMat = sharedMaterialLibrary.getStandard(0x1e293b, 0.7, 0.4);
    const railMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.wroughtIron,
      0.45,
      0.65
    );
    const warmGlassMat = h.getWarmNightWindowMaterial();
    const roofCapMat = sharedMaterialLibrary.getRoofTileMaterial({
      variant: 'slate_tile',
      baseColorHex: '#334155',
      ridgeColorHex: '#1e293b',
      maxAnisotropy,
    });

    const courtyard = new THREE.Mesh(
      h.getCachedGeometry('res_mid_courtyard', () =>
        new THREE.BoxGeometry(3.78 * s, 0.08 * s, 3.78 * s)
      ),
      courtyardMat
    );
    courtyard.position.set(0, 0.04 * s, 0);
    group.add(courtyard);

    const isUShape = variant % 2 === 0;
    const floors = 5 + (variant >= 2 ? 1 : 0);
    const bodyH = floors * 0.59 * s;

    const aptFacadeMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'mini_apt',
      baseColorHex: isUShape ? '#f4efe2' : '#e8eef5',
      shutterColorHex: '#0f766e',
      floors,
      cols: 4,
      seed: 11 + variant,
      maxAnisotropy,
    });

    // Khối chính phía sau
    const rearSpine = new THREE.Mesh(
      h.getCachedGeometry(`res_mid_rear_${floors}`, () =>
        new THREE.BoxGeometry(3.38 * s, bodyH, 1.18 * s)
      ),
      aptFacadeMat
    );
    rearSpine.position.set(0, 0.08 * s + bodyH * 0.5, -1.04 * s);
    group.add(rearSpine);

    // Hai cánh chữ U hoặc chữ L tạo lõi thông gió giữa khối nhà
    const wingW = 1.04 * s;
    const wingD = isUShape ? 1.85 * s : 1.98 * s;
    const leftWing = new THREE.Mesh(
      h.getCachedGeometry(`res_mid_wing_${floors}_${isUShape ? 'u' : 'l'}`, () =>
        new THREE.BoxGeometry(wingW, bodyH, wingD)
      ),
      aptFacadeMat
    );
    leftWing.position.set(-1.17 * s, 0.08 * s + bodyH * 0.5, 0.34 * s);
    group.add(leftWing);

    if (isUShape) {
      const rightWing = new THREE.Mesh(
        h.getCachedGeometry(`res_mid_wing_${floors}_u`, () =>
          new THREE.BoxGeometry(wingW, bodyH, wingD)
        ),
        aptFacadeMat
      );
      rightWing.position.set(1.17 * s, 0.08 * s + bodyH * 0.5, 0.34 * s);
      group.add(rightWing);
    } else {
      // Sảnh để xe có mái che ở khoảng sân chữ L
      const bikeCanopy = new THREE.Mesh(
        h.getCachedGeometry('res_mid_bike_canopy', () =>
          new THREE.BoxGeometry(1.55 * s, 0.06 * s, 1.3 * s)
        ),
        sharedMaterialLibrary.getStandard(0x0f766e, 0.45, 0.25)
      );
      bikeCanopy.position.set(0.8 * s, 0.62 * s, 0.68 * s);
      group.add(bikeCanopy);
    }

    // Hành lang thông gió lộ thiên nối các tầng + Lô gia ban công có chậu cây
    const corridorSpan = isUShape ? 1.3 * s : 1.1 * s;
    const corridorX = isUShape ? 0 : -0.1 * s;
    for (let fl = 1; fl < floors; fl++) {
      const fy = 0.08 * s + (bodyH * fl) / floors;
      const corridorSlab = new THREE.Mesh(
        h.getCachedGeometry(`res_mid_corridor_${isUShape ? 'u' : 'l'}`, () =>
          new THREE.BoxGeometry(corridorSpan, 0.07 * s, 0.44 * s)
        ),
        concreteMat
      );
      corridorSlab.position.set(corridorX, fy, -0.22 * s);
      group.add(corridorSlab);

      const corridorRail = new THREE.Mesh(
        h.getCachedGeometry(`res_mid_corr_rail_${isUShape ? 'u' : 'l'}`, () =>
          new THREE.BoxGeometry(corridorSpan, 0.14 * s, 0.04 * s)
        ),
        railMat
      );
      corridorRail.position.set(corridorX, fy + 0.11 * s, 0);
      group.add(corridorRail);

      // Lô gia ban công mặt trước có chậu cây xanh
      h.addBalconyPlanterStrip(
        group,
        -1.17 * s,
        fy + 0.05 * s,
        1.32 * s,
        0.72 * s,
        s,
        fl % 2 === 0 ? 0xf59e0b : 0xf43f5e
      );
      if (isUShape) {
        h.addBalconyPlanterStrip(
          group,
          1.17 * s,
          fy + 0.05 * s,
          1.32 * s,
          0.72 * s,
          s,
          0xfacc15
        );
      }
    }

    // Mái hiên cửa vào tầng trệt sáng đèn
    const lobbyGlass = new THREE.Mesh(
      h.getCachedGeometry('res_mid_lobby_glass', () =>
        new THREE.BoxGeometry(0.95 * s, 0.42 * s, 0.08 * s)
      ),
      warmGlassMat
    );
    lobbyGlass.position.set(isUShape ? 0 : -1.17 * s, 0.34 * s, isUShape ? -0.44 * s : 1.35 * s);
    group.add(lobbyGlass);

    // Sân thượng: Tum cầu thang + Bồn nước inox trụ tròn + Cụm cục nóng điều hòa
    const roofY = 0.08 * s + bodyH;
    for (const z of [-1.61,-0.47]) trim(0,roofY/s+0.065,z,3.38,0.13,0.06);
    for (const x of isUShape ? [-1.17,1.17] : [-1.17]) {
      trim(x,roofY/s+0.035,0.34,1.12,0.07,wingD/s+0.09);
      const side = x < 0 ? -1 : 1;
      trim(x+side*0.47,0.08+bodyH/s/2,0.34+wingD/s/2,0.1,bodyH/s,0.14);
    }
    const stairPenthouse = new THREE.Mesh(
      h.getCachedGeometry('res_mid_tum_thang', () =>
        new THREE.BoxGeometry(0.96 * s, 0.46 * s, 0.86 * s)
      ),
      concreteMat
    );
    stairPenthouse.position.set(-0.65 * s, roofY + 0.23 * s, -1.04 * s);
    group.add(stairPenthouse);

    const tumCap = new THREE.Mesh(
      h.getCachedGeometry('res_mid_tum_cap', () =>
        new THREE.BoxGeometry(1.06 * s, 0.08 * s, 0.96 * s)
      ),
      roofCapMat
    );
    tumCap.position.set(-0.65 * s, roofY + 0.48 * s, -1.04 * s);
    group.add(tumCap);

    // 2 Bồn nước Inox nằm ngang trên khung thép
    const inoxTankGeo = h.getCachedGeometry('res_mid_inox_horiz', () => {
      const g = new THREE.CylinderGeometry(0.16 * s, 0.16 * s, 0.56 * s, 12);
      g.rotateZ(Math.PI / 2);
      return g;
    });
    for (let t = 0; t < 2; t++) {
      const tank = new THREE.Mesh(inoxTankGeo, steelMat);
      tank.position.set((0.45 + t * 0.72) * s, roofY + 0.26 * s, -1.04 * s);
      group.add(tank);

      const cradle = new THREE.Mesh(
        h.getCachedGeometry('res_mid_tank_cradle', () =>
          new THREE.BoxGeometry(0.46 * s, 0.12 * s, 0.24 * s)
        ),
        railMat
      );
      cradle.position.set((0.45 + t * 0.72) * s, roofY + 0.06 * s, -1.04 * s);
      group.add(cradle);
    }

    // Cụm cục nóng điều hòa (Outdoor AC Condensers) trên mái & hông nhà
    const acBoxGeo = h.getCachedGeometry('res_mid_ac_unit', () =>
      new THREE.BoxGeometry(0.24 * s, 0.18 * s, 0.16 * s)
    );
    const acFanGeo = h.getCachedGeometry('res_mid_ac_fan', () =>
      new THREE.BoxGeometry(0.14 * s, 0.12 * s, 0.03 * s)
    );
    for (let a = 0; a < 3; a++) {
      const ax = -1.17 * s;
      const az = (-0.1 + a * 0.46) * s;
      const ac = new THREE.Mesh(acBoxGeo, acMat);
      ac.position.set(ax, roofY + 0.09 * s, az);
      group.add(ac);

      const fan = new THREE.Mesh(acFanGeo, acGrillMat);
      fan.position.set(ax, roofY + 0.09 * s, az + 0.08 * s);
      group.add(fan);
    }

    if (isUShape) {
      h.addRoundedCanopyTree(group, 0, 0.72 * s, s, 0.72, tile.x + tile.z, 0.08 * s);
    }
    return true;
  }

  if (type === 'com_street') {
    group.add(h.getContactShadowMesh(1.92 * s));
    const paverMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'courtyard_paver',
      baseColorHex: '#cfc7b9',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const plinth = new THREE.Mesh(
      h.getCachedGeometry('com_street_plinth', () =>
        new THREE.BoxGeometry(3.76 * s, 0.08 * s, 3.76 * s)
      ),
      paverMat
    );
    plinth.position.set(0, 0.04 * s, 0);
    group.add(plinth);

    const redRoofMat = h.getRedTileRoofMat(maxAnisotropy);
    const warmWinMat = h.getWarmNightWindowMaterial();
    const concreteMat = sharedMaterialLibrary.getStandard(0xe2e8f0, 0.65, 0.12);
    const shopPalettes = [
      { base: '#f4e3b2', awning: 0xdc2626, sign: 0xf59e0b },
      { base: '#bfe3d0', awning: 0x0f766e, sign: 0x38bdf8 },
      { base: '#f7d6c3', awning: 0x1d4ed8, sign: 0xfacc15 },
    ];

    for (let i = 0; i < 3; i++) {
      const hx = (-1.14 + i * 1.14) * s;
      const step = (i + variant) % 2;
      const hHeight = (2.1 + step * 0.28) * s;
      const style = (i + variant) % shopPalettes.length;
      const pal = shopPalettes[style];

      const body = new THREE.Mesh(
        h.getCachedGeometry(`com_street_body_${step}`, () =>
          new THREE.BoxGeometry(0.98 * s, hHeight, 1.72 * s)
        ),
        sharedMaterialLibrary.getFacadeMaterial({
          variant: 'shophouse',
          baseColorHex: pal.base,
          shutterColorHex: '#0f766e',
          floors: 3,
          cols: 2,
          seed: style + 5,
          maxAnisotropy,
        })
      );
      body.position.set(hx, 0.08 * s + hHeight * 0.5, -0.25 * s);
      group.add(body);

      const roof = new THREE.Mesh(
        h.getCachedGeometry('com_street_roof', () => {
          const g = new THREE.ConeGeometry(0.78 * s, 0.44 * s, 4);
          g.rotateY(Math.PI / 4);
          return g;
        }),
        redRoofMat
      );
      roof.scale.set(1, 1, 1.68);
      roof.position.set(hx, 0.08 * s + hHeight + 0.22 * s, -0.25 * s);
      group.add(roof);

      // Cửa kính cửa hàng tầng trệt + biển hiệu phát sáng
      const shopWin = new THREE.Mesh(
        h.getCachedGeometry('com_street_shopfront', () =>
          new THREE.BoxGeometry(0.76 * s, 0.52 * s, 0.06 * s)
        ),
        warmWinMat
      );
      shopWin.position.set(hx, 0.36 * s, 0.63 * s);
      group.add(shopWin);
      for (const side of [-1,1]) trim(hx/s+side*0.42,0.38,0.64,0.075,0.6,0.11);
      trim(hx/s,0.08+hHeight/s,0.64,1.04,0.095,0.13);

      const signboard = new THREE.Mesh(
        h.getCachedGeometry('com_street_signboard', () =>
          new THREE.BoxGeometry(0.86 * s, 0.2 * s, 0.08 * s)
        ),
        sharedMaterialLibrary.getStandard(pal.sign, 0.28, 0.25, pal.sign, 0.55)
      );
      signboard.position.set(hx, 0.92 * s, 0.64 * s);
      group.add(signboard);
      const lettering = signFace((variant + i) % 6,0.83*s,0.19*s);
      lettering.position.set(hx,0.92*s,0.685*s);
      group.add(lettering);

      const awning = new THREE.Mesh(
        h.getCachedGeometry('com_street_awning', () =>
          new THREE.BoxGeometry(0.96 * s, 0.07 * s, 0.44 * s)
        ),
        sharedMaterialLibrary.getStandard(pal.awning, 0.45, 0.15)
      );
      awning.rotation.x = 0.22;
      awning.position.set(hx, 0.74 * s, 0.78 * s);
      group.add(awning);

      // Ban công + chậu cây tầng 2
      const bal = new THREE.Mesh(
        h.getCachedGeometry('com_street_balcony', () =>
          new THREE.BoxGeometry(0.82 * s, 0.07 * s, 0.28 * s)
        ),
        concreteMat
      );
      bal.position.set(hx, 1.38 * s, 0.7 * s);
      group.add(bal);
      h.addBalconyPlanterStrip(group, hx, 1.46 * s, 0.77 * s, 0.62 * s, s, 0xf43f5e);
    }

    if (tile.sidewalkVendors) {
      addSidewalkVendorStalls(group, s, h);
    }
    return true;
  }

  if (type === 'res_high') {
    group.add(h.getContactShadowMesh(2.05 * s));
    const plazaMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'stone_walkway',
      baseColorHex: '#cbd5e1',
      repeatX: 3,
      repeatY: 3,
      maxAnisotropy,
    });
    const concreteMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'cast_concrete',
      baseColorHex: '#e2e8f0',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const emeraldGlassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'emerald_teal',
      repeatX: 1,
      repeatY: 2,
      maxAnisotropy,
    });
    const warmWinMat = h.getWarmNightWindowMaterial();
    const brassMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.brassGold,
      0.26,
      0.72
    );

    // 1. Sân nền đá granite & Khối đế thương mại 2 tầng
    const plaza = new THREE.Mesh(
      h.getCachedGeometry('res_high_plaza', () =>
        new THREE.BoxGeometry(3.78 * s, 0.08 * s, 3.78 * s)
      ),
      plazaMat
    );
    plaza.position.set(0, 0.04 * s, 0);
    group.add(plaza);

    const podium = new THREE.Mesh(
      h.getCachedGeometry('res_high_podium_v2', () =>
        new THREE.BoxGeometry(3.48 * s, 0.88 * s, 3.05 * s)
      ),
      concreteMat
    );
    podium.position.set(0, 0.52 * s, -0.15 * s);
    group.add(podium);

    const podiumRetailGlass = new THREE.Mesh(
      h.getCachedGeometry('res_high_podium_glass_v2', () =>
        new THREE.BoxGeometry(3.52 * s, 0.48 * s, 2.75 * s)
      ),
      warmWinMat
    );
    podiumRetailGlass.position.set(0, 0.48 * s, -0.15 * s);
    group.add(podiumRetailGlass);

    // Mái vòm sảnh đón sang trọng phía trước
    const lobbyCanopy = new THREE.Mesh(
      h.getCachedGeometry('res_high_lobby_canopy', () => {
        const g = new THREE.CylinderGeometry(
          0.62 * s,
          0.62 * s,
          1.45 * s,
          14,
          1,
          false,
          0,
          Math.PI
        );
        g.rotateZ(Math.PI / 2);
        g.rotateY(Math.PI / 2);
        return g;
      }),
      emeraldGlassMat
    );
    lobbyCanopy.scale.set(1, 0.45, 0.72);
    lobbyCanopy.position.set(-0.65 * s, 0.68 * s, 1.26 * s);
    group.add(lobbyCanopy);

    const canopyFrame = new THREE.Mesh(
      h.getCachedGeometry('res_high_canopy_trim', () =>
        new THREE.BoxGeometry(1.48 * s, 0.06 * s, 0.56 * s)
      ),
      brassMat
    );
    canopyFrame.position.set(-0.65 * s, 0.66 * s, 1.26 * s);
    group.add(canopyFrame);

    // Hồ cảnh quan nội khu với bờ đá & tiểu cảnh nước xanh
    const poolRim = new THREE.Mesh(
      h.getCachedGeometry('res_high_pool_rim', () =>
        new THREE.BoxGeometry(1.42 * s, 0.14 * s, 0.82 * s)
      ),
      plazaMat
    );
    poolRim.position.set(0.88 * s, 0.15 * s, 1.38 * s);
    group.add(poolRim);

    const poolWater = new THREE.Mesh(
      h.getCachedGeometry('res_high_pool_water', () =>
        new THREE.BoxGeometry(1.24 * s, 0.15 * s, 0.64 * s)
      ),
      sharedMaterialLibrary.getStandard(0x0ea5e9, 0.12, 0.78)
    );
    poolWater.position.set(0.88 * s, 0.16 * s, 1.38 * s);
    group.add(poolWater);

    // 2. Tháp đôi giật cấp kính phản quang xanh ngọc + Vườn treo tầng trung
    const towers = [
      { tx: -0.84 * s, tz: -0.35 * s, lowH: 2.0 * s, upH: 2.35 * s, w: 1.32 * s, d: 1.42 * s },
      { tx: 0.84 * s, tz: 0.15 * s, lowH: 1.65 * s, upH: 1.95 * s, w: 1.24 * s, d: 1.36 * s },
    ];
    for (let t = 0; t < towers.length; t++) {
      const tw = towers[t];
      // Vary only the setback upper shaft. Keep the common podium level.
      const rise = (variant + t * 2) % 3;
      tw.upH += (rise - 1) * 0.38 * s;
      const baseTop = 0.96 * s;

      // Đoạn tháp dưới
      const lowerShaft = new THREE.Mesh(
        h.getCachedGeometry(`res_high_shaft_lo_${t}`, () =>
          new THREE.BoxGeometry(tw.w, tw.lowH, tw.d)
        ),
        emeraldGlassMat
      );
      lowerShaft.position.set(tw.tx, baseTop + tw.lowH * 0.5, tw.tz);
      group.add(lowerShaft);

      // Gân bê tông đứng tạo chiều sâu mặt đứng
      const fin = new THREE.Mesh(
        h.getCachedGeometry(`res_high_fin_${t}_${rise}`, () =>
          new THREE.BoxGeometry(0.18 * s, tw.lowH + tw.upH, tw.d + 0.08 * s)
        ),
        concreteMat
      );
      fin.position.set(tw.tx + (t === 0 ? -0.45 : 0.45) * s, baseTop + (tw.lowH + tw.upH) * 0.5, tw.tz);
      group.add(fin);

      // Sân vườn treo tầng trung (Sky Garden Setback Terrace)
      const gardenY = baseTop + tw.lowH;
      const skySlab = new THREE.Mesh(
        h.getCachedGeometry(`res_high_skygarden_slab_${t}`, () =>
          new THREE.BoxGeometry(tw.w + 0.16 * s, 0.1 * s, tw.d + 0.16 * s)
        ),
        concreteMat
      );
      skySlab.position.set(tw.tx, gardenY + 0.05 * s, tw.tz);
      group.add(skySlab);

      h.addBalconyPlanterStrip(
        group,
        tw.tx,
        gardenY + 0.14 * s,
        tw.tz + tw.d * 0.48,
        tw.w * 0.85,
        s,
        0xfacc15
      );
      h.addBalconyPlanterStrip(
        group,
        tw.tx,
        gardenY + 0.14 * s,
        tw.tz - tw.d * 0.48,
        tw.w * 0.85,
        s
      );

      // Đoạn tháp trên giật cấp
      const upperShaft = new THREE.Mesh(
        h.getCachedGeometry(`res_high_shaft_hi_${t}_${rise}`, () =>
          new THREE.BoxGeometry(tw.w * 0.84, tw.upH, tw.d * 0.86)
        ),
        emeraldGlassMat
      );
      upperShaft.position.set(tw.tx, gardenY + 0.1 * s + tw.upH * 0.5, tw.tz);
      group.add(upperShaft);

      // Lam đứng chắn nắng (Vertical architectural sun louvers)
      const louverGeo = h.getCachedGeometry(`res_high_louver_${t}`, () =>
        new THREE.BoxGeometry(0.045 * s, tw.lowH * 0.92, 0.09 * s)
      );
      for (const lx of [-0.32, 0, 0.32]) {
        const louver = new THREE.Mesh(louverGeo, concreteMat);
        louver.position.set(
          tw.tx + lx * tw.w,
          baseTop + tw.lowH * 0.5,
          tw.tz + tw.d * 0.51
        );
        group.add(louver);
      }

      // Mái vương miện vàng đồng
      const crownY = gardenY + 0.1 * s + tw.upH;
      const crown = new THREE.Mesh(
        h.getCachedGeometry(`res_high_crown_${t}`, () =>
          new THREE.BoxGeometry(tw.w * 0.9, 0.2 * s, tw.d * 0.9)
        ),
        brassMat
      );
      crown.position.set(tw.tx, crownY + 0.1 * s, tw.tz);
      group.add(crown);
      for (const side of [-1,1]) {
        trim((tw.tx + side*tw.w*0.36)/s, (crownY-tw.upH/2)/s,
          (tw.tz+tw.d*0.43)/s,0.055,tw.upH/s,0.11);
      }
      const deck = trim(tw.tx/s,crownY/s+0.2,tw.tz/s,tw.w/s*0.93,0.062,tw.d/s*0.93);
      deck.userData.roofDeck = t === 0;
    }

    // Sảnh khối đế thương mại kính cong (Curved Glass Atrium Lobby)
    const curvedLobby = new THREE.Mesh(
      h.getCachedGeometry('res_high_curved_lobby', () =>
        new THREE.CylinderGeometry(0.58 * s, 0.58 * s, 0.62 * s, 14, 1, false, -Math.PI * 0.5, Math.PI)
      ),
      emeraldGlassMat
    );
    curvedLobby.position.set(0, 0.39 * s, 1.18 * s);
    group.add(curvedLobby);

    // Vạch bãi đỗ xe chân tháp
    const bayMat = sharedMaterialLibrary.getStandard(0x475569, 0.82, 0.08);
    const bayPad = new THREE.Mesh(
      h.getCachedGeometry('res_high_parking_pad', () =>
        new THREE.BoxGeometry(0.92 * s, 0.03 * s, 0.52 * s)
      ),
      bayMat
    );
    bayPad.position.set(1.16 * s, 0.095 * s, 1.38 * s);
    group.add(bayPad);

    h.addRoundedCanopyTree(group, -1.42 * s, 1.32 * s, s, 0.62, 2, 0.08 * s);
    return true;
  }

  if (type === 'com_market') {
    group.add(h.getContactShadowMesh(2.0 * s));
    const paverMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'courtyard_paver',
      baseColorHex: '#c7b8a1',
      repeatX: 2,
      repeatY: 2,
      maxAnisotropy,
    });
    const redRoofMat = h.getRedTileRoofMat(maxAnisotropy);
    const warmWinMat = h.getWarmNightWindowMaterial();
    const colonialWallMat = sharedMaterialLibrary.getFacadeMaterial({
      variant: 'civic_colonial',
      baseColorHex: '#f4e3b2',
      shutterColorHex: '#7c2d12',
      floors: 2,
      cols: 5,
      seed: 21,
      maxAnisotropy,
    });

    const apron = new THREE.Mesh(
      h.getCachedGeometry('com_market_apron', () =>
        new THREE.BoxGeometry(3.72 * s, 0.08 * s, 3.72 * s)
      ),
      paverMat
    );
    apron.position.set(0, 0.04 * s, 0);
    group.add(apron);

    const hall = new THREE.Mesh(
      h.getCachedGeometry('com_market_hall_v2', () =>
        new THREE.BoxGeometry(3.05 * s, 1.25 * s, 2.55 * s)
      ),
      colonialWallMat
    );
    hall.position.set(0, 0.705 * s, -0.08 * s);
    group.add(hall);

    const lowerRoof = new THREE.Mesh(
      h.getCachedGeometry('com_market_roof1', () => {
        const g = new THREE.ConeGeometry(2.34 * s, 0.62 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      redRoofMat
    );
    lowerRoof.scale.set(1.06, 1, 0.9);
    lowerRoof.position.set(0, 1.62 * s, -0.08 * s);
    group.add(lowerRoof);

    // Cổ lầu thông gió (Clerestory) + mái ngói tầng 2 kiểu chợ Bến Thành / chợ truyền thống
    const clerestory = new THREE.Mesh(
      h.getCachedGeometry('com_market_clerestory', () =>
        new THREE.BoxGeometry(1.75 * s, 0.34 * s, 1.35 * s)
      ),
      warmWinMat
    );
    clerestory.position.set(0, 1.92 * s, -0.08 * s);
    group.add(clerestory);

    const upperRoof = new THREE.Mesh(
      h.getCachedGeometry('com_market_roof2', () => {
        const g = new THREE.ConeGeometry(1.38 * s, 0.56 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      redRoofMat
    );
    upperRoof.scale.set(1.05, 1, 0.88);
    upperRoof.position.set(0, 2.34 * s, -0.08 * s);
    group.add(upperRoof);

    // Tháp đồng hồ trung tâm mặt tiền chợ
    const clockTower = new THREE.Mesh(
      h.getCachedGeometry('com_market_tower_v2', () =>
        new THREE.BoxGeometry(0.84 * s, 1.65 * s, 0.76 * s)
      ),
      colonialWallMat
    );
    clockTower.position.set(0, 1.72 * s, 0.98 * s);
    group.add(clockTower);

    const clockDial = new THREE.Mesh(
      h.getCachedGeometry('com_market_clock_dial', () =>
        new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 0.82 * s, 14)
      ),
      warmWinMat
    );
    clockDial.rotation.x = Math.PI / 2;
    clockDial.position.set(0, 2.18 * s, 0.98 * s);
    group.add(clockDial);
    fascia(6,0,1.63,1.36,0.66,0.19);
    trim(0,2.26,1.4,0.026,0.18,0.025,0x895637,true);
    trim(0.05,2.15,1.4,0.13,0.03,0.025,0x895637,true).rotation.z = -Math.PI/6;
    for (const side of [-1,1]) {
      trim(side,1.01,1.28,1.06,0.07,0.34).rotation.x = 0.19;
      for (let k=-1; k<=1; k++) trim(side+k*0.35,0.54,1.21,0.06,0.92,0.1,0xf4e3b2);
    }

    const towerRoof = new THREE.Mesh(
      h.getCachedGeometry('com_market_tower_roof_v2', () => {
        const g = new THREE.ConeGeometry(0.68 * s, 0.56 * s, 4);
        g.rotateY(Math.PI / 4);
        return g;
      }),
      redRoofMat
    );
    towerRoof.position.set(0, 2.82 * s, 0.98 * s);
    group.add(towerRoof);

    addSidewalkVendorStalls(group, s, h);
    return true;
  }

  if (type === 'com_mall') {
    group.add(h.getContactShadowMesh(2.05 * s));
    const graniteMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'stone_walkway',
      baseColorHex: '#cbd5e1',
      repeatX: 3,
      repeatY: 3,
      maxAnisotropy,
    });
    const mallGlassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'mall_atrium',
      repeatX: 2,
      repeatY: 1,
      maxAnisotropy,
    });
    const concreteMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'cast_concrete',
      baseColorHex: '#e2e8f0',
      maxAnisotropy,
    });

    const plaza = new THREE.Mesh(
      h.getCachedGeometry('com_mall_plaza', () =>
        new THREE.BoxGeometry(3.78 * s, 0.08 * s, 3.78 * s)
      ),
      graniteMat
    );
    plaza.position.set(0, 0.04 * s, 0);
    group.add(plaza);

    const lowerBlock = new THREE.Mesh(
      h.getCachedGeometry('com_mall_base_v2', () =>
        new THREE.BoxGeometry(3.42 * s, 1.35 * s, 3.05 * s)
      ),
      mallGlassMat
    );
    lowerBlock.position.set(0, 0.755 * s, -0.08 * s);
    group.add(lowerBlock);

    const upperStep = new THREE.Mesh(
      h.getCachedGeometry('com_mall_upper_step', () =>
        new THREE.BoxGeometry(2.85 * s, 0.85 * s, 2.45 * s)
      ),
      concreteMat
    );
    upperStep.position.set(0, 1.85 * s, -0.15 * s);
    group.add(upperStep);

    const atriumDome = new THREE.Mesh(
      h.getCachedGeometry('com_mall_atrium_dome', () =>
        new THREE.SphereGeometry(
          1.08 * s,
          20,
          12,
          0,
          Math.PI * 2,
          0,
          Math.PI / 2
        )
      ),
      sharedMaterialLibrary.getStandard(0x14b8a6, 0.14, 0.75, 0x0d9488, 0.3)
    );
    atriumDome.position.set(0, 2.28 * s, -0.15 * s);
    group.add(atriumDome);

    const neonSign = new THREE.Mesh(
      h.getCachedGeometry('com_mall_neon', () =>
        new THREE.BoxGeometry(2.35 * s, 0.3 * s, 0.12 * s)
      ),
      sharedMaterialLibrary.getStandard(0xf43f5e, 0.22, 0.3, 0xf43f5e, 0.9)
    );
    neonSign.position.set(0, 1.56 * s, 1.48 * s);
    group.add(neonSign);
    const marketName = signFace(7,1.44*s,0.27*s);
    marketName.position.set(0,1.56*s,1.546*s);
    group.add(marketName);
    trim(0,1.12,1.6,2.92,0.088,0.48);
    for (const x of [-1.34,-1.2,1.2,1.34]) trim(x,0.6,1.53,0.065,1.04,0.18);

    h.addBalconyPlanterStrip(group, 0, 1.48 * s, 1.32 * s, 2.1 * s, s, 0xfacc15);
    return true;
  }

  if (type === 'com_office') {
    group.add(h.getContactShadowMesh(2.1 * s));
    const plazaMat = sharedMaterialLibrary.getConcreteMaterial({
      variant: 'stone_walkway',
      baseColorHex: '#94a3b8',
      repeatX: 3,
      repeatY: 3,
      maxAnisotropy,
    });
    const officeGlassMat = sharedMaterialLibrary.getGlassCurtainMaterial({
      variant: 'sky_azure',
      repeatX: 1,
      repeatY: 2,
      maxAnisotropy,
    });
    const podiumMat = sharedMaterialLibrary.getStandard(0x1e293b, 0.35, 0.6);
    const goldMat = sharedMaterialLibrary.getStandard(
      VIETNAMESE_URBAN_PALETTE.brassGold,
      0.24,
      0.78
    );

    const plaza = new THREE.Mesh(
      h.getCachedGeometry('com_office_plaza', () =>
        new THREE.BoxGeometry(3.78 * s, 0.08 * s, 3.78 * s)
      ),
      plazaMat
    );
    plaza.position.set(0, 0.04 * s, 0);
    group.add(plaza);

    const podium = new THREE.Mesh(
      h.getCachedGeometry('com_office_podium_v2', () =>
        new THREE.BoxGeometry(3.32 * s, 1.05 * s, 3.05 * s)
      ),
      podiumMat
    );
    podium.position.set(0, 0.605 * s, 0);
    group.add(podium);

    const towerTier1 = new THREE.Mesh(
      h.getCachedGeometry('com_office_tier1', () =>
        new THREE.BoxGeometry(2.18 * s, 3.1 * s, 2.18 * s)
      ),
      officeGlassMat
    );
    towerTier1.position.set(0, 1.13 * s + 1.55 * s, 0);
    group.add(towerTier1);
    const blades = 3 + variant;
    for (let k=0; k<blades; k++) {
      const x = 1.86*(k/(blades-1)-0.5);
      trim(x,2.68,1.11,0.05,3.06,0.16).rotation.y = -0.32;
    }

    const skyTerrace = new THREE.Mesh(
      h.getCachedGeometry('com_office_terrace', () =>
        new THREE.BoxGeometry(2.3 * s, 0.12 * s, 2.3 * s)
      ),
      podiumMat
    );
    skyTerrace.position.set(0, 4.28 * s, 0);
    group.add(skyTerrace);
    h.addBalconyPlanterStrip(group, 0, 4.38 * s, 1.06 * s, 1.65 * s, s);

    const towerTier2 = new THREE.Mesh(
      h.getCachedGeometry('com_office_tier2', () =>
        new THREE.BoxGeometry(1.66 * s, 2.25 * s, 1.66 * s)
      ),
      officeGlassMat
    );
    towerTier2.position.set(0, 4.34 * s + 1.125 * s, 0);
    group.add(towerTier2);

    const goldFin = new THREE.Mesh(
      h.getCachedGeometry('com_office_fin', () =>
        new THREE.BoxGeometry(2.26 * s, 5.2 * s, 0.32 * s)
      ),
      goldMat
    );
    goldFin.position.set(0, 3.72 * s, 0);
    group.add(goldFin);

    const spireBase = new THREE.Mesh(
      h.getCachedGeometry('com_office_spire_base', () =>
        new THREE.CylinderGeometry(0.54 * s, 0.82 * s, 0.56 * s, 8)
      ),
      sharedMaterialLibrary.getStandard(0xf8fafc, 0.22, 0.8)
    );
    spireBase.position.set(0, 6.86 * s, 0);
    group.add(spireBase);

    // Đố nhôm chia vách kính curtain-wall mặt trước/sau tầng tháp 2
    const mullionMat = sharedMaterialLibrary.getStandard(0xdce4ee, 0.24, 0.85);
    const mullionGeo = h.getCachedGeometry('com_office_mullion', () =>
      new THREE.BoxGeometry(0.045 * s, 2.22 * s, 0.05 * s)
    );
    for (const mx of [-0.52 * s, 0, 0.52 * s]) {
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(mullionGeo, mullionMat);
        m.position.set(mx, 5.46 * s, side * 0.84 * s);
        group.add(m);
      }
    }

    // Sân đỗ trực thăng / tháp kỹ thuật trên mái (Helipad Ring)
    const heliPad = new THREE.Mesh(
      h.getCachedGeometry('com_office_helipad', () =>
        new THREE.CylinderGeometry(0.56 * s, 0.56 * s, 0.05 * s, 16)
      ),
      sharedMaterialLibrary.getStandard(0x334155, 0.72, 0.18)
    );
    heliPad.position.set(0, 7.16 * s, 0);
    group.add(heliPad);

    const heliRing = new THREE.Mesh(
      h.getCachedGeometry('com_office_helipad_ring', () => {
        const r = new THREE.RingGeometry(0.36 * s, 0.46 * s, 16);
        r.rotateX(-Math.PI / 2);
        return r;
      }),
      sharedMaterialLibrary.getStandard(0xfacc15, 0.3, 0.2, 0xfacc15, 0.5)
    );
    heliRing.position.set(0, 7.195 * s, 0);
    group.add(heliRing);

    const spire = new THREE.Mesh(
      h.getCachedGeometry('com_office_spire', () =>
        new THREE.CylinderGeometry(0.03 * s, 0.09 * s, 1.25 * s, 8)
      ),
      sharedMaterialLibrary.getStandard(0xfacc15, 0.15, 0.9, 0xf59e0b, 0.8)
    );
    spire.position.set(0.54 * s, 7.72 * s, -0.45 * s);
    spire.userData.isRoofAccessory = true;
    group.add(spire);
    return true;
  }

  return false;
}
