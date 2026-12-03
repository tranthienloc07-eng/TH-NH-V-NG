import assert from 'node:assert/strict';
import test, { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  buildTileStructureGroup,
  TILE_WORLD_SIZE,
  updateCityLightsEmissiveIntensity,
} from './models3d';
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
});
