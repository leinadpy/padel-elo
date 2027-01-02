import { can, type GroupSummary, type VenueSummary } from '@padel-elo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { FlatList, Pressable, RefreshControl } from 'react-native';
import { Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';

/** Canchas donde juega el grupo; se eligen al cargar un partido. */
export default function VenuesScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const group = groups.data?.find((g) => g.id === groupId);
  const canManage = !!group && !group.isDemo && can(group.role, 'venue.manage');
  const venues = useQuery({
    queryKey: ['groups', groupId, 'venues'],
    queryFn: () => api<VenueSummary[]>(`/groups/${groupId}/venues`),
  });

  if (venues.isPending) return <Loading />;
  if (venues.isError) return <LoadError error={venues.error} onRetry={() => void venues.refetch()} />;

  return (
    <FlatList
      style={{ flex: 1 }}
      data={venues.data}
      keyExtractor={(v) => v.id}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={venues.isRefetching} onRefresh={() => void venues.refetch()} />}
      ListHeaderComponent={
        <Text fontSize={14} color="color-10" pt="4" pb="2">
          Al cargar un partido se elige dónde se jugó. No cambia el ELO.
        </Text>
      }
      ListEmptyComponent={
        <Text text="center" color="color-10" p="6">
          Todavía no hay canchas.
        </Text>
      }
      ListFooterComponent={
        canManage ? (
          <Link href={{ pathname: '/group/[groupId]/venue/[venueId]', params: { groupId, venueId: 'new' } }} asChild>
            <PrimaryButton mt="6" h={48} fontSize={16} fontWeight="600">
              Nueva cancha
            </PrimaryButton>
          </Link>
        ) : undefined
      }
      renderItem={({ item: v }) => {
        const row = (
          <XStack items="center" gap="3" py="3" minH={60} borderBottomWidth={1} borderColor="border-color">
            <YStack flex={1} minW={0} gap="0.5">
              <Text fontSize={17} fontWeight="600" numberOfLines={1}>
                {v.name}
              </Text>
              <Text fontSize={14} color="color-10" numberOfLines={1}>
                {[v.address, `${v.matchCount} ${v.matchCount === 1 ? 'partido' : 'partidos'}`].filter(Boolean).join(' · ')}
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
            aria-label={`${v.name}. Tocá para editarla.`}
            onPress={() => router.push({ pathname: '/group/[groupId]/venue/[venueId]', params: { groupId, venueId: v.id } })}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            {row}
          </Pressable>
        );
      }}
    />
  );
}
