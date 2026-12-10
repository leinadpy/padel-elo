import { can, type GroupSummary, type RankingResponse, type SeasonSummary } from '@padel-elo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl } from 'react-native';
import { Button, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { DemoBanner } from '@/components/demo-banner';
import { MatchesList } from '@/components/matches-list';
import { PlayersPanel } from '@/components/players-panel';
import { RankingRow } from '@/components/ranking-row';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';

const VIEWS = ['ranking', 'matches', 'players'] as const;
type View = (typeof VIEWS)[number];
const LABEL: Record<View, string> = { ranking: 'Ranking', matches: 'Partidos', players: 'Jugadores' };

/** Pantallas 3 y 4 de la maqueta: ranking de la temporada / histórico. */
export default function GroupRankingScreen() {
  const { groupId, name, tab } = useLocalSearchParams<{ groupId: string; name?: string; tab?: View }>();
  const c = useAccent();
  // Misma query que "Mis grupos": comparte caché y se actualiza sola.
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const group = groups.data?.find((g) => g.id === groupId);
  const canWrite = !!group && !group.isDemo && can(group.role, 'match.write');

  const seasons = useQuery({
    queryKey: ['groups', groupId, 'seasons'],
    queryFn: () => api<SeasonSummary[]>(`/groups/${groupId}/seasons`),
  });
  // Por defecto la temporada en curso; si no hay, la más reciente; si no hay ninguna, el histórico.
  const defaultSeason = seasons.data?.find((s) => s.current) ?? seasons.data?.[0] ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<View>(tab ?? 'ranking');
  const scope = picked ?? (seasons.isSuccess ? (defaultSeason?.id ?? 'historic') : null);
  const seasonId = scope === 'historic' ? null : scope;

  const ranking = useQuery({
    queryKey: ['groups', groupId, 'ranking', seasonId],
    queryFn: () => api<RankingResponse>(`/groups/${groupId}/ranking${seasonId ? `?seasonId=${seasonId}` : ''}`),
    enabled: scope !== null,
  });

  const segments = [
    ...(defaultSeason ? [{ key: defaultSeason.id, label: defaultSeason.name }] : []),
    { key: 'historic', label: 'Histórico' },
  ];

  return (
    <YStack flex={1} bg="background">
      <Stack.Screen
        options={{
          title: group?.name ?? name ?? '',
          headerRight: canWrite
            ? () => (
                <Link href={{ pathname: '/group/[groupId]/new-match', params: { groupId } }} asChild>
                  <Button bg="transparent" borderWidth={0} h={44} w={44} p="0" aria-label="Cargar partido">
                    <Text fontSize={30} fontWeight="400" color={c.accent}>
                      +
                    </Text>
                  </Button>
                </Link>
              )
            : undefined,
        }}
      />
      {group?.isDemo && <DemoBanner />}

      <XStack px="4" borderBottomWidth={1} borderColor="border-color" role="tablist">
        {VIEWS.map((v) => {
          const selected = view === v;
          return (
            <Pressable key={v} role="tab" aria-selected={selected} onPress={() => setView(v)} style={{ flex: 1 }}>
              <YStack h={48} items="center" justify="center" borderBottomWidth={3} borderColor={selected ? c.accent : 'transparent'}>
                <Text fontSize={16} fontWeight={selected ? '700' : '500'} color={selected ? c.accent : 'color-10'}>
                  {LABEL[v]}
                  {v === 'players' && group?.pendingClaims ? ` (${group.pendingClaims})` : ''}
                </Text>
              </YStack>
            </Pressable>
          );
        })}
      </XStack>

      {view === 'matches' ? (
        <MatchesList groupId={groupId} canEdit={canWrite} />
      ) : view === 'players' ? (
        group ? <PlayersPanel group={group} /> : <Loading />
      ) : (
      <>
      <XStack px="4" pt="4" pb="2" gap="2" role="tablist">
        {segments.map((s) => {
          const active = scope === s.key;
          const Tab = active ? PrimaryButton : Button;
          return (
            <Tab
              key={s.key}
              flex={1}
              h={36}
              fontSize={15}
              fontWeight="600"
              role="tab"
              aria-selected={active}
              variant={active ? undefined : 'outlined'}
              onPress={() => setPicked(s.key)}
            >
              {s.label}
            </Tab>
          );
        })}
      </XStack>

      {seasons.isError ? (
        <LoadError error={seasons.error} onRetry={() => void seasons.refetch()} />
      ) : ranking.isError ? (
        <LoadError error={ranking.error} onRetry={() => void ranking.refetch()} />
      ) : !ranking.data ? (
        <Loading />
      ) : (
        <FlatList
          data={ranking.data.rows}
          keyExtractor={(r) => r.playerId}
          renderItem={({ item }) => <RankingRow row={item} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={ranking.isRefetching} onRefresh={() => void ranking.refetch()} />}
          ListEmptyComponent={
            <Text text="center" color="color-10" p="6">
              Todavía no hay partidos en este ranking.
            </Text>
          }
        />
      )}
      </>
      )}
    </YStack>
  );
}
