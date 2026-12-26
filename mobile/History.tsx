import {useLanguage} from './Language';
import {RouteSummary,Tile,Reveal,YamuLoader} from './Design';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { fare, request, type Trip } from './client';
import { Button, CashReceipt, styles } from './Ui';

type Review = { stars: number; comment: string };
type Issue = { category: string; status: string; reply: string | null };
type Entry = Trip & { endedAt: string; review: Review | null; issue: Issue | null; cancellationReason?: string };
type Page = { items: Entry[]; next: string | null };
const when = new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });

function Report({ id, initial }: { id: string; initial: Issue | null }) {
  const {t}=useLanguage();
  const [issue, setIssue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [category, choose] = useState('');
  const [details, edit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send() {
    setBusy(true);
    setError('');
    try { setIssue(await request<Issue>('support', { tripId: id, category, details: details.trim() })); }
    catch (e) { setError(e instanceof Error ? e.message : 'Try again.'); }
    finally { setBusy(false); }
  }
  if (issue) return <View style={{ gap: 6 }}>
    <Text style={styles.body}>Support · {issue.category} · {issue.status}</Text>
    {!!issue.reply && <Text selectable style={styles.body}>Dispatch · {issue.reply}</Text>}
  </View>;
  if (!open) return <Button secondary label={t('reportProblem')} onPress={() => setOpen(true)} />;
  return <>
    <Text style={styles.heading}>{t('contactDispatch')}</Text>
    <Text style={styles.muted}>One report per ride. For emergencies, contact local emergency services directly.</Text>
    {['Fare', 'Lost item', 'Conduct', 'Other'].map(value =>
      <Button key={value} secondary={value !== category} disabled={busy} label={(value === category ? '✓ ' : '') + value}
        onPress={() => choose(value)} />)}
    <TextInput accessibilityLabel="Problem details" multiline maxLength={1000} editable={!busy}
      style={[styles.input, { minHeight: 90 }]} placeholder={t('reportPlaceholder')}
      placeholderTextColor="#536761" value={details} onChangeText={edit} />
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Button disabled={busy || !category || details.trim().length < 5} label={busy ? 'Sending…' : 'Send report'} onPress={() => void send()} />
    <Button secondary disabled={busy} label={t('cancelReport')} onPress={() => setOpen(false)} />
  </>;
}

type RebookDraft={pickup:{latitude:number;longitude:number};dropoff:{latitude:number;longitude:number};stops:{latitude:number;longitude:number}[];pickupLabel?:string;dropoffLabel?:string};
function Record({ item, onRebook }: { item: Entry; onRebook?: (draft: RebookDraft) => void }) {
  const {t}=useLanguage();
  const [expanded, setExpanded] = useState(false);
  const canRebook=Boolean(onRebook&&item.mapDetails?.pickup&&item.mapDetails?.dropoff);
  return <View style={styles.card}>
    <Text style={styles.muted}>{when.format(new Date(item.endedAt))} · {item.status}</Text>
    <RouteSummary pickup={item.pickup} dropoff={item.dropoff}/>
    {item.status === 'completed' ? <CashReceipt trip={item} /> :
      <Text style={styles.muted}>{item.cancellationReason ?? 'Cancelled'} · #{item.id.slice(0, 12).toUpperCase()}</Text>}
      {!!item.cancellationMinor&&<Text style={styles.body}>Uncollected cancellation fee · {fare(item.cancellationMinor)}</Text>}
      {!!item.waitingMinor&&<Text style={styles.body}>Waiting charge included · {fare(item.waitingMinor)}</Text>}
    <View style={{flexDirection:'row',gap:8}}>
      {canRebook&&<View style={{flex:1}}><Button icon="car" label={t('rebookRide')} onPress={()=>onRebook?.({pickup:item.mapDetails!.pickup!,dropoff:item.mapDetails!.dropoff!,stops:item.mapDetails?.stops??[],pickupLabel:item.pickup,dropoffLabel:item.dropoff})}/></View>}
      <View style={{flex:1}}><Button secondary label={expanded ? 'Close details' : item.issue ? 'Support · ' + item.issue.status : 'Lost item / Issue'}
        onPress={() => setExpanded(v => !v)} /></View>
    </View>
    <View style={{ display: expanded ? "flex" : "none", gap: 10 }}>
      {item.status === 'completed' && <Rating id={item.id} initial={item.review} />}
      <Report id={item.id} initial={item.issue} />
    </View>
  </View>;
}

export function RideHistory() {
  const [open, setOpen] = useState(false);
  return <>
    <Tile icon="route" title={open?'Close ride history':'Ride history & receipts'} subtitle="View your trips and receipts" onPress={()=>setOpen(v=>!v)}/>
    {open && <Reveal><HistoryList /></Reveal>}
  </>;
}

export function HistoryList({ onRebook }: { onRebook?: (draft: RebookDraft) => void } = {}) {
  const {t}=useLanguage();
  const [items, setItems] = useState<Entry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [query, setQuery] = useState({ cursors: [''] });
  const cursor=query.cursors[query.cursors.length-1];
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setFailed(false);
    request<Page>('history' + (cursor ? '?before=' + encodeURIComponent(cursor) : ''), undefined, controller.signal)
      .then(page => {
        if (controller.signal.aborted) return;
        setItems(page.items);
        setNext(page.next);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [cursor,query]);
  return <>
    <Text style={styles.heading}>{t('yourRides')}</Text>
    {busy ? <YamuLoader compact label={t('loadingRides')}/> : failed ?
      <Button secondary label={t('retryHistory')} onPress={() => setQuery({...query})}/> :
      items.length ? items.map(item=><Record key={item.id} item={item} onRebook={onRebook}/>) : <Text style={styles.muted}>{t('noHistory')}</Text>}
    {(query.cursors.length>1||next)&&<View style={{gap:8}}>
      {query.cursors.length>1&&<Button secondary label={t('newerRides')} disabled={busy} onPress={()=>{
        setBusy(true);setQuery({cursors:query.cursors.slice(0,-1)});
      }}/>}
      {next&&!failed&&<Button secondary label={t('earlierRides')} disabled={busy} onPress={()=>{
        setBusy(true);setQuery({cursors:[...query.cursors,next]});
      }}/>}
    </View>}
  </>;
}

export function Rating({ id, initial, initialTip = 0 }: { id: string; initial?: Review | null; initialTip?: number }) {
  const {t}=useLanguage();
  const [review, setReview] = useState(initial);
  const [tipMinor, setTipMinor] = useState(initialTip);
  const [tipSaved, setTipSaved] = useState(initialTip > 0);
  const [tipBusy, setTipBusy] = useState(false);
  const [stars, rate] = useState(0);
  const [comment, edit] = useState('');
  const [tipPresets, setTipPresets] = useState<number[]>([10000, 20000, 50000]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    request<{ tipPresetsLkr?: number[] }>('config/public', undefined, ctrl.signal)
      .then(cfg => {
        if (!ctrl.signal.aborted && Array.isArray(cfg.tipPresetsLkr) && cfg.tipPresetsLkr.length) {
          setTipPresets(cfg.tipPresetsLkr.map(n => Math.round(n * 100)));
        }
      }).catch(() => {});
    return () => ctrl.abort();
  }, []);
  async function sendTip(amount: number) {
    setTipBusy(true);
    setError('');
    try {
      const res = await request<{ tipMinor: number }>(`trips/${id}/tip`, { tipMinor: amount });
      setTipMinor(res.tipMinor);
      setTipSaved(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save tip.'); }
    finally { setTipBusy(false); }
  }
  async function send() {
    setBusy(true);
    setError('');
    try { setReview(await request<Review>('reviews', { tripId: id, stars, comment: comment.trim() })); }
    catch (e) { setError(e instanceof Error ? e.message : 'Please retry.'); }
    finally { setBusy(false); }
  }
  const tipSection = <View style={{gap:8,padding:12,borderRadius:14,backgroundColor:'#FBF8F3',borderWidth:1,borderColor:'#E5DEC9'}}>
    <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold'}]}>Add a cash tip for your driver</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
      {[0, ...tipPresets].map(amount => {
        const selected = tipSaved && tipMinor === amount;
        return <Pressable key={amount} accessibilityRole="button" accessibilityState={{selected}} disabled={tipBusy} onPress={() => void sendTip(amount)}
          style={({pressed})=>({paddingHorizontal:12,paddingVertical:9,borderRadius:99,borderWidth:1.5,borderColor:selected?'#0F3D3E':'#D8D0BE',backgroundColor:selected?'#FFE3A4':'white',opacity:pressed||tipBusy?0.6:1})}>
          <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold'}]}>{amount === 0 ? 'No tip' : '+' + fare(amount)}</Text>
        </Pressable>;
      })}
    </View>
    {tipSaved && tipMinor > 0 && <Text style={styles.muted}>Tip recorded · {fare(tipMinor)}</Text>}
  </View>;
  if (review) return <>
    {tipSection}
    <Text style={styles.heading}>Your rating · {review.stars}/5</Text>
    {!!review.comment && <Text style={styles.body}>{review.comment}</Text>}
  </>;
  return <>
    {tipSection}
    <Text style={styles.heading}>{t('rateDriver')}</Text>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {[1, 2, 3, 4, 5].map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={n + ' out of 5'}
        accessibilityState={{ selected: stars === n }} disabled={busy} onPress={() => rate(n)}
        style={{ flex: 1, alignItems: 'center', minHeight: 48 }}>
        <Text style={{ fontSize: 34, color: n <= stars ? '#a86200' : '#61756d' }}>{n <= stars ? '★' : '☆'}</Text>
      </Pressable>)}
    </View>
    {stars > 0 && <>
      <Text style={styles.muted}>Your comment goes to dispatch. Drivers see their average rating.</Text>
      <TextInput accessibilityLabel={t('privateReview')} placeholder={t('optionalFeedback')} placeholderTextColor="#536761" multiline
        style={styles.input} maxLength={500} value={comment} editable={!busy} onChangeText={edit} />
      <Button label={busy ? 'Saving…' : 'Submit ' + stars + '/5 rating'} disabled={busy} onPress={() => void send()} />
    </>}
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
  </>;
}
