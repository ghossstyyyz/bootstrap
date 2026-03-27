import { MD3DarkTheme } from 'react-native-paper';

export const theme = {
  ...MD3DarkTheme,
  colors: {
    ...MD3DarkTheme.colors,
    primary: '#58a6ff',
    primaryContainer: '#0d2a4a',
    secondary: '#3fb950',
    secondaryContainer: '#0a2d14',
    background: '#0d1117',
    surface: '#161b22',
    surfaceVariant: '#21262d',
    error: '#f85149',
    errorContainer: '#3d1a1a',
    onBackground: '#e6edf3',
    onSurface: '#e6edf3',
    onSurfaceVariant: '#8b949e',
    outline: '#30363d',
    outlineVariant: '#21262d',
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const typography = {
  mono: 'Courier New',
};
