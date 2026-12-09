import type { GroupSummary, RankingResponse, SeasonSummary } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl } from 'react-native';
import { Button, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { DemoBanner } from '@/components/demo-banner';
import { RankingRow } from '@/components/ranking-row';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';

/** Pantallas 3 y 4 de la maqueta: ranking de la temporada / histórico. */
export default function GroupRankingScreen() {
  const { groupId, name } = useLocalSearchParams<{ groupId: string; name?: string }>();
  const queryClient = useQueryClient();
  const group = queryClient.getQueryData<GroupSummary[]>(['groups'])?.find((g) => g.id === groupId);

  const seasons = useQuery({
    queryKey: ['groups', groupId, 'seasons'],
    queryFn: () => api<SeasonSummary[]>(`/groups/${groupId}/seasons`),
  });
  // Por defecto la temporada en curso; si no hay, la más reciente; si no hay ninguna, el histórico.
  const defaultSeason = seasons.data?.find((s) => s.current) ?? seasons.data?.[0] ?? null;
  const [picked, setPicked] = useState<string | null>(null);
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
      <Stack.Screen options={{ title: group?.name ?? name ?? '' }} />
      {group?.isDemo && <DemoBanner />}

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
    </YStack>
  );
}
