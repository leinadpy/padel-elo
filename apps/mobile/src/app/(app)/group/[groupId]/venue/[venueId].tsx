import { VenueInput, type VenueSummary } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { Button, Spinner, Text, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';

/** Alta (venueId = 'new') o edición de una cancha. */
export default function VenueScreen() {
  const { groupId, venueId } = useLocalSearchParams<{ groupId: string; venueId: string }>();
  const isNew = venueId === 'new';
  const venues = useQuery({
    queryKey: ['groups', groupId, 'venues'],
    queryFn: () => api<VenueSummary[]>(`/groups/${groupId}/venues`),
    enabled: !isNew,
  });
  if (isNew) return <Form groupId={groupId} />;
  if (venues.isPending) return <Loading />;
  if (venues.isError) return <LoadError error={venues.error} onRetry={() => void venues.refetch()} />;
  const venue = venues.data.find((v) => v.id === venueId);
  if (!venue) return <LoadError error={new Error('La cancha ya no existe')} onRetry={() => router.back()} />;
  return <Form groupId={groupId} venue={venue} />;
}

function Form({ groupId, venue }: { groupId: string; venue?: VenueSummary }) {
  const c = useAccent();
  const qc = useQueryClient();
  const [name, setName] = useState(venue?.name ?? '');
  const [address, setAddress] = useState(venue?.address ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      router.back();
      // Los partidos muestran el nombre de la cancha.
      await qc.invalidateQueries({ queryKey: ['groups', groupId] });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  function save() {
    const parsed = VenueInput.safeParse({ name, address });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    void run(() =>
      api(venue ? `/groups/${groupId}/venues/${venue.id}` : `/groups/${groupId}/venues`, {
        method: venue ? 'PATCH' : 'POST',
        body: JSON.stringify(parsed.data),
      }),
    );
  }

  function remove() {
    if (!venue) return;
    Alert.alert(
      `¿Borrar ${venue.name}?`,
      venue.matchCount ? `Sus ${venue.matchCount} partidos quedan, sin cancha. El ELO no cambia.` : 'No tiene partidos.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Borrar', style: 'destructive', onPress: () => void run(() => api(`/groups/${groupId}/venues/${venue.id}`, { method: 'DELETE' })) },
      ],
    );
  }

  return (
    <YStack flex={1} bg="background">
      <Stack.Screen options={{ title: venue ? 'Cancha' : 'Nueva cancha' }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <Field id="name" label="Nombre" placeholder="Club de la esquina" autoCapitalize="words" value={name} onChangeText={setName} />
          <Field id="address" label="Dirección (opcional)" autoCapitalize="words" value={address} onChangeText={setAddress} onSubmitEditing={save} />
          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={save}>
            {venue ? 'Guardar' : 'Crear cancha'}
          </PrimaryButton>
          {venue && (
            <Button h={48} variant="outlined" disabled={busy} onPress={remove}>
              <Text fontSize={16} fontWeight="600" color={c.down}>
                Borrar cancha
              </Text>
            </Button>
          )}
        </YStack>
      </ScrollView>
    </YStack>
  );
}
