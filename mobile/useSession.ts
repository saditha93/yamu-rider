import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { accessEvents, auth, request } from './client';
import { AccessDenied, recoveryAction, verifyAccess, type Access } from './sessionRecovery';

export function useSession(role: 'rider' | 'driver') {
  const [access, setAccess] = useState<Access>('checking');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const clearing = useRef(false);
  const checking = useRef(false);
  const blocked = useRef(false);

  const signOut = useCallback(async (message = '') => {
    if (!auth || clearing.current) return;
    clearing.current = true;
    blocked.current = true;
    generation.current++;
    setAccess('clearing');
    setBusy(false);
    try {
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
    try {
      const { data, error } = await auth.auth.getSession();
      if (generation.current !== ticket) return;
      if (error) throw error;
      if (!data.session) { setAccess('login'); return; }
      await verifyAccess(role, () => request('me'));
      if (generation.current === ticket) setAccess('ready');
    } catch (failure) {
      if (generation.current !== ticket) return;
      if (recoveryAction(failure) === 'clear' && failure instanceof AccessDenied) await signOut(failure.message);
      else setAccess('retry');
    } finally { checking.current = false; }
  }, [role, signOut]);

  useEffect(() => {
    if (!auth) return;
    const client = auth.auth;
    const rejected = (reason: AccessDenied) => { void signOut(reason.message); };
    accessEvents.add(rejected);
    const { data: { subscription } } = client.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT' && !clearing.current) {
        generation.current++;
        setAccess('login');
        setError('Your session ended. Please sign in again.');
      }
    });
    if (AppState.currentState !== 'background') void client.startAutoRefresh();
    const lifecycle = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void client.startAutoRefresh();
        void restore();
      } else void client.stopAutoRefresh();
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

  async function signIn(email: string, password: string) {
    if (!auth || busy || checking.current || clearing.current) return;
    setBusy(true);
    setError('');
    checking.current = true;
    try {
      const { error } = await auth.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setError(error.code === 'invalid_credentials' ? 'Check your email and password.'
          : 'Could not sign in. Check your connection and try again.');
        return;
      }
      checking.current = false;
      setAccess('checking');
      await restore();
    } catch {
      await signOut('Could not save your session on this device. Please try again.');
    } finally {
      checking.current = false;
      setBusy(false);
    }
  }
  return {access, error, busy, signIn, signOut, restore};
}
