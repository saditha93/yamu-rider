import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const role=readFileSync('client.ts','utf8').includes("'x-yamu-role': 'driver'")?'driver':'rider';
const source=readFileSync('RideAlerts.tsx','utf8');
const js=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX});

function mount(saved,ready=true){
  const requests=[];
  let rotate,resume,cleanup,prompts=0;
  const sub={remove(){}};
  const mocks={
    './client':{auth:{auth:{getSession:async()=>({data:{session:{user:{id:'me'}}}})}},
      request:async(path,data)=>requests.push({path,...data})},
    './Language':{localized:x=>x,useLanguage:()=>({language:'si',t:x=>x})},
    'react/jsx-runtime':{jsx:()=>null,jsxs:()=>null},
    react:{useState:v=>[v,()=>{}],useRef:current=>({current}),useEffect:f=>{cleanup=f();}},
    'react-native':{Platform:{OS:'android'},AppState:{addEventListener:(_,f)=>{resume=f;return sub;}}},
    'expo-secure-store':{getItemAsync:async()=>saved,setItemAsync:async(_,v)=>{saved=v;},deleteItemAsync:async()=>{saved=null;}},
    'expo-notifications':{
      setNotificationHandler(){},AndroidImportance:{MAX:5,HIGH:4},AndroidNotificationVisibility:{PUBLIC:1},
      setNotificationChannelAsync:async()=>{},deleteNotificationChannelAsync:async()=>{},
      dismissAllNotificationsAsync:async()=>{},unregisterForNotificationsAsync:async()=>{},
      addPushTokenListener:f=>{rotate=f;return sub;},getPermissionsAsync:async()=>({granted:true}),
      requestPermissionsAsync:async()=>{prompts++;return {granted:true};},
      getDevicePushTokenAsync:async()=>({data:'current'}),
    },
  };
  const api={};
  Function('exports','require','process',js)(api,k=>mocks[k],{env:{EXPO_PUBLIC_ANDROID_PUSH:'1'}});
  api.useRideAlerts(role,ready);
  return {requests,rotate,resume,cleanup,disconnect:api.disconnectPush,prompts:()=>prompts};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('signed-in shell refreshes opted-in device, rotates and disconnects without opening profile',async()=>{
  const app=mount(JSON.stringify({account:'me',token:'old'}));
  await flush();
  assert.deepEqual(app.requests,[{path:'push/register',role,language:'si',previous:'old',token:'current'}]);
  app.rotate({type:'android',data:'replacement'});
  await flush();
  assert.equal(app.requests[1].previous,'current');
  await app.disconnect();
  app.resume('active');
  await flush();
  assert.deepEqual(app.requests.at(-1),{path:'push/remove',token:'replacement'});
  assert.equal(app.prompts(),0);
  app.cleanup();
});
test('locked, new and switched accounts never silently opt in',async()=>{
  for(const app of [mount(JSON.stringify({account:'me',token:'old'}),false),mount(null),mount(JSON.stringify({account:'other',token:'old'}))]){
    await flush();
    assert.deepEqual(app.requests,[]);
    assert.equal(app.prompts(),0);
    app.cleanup?.();
  }
});
