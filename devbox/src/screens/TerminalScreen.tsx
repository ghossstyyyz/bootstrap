import React, { useRef, useEffect } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { Text, IconButton, useTheme, Divider, Chip } from 'react-native-paper';
import { useTerminalStore, LogEntry, LogLevel } from '../store/terminalStore';
import { spacing } from '../theme';

const LEVEL_COLORS: Record<LogLevel, string> = {
  info: '#58a6ff',
  success: '#3fb950',
  warn: '#d29922',
  error: '#f85149',
  system: '#bc8cff',
};

const LEVEL_PREFIX: Record<LogLevel, string> = {
  info: '[INFO]',
  success: '[OK]  ',
  warn: '[WARN]',
  error: '[ERR] ',
  system: '[SYS] ',
};

export default function TerminalScreen() {
  const theme = useTheme();
  const { logs, clearLogs } = useTerminalStore();
  const listRef = useRef<FlatList>(null);

  useEffect(() => {
    if (logs.length > 0) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [logs.length]);

  const renderItem = ({ item }: { item: LogEntry }) => (
    <View style={styles.logLine}>
      <Text style={[styles.timestamp, { color: theme.colors.onSurfaceVariant }]}>
        {item.timestamp.toLocaleTimeString()}
      </Text>
      <Text style={[styles.level, { color: LEVEL_COLORS[item.level] }]}>
        {LEVEL_PREFIX[item.level]}
      </Text>
      {item.source && (
        <Text style={[styles.source, { color: theme.colors.primary }]}>
          [{item.source}]
        </Text>
      )}
      <Text style={[styles.message, { color: theme.colors.onSurface }]}>
        {item.message}
      </Text>
    </View>
  );

  const levelCounts = logs.reduce(
    (acc, log) => ({ ...acc, [log.level]: (acc[log.level] ?? 0) + 1 }),
    {} as Record<string, number>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: theme.colors.surface }]}>
        <View style={{ flex: 1 }}>
          <Text variant="titleLarge" style={{ color: theme.colors.primary }}>
            Terminal Log
          </Text>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {logs.length} entries
          </Text>
        </View>
        <IconButton icon="delete-sweep" onPress={clearLogs} iconColor={theme.colors.error} />
      </View>

      {/* Stats */}
      <View style={[styles.stats, { backgroundColor: theme.colors.surfaceVariant }]}>
        {(Object.entries(levelCounts) as [LogLevel, number][]).map(([level, count]) => (
          <Chip
            key={level}
            compact
            style={{ backgroundColor: theme.colors.surface }}
          >
            <Text style={{ color: LEVEL_COLORS[level], fontSize: 11 }}>
              {level}: {count}
            </Text>
          </Chip>
        ))}
      </View>

      <Divider />

      {logs.length === 0 ? (
        <View style={styles.empty}>
          <Text style={{ color: theme.colors.onSurfaceVariant }}>No logs yet</Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={logs}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.logList}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    padding: spacing.sm,
  },
  logList: { padding: spacing.sm },
  logLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: 2,
    gap: 4,
    alignItems: 'flex-start',
  },
  timestamp: { fontSize: 11, fontFamily: 'Courier New', opacity: 0.6 },
  level: { fontSize: 11, fontFamily: 'Courier New', fontWeight: 'bold' },
  source: { fontSize: 11, fontFamily: 'Courier New' },
  message: { fontSize: 12, fontFamily: 'Courier New', flex: 1, flexShrink: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
