import {Component,type ReactNode} from 'react';
import {View,Text,Pressable} from 'react-native';
import {localized} from './Language';
import {request} from './client';

export class ScreenRecovery extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(){
    // Do not upload exception text, navigation state or component stacks.
    void request('screen-error',{}).catch(()=>{});
  }
  render(){
    if(!this.state.failed)return this.props.children;
    return <View style={{flex:1,justifyContent:'center',padding:28,gap:20,backgroundColor:'#FFFCF5'}}>
      <Text accessibilityRole="alert" style={{color:'#0B3F36',textAlign:'center',fontSize:18}}>{localized('screenInterrupted')}</Text>
      <Pressable accessibilityRole="button" onPress={()=>this.setState({failed:false})}
        style={{alignSelf:'center',borderRadius:28,minHeight:52,paddingHorizontal:28,justifyContent:'center',backgroundColor:'#0B3F36'}}>
        <Text style={{fontWeight:'700',color:'#fff'}}>{localized('uiRetryNow')}</Text>
      </Pressable>
    </View>;
  }
}
