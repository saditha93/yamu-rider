import {verifyEmailCode} from './emailAccess';
import {authenticatePasskey} from './passkeys';
import {localized} from './Language';
import { disconnectPush } from './RideAlerts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { enable, disable, readPreference, sensor, verifyDevice } from './biometrics';
import { needsLock, nextScreen } from './biometricPolicy';
import { accessEvents, auth, request } from './client';
import { AccessDenied, recoveryAction, verifyAccess, type Access, type SessionCheck } from './sessionRecovery';

export function useSession(role: 'rider' | 'driver') {
  const [access, setAccess] = useState<Access>('checking');
  const [retryCheck, setRetryCheck] = useState<SessionCheck>('auth');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [notice, setNotice] = useState('');
  const identity = useRef('');
  const unlocked = useRef('');
  const leftAt = useRef<number | null>(null);
  const resetFor = useRef('');
  const protectedAccount = useRef(false);
  const prompting = useRef(false);
  const generation = useRef(0);
  const clearing = useRef(false);
  const checking = useRef(false);
  const blocked = useRef(false);
  const ready = useRef(false);

  const signOut = useCallback(async (message = '') => {
    if (!auth || clearing.current) return;
    clearing.current = true;
    ready.current = false;
    protectedAccount.current = false;
    unlocked.current = '';
    identity.current = '';
    setEnabled(false);
    setNotice('');
    blocked.current = true;
    generation.current++;
    setAccess('clearing');
    setBusy(false);
    try {
      await disconnectPush();
      await auth.auth.signOut({ scope: 'local' });
      // A network error revoking the remote session is safe only if local
      // removal succeeded. Never reopen the previous user's ride on failure.
      const { data, error } = await auth.auth.getSession();
      if (error || data.session) throw Error();
      blocked.current = false;
      setError(message);
      setAccess('login');
    } catch {
      setAccess('clearFailed');
    } finally { clearing.current = false; }
  }, []);

  const restore = useCallback(async () => {
    if (!auth || checking.current || clearing.current || blocked.current) return;
    const ticket = ++generation.current;
    checking.current = true;
    let check: SessionCheck = 'auth';
    try {
      const { data, error } = await auth.auth.getSession();
      if (generation.current !== ticket) return;
      if (error) throw error;
      if (!data.session) { setAccess('login'); return; }
      const id = data.session.user.id;
      check = 'device';
      const [preference, method] = await Promise.all([readPreference(id), sensor()]);
      if (generation.current !== ticket) return;
      identity.current = id;
      setLabel(method);
      protectedAccount.current = preference === 'enabled';
      setEnabled(protectedAccount.current);
      const screen = nextScreen(preference, !!method, unlocked.current === id);
      if (screen === 'locked') { ready.current = false; setAccess('locked'); return; }
      check = 'account';
      await verifyAccess(role, () => request('me'));
      if (generation.current === ticket) {
        ready.current = screen === 'ready';
        setAccess(screen);
      }
    } catch (failure) {
      if (generation.current !== ticket) return;
      if (recoveryAction(failure) === 'clear' && failure instanceof AccessDenied) await signOut(failure.message);
      else if (!ready.current) {
        setRetryCheck(check);
        setAccess('retry');
      }
    } finally { checking.current = false; }
  }, [role, signOut]);

  useEffect(() => {
    if (!auth) return;
    const client = auth.auth;
    const rejected = (reason: AccessDenied) => { void signOut(reason.message); };
    accessEvents.add(rejected);
    const { data: { subscription } } = client.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT' && !clearing.current) {
        void disconnectPush();
        generation.current++;
        ready.current = false;
        identity.current = unlocked.current = '';
        setEnabled(false);
        setNotice('');
        setAccess('login');
        setError(localized('authError'));
      }
    });
    if (AppState.currentState !== 'background') void client.startAutoRefresh();
    const lifecycle = AppState.addEventListener('change', state => {
      if (state === 'active') {
        const relock = needsLock(leftAt.current, Date.now()) && protectedAccount.current && !!unlocked.current;
        if (relock) {
          ready.current = false;
          unlocked.current = '';
          generation.current++;
          setAccess('locked');
        }
        leftAt.current = null;
        setHidden(false);
        void client.startAutoRefresh();
        if (!relock && !prompting.current) void restore();
      } else {
        if (state === 'background') {
          leftAt.current ??= Date.now();
          setHidden(true);
        }
        void client.stopAutoRefresh();
      }
    });
    void restore();
    return () => {
      generation.current++;
      checking.current = false;
      subscription.unsubscribe();
      lifecycle.remove();
      accessEvents.delete(rejected);
      void client.stopAutoRefresh();
    };
  }, [restore, signOut]);

  useEffect(() => {
    if (access !== 'retry') return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void restore();
    }, 10000);
    return () => clearInterval(timer);
  }, [access, restore]);

  const biometric = useCallback(async (action: 'unlock' | 'enable' | 'disable' | 'skip') => {
    const id = identity.current;
    if (!id || prompting.current || clearing.current) return;
    const ticket = generation.current;
    const stale = () => ticket !== generation.current || AppState.currentState === 'background';
    prompting.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (action === 'unlock' || action === 'disable') {
        if (!await verifyDevice(id)) {
          setNotice('Biometrics changed or are unavailable. Sign in with your password.');
          return;
        }
      }
      if (stale()) return;
      if (action === 'enable') await enable(id);
      if (action === 'disable' || action === 'skip') await disable(id);
      if (stale()) return;
      const active = action === 'enable' || action === 'unlock';
      unlocked.current = active ? id : '';
      protectedAccount.current = active;
      setEnabled(active);
      if (action === 'unlock') {
        setAccess('checking');
        checking.current = false;
        await restore();
      } else { ready.current = true; setAccess('ready'); }
    } catch {
      setNotice('Could not verify your identity. Try again or use your password.');
    } finally {
      prompting.current = false;
      setBusy(false);
    }
  }, [restore]);

  useEffect(() => {
    if (access === 'locked' && label && !hidden && !notice) void biometric('unlock');
  }, [access, label, hidden, biometric]);

  async function completeSignIn(authenticate:()=>Promise<boolean>) {
    if (!auth || busy || checking.current || clearing.current) return;
    setBusy(true);
    setError('');
    checking.current = true;
    try {
      if(!await authenticate())return;
      const id = (await auth.auth.getSession()).data.session?.user.id;
      if (!id) throw Error();
      if (resetFor.current === id) await disable(id);
      resetFor.current = '';
      unlocked.current = id;
      checking.current = false;
      setAccess('checking');
      await restore();
    } catch {
      await signOut(localized('sessionSaveError'));
    } finally {
      checking.current = false;
      setBusy(false);
    }
  }

  async function signIn(email:string,password:string){
    if(!auth)return;
    const client=auth.auth;
    await completeSignIn(async()=>{
      const {error}=await client.signInWithPassword({email:email.trim(),password});
      if(error)setError(error.code==='invalid_credentials'?localized('credentials'):localized('signInError'));
      return !error;
    });
  }

  async function verifyRecovery(email:string,token:string){
    if(!auth)return;
    const client=auth.auth;
    await completeSignIn(async()=>{
      const {error}=await verifyEmailCode(client,email,token);
      if(error){setError(localized('phoneCodeError'));return false;}
      let needsRole = false;
      try {
        const me = await request<{ role?: string; roles?: string[] }>('me');
        if (me.role !== role && !me.roles?.includes(role)) needsRole = true;
      } catch (err) {
        if (err instanceof AccessDenied) needsRole = true;
      }
      if (needsRole) {
        const fallbackName = email.trim().split('@')[0].replace(/[^a-zA-Z0-9 ]+/g, ' ').trim().slice(0, 40) || 'Yamu Rider';
        try { await request('account/register', { role, name: fallbackName.length >= 2 ? fallbackName : 'Yamu Rider' }); }
        catch {}
      }
      return true;
    });
  }

  async function verifyEmailRegistration(email:string,token:string,name?:string){
    if(!auth||!name)return;
    await completeSignIn(async()=>{
      const {error}=await verifyEmailCode(auth!.auth,email,token);
      if(error){setError(localized('phoneCodeError'));return false;}
      for(let attempt=0;attempt<2;attempt++){
        try{await request('account/register',{role,name});return true;}
        catch(err){
          if(err instanceof AccessDenied||attempt===1){await signOut(localized('registrationError'));return false;}
          await new Promise(resolve=>setTimeout(resolve,1200));
        }
      }
      return false;
    });
  }

  async function verifyPhone(phone:string,token:string,name?:string){
    if(!auth)return;
    const client=auth.auth;
    await completeSignIn(async()=>{
      const {error}=await client.verifyOtp({phone,token,type:'sms'});
      if(error){setError(localized('phoneCodeError'));return false;}
      if(name){
        try{await request('account/register',{role,name});}
        catch{await signOut(localized('registrationError'));return false;}
      }
      return true;
    });
  }
  async function signInWithPasskey(){
    await completeSignIn(async()=>{
      try{
        if(await authenticatePasskey())return true;
      }catch{}
      setError(localized('passkeyError'));
      return false;
    });
  }

  function usePassword() {
    resetFor.current = identity.current;
    void signOut('Sign in to reset biometric unlock on this device.');
  }
  return {usePassword, access, retryCheck, error, busy, signIn, signInWithPasskey, verifyPhone, verifyEmailRegistration, verifyRecovery, signOut, restore, biometric, label, enabled, notice, hidden};
}
