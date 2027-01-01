import { can, type GroupSummary, type MemberSummary } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, FlatList, Pressable, RefreshControl } from 'react-native';
import { Button, Text, XStack, YStack } from 'tamagui';
import { errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { ROLE_LABEL } from '@/lib/roles';

/** Quién está en el grupo y con qué rol. Un ADMIN toca a alguien para cambiarle el rol o sacarlo. */
export default function MembersScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const c = useAccent();
  const qc = useQueryClient();
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const group = groups.data?.find((g) => g.id === groupId);
  const members = useQuery({
    queryKey: ['groups', groupId, 'members'],
    queryFn: () => api<MemberSummary[]>(`/groups/${groupId}/members`),
  });
  const canManage = !!group && !group.isDemo && can(group.role, 'member.manage');
  const me = members.data?.find((m) => m.isMe);

  function leave() {
    Alert.alert(
      `¿Salir de ${group?.name ?? 'el grupo'}?`,
      (me?.playerName ? `${me.playerName} y sus partidos quedan en el grupo, pero sin tu cuenta. ` : '') +
        'Para volver vas a necesitar el código.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Salir',
          style: 'destructive',
          onPress: async () => {
            try {
              await api(`/groups/${groupId}/leave`, { method: 'POST' });
              router.dismissTo('/');
              qc.removeQueries({ queryKey: ['groups', groupId] });
              await qc.invalidateQueries({ queryKey: ['groups'], exact: true });
            } catch (e) {
              Alert.alert('No se pudo', errorMessage(e));
            }
          },
        },
      ],
    );
  }

  if (members.isPending) return <Loading />;
  if (members.isError) return <LoadError error={members.error} onRetry={() => void members.refetch()} />;

  return (
    <FlatList
      style={{ flex: 1 }}
      data={members.data}
      keyExtractor={(m) => m.userId}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={members.isRefetching} onRefresh={() => void members.refetch()} />}
      ListFooterComponent={
        me && !me.isOwner && !group?.isDemo ? (
          <Button mt="6" h={48} fontSize={16} variant="outlined" onPress={leave}>
            Salir del grupo
          </Button>
        ) : undefined
      }
      renderItem={({ item: m }) => {
        const editable = canManage && !m.isOwner;
        const row = (
          <XStack items="center" gap="3" py="3" minH={60} borderBottomWidth={1} borderColor="border-color">
            <YStack flex={1} minW={0} gap="0.5">
              <XStack items="center" gap="2">
                <Text fontSize={17} fontWeight="600" numberOfLines={1} shrink={1}>
                  {m.name}
                </Text>
                {m.isMe && (
                  <XStack borderWidth={1} borderColor={c.badgeBorder} rounded="sm" px="1.5">
                    <Text fontSize={12} color={c.badgeText}>
                      Vos
                    </Text>
                  </XStack>
                )}
              </XStack>
              <Text fontSize={14} color="color-10" numberOfLines={1}>
                {m.playerName ? `Juega como ${m.playerName}` : 'Sin jugador vinculado'}
              </Text>
            </YStack>
            <Text fontSize={15} color={m.role === 'PLAYER' ? 'color-10' : c.accent} fontWeight="600">
              {m.isOwner ? 'Dueño' : ROLE_LABEL[m.role]}
              {editable ? '  ›' : ''}
            </Text>
          </XStack>
        );
        if (!editable) return row;
        return (
          <Pressable
            role="button"
            aria-label={`${m.name}, ${ROLE_LABEL[m.role]}. Tocá para cambiar su rol.`}
            onPress={() => router.push({ pathname: '/group/[groupId]/member/[userId]', params: { groupId, userId: m.userId } })}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            {row}
          </Pressable>
        );
      }}
    />
  );
}
