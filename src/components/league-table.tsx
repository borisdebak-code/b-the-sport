import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Spacing, usePalette } from '@/constants/theme';
import { fetchStandings, relativeTime, type StandingRow } from '@/lib/feed';
import type { SportId } from '@/lib/sports';
import { useAppState } from '@/state/app-state';

/** Compact league table (position, team, played, goal difference, points). */
export function LeagueTable({ sport, leagueId, title }: { sport: SportId; leagueId: number; title: string }) {
  const p = usePalette();
  const { favorites } = useAppState();
  const [rows, setRows] = useState<StandingRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStandings(sport, leagueId)
      .then(setRows)
      .catch((e) => {
        setError(String(e.message ?? e));
        setRows([]);
      });
  }, [sport, leagueId]);

  if (rows === null) return null;
  // favourite clubs are highlighted by a loose name match ("HNK Hajduk" ↔ "Hajduk Split")
  const favWords = favorites
    .filter((f) => f.sport === sport && f.kind === 'club')
    .map((f) => f.name.toLowerCase().replace(/^(gnk|hnk|nk)\s+/, '').split(' ')[0]);
  const isFav = (team: string) => favWords.some((w) => w.length > 3 && team.toLowerCase().includes(w));

  return (
    <View style={[styles.box, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Text style={[styles.title, { color: p.text }]}>{title} · tablica</Text>
      {rows.length === 0 ? (
        <Text style={[styles.note, { color: p.textSecondary }]}>
          {error ? `Tablica nije dostupna: ${error}` : 'Tablica još nije učitana. Puni se zajedno s rezultatima.'}
        </Text>
      ) : (
        <>
          <View style={[styles.row, styles.headRow, { borderBottomColor: p.border }]}>
            <Text style={[styles.pos, styles.head, { color: p.textSecondary }]}>#</Text>
            <Text style={[styles.team, styles.head, { color: p.textSecondary }]}>Klub</Text>
            <Text style={[styles.num, styles.head, { color: p.textSecondary }]}>UT</Text>
            <Text style={[styles.num, styles.head, { color: p.textSecondary }]}>GR</Text>
            <Text style={[styles.pts, styles.head, { color: p.textSecondary }]}>B</Text>
          </View>
          {rows.map((r) => {
            const fav = isFav(r.team);
            return (
              <View key={r.position} style={styles.row}>
                <Text style={[styles.pos, { color: p.textSecondary }]}>{r.position}.</Text>
                <Text style={[styles.team, { color: p.text }, fav && { color: p.accent, fontWeight: '800' }]} numberOfLines={1}>
                  {r.team}
                </Text>
                <Text style={[styles.num, { color: p.text }]}>{r.played ?? '–'}</Text>
                <Text style={[styles.num, { color: p.text }]}>
                  {r.goal_diff == null ? '–' : r.goal_diff > 0 ? `+${r.goal_diff}` : r.goal_diff}
                </Text>
                <Text style={[styles.pts, { color: p.text }]}>{r.points ?? '–'}</Text>
              </View>
            );
          })}
          <Text style={[styles.note, { color: p.textSecondary }]}>Osvježeno {relativeTime(rows[0].updated_at)}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: Spacing.four,
    marginTop: Spacing.three,
    marginBottom: Spacing.two,
    padding: Spacing.four,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  headRow: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 2,
  },
  head: {
    fontSize: 11,
    fontWeight: '700',
  },
  pos: {
    width: 28,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  team: {
    flex: 1,
    fontSize: 14,
  },
  num: {
    width: 36,
    textAlign: 'right',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  pts: {
    width: 36,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  note: {
    fontSize: 12,
    marginTop: Spacing.two,
  },
});
