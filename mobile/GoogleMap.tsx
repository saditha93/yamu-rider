import { useEffect, useRef } from 'react';
import { Platform, View, Text } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';

export const googleMapsEnabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_GOOGLE_MAPS === '1';
export function GoogleMap({center,pickup,dropoff,driver,stops=[],choose,follow=false,focus,height=275}: {
  stops?:LatLng[]; center:LatLng; pickup?:LatLng; dropoff?:LatLng; driver?:LatLng;
  choose?:(point:LatLng)=>void; follow?:boolean; focus?:LatLng; height?:number;
}) {
  const map=useRef<MapView>(null);
  useEffect(()=>{
    if(follow && driver) map.current?.animateCamera({center:driver});
  },[follow,driver?.latitude,driver?.longitude]);
  useEffect(()=>{if(focus)map.current?.animateCamera({center:focus}, {duration:300});},[focus?.latitude,focus?.longitude]);
  if(!googleMapsEnabled) return null;
  return <View style={{height,borderRadius:16,overflow:'hidden'}}>
    <MapView ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}}
      initialRegion={{...center,latitudeDelta:0.04,longitudeDelta:0.04}}
      onPress={e=>choose?.(e.nativeEvent.coordinate)} toolbarEnabled={false}
      mapType="standard" accessibilityLabel="Google Maps">
      {pickup && <Marker coordinate={pickup} title="Pickup" pinColor="#104b41"/>}
      {stops.map((stop,index)=><Marker key={index} coordinate={stop} title={'Stop '+(index+1)} pinColor="#db9e19"/>)}
      {dropoff && <Marker coordinate={dropoff} title="Drop-off" pinColor="#af4e18"/>}
      {driver && <Marker coordinate={driver} title="Driver" pinColor="#ffbc36"/>}
    </MapView>
    <Text style={{backgroundColor:'white',textAlign:'center',fontSize:12}}>Google Maps · {driver?'Driver location':'Pickup and drop-off'}</Text>
  </View>;
}
