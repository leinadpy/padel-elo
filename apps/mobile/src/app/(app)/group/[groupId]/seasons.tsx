import { can, type GroupSummary, type SeasonSummary } from '@padel-elo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { FlatList, Pressable, RefreshControl } from 'react-native';
import { Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { formatDayRange } from '@/lib/format';
import { RESET_LABEL } from '@/lib/seasons';

/** Temporadas del grupo. Un ADMIN toca una para editarla o crea una nueva. */
export default function SeasonsScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const c = useAccent();
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const group = groups.data?.find((g) => g.id === groupId);
  const canManage = !!group && !group.isDemo && can(group.role, 'season.manage');
  const seasons = useQuery({
    queryKey: ['groups', groupId, 'seasons'],
    queryFn: () => api<SeasonSummary[]>(`/groups/${groupId}/seasons`),
  });

  if (seasons.isPending) return <Loading />;
  if (seasons.isError) return <LoadError error={seasons.error} onRetry={() => void seasons.refetch()} />;

  return (
    <FlatList
      style={{ flex: 1 }}
      data={seasons.data}
      keyExtractor={(s) => s.id}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={seasons.isRefetching} onRefresh={() => void seasons.refetch()} />}
      ListHeaderComponent={
        <Text fontSize={14} color="color-10" pt="4" pb="2">
          Cada temporada tiene su propio ranking con los partidos jugados entre sus fechas. El histórico los suma todos.
        </Text>
      }
      ListEmptyComponent={
        <Text text="center" color="color-10" p="6">
          Todavía no hay temporadas.
        </Text>
      }
      ListFooterComponent={
        canManage ? (
          <Link href={{ pathname: '/group/[groupId]/season/[seasonId]', params: { groupId, seasonId: 'new' } }} asChild>
            <PrimaryButton mt="6" h={48} fontSize={16} fontWeight="600">
              Nueva temporada
            </PrimaryButton>
          </Link>
        ) : undefined
      }
      renderItem={({ item: s }) => {
        const row = (
          <XStack items="center" gap="3" py="3" minH={68} borderBottomWidth={1} borderColor="border-color">
            <YStack flex={1} minW={0} gap="0.5">
              <XStack items="center" gap="2">
                <Text fontSize={17} fontWeight="600" numberOfLines={1} shrink={1}>
                  {s.name}
                </Text>
                {s.current && (
                  <XStack borderWidth={1} borderColor={c.accent} rounded="sm" px="1.5">
                    <Text fontSize={12} color={c.accent}>
                      En curso
                    </Text>
                  </XStack>
                )}
              </XStack>
              <Text fontSize={14} color="color-10" numberOfLines={1}>
                {formatDayRange(s.startDay, s.endDay)} · {s.matchCount} {s.matchCount === 1 ? 'partido' : 'partidos'}
              </Text>
              <Text fontSize={14} color="color-10" numberOfLines={1}>
                {RESET_LABEL[s.resetMode]}
              </Text>
            </YStack>
            {canManage && (
              <Text fontSize={20} color="color-10">
                ›
              </Text>
            )}
          </XStack>
        );
        if (!canManage) return row;
        return (
          <Pressable
            role="button"
            aria-label={`${s.name}. Tocá para editarla.`}
            onPress={() => router.push({ pathname: '/group/[groupId]/season/[seasonId]', params: { groupId, seasonId: s.id } })}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            {row}
          </Pressable>
        );
      }}
    />
  );
}
