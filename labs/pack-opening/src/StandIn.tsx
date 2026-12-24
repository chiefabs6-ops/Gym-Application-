import { StyleSheet, Text, View } from 'react-native';
import type { Box } from './layout';
import { styles } from './PackOpening';
import type { PackInfo } from './sample';

/** Stands in for the workout screen, to feel the landing. */
export function StandIn({ pack, first, top, home }: { pack: PackInfo; first: number; top: number; home: Box }) {
  const card = pack.cards[first] ?? pack.cards[0]!;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[styles.head, { top: top + 18 }]}><Text style={[styles.body, styles.strong, { fontSize: 21 }]}>0:00</Text></View>
      <View style={{ position: 'absolute', left: 192, right: 16, top: home.y }}>
        <Text style={[styles.title, { fontSize: 28, lineHeight: 34 }]}>{card.name}</Text>
        <Text style={styles.body}>{card.plan}</Text>
      </View>
      <View style={[glass, { top: home.y + home.h + 26 }]}>
        <Text style={[styles.body, styles.strong, styles.middle, { fontSize: 19 }]}>Your workout starts here</Text>
        <Text style={[styles.body, styles.middle, { marginTop: 6 }]}>This screen is only a stand-in. Close it to open another pack.</Text>
      </View>
    </View>
  );
}

const glass = { position: 'absolute', left: 16, right: 16, borderRadius: 18, padding: 22, backgroundColor: 'rgba(12,16,22,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' } as const;
