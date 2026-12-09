import type { MatchSummary } from '@padel-elo/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, RefreshControl } from 'react-native';
import { Spinner, Text, YStack } from 'tamagui';
import { MatchCard } from '@/components/match-card';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';

const PAGE = 30;

/** Partidos del grupo, del más reciente al más viejo; carga más al llegar al final. */
export function MatchesList({ groupId, canEdit }: { groupId: string; canEdit: boolean }) {
  const matches = useInfiniteQuery({
    queryKey: ['groups', groupId, 'matches'],
    initialPageParam: null as { before: string; beforeId: string } | null,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ limit: String(PAGE) });
      if (pageParam) {
        qs.set('before', pageParam.before);
        qs.set('beforeId', pageParam.beforeId);
      }
      return api<MatchSummary[]>(`/groups/${groupId}/matches?${qs}`);
    },
    getNextPageParam: (last) => {
      if (last.length < PAGE) return undefined;
      const m = last[last.length - 1];
      return { before: m.playedAt, beforeId: m.id };
    },
  });

  if (matches.isPending) return <Loading />;
  if (matches.isError) return <LoadError error={matches.error} onRetry={() => void matches.refetch()} />;

  const data = matches.data.pages.flat();
  return (
    <FlatList
      data={data}
      keyExtractor={(m) => m.id}
      renderItem={({ item }) => (
        <MatchCard
          match={item}
          onPress={
            // Los de torneo se editan desde el cuadro (todavía no está en la app).
            canEdit && !item.tournamentId
              ? () => router.push({ pathname: '/group/[groupId]/match/[matchId]', params: { groupId, matchId: item.id } })
              : undefined
          }
        />
      )}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
      onEndReached={() => matches.hasNextPage && !matches.isFetchingNextPage && void matches.fetchNextPage()}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={matches.isRefetching && !matches.isFetchingNextPage} onRefresh={() => void matches.refetch()} />}
      ListFooterComponent={
        matches.isFetchingNextPage ? (
          <YStack p="4" items="center">
            <Spinner />
          </YStack>
        ) : undefined
      }
      ListEmptyComponent={
        <Text text="center" color="color-10" p="6">
          Todavía no hay partidos.{canEdit ? ' Cargá el primero con el +.' : ''}
        </Text>
      }
    />
  );
}
