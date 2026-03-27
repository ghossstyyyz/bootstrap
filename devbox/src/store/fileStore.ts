import { create } from 'zustand';
import * as FileSystem from 'expo-file-system';

export interface FileEntry {
  name: string;
  uri: string;
  isDirectory: boolean;
  size?: number;
  modificationTime?: number;
}

interface FileState {
  currentPath: string;
  entries: FileEntry[];
  loading: boolean;
  error: string | null;
  openFilePath: string | null;
  openFileContent: string;
  setCurrentPath: (path: string) => void;
  loadDirectory: (path: string) => Promise<void>;
  createFile: (name: string, content?: string) => Promise<void>;
  createDirectory: (name: string) => Promise<void>;
  deleteEntry: (uri: string) => Promise<void>;
  openFile: (uri: string) => Promise<void>;
  saveFile: (uri: string, content: string) => Promise<void>;
  setOpenFileContent: (content: string) => void;
}

const ROOT = FileSystem.documentDirectory ?? '';

export const useFileStore = create<FileState>((set, get) => ({
  currentPath: ROOT,
  entries: [],
  loading: false,
  error: null,
  openFilePath: null,
  openFileContent: '',

  setCurrentPath: (path) => set({ currentPath: path }),

  loadDirectory: async (path) => {
    set({ loading: true, error: null });
    try {
      const info = await FileSystem.getInfoAsync(path);
      if (!info.exists) {
        await FileSystem.makeDirectoryAsync(path, { intermediates: true });
      }
      const names = await FileSystem.readDirectoryAsync(path);
      const entries: FileEntry[] = await Promise.all(
        names.map(async (name) => {
          const uri = path.endsWith('/') ? `${path}${name}` : `${path}/${name}`;
          const stat = await FileSystem.getInfoAsync(uri, { size: true });
          return {
            name,
            uri,
            isDirectory: stat.isDirectory ?? false,
            size: (stat as any).size,
            modificationTime: (stat as any).modificationTime,
          };
        })
      );
      entries.sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      set({ entries, currentPath: path, loading: false });
    } catch (e: any) {
      set({ error: e.message, loading: false });
    }
  },

  createFile: async (name, content = '') => {
    const { currentPath, loadDirectory } = get();
    const uri = `${currentPath}${name}`;
    await FileSystem.writeAsStringAsync(uri, content);
    await loadDirectory(currentPath);
  },

  createDirectory: async (name) => {
    const { currentPath, loadDirectory } = get();
    const uri = `${currentPath}${name}/`;
    await FileSystem.makeDirectoryAsync(uri, { intermediates: true });
    await loadDirectory(currentPath);
  },

  deleteEntry: async (uri) => {
    const { currentPath, loadDirectory } = get();
    await FileSystem.deleteAsync(uri, { idempotent: true });
    await loadDirectory(currentPath);
  },

  openFile: async (uri) => {
    const content = await FileSystem.readAsStringAsync(uri);
    set({ openFilePath: uri, openFileContent: content });
  },

  saveFile: async (uri, content) => {
    await FileSystem.writeAsStringAsync(uri, content);
    set({ openFileContent: content });
  },

  setOpenFileContent: (content) => set({ openFileContent: content }),
}));
