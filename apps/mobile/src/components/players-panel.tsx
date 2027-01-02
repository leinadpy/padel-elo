import { can, type ClaimSummary, type GroupSummary, type PlayerSummary } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, Share } from 'react-native';
import { Button, Card, Spinner, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';

/**
 * Pestaña Jugadores: quién tiene cuenta, el código del grupo, los pedidos "Soy yo"
 * y las invitaciones para que alguien ocupe un jugador sin cuenta (ROLES.md §3).
 */
export function PlayersPanel({ group }: { group: GroupSummary }) {
  const c = useAccent();
  const qc = useQueryClient();
  const groupId = group.id;
  const isAdmin = !group.isDemo && can(group.role, 'player.invite');
  const canEditPlayers = !group.isDemo && can(group.role, 'player.edit');
  const [busy, setBusy] = useState<string | null>(null);

  const players = useQuery({
    queryKey: ['groups', groupId, 'players'],
    queryFn: () => api<PlayerSummary[]>(`/groups/${groupId}/players`),
  });
  const inactive = useQuery({
    queryKey: ['groups', groupId, 'players', 'inactive'],
    queryFn: () => api<PlayerSummary[]>(`/groups/${groupId}/inactive-players`),
    enabled: canEditPlayers,
  });
  const claims = useQuery({
    queryKey: ['groups', groupId, 'claims'],
    queryFn: () => api<ClaimSummary[]>(`/groups/${groupId}/claims`),
    enabled: !group.isDemo,
  });
  const myClaim = claims.data?.find((cl) => cl.mine);
  const othersClaims = isAdmin ? (claims.data ?? []).filter((cl) => !cl.mine) : [];
  const canClaim = !group.isDemo && !group.myPlayerId && !myClaim;

  /** Corre una acción, muestra el error si falla y refresca todo lo del grupo. */
  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      Alert.alert('No se pudo', errorMessage(e));
    } finally {
      setBusy(null);
      // ['groups'] trae myPlayerId y pendingClaims; el resto, jugadores, pedidos y el "Vos" del ranking.
      await qc.invalidateQueries({ queryKey: ['groups'] });
    }
  }

  const post = (path: string, body?: object) =>
    api(`/groups/${groupId}${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined });

  function shareCode() {
    void Share.share({
      message: `Sumate a «${group.name}» en Padel ELO: en la app tocá «Unirme a un grupo» y poné el código ${group.inviteCode}`,
    });
  }

  function rotateCode() {
    Alert.alert('¿Cambiar el código?', 'El código actual deja de servir. Quienes ya están en el grupo no se ven afectados.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cambiar', style: 'destructive', onPress: () => void run('code', () => post('/invite-code')) },
    ]);
  }

  function invite(p: PlayerSummary) {
    router.push({ pathname: '/group/[groupId]/invite-player/[playerId]', params: { groupId, playerId: p.id } });
  }

  function claim(p: PlayerSummary) {
    Alert.alert(`¿Sos ${p.displayName}?`, 'Un admin del grupo lo tiene que aprobar. Después vas a ver su ELO e historial como tuyos.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sí, soy yo', onPress: () => void run(`claim:${p.id}`, () => post('/claims', { playerId: p.id })) },
    ]);
  }

  if (players.isPending) return <Loading />;
  if (players.isError) return <LoadError error={players.error} onRetry={() => void players.refetch()} />;

  const header = (
    <YStack gap="3" pt="4" pb="2">
      <Link href={{ pathname: '/group/[groupId]/members', params: { groupId } }} asChild>
        <Pressable role="link" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <XStack items="center" justify="space-between" minH={52} px="4" rounded="xl" borderWidth={1} borderColor="border-color">
            <Text fontSize={16} fontWeight="600">
              Miembros del grupo
            </Text>
            <Text fontSize={16} color="color-10">
              {group.memberCount}  ›
            </Text>
          </XStack>
        </Pressable>
      </Link>
      {isAdmin && (
        <Link href={{ pathname: '/group/[groupId]/settings', params: { groupId } }} asChild>
          <Pressable role="link" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <XStack items="center" justify="space-between" minH={52} px="4" rounded="xl" borderWidth={1} borderColor="border-color">
              <Text fontSize={16} fontWeight="600">
                Ajustes del grupo
              </Text>
              <Text fontSize={16} color="color-10">
                ›
              </Text>
            </XStack>
          </Pressable>
        </Link>
      )}
      <Link href={{ pathname: '/group/[groupId]/venues', params: { groupId } }} asChild>
        <Pressable role="link" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <XStack items="center" justify="space-between" minH={52} px="4" rounded="xl" borderWidth={1} borderColor="border-color">
            <Text fontSize={16} fontWeight="600">
              Canchas
            </Text>
            <Text fontSize={16} color="color-10">
              ›
            </Text>
          </XStack>
        </Pressable>
      </Link>
      {isAdmin && group.inviteCode && (
        <Card borderWidth={1} borderColor="border-color" rounded="xl" p="4" gap="2">
          <Text fontSize={14} color="color-10">
            Código para sumarse al grupo
          </Text>
          <Text fontSize={26} fontWeight="800" letterSpacing={3} fontVariant={['tabular-nums']}>
            {group.inviteCode}
          </Text>
          <XStack gap="2">
            <PrimaryButton flex={1} h={40} fontSize={15} fontWeight="600" onPress={shareCode}>
              Compartir
            </PrimaryButton>
            <Button flex={1} h={40} fontSize={15} variant="outlined" disabled={busy === 'code'} onPress={rotateCode}>
              Cambiar código
            </Button>
          </XStack>
        </Card>
      )}

      {othersClaims.length > 0 && (
        <YStack gap="2">
          <Text fontSize={16} fontWeight="700">
            Pedidos para vincularse
          </Text>
          {othersClaims.map((cl) => (
            <Card key={cl.id} borderWidth={1} borderColor={c.accent} rounded="xl" p="3" gap="2">
              <Text fontSize={16}>
                <Text fontWeight="700">{cl.userName}</Text> dice ser <Text fontWeight="700">{cl.playerName}</Text>
              </Text>
              <XStack gap="2">
                <PrimaryButton
                  flex={1}
                  h={40}
                  fontSize={15}
                  fontWeight="600"
                  disabled={busy !== null}
                  onPress={() => void run(`decide:${cl.id}`, () => post(`/claims/${cl.id}/approve`))}
                >
                  Aprobar
                </PrimaryButton>
                <Button
                  flex={1}
                  h={40}
                  fontSize={15}
                  variant="outlined"
                  disabled={busy !== null}
                  onPress={() => void run(`decide:${cl.id}`, () => post(`/claims/${cl.id}/reject`))}
                >
                  Rechazar
                </Button>
              </XStack>
            </Card>
          ))}
        </YStack>
      )}

      {myClaim && (
        <Card bg={c.bannerBg} rounded="xl" p="3" gap="2">
          <Text fontSize={16} color={c.bannerTitle}>
            Pediste ser <Text fontWeight="700">{myClaim.playerName}</Text>. Falta que un admin lo apruebe.
          </Text>
          <Button
            self="flex-start"
            h={36}
            fontSize={15}
            variant="outlined"
            disabled={busy !== null}
            onPress={() => void run('cancel', () => api(`/groups/${groupId}/claims/${myClaim.id}`, { method: 'DELETE' }))}
          >
            Cancelar pedido
          </Button>
        </Card>
      )}

      {canClaim && (
        <Text fontSize={15} color="color-11">
          ¿Ya jugabas en este grupo? Tocá «Soy yo» en tu nombre para quedarte con tu ELO.
        </Text>
      )}
    </YStack>
  );

  return (
    <FlatList
      data={players.data}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={header}
      ListFooterComponent={canEditPlayers && inactive.data?.length ? (
        <YStack gap="2" pt="5">
          <Text fontSize={13} fontWeight="700" color="color-10">
            DADOS DE BAJA
          </Text>
          {inactive.data.map((p) => (
            <Link key={p.id} href={{ pathname: '/group/[groupId]/player-edit/[playerId]', params: { groupId, playerId: p.id } }} asChild>
              <Pressable role="link" aria-label={`${p.displayName}, dado de baja. Tocá para reactivarlo.`}>
                <XStack h={48} items="center" justify="space-between">
                  <Text fontSize={16} color="color-10">{p.displayName}</Text>
                  <Text fontSize={15} color={c.accent} fontWeight="600">Reactivar ›</Text>
                </XStack>
              </Pressable>
            </Link>
          ))}
        </YStack>
      ) : undefined}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={players.isRefetching || claims.isRefetching}
          onRefresh={() => void Promise.all([players.refetch(), claims.refetch()])}
        />
      }
      renderItem={({ item: p }) => {
        const mine = p.id === group.myPlayerId;
        const pending = busy === `invite:${p.id}` || busy === `claim:${p.id}`;
        return (
          <XStack items="center" gap="3" py="3" minH={56} borderBottomWidth={1} borderColor="border-color">
            {/* El flex va en un contenedor propio: Link asChild pisa el style del Pressable. */}
            <YStack flex={1} minW={0}>
            <Link href={{ pathname: '/group/[groupId]/player/[playerId]', params: { groupId, playerId: p.id } }} asChild>
            <Pressable role="link" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <YStack flex={1} minW={0} gap="0.5">
              <XStack items="center" gap="2">
                <Text fontSize={17} fontWeight="600" numberOfLines={1} shrink={1}>
                  {p.displayName}
                </Text>
                {mine && (
                  <XStack borderWidth={1} borderColor={c.badgeBorder} rounded="sm" px="1.5">
                    <Text fontSize={12} color={c.badgeText}>
                      Vos
                    </Text>
                  </XStack>
                )}
              </XStack>
              <Text fontSize={14} color="color-10">
                {p.hasAccount ? 'Usa la app' : p.invitePending ? 'Sin cuenta · invitación enviada' : 'Sin cuenta'}
              </Text>
            </YStack>
            </Pressable>
            </Link>
            </YStack>
            {pending ? (
              <Spinner />
            ) : isAdmin && !p.hasAccount ? (
              <Button h={36} fontSize={15} variant="outlined" disabled={busy !== null} onPress={() => invite(p)}>
                {p.invitePending ? 'Reenviar' : 'Invitar'}
              </Button>
            ) : canClaim && !p.hasAccount ? (
              <Button h={36} fontSize={15} variant="outlined" disabled={busy !== null} onPress={() => claim(p)}>
                Soy yo
              </Button>
            ) : null}
          </XStack>
        );
      }}
    />
  );
}
