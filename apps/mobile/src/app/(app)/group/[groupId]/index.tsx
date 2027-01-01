import { can, type GroupSummary, type RankingResponse, type SeasonSummary } from '@padel-elo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView } from 'react-native';
import { Button, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { DemoBanner } from '@/components/demo-banner';
import { MatchesList } from '@/components/matches-list';
import { PlayersPanel } from '@/components/players-panel';
import { TournamentsList } from '@/components/tournaments-list';
import { RankingRow } from '@/components/ranking-row';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';

const VIEWS = ['ranking', 'matches', 'tournaments', 'players'] as const;
type View = (typeof VIEWS)[number];
const LABEL: Record<View, string> = { ranking: 'Ranking', matches: 'Partidos', tournaments: 'Torneos', players: 'Jugadores' };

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
  // Si la temporada elegida se borró, volver a la de por defecto.
  const pickedOk = picked === 'historic' || seasons.data?.some((s) => s.id === picked) ? picked : null;
  const scope = pickedOk ?? (seasons.isSuccess ? (defaultSeason?.id ?? 'historic') : null);
  const seasonId = scope === 'historic' ? null : scope;

  const ranking = useQuery({
    queryKey: ['groups', groupId, 'ranking', seasonId],
    queryFn: () => api<RankingResponse>(`/groups/${groupId}/ranking${seasonId ? `?seasonId=${seasonId}` : ''}`),
    enabled: scope !== null,
  });

  // La en curso primero, después el resto de la más nueva a la más vieja, y el histórico al final.
  const others = (seasons.data ?? []).filter((s) => s.id !== defaultSeason?.id);
  const segments = [
    ...(defaultSeason ? [{ key: defaultSeason.id, label: defaultSeason.name }] : []),
    { key: 'historic', label: 'Histórico' },
    ...others.map((s) => ({ key: s.id, label: s.name })),
  ];
  const canSeasons = !!group && !group.isDemo && can(group.role, 'season.manage');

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
                <Text fontSize={15} fontWeight={selected ? '700' : '500'} color={selected ? c.accent : 'color-10'} numberOfLines={1}>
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
      ) : view === 'tournaments' ? (
        <TournamentsList groupId={groupId} canManage={!!group && !group.isDemo && can(group.role, 'tournament.manage')} />
      ) : view === 'players' ? (
        group ? <PlayersPanel group={group} /> : <Loading />
      ) : (
      <>
      <XStack items="center" pt="4" pb="2" pr="2">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingLeft: 16, paddingRight: 8 }}
      >
        <XStack gap="2" role="tablist">
          {segments.map((s) => {
            const active = scope === s.key;
            const Tab = active ? PrimaryButton : Button;
            return (
              <Tab
                key={s.key}
                h={36}
                px="4"
                minW={120}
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
      </ScrollView>
        {(canSeasons || (seasons.data?.length ?? 0) > 0) && (
          <Link
            href={
              seasons.data?.length
                ? { pathname: '/group/[groupId]/seasons', params: { groupId } }
                : { pathname: '/group/[groupId]/season/[seasonId]', params: { groupId, seasonId: 'new' } }
            }
            asChild
          >
            <Button h={36} px="3" bg="transparent" borderWidth={0}>
              <Text fontSize={15} fontWeight="600" color={c.accent}>
                {seasons.data?.length ? 'Todas ›' : '+ Temporada'}
              </Text>
            </Button>
          </Link>
        )}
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
          renderItem={({ item }) => (
            <Link href={{ pathname: '/group/[groupId]/player/[playerId]', params: { groupId, playerId: item.playerId } }} asChild>
              <Pressable role="link" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <RankingRow row={item} />
              </Pressable>
            </Link>
          )}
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
