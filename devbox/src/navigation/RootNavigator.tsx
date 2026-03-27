import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { useTheme } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import HomeScreen from '../screens/HomeScreen';
import FileManagerScreen from '../screens/FileManagerScreen';
import CodeEditorScreen from '../screens/CodeEditorScreen';
import DownloaderScreen from '../screens/DownloaderScreen';
import ServerManagerScreen from '../screens/ServerManagerScreen';
import SandboxScreen from '../screens/SandboxScreen';
import BuildScreen from '../screens/BuildScreen';
import TerminalScreen from '../screens/TerminalScreen';

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

function FilesStack() {
  const theme = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
        headerTitleStyle: { fontWeight: 'bold' },
      }}
    >
      <Stack.Screen name="FileManager" component={FileManagerScreen} options={{ title: 'File Manager' }} />
      <Stack.Screen name="CodeEditor" component={CodeEditorScreen} options={{ title: 'Editor' }} />
    </Stack.Navigator>
  );
}

export default function RootNavigator() {
  const theme = useTheme();

  return (
    <NavigationContainer
      theme={{
        dark: true,
        colors: {
          primary: theme.colors.primary,
          background: theme.colors.background,
          card: theme.colors.surface,
          text: theme.colors.onSurface,
          border: theme.colors.outline,
          notification: theme.colors.error,
        },
        fonts: {
          regular: { fontFamily: 'System', fontWeight: 'normal' as const },
          medium: { fontFamily: 'System', fontWeight: '500' as const },
          bold: { fontFamily: 'System', fontWeight: 'bold' as const },
          heavy: { fontFamily: 'System', fontWeight: '900' as const },
        },
      }}
    >
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarStyle: {
            backgroundColor: theme.colors.surface,
            borderTopColor: theme.colors.outline,
            borderTopWidth: 1,
          },
          tabBarActiveTintColor: theme.colors.primary,
          tabBarInactiveTintColor: theme.colors.onSurfaceVariant,
          tabBarLabelStyle: { fontSize: 10 },
          tabBarIcon: ({ color, size }) => {
            const icons: Record<string, string> = {
              Home: 'home',
              Files: 'folder',
              Download: 'download',
              Servers: 'server',
              Sandbox: 'cube',
              Build: 'wrench',
              Terminal: 'console',
            };
            return (
              <MaterialCommunityIcons
                name={(icons[route.name] ?? 'circle') as any}
                size={size}
                color={color}
              />
            );
          },
        })}
      >
        <Tab.Screen name="Home" component={HomeScreen} />
        <Tab.Screen name="Files" component={FilesStack} />
        <Tab.Screen name="Download" component={DownloaderScreen} />
        <Tab.Screen name="Servers" component={ServerManagerScreen} />
        <Tab.Screen name="Sandbox" component={SandboxScreen} />
        <Tab.Screen name="Build" component={BuildScreen} />
        <Tab.Screen name="Terminal" component={TerminalScreen} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
