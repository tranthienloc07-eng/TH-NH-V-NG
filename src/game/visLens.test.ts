import {strict as assert} from 'node:assert';
import test from 'node:test';
import {lensSettings, lensDimensions, MiniatureLens} from './visLens';

test('VIS-01 | map, building tools, close zoom and software retain a sharp view',()=>{
  const f = (view=true,map=false,inspect=true,d=55,gl=true) =>
    lensSettings('high',view,map,inspect,d,gl);
  for (const s of [f(false),f(true,true),f(true,false,false),f(true,false,true,15),
    f(true,false,true,55,false),lensSettings('medium',true,false,true,50,true)]) {
    assert.equal(s.blur+s.ao,0);
  }
  assert.ok(f().blur > f(true,false,true,25).blur);
  assert.ok(f().fov < f(false).fov);
  assert.ok(f().ao>0);
});
test('VIS-01 | half resolution outputs and bounded offscreen surfaces',()=>{
  assert.deepEqual(lensDimensions(801,601),{width:801,height:601,halfW:401,halfH:301});
  assert.equal(lensDimensions(7680,4320).width <= 2560,true);
  new MiniatureLens().dispose();
});
