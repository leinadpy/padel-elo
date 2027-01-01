import { can, type GroupSummary, type PlayerHistoryItem, type PlayerProfile } from '@padel-elo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { FlatList, RefreshControl } from 'react-native';
import { Button, Text, XStack, YStack } from 'tamagui';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { formatDay, formatSets, signed } from '@/lib/format';

/** Ficha de un jugador: dónde está en cada ranking y sus últimos partidos. */
export default function PlayerScreen() {
  const { groupId, playerId } = useLocalSearchParams<{ groupId: string; playerId: string }>();
  const c = useAccent();
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const group = groups.data?.find((g) => g.id === groupId);
  const canEdit = !!group && !group.isDemo && can(group.role, 'player.edit');
  const profile = useQuery({
    queryKey: ['groups', groupId, 'players', playerId, 'profile'],
    queryFn: () => api<PlayerProfile>(`/groups/${groupId}/players/${playerId}/profile`),
  });

  if (profile.isPending) return <Loading />;
  if (profile.isError) return <LoadError error={profile.error} onRetry={() => void profile.refetch()} />;
  const { player, standings, history } = profile.data;
  const [main, ...seasons] = standings;

  return (
    <>
      <Stack.Screen
        options={{
          title: player.displayName,
          headerRight: canEdit
            ? () => (
                <Link href={{ pathname: '/group/[groupId]/player-edit/[playerId]', params: { groupId, playerId } }} asChild>
                  <Button bg="transparent" borderWidth={0} h={44} px="2">
                    <Text fontSize={16} fontWeight="600" color={c.accent}>
                      Editar
                    </Text>
                  </Button>
                </Link>
              )
            : undefined,
        }}
      />
      <FlatList
        style={{ flex: 1 }}
        data={history}
        keyExtractor={(h, i) => `${h.matchId ?? 'bonus'}-${i}`}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()} />}
        ListHeaderComponent={
          <YStack gap="4" pt="4" pb="2">
            {!player.active && (
              <Text fontSize={15} color={c.down} fontWeight="600">
                Dado de baja: no aparece en el ranking ni en la carga de partidos.
              </Text>
            )}
            {main ? (
              <YStack items="center" gap="1" py="2">
                <Text fontSize={48} fontWeight="800" fontVariant={['tabular-nums']}>
                  {main.rating}
                </Text>
                <Text fontSize={15} color="color-10">
                  {main.position ? `${main.position}.º del histórico · ` : ''}
                  {main.gamesPlayed} PJ · {main.wins}G {main.gamesPlayed - main.wins}P
                </Text>
              </YStack>
            ) : (
              <Text text="center" color="color-10" p="4">
                Todavía no jugó partidos.
              </Text>
            )}
            {seasons.length > 0 && (
              <YStack rounded="xl" borderWidth={1} borderColor="border-color" overflow="hidden">
                {seasons.map((s, i) => (
                  <XStack key={s.seasonId} minH={52} px="4" items="center" gap="3" borderTopWidth={i ? 1 : 0} borderColor="border-color">
                    <YStack flex={1} minW={0}>
                      <Text fontSize={16} fontWeight="600" numberOfLines={1}>
                        {s.name}
                        {s.current ? ' · en curso' : ''}
                      </Text>
                      <Text fontSize={13} color="color-10">
                        {s.position ? `${s.position}.º · ` : ''}
                        {s.gamesPlayed} PJ · {s.wins}G {s.gamesPlayed - s.wins}P
                      </Text>
                    </YStack>
                    <Text fontSize={18} fontWeight="700" fontVariant={['tabular-nums']}>
                      {s.rating}
                    </Text>
                  </XStack>
                ))}
              </YStack>
            )}
            {history.length > 0 && (
              <Text fontSize={13} fontWeight="700" color="color-10" pt="2">
                ÚLTIMOS PARTIDOS
              </Text>
            )}
          </YStack>
        }
        renderItem={({ item }) => <HistoryRow item={item} />}
      />
    </>
  );
}

function HistoryRow({ item: h }: { item: PlayerHistoryItem }) {
  const c = useAccent();
  // Los sets vistos desde el jugador: sus games primero.
  const sets = h.sets && h.mySide === 'B' ? h.sets.map((s) => ({ a: s.b, b: s.a, ...(s.tiebreak && { tiebreak: { a: s.tiebreak.b, b: s.tiebreak.a } }) })) : h.sets;
  return (
    <XStack items="center" gap="3" py="3" minH={60} borderBottomWidth={1} borderColor="border-color">
      <YStack flex={1} minW={0} gap="0.5">
        {h.kind === 'MATCH' ? (
          <>
            <Text fontSize={16} fontWeight="600" numberOfLines={1}>
              {h.won ? 'Ganó' : 'Perdió'} {sets ? formatSets(sets) : ''}
            </Text>
            <Text fontSize={14} color="color-10" numberOfLines={1}>
              {h.partner ? `con ${h.partner} ` : ''}vs {h.rivals.join(' y ')}
            </Text>
          </>
        ) : (
          <Text fontSize={16} fontWeight="600" numberOfLines={1}>
            🏆 Bonus {h.tournamentName ?? 'de torneo'}
          </Text>
        )}
        <Text fontSize={13} color="color-10">
          {formatDay(h.at)}
        </Text>
      </YStack>
      <YStack items="flex-end">
        <Text fontSize={17} fontWeight="700" color={h.delta >= 0 ? c.up : c.down} fontVariant={['tabular-nums']}>
          {signed(h.delta)}
        </Text>
        <Text fontSize={13} color="color-10" fontVariant={['tabular-nums']}>
          {h.rating}
        </Text>
      </YStack>
    </XStack>
  );
}
