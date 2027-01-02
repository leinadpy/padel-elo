import type { MatchPlayer, MatchSummary } from '@padel-elo/shared';
import { Pressable } from 'react-native';
import { Text, XStack, YStack } from 'tamagui';
import { useAccent } from '@/lib/colors';
import { formatDay, formatSets, signed } from '@/lib/format';

/** Un partido como marcador: una fila por pareja, games por set, la ganadora en negrita. */
export function MatchCard({ match, onPress }: { match: MatchSummary; onPress?: () => void }) {
  const c = useAccent();

  const row = (team: 'A' | 'B', players: MatchPlayer[]) => {
    const won = match.winner === team;
    return (
      <XStack items="center" gap="3">
        <XStack flex={1} flexWrap="wrap" gap="1" items="baseline">
          {players.map((p, i) => (
            <XStack key={p.playerId} items="baseline" gap="1">
              <Text fontSize={16} fontWeight={won ? '700' : '400'} color={won ? 'color' : 'color-11'}>
                {p.displayName}
              </Text>
              {p.delta !== null && p.delta !== 0 && (
                <Text fontSize={13} fontWeight="600" color={p.delta > 0 ? c.up : c.down} fontVariant={['tabular-nums']}>
                  {signed(p.delta)}
                </Text>
              )}
              {i === 0 && <Text color="color-10"> · </Text>}
            </XStack>
          ))}
        </XStack>
        <XStack gap="3">
          {match.sets.map((s, i) => {
            const games = team === 'A' ? s.a : s.b;
            const wonSet = team === 'A' ? s.a > s.b : s.b > s.a;
            // Notación 7-6(5): los puntos del tie-break solo en quien perdió el set.
            const tb = s.tiebreak && !wonSet ? (team === 'A' ? s.tiebreak.a : s.tiebreak.b) : null;
            return (
              <XStack key={i} w={s.tiebreak ? 46 : 28} justify="flex-end" items="baseline">
                <Text fontSize={18} fontWeight={wonSet ? '800' : '400'} color={wonSet ? 'color' : 'color-10'} fontVariant={['tabular-nums']}>
                  {games}
                </Text>
                {tb !== null && (
                  <Text fontSize={12} color="color-10" fontVariant={['tabular-nums']}>
                    ({tb})
                  </Text>
                )}
              </XStack>
            );
          })}
        </XStack>
      </XStack>
    );
  };

  const names = (ps: MatchPlayer[]) => ps.map((p) => p.displayName).join(' y ');
  const winners = match.winner === 'A' ? match.teamA : match.teamB;
  const losers = match.winner === 'A' ? match.teamB : match.teamA;
  const label = `${formatDay(match.playedAt)}${match.venue ? `, en ${match.venue.name}` : ''}. Ganaron ${names(winners)} a ${names(losers)}, ${formatSets(match.sets)}`;

  const card = (
    <YStack py="3" gap="1.5" borderBottomWidth={1} borderColor="border-color">
      <XStack gap="2" items="center">
        <Text fontSize={13} color="color-10" numberOfLines={1} shrink={1}>
          {formatDay(match.playedAt)}
          {match.venue ? ` · ${match.venue.name}` : ''}
        </Text>
        {match.tournamentId && (
          <XStack borderWidth={1} borderColor={c.badgeBorder} rounded="sm" px="1.5">
            <Text fontSize={11} color={c.badgeText}>
              Torneo
            </Text>
          </XStack>
        )}
      </XStack>
      {row('A', match.teamA)}
      {row('B', match.teamB)}
    </YStack>
  );

  if (!onPress) return <YStack aria-label={label}>{card}</YStack>;
  return (
    <Pressable onPress={onPress} role="button" aria-label={`${label}. Tocá para editar.`} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {card}
    </Pressable>
  );
}
