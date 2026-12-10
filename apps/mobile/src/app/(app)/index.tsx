import type { GroupRole, GroupSummary } from '@padel-elo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, Stack } from 'expo-router';
import { FlatList, Pressable, RefreshControl } from 'react-native';
import { Button, Card, Text, XStack, YStack } from 'tamagui';
import { DemoBanner } from '@/components/demo-banner';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAccent } from '@/lib/colors';

const ROLE_LABEL: Record<GroupRole, string> = { ADMIN: 'Admin', COLLABORATOR: 'Colaborador', PLAYER: 'Jugador' };

/** Pantalla 2 de la maqueta: mis grupos. */
export default function GroupsScreen() {
  const { logout } = useAuth();
  const c = useAccent();
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const inDemo = groups.data?.length === 1 && groups.data[0].isDemo;

  return (
    <YStack flex={1} bg="background">
      <Stack.Screen
        options={{
          headerRight: () => (
            <Button bg="transparent" borderWidth={0} h={44} fontSize={16} fontWeight="600" onPress={logout}>
              {inDemo ? 'Salir de la demo' : 'Salir'}
            </Button>
          ),
        }}
      />
      {inDemo && <DemoBanner />}
      {groups.isPending ? (
        <Loading />
      ) : groups.isError ? (
        <LoadError error={groups.error} onRetry={() => void groups.refetch()} />
      ) : (
        <FlatList
          data={groups.data}
          keyExtractor={(g) => g.id}
          contentContainerStyle={{ padding: 16, gap: 12 }}
          refreshControl={<RefreshControl refreshing={groups.isRefetching} onRefresh={() => void groups.refetch()} />}
          ListEmptyComponent={
            <Text text="center" color="color-10" p="6">
              Todavía no estás en ningún grupo. Unite con el código que te pase un admin, o creá uno.
            </Text>
          }
          ListFooterComponent={
            inDemo ? undefined : (
              <XStack gap="3">
                <Link href="/join" asChild>
                  <Button flex={1} h={48} fontSize={16} fontWeight="600" variant="outlined">
                    Unirme a un grupo
                  </Button>
                </Link>
                <Link href="/new-group" asChild>
                  <Button flex={1} h={48} fontSize={16} fontWeight="600" variant="outlined">
                    Crear grupo
                  </Button>
                </Link>
              </XStack>
            )
          }
          renderItem={({ item: g }) => (
            <Link href={{ pathname: '/group/[groupId]', params: { groupId: g.id, name: g.name } }} asChild>
              <Pressable role="link" aria-label={g.name} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Card borderWidth={1} borderColor="border-color" rounded="xl" p="4" gap="1">
                <XStack justify="space-between" items="center" gap="2">
                  <Text fontSize={18} fontWeight="700" shrink={1}>
                    {g.name}
                  </Text>
                  <Text fontSize={14} color="color-10">
                    {ROLE_LABEL[g.role]}
                  </Text>
                </XStack>
                {g.description ? (
                  <Text fontSize={16} color="color-11">
                    {g.description}
                  </Text>
                ) : null}
                <Text fontSize={14} color="color-10">
                  {g.memberCount} {g.memberCount === 1 ? 'miembro' : 'miembros'}
                </Text>
                {g.pendingClaims > 0 && (
                  <Text fontSize={14} fontWeight="600" color={c.accent}>
                    {g.pendingClaims === 1 ? '1 pedido para aprobar' : `${g.pendingClaims} pedidos para aprobar`}
                  </Text>
                )}
              </Card>
              </Pressable>
            </Link>
          )}
        />
      )}
    </YStack>
  );
}
