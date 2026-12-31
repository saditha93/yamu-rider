import {test} from 'node:test';
import assert from 'node:assert/strict';
import {receiptState} from './receipt.ts';

test('only completed cash collections count as cash',()=>{
 const trip={status:'completed',cashRecordedAt:'2026-12-01T08:00:00Z',paymentMethod:'cash'};
 assert.equal(receiptState(trip),'cash');
 for(const change of [{status:'cancelled'},{cashRecordedAt:null},{paymentMethod:undefined}]){
   assert.equal(receiptState({...trip,...change}),'unconfirmed');
 }
 for(const paymentMethod of ['wallet','card','lankaqr']){
   for(const paymentStatus of ['paid','failed','refunded','pending',null]){
     assert.equal(receiptState({...trip,paymentMethod,paymentStatus}),paymentStatus??'pending');
   }
 }
});

import ts from 'typescript';
import {readFileSync} from 'node:fs';
test('sharing includes itemized totals, status and no private trip data',async()=>{
 const ui=readFileSync('Ui.tsx','utf8');
 const source=ui.slice(ui.indexOf('const receiptTime'),ui.indexOf('const receiptStyles'));
 const js=ts.transpile(source,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX});
 const element=(_,props)=>props;
 const messages=[];
 const exports={};
 const env={exports,require:()=>({jsx:element,jsxs:element}),useLanguage:()=>({t:k=>k}),
   receiptState,fare:n=>'LKR '+(n/100).toFixed(2),Share:{share:p=>messages.push(p.message)},
   Text:'Text',Icon:'Icon',View:'View',Button:'Button',styles:{},receiptStyles:{}};
 Function(...Object.keys(env),js)(...Object.values(env));
 const trip={status:'completed',paymentMethod:'card',paymentStatus:'refunded',cashRecordedAt:'2026-12-01T08:00:00Z',
  originalFareMinor:120000,fareMinor:110000,waitingMinor:20000,discountMinor:10000,tipMinor:5000,
  id:'PRIVATE-ID',pickup:'PRIVATE-HOME',dropoff:'PRIVATE-OFFICE',guestName:'PRIVATE-NAME'};
 const sheet=exports.FareReceipt({trip});
 assert.equal(messages.length,0);
 sheet.children.at(-1).onPress();
 assert.equal(messages.length,1);
 const message=messages[0];
 assert.match(message,/flowCard · receiptRefunded/);
 assert.match(message,/receiptFare  LKR 1000.00/);
 assert.match(message,/receiptWait  LKR 200.00/);
 assert.match(message,/discount  −LKR 100.00/);
 assert.match(message,/receiptTotal  LKR 1150.00/);
 assert.doesNotMatch(message,/PRIVATE|cashReceived/);
});

import {canEditTip} from './receipt.ts';
test('digital tips close when checkout starts, wallet tips remain editable',()=>{
 for(const paymentMethod of ['card','lankaqr']){
   for(const paymentStatus of ['pending','paid','refunded'])assert.equal(canEditTip({paymentMethod,paymentStatus}),false);
   assert.equal(canEditTip({paymentMethod,paymentStatus:'failed'}),true);
   assert.equal(canEditTip({paymentMethod}),true);
 }
 assert.equal(canEditTip({paymentMethod:'wallet',paymentStatus:'paid'}),true);
});
