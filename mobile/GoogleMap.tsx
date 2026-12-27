import {localized as screenText} from './Language';
import {categoryAccents,palette,vehicleSprites} from './HeritageAssets';
import {SvgXml} from 'react-native-svg';
import {MapLoading,useMotion} from './Design';
import { useEffect, useMemo, useRef, useState } from 'react';
import {useLanguage} from './Language';
import { Platform, View, Pressable, Text } from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';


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

function computeBearing(from: LatLng, to: LatLng): number {
  const lat1 = from.latitude * Math.PI / 180;
  const lat2 = to.latitude * Math.PI / 180;
  const dLon = (to.longitude - from.longitude) * Math.PI / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

const pickupPinSvg = `<svg width="36" height="44" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="18" cy="18" r="16" fill="#0F3D3E" fill-opacity="0.16"/><path d="M18 4C11.37 4 6 9.37 6 16C6 24.5 18 39 18 39C18 39 30 24.5 30 16C30 9.37 24.63 4 18 4Z" fill="#0F3D3E" stroke="#FFFFFF" stroke-width="2.5"/><circle cx="18" cy="16" r="5.5" fill="#10B981" stroke="#FFFFFF" stroke-width="2"/></svg>`;
const dropoffPinSvg = `<svg width="36" height="44" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="18" cy="18" r="16" fill="#E11D48" fill-opacity="0.15"/><path d="M18 4C11.37 4 6 9.37 6 16C6 24.5 18 39 18 39C18 39 30 24.5 30 16C30 9.37 24.63 4 18 4Z" fill="#E11D48" stroke="#FFFFFF" stroke-width="2.5"/><rect x="13.5" y="11.5" width="9" height="9" rx="2.5" fill="#E8A838" stroke="#FFFFFF" stroke-width="1.8"/></svg>`;
const stopPinSvg = (n: number) => `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="14" cy="14" r="12" fill="#E8A838" stroke="#FFFFFF" stroke-width="2.5"/><text x="14" y="18" text-anchor="middle" fill="#0F3D3E" font-size="12" font-weight="800" font-family="sans-serif">${n}</text></svg>`;

export const googleMapsEnabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_GOOGLE_MAPS === '1';
export function GoogleMap({center,pickup,dropoff,driver,nearbyDrivers=[],categoryCode,heading,searching=false,stops=[],route,choose,follow=false,focus,height=275,fitRoute=false,mapType='standard',onToggleMapType,onCenterChange,showCenterPin=false,centerPinLabel='Your usual pickup',pickupCallout,dropoffCallout}: {
  stops?:LatLng[]; route?:LatLng[]; center:LatLng; pickup?:LatLng; dropoff?:LatLng; driver?:LatLng;
  nearbyDrivers?:(LatLng & {categoryCode?:string})[];
  categoryCode?:string; heading?:number; searching?:boolean;
  choose?:(point:LatLng)=>void; follow?:boolean; focus?:LatLng; height?:number; fitRoute?:boolean;
  mapType?:'standard'|'hybrid'; onToggleMapType?:()=>void; onCenterChange?:(point:LatLng)=>void;
  showCenterPin?:boolean; centerPinLabel?:string; pickupCallout?:string; dropoffCallout?:string;
}) {
  const map=useRef<MapView>(null);
  const [loaded,setLoaded]=useState(false);
  const {t}=useLanguage();
  const [attempt,retry]=useState(0);
  const [timedOut,setTimedOut]=useState(false);
  useEffect(()=>{
    if(loaded||!googleMapsEnabled)return;
    const timer=setTimeout(()=>setTimedOut(true),8000);
    return ()=>clearTimeout(timer);
  },[loaded,attempt]);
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
  const prevDriver = useRef<LatLng | undefined>(undefined);
  const [autoHeading, setAutoHeading] = useState<number>(0);
  useEffect(() => {
    if (!driver) return;
    if (prevDriver.current) {
      const dLat = Math.abs(driver.latitude - prevDriver.current.latitude);
      const dLon = Math.abs(driver.longitude - prevDriver.current.longitude);
      if (dLat + dLon > 0.00003) setAutoHeading(computeBearing(prevDriver.current, driver));
    }
    prevDriver.current = driver;
  }, [driver?.latitude, driver?.longitude]);
  const resolvedHeading = heading ?? autoHeading;
  useEffect(()=>{
    if(follow && driver) map.current?.animateCamera({center:driver});
  },[follow,driver?.latitude,driver?.longitude]);
  useEffect(()=>{if(focus)map.current?.animateCamera({center:focus}, {duration:300});},[focus?.latitude,focus?.longitude]);
  useEffect(()=>{
    if(loaded&&fitRoute&&pickup&&dropoff&&!follow)
      map.current?.fitToCoordinates([...stablePoints,pickup,...stops,dropoff],{edgePadding:{top:35,right:35,bottom:35,left:35},animated:false});
  },[loaded,fitRoute,follow,stablePoints,pickup?.latitude,pickup?.longitude,dropoff?.latitude,dropoff?.longitude,JSON.stringify(stops)]);
  if(!googleMapsEnabled)return <View style={{height,justifyContent:'center',alignItems:'center',padding:16,backgroundColor:palette['bg-surface-2']}}>
    <Text style={{color:palette['brand-primary']}}>{t('mapsOff')}</Text>
  </View>;
  const userDragged = useRef(false);
  return <View onLayout={event=>setMapWidth(event.nativeEvent.layout.width)} style={{height,borderRadius:22,overflow:'hidden',position:'relative'}}>
    <MapView key={attempt} ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}}
      initialRegion={{...center,latitudeDelta:0.015,longitudeDelta:0.015}}
      onMapReady={()=>setLoaded(true)} onPress={e=>choose?.(e.nativeEvent.coordinate)} toolbarEnabled={false}
      onPanDrag={()=>{userDragged.current=true;}}
      onRegionChangeComplete={region=>{
        setLongitudeDelta(region.longitudeDelta);
        if(showCenterPin && userDragged.current && onCenterChange){
          userDragged.current=false;
          onCenterChange({latitude:region.latitude,longitude:region.longitude});
        }
      }} mapType={mapType} accessibilityLabel="Google Maps">
      {points.length>1&&<>
        <Polyline coordinates={points} strokeColor={accent+'44'} strokeWidth={13} zIndex={1} lineCap="round" lineJoin="round"/>
        <Polyline coordinates={points} strokeColor="#132222" strokeWidth={5.2} zIndex={2} lineCap="round" lineJoin="round"/>
        {dashes.map((dash,index)=><Polyline key={index} coordinates={dash} strokeColor={accent} strokeWidth={2.4} zIndex={3} lineCap="round"/>)}
      </>}
      {radarActive&&pickup&&metersPerPixel>0&&[0,750].map((delay,index)=>{
        if(!motion&&index>0||motion&&radarMs<delay)return null;
        const progress=motion?((radarMs-delay)%1900)/1900:0;
        const opacity=Math.round((1-progress)*(index===0?.88:.90)*255).toString(16).padStart(2,'0');
        return <Circle key={delay} center={pickup} radius={(10+68*progress)*metersPerPixel}
          strokeWidth={index===0?2.2:2.6} strokeColor={(index===0?'#E8A838':accent)+opacity}
          fillColor={index===0?'#E8A838'+Math.round((1-progress)*55).toString(16).padStart(2,'0'):'transparent'}/>;
      })}
      {pickup && !showCenterPin && <Marker coordinate={pickup} title={pickupCallout||screenText('uiPickup')} anchor={{x:0.5,y:0.9}} tracksViewChanges={false} zIndex={3}>
        <SvgXml xml={pickupPinSvg} width={34} height={42} accessible={false}/>
      </Marker>}
      {stops.map((stop,index)=><Marker key={index} coordinate={stop} title={'Stop '+(index+1)} anchor={{x:0.5,y:0.5}} tracksViewChanges={false} zIndex={3}>
        <SvgXml xml={stopPinSvg(index+1)} width={26} height={26} accessible={false}/>
      </Marker>)}
      {dropoff && <Marker coordinate={dropoff} title={dropoffCallout||screenText('uiDropOff')} anchor={{x:0.5,y:0.9}} tracksViewChanges={false} zIndex={3}>
        <SvgXml xml={dropoffPinSvg} width={34} height={42} accessible={false}/>
      </Marker>}
      {!driver && nearbyDrivers.map((d, idx) => <Marker key={`nb-${idx}-${d.latitude}-${d.longitude}`} coordinate={{latitude:d.latitude,longitude:d.longitude}} anchor={{x:.5,y:.5}} flat tracksViewChanges={false} zIndex={2}>
        <SvgXml xml={vehicleSprites[mapCategory(d.categoryCode)]} width={34} height={26} accessible={false}/>
      </Marker>)}
      {driver && <Marker key={category} coordinate={driver} title={screenText('uiDriver')} anchor={{x:.5,y:.5}}
        flat rotation={resolvedHeading - 90} tracksViewChanges={false} zIndex={4}>
        <SvgXml xml={vehicleSprites[category]} width={48} height={36} accessible={false}/>
      </Marker>}
    </MapView>
    {showCenterPin && loaded && <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:0,alignItems:'center',justifyContent:'center'}}>
      <View style={{alignItems:'center',transform:[{translateY:-26}]}}>
        <View style={{backgroundColor:palette['brand-accent'],paddingHorizontal:12,paddingVertical:5,borderRadius:99,shadowColor:'#0B3F36',shadowOffset:{width:0,height:3},shadowOpacity:0.25,shadowRadius:6,elevation:4,marginBottom:4}}>
          <Text style={{color:palette.ink,fontFamily:'PlusJakartaSans_700Bold',fontSize:11.5}}>{centerPinLabel}</Text>
        </View>
        <View style={{width:3,height:12,backgroundColor:palette.ink,borderRadius:2}}/>
        <View style={{width:18,height:18,borderRadius:9,backgroundColor:palette.ink,borderWidth:3,borderColor:'white',shadowColor:'#000',shadowOffset:{width:0,height:2},shadowOpacity:0.3,shadowRadius:4,elevation:4}}/>
      </View>
    </View>}
    {onToggleMapType && <Pressable accessibilityRole="button" accessibilityLabel={mapType==='hybrid'?'Switch to normal map':'Switch to satellite map'} onPress={onToggleMapType}
      style={({pressed})=>({position:'absolute',right:12,bottom:68,width:48,height:48,borderRadius:14,backgroundColor:mapType==='hybrid'?'#E8F2EC':'#164439',borderWidth:2.5,borderColor:'white',alignItems:'center',justifyContent:'center',shadowColor:'#0B3F36',shadowOffset:{width:0,height:3},shadowOpacity:0.28,shadowRadius:8,elevation:5,opacity:pressed?0.8:1})}>
      <Text style={{fontSize:9.5,fontFamily:'PlusJakartaSans_700Bold',color:mapType==='hybrid'?'#0F3D3E':'#FEF3C7',textAlign:'center'}}>{mapType==='hybrid'?'Map':'Sat'}</Text>
    </Pressable>}
    {!loaded&&(timedOut?
      <Pressable accessibilityRole="button" onPress={()=>{setTimedOut(false);retry(n=>n+1);}}
        style={{position:'absolute',inset:0,alignItems:'center',justifyContent:'center',padding:20,backgroundColor:palette['bg-surface-2']}}>
        <Text style={{fontFamily:'PlusJakartaSans_700Bold',textAlign:'center',color:palette['brand-primary']}}>{t('reloadGoogleMap')}</Text>
      </Pressable>:<MapLoading/>)}
  </View>;
}
