import React, { useState } from 'react';
import { View, FlatList, StyleSheet, ScrollView } from 'react-native';
import {
  Text, FAB, Portal, Dialog, TextInput, Button,
  Card, Chip, Switch, useTheme, Divider, SegmentedButtons,
} from 'react-native-paper';
import { useServerStore, Server } from '../store/serverStore';
import { useTerminalStore } from '../store/terminalStore';
import { spacing } from '../theme';

export default function ServerManagerScreen() {
  const theme = useTheme();
  const { servers, addServer, removeServer, toggleServer } = useServerStore();
  const { addLog } = useTerminalStore();
  const [dialogVisible, setDialogVisible] = useState(false);
  const [name, setName] = useState('');
  const [port, setPort] = useState('3000');
  const [type, setType] = useState<Server['type']>('http');
  const [selectedServer, setSelectedServer] = useState<Server | null>(null);

  const handleCreate = () => {
    const portNum = parseInt(port, 10);
    if (!name.trim() || isNaN(portNum) || portNum < 1 || portNum > 65535) return;
    addServer(name.trim(), portNum, type);
    addLog(`Server created: ${name} (${type}:${portNum})`, 'success', 'server');
    setDialogVisible(false);
    setName('');
    setPort('3000');
    setType('http');
  };

  const handleToggle = (server: Server) => {
    toggleServer(server.id);
    addLog(
      server.running ? `Stopped ${server.name}` : `Started ${server.name} on :${server.port}`,
      server.running ? 'warn' : 'success',
      'server'
    );
  };

  const renderServer = ({ item }: { item: Server }) => (
    <Card
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderLeftWidth: 3,
          borderLeftColor: item.running ? theme.colors.secondary : theme.colors.outline,
        },
      ]}
      onPress={() => setSelectedServer(selectedServer?.id === item.id ? null : item)}
    >
      <Card.Content>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text variant="titleSmall" style={{ color: theme.colors.onSurface }}>
              {item.name}
            </Text>
            <View style={styles.chips}>
              <Chip compact style={{ backgroundColor: theme.colors.surfaceVariant }}>
                {item.type.toUpperCase()}
              </Chip>
              <Chip compact style={{ backgroundColor: theme.colors.surfaceVariant }}>
                :{item.port}
              </Chip>
              <Chip compact style={{ backgroundColor: theme.colors.surfaceVariant }}>
                {item.requestCount} reqs
              </Chip>
            </View>
          </View>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Switch
              value={item.running}
              onValueChange={() => handleToggle(item)}
              color={theme.colors.secondary}
            />
            <Text variant="labelSmall" style={{ color: item.running ? theme.colors.secondary : theme.colors.onSurfaceVariant }}>
              {item.running ? 'ON' : 'OFF'}
            </Text>
          </View>
        </View>

        {selectedServer?.id === item.id && item.logs.length > 0 && (
          <View style={[styles.logsBox, { backgroundColor: theme.colors.background }]}>
            <ScrollView style={{ maxHeight: 120 }}>
              {item.logs.slice(-20).map((log, i) => (
                <Text
                  key={i}
                  variant="labelSmall"
                  style={{ color: theme.colors.onSurfaceVariant, fontFamily: 'Courier New' }}
                >
                  [{log.timestamp.toLocaleTimeString()}] {log.message}
                </Text>
              ))}
            </ScrollView>
          </View>
        )}

        <View style={styles.cardFooter}>
          <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
            Created {item.createdAt.toLocaleDateString()}
          </Text>
          <Button
            compact
            mode="text"
            textColor={theme.colors.error}
            onPress={() => removeServer(item.id)}
          >
            Remove
          </Button>
        </View>
      </Card.Content>
    </Card>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.header, { backgroundColor: theme.colors.surface }]}>
        <Text variant="titleLarge" style={{ color: theme.colors.primary }}>
          Servers
        </Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {servers.filter((s) => s.running).length}/{servers.length} running
        </Text>
      </View>
      <Divider />

      <FlatList
        data={servers}
        keyExtractor={(item) => item.id}
        renderItem={renderServer}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}>
              No servers yet.{'\n'}Tap + to create one.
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
          <Dialog.Title>New Server</Dialog.Title>
          <Dialog.Content style={{ gap: spacing.sm }}>
            <TextInput label="Name" value={name} onChangeText={setName} autoFocus />
            <TextInput
              label="Port"
              value={port}
              onChangeText={setPort}
              keyboardType="number-pad"
            />
            <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant, marginTop: spacing.xs }}>
              Type
            </Text>
            <SegmentedButtons
              value={type}
              onValueChange={(v) => setType(v as Server['type'])}
              buttons={[
                { value: 'http', label: 'HTTP' },
                { value: 'ws', label: 'WebSocket' },
                { value: 'tcp', label: 'TCP' },
              ]}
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
  list: { padding: spacing.md, gap: spacing.sm },
  card: { marginBottom: spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  chips: { flexDirection: 'row', gap: spacing.xs, marginTop: 4, flexWrap: 'wrap' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
  logsBox: { padding: spacing.sm, borderRadius: 4, marginVertical: spacing.sm },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 80 },
  fab: { position: 'absolute', right: spacing.md, bottom: spacing.md },
});
