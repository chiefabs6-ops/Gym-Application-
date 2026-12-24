import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { colors } from '../theme';

const HEIGHT = 150;
const PAD = 8;
/** Right-hand lane for the gridline labels. */
const LANE = 64;
/** Below this many points the dots are drawn too; with more, the line alone is clearer. */
const DOTS_UNTIL = 60;

export interface ChartPoint {
  /** Epoch ms. */
  at: number;
  value: number;
}

/**
 * A small line chart: points spaced by date, three round gridlines with labels, first and last date underneath.
 * `lowerIsBetter` turns the axis over so a better value is always higher up. Values are already in display units.
 */
export function LineChart({
  points,
  format,
  lowerIsBetter = false,
  emptyText = 'Nothing logged in this range.',
}: {
  /** Oldest first. */
  points: readonly ChartPoint[];
  format: (value: number) => string;
  lowerIsBetter?: boolean;
  emptyText?: string;
}) {
  const [width, setWidth] = useState(0);

  if (points.length === 0) return <Text className="py-6 text-center text-sm text-ink-muted">{emptyText}</Text>;

  const first = points[0]!;
  const last = points[points.length - 1]!;
  const single = points.length === 1;
  const { bottom, step } = axis(points);
  const top = bottom + 2 * step;
  const plotW = width - LANE;
  const x = (at: number) =>
    last.at === first.at ? PAD + (plotW - PAD * 2) / 2 : PAD + ((at - first.at) / (last.at - first.at)) * (plotW - PAD * 2);
  const frac = (v: number) => (v - bottom) / (top - bottom);
  const y = (v: number) => PAD + (lowerIsBetter ? frac(v) : 1 - frac(v)) * (HEIGHT - PAD * 2);
  const ticks = [bottom, bottom + step, top];

  // One path for the whole line (and one for all dots): hundreds of points stay cheap.
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.at).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const dots = !single && points.length <= DOTS_UNTIL ? points.map((p) => dot(x(p.at), y(p.value), 3)).join('') : '';

  return (
    <View
      className="gap-1.5"
      accessible
      accessibilityLabel={`Chart, ${points.length} workout${single ? '' : 's'}, from ${format(first.value)} to ${format(last.value)}`}
    >
      {single && (
        <Text className="text-center text-2xl font-semibold tabular-nums text-ink">{format(first.value)}</Text>
      )}
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={HEIGHT}>
            {ticks.map((t) => (
              <Line key={t} x1={PAD} x2={plotW} y1={y(t)} y2={y(t)} stroke={colors.border} strokeDasharray="3 4" />
            ))}
            {ticks.map((t) => (
              <SvgText key={`l${t}`} x={width - 2} y={y(t) + 4} fontSize={11} fill={colors.muted} textAnchor="end">
                {format(t)}
              </SvgText>
            ))}
            {!single && (
              <Path d={line} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            )}
            {dots !== '' && <Path d={dots} fill={colors.accent} />}
            <Circle cx={x(last.at)} cy={y(last.value)} r={4.5} fill={colors.accent} />
          </Svg>
        )}
      </View>
      <View className="flex-row justify-between" style={{ paddingRight: LANE }}>
        <Text className="text-[11px] text-ink-muted">{dateLabel(first.at)}</Text>
        {!single && <Text className="text-[11px] text-ink-muted">{dateLabel(last.at)}</Text>}
      </View>
      {lowerIsBetter && <Text className="text-xs text-ink-muted">Lower is better</Text>}
    </View>
  );
}

/** Three gridlines `bottom`, `bottom + step`, `bottom + 2 * step` that hold every value, on round numbers. */
export function axis(points: readonly ChartPoint[]): { bottom: number; step: number } {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    if (p.value < lo) lo = p.value;
    if (p.value > hi) hi = p.value;
  }
  const span = hi - lo || Math.max(1, Math.abs(hi) * 0.1);
  let step = niceStep(span / 2);
  let bottom = Math.floor(lo / step + 1e-9) * step;
  // Rounding the bottom down can leave the top below the highest value: take the next round step.
  for (let i = 0; i < 6 && bottom + 2 * step < hi - 1e-9; i++) {
    step = niceStep(step * 1.0001);
    bottom = Math.floor(lo / step + 1e-9) * step;
  }
  return { bottom, step };
}

/** 1, 2, 2.5, 5 or 10 × a power of ten at or above `x`. */
export function niceStep(x: number): number {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= x - 1e-12 * p) ?? 10) * p;
}

/** SVG path of a filled circle. */
const dot = (cx: number, cy: number, r: number) =>
  `M${(cx - r).toFixed(1)},${cy.toFixed(1)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;

const dateLabel = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
