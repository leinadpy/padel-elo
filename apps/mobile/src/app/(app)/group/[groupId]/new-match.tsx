import type { MatchSummary } from '@padel-elo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';
import { MatchForm } from '@/components/match-form';
import { api } from '@/lib/api';
import { signed } from '@/lib/format';

export default function NewMatchScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const queryClient = useQueryClient();

  return (
    <MatchForm
      groupId={groupId}
      submitLabel="Guardar partido"
      onSubmit={async (body) => {
        const match = await api<MatchSummary>(`/groups/${groupId}/matches`, { method: 'POST', body: JSON.stringify(body) });
        // El partido cambió rankings y listas de este grupo.
        await queryClient.invalidateQueries({ queryKey: ['groups', groupId] });
        const lines = [...match.teamA, ...match.teamB].map((p) => `${p.displayName} ${p.delta === null ? '' : signed(p.delta)}`);
        Alert.alert('Partido cargado', lines.join('\n'));
        router.back();
      }}
    />
  );
}
