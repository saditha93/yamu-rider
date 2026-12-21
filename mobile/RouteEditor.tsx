import {useLanguage} from './Language';
import {useState} from 'react';
import {Modal,ScrollView,Text,View} from 'react-native';
import {locationLabel} from './Design';
import {GoogleMap,googleMapsEnabled,decodeRoute} from './GoogleMap';
import {Button,styles} from './Ui';
import {request,fare,type Trip} from './client';

type Point={latitude:number;longitude:number};
type Preview={id:string;dropoff:string;encodedPolyline?:string;fareMinor:number;previousFareMinor:number;meters:number;durationSeconds:number};
export function RouteEditor({trip,disabled,applied}:{trip:Trip;disabled:boolean;applied:(trip:Trip)=>void}){
  const {t}=useLanguage();
  const [open,setOpen]=useState(false);
  const [stops,setStops]=useState<Point[]>([]);
  const [destination,setDestination]=useState<Point>();
  const [adding,setAdding]=useState(false);
  const [preview,setPreview]=useState<Preview>();
  const [version,setVersion]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if(!trip.mapDetails || !googleMapsEnabled)return null;
  const completed=trip.completedStops??0;
  function begin(){
    setStops(trip.mapDetails?.stops??[]);
    setDestination(trip.mapDetails?.dropoff);setVersion(trip.version);
    setPreview(undefined);setAdding(false);setError('');setOpen(true);
  }
  async function update(confirm:boolean){
    setBusy(true);setError('');
    try{
      if(confirm && preview){
        applied(await request<Trip>('trips/'+trip.id+'/route-confirm',{revision:preview.id}));
        setOpen(false);setPreview(undefined);
      }else{
        setPreview(await request<Preview>('trips/'+trip.id+'/route-preview',{dropoff:destination,stops,version}));
      }
    }catch(e){setError(e instanceof Error?e.message:'Could not revise route.');}
    finally{setBusy(false);}
  }
  if(!open)return <Button secondary label={t('changeRoute')} disabled={disabled} onPress={begin}/>;
  return <Modal visible={open} animationType="slide" onRequestClose={()=>{if(!busy)setOpen(false);}}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:24,paddingTop:56,gap:12,backgroundColor:"#f7f5ed",flexGrow:1}}>
    <Text style={styles.heading}>Edit route</Text>
    <Text style={styles.muted}>Tap the map for the new destination. To add a stop, select Add stop first. Completed stops remain in the fare. The revised total uses the full planned route from pickup.</Text>
    <GoogleMap center={trip.mapDetails.pickup} pickup={trip.mapDetails.pickup} dropoff={destination} stops={stops} route={decodeRoute(preview?.encodedPolyline)}
      choose={point=>{if(busy||disabled||version!==trip.version)return;setPreview(undefined);if(adding){setStops(old=>old.length<3?[...old,point]:old);setAdding(false);}else setDestination(point);}}/>
    {stops.map((p,i)=><View key={i}><Text style={styles.body}>Stop {i+1} · Selected on map</Text>
      {i>=completed && <Button secondary label={'Remove stop '+(i+1)} disabled={busy||disabled} onPress={()=>{setStops(old=>old.filter((_,j)=>i!==j));setPreview(undefined);}}/>}</View>)}
    <Button secondary label={adding?'Tap map to place stop':'Add stop'} disabled={busy||disabled||adding||stops.length>=3} onPress={()=>setAdding(true)}/>
    {destination && <Text style={styles.body}>{t('destination')} · {locationLabel(preview?.dropoff??(destination===trip.mapDetails.dropoff?trip.dropoff:''),t('selectedMap'))}</Text>}
    {version!==trip.version && <Text style={styles.error}>Ride has changed. Close and reopen route editing.</Text>}
    {preview && <><Text style={styles.heading}>{fare(preview.previousFareMinor)} → {fare(preview.fareMinor)}</Text>
      <Text style={styles.body}>{(preview.meters/1000).toFixed(2)} km · Estimate expires in 3 minutes</Text>
      <Button label="Confirm revised fare" disabled={busy||disabled||version!==trip.version} onPress={()=>void update(true)}/></>}
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button label="Calculate revised fare" disabled={busy||disabled||!destination||adding||version!==trip.version} onPress={()=>void update(false)}/>
    <Button secondary label="Close route editor" disabled={busy} onPress={()=>setOpen(false)}/>
    </ScrollView>
  </Modal>;
}
