// node --import tsx scripts/vis-profile.mjs after npm run build
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as models from '../src/game/models3d.ts';
import { createInitialGameState } from '../src/game/simulation.ts';

const types = ['res_low','res_low','com_street','res_mid','res_high','com_market',
  'com_mall','com_office','pub_admin','pub_school','pub_hospital','agr_farm','ind_food','ind_factory','ind_fdi','util_power_water'];
function measure(lod) {
  const { grid } = createInitialGameState(true);
  const geo = new Set(), materials = new Set(), buffers = new Set(), maps = new Set();
  let calls=0, triangles=0, meshes=0, batches=0, instances=0;
  for (let n=0;n<64;n++) {
    const x=n%8, z=Math.floor(n/8);
    const tile={...grid[z][x], x,z,type:types[n%types.length], elevation:1, constructionRemainingDays:0, level:1};
    const group=models.buildTileStructureGroup(tile,{north:false,south:false,west:false,east:false},
        4,undefined,{season:'dry',utilityLoadPercent:50,detailed:lod==='near'},undefined,5);
    models.optimizeBuilding?.(group, tile.type, lod);
    group.traverseVisible(o=>{
      if(!o.isMesh)return;
      meshes++;
      const g=o.geometry;
      geo.add(g);
      const list=Array.isArray(o.material)?o.material:[o.material];
      for(const mat of list){
        materials.add(mat);
        for(const v of Object.values(mat)) if(v?.isTexture)maps.add(v);
      }
      calls+=Array.isArray(o.material)?g.groups.length:1;
      for(const a of [...Object.values(g.attributes),g.index,o.instanceMatrix,o.instanceColor])
        if(a?.array)buffers.add(a.array.buffer);
      if(o.isInstancedMesh){batches++;instances+=o.count;}
      triangles+=(g.index?.count??g.attributes.position.count)*(o.isInstancedMesh?o.count:1)/3;
    });
  }
  return {meshes,calls,triangles,geometries:geo.size,materials:materials.size,maps:maps.size,
    batches,instances,bufferBytes:[...buffers].reduce((n,b)=>n+b.byteLength,0)};
}
const bundle={};
for(const name of readdirSync('dist/assets').filter(n=>/^index-.*\.js$/.test(n))) {
  const data=readFileSync('dist/assets/'+name);
  bundle[name]={bytes:data.length,gzip:gzipSync(data).length};
}
console.log(JSON.stringify({near:measure('near'),far:measure('far'),bundle},null,2));
