import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing, usePalette } from '@/constants/theme';
import { fetchFeed, fetchPreMatches, matchPhase, matchStatusText, type FeedEntry, type PreMatch } from '@/lib/feed';
import { SPORT_LABEL, type SportId } from '@/lib/sports';
import { useAppState } from '@/state/app-state';

/**
 * "Prije utakmice": favourite teams that play within the next 3 hours (or right now),
 * with the latest news about them. Rendered above the news feed.
 */
export function PreMatchCards({ sport }: { sport: SportId | null }) {
  const { favorites } = useAppState();
  const ids = favorites.map((f) => f.id).join(',');
  const [items, setItems] = useState<PreMatch[]>([]);

  useEffect(() => {
    let alive = true;
    fetchPreMatches(ids ? ids.split(',').map(Number) : [])
      .then((rows) => alive && setItems(rows))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [ids]);

  const shown = items.filter((i) => sport === null || i.match.sport === sport);
  if (shown.length === 0) return null;
  return (
    <View style={styles.wrap}>
      {shown.map((i) => (
        <PreMatchCard key={i.match.id} item={i} />
      ))}
    </View>
  );
}

function PreMatchCard({ item }: { item: PreMatch }) {
  const p = usePalette();
  const [news, setNews] = useState<FeedEntry[] | null>(null);
  const { match } = item;
  const live = matchPhase(match.status) === 'live';
  const entityKey = item.entityIds.join(',');

  useEffect(() => {
    let alive = true;
    fetchFeed({ kind: null, entityIds: entityKey.split(',').map(Number), sports: [match.sport], limit: 3 })
      .then((rows) => alive && setNews(rows))
      .catch(() => alive && setNews([]));
    return () => {
      alive = false;
    };
  }, [entityKey, match.sport]);

  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.accent }]}>
      <View style={styles.top}>
        <Ionicons name={live ? 'radio' : 'time-outline'} size={14} color={p.accent} />
        <Text style={[styles.kicker, { color: p.accent }]} numberOfLines={1}>
          {live ? 'Uživo' : 'Prije utakmice'} · {SPORT_LABEL[match.sport]} · {match.league_name}
        </Text>
      </View>
      <View style={styles.teamsRow}>
        <Text style={[styles.teams, { color: p.text }]} numberOfLines={2}>
          {match.home} – {match.away}
        </Text>
        <Text style={[styles.when, { color: live ? p.accent : p.text }]}>
          {live ? `${match.home_score ?? 0}:${match.away_score ?? 0} · ${matchStatusText(match)}` : matchStatusText(match)}
        </Text>
      </View>
      {news && news.length > 0 ? (
        <View style={styles.news}>
          {news.map((n) => (
            <Pressable
              key={n.cluster_id}
              onPress={() => WebBrowser.openBrowserAsync(n.url).catch(() => {})}
              style={({ pressed }) => [styles.newsRow, pressed && { opacity: 0.7 }]}>
              <Text style={[styles.newsTitle, { color: p.text }]} numberOfLines={2}>
                {n.title}
              </Text>
              <Text style={[styles.newsSource, { color: p.textSecondary }]}>{n.source_name}</Text>
            </Pressable>
          ))}
        </View>
      ) : news ? (
        <Text style={[styles.newsSource, { color: p.textSecondary }]}>Još nema najava za ovu utakmicu.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.three,
    paddingTop: Spacing.three,
  },
  card: {
    marginHorizontal: Spacing.four,
    padding: Spacing.four,
    borderRadius: 12,
    borderWidth: 1.5,
    gap: Spacing.two,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kicker: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  teamsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  teams: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
  },
  when: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  news: {
    gap: Spacing.two,
  },
  newsRow: {
    gap: 1,
  },
  newsTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
  },
  newsSource: {
    fontSize: 12,
  },
});
