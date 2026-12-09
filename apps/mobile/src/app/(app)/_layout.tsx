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
      <Stack.Screen name="group/[groupId]" options={{ title: '' }} />
    </Stack>
  );
}
