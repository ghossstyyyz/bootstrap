import React, { useState } from 'react';
import { View, FlatList, StyleSheet, ScrollView } from 'react-native';
import {
  Text, FAB, Portal, Dialog, TextInput, Button,
  Card, Chip, useTheme, Divider, ProgressBar, IconButton,
} from 'react-native-paper';
import { useBuildStore, BuildPipeline, BuildStatus } from '../store/buildStore';
import { useTerminalStore } from '../store/terminalStore';
import { spacing } from '../theme';

const STATUS_COLORS: Record<BuildStatus, string> = {
  idle: '#8b949e',
  running: '#58a6ff',
  success: '#3fb950',
  failed: '#f85149',
};

const TEMPLATES = [
  {
    name: 'Node.js Build',
    steps: [
      { name: 'Install deps', command: 'npm install' },
      { name: 'Lint', command: 'npm run lint' },
      { name: 'Test', command: 'npm test' },
      { name: 'Build', command: 'npm run build' },
    ],
  },
  {
    name: 'Python App',
    steps: [
      { name: 'Install deps', command: 'pip install -r requirements.txt' },
      { name: 'Test', command: 'python -m pytest' },
      { name: 'Package', command: 'python setup.py sdist' },
    ],
  },
  {
    name: 'Shell Script',
    steps: [
      { name: 'Make executable', command: 'chmod +x build.sh' },
      { name: 'Run build', command: './build.sh' },
    ],
  },
];

export default function BuildScreen() {
  const theme = useTheme();
  const { pipelines, createPipeline, deletePipeline, runPipeline, setActivePipeline, activePipelineId } =
    useBuildStore();
  const { addLog } = useTerminalStore();

  const [dialogVisible, setDialogVisible] = useState(false);
  const [name, setName] = useState('');
  const [stepsText, setStepsText] = useState('npm install\nnpm run build');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleCreate = () => {
    if (!name.trim()) return;
    const steps = stepsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((command) => ({ name: command, command }));
    createPipeline(name.trim(), steps);
    addLog(`Pipeline created: ${name}`, 'info', 'build');
    setDialogVisible(false);
    setName('');
    setStepsText('npm install\nnpm run build');
  };

  const handleTemplate = (template: (typeof TEMPLATES)[0]) => {
    setName(template.name);
    setStepsText(template.steps.map((s) => s.command).join('\n'));
  };

  const renderPipeline = ({ item }: { item: BuildPipeline }) => {
    const isExpanded = selectedId === item.id;
    const running = item.status === 'running';

    return (
      <Card
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderLeftWidth: 3,
            borderLeftColor: STATUS_COLORS[item.status],
          },
        ]}
        onPress={() => setSelectedId(isExpanded ? null : item.id)}
      >
        <Card.Content>
          <View style={styles.cardHeader}>
            <View style={{ flex: 1 }}>
              <Text variant="titleSmall" style={{ color: theme.colors.onSurface }}>
                {item.name}
              </Text>
              <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {item.steps.length} steps
                {item.lastRun ? ` • Last run: ${item.lastRun.toLocaleTimeString()}` : ''}
              </Text>
            </View>
            <Chip compact style={{ backgroundColor: theme.colors.surfaceVariant }}>
              <Text style={{ color: STATUS_COLORS[item.status], fontSize: 11 }}>
                {item.status.toUpperCase()}
              </Text>
            </Chip>
          </View>

          {running && (
            <ProgressBar indeterminate color={theme.colors.primary} style={{ marginTop: spacing.sm }} />
          )}

          {isExpanded && (
            <View style={{ marginTop: spacing.sm }}>
              {item.steps.map((step, i) => (
                <View key={step.id} style={styles.step}>
                  <View
                    style={[styles.stepDot, { backgroundColor: STATUS_COLORS[step.status] }]}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      variant="labelMedium"
                      style={{ color: theme.colors.onSurface, fontFamily: 'Courier New' }}
                    >
                      {step.command}
                    </Text>
                    {step.duration !== undefined && (
                      <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                        {step.duration}ms
                      </Text>
                    )}
                  </View>
                  <Text style={{ color: STATUS_COLORS[step.status], fontSize: 16 }}>
                    {step.status === 'success' ? '✓' : step.status === 'failed' ? '✗' : step.status === 'running' ? '⟳' : '○'}
                  </Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.cardFooter}>
            <Button
              compact
              mode="contained"
              loading={running}
              disabled={running}
              onPress={() => runPipeline(item.id, addLog)}
              icon="play"
            >
              Run
            </Button>
            <Button compact mode="text" textColor={theme.colors.error} onPress={() => deletePipeline(item.id)}>
              Delete
            </Button>
          </View>
        </Card.Content>
      </Card>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.header, { backgroundColor: theme.colors.surface }]}>
        <Text variant="titleLarge" style={{ color: theme.colors.primary }}>
          Build Pipelines
        </Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          Run scripts and build your projects
        </Text>
      </View>
      <Divider />

      <FlatList
        data={pipelines}
        keyExtractor={(item) => item.id}
        renderItem={renderPipeline}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}>
              No pipelines yet.{'\n'}Tap + to create one.
            </Text>
          </View>
        }
      />

      <FAB
        icon="plus"
        style={[styles.fab, { backgroundColor: theme.colors.primary }]}
        onPress={() => setDialogVisible(true)}
      />

      <Portal>
        <Dialog visible={dialogVisible} onDismiss={() => setDialogVisible(false)}>
          <Dialog.Title>New Pipeline</Dialog.Title>
          <Dialog.ScrollArea>
            <ScrollView contentContainerStyle={{ paddingVertical: spacing.sm, gap: spacing.sm }}>
              <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 4 }}>
                Templates
              </Text>
              <View style={styles.templates}>
                {TEMPLATES.map((t) => (
                  <Chip key={t.name} onPress={() => handleTemplate(t)} style={{ marginBottom: 4 }}>
                    {t.name}
                  </Chip>
                ))}
              </View>
              <TextInput label="Pipeline Name" value={name} onChangeText={setName} />
              <TextInput
                label="Commands (one per line)"
                value={stepsText}
                onChangeText={setStepsText}
                multiline
                numberOfLines={6}
                style={{ fontFamily: 'Courier New' }}
              />
            </ScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button onPress={() => setDialogVisible(false)}>Cancel</Button>
            <Button onPress={handleCreate}>Create</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: spacing.md },
  list: { padding: spacing.md },
  card: { marginBottom: spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  cardFooter: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'center' },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 6 },
  stepDot: { width: 8, height: 8, borderRadius: 4 },
  templates: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  empty: { paddingTop: 80, alignItems: 'center' },
  fab: { position: 'absolute', right: spacing.md, bottom: spacing.md },
});
