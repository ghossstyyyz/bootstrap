import { create } from 'zustand';

export type LogLevel = 'info' | 'success' | 'warn' | 'error' | 'system';

export interface LogEntry {
  id: string;
  level: LogLevel;
  message: string;
  timestamp: Date;
  source?: string;
}

interface TerminalState {
  logs: LogEntry[];
  addLog: (message: string, level?: LogLevel, source?: string) => void;
  clearLogs: () => void;
}

export const useTerminalStore = create<TerminalState>((set) => ({
  logs: [
    {
      id: '0',
      level: 'system',
      message: 'DevBox initialized. Ready.',
      timestamp: new Date(),
      source: 'system',
    },
  ],
  addLog: (message, level = 'info', source) =>
    set((state) => ({
      logs: [
        ...state.logs,
        {
          id: Date.now().toString(),
          level,
          message,
          timestamp: new Date(),
          source,
        },
      ],
    })),
  clearLogs: () => set({ logs: [] }),
}));
