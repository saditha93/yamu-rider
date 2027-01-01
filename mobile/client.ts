import {isEnglish,localized} from './Language';
import 'react-native-url-polyfill/auto';
import { createClient, type Session } from '@supabase/supabase-js';

import * as SecureStore from 'expo-secure-store';
import { sessionStorage } from './sessionStorage';
import { AccessDenied, fetchWithSessionDeadline } from './sessionRecovery';

const apiUrl = process.env.EXPO_PUBLIC_API_URL;
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const auth = apiUrl && supabaseUrl && publishableKey
  ? createClient(supabaseUrl, publishableKey, { global: { fetch: fetchWithSessionDeadline }, auth: { storage: sessionStorage(SecureStore),
      experimental: { passkey: process.env.EXPO_PUBLIC_PASSKEYS==='1' }, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
  : undefined;

export const accessEvents = new Set<(reason: AccessDenied) => void>();

export async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  if (!auth || !apiUrl) throw new Error('This build needs its sign-in and API configuration.');
  const { data } = await auth.auth.getSession();
  const session: Session | null = data.session;
  if (!session) throw new Error(localized('authError'));
  const timeout = new AbortController();
  const abort = () => timeout.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, path === 'account/register' || path === 'me' ? 15000 : 8000);
  try {
    const url = new URL('/v1/' + path, apiUrl);
    const headers: Record<string, string> = {
      Authorization: 'Bearer ' + session.access_token,
      'x-yamu-role': 'rider',
    };
    if (url.origin === 'https://api-staging.yamu.taxi') {
      // Vercel validates the staging account before forwarding the request to Yamu.
      headers['x-vercel-trusted-oidc-idp-token'] = session.access_token;
    }
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(url.href, {
      method: body ? 'POST' : 'GET',
      signal: timeout.signal,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if ((response.status === 401 || response.status === 403) && !signal?.aborted) {
      const current = await auth.auth.getSession();
      if (current.data.session?.access_token === session.access_token && !signal?.aborted) {
        const denied = new AccessDenied(localized('authError'));
        if (path !== 'me' && path !== 'account/register') accessEvents.forEach(listener => listener(denied));
        throw denied;
      }
    }
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error(localized('connection'));
    }
    const result = await response.json();
    if (!response.ok) {
      const message=typeof result.message==='string'?result.message:'';
      const translated=message==='Route exceeds package duration.'?localized('packageTooLong'):
        message==='Package unavailable. Choose another package.'?localized('packageUnavailable'):response.status===429?localized('tooManyRequests'):result.code==='ROAD_LIMIT'?localized('roadLimit'):result.code==='ADDRESS_LIMIT'?localized('addressLimit'):
        message.startsWith('Road fare unavailable')?localized('roadError'):/\bPIN\b/i.test(message)?localized('invalidPin'):response.status===400?localized('badInput'):
        response.status===404?localized('notFound'):response.status===409?localized('refreshTrip'):
        response.status>=500?localized('connection'):localized('failed');
      throw Object.assign(new Error(isEnglish()&&message?message:translated),{code:result.code,status:response.status});
    }
    return result;
  } catch(error) {
    if(!signal?.aborted&&(error instanceof TypeError||error instanceof Error&&error.name==='AbortError'))throw new Error(localized('connection'));
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export type Trip = {
  dispatchRound?:number;
  originalFareMinor?:number;discountMinor?:number;promotionCode?:string;
  guestName?: string;
  arrivedAt?:string;
  pickupPolicy?:{free_minutes:number;no_show_minutes:number;wait_minor:number;cancel_minor:number};
  waitingMinor?:number;
  cancellationMinor?:number;
  categoryCode?:string;categoryName?:string;
  completedStops?: number;
  mapDetails?: {routeId?:string;packageId?:string;encodedPolyline?:string; pickup:{latitude:number;longitude:number};dropoff:{latitude:number;longitude:number};stops?:{latitude:number;longitude:number}[]};
  pickupAt?: string;
  searchUntil?: string; serverTime?: string; cancellationReason?: string;
  pickupIdentity?: { name: string; plate: string; colour: string; vehicle: string };
  driverLocation?: { latitude: number; longitude: number; capturedAt: string };
  id: string; pickup: string; dropoff: string; fareMinor: number; tipMinor?: number; paymentMethod?: 'cash' | 'lankaqr' | 'card' | 'wallet'; paymentStatus?: 'pending' | 'paid' | 'failed' | 'refunded'; version: number; pickupPin?: string; cashRecordedAt: string | null;
  status: 'requested' | 'assigned' | 'arrived' | 'in_progress' | 'completed' | 'cancelled';
};

export const statusLabel: Record<Trip['status'], string> = {
  requested: 'Waiting for a driver', assigned: 'Driver assigned', arrived: 'At pickup',
  in_progress: 'On the way', completed: 'Ride completed', cancelled: 'Ride cancelled',
};
export const fare = (value: number) => new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR' }).format(value / 100);
