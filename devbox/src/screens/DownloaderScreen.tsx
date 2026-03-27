import React, { useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import {
  Text, TextInput, Button, Card, ProgressBar, Chip, useTheme, Divider,
} from 'react-native-paper';
import * as FileSystem from 'expo-file-system';
import { useTerminalStore } from '../store/terminalStore';
import { spacing } from '../theme';

interface Download {
  id: string;
  url: string;
  filename: string;
  status: 'pending' | 'downloading' | 'done' | 'error';
  progress: number;
  localPath?: string;
  error?: string;
  size?: number;
}

export default function DownloaderScreen() {
  const theme = useTheme();
  const { addLog } = useTerminalStore();
  const [url, setUrl] = useState('');
  const [filename, setFilename] = useState('');
  const [downloads, setDownloads] = useState<Download[]>([]);

  const updateDownload = (id: string, update: Partial<Download>) =>
    setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, ...update } : d)));

  const handleDownload = async () => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return;

    const autoName = filename.trim() || trimmedUrl.split('/').pop() || `download_${Date.now()}`;
    const id = Date.now().toString();
    const localPath = `${FileSystem.documentDirectory}downloads/${autoName}`;

    // Ensure downloads dir exists
    await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}downloads/`, {
      intermediates: true,
    });

    const newDownload: Download = {
      id,
      url: trimmedUrl,
      filename: autoName,
      status: 'pending',
      progress: 0,
      localPath,
    };

    setDownloads((prev) => [newDownload, ...prev]);
    setUrl('');
    setFilename('');
    addLog(`Starting download: ${autoName}`, 'info', 'downloader');

    try {
      updateDownload(id, { status: 'downloading' });

      const callback = (data: FileSystem.DownloadProgressData) => {
        const progress =
          data.totalBytesExpectedToWrite > 0
            ? data.totalBytesWritten / data.totalBytesExpectedToWrite
            : 0;
        updateDownload(id, { progress });
      };

      const downloadResumable = FileSystem.createDownloadResumable(
        trimmedUrl,
        localPath,
        {},
        callback
      );

      const result = await downloadResumable.downloadAsync();

      if (result) {
        const info = await FileSystem.getInfoAsync(result.uri, { size: true });
        updateDownload(id, {
          status: 'done',
          progress: 1,
          size: (info as any).size,
          localPath: result.uri,
        });
        addLog(`Download complete: ${autoName} → ${result.uri}`, 'success', 'downloader');
      } else {
        throw new Error('Download returned no result');
      }
    } catch (e: any) {
      updateDownload(id, { status: 'error', error: e.message });
      addLog(`Download failed: ${e.message}`, 'error', 'downloader');
    }
  };

  const renderItem = ({ item }: { item: Download }) => {
    const statusColor: Record<string, string> = {
      pending: theme.colors.onSurfaceVariant,
      downloading: theme.colors.primary,
      done: theme.colors.secondary,
      error: theme.colors.error,
    };

    return (
      <Card style={[styles.card, { backgroundColor: theme.colors.surface }]}>
        <Card.Content>
          <View style={styles.cardHeader}>
            <Text variant="titleSmall" style={{ color: theme.colors.onSurface, flex: 1 }} numberOfLines={1}>
              {item.filename}
            </Text>
            <Chip compact style={{ backgroundColor: theme.colors.surfaceVariant }}>
              <Text style={{ color: statusColor[item.status], fontSize: 11 }}>{item.status}</Text>
            </Chip>
          </View>

          <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }} numberOfLines={1}>
            {item.url}
          </Text>

          {item.status === 'downloading' && (
            <ProgressBar progress={item.progress} color={theme.colors.primary} style={{ marginTop: spacing.sm }} />
          )}

          {item.status === 'done' && item.localPath && (
            <Text variant="labelSmall" style={{ color: theme.colors.secondary, marginTop: 4, fontFamily: 'Courier New' }}>
              Saved: {item.localPath.replace(FileSystem.documentDirectory ?? '', '~/')}
            </Text>
          )}

          {item.status === 'error' && (
            <Text variant="labelSmall" style={{ color: theme.colors.error, marginTop: 4 }}>
              {item.error}
            </Text>
          )}

          {item.size !== undefined && (
            <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
              {(item.size / 1024).toFixed(1)} KB
            </Text>
          )}
        </Card.Content>
      </Card>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.form, { backgroundColor: theme.colors.surface }]}>
        <Text variant="titleMedium" style={{ color: theme.colors.primary, marginBottom: spacing.sm }}>
          Download Code / Files
        </Text>
        <TextInput
          label="URL"
          value={url}
          onChangeText={setUrl}
          placeholder="https://github.com/user/repo/archive/main.zip"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <TextInput
          label="Save as (optional)"
          value={filename}
          onChangeText={setFilename}
          placeholder="filename.zip"
          autoCapitalize="none"
          autoCorrect={false}
          style={{ marginTop: spacing.sm }}
        />
        <Button
          mode="contained"
          onPress={handleDownload}
          disabled={!url.trim()}
          style={{ marginTop: spacing.md }}
          icon="download"
        >
          Download
        </Button>
      </View>

      <Divider />

      <FlatList
        data={downloads}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}>
            No downloads yet
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  form: { padding: spacing.md },
  list: { padding: spacing.md, gap: spacing.sm },
  card: { marginBottom: spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  empty: { textAlign: 'center', marginTop: spacing.xl },
});
