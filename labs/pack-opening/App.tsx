import { DelaGothicOne_400Regular } from '@expo-google-fonts/dela-gothic-one';
import { Antonio_600SemiBold, Antonio_700Bold } from '@expo-google-fonts/antonio';
import { InstrumentSans_500Medium, InstrumentSans_600SemiBold, InstrumentSans_700Bold } from '@expo-google-fonts/instrument-sans';
import { useTypeface, type SkImage } from '@shopify/react-native-skia';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { LogBox, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { fastScreen } from './modules/ringer';
import { loadSounds, options } from './src/feel';
import { PackOpening, type Frames } from './src/PackOpening';
import { loadPictures } from './src/pictures';
import { PACKS, withCount } from './src/sample';
import { StandIn } from './src/StandIn';
import { GROUND, INK, PAPER, SOFT } from './src/theme';

LogBox.ignoreAllLogs();

const COUNTS: [string, number | null][] = [['Usual', null], ['1', 1], ['3', 3], ['9', 9], ['12', 12]];

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: GROUND }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Lab />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Lab() {
  const frame = useSafeAreaFrame(), insets = useSafeAreaInsets();
  const heavy = useTypeface(DelaGothicOne_400Regular), semi = useTypeface(Antonio_600SemiBold), body = useTypeface(InstrumentSans_600SemiBold);
  const [ready] = useFonts({ Antonio_700Bold, InstrumentSans_500Medium, InstrumentSans_600SemiBold, InstrumentSans_700Bold });
  const [pictures, setPictures] = useState<Partial<Record<string, SkImage>> | null>(null);
  useEffect(() => { void loadPictures().then(setPictures); void loadSounds().catch(() => undefined); fastScreen(); }, []);

  const [count, setCount] = useState<number | null>(null);
  const [rich, setRich] = useState(true), [tiltOn, setTilt] = useState(true), [byHand, setByHand] = useState(true), [moving, setMoving] = useState(true);
  const [sound, setSound] = useState(true), [buzzOn, setBuzz] = useState(true);
  const [result, setResult] = useState(''), [panel, setPanel] = useState(false);
  options.sound = sound;
  options.buzz = buzzOn;

  const fonts = useMemo(() => (heavy && semi && body ? { heavy, semi, body } : null), [heavy, semi, body]);
  const packs = useMemo(() => PACKS.map((p) => withCount(p, count)), [count]);
  const size = useMemo(() => ({ width: frame.width, height: frame.height, top: insets.top, bottom: insets.bottom }), [frame.width, frame.height, insets.top, insets.bottom]);
  if (!fonts || !ready || !pictures) return null;

  return (
    <PackOpening packs={packs} pictures={pictures} fonts={fonts} size={size} rich={rich} tiltOn={tiltOn} byHand={byHand} still={!moving} onFrames={(f) => setResult(smoothness(f))}
      after={(pack, first, home) => <StandIn pack={pack} first={first} top={size.top} home={home} />}>
      <Pressable onPress={() => setPanel(true)} accessibilityRole="button" style={[styles.chip, { position: 'absolute', right: 16, top: size.top + 13 }]}><Text style={styles.chipText}>Options</Text></Pressable>
      {!!result && <Text style={[styles.result, { bottom: size.bottom + 14 }]}>{result}</Text>}
      {/* A real Modal: Back closes it, and TalkBack stays inside. */}
      <Modal visible={panel} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setPanel(false)}>
        <View style={styles.shade}>
          <Pressable style={{ flex: 1 }} onPress={() => setPanel(false)} accessibilityLabel="Close the options" />
          <View style={[styles.panel, { paddingBottom: size.bottom + 20 }]}>
            <Text style={styles.label}>Cards in a pack</Text>
            <View style={styles.row}>{COUNTS.map(([label, n]) => <Chip key={label} label={label} on={count === n} a11y={n === null ? 'Usual number of cards' : `${n} cards`} onPress={() => setCount(n)} />)}</View>
            <Text style={styles.label}>Look</Text>
            <View style={styles.row}>
              <Chip label="Full foil and light" on={rich} onPress={() => setRich(true)} />
              <Chip label="Simple" on={!rich} onPress={() => setRich(false)} />
            </View>
            <Text style={styles.label}>Feel</Text>
            <View style={styles.row}>
              <Chip label="Tear by hand" on={byHand} onPress={() => setByHand(!byHand)} />
              <Chip label="Tilt" on={tiltOn} onPress={() => setTilt(!tiltOn)} />
              <Chip label="Sound" on={sound} onPress={() => setSound(!sound)} />
              <Chip label="Buzz" on={buzzOn} onPress={() => setBuzz(!buzzOn)} />
              <Chip label="Animations" on={moving} onPress={() => setMoving(!moving)} />
            </View>
            <Pressable onPress={() => setPanel(false)} accessibilityRole="button" style={styles.done}><Text style={styles.doneText}>Done</Text></Pressable>
          </View>
        </View>
      </Modal>
    </PackOpening>
  );
}

/** "On time" = within one and a half screen refreshes, measured on this phone. */
function smoothness({ gaps }: Frames): string {
  if (gaps.length < 20) { console.log(`[pack] only ${gaps.length} frames measured`); return ''; }
  const sorted = [...gaps].sort((a, b) => a - b), usual = sorted[Math.floor(sorted.length / 2)]!;
  const late = gaps.filter((g) => g > usual * 1.5).length, on = ((1 - late / gaps.length) * 100).toFixed(1);
  const text = `Last opening: ${Math.round(1000 / usual)} frames a second, ${on}% on time, slowest ${sorted.at(-1)!.toFixed(0)} ms`;
  console.log(`[pack] ${text} (${gaps.length} frames, ${late} late)`);
  return text;
}

function Chip({ label, on, a11y, onPress }: { label: string; on: boolean; a11y?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={a11y ?? label} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && { color: INK }]} maxFontSizeMultiplier={1.3}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  panel: { backgroundColor: '#12161D', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  label: { fontFamily: 'InstrumentSans_600SemiBold', fontSize: 16, color: SOFT },
  chip: { minHeight: 48, minWidth: 52, paddingHorizontal: 15, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(12,16,22,0.6)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  chipOn: { backgroundColor: PAPER, borderColor: PAPER },
  chipText: { fontFamily: 'InstrumentSans_600SemiBold', fontSize: 16, color: PAPER },
  done: { height: 58, borderRadius: 14, backgroundColor: PAPER, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  doneText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 18, color: INK },
  result: { position: 'absolute', left: 16, right: 16, fontFamily: 'InstrumentSans_500Medium', fontSize: 14, lineHeight: 19, color: SOFT, textAlign: 'center' },
});
