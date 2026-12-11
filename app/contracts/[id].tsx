import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, TextInput, Share, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router, Stack } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../constants/colors';
import { useContract, useSignContract, downloadContractPdf } from '../../lib/api';
import { contractChip, needsMySignature, bookingTotal, money, shortDate } from '../../lib/contracts';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={s.card}>
      <Text style={s.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Line({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={s.line}>
      <Text style={s.lineLabel}>{label}</Text>
      <Text style={s.lineValue}>{value}</Text>
    </View>
  );
}

function Bullets({ label, items }: { label: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.lineLabel}>{label}</Text>
      {items.map((t, i) => <Text key={i} style={s.bullet}>{'•'} {t}</Text>)}
    </View>
  );
}

function SigRow({ who, name, at }: { who: string; name?: string | null; at?: string | null }) {
  const done = !!name;
  return (
    <View style={s.sigRow}>
      <Ionicons name={done ? 'checkmark-circle' : 'time-outline'} size={22} color={done ? Colors.success : Colors.textMuted} />
      <View style={{ flex: 1 }}>
        <Text style={s.lineValue}>{who}</Text>
        <Text style={s.lineLabel}>{done ? `Signed by ${name}${at ? ` on ${shortDate(at)}` : ''}` : 'Not signed yet'}</Text>
      </View>
    </View>
  );
}

export default function ContractDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [userId, setUserId] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [name, setName] = useState('');
  const [busyPdf, setBusyPdf] = useState(false);
  const { data, isLoading, isError, refetch } = useContract(id);
  const sign = useSignContract(id);

  useEffect(() => {
    AsyncStorage.getItem('auth_user').then(raw => {
      try { setUserId(raw ? JSON.parse(raw).id : null); } catch { setUserId(null); }
    });
  }, []);

  if (isLoading) {
    return <SafeAreaView style={s.safe}><Stack.Screen options={{ title: 'Contract' }} /><View style={s.center}><ActivityIndicator color={Colors.primary} size="large" /></View></SafeAreaView>;
  }
  if (isError || !data?.contract) {
    return (
      <SafeAreaView style={s.safe}>
        <Stack.Screen options={{ title: 'Contract' }} />
        <View style={s.center}>
          <Text style={s.msg}>Could not load this contract.</Text>
          <TouchableOpacity style={s.btn} onPress={() => refetch()}><Text style={s.btnText}>Retry</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => router.back()}><Text style={s.link}>Go back</Text></TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const { contract: c, booking: b } = data;
  const chip = contractChip(c, userId);
  const canSign = needsMySignature(c, userId);
  const total = bookingTotal(b, c);
  const pt = c.paymentTerms;
  const deposit = pt?.depositAmount && pt.depositAmount > 1 ? pt.depositAmount : total ? Math.round(total * 0.5) : null;
  const rider = c.riderDetails;
  const tech = c.technicalRequirements;

  const confirmSign = () => {
    const sig = name.trim();
    Alert.alert('Sign contract?', `You are signing as "${sig}". This is binding.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign',
        onPress: () => sign.mutate(sig, {
          onSuccess: () => { setSigning(false); setName(''); },
          onError: (e: any) => Alert.alert('Could not sign', e?.message || 'Try again.'),
        }),
      },
    ]);
  };

  const downloadPdf = async () => {
    setBusyPdf(true);
    try {
      const uri = await downloadContractPdf(c.id);
      await Share.share(Platform.OS === 'ios' ? { url: uri } : { message: uri });
    } catch (e: any) {
      Alert.alert('PDF unavailable', e?.message || 'Try again.');
    } finally {
      setBusyPdf(false);
    }
  };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Contract' }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 8 }}>
            <Text style={s.h1}>{b?.eventName || 'Contract'}</Text>
            <Text style={s.sub}>{[shortDate(b?.eventDate), money(total)].filter(Boolean).join('  ·  ')}</Text>
            <View style={[s.chip, { backgroundColor: chip.bg }]}><Text style={[s.chipText, { color: chip.color }]}>{chip.label}</Text></View>
          </View>

          <Card title="Payment">
            <Line label="Total" value={money(total)} />
            <Line label="Deposit" value={money(deposit)} />
            <Line label="Deposit due" value={pt?.depositDueDate ? shortDate(pt.depositDueDate) || pt.depositDueDate : ''} />
            <Line label="Final payment due" value={pt?.finalPaymentDue ? shortDate(pt.finalPaymentDue) || pt.finalPaymentDue : ''} />
            <Line label="Method" value={pt?.paymentMethod} />
          </Card>

          {!!c.cancellationPolicy && <Card title="Cancellation"><Text style={s.body}>{c.cancellationPolicy}</Text></Card>}

          {!!(rider?.equipment?.length || rider?.hospitality?.length || rider?.backstage?.length || tech?.soundSystem || tech?.monitors || tech?.djBooth || tech?.lighting || tech?.other?.length) && (
            <Card title="Rider and tech">
              <Bullets label="Equipment" items={rider?.equipment} />
              <Bullets label="Hospitality" items={rider?.hospitality} />
              <Bullets label="Backstage" items={rider?.backstage} />
              <Line label="Sound" value={tech?.soundSystem} />
              <Line label="Monitors" value={tech?.monitors} />
              <Line label="DJ booth" value={tech?.djBooth} />
              <Line label="Lighting" value={tech?.lighting} />
              <Bullets label="Other" items={tech?.other} />
            </Card>
          )}

          {!!c.additionalTerms && <Card title="Other terms"><Text style={s.body}>{c.additionalTerms}</Text></Card>}

          <Card title="Signatures">
            <SigRow who="DJ" name={c.djSignature} at={c.djSignedAt} />
            <SigRow who="Client" name={c.venueSignature} at={c.venueSignedAt} />
          </Card>

          {canSign && !signing && (
            <TouchableOpacity style={s.btn} onPress={() => setSigning(true)}>
              <Text style={s.btnText}>Sign contract</Text>
            </TouchableOpacity>
          )}
          {canSign && signing && (
            <Card title="Type your full name to sign">
              <TextInput
                style={s.input}
                value={name}
                onChangeText={setName}
                placeholder="Full name"
                placeholderTextColor={Colors.placeholder}
                autoCapitalize="words"
                autoFocus
              />
              <TouchableOpacity
                style={[s.btn, (name.trim().length < 3 || sign.isPending) && { opacity: 0.5 }]}
                disabled={name.trim().length < 3 || sign.isPending}
                onPress={confirmSign}
              >
                {sign.isPending ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Confirm and sign</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={s.linkBtn} onPress={() => setSigning(false)}><Text style={s.link}>Cancel</Text></TouchableOpacity>
            </Card>
          )}

          <TouchableOpacity style={[canSign ? s.outlineBtn : s.btn, busyPdf && { opacity: 0.5 }]} disabled={busyPdf} onPress={downloadPdf}>
            {busyPdf ? <ActivityIndicator color={Colors.primaryLight} /> : <Text style={canSign ? s.outlineText : s.btnText}>Download PDF</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  h1: { color: Colors.text, fontSize: 24, fontWeight: '700' },
  sub: { color: Colors.textSecondary, fontSize: 14 },
  msg: { color: Colors.textSecondary, fontSize: 16, textAlign: 'center' },
  chip: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 },
  chipText: { fontSize: 12, fontWeight: '700' },
  card: { backgroundColor: Colors.card, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 16, gap: 12 },
  cardTitle: { color: Colors.textSecondary, fontSize: 14, fontWeight: '700' },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  lineLabel: { color: Colors.textMuted, fontSize: 12 },
  lineValue: { color: Colors.text, fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  bullet: { color: Colors.text, fontSize: 14 },
  body: { color: Colors.text, fontSize: 14, lineHeight: 20 },
  sigRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { backgroundColor: Colors.inputBg, borderColor: Colors.inputBorder, borderWidth: 1, borderRadius: 12, color: Colors.text, fontSize: 16, paddingHorizontal: 16, minHeight: 48 },
  btn: { backgroundColor: Colors.primary, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  outlineBtn: { borderColor: Colors.primary, borderWidth: 1, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  outlineText: { color: Colors.primaryLight, fontWeight: '700', fontSize: 16 },
  linkBtn: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  link: { color: Colors.primaryLight, fontWeight: '600', fontSize: 14 },
});
