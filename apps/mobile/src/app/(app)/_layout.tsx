import { Stack } from 'expo-router';
import { useColorScheme } from 'react-native';
import { NAV_TINT } from '@/lib/colors';

export default function AppLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerTintColor: NAV_TINT[scheme], // flecha de volver en azul
        headerTitleStyle: { color: scheme === 'dark' ? '#f3f4f6' : '#111827' }, // el título no
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Mis grupos' }} />
      <Stack.Screen name="group/[groupId]/index" options={{ title: '' }} />
      <Stack.Screen name="group/[groupId]/members" options={{ title: 'Miembros' }} />
      <Stack.Screen name="group/[groupId]/member/[userId]" options={{ title: 'Miembro', presentation: 'modal' }} />
      <Stack.Screen name="group/[groupId]/settings" options={{ title: 'Ajustes del grupo' }} />
      <Stack.Screen name="group/[groupId]/player/[playerId]" options={{ title: 'Jugador' }} />
      <Stack.Screen name="group/[groupId]/player-edit/[playerId]" options={{ title: 'Editar jugador', presentation: 'modal' }} />
      <Stack.Screen name="group/[groupId]/venues" options={{ title: 'Canchas' }} />
      <Stack.Screen name="group/[groupId]/venue/[venueId]" options={{ title: 'Cancha', presentation: 'modal' }} />
      <Stack.Screen name="group/[groupId]/invite-player/[playerId]" options={{ title: 'Invitar', presentation: 'modal' }} />
      <Stack.Screen name="group/[groupId]/seasons" options={{ title: 'Temporadas' }} />
      <Stack.Screen name="group/[groupId]/season/[seasonId]" options={{ title: 'Temporada', presentation: 'modal' }} />
      <Stack.Screen name="group/[groupId]/tournament/[tournamentId]" options={{ title: 'Torneo' }} />
      <Stack.Screen name="group/[groupId]/tournament-edit/[tournamentId]" options={{ title: 'Torneo', presentation: 'modal' }} />
      <Stack.Screen name="group/[groupId]/tournament-result/[slotId]" options={{ title: 'Resultado', presentation: 'modal' }} />
      <Stack.Screen name="group/[groupId]/new-match" options={{ title: 'Cargar partido', presentation: 'modal' }} />
      <Stack.Screen name="group/[groupId]/match/[matchId]" options={{ title: 'Editar partido', presentation: 'modal' }} />
      <Stack.Screen name="new-group" options={{ title: 'Nuevo grupo', presentation: 'modal' }} />
      <Stack.Screen name="join" options={{ title: 'Unirme a un grupo', presentation: 'modal' }} />
      <Stack.Screen name="invite/[token]" options={{ title: 'Invitación', presentation: 'modal' }} />
    </Stack>
  );
}
