import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing, usePalette } from '@/constants/theme';
import {
  fetchIngestLastRun,
  fetchSourceHealth,
  ingestStalled,
  NotConfiguredError,
  relativeTime,
  type SourceHealth,
} from '@/lib/feed';

const OK = '#1E8E3E';
const WARN = '#C77700';
const BAD = '#D93025';

function problemText(s: SourceHealth): string {
  if (s.status === 'greska') return `ne učitava se: ${s.last_error ?? 'greška'}`;
  return s.last_item_at ? `ništa novo od ${relativeTime(s.last_item_at)}` : 'još nije dao nijedan članak';
}

/** "Stanje izvora" in Postavke: sources that fail or went silent, and whether the ingest still runs. */
export function SourceHealthBox() {
  const p = usePalette();
  const [rows, setRows] = useState<SourceHealth[] | null>(null);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    Promise.all([fetchSourceHealth(), fetchIngestLastRun()])
      .then(([h, run]) => {
        setRows(h);
        setLastRun(run);
      })
      .catch((e) => setError(e instanceof NotConfiguredError ? null : String(e.message ?? e)));
  }, []);

  if (error) {
    return (
      <View style={[styles.box, { backgroundColor: p.surface, borderColor: p.border }]}>
        <Text style={[styles.title, { color: p.text }]}>Stanje izvora</Text>
        <Text style={[styles.sub, { color: p.textSecondary }]}>Nije dostupno: {error}</Text>
      </View>
    );
  }
  if (!rows) return null;

  const problems = rows.filter((r) => r.status !== 'ok');
  const stalled = ingestStalled(lastRun);
  const color = stalled ? BAD : problems.length ? WARN : OK;
  const headline = stalled
    ? `Nove vijesti ne stižu od ${relativeTime(lastRun!)}`
    : problems.length === 0
      ? `Svi izvori rade (${rows.length})`
      : `${problems.length} od ${rows.length} izvora ${problems.length === 1 ? 'ima' : 'imaju'} problem`;

  return (
    <View style={[styles.box, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        disabled={problems.length === 0}
        style={styles.head}
        accessibilityRole="button">
        <Ionicons name={problems.length || stalled ? 'warning' : 'checkmark-circle'} size={20} color={color} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: p.text }]}>Stanje izvora</Text>
          <Text style={[styles.sub, { color }]}>{headline}</Text>
          {lastRun && !stalled ? (
            <Text style={[styles.sub, { color: p.textSecondary }]}>Zadnje povlačenje {relativeTime(lastRun)}</Text>
          ) : null}
        </View>
        {problems.length ? (
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={p.textSecondary} />
        ) : null}
      </Pressable>
      {open
        ? problems.map((s) => (
            <View key={s.id} style={[styles.row, { borderTopColor: p.border }]}>
              <View style={[styles.dot, { backgroundColor: s.status === 'greska' ? BAD : WARN }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: p.text }]}>{s.name}</Text>
                <Text style={[styles.sub, { color: p.textSecondary }]} numberOfLines={2}>
                  {problemText(s)}
                </Text>
              </View>
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: Spacing.four,
    marginTop: Spacing.four,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  sub: {
    fontSize: 13,
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  name: {
    fontSize: 14,
    fontWeight: '700',
  },
});
