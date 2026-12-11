// Unit tests for the results parsers. Run: npm run test:backend
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { espnStandings, espnStandingsUrl } from '../functions/results/espn.ts';

const HNL = { sport: 'nogomet', league_id: 210, name: 'SuperSport HNL', espn_code: 'cro.1' };

test('ESPN standings URL', () => {
  assert.equal(espnStandingsUrl(HNL), 'https://site.api.espn.com/apis/v2/sports/soccer/cro.1/standings');
});

test('ESPN standings → rows (stats by name, then by abbreviation)', () => {
  const json = {
    children: [{
      standings: {
        entries: [
          { team: { displayName: 'Hajduk Split', logos: [{ href: 'h.png' }] },
            stats: [{ name: 'rank', value: 2 }, { name: 'gamesPlayed', value: 17 }, { name: 'wins', value: 10 },
                    { name: 'ties', value: 4 }, { name: 'losses', value: 3 }, { name: 'pointsFor', value: 30 },
                    { name: 'pointsAgainst', value: 15 }, { name: 'pointDifferential', value: 15 }, { name: 'points', value: 34 }] },
          { team: { displayName: 'Dinamo Zagreb' },
            stats: [{ abbreviation: 'R', displayValue: '1' }, { abbreviation: 'GP', displayValue: '17' },
                    { abbreviation: 'P', displayValue: '38' }] },
        ],
      },
    }],
  };
  const rows = espnStandings(HNL, json, '2026-12-11T00:00:00Z');
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].position, rows[0].team, rows[0].points, rows[0].team_logo], [1, 'Dinamo Zagreb', 38, null]);
  assert.deepEqual([rows[1].position, rows[1].won, rows[1].drawn, rows[1].goal_diff], [2, 10, 4, 15]);
});

test('ESPN standings: empty or unexpected JSON gives no rows', () => {
  assert.deepEqual(espnStandings(HNL, {}), []);
  assert.deepEqual(espnStandings(HNL, null), []);
});
