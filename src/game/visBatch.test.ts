import test from 'node:test';
import {strict as assert} from 'node:assert';
import * as T from 'three';
import {chooseDetail,optimizeBuilding} from './visBatch';
import {signFace} from './visAtlas';
import {AdaptiveResolution,dprLimit,visualCaps} from './visQuality';
import {disposeGroupResources,retainBuildingAssets} from './models3d';

test('VIS-02 | instances, shared merge geometry, final release and independent moving groups',()=>{
  const mat=new T.MeshStandardMaterial();
  mat.userData.isSharedCachedMaterial=true;
  const parts=[1,2,3].map(w=>new T.BoxGeometry(w,1,1));
  const build=()=>{
    const root=new T.Group();
    for (const [i,geo] of [parts[0],parts[0],parts[0],parts[1],parts[2]].entries()){
      geo.userData.isSharedCachedGeometry=true;
      const m=new T.Mesh(geo,mat);
      m.position.x=i;
      root.add(m);
    }
    const moving=new T.Group();
    moving.add(new T.Mesh(parts[1],mat));
    root.add(moving);
    optimizeBuilding(root,'res_low','near');
    assert.equal(moving.children.length,1);
    assert.equal(root.children.length,3);
    assert.equal((root.children.find(m=>m instanceof T.InstancedMesh) as T.InstancedMesh).count,3);
    const packed=root.children.find(m=>m instanceof T.Mesh && !(m instanceof T.InstancedMesh)) as T.Mesh;
    return {root,geo:packed.geometry};
  };
  const a=build(),b=build();
  assert.equal(a.geo,b.geo);
  let disposed=0;
  a.geo.addEventListener('dispose',()=>disposed++);
  disposeGroupResources(a.root);
  assert.equal(disposed,0);
  disposeGroupResources(b.root);
  assert.equal(disposed,1);
  mat.dispose();
  parts.forEach(p=>p.dispose());
});

test('VIS-02 | shared atlas lives through five swaps until last unmount',()=>{
  const first=retainBuildingAssets(),last=retainBuildingAssets();
  const sign=signFace(2,1,1);
  let freed=0;
  sign.material.map!.addEventListener('dispose',()=>freed++);
  for(let i=0;i<5;i++) {
    const other=signFace(3,1,1);
    assert.equal(other.material,sign.material);
    assert.notDeepEqual(other.geometry.attributes.uv.array,sign.geometry.attributes.uv.array);
    disposeGroupResources(other);
  }
  first();
  assert.equal(freed,0);
  last();
  assert.equal(freed,1);
});

test('VIS-02 | LOD hysteresis, tier caps and resolution recovery',()=>{
  assert.equal(chooseDetail('near',95,false),'far');
  assert.equal(chooseDetail('far',84,false),'far');
  assert.equal(chooseDetail('far',79,false),'near');
  assert.equal(chooseDetail('near',34,true),'far');
  assert.equal(dprLimit('ultra',3,false),2);
  assert.equal(dprLimit('ultra',3,true),1);
  assert.equal(visualCaps.ultra.tier,'high');
  const a=new AdaptiveResolution();
  for(let i=0;i<200;i++) a.sample(.05,1);
  assert.equal(a.sample(4,1),.7);
  for(let i=0;i<1200;i++) a.sample(.016,1);
  assert.equal(a.sample(.016,1),1);
});
