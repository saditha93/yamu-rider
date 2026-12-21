import type {SupabaseClient} from '@supabase/supabase-js';

type EmailClient=Pick<SupabaseClient['auth'],'signInWithOtp'|'verifyOtp'>;
export function sendEmailCode(client:EmailClient,email:string,registration:boolean){
  return client.signInWithOtp({email:email.trim(),options:{shouldCreateUser:registration}});
}
export function verifyEmailCode(client:EmailClient,email:string,token:string){
  return client.verifyOtp({email:email.trim(),token:token.trim(),type:'email'});
}
