import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source=readFileSync('App.tsx','utf8');
const rider=source.includes('const uncertainQuote=');
const block=source.slice(source.indexOf('const refresh = useCallback'),source.indexOf('const retryRefresh='));
function screen(request,initial){
 const ride={current:initial};
 const state={ride,stale:false,modal:true};
 const bindings={
   useCallback:f=>f,request,ride,pending:{current:false},generation:{current:0},
   uncertainQuote:{current:rider?'mine':undefined},additional:{current:true},
   setConfirmPickupOpen:v=>state.modal=v,setError:()=>{},setLoaded:()=>{},
   setStale:v=>state.stale=v,setMaxRides:()=>{},setActiveRides:()=>{},setOffers:()=>{},
   apply:v=>ride.current=v,clearAssignment:()=>ride.current=undefined,retryRefresh:()=>state.retry=true,
 };
 state.refresh=Function(...Object.keys(bindings),ts.transpile(block,{target:ts.ScriptTarget.ES2022})+';return refresh;')(...Object.values(bindings));
 return state;
}
const signal=new AbortController().signal;
const trip={id:'selected',status:'assigned',quoteId:'mine'};
test('restart restores the right booking without waiting for optional services',async()=>{
 const calls=[];
 const state=screen(async path=>{
   calls.push(path);
   return rider?{trip:{id:'other'},trips:[{id:'other',quoteId:'theirs'},trip]}:{trip};
 });
 await state.refresh(signal);
 assert.deepEqual(calls,['trips/active']);
 assert.equal(state.ride.current,trip);
 if(rider)assert.equal(state.modal,false);
});
test('disconnect retains last trip and a fresh read recovers completion',async()=>{
 let offline=true;
 const state=screen(async path=>{
   if(offline)throw Error();
   if(path==='trips/active')return {trips:[]};
   if(path==='trips/selected')return {...trip,status:'completed'};
   throw Error();
 },trip);
 assert.equal(await state.refresh(signal),false);
 assert.equal(state.stale,true);
 assert.equal(state.ride.current,trip);
 offline=false;
 await state.refresh(signal);
 assert.equal(state.ride.current.status,'completed');
 assert.equal(state.stale,false);
});
test('late response cannot replace changed trip selection',async()=>{
 let resolve;
 const state=screen(()=>new Promise(done=>resolve=done),trip);
 const read=state.refresh(signal);
 state.ride.current={id:'new'};
 resolve(rider?{trips:[trip]}:trip);
 await read;
 assert.equal(state.ride.current.id,'new');
});

test('an assigned ride refreshes arrival without awaiting catalogue or card services',async()=>{
 const paths=[];
 const arrived={...trip,status:'arrived'};
 const state=screen(async path=>{
   paths.push(path);
   return {trips:[arrived]};
 },trip);
 await state.refresh(signal);
 assert.deepEqual(paths,['trips/active']);
 assert.equal(state.ride.current.status,'arrived');
});
