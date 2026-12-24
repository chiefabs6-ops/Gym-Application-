import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ScanBarcode, Search, X } from 'lucide-react-native';
import type { RecipeIngredient } from '@gym/shared';
import { searchLocalFoods, userFoodHit, type LocalFoodHit } from '../../db/repositories/builtinFoods';
import { findFoodByBarcode, normaliseBarcode } from '../../db/repositories/food';
import { lookupBarcode, searchProducts, type OffProduct } from '../../services/openFoodFacts';
import { ensureFood } from '../../services/pickOnlineFood';

import { colors } from '../../theme';
import { BarcodeCamera } from './BarcodeCamera';
import { FoodSearchRow } from './FoodSearchRow';
import { PortionSheet } from './PortionSheet';

const n0 = (v: number | null) => (v === null ? '–' : String(Math.round(v)));
const OFFLINE = 'You’re offline.';
const INCOMPLETE = 'Some values are missing. Create it under Food → Create.';
const NOT_FOUND = 'Product not found. Create it under Food → Create.';
// Messages are shown inside this sheet: a toast would be hidden behind it.
const NOT_SAVED = 'Couldn’t save. Try again.';

type Online = 'loading' | 'offline' | 'error' | OffProduct[] | null;

/**
 * Pick a recipe ingredient from your foods and the built-in list, then its raw amount. A barcode scan and an online
 * search (only when tapped) can add a food too; it is saved as one of your foods first.
 */
export function IngredientPickerSheet({ visible, onPick, onClose }: { visible: boolean; onPick: (ing: RecipeIngredient) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<LocalFoodHit[]>([]);
  const [chosen, setChosen] = useState<LocalFoodHit | null>(null);
  const [scanning, setScanning] = useState(false);
  const [looking, setLooking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [online, setOnline] = useState<Online>(null);
  const open = useRef(visible);
  const latestQuery = useRef('');
  const busy = useRef(false);
  /** Goes up whenever the camera opens or closes, so an answer for a scan that was left is dropped. */
  const scan = useRef(0);
  /** The last code that led nowhere: not looked up again while it stays in front of the camera. */
  const failedCode = useRef<string | null>(null);
  const picking = useRef(false);
  open.current = visible;

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setScanning(false);
      setLooking(false);
      setMessage(null);
      setOnline(null);
      busy.current = false;
    }
  }, [visible]);
  useEffect(() => {
    latestQuery.current = query.trim();
    setOnline(null);
    setMessage(null);
    if (query.trim() === '') setHits([]);
    else void searchLocalFoods(query).then(setHits);
  }, [query]);

  const runOnline = async () => {
    const q = query.trim();
    if (online === 'loading' || q.length < 2) return;
    setMessage(null);
    setOnline('loading');
    let r: OffProduct[] | 'offline' | 'error';
    try {
      r = await searchProducts(q);
    } catch {
      r = 'error';
    }
    if (!open.current || latestQuery.current !== q) return;
    setOnline(r);
  };

  const pickOnline = async (p: OffProduct) => {
    if (picking.current) return; // a double tap must not save the food twice
    picking.current = true;
    setMessage(null);
    try {
      const hit = await ensureFood(p);
      if (!open.current) return;
      if (hit) setChosen(hit);
      else setMessage(INCOMPLETE);
    } catch {
      setMessage(NOT_SAVED);
    } finally {
      picking.current = false;
    }
  };

  const onCode = async (raw: string, short?: string) => {
    if (busy.current || failedCode.current === raw) return;
    busy.current = true;
    // Stays busy only while the camera is closing; every other outcome frees the scanner (after a pause on errors).
    let keepBusy = false;
    let pause = 0;
    const thisScan = scan.current;
    const left = () => !open.current || scan.current !== thisScan;
    try {
      const barcode = normaliseBarcode(raw);
      const mine = (await findFoodByBarcode(barcode)) ?? (short ? await findFoodByBarcode(short) : null);
      if (left()) return;
      if (mine) {
        keepBusy = true;
        setScanning(false);
        setChosen(userFoodHit({ ...mine, servings: JSON.stringify(mine.servings) }));
        return;
      }
      setLooking(true);
      const product = await lookupBarcode(barcode);
      if (left()) return;
      setLooking(false);
      if (product === 'offline') {
        setMessage(OFFLINE);
        pause = 2500;
      } else if (!product) {
        setMessage(NOT_FOUND);
        failedCode.current = raw;
      } else {
        // Saved under the code on the pack, so the next scan finds it offline.
        const hit = await ensureFood({ ...product, barcode });
        if (left()) return;
        if (hit) {
          keepBusy = true;
          setMessage(null);
          setScanning(false);
          setChosen(hit);
        } else {
          setMessage(INCOMPLETE);
          failedCode.current = raw;
        }
      }
    } catch {
      if (left()) return;
      setLooking(false);
      setMessage('Couldn’t look that up. Try again.');
      pause = 2500;
    } finally {
      // A scan that was left must not free the scanner of the next one.
      const free = () => {
        if (scan.current === thisScan) busy.current = false;
      };
      if (pause > 0) setTimeout(free, pause);
      else if (!keepBusy) free();
    }
  };

  const stopScan = () => {
    scan.current += 1;
    setScanning(false);
    setLooking(false);
    setMessage(null);
  };
  const startScan = () => {
    scan.current += 1;
    busy.current = false;
    failedCode.current = null;
    setMessage(null);
    setLooking(false);
    setScanning(true);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={scanning ? stopScan : onClose}>
      <SafeAreaView className="flex-1 bg-surface">
        {scanning ? (
          <>
            <View className="flex-row items-center gap-3 px-4 pt-3">
              <Pressable onPress={stopScan} hitSlop={10} accessibilityLabel="Back to search">
                <ArrowLeft size={24} color={colors.ink} />
              </Pressable>
              <Text className="text-xl font-bold text-ink">Scan barcode</Text>
            </View>
            <View className="flex-1 gap-3 p-4">
              <BarcodeCamera onCode={(code, short) => void onCode(code, short)} />
              {looking && (
                <View className="flex-row items-center justify-center gap-2">
                  <ActivityIndicator color={colors.accent} />
                  <Text className="text-ink-subtle">Looking up product…</Text>
                </View>
              )}
              {message && <Text className="text-center text-sm text-ink-subtle">{message}</Text>}
            </View>
          </>
        ) : (
          <>
            <View className="flex-row items-center gap-3 px-4 pt-3">
              <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
                <X size={24} color={colors.ink} />
              </Pressable>
              <Text className="text-xl font-bold text-ink">Add ingredient</Text>
            </View>
            <View className="mx-4 mt-3 flex-row items-center gap-2">
              <View className="flex-1 flex-row items-center gap-2 rounded-xl bg-surface-elevated px-3">
                <Search size={18} color={colors.muted} />
                <TextInput value={query} onChangeText={setQuery} autoFocus placeholder="Search foods" placeholderTextColor={colors.faint} className="flex-1 py-3 text-base text-ink" />
              </View>
              <Pressable onPress={startScan} accessibilityLabel="Scan barcode" className="h-12 flex-row items-center justify-center gap-1.5 rounded-xl bg-surface-elevated px-3 active:opacity-80">
                <ScanBarcode size={20} color={colors.accent} />
                <Text className="font-semibold text-ink">Scan</Text>
              </Pressable>
            </View>
            {message && <Text className="px-4 pt-3 text-sm text-ink-muted">{message}</Text>}
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 8, paddingBottom: 48 }}>
              {hits.map((h) => (
                <FoodSearchRow
                  key={`${h.ref.kind}:${h.ref.id}`}
                  title={h.brand ? `${h.name} (${h.brand})` : h.name}
                  detail={`${n0(h.per100.kcal)} kcal · ${n0(h.per100.protein_g)} g protein per 100 ${h.basis}`}
                  onPress={() => setChosen(h)}
                />
              ))}
              {query.trim().length >= 2 && (
                <View className="px-4 pt-3">
                  <Pressable
                    onPress={() => void runOnline()}
                    disabled={online === 'loading'}
                    className={`h-12 items-center justify-center rounded-xl bg-surface-elevated ${online === 'loading' ? 'opacity-40' : 'active:opacity-80'}`}
                  >
                    <Text className="font-semibold text-ink">Search online</Text>
                  </Pressable>
                </View>
              )}
              {online === 'loading' && <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} />}
              {online === 'offline' && <Text className="px-4 py-2 text-sm text-ink-subtle">{OFFLINE}</Text>}
              {online === 'error' && <Text className="px-4 py-2 text-sm text-ink-subtle">Couldn’t search. Try again.</Text>}
              {Array.isArray(online) && online.length === 0 && <Text className="px-4 py-2 text-sm text-ink-subtle">No online results.</Text>}
              {Array.isArray(online) &&
                online.map((p, i) => (
                  <FoodSearchRow
                    key={`${p.barcode}:${i}`}
                    title={p.brand ? `${p.name} (${p.brand})` : p.name}
                    detail={p.complete ? `${n0(p.per100.kcal)} kcal · ${n0(p.per100.protein_g)} g protein per 100 ${p.basis}` : 'Some values are missing'}
                    onPress={() => void pickOnline(p)}
                  />
                ))}
            </ScrollView>
          </>
        )}
        <PortionSheet
          visible={chosen !== null}
          food={chosen ? { name: chosen.name, per100: chosen.per100, servings: chosen.servings, basis: chosen.basis } : null}
          defaultMeal="breakfast"
          mode="add"
          ingredient
          onSubmit={({ serving, servings }) => {
            if (!chosen) return;
            onPick({
              name: chosen.name.slice(0, 120),
              food_id: chosen.ref.kind === 'food' ? chosen.ref.id : null,
              builtin_food_id: chosen.ref.kind === 'builtin' ? chosen.ref.id : null,
              grams: serving.grams * servings,
              per100: chosen.per100,
            });
            onClose();
          }}
          onClose={() => setChosen(null)}
        />
      </SafeAreaView>
    </Modal>
  );
}
