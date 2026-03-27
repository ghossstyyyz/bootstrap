import React, { useState } from 'react';
import { View, ScrollView, StyleSheet, TextInput as RNTextInput } from 'react-native';
import { Text, Button, Chip, useTheme, IconButton, Snackbar } from 'react-native-paper';
import { useFileStore } from '../store/fileStore';
import { spacing } from '../theme';

const LANGUAGES = ['javascript', 'typescript', 'python', 'html', 'css', 'json', 'bash', 'text'];

function detectLanguage(filename: string): string {
  const ext = filename?.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    js: 'javascript', ts: 'typescript', tsx: 'typescript', jsx: 'javascript',
    py: 'python', html: 'html', css: 'css', json: 'json',
    sh: 'bash', bash: 'bash', md: 'text', txt: 'text',
  };
  return map[ext ?? ''] ?? 'text';
}

export default function CodeEditorScreen({ route }: any) {
  const theme = useTheme();
  const { openFilePath, openFileContent, saveFile, setOpenFileContent } = useFileStore();
  const fileName = route?.params?.fileName ?? 'Untitled';
  const [language, setLanguage] = useState(detectLanguage(fileName));
  const [snackVisible, setSnackVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!openFilePath) return;
    setSaving(true);
    await saveFile(openFilePath, openFileContent);
    setSaving(false);
    setSnackVisible(true);
  };

  const lineCount = openFileContent.split('\n').length;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Toolbar */}
      <View style={[styles.toolbar, { backgroundColor: theme.colors.surface }]}>
        <View style={{ flex: 1 }}>
          <Text variant="labelLarge" style={{ color: theme.colors.primary }} numberOfLines={1}>
            {fileName}
          </Text>
          <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {lineCount} lines • {openFileContent.length} chars
          </Text>
        </View>
        <Button
          mode="contained"
          compact
          loading={saving}
          onPress={handleSave}
          disabled={!openFilePath}
        >
          Save
        </Button>
      </View>

      {/* Language selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.langBar, { backgroundColor: theme.colors.surfaceVariant }]}
        contentContainerStyle={{ paddingHorizontal: spacing.sm, gap: spacing.xs }}
      >
        {LANGUAGES.map((lang) => (
          <Chip
            key={lang}
            selected={language === lang}
            onPress={() => setLanguage(lang)}
            compact
            style={{ marginVertical: 4 }}
          >
            {lang}
          </Chip>
        ))}
      </ScrollView>

      {/* Editor */}
      <RNTextInput
        value={openFileContent}
        onChangeText={setOpenFileContent}
        multiline
        textAlignVertical="top"
        autoCorrect={false}
        autoCapitalize="none"
        spellCheck={false}
        style={[
          styles.editor,
          {
            color: theme.colors.onSurface,
            backgroundColor: theme.colors.background,
            fontFamily: 'Courier New',
          },
        ]}
        placeholder={`// Start coding in ${language}...`}
        placeholderTextColor={theme.colors.onSurfaceVariant}
      />

      <Snackbar visible={snackVisible} onDismiss={() => setSnackVisible(false)} duration={2000}>
        Saved successfully
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  langBar: { maxHeight: 50 },
  editor: {
    flex: 1,
    padding: spacing.md,
    fontSize: 13,
    lineHeight: 22,
  },
});
