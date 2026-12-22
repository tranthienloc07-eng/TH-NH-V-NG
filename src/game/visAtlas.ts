import * as THREE from 'three';

// One 4×4 atlas. Gutters keep neighboring labels out of the primary mip levels.
const names = ['CÀ PHÊ','PHỞ','BÁNH MÌ','TẠP HÓA','NHÀ SÁCH','TIỆM MAY','CHỢ','SIÊU THỊ',
  'ỦY BAN','TRƯỜNG HỌC','BỆNH VIỆN','PHÒNG KHÁM','HỢP TÁC XÃ','XƯỞNG','KHU CÔNG NGHỆ','ĐẠI HỌC'];
const colors = ['#0f766e','#b8372e','#895637','#326a83'];
const cells = new Map<number,THREE.PlaneGeometry>();
let material: THREE.MeshStandardMaterial | undefined;

function makeAtlas() {
  if (typeof document === 'undefined') {
    const map=new THREE.DataTexture(new Uint8Array([244,227,178,255]),1,1);
    map.needsUpdate=true;
    return map;
  }
  const canvas=document.createElement('canvas');
  canvas.width=1024;
  canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.font='bold 31px sans-serif';
  names.forEach((name,n)=>{
    const x=n%4*256, y=Math.floor(n/4)*64;
    ctx.fillStyle=colors[n%4];
    ctx.fillRect(x,y,256,64);
    ctx.fillStyle='#fff1cd';
    ctx.fillText(name,x+128,y+34,220);
  });
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

export function signFace(index:number, width:number, height:number) {
  const id=index % names.length;
  if(!material){
    material=new THREE.MeshStandardMaterial({map:makeAtlas(),roughness:0.63,metalness:0.04});
    material.userData.isSharedCachedMaterial=true;
  }
  if (!cells.has(id)){
    const geo=new THREE.PlaneGeometry();
    const uv=geo.getAttribute('uv');
    for(let i=0;i<uv.count;i++) uv.setXY(i,
      (id%4+0.035+uv.getX(i)*0.93)/4,(3-Math.floor(id/4)+0.08+uv.getY(i)*0.84)/4);
    geo.userData.isSharedCachedGeometry=true;
    cells.set(id,geo);
  }
  const mesh=new THREE.Mesh(cells.get(id)!,material);
  mesh.scale.set(width,height,1);
  mesh.userData.nearOnly=true;
  return mesh;
}

export function disposeSignAtlas(){
  for(const cell of cells.values()) cell.dispose();
  cells.clear();
  material?.map?.dispose();
  material?.dispose();
  material=undefined;
}
