import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstFix,asPoint,confirmedFix} from './freshFix.ts';
const good=()=>({timestamp:Date.now(),coords:{latitude:7,longitude:81,accuracy:10}});
const stall=()=>new Promise(()=>{});
test('GPS rejects implausible coordinates, accuracy and clock skew',()=>{
  const p=good();
  for(const override of [{accuracy:null},{accuracy:101},{accuracy:-1},{accuracy:NaN},{latitude:Infinity},{longitude:181}]){
    assert.equal(asPoint({...p,coords:{...p.coords,...override}}),undefined);
  }
  for(const age of [25001,-5001,NaN])assert.equal(asPoint({...p,timestamp:p.timestamp-age},p.timestamp),undefined);
  assert.equal(asPoint(p,p.timestamp+25000).capturedAt,p.timestamp);
});
test('one deadline covers a stuck permission check and both providers',async()=>{
  let calls=0;
  for(const permission of [stall,async()=>false,async()=>{throw Error()}]){
    assert.equal(await firstFix(permission,[async()=>{calls++;return good()}],15),undefined);
  }
  assert.equal(calls,0);
  assert.equal(await firstFix(async()=>true,[stall,stall],15),undefined);
});
test('native or cached fixes can win independently despite stale data and provider errors',async()=>{
  const p=good();
  for(const other of [stall,async()=>null,async()=>{throw Error()},async()=>({...p,timestamp:1})]){
    for(const sources of [[other,async()=>p],[async()=>p,other]]){
      assert.deepEqual(await firstFix(async()=>true,sources,100),asPoint(p));
    }
  }
});
test('SOS confirmation discards expired previews and never blocks on a stalled GPS',async()=>{
 const current=asPoint(good());
 const old={...current,capturedAt:Date.now()-45000};
 assert.deepEqual(await confirmedFix(Promise.resolve(old),async()=>current),current);
 assert.equal(await confirmedFix(stall(),stall,10),undefined);
 assert.equal(await confirmedFix(Promise.resolve(undefined),stall,10),undefined);
 assert.equal(await confirmedFix(Promise.resolve(current),stall,10),current);
});
