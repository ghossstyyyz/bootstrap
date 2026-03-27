import React, { useEffect, useState } from 'react';
import { View, FlatList, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import {
  Text, FAB, Portal, Dialog, TextInput, Button,
  Divider, ActivityIndicator, useTheme, IconButton,
} from 'react-native-paper';
import * as FileSystem from 'expo-file-system';
import { useNavigation } from '@react-navigation/native';
import { useFileStore, FileEntry } from '../store/fileStore';
import { spacing } from '../theme';

export default function FileManagerScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const { currentPath, entries, loading, loadDirectory, createFile, createDirectory, deleteEntry, openFile } =
    useFileStore();

  const [fabOpen, setFabOpen] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [dialogMode, setDialogMode] = useState<'file' | 'dir'>('file');
  const [newName, setNewName] = useState('');

  const ROOT = FileSystem.documentDirectory ?? '';

  useEffect(() => {
    loadDirectory(currentPath);
  }, []);

  const handleNavigate = (entry: FileEntry) => {
    if (entry.isDirectory) {
      loadDirectory(entry.uri + '/');
    } else {
      openFile(entry.uri).then(() => {
        navigation.navigate('CodeEditor', { fileName: entry.name });
      });
    }
  };

  const handleBack = () => {
    if (currentPath === ROOT) return;
    const parts = currentPath.replace(/\/$/, '').split('/');
    parts.pop();
    const parent = parts.join('/') + '/';
    loadDirectory(parent);
  };

  const handleDelete = (entry: FileEntry) => {
    Alert.alert('Delete', `Delete "${entry.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteEntry(entry.uri) },
    ]);
  };

  const handleCreate = async () => {
    if (!newName.trim()) return;
    if (dialogMode === 'file') {
      await createFile(newName.trim());
    } else {
      await createDirectory(newName.trim());
    }
    setDialogVisible(false);
    setNewName('');
  };

  const renderItem = ({ item }: { item: FileEntry }) => (
    <TouchableOpacity onPress={() => handleNavigate(item)} style={styles.item}>
      <Text style={{ fontSize: 20, marginRight: spacing.sm }}>
        {item.isDirectory ? '📁' : getFileIcon(item.name)}
      </Text>
      <View style={{ flex: 1 }}>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurface }}>
          {item.name}
        </Text>
        {!item.isDirectory && item.size !== undefined && (
          <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {formatSize(item.size)}
          </Text>
        )}
      </View>
      <IconButton icon="delete-outline" size={18} onPress={() => handleDelete(item)} />
    </TouchableOpacity>
  );

  const pathDisplay = currentPath.replace(ROOT, '~/');

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Breadcrumb */}
      <View style={[styles.breadcrumb, { backgroundColor: theme.colors.surface }]}>
        <IconButton
          icon="arrow-left"
          size={18}
          disabled={currentPath === ROOT}
          onPress={handleBack}
        />
        <Text
          variant="labelMedium"
          style={{ color: theme.colors.onSurfaceVariant, flex: 1, fontFamily: 'Courier New' }}
          numberOfLines={1}
        >
          {pathDisplay}
        </Text>
        <IconButton icon="refresh" size={18} onPress={() => loadDirectory(currentPath)} />
      </View>

      <Divider />

      {loading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={theme.colors.primary} />
      ) : entries.length === 0 ? (
        <View style={styles.empty}>
          <Text style={{ color: theme.colors.onSurfaceVariant }}>Empty directory</Text>
        </View>
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(item) => item.uri}
          renderItem={renderItem}
          ItemSeparatorComponent={() => <Divider />}
        />
      )}

      <FAB.Group
        open={fabOpen}
        visible
        icon={fabOpen ? 'close' : 'plus'}
        actions={[
          {
            icon: 'file-plus',
            label: 'New File',
            onPress: () => {
              setDialogMode('file');
              setDialogVisible(true);
            },
          },
          {
            icon: 'folder-plus',
            label: 'New Folder',
            onPress: () => {
              setDialogMode('dir');
              setDialogVisible(true);
            },
          },
        ]}
        onStateChange={({ open }) => setFabOpen(open)}
      />

      <Portal>
        <Dialog visible={dialogVisible} onDismiss={() => setDialogVisible(false)}>
          <Dialog.Title>{dialogMode === 'file' ? 'New File' : 'New Folder'}</Dialog.Title>
          <Dialog.Content>
            <TextInput
              label="Name"
              value={newName}
              onChangeText={setNewName}
              autoFocus
              onSubmitEditing={handleCreate}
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

function getFileIcon(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    js: '📄', ts: '📄', tsx: '📄', jsx: '📄',
    py: '🐍', sh: '⚙️', json: '📋', md: '📝',
    html: '🌐', css: '🎨', zip: '📦', apk: '📱',
    txt: '📃', png: '🖼️', jpg: '🖼️', jpeg: '🖼️',
  };
  return map[ext ?? ''] ?? '📄';
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  breadcrumb: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
