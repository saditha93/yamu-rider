import {Alert,Linking} from 'react-native';
import {localized as t} from './Language';

export type RideCall={mode:string;privacyMasked:boolean;dialNumber:string;pin?:string;expiresAt?:string};

export function confirmRideCall(call:RideCall){
 const unavailable=()=>Alert.alert(t('voiceOptions'),t('voiceChat'));
 const masked=call.mode==='masked_proxy'&&call.privacyMasked;
 const support=call.mode==='support'&&call.privacyMasked===false;
 const valid=()=>masked?(/^\+[1-9]\d{7,14}$/.test(call.dialNumber)&&/^\d{6}$/.test(call.pin??'')&&
    Date.parse(call.expiresAt??'')>Date.now()):support&&/^\+94[1-9]\d{8}$/.test(call.dialNumber);
 if(!valid())return unavailable();
 const message=masked?t('voicePin')+'\n\n'+call.pin:t('voiceNotice');
 Alert.alert(t(masked?'voicePrivate':'voiceSupport'),message+'\n\n'+call.dialNumber,[
  {text:t('uiCancel'),style:'cancel'},
  {text:t('voiceDial'),onPress:()=>{
    if(!valid())return unavailable();
    void Linking.openURL('tel:'+call.dialNumber).catch(unavailable);
  }},
 ]);
}
