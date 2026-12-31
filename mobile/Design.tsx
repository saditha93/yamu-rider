import {localized as screenText} from './Language';
import {useLanguage} from './Language';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {AccessibilityInfo,Animated,AppState,Easing,Pressable,Text,View} from 'react-native';
import Svg,{Defs,LinearGradient,Path,Pattern,Rect,Stop,SvgXml} from 'react-native-svg';
import {contour,icons,illustrations,logo,logoCab,logoLane,palette} from './HeritageAssets';

const aliases = {
  pin:'mapPin', wallet:'cash', arrow:'navigation', menu:'settings',
  message:'chat', close:'x', power:'zap', key:'lock', location:'compass', qr:'receipt',
} as const;
export type IconName=keyof typeof icons|keyof typeof aliases;
const arrowSvg='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>';
export function Icon({name,color=palette['brand-primary'],size=25}:{name:IconName;color?:string;size?:number}){
  const xml=(name==='arrow'?arrowSvg:icons[aliases[name as keyof typeof aliases]??name as keyof typeof icons])??icons.shield;
  return <SvgXml xml={xml.replaceAll('currentColor',color)} width={size} height={size} accessible={false}/>;
}
let cachedReduced:boolean|null=null;
export function useMotion(){
  const [allowed,setAllowed]=useState(()=>cachedReduced===false&&(AppState.currentState==='active'||AppState.currentState===null));
  useEffect(()=>{let alive=true;let reduced=cachedReduced??true;let active=AppState.currentState==='active'||AppState.currentState===null;const update=()=>{if(alive)setAllowed(!reduced&&active);};
    if(cachedReduced!==null)update();
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{cachedReduced=value;reduced=value;update();}).catch(()=>{});
    const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>{cachedReduced=value;reduced=value;update();});
    const lifecycle=AppState.addEventListener('change',value=>{active=value==='active';update();});
    return()=>{alive=false;motion.remove();lifecycle.remove();};
  },[]);return allowed;
}
export function PulseHalo({children,active=true,color='#DC2626',radius=16}:{children:ReactNode;active?:boolean;color?:string;radius?:number}){
  const motion=useMotion();
  const pulse=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    if(!motion||!active){pulse.setValue(0);return;}
    const animation=Animated.loop(Animated.sequence([
      Animated.timing(pulse,{toValue:1,duration:950,easing:Easing.out(Easing.ease),useNativeDriver:true,isInteraction:false}),
      Animated.timing(pulse,{toValue:0,duration:950,easing:Easing.in(Easing.ease),useNativeDriver:true,isInteraction:false}),
    ]));
    animation.start();
    return()=>{animation.stop();pulse.setValue(0);};
  },[motion,active,pulse]);
  return <View style={{position:'relative'}}>
    {active&&<Animated.View pointerEvents="none" style={{position:'absolute',inset:-3,borderRadius:radius+3,borderWidth:2,borderColor:color,opacity:pulse.interpolate({inputRange:[0,1],outputRange:[.18,.68]}),transform:[{scale:pulse.interpolate({inputRange:[0,1],outputRange:[1,1.03]})}]}}/>}
    {children}
  </View>;
}
export function Reveal({children,duration=240,pop=false}:{children:ReactNode;duration?:number;pop?:boolean}){
  const value=useRef(new Animated.Value(1)).current;
  const motion=useMotion();
  useEffect(()=>{
    if(!motion){value.setValue(1);return;}
    value.setValue(0);
    const animation=Animated.timing(value,{toValue:1,duration,useNativeDriver:true,easing:Easing.bezier(.22,1.18,.36,1)});
    animation.start();
    return()=>animation.stop();
  },[duration,value,motion]);
  const opacity=value.interpolate({inputRange:[0,1],outputRange:[0,1],extrapolate:'clamp'});
  const transform=pop
    ? [{scale:value.interpolate({inputRange:[0,1],outputRange:[.92,1]})}]
    : [{translateY:value.interpolate({inputRange:[0,1],outputRange:[16,0]})}];
  return <Animated.View style={{gap:14,opacity,transform}}>{children}</Animated.View>;
}

const AnimatedPath=Animated.createAnimatedComponent(Path);

export function BrandEmblem({size=40}:{size?:number}){
  const motion=useMotion();
  const taxi=useRef(new Animated.Value(0)).current;
  const road=useRef(new Animated.Value(34)).current;
  useEffect(()=>{
    taxi.setValue(0);
    road.setValue(motion?34:0);
    if(!motion)return;
    const cab=Animated.loop(Animated.sequence([.45,.75,1].map((toValue,index)=>Animated.timing(taxi,{
      toValue,duration:[1170,780,650][index],easing:Easing.bezier(.42,0,.58,1),useNativeDriver:true,isInteraction:false,
    }))));
    const lane=Animated.loop(Animated.timing(road,{toValue:0,duration:1400,easing:Easing.linear,useNativeDriver:false,isInteraction:false}));
    cab.start();
    lane.start();
    return()=>{cab.stop();lane.stop();};
  },[motion,road,taxi]);
  const scale=size/64;
  const interpolate=(outputRange:number[])=>taxi.interpolate({inputRange:[0,.45,.75,1],outputRange:outputRange.map(value=>value*scale)});
  return <View style={{width:size,height:size}} accessible={false} importantForAccessibility="no-hide-descendants">
    <SvgXml xml={logo} width={size} height={size}/>
    <View pointerEvents="none" style={{position:'absolute',inset:0}}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <AnimatedPath d={logoLane} stroke={palette['brand-primary']} strokeWidth={2} strokeDasharray="3.2 3.8" strokeLinecap="round" strokeDashoffset={road}/>
      </Svg>
    </View>
    <Animated.View pointerEvents="none" style={{position:'absolute',left:0,top:0,transform:[
      {translateX:interpolate([35,37,34.5,35])},{translateY:interpolate([9,7.5,9.5,9])},
      {rotate:taxi.interpolate({inputRange:[0,.45,.75,1],outputRange:['0deg','-2deg','1.5deg','0deg']})},
    ],transformOrigin:'top left'}}>
      <SvgXml xml={logoCab} width={size} height={size}/>
    </Animated.View>
  </View>;
}

export function Contours({opacity=1}:{opacity?:number}){
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{position:'absolute',inset:0,opacity}}>
    <Svg width="100%" height="100%">
      <Defs><Pattern id="contour" width={128} height={128} patternUnits="userSpaceOnUse"><SvgXml xml={contour} width={128} height={128}/></Pattern></Defs>
      <Rect width="100%" height="100%" fill="url(#contour)"/>
    </Svg>
  </View>;
}

export function OnboardingArt({step}:{step:number}){
  const motion=useMotion();
  const dash=useRef(new Animated.Value(34)).current;
  const artwork=illustrations[step];
  const lane=artwork.match(/<path d="([^"]+)"[^>]+style="animation:yamu-route-flow ([\d.]+)s linear infinite"\/>/);
  const viewBox=artwork.match(/viewBox="([^"]+)"/)?.[1]??"0 0 260 140";
  const dashArray=lane?.[0].match(/stroke-dasharray="([^"]+)"/)?.[1]??"7 8";
  const strokeWidth=Number(lane?.[0].match(/stroke-width="([^"]+)"/)?.[1]??2.6);
  useEffect(()=>{
    dash.setValue(motion?34:0);
    if(!motion||!lane)return;
    const animation=Animated.loop(Animated.timing(dash,{toValue:0,duration:Math.round(Number(lane[2])*1000),easing:Easing.linear,useNativeDriver:false,isInteraction:false}));
    animation.start();
    return()=>animation.stop();
  },[dash,motion,step,!!lane]);
  return <Reveal pop duration={260}><View style={{height:178,padding:14,borderRadius:22,borderWidth:1,borderColor:'rgba(255,214,112,0.26)',backgroundColor:'rgba(255,255,255,0.10)'}}>
    <View style={{flex:1}}>
      <SvgXml xml={lane?artwork.replace(lane[0],''):artwork} width="100%" height="100%" accessible={false}/>
      {lane&&<View pointerEvents="none" style={{position:'absolute',inset:0}}>
        <Svg width="100%" height="100%" viewBox={viewBox} accessible={false}>
          <AnimatedPath d={lane[1]} fill="none" stroke={palette['brand-accent']} strokeWidth={strokeWidth} strokeDasharray={dashArray} strokeDashoffset={dash}/>
        </Svg>
      </View>}
    </View>
  </View></Reveal>;
}
export function StatusIllustration({kind,title,subtitle,animate=false}:{kind:IconName;title:string;subtitle?:string;animate?:boolean}){
  const value=useRef(new Animated.Value(0)).current;const motion=useMotion();
  useEffect(()=>{
    if(!motion||!animate){value.setValue(0);return;}
    const animation=Animated.loop(Animated.timing(value,{toValue:1,duration:1800,useNativeDriver:true,isInteraction:false,easing:Easing.bezier(0,0,.58,1)}));
    animation.start();
    return()=>{animation.stop();value.setValue(0);};
  },[motion,animate,value]);
  return <View style={{flexDirection:'row',alignItems:'center',gap:14,padding:16,borderRadius:22,backgroundColor:'#e3f0ea',borderWidth:1,borderColor:'#cbded5'}}>
    <View style={{width:62,height:62,alignItems:'center',justifyContent:'center'}}><Animated.View style={{position:'absolute',width:58,height:58,borderRadius:29,backgroundColor:'#b5dbc9',opacity:value.interpolate({inputRange:[0,1],outputRange:[.9,0]}),transform:[{scale:value.interpolate({inputRange:[0,1],outputRange:[.72,2.45]})}]}}/><View style={{width:46,height:46,borderRadius:23,backgroundColor:'white',alignItems:'center',justifyContent:'center'}}><Icon name={kind} size={29}/></View></View>
    <View style={{flex:1}}><Text style={{fontSize:20,fontWeight:'800',color:'#15352f'}}>{title}</Text>{subtitle&&<Text style={{fontSize:15,color:'#3e5952',marginTop:4}}>{subtitle}</Text>}</View>
  </View>;
}
export function RouteSummary({pickup,dropoff}:{pickup:string;dropoff:string}){
  const {t}=useLanguage();
  return <View style={{gap:10,paddingVertical:5}}>{[{title:t('pickup'),value:pickup,icon:'pin' as const},{title:t('dropoff'),value:dropoff,icon:'route' as const}].map((row,i)=><View key={row.title} style={{flexDirection:'row',alignItems:'center',gap:12}}><View style={{width:44,height:44,borderRadius:14,backgroundColor:i?'#fff0ce':'#e5f3ef',alignItems:'center',justifyContent:'center'}}><Icon name={row.icon}/></View><View style={{flex:1}}><Text style={{color:'#536761',fontSize:14,fontWeight:'600'}}>{row.title}</Text><Text style={{color:'#15352f',fontWeight:'700',fontSize:18}}>{row.value===t('currentLocation')?t('currentLocation'):row.value==='Current location'?t('currentLocation'):locationLabel(row.value,i?t('destinationPin'):t('pickupPin'))}</Text></View></View>)}</View>;
}
export function locationLabel(value:string,fallback:string){
  value=value.trim().replace(/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?:,\s*|\s+)/i,'');
  return !value.trim()||/^(unknown|undefined|null)( address)?$/i.test(value.trim())||/^[-+]?\d+(\.\d+)?,\s*[-+]?\d+(\.\d+)?$/.test(value.trim())?fallback:value;}
export function Tile({icon,title,subtitle,onPress,disabled,accent}:{icon:IconName;title:string;subtitle?:string;accent?:string;onPress:()=>void;disabled?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={subtitle} accessibilityState={{disabled:!!disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:13,padding:15,minHeight:76,backgroundColor:pressed?'#e3f0ea':'white',borderRadius:18,borderWidth:1,borderColor:'#dce7e2',shadowColor:'#0B3F36',shadowOffset:{width:0,height:4},shadowOpacity:0.08,shadowRadius:10,elevation:3,opacity:disabled?.5:1})}><View style={{padding:11,backgroundColor:accent?accent+'26':'#e6f1ed',borderRadius:14}}><Icon name={icon} size={28} color={accent}/></View><View style={{flex:1}}><Text style={{fontSize:19,color:'#173e38',fontWeight:'700'}}>{title}</Text>{subtitle&&<Text style={{fontSize:15,color:'#536761',marginTop:3}}>{subtitle}</Text>}</View><Icon name="arrow" size={20}/></Pressable>;
}

export function HeritageBackdrop(){
  return <>
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{position:'absolute',inset:0}}>
      <Svg width="100%" height="100%">
        <Defs><LinearGradient id="hero" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0" stopColor="#082E27"/><Stop offset="0.45" stopColor="#0E4A3F"/><Stop offset="0.8" stopColor="#166B5B"/><Stop offset="1" stopColor="#1F836C"/>
        </LinearGradient></Defs>
        <Rect width="100%" height="100%" fill="url(#hero)"/>
      </Svg>
    </View>
    <Contours opacity={.32}/>
  </>;
}

export function HeritageHero({icon,title,subtitle,children}:{icon:IconName;title:string;subtitle?:string;children?:ReactNode}){
  return <Reveal><View style={{overflow:'hidden',borderRadius:32,backgroundColor:'#0B3F36',padding:22,gap:14}}>
    <HeritageBackdrop/>
    <View style={{alignSelf:'flex-start',padding:11,borderRadius:15,backgroundColor:'#FFB82E'}}><Icon name={icon} size={29}/></View>
    <Text accessibilityRole="header" style={{fontSize:30,fontFamily:'Fraunces_800ExtraBold',color:'white'}}>{title}</Text>
    {subtitle&&<Text style={{fontSize:16,fontFamily:'PlusJakartaSans_400Regular',color:'#F0F7F2'}}>{subtitle}</Text>}
    {children}
  </View></Reveal>;
}

export function MapLoading(){
  const motion=useMotion();
  const progress=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    if(!motion){progress.setValue(.5);return;}
    progress.setValue(0);
    const animation=Animated.loop(Animated.timing(progress,{
      toValue:1,duration:1150,easing:Easing.linear,useNativeDriver:true,isInteraction:false,
    }));
    animation.start();
    return()=>animation.stop();
  },[motion,progress]);
  return <View pointerEvents="none" style={{position:'absolute',inset:0,backgroundColor:palette['map-land'],alignItems:'center',justifyContent:'center',padding:18,gap:12}}>
    <Contours/>
    <Icon name="mapPin" size={30}/>
    <View style={{width:100,height:5,borderRadius:99,overflow:'hidden',backgroundColor:palette['bg-surface-3']}}>
      <Animated.View style={{width:200,height:5,transform:[{translateX:progress.interpolate({inputRange:[0,1],outputRange:[-200,100]})}]}}>
        <Svg width={200} height={5}><Defs><LinearGradient id="mapShimmer" x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0.2" stopColor={palette['bg-surface-3']}/><Stop offset="0.5" stopColor={palette['brand-accent']}/><Stop offset="0.8" stopColor={palette['bg-surface-3']}/>
        </LinearGradient></Defs><Rect width={200} height={5} fill="url(#mapShimmer)"/></Svg>
      </Animated.View>
    </View>
  </View>;
}

export function YamuLoader({label=screenText('uiLoading'),compact=false}:{label?:string;compact?:boolean}){
  const motion=useMotion();
  const spin=useRef(new Animated.Value(0)).current;
  const pulse=useRef(new Animated.Value(0)).current;
  const dot0=useRef(new Animated.Value(0)).current;
  const dot1=useRef(new Animated.Value(0)).current;
  const dot2=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    if(!motion){spin.setValue(0);pulse.setValue(0);dot0.setValue(0);dot1.setValue(0);dot2.setValue(0);return;}
    const r=Animated.loop(Animated.timing(spin,{toValue:1,duration:1100,easing:Easing.linear,useNativeDriver:true,isInteraction:false}));
    const p=Animated.loop(Animated.sequence([
      Animated.timing(pulse,{toValue:1,duration:1200,easing:Easing.out(Easing.ease),useNativeDriver:true,isInteraction:false}),
      Animated.timing(pulse,{toValue:0,duration:100,useNativeDriver:true,isInteraction:false}),
    ]));
    const bounce=(v:Animated.Value,delay:number)=>Animated.loop(Animated.sequence([
      Animated.delay(delay),
      Animated.timing(v,{toValue:1,duration:320,easing:Easing.out(Easing.ease),useNativeDriver:true,isInteraction:false}),
      Animated.timing(v,{toValue:0,duration:320,easing:Easing.in(Easing.ease),useNativeDriver:true,isInteraction:false}),
      Animated.delay(480-delay),
    ]));
    const b0=bounce(dot0,0),b1=bounce(dot1,160),b2=bounce(dot2,320);
    r.start();p.start();b0.start();b1.start();b2.start();
    return()=>{r.stop();p.stop();b0.stop();b1.stop();b2.stop();};
  },[motion,spin,pulse,dot0,dot1,dot2]);
  const ringSize=compact?64:84;
  return <View accessibilityLiveRegion="polite" accessibilityRole="progressbar" style={{flex:1,minHeight:compact?180:400,alignItems:'center',justifyContent:'center',padding:24,gap:16}}>
    <View style={{width:ringSize,height:ringSize,alignItems:'center',justifyContent:'center'}}>
      <Animated.View pointerEvents="none" style={{position:'absolute',width:ringSize,height:ringSize,borderRadius:ringSize/2,borderWidth:2,borderColor:palette['brand-accent'],
        opacity:pulse.interpolate({inputRange:[0,1],outputRange:[0.55,0]}),
        transform:[{scale:pulse.interpolate({inputRange:[0,1],outputRange:[0.92,1.32]})}]}}/>
      <Animated.View pointerEvents="none" style={{position:'absolute',width:ringSize,height:ringSize,borderRadius:ringSize/2,borderWidth:3.5,borderColor:palette['bg-surface-3'],borderTopColor:palette['brand-primary'],borderRightColor:palette['brand-accent'],
        transform:[{rotate:spin.interpolate({inputRange:[0,1],outputRange:['0deg','360deg']})}]}}/>
      <BrandEmblem size={compact?38:48}/>
    </View>
    <Text style={{fontSize:compact?14:16,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary'],textAlign:'center'}}>{label}</Text>
    <View style={{flexDirection:'row',alignItems:'center',gap:6}} accessible={false}>
      {[dot0,dot1,dot2].map((d,i)=><Animated.View key={i} style={{width:7,height:7,borderRadius:4,backgroundColor:i===1?palette['brand-accent']:palette['brand-primary'],
        opacity:d.interpolate({inputRange:[0,1],outputRange:[0.35,1]}),
        transform:[{translateY:d.interpolate({inputRange:[0,1],outputRange:[0,-5]})}]}}/>)}
    </View>
  </View>;
}
