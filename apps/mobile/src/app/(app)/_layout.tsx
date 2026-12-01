import { Stack } from 'expo-router';

export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ title: 'Mis grupos' }} />
      <Stack.Screen name="group/[groupId]" options={{ title: '' }} />
    </Stack>
  );
}
