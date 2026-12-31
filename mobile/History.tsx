import {canEditTip} from './receipt';
import {localized as screenText,useLanguage} from './Language';
import {RouteSummary,Tile,Reveal,YamuLoader} from './Design';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { fare, request, type Trip } from './client';
import { Button, FareReceipt, styles } from './Ui';

export type RatingTagCode =
  | 'clean_vehicle'
  | 'safe_driving'
  | 'polite_friendly'
  | 'on_time'
  | 'smooth_route'
  | 'great_ac'
  | 'late_arrival'
  | 'cleanliness_issue'
  | 'route_issue'
  | 'unsafe_driving'
  | 'fare_issue';

export type SubRatingKey = 'vehicle' | 'driving' | 'punctuality' | 'service';
export type CategoryRatings = Partial<Record<SubRatingKey, number>>;

export type Review = {
  stars: number;
  comment: string;
  categories?: string[];
  categoryRatings?: CategoryRatings;
};

type Lang = 'en' | 'si' | 'ta';

type TagDef = {
  code: RatingTagCode;
  kind: 'positive' | 'improvement';
  label: Record<Lang, string>;
};

export const POSITIVE_RATING_TAGS: ReadonlyArray<TagDef> = [
  { code: 'clean_vehicle', kind: 'positive', label: { en: 'Clean Vehicle', si: 'පිරිසිදු වාහනය', ta: 'சுத்தமான வாகனம்' } },
  { code: 'safe_driving', kind: 'positive', label: { en: 'Safe Driving', si: 'ආරක්ෂිත ධාවනය', ta: 'பாதுகாப்பான ஓட்டம்' } },
  { code: 'polite_friendly', kind: 'positive', label: { en: 'Polite & Friendly', si: 'විනීත හා මිත්‍රශීලී', ta: 'பணிவான & நட்பான' } },
  { code: 'on_time', kind: 'positive', label: { en: 'On-Time Pickup', si: 'නියමිත වේලාවට', ta: 'சரியான நேர வருகை' } },
  { code: 'smooth_route', kind: 'positive', label: { en: 'Smooth Route', si: 'සුමට මාර්ගය', ta: 'சிறந்த பாதை' } },
  { code: 'great_ac', kind: 'positive', label: { en: 'Great AC / Comfort', si: 'හොඳ A/C හා සුවපහසුව', ta: 'நல்ல A/C & வசதி' } },
];

export const IMPROVEMENT_RATING_TAGS: ReadonlyArray<TagDef> = [
  { code: 'late_arrival', kind: 'improvement', label: { en: 'Late Arrival', si: 'ප්‍රමාද වී පැමිණීම', ta: 'தாமதமான வருகை' } },
  { code: 'cleanliness_issue', kind: 'improvement', label: { en: 'Vehicle Cleanliness', si: 'වාහන පිරිසිදුකම', ta: 'வாகன சுத்தம்' } },
  { code: 'route_issue', kind: 'improvement', label: { en: 'Route Issue', si: 'මාර්ග ගැටලුව', ta: 'பாதை சிக்கல்' } },
  { code: 'unsafe_driving', kind: 'improvement', label: { en: 'Driving Safety', si: 'ධාවන ආරක්ෂාව', ta: 'ஓட்டுநர் பாதுகாப்பு' } },
  { code: 'fare_issue', kind: 'improvement', label: { en: 'Fare / Payment', si: 'ගාස්තු / ගෙවීම්', ta: 'கட்டணம் / பணம்' } },
];

export const SUB_RATING_CATEGORIES: ReadonlyArray<{ key: SubRatingKey; label: Record<Lang, string> }> = [
  { key: 'vehicle', label: { en: 'Vehicle', si: 'වාහනය', ta: 'வாகனம்' } },
  { key: 'driving', label: { en: 'Driving', si: 'ධාවනය', ta: 'ஓட்டம்' } },
  { key: 'punctuality', label: { en: 'Punctuality', si: 'වේලාව', ta: 'நேரந்தவறாமை' } },
  { key: 'service', label: { en: 'Service', si: 'සේවාව', ta: 'சேவை' } },
];

const ALL_TAGS_BY_CODE = new Map<string, TagDef>(
  [...POSITIVE_RATING_TAGS, ...IMPROVEMENT_RATING_TAGS].map(tag => [tag.code, tag]),
);

export function ratingTagLabel(code: string, lang: Lang = 'en'): string {
  return ALL_TAGS_BY_CODE.get(code)?.label[lang] ?? code.replace(/_/g, ' ');
}

export function isImprovementTag(code: string): boolean {
  return ALL_TAGS_BY_CODE.get(code)?.kind === 'improvement';
}

const ratingCopy = {
  whatStoodOut: {
    en: 'What stood out?',
    si: 'විශේෂයෙන් හොඳ වූයේ කුමක්ද?',
    ta: 'சிறப்பாக இருந்தது எது?',
  },
  whatCouldImprove: {
    en: 'What could be better?',
    si: 'වැඩිදියුණු කළ යුත්තේ කුමක්ද?',
    ta: 'எதை மேம்படுத்தலாம்?',
  },
  categoryRatingsTitle: {
    en: 'Category ratings',
    si: 'කාණ්ඩ ඇගයීම්',
    ta: 'பிரிவு மதிப்பீடுகள்',
  },
  autoMatchedHint: {
    en: 'Matched to stars · tap to adjust',
    si: 'තරු අනුව සැකසේ · වෙනස් කිරීමට තට්ටු කරන්න',
    ta: 'நட்சத்திரத்திற்கு ஏற்ப அமைந்தது · மாற்ற தட்டவும்',
  },
  yourRating: {
    en: 'Your rating',
    si: 'ඔබේ ඇගයීම',
    ta: 'உங்கள் மதிப்பீடு',
  },
  mood: {
    1: { en: 'Poor experience', si: 'දුර්වල අත්දැකීමක්', ta: 'மோசமான அனுபவம்' },
    2: { en: 'Needs improvement', si: 'වැඩිදියුණු කළ යුතුයි', ta: 'மேம்படுத்த வேண்டும்' },
    3: { en: 'Okay ride', si: 'සාමාන්‍ය ගමනක්', ta: 'சாதாரண பயணம்' },
    4: { en: 'Great ride!', si: 'හොඳ ගමනක්!', ta: 'நல்ல பயணம்!' },
    5: { en: 'Excellent ride!', si: 'විශිෂ්ට ගමනක්!', ta: 'அருமையான பயணம்!' },
  } as Record<number, Record<Lang, string>>,
} as const;

type Issue = { category: string; status: string; reply: string | null };
type Entry = Trip & { endedAt: string; review: Review | null; issue: Issue | null; cancellationReason?: string };
type Page = { items: Entry[]; next: string | null };
const when = (language:string)=>new Intl.DateTimeFormat(language+'-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });

function ReviewBadges({ review, compact = false }: { review: Review; compact?: boolean }) {
  const { language } = useLanguage();
  const lang = language as Lang;
  const tags = Array.isArray(review.categories) ? review.categories : [];
  const subRatings = review.categoryRatings ?? {};
  const subEntries = SUB_RATING_CATEGORIES.filter(c => typeof subRatings[c.key] === 'number' && (subRatings[c.key] ?? 0) > 0);
  if (!tags.length && (compact || !subEntries.length)) return null;
  return (
    <View style={{ gap: 7 }}>
      {tags.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {tags.map(code => {
            const warn = isImprovementTag(code);
            return (
              <View
                key={code}
                style={{
                  paddingHorizontal: compact ? 9 : 10,
                  paddingVertical: compact ? 4 : 5,
                  borderRadius: 999,
                  backgroundColor: warn ? '#FFF4D6' : '#E6F4EE',
                  borderWidth: 1,
                  borderColor: warn ? '#FFB82E' : '#A7DFC6',
                }}
              >
                <Text style={{ fontSize: compact ? 11 : 12, fontFamily: 'PlusJakartaSans_700Bold', color: warn ? '#92400E' : '#0B3F36' }}>
                  {warn ? '!' : '✓'} {ratingTagLabel(code, lang)}
                </Text>
              </View>
            );
          })}
        </View>
      )}
      {!compact && subEntries.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {subEntries.map(c => (
            <View
              key={c.key}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 8,
                backgroundColor: '#FBF9F4',
                borderWidth: 1,
                borderColor: '#E4DEC9',
              }}
            >
              <Text style={{ fontSize: 11.5, fontFamily: 'PlusJakartaSans_500Medium', color: '#546E68' }}>{c.label[lang]}</Text>
              <Text style={{ fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: '#D97706' }}>{subRatings[c.key]}★</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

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
    catch (e) { setError(e instanceof Error ? e.message : screenText('uiTryAgain')); }
    finally { setBusy(false); }
  }
  if (issue) return <View style={{ gap: 6 }}>
    <Text style={styles.body}>{screenText('copySupportContact')} {issue.category} · {issue.status}</Text>
    {!!issue.reply && <Text selectable style={styles.body}>{screenText('copyDispatchContact')} {issue.reply}</Text>}
  </View>;
  if (!open) return <Button secondary label={t('reportProblem')} onPress={() => setOpen(true)} />;
  return <>
    <Text style={styles.heading}>{t('contactDispatch')}</Text>
    <Text style={styles.muted}>{screenText('uiOneReportPerRideForEmergenciesContact')}</Text>
    {['Fare', 'Lost item', 'Conduct', 'Other'].map(value =>
      <Button key={value} secondary={value !== category} disabled={busy} label={(value === category ? '✓ ' : '') + value}
        onPress={() => choose(value)} />)}
    <TextInput accessibilityLabel={screenText('uiProblemDetails')} multiline maxLength={1000} editable={!busy}
      style={[styles.input, { minHeight: 90 }]} placeholder={t('reportPlaceholder')}
      placeholderTextColor="#7C948E" value={details} onChangeText={edit} />
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Button disabled={busy || !category || details.trim().length < 5} label={busy ? screenText('uiSending') : screenText('uiSendReport')} onPress={() => void send()} />
    <Button secondary disabled={busy} label={t('cancelReport')} onPress={() => setOpen(false)} />
  </>;
}

type RebookDraft={routeId?:string;packageId?:string;pickup:{latitude:number;longitude:number};dropoff:{latitude:number;longitude:number};stops:{latitude:number;longitude:number}[];pickupLabel?:string;dropoffLabel?:string};
function Record({ item, onRebook }: { item: Entry; onRebook?: (draft: RebookDraft) => void }) {
  const {t,language}=useLanguage();
  const [expanded, setExpanded] = useState(false);
  const [recordTip,setRecordTip]=useState(item.tipMinor??0);
  const [savedReview, setSavedReview] = useState<Review | null>(item.review);
  const canRebook=Boolean(onRebook&&item.mapDetails?.pickup&&item.mapDetails?.dropoff);
  return <View style={styles.card}>
    <Text style={styles.muted}>{when(language).format(new Date(item.endedAt))} · {t(item.status==='completed'?'completed':'cancelled')}</Text>
    {item.categoryName&&<Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{item.categoryName}</Text>}
    <RouteSummary pickup={item.pickup} dropoff={item.dropoff}/>
    {item.status === 'completed' ? <FareReceipt trip={{...item,tipMinor:recordTip}} /> :
      <Text style={styles.muted}>{item.cancellationReason ?? t('cancelled')}</Text>}
      {!!item.cancellationMinor&&<Text style={styles.body}>{t('feeUnpaid')} · {fare(item.cancellationMinor)}</Text>}
      {!!item.waitingMinor&&<Text style={styles.body}>{t('waitIncluded')} · {fare(item.waitingMinor)}</Text>}
    {item.status === 'completed' && savedReview && !expanded && (
      <View style={{ gap: 7, padding: 11, borderRadius: 12, backgroundColor: '#FBF9F4', borderWidth: 1, borderColor: '#E4DEC9' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>
            {ratingCopy.yourRating[language as Lang]}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: '#FFF4D6', borderWidth: 1, borderColor: '#FFB82E' }}>
            <Text style={{ fontSize: 12, color: '#D97706' }}>{'★'.repeat(savedReview.stars)}</Text>
            <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>{savedReview.stars}/5</Text>
          </View>
        </View>
        <ReviewBadges review={savedReview} compact />
      </View>
    )}
    <View style={{flexDirection:'row',gap:8}}>
      {canRebook&&<View style={{flex:1}}><Button icon="car" label={t('rebookRide')} onPress={()=>onRebook?.({routeId:item.mapDetails?.routeId,packageId:item.mapDetails?.packageId,pickup:item.mapDetails!.pickup!,dropoff:item.mapDetails!.dropoff!,stops:item.mapDetails?.stops??[],pickupLabel:item.pickup,dropoffLabel:item.dropoff})}/></View>}
      <View style={{flex:1}}><Button secondary label={expanded ? screenText('uiCloseDetails') : item.issue ? 'Support · ' + item.issue.status : t('rideSupportLabel')}
        onPress={() => setExpanded(v => !v)} /></View>
    </View>
    <View style={{ display: expanded ? 'flex' : 'none', gap: 10 }}>
      {item.status === 'completed' && <Rating tipEditable={canEditTip(item)} id={item.id} initialTip={recordTip} onTip={setRecordTip} initial={savedReview} onSubmitted={setSavedReview} />}
      <Report id={item.id} initial={item.issue} />
    </View>
  </View>;
}

export function RideHistory() {
  const [open, setOpen] = useState(false);
  return <>
    <Tile icon="route" title={open?screenText('uiCloseRideHistory'):screenText('uiRideHistoryReceipts')} subtitle={screenText('uiViewYourTripsAndReceipts')} onPress={()=>setOpen(v=>!v)}/>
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

export function Rating({
  id,
  initial,
  initialTip = 0,
  tipEditable,
  onTip,
  onSubmitted,
}: {
  id: string;
  initial?: Review | null;
  initialTip?: number;
  tipEditable:boolean;
  onTip?:(amount:number)=>void;
  onSubmitted?: (saved: Review) => void;
}) {
  const { t, language } = useLanguage();
  const lang = language as Lang;
  const [review, setReview] = useState(initial);
  const [tipMinor, setTipMinor] = useState(initialTip);
  const [tipSaved, setTipSaved] = useState(initialTip > 0);
  const [tipBusy, setTipBusy] = useState(false);
  const [stars, setStars] = useState(0);
  const [selectedTags, setSelectedTags] = useState<RatingTagCode[]>([]);
  const [customSubRatings, setCustomSubRatings] = useState<CategoryRatings>({});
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

  function selectOverallStars(n: number) {
    const wasPositive = stars >= 4;
    const isPositive = n >= 4;
    setStars(n);
    if (stars > 0 && wasPositive !== isPositive) {
      setSelectedTags([]);
    }
  }

  function toggleTag(code: RatingTagCode) {
    setSelectedTags(prev => {
      if (prev.includes(code)) return prev.filter(item => item !== code);
      if (prev.length >= 6) return prev;
      return [...prev, code];
    });
  }

  async function sendTip(amount: number) {
    setTipBusy(true);
    setError('');
    try {
      const res = await request<{ tipMinor: number }>(`trips/${id}/tip`, { tipMinor: amount });
      setTipMinor(res.tipMinor);
      onTip?.(res.tipMinor);
      setTipSaved(true);
    } catch (e) { setError(e instanceof Error ? e.message : screenText('uiCouldNotSaveTip')); }
    finally { setTipBusy(false); }
  }

  async function send() {
    setBusy(true);
    setError('');
    const categoryRatings: CategoryRatings = {
      vehicle: customSubRatings.vehicle ?? stars,
      driving: customSubRatings.driving ?? stars,
      punctuality: customSubRatings.punctuality ?? stars,
      service: customSubRatings.service ?? stars,
    };
    try {
      const saved = await request<Review>('reviews', {
        tripId: id,
        stars,
        comment: comment.trim(),
        categories: selectedTags,
        categoryRatings,
      });
      const enriched: Review = {
        ...saved,
        categories: saved.categories ?? selectedTags,
        categoryRatings: saved.categoryRatings ?? categoryRatings,
      };
      setReview(enriched);
      onSubmitted?.(enriched);
    }
    catch (e) { setError(e instanceof Error ? e.message : screenText('uiPleaseRetry')); }
    finally { setBusy(false); }
  }

  const tipSection = <View style={{gap:8,padding:13,borderRadius:14,backgroundColor:'#FBF9F4',borderWidth:1,borderColor:'#E4DEC9'}}>
    <Text style={[styles.body,{fontSize:14,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{screenText('uiAddACashTipForYourDriver')}</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
      {[0, ...tipPresets].map(amount => {
        const selected = tipSaved && tipMinor === amount;
        return <Pressable key={amount} accessibilityRole="button" accessibilityState={{selected}} disabled={tipBusy} onPress={() => void sendTip(amount)}
          style={({pressed})=>({paddingHorizontal:12,paddingVertical:8,borderRadius:99,borderWidth:1.2,borderColor:selected?'#0B3F36':'#D5CCB6',backgroundColor:selected?'#FFF4D6':'#FFFFFF',opacity:pressed||tipBusy?0.6:1})}>
          <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{amount === 0 ? screenText('uiNoTip') : '+' + fare(amount)}</Text>
        </Pressable>;
      })}
    </View>
    {tipSaved && tipMinor > 0 && <Text style={styles.muted}>{screenText('copyTipSaved')} {fare(tipMinor)}</Text>}
  </View>;

  if (review) return <>
    {tipEditable&&tipSection}
    <View style={{ gap: 9, padding: 14, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4DEC9' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text style={[styles.heading, { fontSize: 16 }]}>{ratingCopy.yourRating[lang]} · {review.stars}/5</Text>
        <Text style={{ fontSize: 16, color: '#FFB82E', letterSpacing: 1 }}>{'★'.repeat(review.stars)}{'☆'.repeat(Math.max(0, 5 - review.stars))}</Text>
      </View>
      <ReviewBadges review={review} />
      {!!review.comment && <Text style={styles.body}>{review.comment}</Text>}
    </View>
  </>;

  const activeTags = stars >= 4 ? POSITIVE_RATING_TAGS : IMPROVEMENT_RATING_TAGS;
  const isPositive = stars >= 4;

  return <>
    {tipEditable&&tipSection}
    <View style={{ gap: 10 }}>
      <Text style={styles.heading}>{t('rateDriver')}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {[1, 2, 3, 4, 5].map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={n + ' out of 5'}
          accessibilityState={{ selected: stars === n }} disabled={busy} onPress={() => selectOverallStars(n)}
          style={{ flex: 1, alignItems: 'center', minHeight: 48, justifyContent: 'center' }}>
          <Text style={{ fontSize: 34, color: n <= stars ? '#FFB82E' : '#D5CCB6' }}>{n <= stars ? '★' : '☆'}</Text>
        </Pressable>)}
      </View>
      {stars > 0 && (
        <Text style={{ textAlign: 'center', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, color: isPositive ? '#0B3F36' : '#B45309', marginTop: -4 }}>
          {ratingCopy.mood[stars]?.[lang] ?? ''}
        </Text>
      )}
    </View>
    {stars > 0 && <>
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>
          {isPositive ? ratingCopy.whatStoodOut[lang] : ratingCopy.whatCouldImprove[lang]}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {activeTags.map(tag => {
            const selected = selectedTags.includes(tag.code);
            return (
              <Pressable
                key={tag.code}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected, disabled: busy }}
                disabled={busy}
                onPress={() => toggleTag(tag.code)}
                style={({ pressed }) => ({
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 999,
                  borderWidth: 1.2,
                  borderColor: selected ? (isPositive ? '#0B3F36' : '#D97706') : '#E4DEC9',
                  backgroundColor: selected ? (isPositive ? '#E6F4EE' : '#FFF4D6') : '#FFFFFF',
                  opacity: pressed || busy ? 0.72 : 1,
                })}
              >
                <Text style={{ fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold', color: selected ? (isPositive ? '#0B3F36' : '#92400E') : '#102A26' }}>
                  {selected ? '✓ ' : ''}{tag.label[lang]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 8, padding: 13, borderRadius: 14, backgroundColor: '#FBF9F4', borderWidth: 1, borderColor: '#E4DEC9' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
          <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>{ratingCopy.categoryRatingsTitle[lang]}</Text>
          <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_500Medium', color: '#546E68' }}>{ratingCopy.autoMatchedHint[lang]}</Text>
        </View>
        {SUB_RATING_CATEGORIES.map(cat => {
          const val = customSubRatings[cat.key] ?? stars;
          return (
            <View key={cat.key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ fontSize: 13.5, fontFamily: 'PlusJakartaSans_500Medium', color: '#102A26', flex: 1 }}>{cat.label[lang]}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                {[1, 2, 3, 4, 5].map(n => (
                  <Pressable
                    key={n}
                    accessibilityRole="button"
                    accessibilityLabel={`${cat.label[lang]} ${n} out of 5`}
                    accessibilityState={{ selected: val === n }}
                    disabled={busy}
                    onPress={() => setCustomSubRatings(prev => ({ ...prev, [cat.key]: n }))}
                    hitSlop={4}
                    style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ fontSize: 20, color: n <= val ? '#FFB82E' : '#D5CCB6' }}>{n <= val ? '★' : '☆'}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}
      </View>

      <Text style={styles.muted}>{screenText('uiYourCommentGoesToDispatchDriversSee')}</Text>
      <TextInput accessibilityLabel={t('privateReview')} placeholder={t('optionalFeedback')} placeholderTextColor="#7C948E" multiline
        style={styles.input} maxLength={500} value={comment} editable={!busy} onChangeText={edit} />
      <Button label={busy ? screenText('uiSaving') : 'Submit ' + stars + '/5 rating'} disabled={busy} onPress={() => void send()} />
    </>}
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
  </>;
}
