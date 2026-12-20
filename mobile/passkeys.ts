import {Passkey} from 'react-native-passkey';
import {auth} from './client';

export function supportsPasskeys(){
  return process.env.EXPO_PUBLIC_PASSKEYS==='1' && !!process.env.EXPO_PUBLIC_PASSKEY_RP_ID && Passkey.isSupported();
}

export async function authenticatePasskey(){
  if(!auth||!supportsPasskeys())return false;
  const start=await auth.auth.passkey.startAuthentication();
  if(start.error)throw start.error;
  const {rpId,allowCredentials,extensions:_,...options}=start.data.options;
  if(!rpId||rpId!==process.env.EXPO_PUBLIC_PASSKEY_RP_ID)throw new Error('Unexpected passkey domain.');
  const native=await Passkey.get({...options,rpId,allowCredentials:allowCredentials?.map(({id,type})=>({id,type}))});
  const credential={id:native.id,rawId:native.rawId??native.id,response:native.response,type:'public-key' as const,clientExtensionResults:{}};
  const result=await auth.auth.passkey.verifyAuthentication({challengeId:start.data.challenge_id,credential});
  if(result.error)throw result.error;
  return !!result.data.session;
}

export async function enrollPasskey(){
  if(!auth||!supportsPasskeys())return false;
  const start=await auth.auth.passkey.startRegistration();
  if(start.error)throw start.error;
  const {rp,excludeCredentials,extensions:_,...options}=start.data.options;
  if(!rp.id||rp.id!==process.env.EXPO_PUBLIC_PASSKEY_RP_ID)throw new Error('Unexpected passkey domain.');
  const native=await Passkey.create({...options,rp:{...rp,id:rp.id},excludeCredentials:excludeCredentials?.map(({id,type})=>({id,type}))});
  const credential={id:native.id,rawId:native.rawId,response:native.response,type:'public-key' as const,clientExtensionResults:{}};
  const result=await auth.auth.passkey.verifyRegistration({challengeId:start.data.challenge_id,credential});
  if(result.error)throw result.error;
  return true;
}
