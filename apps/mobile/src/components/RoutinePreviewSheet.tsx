import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Play } from 'lucide-react-native';
import { useLiveQuery } from '../db/useLiveQuery';
import { colors } from '../theme';
import { BottomSheet } from './BottomSheet';
import { parseTemplateExercises, previewRows, type PreviewExercise } from './routinePreview';

interface Props {
  visible: boolean;
  /** Kept while the sheet slides away, so its text doesn't go blank. */
  templateId: string | null;
  onClose: () => void;
  onStart: (templateId: string) => void;
}

/** A routine at a glance: notes, every exercise with its plan, and Start. Long routines scroll; Start stays put. */
export function RoutinePreviewSheet({ visible, templateId, onClose, onStart }: Props) {
  const { data: templates } = useLiveQuery<{ title: string; notes: string | null; template_exercises: string }>(
    `SELECT title, notes, template_exercises FROM workout_templates WHERE id = ? AND deleted_at IS NULL`,
    [templateId],
    ['workout_templates'],
  );
  const template = templates[0];
  const exercises = useMemo(() => parseTemplateExercises(template?.template_exercises), [template]);
  const ids = useMemo(() => [...new Set(exercises.map((te) => te.exercise_id))], [exercises]);
  const { data: defs } = useLiveQuery<PreviewExercise>(
    ids.length
      ? `SELECT id, name, archived_at FROM exercise_definitions WHERE deleted_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`
      : 'SELECT NULL AS id, NULL AS name, NULL AS archived_at WHERE 0',
    ids,
    ['exercise_definitions'],
  );
  const rows = useMemo(() => previewRows(exercises, new Map(defs.map((d) => [d.id, d]))), [exercises, defs]);
  const notes = template?.notes?.trim();

  return (
    <BottomSheet visible={visible} onClose={onClose} className="max-h-[85%] pb-5">
      <View className="my-3 h-1 w-10 self-center rounded-full bg-surface-border" />
      <Text className="px-5 pb-3 text-xl font-bold text-ink" numberOfLines={2}>
        {template?.title ?? ''}
      </Text>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 14 }}>
        {notes ? (
          <View className="rounded-xl border border-surface-border bg-surface-elevated p-3">
            <Text className="text-sm text-ink">{notes}</Text>
          </View>
        ) : null}
        {rows.length === 0 && <Text className="text-sm text-ink-muted">No exercises in this routine yet.</Text>}
        {rows.map((r) => (
          <View key={r.key} className="gap-0.5">
            <View className="flex-row items-baseline justify-between gap-3">
              <Text className={`flex-1 text-base font-medium ${r.status ? 'text-ink-muted' : 'text-ink'}`}>
                {r.superset ? <Text className="text-superset">{r.superset} </Text> : null}
                {r.name}
              </Text>
              <Text className="text-sm tabular-nums text-ink-muted">{r.summary}</Text>
            </View>
            {r.status && (
              <Text className="text-[13px] text-ink-muted">
                {r.status === 'removed' ? 'This exercise was removed.' : 'This exercise is archived.'}
              </Text>
            )}
            {r.note && <Text className="text-[13px] text-ink-muted">{r.note}</Text>}
          </View>
        ))}
      </ScrollView>
      <View className="px-5 pt-2">
        <Pressable
          onPress={() => templateId && onStart(templateId)}
          accessibilityRole="button"
          accessibilityLabel={`Start ${template?.title ?? 'routine'}`}
          className="h-[52px] flex-row items-center justify-center gap-2 rounded-full bg-accent active:opacity-80"
        >
          <Play size={16} color={colors.bg} fill={colors.bg} />
          <Text className="text-base font-bold text-surface">Start</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}
