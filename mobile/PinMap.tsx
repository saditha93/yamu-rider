import {palette} from './HeritageAssets';
import {useLanguage} from './Language';
import {Icon,Reveal,type IconName} from './Design';
import { GoogleMap, googleMapsEnabled, decodeRoute } from './GoogleMap';
import { request } from './client';
import { Places } from './Places';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, LayoutAnimation, Modal, PanResponder, Platform, Pressable, ScrollView, StatusBar, Text, TextInput, UIManager, useWindowDimensions, View } from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { currentPosition } from './position';
import { Button, styles } from './Ui';

export type Point = { latitude: number; longitude: number };
export type Area = { id: string; pickup: string; center?: Point; radiusKm?: number };
type Stops = { pickup?: Point; dropoff?: Point };
const pointKey=(point:Point)=>`${point.latitude},${point.longitude}`;
const isGeneric=(label?:string)=>!label||['Current location','Recent destination','Selected on map'].includes(label)||/^[-+]?\d+(\.\d+)?,\s*[-+]?\d+(\.\d+)?$/.test(label);

export type RideDraft={pins:Stops;stops:Point[];labels:{pickupLabel?:string;dropoffLabel?:string}};
type Suggestion=Point & {label:string};
const emptyDraft:RideDraft={pins:{},stops:[],labels:{}};
function km(a:Point,b:Point){const rad=Math.PI/180;const dLat=(a.latitude-b.latitude)*rad;const dLon=(a.longitude-b.longitude)*rad;const h=Math.sin(dLat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(dLon/2)**2;return 12742*Math.asin(Math.sqrt(Math.min(1,h)));}

export function PinMap({area,disabled,quote,initial,onDraft,categories=[],selectedCategory,onCategory}: {
  area:Area & {center:Point};disabled:boolean;initial?:RideDraft;onDraft:(draft:RideDraft)=>void;
  categories?:{code:string;name:string;icon:IconName}[];selectedCategory?:string;onCategory?:(code:string)=>void;
  quote:(pickup:Point,dropoff:Point,stops:Point[],labels:RideDraft['labels'])=>void;
}){
  const {t}=useLanguage();
  const {height}=useWindowDimensions();
  const [mapExpanded,setMapExpanded]=useState(false);
  const toggleMapExpand=(next:boolean)=>{
    if(Platform.OS==='android'&&UIManager.setLayoutAnimationEnabledExperimental){
      try{UIManager.setLayoutAnimationEnabledExperimental(true);}catch{}
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setMapExpanded(next);
  };
  const sheetPan=useRef(PanResponder.create({
    onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dy)>10&&Math.abs(g.dy)>Math.abs(g.dx),
    onPanResponderRelease:(_,g)=>{
      if(g.dy>28)toggleMapExpand(true);
      else if(g.dy<-28)toggleMapExpand(false);
    },
  })).current;
  const mapHeight=mapExpanded
    ? Math.min(580,Math.max(360,Math.round(height*0.66)))
    : Math.min(440,Math.max(260,Math.round(height*0.48)));
  const [active,select]=useState<keyof Stops>(initial?.pins.pickup?'dropoff':'pickup');
  const [draft,setDraft]=useState<RideDraft>(initial??emptyDraft);
  const {pins,stops,labels}=draft;
  const [addingStop,setAddingStop]=useState(false);
  const [locating,setLocating]=useState(false);
  const [error,setError]=useState('');
  const [query,setQuery]=useState('');
  const [editing,setEditing]=useState(false);
  const [saved,setSaved]=useState<Suggestion[]>([]);
  const [landmarks,setLandmarks]=useState<(Point&{id:string;name:string;category:string})[]>([]);
  const [remote,setRemote]=useState<Suggestion[]>([]);
  const [searching,setSearching]=useState(false);
  const [searchError,setSearchError]=useState('');
  const [focus,setFocus]=useState<Point>();
  const [nearby,setNearby]=useState<{drivers:(Point & {categoryCode:string;etaMinutes:number})[];nearestEtaMinutes:number|null}>({drivers:[],nearestEtaMinutes:null});
  const [smoothDrivers,setSmoothDrivers]=useState<(Point & {categoryCode:string;etaMinutes:number})[]>([]);
  const prevDriversRef=useRef<(Point & {categoryCode:string;etaMinutes:number})[]>([]);
  useEffect(()=>{
    const target=nearby.drivers;
    const prev=prevDriversRef.current;
    if(!prev.length||!target.length||prev.length!==target.length){
      prevDriversRef.current=target;setSmoothDrivers(target);return;
    }
    let step=0;const steps=8;
    const timer=setInterval(()=>{
      step++;const k=step/steps;
      setSmoothDrivers(target.map((d,i)=>({
        ...d,
        latitude:prev[i].latitude+(d.latitude-prev[i].latitude)*k,
        longitude:prev[i].longitude+(d.longitude-prev[i].longitude)*k,
      })));
      if(step>=steps){prevDriversRef.current=target;clearInterval(timer);}
    },120);
    return()=>clearInterval(timer);
  },[nearby.drivers]);
  const [names,setNames]=useState<Record<string,string|null>>({});
  const [lookingUp,setLookingUp]=useState<string[]>([]);
  const [addressLimited,setAddressLimited]=useState(false);
  const [nameAttempt,setNameAttempt]=useState(0);
  const namesRef=useRef(names);namesRef.current=names;
  const remaining=useRef(12);
  const mounted=useRef(true);
  const touchedPickup=useRef(!!initial?.pins.pickup);
  const draftRef=useRef(draft);draftRef.current=draft;
  function commit(next:RideDraft){draftRef.current=next;setDraft(next);onDraft(next);}
  function inside(point:Point){return km(area.center,point)<=(area.radiusKm??20);}
  function place(point:Point,key:keyof Stops| 'stop',label?:string,pan=false){
    point={latitude:point.latitude,longitude:point.longitude};
    if(isGeneric(label))label=namesRef.current[pointKey(point)]??label;
    if(!inside(point)){setError(t('outsideArea'));return;}
    const previous=draftRef.current;
    if(key==='stop'){
      if(previous.stops.length<3)commit({...previous,stops:[...previous.stops,point]});
      setAddingStop(false);
    }else{
      if(key==='pickup')touchedPickup.current=true;
      const next={...previous,pins:{...previous.pins,[key]:point},labels:{...previous.labels,[key+'Label']:label}};
      commit(next);if(pan)setFocus(point);
      select(key==='pickup'?'dropoff':next.pins.pickup?'dropoff':'pickup');
    }
    setEditing(false);setQuery('');setRemote([]);setSearchError('');setError('');Keyboard.dismiss();
  }
  useEffect(()=>{
    mounted.current=true;const ctrl=new AbortController();
    request<{enabled:boolean;saved:(Point&{label:string|null;addressLabel?:string|null})[];recent:(Point&{label:string|null;addressLabel?:string|null})[]}>('places/'+area.id,undefined,ctrl.signal).then(value=>{
      if(ctrl.signal.aborted||!value.enabled)return;
      setSaved([...value.saved,...value.recent].filter(p=>inside(p)).map(p=>({...p,label:p.label??p.addressLabel??'Recent destination'})));
    }).catch(()=>{});
    request<(Point&{id:string;name:string;category:string})[]>('landmarks/'+area.id,undefined,ctrl.signal).then(rows=>{
      if(!ctrl.signal.aborted&&Array.isArray(rows))setLandmarks(rows.filter(p=>inside(p)));
    }).catch(()=>{});
    if(!initial?.pins.pickup)void Location.getForegroundPermissionsAsync().then(async permission=>{
      if(!permission.granted||!mounted.current||touchedPickup.current)return;
      const fix=await Location.getLastKnownPositionAsync({maxAge:30000,requiredAccuracy:100});
      if(fix&&mounted.current&&!touchedPickup.current&&inside(fix.coords)){
        const point={latitude:fix.coords.latitude,longitude:fix.coords.longitude};const previous=draftRef.current;
        commit({...previous,pins:{...previous.pins,pickup:point},labels:{...previous.labels,pickupLabel:'Current location'}});setFocus(point);select('dropoff');
      }
    }).catch(()=>{});
    return()=>{mounted.current=false;ctrl.abort();};
  },[area.id]);
  const probePoint=pins.pickup??area.center;
  useEffect(()=>{
    const ctrl=new AbortController();
    const load=()=>request<{drivers:(Point & {categoryCode:string;etaMinutes:number})[];nearestEtaMinutes:number|null}>(`drivers/nearby?lat=${probePoint.latitude}&lng=${probePoint.longitude}`,undefined,ctrl.signal)
      .then(res=>{if(!ctrl.signal.aborted)setNearby(res);}).catch(()=>{});
    void load();
    const timer=setInterval(()=>void load(),20000);
    return()=>{ctrl.abort();clearInterval(timer);};
  },[probePoint.latitude,probePoint.longitude]);
  const namingSignature=JSON.stringify([...(pins.pickup&&isGeneric(labels.pickupLabel)?[pins.pickup]:[]),
    ...(pins.dropoff&&isGeneric(labels.dropoffLabel)?[pins.dropoff]:[]),...stops]);
  useEffect(()=>{
    const pending=(JSON.parse(namingSignature) as Point[]).filter(point=>!(pointKey(point) in namesRef.current));
    if(!pending.length){setLookingUp([]);return;}
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      setLookingUp(pending.map(pointKey));
      for(const point of pending){
        if(controller.signal.aborted)break;
        let label:string|null=null;
        try{label=(await request<{label:string|null}>('map-pin-address',{routeId:area.id,...point},controller.signal)).label;}
        catch(error){
          if(!controller.signal.aborted&&error instanceof Error&&'code' in error&&error.code==='ADDRESS_LIMIT')setAddressLimited(true);
        }
        if(controller.signal.aborted)break;
        const key=pointKey(point);
        namesRef.current={...namesRef.current,[key]:label};setNames(namesRef.current);
        const current=draftRef.current;
        const nextLabels={...current.labels};
        if(label&&current.pins.pickup&&pointKey(current.pins.pickup)===key&&isGeneric(nextLabels.pickupLabel))nextLabels.pickupLabel=label;
        if(label&&current.pins.dropoff&&pointKey(current.pins.dropoff)===key&&isGeneric(nextLabels.dropoffLabel))nextLabels.dropoffLabel=label;
        if(nextLabels.pickupLabel!==current.labels.pickupLabel||nextLabels.dropoffLabel!==current.labels.dropoffLabel)commit({...current,labels:nextLabels});
        setLookingUp(items=>items.filter(item=>item!==key));
      }
    },400);
    return()=>{clearTimeout(timer);controller.abort();};
  },[namingSignature,area.id,nameAttempt]);
  function displayPlace(point:Point,label?:string){
    if(label&&!isGeneric(label))return label.replace(/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?:,\s*|\s+)/i,'');
    const key=pointKey(point);
    return names[key]??(googleMapsEnabled&&!(key in names)?t('findingPlaceName'):t('selectedMap'));
  }
  useEffect(()=>{
    setRemote([]);setSearchError('');setSearching(false);
    const text=query.trim();if(!editing||disabled||!googleMapsEnabled||text.length<3)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      if(remaining.current<=0){setSearchError('Search limit reached. Choose a saved place or map pin.');return;}
      remaining.current--;setSearching(true);
      try{const results=await request<Suggestion[]>('map-address',{address:text,routeId:area.id},controller.signal);if(!controller.signal.aborted)setRemote(results);}
      catch(e){if(!controller.signal.aborted)setSearchError(e instanceof Error?e.message:'Search unavailable. Choose on map.');}
      finally{if(!controller.signal.aborted)setSearching(false);}
    },750);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query,editing,disabled,area.id]);
  const [road,setRoad]=useState<{signature:string;encodedPolyline:string}>();
  const [roadLimited,setRoadLimited]=useState(false);
  const [routeError,setRouteError]=useState('');
  const [routeLoading,setRouteLoading]=useState(false);
  const pendingPlaceName=googleMapsEnabled&&([pins.pickup,pins.dropoff].some((point,index)=>point&&isGeneric(index===0?labels.pickupLabel:labels.dropoffLabel)&&!(pointKey(point) in names)));
  const signature=JSON.stringify({routeId:area.id,pickup:pins.pickup,dropoff:pins.dropoff,stops});
  useEffect(()=>{
    setRouteError('');setRoadLimited(false);setRouteLoading(false);
    if(!googleMapsEnabled||!pins.pickup||!pins.dropoff||editing)return;
    if(road?.signature===signature)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      setRouteLoading(true);
      try{
        const result=await request<{encodedPolyline:string}>('map-preview',JSON.parse(signature),controller.signal);
        if(!controller.signal.aborted)setRoad({signature,encodedPolyline:result.encodedPolyline});
      }catch(error){
        if(controller.signal.aborted)return;
        setRoadLimited(error instanceof Error&&'code' in error&&error.code==='ROAD_LIMIT');
        setRouteError(error instanceof Error?error.message:t('roadError'));
      }
      finally{if(!controller.signal.aborted)setRouteLoading(false);}
    },650);
    return()=>{clearTimeout(timer);controller.abort();};
  },[signature,editing]);
  const roadPath=road?.signature===signature?decodeRoute(road.encodedPolyline):undefined;
  async function locate(target:keyof Stops='pickup'){
    setLocating(true);setError('');touchedPickup.current=true;
    try{const access=await Location.requestForegroundPermissionsAsync();if(!access.granted){setError(t('gpsError'));return;}
      const fix=await currentPosition();if(fix.coords.accuracy==null||fix.coords.accuracy>100)throw Error();
      if(mounted.current)place({latitude:fix.coords.latitude,longitude:fix.coords.longitude},target,'Current location',true);
    }catch{if(mounted.current)setError(t('gpsError'));}
    finally{if(mounted.current)setLocating(false);}
  }
  function startEdit(key:keyof Stops){select(key);setAddingStop(false);setQuery('');setEditing(true);setRemote([]);setSearchError('');}
  const local=saved.filter(p=>!query.trim()||p.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0,4);
  const suggestions=[...local,...remote.filter(p=>!local.some(s=>km(p,s)<.025))].slice(0,6);
  function chooseMap(point:Point){if(!disabled&&!locating)place(point,addingStop?'stop':active);}
  function swapRoute(){
    if(!pins.pickup||!pins.dropoff)return;
    const next={pins:{pickup:pins.dropoff,dropoff:pins.pickup},stops:[...stops].reverse(),labels:{
      pickupLabel:labels.dropoffLabel,dropoffLabel:labels.pickupLabel,
    }};
    touchedPickup.current=true;
    setEditing(false);setQuery('');setAddingStop(false);setError('');Keyboard.dismiss();
    commit(next);
  }
  return <View style={{gap:10}}>
    <View style={{display:editing?'none':'flex',gap:8}}>
      <View style={{position:'relative',borderRadius:20,overflow:'hidden'}}>
          <GoogleMap center={area.center} pickup={pins.pickup} dropoff={pins.dropoff} stops={stops} route={roadPath} nearbyDrivers={smoothDrivers} categoryCode={selectedCategory} focus={focus} fitRoute={!!(pins.pickup&&pins.dropoff)} height={mapHeight} choose={chooseMap}/>
          {nearby.drivers.length>0&&!addingStop&&!routeLoading&&<View pointerEvents="none" style={{position:'absolute',bottom:28,left:12,right:12,alignItems:'flex-start'}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:6,maxWidth:'100%',backgroundColor:'rgba(15,61,62,0.92)',paddingHorizontal:12,paddingVertical:6,borderRadius:99,borderWidth:1,borderColor:'rgba(232,168,56,0.6)'}}>
              <View style={{width:7,height:7,borderRadius:4,backgroundColor:'#10B981'}}/>
              <Text numberOfLines={1} style={{color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:12,flexShrink:1}}>{nearby.drivers.length} nearby · ~{nearby.nearestEtaMinutes??3} min pickup</Text>
            </View>
          </View>}
          <View pointerEvents="box-none" style={{position:'absolute',top:10,left:10,right:10,flexDirection:'row',alignItems:'center',gap:7}}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>
              {categories.map(category=>{
                const catEta=nearby.drivers.find(d=>d.categoryCode===category.code)?.etaMinutes;
                return <Pressable key={category.code} accessibilityRole="button" accessibilityState={{selected:selectedCategory===category.code}}
                disabled={disabled} onPress={()=>onCategory?.(category.code)} style={({pressed})=>({minHeight:38,paddingHorizontal:11,flexDirection:'row',alignItems:'center',gap:5,borderRadius:24,
                  backgroundColor:selectedCategory===category.code?palette['brand-primary']:'rgba(255,255,255,0.96)',borderWidth:1.5,borderColor:selectedCategory===category.code?palette['brand-accent']:palette.border,shadowColor:palette['brand-primary'],shadowOffset:{width:0,height:2},shadowRadius:6,shadowOpacity:0.12,elevation:3,opacity:pressed?0.75:1})}>
                <Icon name={category.icon} size={16} color={selectedCategory===category.code?'white':palette['brand-primary']}/>
                <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:12,color:selectedCategory===category.code?'white':palette.ink}}>{category.name}{catEta?` · ${catEta}m`:''}</Text>
              </Pressable>;})}
            </ScrollView>
            <Pressable accessibilityRole="button" accessibilityLabel={t('useLocation')} disabled={disabled||locating} onPress={()=>void locate()}
              style={{width:42,height:42,borderRadius:21,backgroundColor:'rgba(255,255,255,0.96)',alignItems:'center',justifyContent:'center',shadowColor:palette['brand-primary'],shadowOffset:{width:0,height:2},shadowRadius:6,shadowOpacity:0.14,elevation:3}}><Icon name="compass" size={21}/></Pressable>
          </View>
          {(addingStop||routeLoading)&&<View pointerEvents="none" style={{position:'absolute',bottom:28,left:12,right:12,alignItems:'center'}}>
            <View style={{backgroundColor:'rgba(15,61,62,0.92)',paddingHorizontal:14,paddingVertical:7,borderRadius:99}}>
              <Text style={{color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:12}}>{addingStop?'Tap map to add a stop':t('pRoad')}</Text>
            </View>
          </View>}
        </View>
    </View>
    {([pins.pickup,pins.dropoff,...stops].filter(Boolean) as Point[]).some(point=>names[pointKey(point)]===null)&&(addressLimited?<Text style={styles.muted}>{t('addressLimit')}</Text>:<Button secondary icon="refresh"  label={t('retryPlaceName')} onPress={()=>{
      const next=Object.fromEntries(Object.entries(namesRef.current).filter(([,label])=>label!==null));
      namesRef.current=next;setNames(next);setNameAttempt(value=>value+1);
    }}/>) }
    <Reveal duration={260}><View style={[styles.card,{borderTopLeftRadius:28,borderTopRightRadius:28,marginTop:!editing?-22:0}]}>
      <Pressable {...sheetPan.panHandlers} accessibilityRole="button" accessibilityLabel={mapExpanded?'Expand booking sheet':'Expand map'} onPress={()=>toggleMapExpand(!mapExpanded)}
        style={{alignItems:'center',paddingTop:2,paddingBottom:8,gap:4}}>
        <View accessible={false} style={{width:44,height:5,borderRadius:99,backgroundColor:palette['border-strong']}}/>
        <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:palette['ink-secondary'],letterSpacing:0.4}}>{mapExpanded?'Drag up for booking options':'Drag down for full map'}</Text>
      </Pressable>
      {(['pickup','dropoff'] as const).map(key=><View key={key} style={{flexDirection:'row',alignItems:'center',gap:12}}><View style={{width:22,height:22,borderRadius:key==='pickup'?11:6,backgroundColor:key==='pickup'?palette['vivid-emerald']:palette['vivid-coral'],alignItems:'center',justifyContent:'center'}}><Text style={{color:'white',fontWeight:'900',fontSize:12}}>{key==='pickup'?'A':'B'}</Text></View>
        <View style={{flex:1,minWidth:0,paddingHorizontal:10,paddingVertical:8,borderWidth:1.5,borderColor:editing&&active===key?palette['brand-primary']:palette.border,borderRadius:11,backgroundColor:palette['bg-surface']}}><Text style={{fontSize:13,fontWeight:'700',color:palette['ink-secondary']}}>{key==='pickup'?t('pickup'):t('destination')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={key==='pickup'?t('choosePickup'):t('chooseDestination')} disabled={disabled||locating} onPress={()=>startEdit(key)} style={{minHeight:36,justifyContent:'center',flexDirection:'row',alignItems:'center',gap:8}}>
            <Text style={[styles.body,{fontWeight:'700',fontSize:15,flex:1,lineHeight:20}]}>{pins[key]?(displayPlace(pins[key]!,labels[key+'Label' as keyof typeof labels])):key==='pickup'?t('choosePickup'):t('whereTo')}</Text>
            <Icon name={key==='pickup'?'search':'navigation'} size={16}/>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button"
          accessibilityLabel={key==='pickup'?t(locating?'locating':'useLocation'):t('swapRoute')}
          disabled={disabled||locating||(key==='dropoff'&&!(pins.pickup&&pins.dropoff))}
          accessibilityState={{disabled:disabled||locating||(key==='dropoff'&&!(pins.pickup&&pins.dropoff)),busy:key==='pickup'&&locating}}
          onPress={key==='pickup'?()=>void locate():swapRoute}
          style={({pressed})=>({width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:12,backgroundColor:palette['bg-surface-3'],opacity:(pressed||disabled||locating||(key==='dropoff'&&!(pins.pickup&&pins.dropoff)))?0.4:1})}>
          <Icon name={key==='pickup'?'compass':'swap'} size={19}/>
        </Pressable>
      </View>)}
      {landmarks.length>0&&!pins.pickup&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8,paddingTop:2}}>
        {landmarks.map(lm=><Pressable key={lm.id} accessibilityRole="button" disabled={disabled}
          onPress={()=>place({latitude:lm.latitude,longitude:lm.longitude},'pickup',lm.name,true)}
          style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:11,paddingVertical:7,borderRadius:99,backgroundColor:palette['brand-primary-soft'],borderWidth:1,borderColor:palette.border,opacity:pressed?0.75:1})}>
          <Icon name="mapPin" size={13} color={palette['brand-primary']}/>
          <Text numberOfLines={1} style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}}>{lm.name}</Text>
        </Pressable>)}
      </ScrollView>}
      {!!pins.pickup&&!!pins.dropoff&&<View style={{paddingTop:4,gap:8}}>
        {!!routeError&&<Text accessibilityRole="alert" style={styles.error}>{roadLimited?t('roadLimit'):routeError}</Text>}
        <Button icon="wallet" label={routeLoading?'Calculating route…':t('seePrice')} disabled={disabled||roadLimited||locating||addingStop||editing||pendingPlaceName||lookingUp.length>0||routeLoading} onPress={()=>{setRouteError('');quote(pins.pickup!,pins.dropoff!,stops,labels);}}/>
      </View>}
    </View></Reveal>
    {editing&&<Modal transparent animationType="none" onRequestClose={()=>{setEditing(false);setQuery('');Keyboard.dismiss();}}>
      <StatusBar barStyle="dark-content" backgroundColor={palette['bg-surface']}/>
      <SafeAreaView edges={['top','bottom']} style={{flex:1,backgroundColor:palette['bg-canvas']}}>
        <Reveal duration={220}><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:16,backgroundColor:palette['bg-surface'],borderBottomWidth:1,borderColor:palette.border}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:8,padding:8,borderRadius:12,backgroundColor:active==='pickup'?palette['brand-primary-soft']:palette['brand-accent-soft']}}>
            <Icon name={active==='pickup'?'mapPin':'navigation'} size={19}/><Text style={styles.heading}>{t(active==='pickup'?'pickup':'destination')}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('closeSearch')} onPress={()=>{setEditing(false);setQuery('');Keyboard.dismiss();}}
            style={{width:44,height:44,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:palette['bg-surface-3']}}><Icon name="close"/></Pressable>
        </View></Reveal>
        <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1}}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:12}}>
            <View style={{...styles.input,flexDirection:'row',alignItems:'center',gap:10}}>
              <Icon name="search" size={20}/>
              <TextInput autoFocus accessibilityLabel={t(active==='pickup'?'choosePickup':'chooseDestination')} value={query} onChangeText={setQuery}
                placeholder={t(active==='pickup'?'choosePickup':'whereTo')} placeholderTextColor={palette['ink-secondary']} maxLength={160} editable={!disabled}
                style={[styles.body,{flex:1,paddingVertical:10}]}/>
              {!!query&&<Pressable accessibilityRole="button" accessibilityLabel={t('clearPlaceSearch')} onPress={()=>setQuery('')} style={{padding:8}}><Icon name="close" size={18}/></Pressable>}
            </View>
            <View style={{flexDirection:'row',gap:8}}>
              <View style={{flex:1}}><Button secondary icon="compass" label={t(locating?'locating':'useLocation')} disabled={disabled||locating} onPress={()=>void locate(active)}/></View>
              <View style={{flex:1}}><Button secondary icon="mapPin" label={t('chooseMap')} disabled={locating} onPress={()=>{setEditing(false);setQuery('');Keyboard.dismiss();}}/></View>
            </View>
            <Text style={styles.heading}>{query.trim()?t('nearby'):t('saved')}</Text>
            {suggestions.map((p,i)=><Pressable accessibilityRole="button" key={p.label+i} disabled={disabled||locating} onPress={()=>place(p,active,p.label,true)}
              style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:12,minHeight:60,padding:12,borderWidth:1,borderColor:palette.border,borderRadius:14,backgroundColor:palette['bg-surface'],opacity:pressed?0.7:1})}>
              <View style={{width:35,height:35,borderRadius:11,alignItems:'center',justifyContent:'center',backgroundColor:palette['bg-surface-2']}}><Icon name="mapPin" size={19}/></View>
              <Text style={[styles.body,{flex:1}]}>{p.label==='Recent destination'?t('pPin'):p.label}</Text><Icon name="navigation"  size={17}/>
            </Pressable>)}
            {searching&&<Text accessibilityLiveRegion="polite" style={styles.muted}>{t('pFinding')}</Text>}
            {!searching&&!suggestions.length&&<Text style={styles.muted}>{t(query.trim().length<3?'pType':'pEmpty')}</Text>}
            {!!searchError&&<Text accessibilityRole="alert" style={styles.error}>{searchError}</Text>}
            {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}
    {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {stops.map((p,i)=><View key={i} style={{flexDirection:'row',alignItems:'center',gap:12}}><Icon name="pin"/><View style={{flex:1}}><Text style={styles.muted}>Stop {i+1}</Text><Text style={styles.body}>{displayPlace(p)}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={'Remove stop '+(i+1)} disabled={disabled} onPress={()=>commit({...draftRef.current,stops:draftRef.current.stops.filter((_,j)=>i!==j)})} style={{padding:12}}><Icon name="close"/></Pressable></View>)}
    <Button icon="plus" secondary label={addingStop?'Tap map to place stop':t('addStop')} disabled={disabled||stops.length>=3||addingStop} onPress={()=>{setAddingStop(true);setEditing(false);setQuery('');Keyboard.dismiss();}}/>
    {!(pins.pickup&&pins.dropoff)&&<>
      {!!routeError&&<Text accessibilityRole="alert" style={styles.error}>{roadLimited?t('roadLimit'):routeError}</Text>}
      <Button icon="wallet" label={t('seePrice')} disabled={disabled||roadLimited||locating||addingStop||editing||pendingPlaceName||lookingUp.length>0||!pins.pickup||!pins.dropoff} onPress={()=>{setRouteError('');quote(pins.pickup!,pins.dropoff!,stops,labels);}}/>
    </>}
    <Places routeId={area.id} pickup={pins.pickup} dropoff={pins.dropoff} disabled={disabled||locating} choose={(point,key,label)=>place(point,key,label,true)}/>
  </View>;
}

export function DriverMap({ point }: { point: Point }) {
  return googleMapsEnabled ? <GoogleMap center={point} driver={point} follow /> : null;
}
