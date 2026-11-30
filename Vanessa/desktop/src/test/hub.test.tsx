import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actualCoreState, NeuralCoreController, coreStates } from '../hub/neuralState';
import { normalizeAppearance } from '../appearance';
import { useApiData } from '../hub/useApiData';
import type { Api } from '../api';
afterEach(() => vi.useRealTimers());
describe('neural core reflects events', () => {
  const base = { connected: true, modelAvailable: true, active: false };
  it('prioritizes disconnected, approval, and errors over animation', () => {
    expect(actualCoreState({ ...base, connected: false, active: true, partial: 'x' })).toBe(
      'offline',
    );
    expect(actualCoreState({ ...base, approval: true, error: 'x' })).toBe('awaiting_approval');
    expect(actualCoreState({ ...base, error: 'x' })).toBe('error');
    expect(actualCoreState({ ...base, modelAvailable: false })).toBe('offline');
  });
  it.each(['thinking', 'memory_retrieval', 'tool_running'])(
    'reports real active %s stage',
    (stage) => {
      expect(actualCoreState({ ...base, active: true, stage, partial: 'earlier text' })).toBe(
        stage,
      );
    },
  );
  it('does not invent thinking before an inference event', () => {
    expect(actualCoreState({ ...base, active: true })).toBe('initializing');
    expect(actualCoreState({ ...base, active: true, partial: 'hello' })).toBe('responding');
    expect(coreStates).toHaveLength(11);
  });
  it('bounds completion pulse and disposes its timer', () => {
    vi.useFakeTimers();
    const controller = new NeuralCoreController();
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.update({ ...base, completionKey: 'one' });
    expect(controller.getSnapshot()).toBe('task_completed');
    vi.advanceTimersByTime(1500);
    expect(controller.getSnapshot()).toBe('standby');
    controller.update({ ...base, completionKey: 'two' });
    controller.update({ ...base, active: true, stage: 'thinking' });
    expect(controller.getSnapshot()).toBe('thinking');
    controller.dispose();
    const calls = listener.mock.calls.length;
    vi.runAllTimers();
    expect(listener).toHaveBeenCalledTimes(calls);
  });
});
it('migrates only compatible appearance settings and rejects retired/invalid fields', () => {
  const value = normalizeAppearance({
    theme: 'rose',
    textSize: 'large',
    avatar: 'private.png',
    telemetryInterval: 0,
    quality: 'low',
  });
  expect(value.theme).toBe('rose');
  expect(value.textSize).toBe('large');
  expect(value.telemetryInterval).toBe(10);
  expect(value).not.toHaveProperty('avatar');
  expect(normalizeAppearance({ telemetryInterval: '30' }).telemetryInterval).toBe(30);
});
it('polls sequentially, aborts on cleanup, and prevents stale results', async () => {
  let resolve!: (value: string) => void;
  let signal: AbortSignal | undefined;
  const get = vi.fn((_path: string, abort: AbortSignal) => {
    signal = abort;
    return new Promise<string>((r) => (resolve = r));
  });
  const api = { get } as unknown as Api;
  const { result, unmount } = renderHook(() =>
    useApiData<string>(api, '/hub/telemetry', { interval: 5 }),
  );
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  unmount();
  expect(signal?.aborted).toBe(true);
  await act(async () => resolve('stale'));
  expect(result.current.value).toBeNull();
});
