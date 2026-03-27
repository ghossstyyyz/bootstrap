import React, { useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import {
  Text, FAB, Portal, Dialog, TextInput, Button,
  Card, Chip, useTheme, Divider, ActivityIndicator,
} from 'react-native-paper';
import { useSandboxStore, Sandbox } from '../store/sandboxStore';
import { useFileStore } from '../store/fileStore';
import { useTerminalStore } from '../store/terminalStore';
import { useNavigation } from '@react-navigation/native';
import { spacing } from '../theme';

export default function SandboxScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const { sandboxes, activeSandboxId, loading, createSandbox, deleteSandbox, setActiveSandbox } =
    useSandboxStore();
  const { loadDirectory } = useFileStore();
  const { addLog } = useTerminalStore();
  const [dialogVisible, setDialogVisible] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');

  const handleCreate = async () => {
    if (!name.trim()) return;
    const tagList = tags.split(',').map((t) => t.trim()).filter(Boolean);
    await createSandbox(name.trim(), description.trim(), tagList);
    addLog(`Sandbox created: ${name}`, 'success', 'sandbox');
    setDialogVisible(false);
    setName('');
    setDescription('');
    setTags('');
  };

  const handleOpen = (sandbox: Sandbox) => {
    setActiveSandbox(sandbox.id);
    loadDirectory(sandbox.path);
    addLog(`Opened sandbox: ${sandbox.name}`, 'info', 'sandbox');
    navigation.navigate('Files');
  };

  const handleDelete = (sandbox: Sandbox) => {
    deleteSandbox(sandbox.id);
    addLog(`Deleted sandbox: ${sandbox.name}`, 'warn', 'sandbox');
  };

  const renderItem = ({ item }: { item: Sandbox }) => {
    const isActive = activeSandboxId === item.id;
    return (
      <Card
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderLeftWidth: 3,
            borderLeftColor: isActive ? theme.colors.primary : theme.colors.outline,
          },
        ]}
      >
        <Card.Content>
          <View style={styles.cardHeader}>
            <View style={{ flex: 1 }}>
              <Text variant="titleSmall" style={{ color: theme.colors.onSurface }}>
                {item.name}
                {isActive && (
                  <Text style={{ color: theme.colors.primary }}> (active)</Text>
                )}
              </Text>
              {item.description ? (
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
                  {item.description}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.tags}>
            <Chip compact style={{ backgroundColor: theme.colors.surfaceVariant }}>
              {item.fileCount} files
            </Chip>
            {item.tags.map((tag) => (
              <Chip key={tag} compact style={{ backgroundColor: theme.colors.primaryContainer }}>
                {tag}
              </Chip>
            ))}
          </View>

          <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 4, fontFamily: 'Courier New' }}>
            {item.path.split('/').slice(-2, -1)[0]}
          </Text>

          <View style={styles.actions}>
            <Button compact mode="contained-tonal" onPress={() => handleOpen(item)} icon="folder-open">
              Open
            </Button>
            <Button compact mode="text" textColor={theme.colors.error} onPress={() => handleDelete(item)}>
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
          Sandbox Environments
        </Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          Isolated project workspaces
        </Text>
      </View>
      <Divider />

      {loading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={theme.colors.primary} />
      ) : (
        <FlatList
          data={sandboxes}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}>
                No sandboxes yet.{'\n'}Create one to get started.
              </Text>
            </View>
          }
        />
      )}

      <FAB
        icon="plus"
        style={[styles.fab, { backgroundColor: theme.colors.primary }]}
        onPress={() => setDialogVisible(true)}
      />

      <Portal>
        <Dialog visible={dialogVisible} onDismiss={() => setDialogVisible(false)}>
          <Dialog.Title>New Sandbox</Dialog.Title>
          <Dialog.Content style={{ gap: spacing.sm }}>
            <TextInput label="Name" value={name} onChangeText={setName} autoFocus />
            <TextInput
              label="Description (optional)"
              value={description}
              onChangeText={setDescription}
              multiline
            />
            <TextInput
              label="Tags (comma-separated)"
              value={tags}
              onChangeText={setTags}
              placeholder="node, api, frontend"
            />
          </Dialog.Content>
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
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'center' },
  empty: { paddingTop: 80, alignItems: 'center' },
  fab: { position: 'absolute', right: spacing.md, bottom: spacing.md },
});
