import {categoryAccents,palette,vehicleSprites} from './HeritageAssets';
import {SvgXml} from 'react-native-svg';
import {MapLoading,useMotion} from './Design';
import { useEffect, useMemo, useRef, useState } from 'react';
import {useLanguage} from './Language';
import { Platform, View, Pressable, Text } from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';
import { OpenMap } from './OpenMap';

export function decodeRoute(value?:string):LatLng[]|undefined{
  if(!value)return;
  const points:LatLng[]=[];
  let index=0,latitude=0,longitude=0;
  function delta(){
    let result=0,shift=0;
    while(index<value!.length&&shift<=30){
      const byte=value!.charCodeAt(index++)-63;
      if(byte<0||byte>63)throw Error('Invalid route geometry');
      result|=(byte&31)<<shift;
      if(byte<32)return result&1?~(result>>1):result>>1;
      shift+=5;
    }
    throw Error('Invalid route geometry');
  }
  try{
    while(index<value.length){
      latitude+=delta();longitude+=delta();
      const point={latitude:latitude/1e5,longitude:longitude/1e5};
      if(Math.abs(point.latitude)>90||Math.abs(point.longitude)>180)return;
      points.push(point);
    }
    return points.length>1?points:undefined;
  }catch{return;}
}

// Draw dashes by distance along the original route; preserve every bend.
function routeDashes(points:LatLng[],phase:number){
  const lengths=points.slice(1).map((p,index)=>Math.hypot(p.latitude-points[index].latitude,(p.longitude-points[index].longitude)*Math.cos(p.latitude*Math.PI/180)));
  const total=lengths.reduce((sum,length)=>sum+length,0);
  if(total<=0)return [];
  const period=total/8;
  const offset=phase*period;
  const dashes:LatLng[][]=[];
  for(let begin=offset-period;begin<total;begin+=period){
    const from=Math.max(0,begin),to=Math.min(total,begin+period*(8/17));
    if(to<=from)continue;
    const dash:LatLng[]=[];
    let covered=0;
    for(let i=0;i<lengths.length;i++){
      const length=lengths[i],end=covered+length;
      if(length>0&&end>from&&covered<to){
        const a=points[i],b=points[i+1];
        const at=(distance:number)=>({latitude:a.latitude+(b.latitude-a.latitude)*(distance-covered)/length,
          longitude:a.longitude+(b.longitude-a.longitude)*(distance-covered)/length});
        if(!dash.length)dash.push(at(Math.max(from,covered)));
        dash.push(at(Math.min(to,end)));
      }
      covered=end;
    }
    if(dash.length>1)dashes.push(dash);
  }
  return dashes;
}

function mapCategory(code?:string):keyof typeof vehicleSprites {
  if(code==='economy')return 'flex';
  if(code==='xl')return 'van';
  return code==='tuk'||code==='flex'||code==='van'?code:'car';
}

export const googleMapsEnabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_GOOGLE_MAPS === '1';
export function GoogleMap({center,pickup,dropoff,driver,nearbyDrivers=[],categoryCode,heading,searching=false,stops=[],route,choose,follow=false,focus,height=275,fitRoute=false}: {
  stops?:LatLng[]; route?:LatLng[]; center:LatLng; pickup?:LatLng; dropoff?:LatLng; driver?:LatLng;
  nearbyDrivers?:(LatLng & {categoryCode?:string})[];
  categoryCode?:string; heading?:number; searching?:boolean;
  choose?:(point:LatLng)=>void; follow?:boolean; focus?:LatLng; height?:number; fitRoute?:boolean;
}) {
  const map=useRef<MapView>(null);
  const [loaded,setLoaded]=useState(false);
  const {t}=useLanguage();
  const [attempt,retry]=useState(0);
  const [timedOut,setTimedOut]=useState(false);
  const [useOpenMap,setUseOpenMap]=useState(!googleMapsEnabled);
  useEffect(()=>{
    if(loaded||!googleMapsEnabled||useOpenMap)return;
    const timer=setTimeout(()=>{setTimedOut(true);setUseOpenMap(true);},12000);
    return ()=>clearTimeout(timer);
  },[loaded,attempt,useOpenMap]);
  const motion=useMotion();
  const [phase,setPhase]=useState(0);
  const category=mapCategory(categoryCode);
  const accent=categoryAccents[category];
  const [mapWidth,setMapWidth]=useState(0);
  const [longitudeDelta,setLongitudeDelta]=useState(.04);
  const [radarMs,setRadarMs]=useState(0);
  const radarActive=searching&&!!pickup&&loaded;
  useEffect(()=>{
    setRadarMs(0);
    if(!radarActive||!motion)return;
    const start=performance.now();
    const timer=setInterval(()=>setRadarMs(performance.now()-start),50);
    return()=>clearInterval(timer);
  },[radarActive,motion]);
  const metersPerPixel=mapWidth>0&&pickup
    ? longitudeDelta*111320*Math.cos(pickup.latitude*Math.PI/180)/mapWidth : 0;
  const points=useMemo(()=>route?.length?route:[],[route]);
  const signature=useMemo(()=>JSON.stringify(points),[points]);
  const stablePoints=useMemo(()=>JSON.parse(signature) as LatLng[],[signature]);
  const dashes=useMemo(()=>routeDashes(stablePoints,phase),[stablePoints,phase]);
  useEffect(()=>{
    setPhase(0);
    if(!motion||stablePoints.length<2||!loaded)return;
    const start=performance.now();
    // The prototype shifts two dash periods over its 850 ms cycle.
    const tick=()=>setPhase((((performance.now()-start)%850)/850*2)%1);
    const timer=setInterval(tick,42.5);
    return()=>clearInterval(timer);
  },[motion,stablePoints,loaded]);
  useEffect(()=>{
    if(follow && driver) map.current?.animateCamera({center:driver});
  },[follow,driver?.latitude,driver?.longitude]);
  useEffect(()=>{if(focus)map.current?.animateCamera({center:focus}, {duration:300});},[focus?.latitude,focus?.longitude]);
  if(!googleMapsEnabled || useOpenMap) {
    return <OpenMap center={center} pickup={pickup} dropoff={dropoff} driver={driver} nearbyDrivers={nearbyDrivers}
      stops={stops} route={route} searching={searching} choose={choose} follow={follow} focus={focus} height={height} fitRoute={fitRoute}/>;
  }
  return <View onLayout={event=>setMapWidth(event.nativeEvent.layout.width)} style={{height,borderRadius:16,overflow:'hidden'}}>
    <MapView key={attempt} ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}}
      initialRegion={{...center,latitudeDelta:0.04,longitudeDelta:0.04}}
      onMapReady={()=>{setLoaded(true);if(fitRoute&&pickup&&dropoff)map.current?.fitToCoordinates([pickup,...stops,dropoff],{edgePadding:{top:35,right:35,bottom:35,left:35},animated:false});}} onPress={e=>choose?.(e.nativeEvent.coordinate)} toolbarEnabled={false}
      onRegionChangeComplete={region=>setLongitudeDelta(region.longitudeDelta)} mapType="standard" accessibilityLabel="Google Maps">
      {points.length>1&&<>
        <Polyline coordinates={points} strokeColor={accent+'57'} strokeWidth={16} zIndex={1} lineCap="round" lineJoin="round"/>
        <Polyline coordinates={points} strokeColor={palette['map-route']} strokeWidth={6.5} zIndex={2} lineCap="round" lineJoin="round"/>
        {dashes.map((dash,index)=><Polyline key={index} coordinates={dash} strokeColor={accent} strokeWidth={2.8} zIndex={3} lineCap="round"/>)}
      </>}
      {radarActive&&pickup&&metersPerPixel>0&&[0,750].map((delay,index)=>{
        if(!motion&&index>0||motion&&radarMs<delay)return null;
        const progress=motion?((radarMs-delay)%1900)/1900:0;
        const opacity=Math.round((1-progress)*(index===0?.88:.90)*255).toString(16).padStart(2,'0');
        return <Circle key={delay} center={pickup} radius={(10+68*progress)*metersPerPixel}
          strokeWidth={index===0?2.2:2.6} strokeColor={(index===0?'#0B3F36':accent)+opacity}
          fillColor={index===0?'#0B3F36'+Math.round((1-progress)*36).toString(16).padStart(2,'0'):'transparent'}/>;
      })}
      {pickup && <Marker coordinate={pickup} title="Pickup" pinColor={palette['map-pin-pickup']}/>}
      {stops.map((stop,index)=><Marker key={index} coordinate={stop} title={'Stop '+(index+1)} pinColor={palette['map-pin-stop']}/>)}
      {dropoff && <Marker coordinate={dropoff} title="Drop-off" pinColor={palette['map-pin-dropoff']}/>}
      {!driver && nearbyDrivers.map((d, idx) => <Marker key={`nb-${idx}-${d.latitude}-${d.longitude}`} coordinate={{latitude:d.latitude,longitude:d.longitude}} anchor={{x:.5,y:.5}} flat tracksViewChanges={false} zIndex={2}>
        <SvgXml xml={vehicleSprites[mapCategory(d.categoryCode)]} width={34} height={26} accessible={false}/>
      </Marker>)}
      {driver && <Marker key={category} coordinate={driver} title="Driver" anchor={{x:.5,y:.5}}
        flat rotation={heading==null?0:heading-90} tracksViewChanges={false} zIndex={4}>
        <SvgXml xml={vehicleSprites[category]} width={48} height={36} accessible={false}/>
      </Marker>}
    </MapView>
    {!loaded&&(timedOut?
      <Pressable accessibilityRole="button" onPress={()=>{setTimedOut(false);retry(n=>n+1);}}
        style={{position:'absolute',inset:0,alignItems:'center',justifyContent:'center',padding:20,backgroundColor:palette['bg-surface-2']}}>
        <Text style={{fontFamily:'PlusJakartaSans_700Bold',textAlign:'center',color:palette['brand-primary']}}>{t('reloadGoogleMap')}</Text>
      </Pressable>:<MapLoading/>)}
  </View>;
}
