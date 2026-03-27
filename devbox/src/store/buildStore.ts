import { create } from 'zustand';

export type BuildStatus = 'idle' | 'running' | 'success' | 'failed';

export interface BuildStep {
  id: string;
  name: string;
  command: string;
  status: BuildStatus;
  output: string[];
  duration?: number;
}

export interface BuildPipeline {
  id: string;
  name: string;
  steps: BuildStep[];
  status: BuildStatus;
  createdAt: Date;
  lastRun?: Date;
}

interface BuildState {
  pipelines: BuildPipeline[];
  activePipelineId: string | null;
  createPipeline: (name: string, steps: { name: string; command: string }[]) => void;
  deletePipeline: (id: string) => void;
  runPipeline: (id: string, addLog: (msg: string, level?: any, src?: string) => void) => Promise<void>;
  setActivePipeline: (id: string | null) => void;
}

const simulateStep = (step: BuildStep): Promise<string[]> =>
  new Promise((resolve) => {
    setTimeout(() => {
      resolve([
        `$ ${step.command}`,
        `Running: ${step.name}...`,
        `✓ ${step.name} completed successfully`,
      ]);
    }, 800 + Math.random() * 1200);
  });

export const useBuildStore = create<BuildState>((set, get) => ({
  pipelines: [],
  activePipelineId: null,

  createPipeline: (name, steps) => {
    const pipeline: BuildPipeline = {
      id: Date.now().toString(),
      name,
      steps: steps.map((s) => ({
        id: Math.random().toString(36).slice(2),
        ...s,
        status: 'idle',
        output: [],
      })),
      status: 'idle',
      createdAt: new Date(),
    };
    set((state) => ({ pipelines: [...state.pipelines, pipeline] }));
  },

  deletePipeline: (id) =>
    set((state) => ({
      pipelines: state.pipelines.filter((p) => p.id !== id),
      activePipelineId: state.activePipelineId === id ? null : state.activePipelineId,
    })),

  setActivePipeline: (id) => set({ activePipelineId: id }),

  runPipeline: async (id, addLog) => {
    const pipeline = get().pipelines.find((p) => p.id === id);
    if (!pipeline || pipeline.status === 'running') return;

    addLog(`Starting pipeline: ${pipeline.name}`, 'info', 'build');

    set((state) => ({
      pipelines: state.pipelines.map((p) =>
        p.id === id
          ? {
              ...p,
              status: 'running',
              lastRun: new Date(),
              steps: p.steps.map((s) => ({ ...s, status: 'idle', output: [] })),
            }
          : p
      ),
    }));

    let allPassed = true;
    const stepsSnapshot = [...pipeline.steps];

    for (const step of stepsSnapshot) {
      const start = Date.now();

      set((state) => ({
        pipelines: state.pipelines.map((p) =>
          p.id === id
            ? {
                ...p,
                steps: p.steps.map((s) =>
                  s.id === step.id ? { ...s, status: 'running' } : s
                ),
              }
            : p
        ),
      }));

      addLog(`Running step: ${step.name}`, 'info', 'build');

      try {
        const output = await simulateStep(step);
        const duration = Date.now() - start;
        output.forEach((line) => addLog(line, 'success', 'build'));

        set((state) => ({
          pipelines: state.pipelines.map((p) =>
            p.id === id
              ? {
                  ...p,
                  steps: p.steps.map((s) =>
                    s.id === step.id
                      ? { ...s, status: 'success', output, duration }
                      : s
                  ),
                }
              : p
          ),
        }));
      } catch (e: any) {
        allPassed = false;
        addLog(`Step failed: ${e.message}`, 'error', 'build');

        set((state) => ({
          pipelines: state.pipelines.map((p) =>
            p.id === id
              ? {
                  ...p,
                  status: 'failed',
                  steps: p.steps.map((s) =>
                    s.id === step.id
                      ? { ...s, status: 'failed', output: [e.message] }
                      : s
                  ),
                }
              : p
          ),
        }));
        return;
      }
    }

    const finalStatus: BuildStatus = allPassed ? 'success' : 'failed';
    addLog(
      allPassed ? `Pipeline "${pipeline.name}" succeeded` : `Pipeline "${pipeline.name}" failed`,
      allPassed ? 'success' : 'error',
      'build'
    );

    set((state) => ({
      pipelines: state.pipelines.map((p) =>
        p.id === id ? { ...p, status: finalStatus } : p
      ),
    }));
  },
}));
