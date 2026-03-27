import { create } from 'zustand';

export interface ServerLog {
  timestamp: Date;
  message: string;
}

export interface Server {
  id: string;
  name: string;
  port: number;
  type: 'http' | 'ws' | 'tcp';
  running: boolean;
  logs: ServerLog[];
  requestCount: number;
  createdAt: Date;
}

interface ServerState {
  servers: Server[];
  addServer: (name: string, port: number, type: Server['type']) => void;
  removeServer: (id: string) => void;
  toggleServer: (id: string) => void;
  addLog: (id: string, message: string) => void;
  clearLogs: (id: string) => void;
}

export const useServerStore = create<ServerState>((set) => ({
  servers: [],

  addServer: (name, port, type) =>
    set((state) => ({
      servers: [
        ...state.servers,
        {
          id: Date.now().toString(),
          name,
          port,
          type,
          running: false,
          logs: [],
          requestCount: 0,
          createdAt: new Date(),
        },
      ],
    })),

  removeServer: (id) =>
    set((state) => ({ servers: state.servers.filter((s) => s.id !== id) })),

  toggleServer: (id) =>
    set((state) => ({
      servers: state.servers.map((s) => {
        if (s.id !== id) return s;
        const running = !s.running;
        const log: ServerLog = {
          timestamp: new Date(),
          message: running
            ? `Server started on port ${s.port}`
            : 'Server stopped',
        };
        return { ...s, running, logs: [...s.logs, log] };
      }),
    })),

  addLog: (id, message) =>
    set((state) => ({
      servers: state.servers.map((s) =>
        s.id === id
          ? {
              ...s,
              logs: [...s.logs, { timestamp: new Date(), message }],
              requestCount: s.requestCount + 1,
            }
          : s
      ),
    })),

  clearLogs: (id) =>
    set((state) => ({
      servers: state.servers.map((s) =>
        s.id === id ? { ...s, logs: [] } : s
      ),
    })),
}));
