import {localized as screenText} from './Language';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Icon } from './Design';
import { request } from './client';
import { Button, styles } from './Ui';

export type SavedCard = {
  id: string;
  purpose: 'payment' | 'commission_payout';
  brand: 'Visa' | 'Mastercard' | 'Amex' | 'Card';
  last4: string;
  expMonth: number;
  expYear: number;
  holderName: string;
  bankName: string;
  isDefault: boolean;
};

function detectBrand(digits: string): 'Visa' | 'Mastercard' | 'Amex' | 'Card' {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

function luhnOk(digits: string) {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

const SL_BANKS = ['BOC', 'Commercial Bank', 'Sampath', 'HNB', 'NDB', 'Peoples Bank'] as const;

export function SavedCards({
  cards,
  onChange,
  mode = 'rider',
  onCardAdded,
}: {
  cards: SavedCard[];
  onChange: (next: SavedCard[]) => void;
  mode?: 'rider' | 'driver';
  onCardAdded?: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [holderName, setHolderName] = useState('');
  const [number, setNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [bankName, setBankName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const digits = number.replace(/\D/g, '').slice(0, 19);
  const brand = detectBrand(digits);

  function formatCardNumber(raw: string) {
    const clean = raw.replace(/\D/g, '').slice(0, 16);
    setNumber(clean.replace(/(.{4})/g, '$1 ').trim());
  }

  function formatExpiry(raw: string) {
    const clean = raw.replace(/\D/g, '').slice(0, 4);
    setExpiry(clean.length > 2 ? `${clean.slice(0, 2)}/${clean.slice(2)}` : clean);
  }

  async function save() {
    setError('');
    if (holderName.trim().length < 2) {
      setError(screenText('uiEnterTheCardholderName'));
      return;
    }
    if (!luhnOk(digits)) {
      setError(screenText('uiEnterAValidCardNumber'));
      return;
    }
    const [mmRaw, yyRaw] = expiry.split('/');
    const expMonth = Number(mmRaw);
    const expYear = yyRaw && yyRaw.length === 2 ? 2000 + Number(yyRaw) : Number(yyRaw);
    const now = new Date();
    if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12 || !Number.isInteger(expYear) || expYear < now.getFullYear() || (expYear === now.getFullYear() && expMonth < now.getMonth() + 1)) {
      setError(screenText('uiEnterAValidFutureExpiryDateMm'));
      return;
    }
    if (!/^\d{3,4}$/.test(cvv)) {
      setError(screenText('uiEnterThe3Or4DigitSecurity'));
      return;
    }
    setBusy(true);
    try {
      // PCI-safe: only masked brand, last4, expiry, holder & optional bank are transmitted. Full PAN & CVV never leave device.
      const next = await request<SavedCard[]>('cards', {
        brand,
        last4: digits.slice(-4),
        expMonth,
        expYear,
        holderName: holderName.trim(),
        bankName: bankName.trim(),
        purpose: mode === 'driver' ? 'commission_payout' : 'payment',
        setDefault: true,
      });
      onChange(next);
      setHolderName('');
      setNumber('');
      setExpiry('');
      setCvv('');
      setBankName('');
      setAdding(false);
      onCardAdded?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : screenText('uiCouldNotSaveCard'));
    } finally {
      setBusy(false);
    }
  }

  async function makeDefault(id: string) {
    setBusy(true);
    setError('');
    try {
      onChange(await request<SavedCard[]>(`cards/${id}/default`, {}));
    } catch (e) {
      setError(e instanceof Error ? e.message : screenText('uiCouldNotUpdateDefaultCard'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError('');
    try {
      onChange(await request<SavedCard[]>(`cards/${id}/remove`, {}));
    } catch (e) {
      setError(e instanceof Error ? e.message : screenText('uiCouldNotRemoveCard'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 10 }}>
      {cards.map(c => (
        <View key={c.id} style={{ padding: 13, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: c.isDefault ? '#0B3F36' : '#E4DEC9', gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
              <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: c.brand === 'Visa' ? '#0B3F36' : c.brand === 'Mastercard' ? '#145C4F' : '#F3EFE4' }}>
                <Text style={{ fontSize: 10, fontFamily: 'PlusJakartaSans_700Bold', color: c.brand === 'Visa' || c.brand === 'Mastercard' ? '#FFB82E' : '#0B3F36' }}>{c.brand.toUpperCase()}</Text>
              </View>
              <Text numberOfLines={1} style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold', flexShrink: 1 }]}>
                •••• {c.last4}
              </Text>
              {c.isDefault && (
                <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: '#E6F4EE' }}>
                  <Text style={{ fontSize: 10, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>{screenText('uiDefault')}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.muted, { fontSize: 12 }]}>{String(c.expMonth).padStart(2, '0')}/{String(c.expYear).slice(-2)}</Text>
          </View>
          <Text style={[styles.muted, { fontSize: 12.5 }]}>
            {c.holderName}{c.bankName ? ` · ${c.bankName}` : ''}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
            {!c.isDefault && (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void makeDefault(c.id)}
                style={{ paddingHorizontal: 11, paddingVertical: 6, borderRadius: 8, backgroundColor: '#F3EFE4', borderWidth: 1, borderColor: '#E4DEC9' }}>
                <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>{screenText('uiSetDefault')}</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void remove(c.id)}
              style={{ paddingHorizontal: 11, paddingVertical: 6, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FECACA' }}>
              <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: '#DC2626' }}>{screenText('uiRemove')}</Text>
            </Pressable>
          </View>
        </View>
      ))}

      {adding ? (
        <View style={{ padding: 14, borderRadius: 16, backgroundColor: '#FBF9F4', borderWidth: 1, borderColor: '#E4DEC9', gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }]}>
              {mode === 'driver' ? 'Register Commission & Payout Card' : 'Add & Save Card'}
            </Text>
            {digits.length > 0 && (
              <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: '#FFF4D6' }}>
                <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>{brand}</Text>
              </View>
            )}
          </View>
          <TextInput accessibilityLabel={screenText('uiCardholderName')} placeholder={screenText('uiNameOnCard')} placeholderTextColor="#7C948E" style={styles.input} value={holderName} onChangeText={setHolderName} maxLength={80} editable={!busy} />
          <TextInput accessibilityLabel={screenText('uiCardNumber')} placeholder="0000 0000 0000 0000" placeholderTextColor="#7C948E" style={styles.input} keyboardType="number-pad" value={number} onChangeText={formatCardNumber} maxLength={19} editable={!busy} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput accessibilityLabel={screenText('uiExpiryDate')} placeholder="MM/YY" placeholderTextColor="#7C948E" style={[styles.input, { flex: 1 }]} keyboardType="number-pad" value={expiry} onChangeText={formatExpiry} maxLength={5} editable={!busy} />
            <TextInput accessibilityLabel={screenText('uiSecurityCode')} placeholder="CVV" placeholderTextColor="#7C948E" style={[styles.input, { flex: 1 }]} keyboardType="number-pad" secureTextEntry value={cvv} onChangeText={v => setCvv(v.replace(/\D/g, '').slice(0, 4))} maxLength={4} editable={!busy} />
          </View>
          {mode === 'driver' && (
            <>
              <Text style={[styles.muted, { fontSize: 12 }]}>{screenText('uiIssuingBankForPayoutsCommissionSettlement')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {SL_BANKS.map(b => (
                  <Pressable key={b} accessibilityRole="button" onPress={() => setBankName(b)}
                    style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: bankName === b ? '#0B3F36' : '#FFFFFF', borderWidth: 1, borderColor: '#D5CCB6' }}>
                    <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: bankName === b ? '#FFFFFF' : '#102A26' }}>{b}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput accessibilityLabel={screenText('uiBankName')} placeholder={screenText('uiBankNameOptional')} placeholderTextColor="#7C948E" style={styles.input} value={bankName} onChangeText={setBankName} maxLength={80} editable={!busy} />
            </>
          )}
          <Text style={[styles.muted, { fontSize: 11 }]}>{screenText('uiOnlyYourCardBrandLast4Digits')}</Text>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button secondary label={screenText('uiCancel')} disabled={busy} onPress={() => { setAdding(false); setError(''); }} /></View>
            <View style={{ flex: 2 }}><Button icon="check" label={busy ? screenText('uiSaving') : screenText('uiSaveCard')} disabled={busy} onPress={() => void save()} /></View>
          </View>
        </View>
      ) : (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setAdding(true); setError(''); }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingVertical: 14,
            paddingHorizontal: 4,
            borderTopWidth: 1,
            borderColor: '#E4DEC9',
            opacity: pressed || busy ? 0.7 : 1,
          })}>
          <Text style={{ fontSize: 15, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>
            {cards.length ? screenText('uiAddAnotherCard') : mode === 'driver' ? 'Register commission / payout card' : screenText('uiAddPaymentMethod')}
          </Text>
          <Icon name="plus" size={20} color="#0B3F36" />
        </Pressable>
      )}
    </View>
  );
}
