import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TileType } from './types';

export type Detail = 'near' | 'far';
export function chooseDetail(previous: Detail, distance: number, low: boolean): Detail {
  if (low) return 'far';
  return distance > 92 ? 'far' : distance < 80 ? 'near' : previous;
}

// Only statically transformed sibling meshes may be packed. Neither animations
// in subgroups nor tile identity, picking, contact shadows and roads are baked.
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
type Entry = {geometry: THREE.BufferGeometry; users: number};
const pool = new Map<string, Entry>();
const owners = new WeakMap<THREE.BufferGeometry, string>();

function acquireMerged(parts: Part[]) {
  const key = parts.map(p => p.geometry.id+'@'+p.matrix.elements.join(',')).join('|');
  const cached = pool.get(key);
  if (cached) {
    cached.users++;
    return cached.geometry;
  }
  const copies = parts.map(m=>m.geometry.clone().applyMatrix4(m.matrix));
  const result = mergeGeometries(copies, false);
  for(const g of copies) g.dispose();
  if(result){
    result.computeBoundingSphere();
    pool.set(key,{geometry:result,users:1});
    owners.set(result,key);
  }
  return result;
}

export function releaseMerged(g: THREE.BufferGeometry) {
  const key = owners.get(g);
  const item = key && pool.get(key);
  if (!item) return false;
  if (--item.users === 0) {
    pool.delete(key!);
    owners.delete(g);
    g.dispose();
  }
  return true;
}

export function optimizeBuilding(root: THREE.Group, type: TileType, detail: Detail) {
  if (!/^(res_|com_|pub_|priv_|agr_|ind_|util_|national_|research_|showbiz_|clinic|community)/.test(type)) return;
  const byMaterial = new Map<string,Part[]>();
  const size = new THREE.Vector3();
  for(const child of [...root.children]){
    const m = child as Part;
    if (!m.isMesh || m.children.length || !m.visible || m.userData.isContactShadow ||
      (m as THREE.Mesh & {isInstancedMesh?:boolean}).isInstancedMesh ||
      Array.isArray(m.material) || m.material.transparent ||
      !m.material.userData.isSharedCachedMaterial || !m.geometry.userData.isSharedCachedGeometry ||
      m.scale.x*m.scale.y*m.scale.z<=0) continue;
    if (detail === 'far') {
      if(!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      m.geometry.boundingBox!.getSize(size).multiply(m.scale);
      if (size.lengthSq() < 0.115 || m.userData.nearOnly) {
        root.remove(m);
        continue;
      }
    }
    m.updateMatrix();
    const key=[m.material.id,m.castShadow,m.receiveShadow,m.renderOrder,m.layers.mask,
      !!m.geometry.index,Object.keys(m.geometry.attributes).sort().join('.')].join(':');
    if(!byMaterial.has(key)) byMaterial.set(key,[]);
    byMaterial.get(key)!.push(m);
  }
  function replace(parts:Part[], mesh: THREE.Mesh) {
    mesh.castShadow=parts[0].castShadow;
    mesh.receiveShadow=parts[0].receiveShadow;
    mesh.renderOrder=parts[0].renderOrder;
    mesh.layers.mask=parts[0].layers.mask;
    root.remove(...parts);
    root.add(mesh);
  }
  for (const parts of byMaterial.values()) {
    if (parts.length < 2) continue;
    const repeats = new Map<number,Part[]>();
    for (const m of parts){
      if(!repeats.has(m.geometry.id)) repeats.set(m.geometry.id,[]);
      repeats.get(m.geometry.id)!.push(m);
    }
    const rest: Part[]=[];
    for (const batch of repeats.values()){
      if(batch.length<3) { rest.push(...batch); continue; }
      const first=batch[0];
      const instances = new THREE.InstancedMesh(first.geometry,first.material,batch.length);
      batch.forEach((m,i)=>instances.setMatrixAt(i,m.matrix));
      instances.computeBoundingBox();
      instances.computeBoundingSphere();
      replace(batch,instances);
    }
    if(rest.length>1){
      const geo = acquireMerged(rest);
      if (geo) replace(rest,new THREE.Mesh(geo,rest[0].material));
    }
  }
}
