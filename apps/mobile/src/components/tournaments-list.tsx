import type { TournamentSummary } from '@padel-elo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { FlatList, Pressable, RefreshControl } from 'react-native';
import { Card, Text, XStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { formatDay } from '@/lib/format';
import { STATUS_LABEL } from '@/lib/tournaments';

/** Pestaña Torneos: del más nuevo al más viejo. */
export function TournamentsList({ groupId, canManage }: { groupId: string; canManage: boolean }) {
  const c = useAccent();
  const list = useQuery({
    queryKey: ['groups', groupId, 'tournaments'],
    queryFn: () => api<TournamentSummary[]>(`/groups/${groupId}/tournaments`),
  });
  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <FlatList
      data={list.data}
      keyExtractor={(t) => t.id}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} />}
      ListHeaderComponent={
        canManage ? (
          <Link href={{ pathname: '/group/[groupId]/tournament-edit/[tournamentId]', params: { groupId, tournamentId: 'new' } }} asChild>
            <PrimaryButton h={48} fontSize={16} fontWeight="600">
              Nuevo torneo relámpago
            </PrimaryButton>
          </Link>
        ) : undefined
      }
      ListEmptyComponent={
        <Text text="center" color="color-10" p="6">
          Todavía no hubo torneos. Un relámpago se juega en una tarde: parejas, cuadro y bonus de ELO para los que llegan a la final.
        </Text>
      }
      renderItem={({ item: t }) => {
        const live = t.status === 'IN_PROGRESS' || t.status === 'DRAFT';
        return (
          <Link href={{ pathname: '/group/[groupId]/tournament/[tournamentId]', params: { groupId, tournamentId: t.id } }} asChild>
            <Pressable role="link" aria-label={`${t.name}, ${STATUS_LABEL[t.status]}`} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Card borderWidth={1} borderColor="border-color" rounded="xl" p="4" gap="1">
                <XStack justify="space-between" items="center" gap="2">
                  <Text fontSize={18} fontWeight="700" shrink={1} numberOfLines={1}>
                    {t.name}
                  </Text>
                  <XStack borderWidth={1} borderColor={live ? c.accent : 'border-color'} rounded="sm" px="1.5">
                    <Text fontSize={12} color={live ? c.accent : 'color-10'}>
                      {STATUS_LABEL[t.status]}
                    </Text>
                  </XStack>
                </XStack>
                <Text fontSize={14} color="color-10">
                  {t.entrantCount} jugadores · {t.matchFormat === 'ONE_SET' ? 'a un set' : 'al mejor de 3'} · {formatDay(t.finishedAt ?? t.createdAt)}
                </Text>
                {t.champions && (
                  <Text fontSize={15} fontWeight="600">
                    🏆 {t.champions.join(' y ')}
                  </Text>
                )}
              </Card>
            </Pressable>
          </Link>
        );
      }}
    />
  );
}
