import { GRAPHICS_QUALITY_CAPS } from './constants';
import type { VisualTier } from './visLens';

export const visualCaps = {
  ...GRAPHICS_QUALITY_CAPS,
  ultra: {...GRAPHICS_QUALITY_CAPS.high, shadowMapSize:3072, pixelRatioCap:2},
};

export function dprLimit(tier:VisualTier, native:number, restricted:boolean) {
  return restricted ? 1 : Math.min(native,visualCaps[tier].pixelRatioCap);
}

// Ignore suspended tabs and transitions. Two slow windows to step down,
// four healthy windows to step up. Avoid reallocating render targets each frame.
export class AdaptiveResolution {
  private total=0;
  private frames=0;
  private streak=0;
  private scale=1;
  sample(dt:number, max:number) {
    if (dt>0 && dt<0.25) {
      this.total+=dt;
      this.frames++;
      if(this.total>=1.2){
        const avg=this.total/this.frames;
        this.streak=avg>0.024 ? Math.min(0,this.streak)-1 :
          avg<0.0185 ? Math.max(0,this.streak)+1 : 0;
        if(this.streak<=-2 || this.streak>=4) {
          this.scale=Math.max(0.7,Math.min(1,this.scale+(this.streak<0?-0.1:0.1)));
          this.streak=0;
        }
        this.total=this.frames=0;
      }
    }
    return Math.round(this.scale*max*100)/100;
  }
}
