import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actualCoreState, NeuralCoreController, coreStates } from '../hub/neuralState';
import { normalizeAppearance } from '../appearance';
import { useApiData } from '../hub/useApiData';
import type { Api } from '../api';
import { hologramStateForCore, hologramStates } from '../hub/hologramState';
import { createHolographicScene, loadLocalAvatar } from '../hub/holographicScene';
import { HubAppearanceSettings } from '../hub/HubAppearanceSettings';
import * as THREE from 'three';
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
describe('holographic state mapping', () => {
  it('covers actual run states without labeling preparation or failures as inference', () => {
    expect(hologramStateForCore('initializing', false, false)).toBe('preparing');
    expect(hologramStateForCore('thinking', false, false)).toBe('thinking');
    expect(hologramStateForCore('thinking', false, true)).toBe('working');
    expect(hologramStateForCore('standby', false, true)).toBe('working');
    expect(hologramStateForCore('responding', false, true)).toBe('responding');
    expect(hologramStateForCore('tool_running', false, true)).toBe('executing_tool');
    expect(hologramStateForCore('awaiting_approval', false, false)).toBe('warning');
    expect(hologramStateForCore('error', false, false)).toBe('error');
    expect(hologramStateForCore('standby', true, false)).toBe('listening');
    expect(hologramStateForCore('standby', false, false)).toBe('idle');
    expect(hologramStates).toContain('greeting');
    expect(hologramStates).toContain('success');
    expect(hologramStates).toContain('offline');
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
it('normalizes and persists hologram rendering preferences', () => {
  localStorage.clear();
  const defaults = normalizeAppearance({});
  expect(defaults.avatarVisible).toBe(true);
  expect(defaults.quality).toBe('balanced');
  expect(
    normalizeAppearance({
      quality: 'high',
      particleDensity: 'high',
      holographicIntensity: 3,
      avatarVisible: false,
    }),
  ).toMatchObject({
    quality: 'high',
    particleDensity: 'high',
    holographicIntensity: 1.2,
    avatarVisible: false,
  });

  render(<HubAppearanceSettings />);
  fireEvent.change(screen.getByLabelText('Rendering quality'), { target: { value: 'high' } });
  fireEvent.change(screen.getByLabelText('Holographic intensity'), { target: { value: '110' } });
  expect(JSON.parse(localStorage.getItem('vanessa-appearance') ?? '{}')).toMatchObject({
    quality: 'high',
    holographicIntensity: 1.1,
  });
});
it('creates and disposes an animated procedural 3D bust without requiring WebGL', () => {
  const world = createHolographicScene();
  const avatar = world.scene.getObjectByName('Vanessa procedural hologram');
  expect(avatar).toBeDefined();
  world.setSize(300, 400);
  expect(world.camera.aspect).toBe(0.75);
  world.update({
    state: 'listening',
    pointer: new THREE.Vector2(0.4, -0.3),
    intensity: 0.8,
    animationIntensity: 0.55,
    particleCount: 12,
    particlesEnabled: true,
    hudEffects: true,
    avatarVisible: false,
    reducedMotion: true,
    time: 0,
    delta: 0,
  });
  expect(avatar?.visible).toBe(false);
  world.dispose();
});
it('rejects remote and non-GLB avatar sources before loading', async () => {
  await expect(loadLocalAvatar('https://example.com/avatar.glb')).rejects.toThrow(
    'local Vanessa Hub origin',
  );
  await expect(loadLocalAvatar('/models/avatar.gltf')).rejects.toThrow('binary GLB format');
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
