import {
  addDays,
  SeasonInput,
  suggestSeasonName,
  type EloConfig,
  type SeasonResetMode,
  type SeasonSummary,
} from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { Button, Spinner, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { DateField } from '@/components/date-field';
import { EloFields, eloIssue, fromEloDraft, sameElo, toEloDraft, type EloDraft } from '@/components/elo-fields';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { today } from '@/lib/format';
import { RESET_HINT, RESET_LABEL } from '@/lib/seasons';

const MODES: SeasonResetMode[] = ['FULL', 'SOFT'];
/** Dos meses desde el día después de la última temporada, o desde hoy si ya terminó. */
function nextRange(seasons: SeasonSummary[]) {
  const last = seasons[0]?.endDay;
  const start = last && addDays(last, 1) > today() ? addDays(last, 1) : today();
  const [y, m, d] = start.split('-').map(Number);
  const end = addDays(new Date(Date.UTC(y, m + 1, d)).toISOString().slice(0, 10), -1);
  return { start, end };
}

/** Crear (seasonId = "new") o editar una temporada. Solo ADMIN. */
export default function SeasonScreen() {
  const { groupId, seasonId } = useLocalSearchParams<{ groupId: string; seasonId: string }>();
  const isNew = seasonId === 'new';
  const qc = useQueryClient();
  const seasons = useQuery({
    queryKey: ['groups', groupId, 'seasons'],
    queryFn: () => api<SeasonSummary[]>(`/groups/${groupId}/seasons`),
  });
  const groupConfig = useQuery({
    queryKey: ['groups', groupId, 'elo-config'],
    queryFn: () => api<EloConfig>(`/groups/${groupId}/elo-config`),
  });
  const season = seasons.data?.find((s) => s.id === seasonId);
  const ready = seasons.isSuccess && groupConfig.isSuccess && (isNew || !!season);

  if (seasons.isError || groupConfig.isError) {
    const failed = seasons.isError ? seasons : groupConfig;
    return <LoadError error={failed.error} onRetry={() => void failed.refetch()} />;
  }
  if (!ready) return <Loading />;
  return (
    <SeasonForm
      groupId={groupId}
      season={season ?? null}
      range={nextRange(seasons.data)}
      groupConfig={groupConfig.data}
      onDone={async () => {
        router.back();
        // Temporadas, rankings y partidos (cambia a qué temporada pertenecen).
        await qc.invalidateQueries({ queryKey: ['groups', groupId] });
      }}
    />
  );
}

function SeasonForm({
  groupId,
  season,
  range,
  groupConfig,
  onDone,
}: {
  groupId: string;
  season: SeasonSummary | null;
  range: { start: string; end: string };
  groupConfig: EloConfig;
  onDone: () => Promise<void>;
}) {
  const c = useAccent();
  const [startDay, setStartDay] = useState(season?.startDay ?? range.start);
  const [endDay, setEndDay] = useState(season?.endDay ?? range.end);
  // null = todavía no lo escribió a mano: el nombre sigue a las fechas.
  const [typedName, setTypedName] = useState<string | null>(season?.name ?? null);
  const name = typedName ?? suggestSeasonName(startDay, endDay);
  const [mode, setMode] = useState<SeasonResetMode>(season?.resetMode ?? 'FULL');
  const [draft, setDraft] = useState<EloDraft>(toEloDraft(season?.eloConfig ?? groupConfig));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sameAsGroup = sameElo(draft, groupConfig);

  async function save() {
    setError(null);
    const parsed = SeasonInput.safeParse({ name, startDay, endDay, resetMode: mode, eloConfig: fromEloDraft(draft) });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(eloIssue(issue.path) ?? issue.message);
    }
    setBusy(true);
    try {
      await api(season ? `/groups/${groupId}/seasons/${season.id}` : `/groups/${groupId}/seasons`, {
        method: season ? 'PATCH' : 'POST',
        body: JSON.stringify(parsed.data),
      });
      await onDone();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  function remove() {
    if (!season) return;
    Alert.alert(
      `¿Borrar ${season.name}?`,
      season.matchCount
        ? `Sus ${season.matchCount === 1 ? 'partido sigue' : `${season.matchCount} partidos siguen`} contando para el histórico.`
        : 'No tiene partidos.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: async () => {
            setError(null);
            setBusy(true);
            try {
              await api(`/groups/${groupId}/seasons/${season.id}`, { method: 'DELETE' });
              await onDone();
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
      <Stack.Screen options={{ title: season ? 'Editar temporada' : 'Nueva temporada' }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <DateField label="Empieza" value={startDay} onChange={setStartDay} disabled={busy} />
          <DateField label="Termina (incluido)" value={endDay} onChange={setEndDay} disabled={busy} />
          <Field
            id="name"
            label="Nombre"
            autoCapitalize="sentences"
            value={name}
            onChangeText={setTypedName}
          />

          <YStack gap="2" role="radiogroup" aria-label="Cómo arranca">
            <Text fontSize={14} fontWeight="500">
              Cómo arranca
            </Text>
            {MODES.map((m) => {
              const selected = mode === m;
              return (
                <Pressable key={m} role="radio" aria-checked={selected} onPress={() => setMode(m)} disabled={busy}>
                  <XStack items="center" gap="3" p="3" minH={60} rounded="xl" borderWidth={2} borderColor={selected ? c.accent : 'border-color'}>
                    <YStack w={22} h={22} rounded={11} borderWidth={2} borderColor={selected ? c.accent : 'color-8'} items="center" justify="center">
                      {selected && <YStack w={10} h={10} rounded={5} bg={c.accent} />}
                    </YStack>
                    <YStack flex={1} gap="0.5">
                      <Text fontSize={16} fontWeight="600">
                        {RESET_LABEL[m]}
                      </Text>
                      <Text fontSize={14} color="color-10">
                        {RESET_HINT[m]}
                      </Text>
                    </YStack>
                  </XStack>
                </Pressable>
              );
            })}
          </YStack>

          <YStack gap="1" pt="2">
            <Text fontSize={18} fontWeight="700">
              Puntos ELO
            </Text>
            <Text fontSize={14} color="color-10">
              {sameAsGroup
                ? 'Son los valores del grupo. Cambialos si querés que esta temporada sume distinto.'
                : 'Esta temporada usa valores propios. El histórico no cambia.'}
            </Text>
          </YStack>
          <EloFields draft={draft} onChange={setDraft} showSoft={mode === 'SOFT'} reset={{ label: 'Usar los del grupo', to: groupConfig }} />

          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={save}>
            {season ? 'Guardar' : 'Crear temporada'}
          </PrimaryButton>
          {season && (
            <Button h={48} variant="outlined" disabled={busy} onPress={remove}>
              <Text fontSize={16} fontWeight="600" color={c.down}>
                Borrar temporada
              </Text>
            </Button>
          )}
        </YStack>
      </ScrollView>
    </YStack>
  );
}
