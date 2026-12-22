import * as THREE from 'three';
import type { TileData } from './types';
import type { BuildingBuildHelpers } from './models3dUrban';
import { sharedMaterialLibrary } from './visualIdentity';
import { signFace } from './visAtlas';

// Five reusable kits. The offset shifts between blocks without giving direct
// neighbours the same kit (the step is 1 or 2 along X and 2 or 3 along Z).
export function architectureVariant({type,x,z}: Pick<TileData, 'type'|'x'|'z'>) {
  let salt = 0;
  for (const letter of type) salt = (salt * 31 + letter.charCodeAt(0)) % 5;
  const value = x + 2*z + Math.floor(x/5) + Math.floor(z/3) + salt;
  return (value % 5 + 5) % 5;
}

const trimColors = [0x326a83, 0x895637, 0x0f766e, 0xb8372e, 0xe7bc76];

export function facadeKit(group: THREE.Group, tile: TileData, s: number, h: BuildingBuildHelpers) {
  const variant = architectureVariant(tile);
  const accent = trimColors[variant];
  // Dimensions in building units (4 units per tile). Instancing retains one box
  // across widths, storeys, and the two orientations of the shopfronts.
  function trim(x: number,y: number,z: number,w: number,height: number,d: number,
                color = accent, nearOnly = false) {
    if (group.userData.architectureVariant === undefined) group.userData.architectureVariant = variant;
    const bar = new THREE.Mesh(
      h.getCachedGeometry('vis-architectural-trim', () => new THREE.BoxGeometry()),
      sharedMaterialLibrary.getStandard(color,0.63,0.09)
    );
    bar.scale.set(w*s,height*s,d*s);
    bar.position.set(x*s,y*s,z*s);
    bar.userData.nearOnly = nearOnly;
    group.add(bar);
    return bar;
  }

  // z is the face of the supporting wall. Extend the pelmet past the lettering
  // so the silhouette of the entrance survives the distant LOD.
  function fascia(id: number,x: number,y: number,z: number,w: number,height: number) {
    trim(x,y,z+0.034,w+0.06,height+0.044,0.08);
    trim(x,y+height/2+0.025,z+0.083,w+0.13,0.04,0.18);
    const face = signFace(id,w*s,height*s);
    face.position.set(x*s,y*s,(z+0.078)*s);
    group.add(face);
  }

  function loadingBay(id: number,x: number,z: number,y: number) {
    const width = 0.72 + (variant%3)*0.08;
    trim(x,(y+0.04)/2,z+0.012,width,y-0.24,0.044,0x326a83);
    for (const side of [-1,1]) {
      trim(x+side*width/2,(y+0.04)/2,z+0.042,0.072,y-0.24,0.11);
    }
    trim(x,y-0.12,z+0.142,width+0.21,0.056,0.31);
    for (let i=0; i<3; i++) {
      trim(x,0.28 + i*(y-0.48)/3,z+0.04,width-0.06,0.028,0.026,0x91c5af,true);
    }
    fascia(id,x,y,z,id === 14 ? 1.44 : 0.86,0.18);
  }

  return {variant, accent, trim, fascia, loadingBay};
}
