import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { sessionStorage } from './sessionStorage.ts';
import { AccessDenied, fetchWithSessionDeadline, recoveryAction, verifyAccess } from './sessionRecovery.ts';

function mockVault() {
  const values = new Map();
  return {
    values,
    async getItemAsync(key) { return values.get(key) ?? null; },
    async setItemAsync(key, value) {
      assert.match(key, /^[\w.-]+$/);
      assert.ok(Buffer.byteLength(value) < 2048);
      values.set(key, value);
    },
    async deleteItemAsync(key) { values.delete(key); },
  };
}

test('large Unicode sessions survive a new adapter and clear on logout', async () => {
  const vault = mockVault();
  const value = '🚕සිංහලதமிழ்'.repeat(550);
  await sessionStorage(vault).setItem('login', value);
  assert.equal(await sessionStorage(vault).getItem('login'), value);
  await sessionStorage(vault).removeItem('login');
  assert.equal(vault.values.size, 0);
});

test('failed rotation preserves the last complete version and missing parts fail closed', async () => {
  const vault = mockVault();
  const storage = sessionStorage(vault);
  await storage.setItem('login', 'before');
  const interrupted = sessionStorage({ ...vault, async setItemAsync(key, value) {
    if (key.endsWith('.1')) throw Error('write interrupted');
    await vault.setItemAsync(key, value);
  }});
  await assert.rejects(interrupted.setItem('login','x'.repeat(1000)));
  assert.equal(await storage.getItem('login'), 'before');
  await storage.setItem('login', 'after');
  vault.values.delete('login.b.0');
  assert.equal(await storage.getItem('login'), null);
  assert.equal(vault.values.size, 0);
});

test('wrong role clears access and transient failures permit retry', async () => {
  for(const role of ['driver','rider']) {
    await verifyAccess(role, async () => ({role}));
    await assert.rejects(verifyAccess(role, async () => ({role: 'dispatcher'})), AccessDenied);
  }
  assert.equal(recoveryAction(new AccessDenied()),'clear');
  assert.equal(recoveryAction(new Error('offline')),'retry');
});

const key = 'sb-test-auth-token';

test('an Auth request times out and respects caller cancellation', async () => {
  const abortingFetch = (_url, {signal}) => new Promise((_, reject) => {
    const abort = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, {once:true});
  });
  await assert.rejects(fetchWithSessionDeadline('https://test.invalid', undefined, abortingFetch, 5), {name:'AbortError'});
  const caller = new AbortController();
  const pending = fetchWithSessionDeadline('https://test.invalid', {signal:caller.signal}, abortingFetch);
  caller.abort();
  await assert.rejects(pending, {name:'AbortError'});
  const response = await fetchWithSessionDeadline('https://test.invalid', undefined, async () => Response.json({ok:true}));
  assert.deepEqual(await response.json(), {ok:true});
});
const fakeSession = () => ({access_token:'test-access',refresh_token:'test-refresh',token_type:'bearer',
  expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'test-id',role:'authenticated'}});
function client(vault, fetch) {
  return createClient('https://test.invalid','public-test-key',{global:{fetch},auth:{
    storageKey:key,storage:sessionStorage(vault),persistSession:true,
    autoRefreshToken:false,detectSessionInUrl:false,
  }}).auth;
}
test('Supabase cold start restores a login without the password, offline sign-out survives restart', async () => {
  const vault = mockVault();
  const offline = async () => Response.json({message:'offline'},{status:503});
  const login = client(vault, async () => Response.json(fakeSession()));
  const {error}=await login.signInWithPassword({email:'test@example.invalid',password:'never-save-this'});
  assert.equal(error,null);
  assert.ok(![...vault.values.values()].join('').includes('never-save-this'));
  const restored=client(vault,offline);
  assert.equal((await restored.getSession()).data.session.user.id,'test-id');
  await restored.signOut({scope:'local'});
  assert.equal((await client(vault,offline).getSession()).data.session,null);
  assert.equal(vault.values.size,0);
});
test('expired sessions rotate on recovery and invalid refresh returns to login',async()=>{
  for(const valid of [true,false]) {
    const vault=mockVault();
    await sessionStorage(vault).setItem(key,JSON.stringify({...fakeSession(),expires_at:1}));
    const app=client(vault,async url=>{
      assert.match(String(url),/grant_type=refresh_token/);
      return valid ? Response.json({...fakeSession(),refresh_token:'rotated'})
        : Response.json({message:'invalid refresh token',code:'refresh_token_not_found'},{status:400});
    });
    const result=await app.getSession();
    assert.equal(result.data.session?.refresh_token,valid?'rotated':undefined);
    const stored=await sessionStorage(vault).getItem(key);
    assert.equal(stored===null,!valid);
    if(valid) assert.equal(JSON.parse(stored).refresh_token,'rotated');
  }
});

test('parallel refresh and logout cannot restore a deleted login',async()=>{
  const vault=mockVault();
  const store=sessionStorage(vault);
  const [, snapshot]=await Promise.all([store.setItem(key,'A'),store.getItem(key),store.setItem(key,'B'),store.removeItem(key)]);
  assert.equal(snapshot,'A');
  assert.equal(await store.getItem(key),null);
  assert.equal(vault.values.size,0);
});

test('temporary refresh failure keeps the saved session for later recovery', async()=>{
  const vault=mockVault();
  await sessionStorage(vault).setItem(key, JSON.stringify({...fakeSession(),expires_at:1}));
  const offline=client(vault,async()=>Response.json({message:'unavailable'},{status:503}));
  const result=await offline.getSession();
  assert.ok(result.error);
  assert.ok(await sessionStorage(vault).getItem(key));
  const online=client(vault,async()=>Response.json(fakeSession()));
  assert.equal((await online.getSession()).data.session.user.id,'test-id');
});

import { needsLock, nextScreen, biometricLabel } from './biometricPolicy.ts';

test('opt in only on enrolled devices and never bypass an existing lock if sensors disappear', () => {
  assert.equal(nextScreen(null,false,false),'ready');
  assert.equal(nextScreen(null,true,true),'offer');
  assert.equal(nextScreen('skip',true,false),'ready');
  for (const available of [true,false]) {
    assert.equal(nextScreen('enabled',available,false),'locked');
    assert.equal(nextScreen('enabled',available,true),'ready');
  }
});
test('short switches preserve trips and a minute away or clock rollback requires unlock',()=>{
  assert.equal(needsLock(null,100000),false);
  assert.equal(needsLock(100,60099),false);
  assert.equal(needsLock(100,60100),true);
  assert.equal(needsLock(200,100),true);
});
test('biometric labels follow device capabilities',()=>{
  assert.equal(biometricLabel(true,true,false),'Face ID');
  assert.equal(biometricLabel(true,false,true),'Touch ID');
  assert.equal(biometricLabel(false,false,true),'fingerprint');
  assert.equal(biometricLabel(false,true,true),'biometrics');
});

import {sendEmailCode,verifyEmailCode} from './emailAccess.ts';
test('only registration can create accounts, invalid codes do not restore access, valid codes persist',async()=>{
  const vault=mockVault(),sent=[];
  const app=client(vault,async(url,init)=>{
    const body=JSON.parse(init.body);
    if(String(url).includes('/otp')){
      sent.push([body.email,body.create_user]);
      return Response.json({});
    }
    assert.ok(String(url).includes('/verify'));
    assert.equal(body.type,'email');
    if(body.token!=='012345')return Response.json({message:'expired'},{status:403});
    return Response.json(fakeSession());
  });
  const email='qa@example.invalid';
  for(const create of [false,true])assert.equal((await sendEmailCode(app,' '+email,create)).error,null);
  assert.deepEqual(sent,[[email,false],[email,true]]);
  assert.ok((await verifyEmailCode(app,email,'000000')).error);
  assert.equal((await app.getSession()).data.session,null);
  assert.equal((await verifyEmailCode(app,email,'012345')).error,null);
  assert.equal((await client(vault,async()=>{throw Error()}).getSession()).data.session.user.id,'test-id');
});
