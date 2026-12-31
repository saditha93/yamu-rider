import {localized as screenText} from './Language';
import {vehicleSprites} from './HeritageAssets';
import Svg,{Circle as SvgCircle,Path as SvgPath,Rect as SvgRect,SvgXml} from 'react-native-svg';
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

function metersBetween(a: LatLng, b: LatLng): number {
  const dLat = (a.latitude - b.latitude) * 111320;
  const dLon = (a.longitude - b.longitude) * 111320 * Math.cos(a.latitude * Math.PI / 180);
  return Math.hypot(dLat, dLon);
}

function MapLayerPreview({ hybrid }: { hybrid: boolean }) {
  return hybrid ? (
    <Svg width={48} height={48} viewBox="0 0 48 48" accessible={false}>
      <SvgRect x={0} y={0} width={48} height={48} fill="#F5F1E6"/>
      <SvgPath d="M0 10 C12 8 20 18 32 14 C40 11 44 6 48 4 L48 0 L0 0 Z" fill="#9ED9EC"/>
      <SvgPath d="M0 32 L18 14 L48 22 L48 48 L0 48 Z" fill="#CBE8C8"/>
      <SvgPath d="M4 44 Q20 26 44 10" fill="none" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round"/>
      <SvgPath d="M4 44 Q20 26 44 10" fill="none" stroke="#0B3F36" strokeWidth={1.6} strokeLinecap="round"/>
      <SvgPath d="M10 18 L34 38" fill="none" stroke="#FFB82E" strokeWidth={3} strokeLinecap="round"/>
    </Svg>
  ) : (
    <Svg width={48} height={48} viewBox="0 0 48 48" accessible={false}>
      <SvgRect x={0} y={0} width={48} height={48} fill="#0B3F36"/>
      <SvgPath d="M0 0 L24 0 C22 14 14 26 0 34 Z" fill="#145C4F"/>
      <SvgPath d="M20 0 C18 12 12 22 0 30 L0 36 C16 26 24 14 26 0 Z" fill="#E6DFCE"/>
      <SvgCircle cx={34} cy={14} r={8} fill="#166B5B"/>
      <SvgCircle cx={38} cy={34} r={10} fill="#082E27"/>
      <SvgCircle cx={22} cy={38} r={7} fill="#145C4F"/>
      <SvgPath d="M14 48 Q26 28 46 18" fill="none" stroke="#FFB82E" strokeWidth={3} strokeLinecap="round"/>
    </Svg>
  );
}

const pickupPinSvg = `<svg width="36" height="44" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="18" cy="18" r="15" fill="#0B3F36" fill-opacity="0.18"/><path d="M18 4C11.37 4 6 9.37 6 16C6 24.5 18 39 18 39C18 39 30 24.5 30 16C30 9.37 24.63 4 18 4Z" fill="#0B3F36" stroke="#FFFFFF" stroke-width="2.5"/><circle cx="18" cy="16" r="5" fill="#10B981" stroke="#FFFFFF" stroke-width="1.6"/></svg>`;
const dropoffPinSvg = `<svg width="36" height="44" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="18" cy="18" r="15" fill="#FF6B4A" fill-opacity="0.20"/><path d="M18 4C11.37 4 6 9.37 6 16C6 24.5 18 39 18 39C18 39 30 24.5 30 16C30 9.37 24.63 4 18 4Z" fill="#FF6B4A" stroke="#FFFFFF" stroke-width="2.5"/><circle cx="18" cy="16" r="5" fill="#FFB82E" stroke="#FFFFFF" stroke-width="1.4"/></svg>`;
const stopPinSvg = (n: number) => `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="14" cy="14" r="12" fill="#FFB82E" stroke="#FFFFFF" stroke-width="2.5"/><text x="14" y="18" text-anchor="middle" fill="#0B3F36" font-size="12" font-weight="800" font-family="sans-serif">${n}</text></svg>`;
const userGpsDotSvg = `<svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="16" cy="16" r="14" fill="#10B981" fill-opacity="0.24"/><circle cx="16" cy="16" r="7.5" fill="#0E9F6E" stroke="#FFFFFF" stroke-width="3"/></svg>`;

export const googleMapsEnabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_GOOGLE_MAPS === '1';
export function GoogleMap({
  center,
  pickup,
  dropoff,
  driver,
  userLocation,
  nearbyDrivers=[],
  categoryCode,
  heading,
  searching=false,
  stops=[],
  route,
  choose,
  follow=false,
  focus,
  height=275,
  fitRoute=false,
  mapType='standard',
  onToggleMapType,
  onCenterChange,
  showCenterPin=false,
  centerPinLabel='Meet your driver here',
  centerPinTone='teal',
  pickupCallout,
  dropoffCallout,
  fullBleed=false,
  mapToggleBottom=68,
}: {
  stops?:LatLng[]; route?:LatLng[]; center:LatLng; pickup?:LatLng; dropoff?:LatLng; driver?:LatLng;
  userLocation?:LatLng;
  nearbyDrivers?:(LatLng & {categoryCode?:string})[];
  categoryCode?:string; heading?:number; searching?:boolean;
  choose?:(point:LatLng)=>void; follow?:boolean; focus?:LatLng; height?:number; fitRoute?:boolean;
  mapType?:'standard'|'hybrid'; onToggleMapType?:()=>void; onCenterChange?:(point:LatLng)=>void;
  showCenterPin?:boolean; centerPinLabel?:string; centerPinTone?:'teal'|'gold'|'dark';
  pickupCallout?:string; dropoffCallout?:string;
  fullBleed?:boolean; mapToggleBottom?:number;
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
  const [mapWidth,setMapWidth]=useState(0);
  const [longitudeDelta,setLongitudeDelta]=useState(.015);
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
      map.current?.fitToCoordinates([...stablePoints,pickup,...stops,dropoff],{edgePadding:{top:70,right:40,bottom:50,left:40},animated:false});
  },[loaded,fitRoute,follow,stablePoints,pickup?.latitude,pickup?.longitude,dropoff?.latitude,dropoff?.longitude,JSON.stringify(stops)]);

  const showWalkLine = Boolean(showCenterPin && userLocation && pickup && metersBetween(userLocation, pickup) > 4 && metersBetween(userLocation, pickup) < 500);
  const pillBg = centerPinTone === 'gold' ? '#FFB82E' : centerPinTone === 'dark' ? '#145C4F' : '#0B3F36';
  const pillText = centerPinTone === 'gold' ? '#0B3F36' : '#FFFFFF';

  if(!googleMapsEnabled)return <View style={{height,borderRadius:fullBleed?0:16,justifyContent:'center',alignItems:'center',padding:16,backgroundColor:'#F3EFE4'}}>
    <Text style={{color:'#0B3F36',fontFamily:'PlusJakartaSans_500Medium'}}>{t('mapsOff')}</Text>
  </View>;
  const userDragged = useRef(false);
  return <View onLayout={event=>setMapWidth(event.nativeEvent.layout.width)} style={{height,borderRadius:fullBleed?0:16,overflow:'hidden',position:'relative',backgroundColor:'#F3EFE4'}}>
    <MapView key={attempt} ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}}
      initialRegion={{...center,latitudeDelta:0.008,longitudeDelta:0.008}}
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
        <Polyline coordinates={points} strokeColor="#0B3F36" strokeWidth={5} zIndex={2} lineCap="round" lineJoin="round"/>
        {dashes.map((dash,index)=><Polyline key={index} coordinates={dash} strokeColor="#FFB82E" strokeWidth={2.4} zIndex={3} lineCap="round"/>)}
      </>}
      {showWalkLine && userLocation && pickup && (
        <Polyline coordinates={[userLocation, pickup]} strokeColor="#145C4F" strokeWidth={4} lineDashPattern={[2, 8]} zIndex={2} lineCap="round"/>
      )}
      {showCenterPin && userLocation && (
        <Marker coordinate={userLocation} anchor={{x:0.5,y:0.5}} tracksViewChanges={false} zIndex={2}>
          <SvgXml xml={userGpsDotSvg} width={30} height={30} accessible={false}/>
        </Marker>
      )}
      {radarActive&&pickup&&metersPerPixel>0&&[0,750].map((delay,index)=>{
        if(!motion&&index>0||motion&&radarMs<delay)return null;
        const progress=motion?((radarMs-delay)%1900)/1900:0;
        const opacity=Math.round((1-progress)*(index===0?.75:.55)*255).toString(16).padStart(2,'0');
        return <Circle key={delay} center={pickup} radius={(14+95*progress)*metersPerPixel}
          strokeWidth={1.8} strokeColor={(index===0?'#FFB82E':'#0E9F6E')+opacity}
          fillColor={(index===0?'#FFB82E':'#10B981')+Math.round((1-progress)*(index===0?64:28)).toString(16).padStart(2,'0')}/>;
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
      <View style={{alignItems:'center',transform:[{translateY:-28}]}}>
        <View style={{backgroundColor:pillBg,paddingHorizontal:14,paddingVertical:7,borderRadius:999,borderWidth:1,borderColor:'rgba(255,184,46,0.45)',shadowColor:'#0B3F36',shadowOffset:{width:0,height:3},shadowOpacity:0.26,shadowRadius:6,elevation:4,marginBottom:4}}>
          <Text style={{color:pillText,fontFamily:'PlusJakartaSans_700Bold',fontSize:12.5}}>{centerPinLabel}</Text>
        </View>
        <View style={{width:3,height:13,backgroundColor:'#FFB82E',borderRadius:2}}/>
        <View style={{width:19,height:19,borderRadius:10,backgroundColor:'#0B3F36',borderWidth:3.5,borderColor:'#FFB82E',alignItems:'center',justifyContent:'center',shadowColor:'#0B3F36',shadowOffset:{width:0,height:2},shadowOpacity:0.32,shadowRadius:4,elevation:4}}>
          <View style={{width:5,height:5,borderRadius:3,backgroundColor:'#FFFFFF'}}/>
        </View>
      </View>
    </View>}
    {onToggleMapType && <Pressable accessibilityRole="button" accessibilityLabel={t(mapType==='hybrid'?'useStreetMap':'useAerialMap')} onPress={onToggleMapType}
      style={({pressed})=>({position:'absolute',right:14,bottom:mapToggleBottom,width:52,height:52,borderRadius:12,backgroundColor:'#FFFFFF',borderWidth:2.5,borderColor:'#FFFFFF',overflow:'hidden',alignItems:'center',justifyContent:'center',shadowColor:'#0B3F36',shadowOffset:{width:0,height:3},shadowOpacity:0.24,shadowRadius:8,elevation:5,opacity:pressed?0.82:1})}>
      <MapLayerPreview hybrid={mapType==='hybrid'}/>
    </Pressable>}
    {!loaded&&(timedOut?
      <Pressable accessibilityRole="button" onPress={()=>{setTimedOut(false);retry(n=>n+1);}}
        style={{position:'absolute',inset:0,alignItems:'center',justifyContent:'center',padding:20,backgroundColor:'#F3EFE4'}}>
        <Text style={{fontFamily:'PlusJakartaSans_700Bold',textAlign:'center',color:'#0B3F36'}}>{t('reloadGoogleMap')}</Text>
      </Pressable>:<MapLoading/>)}
  </View>;
}
