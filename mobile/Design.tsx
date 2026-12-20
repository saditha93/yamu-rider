import {useLanguage} from './Language';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {AccessibilityInfo,Animated,AppState,Pressable,Text,View} from 'react-native';
import Svg,{Path,Circle,Defs,LinearGradient,Stop,Rect} from 'react-native-svg';

export type IconName='home'|'route'|'shield'|'user'|'wallet'|'car'|'pin'|'arrow'|'check'|'clock'|'search'|'menu'|'phone'|'message'|'plus'|'close'|'power'|'navigation'|'key'|'receipt'|'alert'|'location';
const paths:Record<IconName,string>={
  home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',route:'M6 5h7a4 4 0 0 1 0 8h-2a3 3 0 0 0 0 6h7',shield:'M12 3 21 7v6c0 4-4 7-9 9-5-2-9-5-9-9V7z M8 12l3 3 5-6',user:'M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',wallet:'M3 5h16v3H3z M3 8h18v13H3z M16 13h5v4h-5z',car:'M4 16v4 M20 16v4 M3 16v-5l3-6h12l3 6v5z M3 11h18 M7 14h1 M16 14h1',pin:'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0z',arrow:'M5 12h14 M13 6l6 6-6 6',check:'M5 12l4 4L19 6',clock:'M12 7v5l3 2',search:'M16 16l5 5',menu:'M4 6h16M4 12h16M4 18h16',
  phone:'M5 3h4l2 5-3 2a15 15 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2C9 21 3 15 3 5a2 2 0 0 1 2-2z',message:'M4 4h16v12H9l-5 4z M8 9h8M8 12h5',plus:'M12 5v14M5 12h14',close:'M6 6l12 12M18 6 6 18',power:'M12 3v9M6 6a9 9 0 1 0 12 0',navigation:'M21 3 3 10l8 3 3 8z',key:'M14 10a5 5 0 1 0-5 5l-6 6h5v-3h3v-3',receipt:'M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8M8 12h8M8 16h4',alert:'M12 3 2 21h20z M12 9v5M12 17v.2',location:'M12 2v4M12 18v4M2 12h4M18 12h4',
};
export function Icon({name,color='#173e38',size=25}:{name:IconName;color?:string;size?:number}){
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
    <Path d={paths[name]}/>{name==='user'&&<Circle cx={12} cy={7} r={4}/>} {name==='pin'&&<Circle cx={12} cy={10} r={2.5}/>} {name==='route'&&<><Circle cx={5} cy={5} r={2}/><Circle cx={19} cy={19} r={2}/></>}{name==='clock'&&<Circle cx={12} cy={12} r={9}/>} {name==='search'&&<Circle cx={10} cy={10} r={6}/>} {name==='location'&&<><Circle cx={12} cy={12} r={8}/><Circle cx={12} cy={12} r={2}/></>}
  </Svg>;
}
function useMotion(){
  const [allowed,setAllowed]=useState(false);
  useEffect(()=>{let alive=true;let reduced=true;let active=AppState.currentState==='active'||AppState.currentState===null;const update=()=>{if(alive)setAllowed(!reduced&&active);};
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{reduced=value;update();}).catch(()=>{});
    const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>{reduced=value;update();});
    const lifecycle=AppState.addEventListener('change',value=>{active=value==='active';update();});
    return()=>{alive=false;motion.remove();lifecycle.remove();};
  },[]);return allowed;
}
export function Reveal({children}:{children:ReactNode}){
  const value=useRef(new Animated.Value(1)).current;const motion=useMotion();
  useEffect(()=>{if(!motion){value.setValue(1);return;}value.setValue(.85);const animation=Animated.timing(value,{toValue:1,duration:220,useNativeDriver:true});animation.start();return()=>animation.stop();},[value,motion]);
  return <Animated.View style={{gap:14,opacity:value,transform:[{translateY:value.interpolate({inputRange:[.85,1],outputRange:[6,0]})}]}}>{children}</Animated.View>;
}
export function StatusIllustration({kind,title,subtitle,animate=false}:{kind:IconName;title:string;subtitle?:string;animate?:boolean}){
  const value=useRef(new Animated.Value(0)).current;const motion=useMotion();
  useEffect(()=>{if(!motion||!animate){value.setValue(0);return;}const animation=Animated.loop(Animated.sequence([Animated.timing(value,{toValue:1,duration:850,useNativeDriver:true,isInteraction:false}),Animated.timing(value,{toValue:0,duration:850,useNativeDriver:true,isInteraction:false})]));animation.start();return()=>{animation.stop();value.setValue(0);};},[motion,animate,value]);
  return <View style={{flexDirection:'row',alignItems:'center',gap:14,padding:16,borderRadius:22,backgroundColor:'#e3f0ea',borderWidth:1,borderColor:'#cbded5'}}>
    <View style={{width:62,height:62,alignItems:'center',justifyContent:'center'}}><Animated.View style={{position:'absolute',width:58,height:58,borderRadius:29,backgroundColor:'#b5dbc9',opacity:value.interpolate({inputRange:[0,1],outputRange:[.6,.2]}),transform:[{scale:value.interpolate({inputRange:[0,1],outputRange:[.85,1.15]})}]}}/><View style={{width:46,height:46,borderRadius:23,backgroundColor:'white',alignItems:'center',justifyContent:'center'}}><Icon name={kind} size={29}/></View></View>
    <View style={{flex:1}}><Text style={{fontSize:20,fontWeight:'800',color:'#15352f'}}>{title}</Text>{subtitle&&<Text style={{fontSize:15,color:'#3e5952',marginTop:4}}>{subtitle}</Text>}</View>
  </View>;
}
export function RouteSummary({pickup,dropoff}:{pickup:string;dropoff:string}){
  const {t}=useLanguage();
  return <View style={{gap:10,paddingVertical:5}}>{[{title:t('pickup'),value:pickup,icon:'pin' as const},{title:t('dropoff'),value:dropoff,icon:'route' as const}].map((row,i)=><View key={row.title} style={{flexDirection:'row',alignItems:'center',gap:12}}><View style={{width:44,height:44,borderRadius:14,backgroundColor:i?'#fff0ce':'#e5f3ef',alignItems:'center',justifyContent:'center'}}><Icon name={row.icon}/></View><View style={{flex:1}}><Text style={{color:'#536761',fontSize:14,fontWeight:'600'}}>{row.title}</Text><Text style={{color:'#15352f',fontWeight:'700',fontSize:18}}>{row.value===t('currentLocation')?t('currentLocation'):row.value==='Current location'?t('currentLocation'):locationLabel(row.value,i?t('destinationPin'):t('pickupPin'))}</Text></View></View>)}</View>;
}
export function locationLabel(value:string,fallback:string){return !value.trim()||/^(unknown|undefined|null)( address)?$/i.test(value.trim())||/^[-+]?\d+(\.\d+)?,\s*[-+]?\d+(\.\d+)?$/.test(value.trim())?fallback:value;}
export function Tile({icon,title,subtitle,onPress,disabled}:{icon:IconName;title:string;subtitle?:string;onPress:()=>void;disabled?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={subtitle} accessibilityState={{disabled:!!disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:13,padding:15,minHeight:76,backgroundColor:pressed?'#e3f0ea':'white',borderRadius:18,borderWidth:1,borderColor:'#dce7e2',opacity:disabled?.5:1})}><View style={{padding:11,backgroundColor:'#e6f1ed',borderRadius:14}}><Icon name={icon} size={28}/></View><View style={{flex:1}}><Text style={{fontSize:19,color:'#173e38',fontWeight:'700'}}>{title}</Text>{subtitle&&<Text style={{fontSize:15,color:'#536761',marginTop:3}}>{subtitle}</Text>}</View><Icon name="arrow" size={20}/></Pressable>;
}

export function HeritageHero({icon,title,subtitle,children}:{icon:IconName;title:string;subtitle?:string;children?:ReactNode}){
  return <Reveal><View style={{overflow:'hidden',borderRadius:26,backgroundColor:'#0B3F36',padding:22,gap:14}}>
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:'absolute',inset:0}}>
      <Svg width="100%" height="100%" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice">
        <Defs><LinearGradient id="heritage" x1="0%" y1="0%" x2="100%" y2="100%"><Stop offset="0" stopColor="#082E27"/><Stop offset="1" stopColor="#1F836C"/></LinearGradient></Defs>
        <Rect width={400} height={220} fill="url(#heritage)"/>
        {[0,1,2,3,4].map(line=><Path key={line} d={`M-16 ${36+line*36} Q82 ${-6+line*36} 177 ${38+line*36} T423 ${28+line*36}`} stroke="#FFD670" strokeOpacity={0.19} fill="none"/>)}
      </Svg>
    </View>
    <View style={{alignSelf:'flex-start',padding:11,borderRadius:15,backgroundColor:'#FFB82E'}}><Icon name={icon} size={29}/></View>
    <Text accessibilityRole="header" style={{fontSize:30,fontWeight:'800',color:'white'}}>{title}</Text>
    {subtitle&&<Text style={{fontSize:16,color:'#F0F7F2'}}>{subtitle}</Text>}
    {children}
  </View></Reveal>;
}
