import React from 'react';
import { ScrollView, View, StyleSheet } from 'react-native';
import { Text, Card, useTheme } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import { useFileStore } from '../store/fileStore';
import { useServerStore } from '../store/serverStore';
import { useSandboxStore } from '../store/sandboxStore';
import { useBuildStore } from '../store/buildStore';
import { useTerminalStore } from '../store/terminalStore';
import { spacing } from '../theme';

interface QuickAction {
  icon: string;
  label: string;
  tab: string;
  color: string;
}

const ACTIONS: QuickAction[] = [
  { icon: '📁', label: 'Files', tab: 'Files', color: '#58a6ff' },
  { icon: '⬇️', label: 'Download', tab: 'Download', color: '#3fb950' },
  { icon: '🖥️', label: 'Servers', tab: 'Servers', color: '#f0883e' },
  { icon: '📦', label: 'Sandbox', tab: 'Sandbox', color: '#bc8cff' },
  { icon: '🔨', label: 'Build', tab: 'Build', color: '#ffa657' },
  { icon: '💻', label: 'Terminal', tab: 'Terminal', color: '#79c0ff' },
];

export default function HomeScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const { entries } = useFileStore();
  const { servers } = useServerStore();
  const { sandboxes } = useSandboxStore();
  const { pipelines } = useBuildStore();
  const { logs } = useTerminalStore();

  const runningServers = servers.filter((s) => s.running).length;
  const recentLog = logs[logs.length - 1];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <Text variant="headlineMedium" style={[styles.title, { color: theme.colors.primary }]}>
          DevBox
        </Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          Developer Toolkit
        </Text>
      </View>

      {/* Stats row */}
      <View style={styles.statsRow}>
        {[
          { label: 'Files', value: entries.length },
          { label: 'Servers', value: `${runningServers}/${servers.length}` },
          { label: 'Sandboxes', value: sandboxes.length },
          { label: 'Pipelines', value: pipelines.length },
        ].map((stat) => (
          <Card
            key={stat.label}
            style={[styles.statCard, { backgroundColor: theme.colors.surfaceVariant }]}
          >
            <Card.Content style={styles.statContent}>
              <Text variant="headlineSmall" style={{ color: theme.colors.primary }}>
                {stat.value}
              </Text>
              <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {stat.label}
              </Text>
            </Card.Content>
          </Card>
        ))}
      </View>

      {/* Quick actions */}
      <Text variant="titleMedium" style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>
        Quick Access
      </Text>
      <View style={styles.actionsGrid}>
        {ACTIONS.map((action) => (
          <Card
            key={action.tab}
            style={[styles.actionCard, { backgroundColor: theme.colors.surface }]}
            onPress={() => navigation.navigate(action.tab)}
          >
            <Card.Content style={styles.actionContent}>
              <Text style={styles.actionIcon}>{action.icon}</Text>
              <Text variant="labelMedium" style={{ color: action.color }}>
                {action.label}
              </Text>
            </Card.Content>
          </Card>
        ))}
      </View>

      {/* Last log */}
      {recentLog && (
        <>
          <Text variant="titleMedium" style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>
            Last Activity
          </Text>
          <Card style={{ backgroundColor: theme.colors.surface }}>
            <Card.Content>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, fontFamily: 'Courier New' }}>
                {recentLog.message}
              </Text>
              <Text variant="labelSmall" style={{ color: theme.colors.outline, marginTop: 4 }}>
                {recentLog.timestamp.toLocaleTimeString()}
              </Text>
            </Card.Content>
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.md },
  header: { marginBottom: spacing.lg, alignItems: 'center' },
  title: { fontWeight: 'bold' },
  statsRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg },
  statCard: { flex: 1 },
  statContent: { alignItems: 'center', paddingHorizontal: 4 },
  sectionTitle: { marginBottom: spacing.sm, fontWeight: '600' },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  actionCard: { width: '30%' },
  actionContent: { alignItems: 'center', paddingVertical: spacing.sm },
  actionIcon: { fontSize: 28, marginBottom: 4 },
});
