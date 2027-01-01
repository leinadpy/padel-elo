import {
  COMMON_TIMEZONES,
  DEFAULT_ELO_CONFIG,
  UpdateGroupEloInput,
  UpdateGroupInput,
  type EloConfig,
  type GroupSummary,
  type SeasonSummary,
} from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { Button, Spinner, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { EloFields, eloIssue, fromEloDraft, sameElo, toEloDraft, type EloDraft } from '@/components/elo-fields';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';

/** Nombre, zona horaria y ELO del histórico (ADMIN). El dueño además puede borrar el grupo. */
export default function GroupSettingsScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const group = groups.data?.find((g) => g.id === groupId);
  const elo = useQuery({
    queryKey: ['groups', groupId, 'elo-config'],
    queryFn: () => api<EloConfig>(`/groups/${groupId}/elo-config`),
  });
  const seasons = useQuery({
    queryKey: ['groups', groupId, 'seasons'],
    queryFn: () => api<SeasonSummary[]>(`/groups/${groupId}/seasons`),
  });
  const failed = [groups, elo, seasons].find((q) => q.isError);
  if (failed) return <LoadError error={failed.error} onRetry={() => void failed.refetch()} />;
  if (!group || !elo.data || !seasons.data) return <Loading />;
  return <SettingsForm group={group} elo={elo.data} seasons={seasons.data} />;
}

function SettingsForm({ group, elo, seasons }: { group: GroupSummary; elo: EloConfig; seasons: SeasonSummary[] }) {
  const c = useAccent();
  const qc = useQueryClient();
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description ?? '');
  const [timezone, setTimezone] = useState(group.timezone);
  const [showZones, setShowZones] = useState(false);
  const [draft, setDraft] = useState<EloDraft>(toEloDraft(elo));
  // Temporadas que hoy usan exactamente los valores del grupo: las que arrastra el cambio.
  const following = seasons.filter((s) => JSON.stringify(s.eloConfig) === JSON.stringify(elo)).length;
  const [applyToSeasons, setApplyToSeasons] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const zones = COMMON_TIMEZONES.some((z) => z.id === group.timezone)
    ? COMMON_TIMEZONES
    : [{ id: group.timezone, label: group.timezone }, ...COMMON_TIMEZONES];
  const zoneLabel = zones.find((z) => z.id === timezone)?.label ?? timezone;

  async function save() {
    setError(null);
    const info = UpdateGroupInput.safeParse({ name, description: description.trim() || null, timezone });
    if (!info.success) return setError(info.error.issues[0].message);
    const cfg = UpdateGroupEloInput.safeParse({ eloConfig: fromEloDraft(draft), applyToSeasons: applyToSeasons && following > 0 });
    if (!cfg.success) return setError(eloIssue(cfg.error.issues[0].path) ?? cfg.error.issues[0].message);
    const infoChanged = name.trim() !== group.name || (description.trim() || null) !== group.description || timezone !== group.timezone;
    const eloChanged = !sameElo(draft, elo);
    if (!infoChanged && !eloChanged) return router.back();
    setBusy(true);
    try {
      if (infoChanged) await api(`/groups/${group.id}`, { method: 'PATCH', body: JSON.stringify(info.data) });
      if (eloChanged) await api(`/groups/${group.id}/elo-config`, { method: 'PUT', body: JSON.stringify(cfg.data) });
      router.back();
      await qc.invalidateQueries({ queryKey: ['groups'] });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  function remove() {
    Alert.alert(
      `¿Borrar ${group.name}?`,
      'Se borran para siempre sus jugadores, partidos, temporadas y rankings. No se puede deshacer.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar para siempre',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await api(`/groups/${group.id}`, { method: 'DELETE' });
              router.dismissTo('/');
              qc.removeQueries({ queryKey: ['groups', group.id] });
              await qc.invalidateQueries({ queryKey: ['groups'], exact: true });
            } catch (e) {
              setError(errorMessage(e));
              setBusy(false);
            }
          },
        },
      ],
    );
  }

  return (
    <YStack flex={1} bg="background">
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <Field id="name" label="Nombre" autoCapitalize="sentences" value={name} onChangeText={setName} />
          <Field id="description" label="Descripción (opcional)" autoCapitalize="sentences" value={description} onChangeText={setDescription} />

          <YStack gap="1">
            <Text fontSize={14} fontWeight="500">
              Zona horaria
            </Text>
            <Pressable role="button" aria-expanded={showZones} onPress={() => setShowZones((x) => !x)} disabled={busy}>
              <XStack h={44} px="3" items="center" justify="space-between" rounded="md" borderWidth={1} borderColor="border-color">
                <Text fontSize={16}>{zoneLabel}</Text>
                <Text fontSize={16} color="color-10">
                  {showZones ? '▴' : '▾'}
                </Text>
              </XStack>
            </Pressable>
            <Text fontSize={13} color="color-10">
              Define en qué día cae cada partido y a qué hora arranca una temporada. Si la cambiás, las temporadas mantienen sus días.
            </Text>
          </YStack>
          {showZones && (
            <YStack role="radiogroup" aria-label="Zona horaria" rounded="xl" borderWidth={1} borderColor="border-color" overflow="hidden">
              {zones.map((z, i) => {
                const selected = z.id === timezone;
                return (
                  <Pressable
                    key={z.id}
                    role="radio"
                    aria-checked={selected}
                    onPress={() => {
                      setTimezone(z.id);
                      setShowZones(false);
                    }}
                  >
                    <XStack h={48} px="4" items="center" justify="space-between" borderTopWidth={i ? 1 : 0} borderColor="border-color">
                      <Text fontSize={16} fontWeight={selected ? '700' : '400'} color={selected ? c.accent : undefined}>
                        {z.label}
                      </Text>
                      {selected && (
                        <Text fontSize={16} color={c.accent}>
                          ✓
                        </Text>
                      )}
                    </XStack>
                  </Pressable>
                );
              })}
            </YStack>
          )}

          <YStack gap="1" pt="2">
            <Text fontSize={18} fontWeight="700">
              ELO del histórico
            </Text>
            <Text fontSize={14} color="color-10">
              Rigen el ranking histórico y son la sugerencia para las temporadas nuevas. Cambiarlos recalcula todo.
            </Text>
          </YStack>
          <EloFields draft={draft} onChange={setDraft} showSoft reset={{ label: 'Valores recomendados', to: DEFAULT_ELO_CONFIG }} />
          {following > 0 && !sameElo(draft, elo) && (
            <Pressable role="checkbox" aria-checked={applyToSeasons} onPress={() => setApplyToSeasons((x) => !x)}>
              <XStack items="center" gap="3" minH={48}>
                <YStack
                  w={24}
                  h={24}
                  rounded="sm"
                  borderWidth={2}
                  borderColor={applyToSeasons ? c.accent : 'color-8'}
                  bg={applyToSeasons ? c.accent : 'transparent'}
                  items="center"
                  justify="center"
                >
                  {applyToSeasons && (
                    <Text fontSize={14} color={c.onAccent} fontWeight="700">
                      ✓
                    </Text>
                  )}
                </YStack>
                <Text fontSize={15} flex={1}>
                  Aplicar también a {following === 1 ? 'la temporada que usa' : `las ${following} temporadas que usan`} los valores del grupo
                </Text>
              </XStack>
            </Pressable>
          )}

          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={save}>
            Guardar
          </PrimaryButton>
          {group.isOwner && (
            <Button h={48} mt="4" variant="outlined" disabled={busy} onPress={remove}>
              <Text fontSize={16} fontWeight="600" color={c.down}>
                Borrar grupo
              </Text>
            </Button>
          )}
        </YStack>
      </ScrollView>
    </YStack>
  );
}
