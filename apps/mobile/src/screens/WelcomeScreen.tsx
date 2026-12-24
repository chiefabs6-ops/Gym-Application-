import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, CircleAlert, DatabaseBackup, Dumbbell, Sparkles, Wrench } from 'lucide-react-native';
import { skippedDataMessage, type BackupFile, type UnitSystem } from '@gym/shared';
import { GlowBackground } from '../components/GlowBackground';
import { SegmentedControl } from '../components/SegmentedControl';
import { pickBackupFile, restoreBackup, type BackupSummary } from '../services/backup';
import { completeOnboarding, defaultUnitForPhone, leaveWelcome, useOnboardingStore } from '../state/onboardingStore';
import { useSettingsStore } from '../state/settingsStore';
import { saveFailed, showToast } from '../state/toastStore';
import { colors } from '../theme';

type Page = 'intro' | 'choices';
type Pending = { backup: BackupFile; summary: BackupSummary; skippedTables: string[] };

/**
 * First launch, shown once before the tabs (see app/_layout.tsx). Skip, and each choice once it is under way, count as
 * done: `onboarded_at` is set and these pages never come back. Android Back goes to the first page, then leaves the app.
 */
export default function WelcomeScreen() {
  const [page, setPage] = useState<Page>('intro');
  const [unit, setUnit] = useState<UnitSystem>(() => useOnboardingStore.getState().unit ?? defaultUnitForPhone());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (pending) setPending(null);
      else if (page === 'choices') setPage('intro');
      else return false; // leaves the app; the pages come back next time
      return true;
    });
    return () => sub.remove();
  }, [busy, pending, page]);

  /** Saves the unit shown, and with `done` also the "pages are done" stamp, in one write. */
  const saveUnit = (done: boolean) =>
    useSettingsStore.getState().update({ unit, ...(done ? { onboarded_at: Date.now() } : {}) }, { firstLaunch: true });

  const run = (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    work()
      .catch((e: unknown) => setError(String(e instanceof Error ? e.message : e)))
      .finally(() => setBusy(false));
  };

  /** Marks the pages done, then leaves. A failed save is told to the user, but never traps them here. */
  const finish = async (next: string | null) => {
    await completeOnboarding().catch(saveFailed);
    leaveWelcome(next);
  };

  const skip = () =>
    run(async () => {
      await saveUnit(true).catch(saveFailed);
      leaveWelcome();
    });

  const toChoices = () =>
    run(async () => {
      await saveUnit(false);
      setPage('choices');
    });

  const pickBackup = () =>
    run(async () => {
      const picked = await pickBackupFile();
      if ('cancelled' in picked) return; // back to the choices
      if (!picked.ok) setError(picked.error);
      else setPending({ backup: picked.backup, summary: picked.summary, skippedTables: picked.skippedTables });
    });

  // Marked as done only afterwards: if the app is closed half-way, nothing was restored and the pages are still there.
  const restore = ({ backup, skippedTables }: Pending) =>
    run(async () => {
      await restoreBackup(backup);
      await useSettingsStore.getState().load(); // the backup's units and settings take effect now
      await finish(null); // a backup from an older version has no stamp: the restored person counts as onboarded
      const skipped = skippedDataMessage(skippedTables);
      if (skipped) showToast({ message: skipped, durationMs: 10_000 });
    });

  return (
    <SafeAreaView className="flex-1" edges={['top', 'bottom']}>
      <GlowBackground />
      <View className="flex-row justify-end px-4 pt-2">
        <Pressable
          onPress={skip}
          disabled={busy}
          hitSlop={8}
          className="min-h-11 min-w-11 items-center justify-center px-3 active:opacity-70"
          accessibilityRole="button"
          accessibilityLabel="Skip"
        >
          <Text className="text-base font-semibold text-ink-muted">Skip</Text>
        </Pressable>
      </View>

      <View className="flex-1 justify-center gap-6 px-6">
        {page === 'intro' ? (
          <>
            <View className="gap-3">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-accent-soft">
                <Dumbbell size={26} color={colors.accent} />
              </View>
              <Text className="font-display text-4xl leading-[44px] text-ink">Welcome to Gym Log</Text>
              <Text className="text-base leading-6 text-ink-muted">Everything you log stays on this phone.</Text>
            </View>
            <View className="gap-2">
              <Text className="text-sm font-semibold text-ink-muted">Weight unit</Text>
              <SegmentedControl
                value={unit}
                onChange={setUnit}
                options={[
                  { value: 'metric', label: 'kg' },
                  { value: 'imperial', label: 'lb' },
                ]}
              />
            </View>
          </>
        ) : pending ? (
          <BackupPreview summary={pending.summary} />
        ) : (
          <>
            <Text className="font-display text-3xl leading-10 text-ink">How do you want to start?</Text>
            <View className="gap-3">
              <Choice
                icon={<Sparkles size={20} color={colors.accent} />}
                label="Make me a plan"
                disabled={busy}
                onPress={() => run(() => finish('/plan/generate'))}
              />
              <Choice
                icon={<Wrench size={20} color={colors.accent} />}
                label="I’ll build my own"
                disabled={busy}
                onPress={() => run(() => finish(null))}
              />
              <Choice
                icon={<DatabaseBackup size={20} color={colors.accent} />}
                label="I have a backup"
                disabled={busy}
                onPress={pickBackup}
              />
            </View>
          </>
        )}

        {error && (
          <View className="flex-row items-start gap-2 rounded-xl border border-settype-failure/30 bg-settype-failure/10 p-3">
            <CircleAlert size={16} color={colors.danger} />
            <Text className="flex-1 text-sm text-settype-failure">{error}</Text>
          </View>
        )}
      </View>

      <View className="gap-2 px-6 pb-4">
        {page === 'intro' && <Primary label="Next" busy={busy} onPress={toChoices} />}
        {pending && (
          <>
            <Primary label="Restore" busy={busy} onPress={() => restore(pending)} />
            <Pressable
              onPress={() => setPending(null)}
              disabled={busy}
              className="h-12 items-center justify-center rounded-xl bg-surface-elevated active:opacity-70"
              accessibilityRole="button"
            >
              <Text className="font-semibold text-ink">Choose another file</Text>
            </Pressable>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

function Primary({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      className="h-14 items-center justify-center rounded-xl bg-accent active:opacity-80"
      accessibilityRole="button"
    >
      {busy ? <ActivityIndicator color={colors.bg} /> : <Text className="text-base font-bold text-surface">{label}</Text>}
    </Pressable>
  );
}

function Choice({ icon, label, disabled, onPress }: { icon: React.ReactNode; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={`min-h-16 flex-row items-center gap-3 rounded-card border border-surface-border bg-surface-raised border-t-surface-highlight px-4 ${disabled ? 'opacity-60' : 'active:opacity-70'}`}
      accessibilityRole="button"
    >
      <View className="h-10 w-10 items-center justify-center rounded-full bg-accent-soft">{icon}</View>
      <Text className="flex-1 text-base font-bold text-ink">{label}</Text>
      <ChevronRight size={18} color={colors.subtle} />
    </Pressable>
  );
}

/** What the picked file holds, before anything is restored. */
function BackupPreview({ summary }: { summary: BackupSummary }) {
  const lines: [string, number][] = [
    ['Workouts', summary.workouts],
    ['Routines', summary.routines],
    ['Custom exercises', summary.customExercises],
    ['Food entries', summary.foodEntries],
    ['Weigh-ins', summary.weighIns],
  ];
  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text className="font-display text-3xl leading-10 text-ink">Restore this backup?</Text>
        <Text className="text-sm text-ink-muted">Made {new Date(summary.exportedAt).toLocaleDateString()}</Text>
      </View>
      <View className="rounded-card border border-surface-border bg-surface-raised border-t-surface-highlight px-4 py-2">
        {lines.map(([label, n]) => (
          <View key={label} className="min-h-11 flex-row items-center justify-between">
            <Text className="text-base text-ink-muted">{label}</Text>
            <Text className="text-base font-bold tabular-nums text-ink">{n}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
