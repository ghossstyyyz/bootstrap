import { create } from 'zustand';
import * as FileSystem from 'expo-file-system';

export interface Sandbox {
  id: string;
  name: string;
  description: string;
  path: string;
  createdAt: Date;
  lastAccessed: Date;
  tags: string[];
  fileCount: number;
}

interface SandboxState {
  sandboxes: Sandbox[];
  activeSandboxId: string | null;
  loading: boolean;
  createSandbox: (name: string, description?: string, tags?: string[]) => Promise<void>;
  deleteSandbox: (id: string) => Promise<void>;
  setActiveSandbox: (id: string | null) => void;
  refreshFileCount: (id: string) => Promise<void>;
}

const SANDBOX_ROOT = `${FileSystem.documentDirectory}sandboxes/`;

export const useSandboxStore = create<SandboxState>((set, get) => ({
  sandboxes: [],
  activeSandboxId: null,
  loading: false,

  createSandbox: async (name, description = '', tags = []) => {
    const id = Date.now().toString();
    const safeName = name.replace(/[^a-z0-9_-]/gi, '_');
    const path = `${SANDBOX_ROOT}${safeName}_${id}/`;

    await FileSystem.makeDirectoryAsync(path, { intermediates: true });

    // Write a readme
    await FileSystem.writeAsStringAsync(
      `${path}README.md`,
      `# ${name}\n\n${description}\n\nCreated: ${new Date().toISOString()}\n`
    );

    const sandbox: Sandbox = {
      id,
      name,
      description,
      path,
      createdAt: new Date(),
      lastAccessed: new Date(),
      tags,
      fileCount: 1,
    };

    set((state) => ({ sandboxes: [...state.sandboxes, sandbox] }));
  },

  deleteSandbox: async (id) => {
    const sandbox = get().sandboxes.find((s) => s.id === id);
    if (sandbox) {
      await FileSystem.deleteAsync(sandbox.path, { idempotent: true });
    }
    set((state) => ({
      sandboxes: state.sandboxes.filter((s) => s.id !== id),
      activeSandboxId: state.activeSandboxId === id ? null : state.activeSandboxId,
    }));
  },

  setActiveSandbox: (id) =>
    set((state) => ({
      activeSandboxId: id,
      sandboxes: state.sandboxes.map((s) =>
        s.id === id ? { ...s, lastAccessed: new Date() } : s
      ),
    })),

  refreshFileCount: async (id) => {
    const sandbox = get().sandboxes.find((s) => s.id === id);
    if (!sandbox) return;
    try {
      const files = await FileSystem.readDirectoryAsync(sandbox.path);
      set((state) => ({
        sandboxes: state.sandboxes.map((s) =>
          s.id === id ? { ...s, fileCount: files.length } : s
        ),
      }));
    } catch {}
  },
}));
