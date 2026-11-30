export const coreStates = [
  'offline',
  'initializing',
  'standby',
  'thinking',
  'memory_retrieval',
  'responding',
  'tool_running',
  'awaiting_approval',
  'task_completed',
  'warning',
  'error',
] as const;
export type CoreState = (typeof coreStates)[number];
export interface CoreInput {
  connected: boolean;
  modelAvailable: boolean;
  connecting?: boolean;
  active: boolean;
  partial?: string;
  stage?: string;
  approval?: boolean;
  error?: string;
  completionKey?: string;
  tool?: string;
}
export function actualCoreState(i: CoreInput): CoreState {
  if (i.connecting) return 'initializing';
  if (!i.connected) return 'offline';
  if (i.approval) return 'awaiting_approval';
  if (i.error) return 'error';
  if (i.active) {
    if (
      ['thinking', 'memory_retrieval', 'tool_running', 'responding', 'initializing'].includes(
        i.stage ?? '',
      )
    )
      return i.stage as CoreState;
    return i.partial ? 'responding' : 'initializing';
  }
  return i.modelAvailable ? 'standby' : 'offline';
}
/** Generic bounded completion lifecycle, separated from animation, networking and identity. */
export class NeuralCoreController {
  private input: CoreInput = { connected: false, modelAvailable: false, active: false };
  private value: CoreState = 'offline';
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private completion = '';
  private disposed = false;
  getSnapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private emit(state: CoreState) {
    if (state === this.value) return;
    this.value = state;
    this.listeners.forEach((f) => f());
  }
  update(input: CoreInput) {
    if (this.disposed) return;
    this.input = input;
    const state = actualCoreState(input);
    if (input.completionKey && input.completionKey !== this.completion) {
      this.completion = input.completionKey;
      if (state === 'standby') {
        clearTimeout(this.timer);
        this.emit('task_completed');
        this.timer = setTimeout(() => {
          this.timer = undefined;
          this.emit(actualCoreState(this.input));
        }, 1500);
        return;
      }
    }
    if (state !== 'standby' || !this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.emit(state);
    }
  }
  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    this.listeners.clear();
  }
}
export const coreLabels: Record<CoreState, string> = {
  offline: 'Local model unavailable',
  initializing: 'Preparing local request',
  standby: 'Ready when you are',
  thinking: 'Local inference in progress',
  memory_retrieval: 'Retrieving local memory',
  responding: 'Streaming local response',
  tool_running: 'Running an authorized tool',
  awaiting_approval: 'Your approval is required',
  task_completed: 'Response completed',
  warning: 'Attention required',
  error: 'Local request failed',
};
