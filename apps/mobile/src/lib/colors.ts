import { useColorScheme } from 'react-native';

/**
 * Colores de acento de las maquetas (azul de cancha), como tokens de la paleta Tailwind
 * que trae la config v6 de Tamagui. Ninguno de sus temas incorporados es azul.
 */
export function useAccent() {
  const dark = useColorScheme() === 'dark';
  return dark
    ? {
        accent: 'blue-500', // #3b82f6
        onAccent: 'white',
        bannerBg: 'blue-950', // #172554
        bannerTitle: 'white',
        bannerText: 'slate-300',
        badgeBorder: 'zinc-500',
        up: 'green-400', // #4ade80
        down: 'red-400', // #f87171
        badgeText: 'zinc-300',
      } as const
    : {
        accent: 'blue-600', // #2563eb
        onAccent: 'white',
        bannerBg: 'blue-100', // #dbeafe
        bannerTitle: 'gray-900',
        bannerText: 'gray-700',
        badgeBorder: 'gray-300',
        up: 'green-700', // #15803d
        down: 'red-600', // #dc2626
        badgeText: 'gray-600',
      } as const;
}

/** Para lo que no pasa por Tamagui (la barra de navegación). Mismos azules que arriba. */
export const NAV_TINT = { light: '#2563eb', dark: '#60a5fa' } as const;
