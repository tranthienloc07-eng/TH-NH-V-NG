import assert from 'node:assert/strict';
import test, { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  buildTileStructureGroup,
  getCurrentRoadWeatherWetness,
  TILE_WORLD_SIZE,
  updateCityLightsEmissiveIntensity,
  updateRoadWeatherWetness,
} from './models3d';
import {
  classifyRoadTopology,
  computeMonthlySolarOrbitOffsets,
  computeTargetPedestrianCount,
  computeTargetVehicleCount,
  GRAPHICS_QUALITY_CAPS,
  MONSOON_ROAD_ROUGHNESS_RATIO,
  ROAD_CURB_ELEVATION_UNITS,
  VEHICLE_MIX_SPEC,
} from './constants';
import {
  allocateVehicleMixQuotas,
  computePedestrianStrideAngle,
  computePortalDespawnScale,
  findBuildingRoadPortals,
} from './trafficPedestrians3d';
import { soundEngine } from './soundEngine';
import { CityLevel, RoadConnections, TileData, TileType } from './types';
import {
  SharedMaterialLibrary,
  VIETNAMESE_URBAN_PALETTE,
} from './visualIdentity';

function makeTile(overrides: Partial<TileData> = {}): TileData {
  return {
    x: 4,
    z: 4,
    type: 'res_low',
    elevation: 1,
    landValue: 1,
    hasDrainage: false,
    isFlooded: false,
    sidewalkVendors: true,
    disputeTurns: 0,
    supplyRatio: 1,
    level: 1,
    constructionTotalDays: 1,
    constructionRemainingDays: 0,
    maxCapacity: 20,
    currentOccupants: 10,
    occupantsByTier: { unskilled: 4, skilled: 4, educated: 2 },
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 10, skilled: 5, educated: 2 },
    assignedWorkers: { unskilled: 10, skilled: 5, educated: 2 },
    ...overrides,
  };
}

const DEFAULT_ROAD_CONN: RoadConnections = {
  north: false,
  south: false,
  west: false,
  east: false,
};

const ALL_BUILDING_TYPES: TileType[] = [
  'res_low',
  'res_mid',
  'com_street',
  'res_high',
  'com_market',
  'com_mall',
  'com_office',
  'agr_farm',
  'ind_food',
  'ind_factory',
  'ind_fdi',
  'pub_admin',
  'pub_hospital',
  'priv_hospital',
  'pub_school',
  'priv_school',
  'pub_edu_med',
  'pub_security',
  'util_power_water',
  'showbiz_stadium',
  'park',
  'clinic',
  'community',
  'infra_train_station',
  'research_institute',
  'national_university',
];

describe('VIS-12.1 Visual Identity & Procedural 3D Models', () => {
  it('defines Vietnamese Tropical Urban color palette and caches shared PBR materials', () => {
    assert.equal(VIETNAMESE_URBAN_PALETTE.colonialCream, 0xf4e3b2);
    assert.equal(VIETNAMESE_URBAN_PALETTE.terracottaWarm, 0xa8382b);
    assert.equal(VIETNAMESE_URBAN_PALETTE.emeraldGlass, 0x0f766e);

    const lib = new SharedMaterialLibrary();
    const facadeA = lib.getFacadeMaterial({
      variant: 'tube_house',
      baseColorHex: '#f4e3b2',
      repeatX: 1,
      repeatY: 2,
    });
    const facadeB = lib.getFacadeMaterial({
      variant: 'tube_house',
      baseColorHex: '#f4e3b2',
      repeatX: 1,
      repeatY: 2,
    });
    assert.strictEqual(facadeA, facadeB, 'Facade materials with same key must be shared');

    const roofA = lib.getRoofTileMaterial({ variant: 'terracotta_yinyang', repeatX: 2, repeatY: 2 });
    const roofB = lib.getRoofTileMaterial({ variant: 'terracotta_yinyang', repeatX: 2, repeatY: 2 });
    assert.strictEqual(roofA, roofB, 'Roof materials with same key must be shared');

    const glassA = lib.getGlassCurtainMaterial({ variant: 'emerald_teal', repeatX: 2, repeatY: 4 });
    lib.updateNightIntensity(0);
    const dayEmissive = glassA.emissiveIntensity;
    lib.updateNightIntensity(1);
    const nightEmissive = glassA.emissiveIntensity;
    assert.ok(
      nightEmissive > dayEmissive,
      'Night intensity scaling must brighten emissive window maps'
    );
    assert.ok(lib.getStats().materialCount >= 3);
  });

  it('builds every architectural tile within 1x1 bounds, grounded at y=0, with castShadow and receiveShadow enabled', () => {
    const halfTile = TILE_WORLD_SIZE / 2;
    const tmpBox = new THREE.Box3();
    const levels: CityLevel[] = [1, 5];

    for (const cityLevel of levels) {
      for (const type of ALL_BUILDING_TYPES) {
        const variants: TileData[] = [
          makeTile({ type, x: 3, z: 5, isUpgraded: false }),
        ];
        if (type === 'agr_farm') {
          variants.push(
            makeTile({ type, x: 4, z: 5, isUpgraded: true }),
            makeTile({ type, x: 5, z: 5, elevation: -1, isUpgraded: false }),
            makeTile({ type, x: 6, z: 5, elevation: -1, isUpgraded: true })
          );
        } else if (type === 'util_power_water') {
          variants.push(makeTile({ type, x: 4, z: 6, isUpgraded: true }));
        }

        for (const tile of variants) {
          const group = buildTileStructureGroup(
            tile,
            DEFAULT_ROAD_CONN,
            4,
            undefined,
            { season: 'dry', utilityLoadPercent: 50, detailed: true },
            undefined,
            cityLevel
          );
          assert.ok(
            group.children.length > 0,
            `Expected children for ${type} (level ${cityLevel})`
          );

          group.updateMatrixWorld(true);
          tmpBox.makeEmpty();
          const meshBox = new THREE.Box3();
          group.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh || mesh.userData?.isContactShadow) return;
            if (!mesh.geometry.boundingBox) {
              mesh.geometry.computeBoundingBox();
            }
            if (mesh.geometry.boundingBox) {
              meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
              tmpBox.union(meshBox);
            }
          });

          const expectedMinY = tile.elevation === -1 ? -0.1 : -0.005;
          assert.ok(
            tmpBox.min.y >= expectedMinY && tmpBox.min.y <= 0.05,
            `${type} (elev=${tile.elevation}, upg=${Boolean(tile.isUpgraded)}, lv=${cityLevel}) min.y=${tmpBox.min.y} must touch y=0`
          );
          assert.ok(
            tmpBox.min.x >= -halfTile - 0.005 && tmpBox.max.x <= halfTile + 0.005,
            `${type} X bounds [${tmpBox.min.x.toFixed(3)}, ${tmpBox.max.x.toFixed(3)}] exceed ±${halfTile}`
          );
          assert.ok(
            tmpBox.min.z >= -halfTile - 0.005 && tmpBox.max.z <= halfTile + 0.005,
            `${type} Z bounds [${tmpBox.min.z.toFixed(3)}, ${tmpBox.max.z.toFixed(3)}] exceed ±${halfTile}`
          );

          let nonShadowMeshCount = 0;
          group.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            if (mesh.userData?.isContactShadow) {
              assert.equal(mesh.castShadow, false);
              assert.equal(mesh.receiveShadow, false);
            } else {
              nonShadowMeshCount++;
              assert.equal(
                mesh.castShadow,
                true,
                `${type} child mesh must have castShadow=true`
              );
              assert.equal(
                mesh.receiveShadow,
                true,
                `${type} child mesh must have receiveShadow=true`
              );
            }
          });
          assert.ok(nonShadowMeshCount >= 3, `${type} should compose multiple meshes`);
        }
      }
    }
  });

  it('wires dynamic paddlewheels for active agr_farm and smoke anchors for ind_factory', () => {
    const landFarm = buildTileStructureGroup(
      makeTile({ type: 'agr_farm', elevation: 1 }),
      DEFAULT_ROAD_CONN
    );
    const landWheels = landFarm.userData.paddleWheels as THREE.Object3D[] | undefined;
    assert.ok(Array.isArray(landWheels) && landWheels.length >= 1, 'Land agr_farm should register active paddlewheel');

    const waterFarm = buildTileStructureGroup(
      makeTile({ type: 'agr_farm', elevation: -1, isUpgraded: true }),
      DEFAULT_ROAD_CONN
    );
    const waterWheels = waterFarm.userData.paddleWheels as THREE.Object3D[] | undefined;
    assert.ok(Array.isArray(waterWheels) && waterWheels.length >= 2, 'Upgraded water agr_farm should register 2 paddlewheels');

    const floodedFarm = buildTileStructureGroup(
      makeTile({ type: 'agr_farm', elevation: 1, isFlooded: true }),
      DEFAULT_ROAD_CONN
    );
    assert.equal(floodedFarm.userData.paddleWheels, undefined, 'Flooded farm should not spin paddlewheels');

    const factory = buildTileStructureGroup(
      makeTile({ type: 'ind_factory' }),
      DEFAULT_ROAD_CONN
    );
    const smokePositions = factory.userData.smokeLocalPositions as unknown[] | undefined;
    assert.ok(Array.isArray(smokePositions) && smokePositions.length === 2);
    assert.equal(factory.userData.smokeEnabled, true);
    assert.equal(factory.userData.factoryBeaconStatus, 'green');

    // Also verify updateCityLightsEmissiveIntensity runs cleanly in headless mode
    updateCityLightsEmissiveIntensity(0.85);
    updateCityLightsEmissiveIntensity(0.0);
  });

  it('[VIS-3D-2026.12 + VIS-MODEL-ROAD-2026.14] verifies PBR glass, solar orbit, road auto-tiling curbs, and 40% monsoon road roughness', () => {
    // 1. Auto-tiling road topology classification
    assert.equal(
      classifyRoadTopology({ north: true, south: true, west: false, east: false }),
      'straight_ns'
    );
    assert.equal(
      classifyRoadTopology({ north: false, south: false, west: true, east: true }),
      'straight_we'
    );
    assert.equal(
      classifyRoadTopology({ north: true, south: false, west: false, east: true }),
      'corner'
    );
    assert.equal(
      classifyRoadTopology({ north: true, south: true, west: false, east: true }),
      't_junction'
    );
    assert.equal(
      classifyRoadTopology({ north: true, south: true, west: true, east: true }),
      'crossroad'
    );

    // 2. Road curb elevation & userData topology tagging on road_urban
    assert.equal(ROAD_CURB_ELEVATION_UNITS, 0.06);
    const roadCross = buildTileStructureGroup(
      makeTile({ type: 'road_urban' }),
      { north: true, south: true, west: true, east: true }
    );
    assert.equal(roadCross.userData.roadTopology, 'crossroad');

    const roadStraight = buildTileStructureGroup(
      makeTile({ type: 'road_urban' }),
      { north: true, south: true, west: false, east: false }
    );
    assert.equal(roadStraight.userData.roadTopology, 'straight_ns');

    // 3. Monsoon wetness drops road roughness down to 40% of dry baseline
    assert.equal(MONSOON_ROAD_ROUGHNESS_RATIO, 0.4);
    updateRoadWeatherWetness(0);
    assert.equal(getCurrentRoadWeatherWetness(), 0);
    let roadMat: THREE.MeshStandardMaterial | null = null;
    roadStraight.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        if (obj.material.userData?.baseRoughness !== undefined) {
          roadMat = obj.material;
        }
      }
    });
    assert.ok(roadMat !== null, 'road_urban should expose baseRoughness metadata');
    const baseRough = (roadMat as THREE.MeshStandardMaterial).userData.baseRoughness as number;
    updateRoadWeatherWetness(1.0);
    assert.equal(getCurrentRoadWeatherWetness(), 1.0);
    assert.ok(
      Math.abs((roadMat as THREE.MeshStandardMaterial).roughness - baseRough * 0.4) < 0.005,
      'Monsoon wetness=1.0 should drop road roughness to 40% of dry baseline'
    );
    updateRoadWeatherWetness(0.0);
    assert.ok(
      Math.abs((roadMat as THREE.MeshStandardMaterial).roughness - baseRough) < 0.005,
      'Dry wetness=0.0 should restore dry baseline road roughness'
    );

    // 4. Graphics quality tier caps
    assert.equal(GRAPHICS_QUALITY_CAPS.low.shadowMapSize, 0);
    assert.equal(GRAPHICS_QUALITY_CAPS.low.shadowEnabled, false);
    assert.equal(GRAPHICS_QUALITY_CAPS.medium.shadowMapSize, 1024);
    assert.equal(GRAPHICS_QUALITY_CAPS.high.shadowMapSize, 2048);

    // 5. Monthly solar orbit varies smoothly across N1–N30
    const d1 = computeMonthlySolarOrbitOffsets(1);
    const d15 = computeMonthlySolarOrbitOffsets(15);
    const d30 = computeMonthlySolarOrbitOffsets(30);
    assert.notEqual(d1.zOffsetWorld.toFixed(2), d15.zOffsetWorld.toFixed(2));
    assert.ok(d15.lunarGlowRatio > d1.lunarGlowRatio);
    assert.ok(Number.isFinite(d30.azimuthOffsetRad));

    // 6. Enriched procedural buildings build cleanly
    const richTypes: TileType[] = [
      'res_low',
      'res_high',
      'com_office',
      'agr_farm',
      'ind_factory',
      'national_university',
      'research_institute',
    ];
    for (const bt of richTypes) {
      const grp = buildTileStructureGroup(makeTile({ type: bt }), DEFAULT_ROAD_CONN);
      assert.ok(grp.children.length > 0, `${bt} should contain 3D child meshes`);
    }
  });

  it('[VIS-TRAFFIC-PED-2026.14B] verifies vehicle/pedestrian scaling, 45/30/10/15 mix, portal despawn & stride math', () => {
    // 1. Exact vehicle mix weights 45 / 30 / 10 / 15 summing to 100
    assert.equal(VEHICLE_MIX_SPEC.motorbike.weightPercent, 45);
    assert.equal(VEHICLE_MIX_SPEC.car.weightPercent, 30);
    assert.equal(VEHICLE_MIX_SPEC.bus.weightPercent, 10);
    assert.equal(VEHICLE_MIX_SPEC.truck.weightPercent, 15);
    assert.ok(VEHICLE_MIX_SPEC.motorbike.laneOffset > VEHICLE_MIX_SPEC.car.laneOffset);
    assert.deepEqual(
      allocateVehicleMixQuotas(100, ['motorbike', 'car', 'bus', 'truck']),
      { motorbike: 45, car: 30, bus: 10, truck: 15 }
    );

    // 2. TargetVehicles = Math.min(Cap_tier, 12 + Math.floor(TotalPopulation / 18))
    assert.equal(computeTargetVehicleCount(0, 'high'), 12);
    assert.equal(computeTargetVehicleCount(180, 'medium'), 22);
    assert.equal(computeTargetVehicleCount(99999, 'low'), 90);
    assert.equal(computeTargetVehicleCount(99999, 'medium'), 180);
    assert.equal(computeTargetVehicleCount(99999, 'high'), 320);

    // 3. TargetPedestrians = Math.min(PedCap_tier, 15 + Math.floor(TotalPopulation / 12))
    assert.equal(computeTargetPedestrianCount(0, 'high'), 15);
    assert.equal(computeTargetPedestrianCount(120, 'medium'), 25);
    assert.equal(computeTargetPedestrianCount(99999, 'low'), 120);
    assert.equal(computeTargetPedestrianCount(99999, 'medium'), 260);
    assert.equal(computeTargetPedestrianCount(99999, 'high'), 450);

    // 4. Smooth portal despawn scale-down curve
    assert.equal(computePortalDespawnScale(0, 0.35), 1);
    const midScale = computePortalDespawnScale(0.175, 0.35);
    assert.ok(midScale > 0.25 && midScale < 0.75, `midScale=${midScale}`);
    assert.equal(computePortalDespawnScale(0.35, 0.35), 0);
    assert.equal(computePortalDespawnScale(1.0, 0.35), 0);

    // 5. Pedestrian articulated leg stride oscillation (freq = 4.4 rad/unit)
    assert.equal(computePedestrianStrideAngle(0, 5, 0), 0);
    const peak = computePedestrianStrideAngle(Math.PI / (2 * 4.4), 1, 0);
    const trough = computePedestrianStrideAngle((3 * Math.PI) / (2 * 4.4), 1, 0);
    assert.ok(peak > 0.5 && trough < -0.5);
    assert.ok(Math.abs(peak + trough) < 1e-6);

    // 6. Building road portals ignore empty, parks, highways, and under-construction tiles
    const miniGrid: TileData[][] = [
      [
        makeTile({ x: 0, z: 0, type: 'empty_land' }),
        makeTile({ x: 1, z: 0, type: 'res_low', constructionRemainingDays: 0 }),
        makeTile({ x: 2, z: 0, type: 'com_mall', constructionRemainingDays: 2 }),
      ],
      [
        makeTile({ x: 0, z: 1, type: 'park' }),
        makeTile({ x: 1, z: 1, type: 'road_urban' }),
        makeTile({ x: 2, z: 1, type: 'road_urban' }),
      ],
      [
        makeTile({ x: 0, z: 2, type: 'res_high' }),
        makeTile({ x: 1, z: 2, type: 'road_highway' }),
        makeTile({ x: 2, z: 2, type: 'empty_land' }),
      ],
    ];
    const portals = findBuildingRoadPortals(miniGrid);
    assert.equal(portals.length, 1);
    assert.equal(portals[0].buildingX, 1);
    assert.equal(portals[0].buildingZ, 0);
    assert.equal(portals[0].roadX, 1);
    assert.equal(portals[0].roadZ, 1);
  });

  it('[SFX-AUDIO-2026.15] verifies AudioSettings clamping, mute toggle, and headless SFX safety', () => {
    const initial = soundEngine.getAudioSettings();
    const clampedHigh = soundEngine.setSfxVolume(1.8);
    assert.equal(clampedHigh.sfxVolume, 1);
    const clampedLow = soundEngine.setAmbientVolume(-0.4);
    assert.equal(clampedLow.ambientVolume, 0);

    soundEngine.setMuted(true);
    assert.equal(soundEngine.getAudioSettings().muted, true);
    const afterToggle = soundEngine.toggleMute();
    assert.equal(afterToggle, false);
    assert.equal(soundEngine.getAudioSettings().muted, false);

    // Headless calls must not throw when Web Audio API is absent in Node
    soundEngine.playBudgetInsufficient();
    soundEngine.playPolicyApprove();
    soundEngine.playAlertSignal();
    soundEngine.playUpgrade();
    soundEngine.playClearance();

    // Restore original settings
    soundEngine.setAudioSettings(initial);
  });
});
