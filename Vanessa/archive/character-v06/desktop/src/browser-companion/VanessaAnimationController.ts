import { motionFor } from './manifest';
import type { CharacterState, Motion } from './manifest';
type Source = 'ambient' | 'notification' | 'conversation' | 'interaction';
const priority: Record<Source, number> = {
  ambient: 1,
  notification: 2,
  conversation: 3,
  interaction: 4,
};
export interface AnimationSnapshot {
  state: CharacterState;
  motion: Motion;
  sequence: number;
}
export interface AnimationOptions {
  idleAnimation: boolean;
  reducedMotion: boolean;
}
/** Presentation only: no provider, DOM, persistence, or network dependency. */
export class VanessaAnimationController {
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ambient: ReturnType<typeof setTimeout> | undefined;
  private source: Source = 'ambient';
  private context: CharacterState = 'idle';
  private paused = false;
  private disposed = false;
  private callback?: (result: 'completed' | 'cancelled') => void;
  private options: AnimationOptions = { idleAnimation: true, reducedMotion: false };
  private snapshot: AnimationSnapshot = { state: 'idle', motion: 'breathe', sequence: 0 };
  constructor(private random: () => number = Math.random) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  configure(options: AnimationOptions) {
    if (this.disposed) return;
    this.options = options;
    this.emit(this.snapshot.state);
    this.schedule();
  }
  private emit(state: CharacterState) {
    const motion =
      this.paused || this.options.reducedMotion || (state === 'idle' && !this.options.idleAnimation)
        ? 'still'
        : motionFor(state);
    this.snapshot = { state, motion, sequence: this.snapshot.sequence + 1 };
    this.listeners.forEach((listener) => listener());
  }
  private clearPlayback(result: 'completed' | 'cancelled') {
    clearTimeout(this.timer);
    this.timer = undefined;
    const callback = this.callback;
    this.callback = undefined;
    callback?.(result);
  }
  setContext(state: 'idle' | 'thinking' | 'chat_open') {
    if (this.disposed) return;
    this.context = state;
    if (this.source !== 'interaction') {
      this.clearPlayback('cancelled');
      this.source = state === 'idle' ? 'ambient' : 'conversation';
      this.emit(state);
    }
    this.schedule();
  }
  request(
    state: CharacterState,
    source: Source,
    duration = 1800,
    onComplete?: (result: 'completed' | 'cancelled') => void,
  ): boolean {
    if (this.disposed || this.paused || priority[source] < priority[this.source]) return false;
    this.clearPlayback('cancelled');
    clearTimeout(this.ambient);
    this.ambient = undefined;
    this.source = source;
    this.callback = onComplete;
    this.emit(state);
    this.timer = setTimeout(
      () => {
        this.clearPlayback('completed');
        this.source = this.context === 'idle' ? 'ambient' : 'conversation';
        this.emit(this.context);
        this.schedule();
      },
      Math.max(100, Math.min(duration, 10000)),
    );
    return true;
  }
  cancel() {
    if (this.disposed) return;
    this.clearPlayback('cancelled');
    this.source = this.context === 'idle' ? 'ambient' : 'conversation';
    this.emit(this.context);
    this.schedule();
  }
  pause(value: boolean) {
    if (this.disposed || value === this.paused) return;
    this.paused = value;
    this.cancel();
  }
  private schedule() {
    clearTimeout(this.ambient);
    this.ambient = undefined;
    if (
      this.disposed ||
      this.paused ||
      !this.options.idleAnimation ||
      this.options.reducedMotion ||
      this.snapshot.state !== 'idle'
    )
      return;
    this.ambient = setTimeout(
      () => {
        this.ambient = undefined;
        this.request(this.random() < 0.5 ? 'look_left' : 'look_right', 'ambient', 1500);
      },
      8000 + Math.max(0, Math.min(1, this.random())) * 12000,
    );
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clearPlayback('cancelled');
    clearTimeout(this.ambient);
    this.ambient = undefined;
    this.listeners.clear();
  }
}
