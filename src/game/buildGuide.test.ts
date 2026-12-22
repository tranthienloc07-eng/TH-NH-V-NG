import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BuildCoach, ClearanceDialog } from '../components/BuildCoach';
import { clearanceQuote, clearanceStillValid, findGuidePlot, getBuildGuide,
  type GuideTool } from './buildGuide';
import { applyToolToTile, calculateLandClearanceCost, canPlaceToolAtTile, countOnboardingGridStats,
  createBiomeGrid, createInitialGameState, detectRoadProximitySnap, isRoadTile, stepSimulationDay } from './rules';
import type { CityGameState } from './types';

function place(state: CityGameState, tool: GuideTool) {
  const {target,problem} = findGuidePlot(state,tool);
  assert.ok(target,problem || tool);
  const {x,z} = target;
  assert.ok(canPlaceToolAtTile(state,x,z,tool,false).allowed);
  const result = applyToolToTile({...state,selectedTool:tool},x,z,tool,false);
  assert.equal(result.success,true,result.message);
  return result.nextState;
}
function starter() {
  let s = createInitialGameState(true);
  for (let i=0;i<3;i++) s=place(s,'road_alley');
  for (let i=0;i<3;i++) s=place(s,'res_low');
  return s;
}

test('guide | an unmodified board gets a repeatable first suggestion without writes',()=>{
  for (const biome of ['river_delta','archipelago','rocky_highland','lowland_valley'] as const) {
    const state = {...createInitialGameState(true),grid:createBiomeGrid(biome,4)};
    const before = JSON.stringify(state);
    const one = getBuildGuide(state);
    assert.equal(one.step,1);
    assert.ok(one.target);
    assert.deepEqual(one,getBuildGuide(state));
    const {x,z} = one.target;
    assert.equal(state.grid[z][x].type,'empty_land');
    assert.equal(JSON.stringify(state),before);
  }
});

test('guide | continuous unsnapped roads and homes sharing a road edge',()=>{
  let s = createInitialGameState(true);
  for (let i=0;i<3;i++) {
    const p = findGuidePlot(s,'road_alley').target!;
    assert.equal(detectRoadProximitySnap(s.grid,p.x,p.z,'road_alley').snappedGapTiles.length,0);
    const adjacent = s.grid.flat().some(t=>isRoadTile(t.type) && Math.abs(t.x-p.x)+Math.abs(t.z-p.z)===1);
    assert.equal(adjacent,i!==0);
    s=place(s,'road_alley');
    assert.equal(countOnboardingGridStats(s.grid).playerRoadTiles,i+1);
  }
  const homes = getBuildGuide(s);
  assert.equal(homes.step,2);
  const {x,z} = homes.target!;
  assert.ok(s.grid.flat().some(t=>isRoadTile(t.type) && Math.abs(t.x-x)+Math.abs(t.z-z)===1));
  s=place(s,'res_low');
  assert.notDeepEqual(getBuildGuide(s).target,{x,z});
});

test('guide | player choice, optional services, park reach and drainage on actual houses',()=>{
  let s=starter();
  assert.equal(getBuildGuide({...s,selectedTool:'agr_farm'}).tool,'agr_farm');
  s=place(s,'agr_farm');
  assert.equal(getBuildGuide(s).step,4);
  assert.equal(getBuildGuide(s,true).step,5);
  const p = getBuildGuide({...s,selectedTool:'park'}).target!;
  assert.ok(s.grid.flat().some(t=>t.type==='res_low' && Math.max(Math.abs(t.x-p.x),Math.abs(t.z-p.z))<=2));
  s=place(s,'park');
  const drain=getBuildGuide(s);
  assert.equal(drain.step,5);
  const {x,z}=drain.target!;
  assert.equal(s.grid[z][x].type,'res_low');
  s=place(s,'sub_drainage');
  assert.notDeepEqual(getBuildGuide(s).target,{x,z});
  assert.equal(s.grid[z][x].type,'res_low');
  assert.equal(getBuildGuide(s).count,1);
});

test('guide | no false green target when funds or suitable plots are absent',()=>{
  const s = createInitialGameState(true);
  assert.equal(findGuidePlot({...s,treasury:0},'road_urban').target,undefined);
  assert.equal(findGuidePlot(s,'res_low').target,undefined);
  const {x,z}=getBuildGuide(s).target!;
  s.grid[z][x].isReservedPublicLand=true;
  assert.notDeepEqual(getBuildGuide(s).target,{x,z});
});

test('guide | twelve openings using real placement checks and day transitions',()=>{
  for (const level of ['easy','hard','expert'] as const)
  for (const business of ['com_market','agr_farm'] as const)
  for (const service of ['park','util_power_water'] as const) {
    let state = createInitialGameState(true,level);
    const visited = new Set<number>();
    let elapsed=0;
    while (!state.onboardingCompleted && elapsed<60) {
      const guide = getBuildGuide(state);
      visited.add(guide.step);
      const tool = guide.step===3 ? business : guide.step===4 ? service : guide.tool;
      if (tool) state=place(state,tool);
      state=stepSimulationDay(state);
      elapsed++;
    }
    assert.equal(state.mode,'playing');
    assert.ok(state.onboardingCompleted && state.metrics.population>=150);
    assert.equal(visited.size,6);
    assert.ok(state.treasury>0);
    console.log([level,business,service,elapsed,state.metrics.population,
      state.metrics.netBalance,state.treasury].join(' '));
  }
});

test('clearance | quote is read-only and rechecks region, building identity, price and funds',()=>{
  const s=starter();
  const tile=s.grid.flat().find(t=>t.type==='res_low')!;
  const before=JSON.stringify(s);
  const q=clearanceQuote(s,tile)!;
  assert.equal(q.amount,calculateLandClearanceCost(tile,s.policies.compensationLevel,s.difficulty).compensationCost);
  assert.equal(clearanceStillValid(s,q),true);
  assert.equal(clearanceStillValid({...s,treasury:0},q),false);
  assert.equal(clearanceStillValid({...s,activeRegion:{rx:2,rz:2}},q),false);
  assert.equal(clearanceStillValid(s,{...q,amount:q.amount+1}),false);
  assert.equal(clearanceStillValid(s,{...q,instance:'replacement'}),false);
  assert.equal(JSON.stringify(s),before);
  const river=s.grid.flat().find(t=>t.type==='river_water')!;
  assert.equal(clearanceQuote(s,river),null);
  const cleared=applyToolToTile(s,tile.x,tile.z,'act_clearance',false);
  assert.ok(cleared.success);
  assert.equal(clearanceStillValid(cleared.nextState,q),false);
  assert.equal(getBuildGuide(cleared.nextState).step,2);
});

test('HUD | render tool choices, slow time, clearance cancel and disabled stale quote without a browser',()=>{
  const state = starter();
  const noop=()=>{};
  const props={state,guide:getBuildGuide(state),collapsed:false,heatmapActive:false,
    onToggle:noop,onChoose:noop,onSpeed:noop,onAdvance:noop,onSkipSupport:noop,onRelease:noop};
  const html = renderToStaticMarkup(createElement(BuildCoach,props));
  for (const label of ['Chợ','Nông trại','120 giây/ngày','Thu chi tháng']) assert.ok(html.includes(label));
  const mini = renderToStaticMarkup(createElement(BuildCoach,{...props,collapsed:true}));
  assert.ok(!mini.includes('onboarding-select-tool-btn'));
  const quote = clearanceQuote(state,state.grid.flat().find(t=>t.type==='res_low')!)!;
  const confirm = renderToStaticMarkup(createElement(ClearanceDialog,{
    state:{...state,treasury:0},quote,onConfirm:noop,onCancel:noop}));
  for (const label of ['Hủy','Phí đền bù','Xác nhận xóa','disabled']) assert.ok(confirm.includes(label));
});
