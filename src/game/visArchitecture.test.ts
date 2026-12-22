import test from 'node:test';
import { strict as assert } from 'node:assert';
import * as THREE from 'three';
import { createInitialGameState } from './simulation';
import type { TileData, TileType } from './types';
import { architectureVariant } from './visArchitecture';
import { buildTileStructureGroup, disposeGroupResources, optimizeBuilding, retainBuildingAssets } from './models3d';

const sample = createInitialGameState(true).grid[4][4];
const types: TileType[] = ['res_low','res_mid','res_high','com_street','com_office',
  'com_market','com_mall','pub_admin','pub_edu_med','pub_hospital','priv_hospital',
  'pub_school','priv_school','clinic','national_university','ind_factory','ind_fdi','ind_food','agr_farm'];
const make = (type: TileType, x: number, z: number): TileData =>
  Object.freeze({...sample, type,x,z,elevation:1 as const,constructionRemainingDays:0,level:1 as const});
const build = (tile: TileData, detailed = true) => buildTileStructureGroup(
  tile, {north:false,south:false,west:false,east:false}, 4, undefined,
  {season:'dry',utilityLoadPercent:50,detailed}, undefined, 5
);

test('VIS-03 | five bounded variants, no cardinal repeats even across block edges',()=>{
  for (const type of types) {
    const styles = new Set<number>();
    for (let x=0; x<24; x++) for (let z=0; z<24; z++) {
      const v = architectureVariant({type,x,z});
      styles.add(v);
      assert.notEqual(v,architectureVariant({type,x:x+1,z}));
      assert.notEqual(v,architectureVariant({type,x,z:z+1}));
    }
    assert.equal(styles.size,5);
  }
});

test('VIS-03 | every kit stays on plot in both LODs and leaves tile data intact',()=>{
  const release = retainBuildingAssets();
  for (const type of types) {
    const visited = new Set<number>();
    for (let x=0; x<12; x++) {
      const tile = make(type,x,2);
      const before = JSON.stringify(tile);
      const v = architectureVariant(tile);
      if (visited.has(v)) continue;
      visited.add(v);
      for (const detail of ['near','far'] as const) {
        const group = build(tile,detail === 'near');
        assert.equal(group.userData.architectureVariant,v,type);
        optimizeBuilding(group,type,detail);
        group.updateMatrixWorld();
        const box = new THREE.Box3();
        group.traverse(o=>{
          if (o instanceof THREE.Mesh && !o.userData.isContactShadow) {
            box.expandByObject(o);
            if (detail==='far') assert.ok(!o.userData.nearOnly);
          }
        });
        assert.ok(box.min.y >= -0.005 && box.min.y <= 0.05, type+' ground');
        for (const k of ['x','z'] as const) {
          assert.ok(box.min[k]>=-1.605 && box.max[k]<=1.605, type+' '+k+' '+JSON.stringify(box));
        }
        disposeGroupResources(group);
      }
      assert.equal(JSON.stringify(tile),before);
    }
    assert.equal(visited.size,5);
  }
  release();
});

test('VIS-03 | stable shopfronts after five scene replacements, structural variation next door',()=>{
  const release = retainBuildingAssets();
  function shape(x: number) {
    const group = build(make('com_street',x,3));
    const signature = group.children.filter(o=>o instanceof THREE.Mesh).map(o=>{
      const m = o as THREE.Mesh;
      m.updateMatrix();
      const materials = Array.isArray(m.material) ? m.material : [m.material];
      return [m.geometry.id,...materials.map(mat => mat.id),...m.matrix.elements];
    });
    optimizeBuilding(group,'com_street','near');
    disposeGroupResources(group);
    return signature;
  }
  const first = shape(3);
  for (let i=4; i<=8; i++) shape(i);
  assert.deepEqual(shape(3),first);
  assert.notDeepEqual(shape(4),first);
  release();
});

test('VIS-03 | tower antenna and spire sit on the assigned roof deck',()=>{
  const release = retainBuildingAssets();
  const group = build(make('res_high',2,4));
  const deck = new THREE.Box3().setFromObject(group.children.find(c=>c.userData.roofDeck)!);
  const accessories = group.children.filter(o=>o.userData.isRoofAccessory);
  assert.ok(accessories.length>=3);
  for (const o of accessories) {
    const b = new THREE.Box3().setFromObject(o);
    assert.ok(b.min.y >= deck.max.y-0.001);
    assert.ok(b.min.x >= deck.min.x && b.max.x <= deck.max.x);
    assert.ok(b.min.z >= deck.min.z && b.max.z <= deck.max.z);
  }
  disposeGroupResources(group);
  release();
});
