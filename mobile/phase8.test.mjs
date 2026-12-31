import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';

function loadFunctions(file,start,end,functions){
  const source=readFileSync(new URL(file,import.meta.url),'utf8');
  const from=source.indexOf(start),to=source.indexOf(end,from);
  assert.ok(from>=0&&to>from);
  const js=ts.transpile(source.slice(from,to),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  return Function('exports',js+';return {'+functions+'};')({});
}

test('all languages preserve named values and provide non-empty copy',()=>{
  const {messages,translate}=loadFunctions('Language.tsx','const messages=', 'let currentLanguage','messages,translate');
  const vars=s=>s.match(/[{]\w+[}]/g)?.sort()??[];
  for(const [id,values] of Object.entries(messages)){
    assert.equal(values.length,3,id);
    for(const language of ['si','ta']){
      const text=translate(language,id);
      assert.ok(text.trim(),id);
      assert.match(text,language==='si'?/[\u0D80-\u0DFF]/u:/[\u0B80-\u0BFF]/u,id);
      assert.deepEqual(vars(text),vars(values[0]),id);
    }
  }
});

test('decoded road and animated dash points follow both legs of a turn',()=>{
  const {decodeRoute,routeDashes}=loadFunctions('GoogleMap.tsx','export function decodeRoute','function mapCategory','decodeRoute,routeDashes');
  assert.equal(decodeRoute('???'),undefined);
  const road=decodeRoute('???_ibE_ibE?');
  assert.equal(road.length,3);
  for(let frame=0;frame<20;frame++){
    const dashes=routeDashes(road,frame/20);
    assert.ok(dashes.length>0);
    for(const point of dashes.flat())assert.ok(point.latitude===0||point.longitude===1);
  }
});

test('screen labels use localized copy except brand names and units',()=>{
  const exceptions=new Set(['+LKR','SLST (LKR)','Yamu Wallet']);
  const dir=new URL('.',import.meta.url);
  const missing=[];
  for(const file of readdirSync(dir).filter(name=>name.endsWith('.tsx'))){
    const source=ts.createSourceFile(file,readFileSync(new URL(file,dir),'utf8'),ts.ScriptTarget.Latest,true);
    function visit(node){
      if(ts.isJsxText(node)){
        const text=node.text.replace(/&(ldquo|rdquo);/g,'').trim();
        if(/[a-zA-Z]{3}/.test(text)&&!exceptions.has(text))missing.push(file+' '+text);
      }
      ts.forEachChild(node,visit);
    }
    visit(source);
  }
  assert.deepEqual(missing,[]);
});

test('package catalogue translates without replacing operator edits',()=>{
  const {messages,translate}=loadFunctions('Language.tsx','const messages=', 'let currentLanguage','messages,translate');
  const source=readFileSync(new URL('Language.tsx',import.meta.url),'utf8');
  const js=ts.transpile(source.slice(source.indexOf('const packageKeys=')),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  for(const lang of ['si','ta']){
    const label=Function('exports','messages','localized',js+';return packageLabel;')({},messages,id=>translate(lang,id));
    for(const key of ['pkgCity','pkgHalf','pkgReturn']){
      assert.equal(label('Standard · '+messages[key][0]),'Standard · '+translate(lang,key));
      assert.equal(label(messages[key+'Info'][0]),translate(lang,key+'Info'));
      assert.equal(label(messages[key][0]+' Plus'),messages[key][0]+' Plus');
    }
  }
});

test('Ride calling asks before dialing, keeps codes out of phone history and distinguishes support',()=>{
 const source=readFileSync(new URL('RideCall.ts',import.meta.url),'utf8');
 const js=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
 const calls=[],alerts=[],exports={};
 Function('exports','require',js)(exports,id=>id==='react-native'?{
   Alert:{alert:(...args)=>alerts.push(args)},Linking:{openURL:async url=>calls.push(url)}
 }:{localized:key=>key});
 const ask=exports.confirmRideCall;
 const proxy={mode:'masked_proxy',privacyMasked:true,dialNumber:'+15005550006',pin:'456123',expiresAt:new Date(Date.now()+90000).toISOString()};
 ask(proxy);
 assert.equal(calls.length,0);
 assert.equal(alerts[0][0],'voicePrivate');
 assert.match(alerts[0][1],/456123/);
 alerts[0][2][1].onPress();
 assert.deepEqual(calls,['tel:+15005550006']);
 ask({mode:'support',privacyMasked:false,dialNumber:'+94112009268'});
 assert.equal(alerts.at(-1)[0],'voiceSupport');
 alerts.at(-1)[2][1].onPress();
 assert.equal(calls[1],'tel:+94112009268');
 for(const change of [{expiresAt:'2001-01-01'},{mode:'relay'},{pin:undefined},{dialNumber:'+94700000001;123'},{mode:'unavailable'}]){
  ask({...proxy,...change});
  assert.equal(alerts.at(-1)[1],'voiceChat');
 }
 assert.equal(calls.length,2);
});

test('route swap moves names and pins together and cannot overwrite the third stop',()=>{
 const {swapRoute,addStop}=loadFunctions('PinMap.tsx','export function swapRoute','type Suggestion =','swapRoute,addStop');
 const a={latitude:6,longitude:80},b={latitude:7,longitude:81};
 const draft={tripMode:'one_way',pins:{pickup:a,dropoff:b},labels:{pickupLabel:'A',dropoffLabel:'B'},stops:[a,b,a]};
 const swapped=swapRoute(draft);
 assert.equal(swapped.pins.pickup,b);
 assert.equal(swapped.labels.pickupLabel,'B');
 assert.deepEqual(swapRoute(swapped),draft);
 assert.equal(swapped.stops,draft.stops);
 assert.equal(addStop(draft,b),draft.stops);
 assert.deepEqual(addStop({...draft,stops:[a]},b),[a,b]);
 const back={...draft,tripMode:'return'};
 assert.equal(swapRoute(back),back);
 assert.deepEqual(addStop(back,b),[b]);
});
