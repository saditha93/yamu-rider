import {test} from 'node:test';
import assert from 'node:assert/strict';
import {observe,due} from './stopCheck.ts';
const point={latitude:7,longitude:81};
const fix=t=>({...point,capturedAt:new Date(t).toISOString()});
test('continuous stopped fixes trigger once per stop and reset on movement or ride change',()=>{
 let w;
 for(let t=0;t<300000;t+=15000)w=observe(w,'a',fix(t),[],t);
 assert.equal(due(w,5),false);
 w=observe(w,'a',fix(300000),[],300000);
 assert.equal(due(w,5),true);
 assert.equal(due(observe({...w,dismissed:true},'a',fix(310000),[],310000),5),false);
 assert.equal(due(observe(w,'b',fix(310000),[],310000),5),false);
 assert.equal(due(observe(w,'a',{...fix(310000),latitude:7.001},[],310000),5),false);
});
test('planned stops, stale, invalid, duplicate and interrupted fixes do not trigger a check',()=>{
 const w=observe(undefined,'a',fix(0),[],0);
 assert.equal(observe(w,'a',fix(10000),[point],10000),undefined);
 assert.equal(observe(w,'a',fix(0),[],31000),undefined);
 assert.equal(observe(w,'a',undefined,[],1),undefined);
 assert.equal(observe(w,'a',{...fix(1),latitude:NaN},[],1),undefined);
 assert.equal(observe(w,'a',fix(9000),[],1),undefined);
 assert.equal(due(observe(w,'a',fix(0),[],20000),3),false);
 assert.equal(due(observe(w,'a',fix(300000),[],300000),3),false);
});
