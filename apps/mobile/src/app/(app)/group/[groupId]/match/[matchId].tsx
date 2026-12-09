import type { MatchSummary } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { MatchForm } from '@/components/match-form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';

/** Editar o borrar un partido (admin y colaborador). */
export default function EditMatchScreen() {
  const { groupId, matchId } = useLocalSearchParams<{ groupId: string; matchId: string }>();
  const queryClient = useQueryClient();
  const url = `/groups/${groupId}/matches/${matchId}`;

  const match = useQuery({ queryKey: ['groups', groupId, 'match', matchId], queryFn: () => api<MatchSummary>(url) });

  async function done() {
    router.back();
    // Rankings y listas del grupo cambiaron. Este partido no se re-pide: tras borrarlo daría 404.
    await queryClient.invalidateQueries({ queryKey: ['groups', groupId], predicate: (q) => q.queryKey[2] !== 'match' });
  }

  if (match.isPending) return <Loading />;
  if (match.isError) return <LoadError error={match.error} onRetry={() => void match.refetch()} />;

  return (
    <MatchForm
      // La key reinicia el formulario si llega otra versión del partido.
      key={match.data.id}
      groupId={groupId}
      initial={match.data}
      submitLabel="Guardar cambios"
      onSubmit={async (body) => {
        const updated = await api<MatchSummary>(url, { method: 'PUT', body: JSON.stringify(body) });
        queryClient.setQueryData(['groups', groupId, 'match', matchId], updated);
        await done();
      }}
      onDelete={async () => {
        await api<void>(url, { method: 'DELETE' });
        // El partido ya no existe: sacarlo del caché para que nadie lo vuelva a pedir.
        queryClient.removeQueries({ queryKey: ['groups', groupId, 'match', matchId] });
        await done();
      }}
    />
  );
}
