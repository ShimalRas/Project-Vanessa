import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { placeCompanion, validPoint } from '../companion/geometry';
import { DesktopCompanionAvatar } from '../companion/DesktopCompanionAvatar';
import { DesktopCompanionSettings } from '../components/DesktopCompanionSettings';
import shellConfig from '../../src-tauri/tauri.conf.json';
import companionCapability from '../../src-tauri/capabilities/desktop-companion.json';

const mocks = vi.hoisted(() => ({
  native: false,
  windows: [] as unknown[],
  moved: undefined as undefined | ((event: { payload: { x: number; y: number } }) => void),
  scaled: undefined as undefined | (() => void),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => mocks.native }));
vi.mock('@tauri-apps/api/window', () => ({
  getAllWindows: () => Promise.resolve(mocks.windows),
  getCurrentWindow: () => mocks.windows[1],
  availableMonitors: () =>
    Promise.resolve([
      {
        position: { x: 0, y: 0 },
        size: { width: 1920, height: 1080 },
        workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
        scaleFactor: 1,
      },
    ]),
  primaryMonitor: () =>
    Promise.resolve({
      position: { x: 0, y: 0 },
      size: { width: 1920, height: 1080 },
      workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
      scaleFactor: 1,
    }),
}));
import {
  dragCompanion,
  hideCompanion,
  openMainWindow,
  readCompanionPosition,
  showCompanion,
  trackCompanionPosition,
} from '../companion/native';

function nativeWindow(label: string) {
  let position = { x: 0, y: 0 };
  return {
    label,
    show: vi.fn().mockResolvedValue(undefined),
    hide: vi.fn().mockResolvedValue(undefined),
    setFocus: vi.fn().mockResolvedValue(undefined),
    unminimize: vi.fn().mockResolvedValue(undefined),
    setSize: vi.fn().mockResolvedValue(undefined),
    outerSize: vi.fn().mockResolvedValue({ width: 220, height: 300 }),
    outerPosition: vi.fn(() => Promise.resolve(position)),
    setPosition: vi.fn((value: { x: number; y: number }) => {
      position = { x: value.x, y: value.y };
      return Promise.resolve();
    }),
    startDragging: vi.fn().mockResolvedValue(undefined),
    isVisible: vi.fn().mockResolvedValue(false),
    movedStop: vi.fn(),
    scaledStop: vi.fn(),
    onMoved: vi.fn(),
    onScaleChanged: vi.fn(),
  };
}

beforeEach(() => {
  localStorage.clear();
  mocks.native = false;
  mocks.windows = [];
  mocks.moved = undefined;
  mocks.scaled = undefined;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Companion work-area placement', () => {
  const primary = { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 }, scaleFactor: 1 };
  const left = {
    position: { x: -2560, y: -300 },
    size: { width: 2560, height: 1380 },
    scaleFactor: 2,
  };
  it('docks above the taskbar, preserves negative monitor origins, and applies DPI margins', () => {
    expect(placeCompanion(null, { width: 220, height: 300 }, [primary, left], primary)).toEqual({
      x: 1684,
      y: 724,
    });
    expect(
      placeCompanion({ x: -2600, y: -350 }, { width: 440, height: 600 }, [primary, left], primary),
    ).toEqual({ x: -2528, y: -268 });
    expect(
      placeCompanion({ x: -800, y: 100 }, { width: 440, height: 600 }, [primary, left], primary),
    ).toEqual({ x: -800, y: 100 });
  });
  it('recovers disconnected monitors and clamps partly offscreen positions', () => {
    expect(
      placeCompanion({ x: -2000, y: 200 }, { width: 220, height: 300 }, [primary], primary),
    ).toEqual({ x: 1684, y: 724 });
    expect(
      placeCompanion({ x: 1850, y: 1000 }, { width: 220, height: 300 }, [primary], primary),
    ).toEqual({ x: 1684, y: 724 });
    for (const point of [null, {}, { x: Infinity, y: 2 }, { x: '2', y: 3 }, { x: 1e9, y: 2 }])
      expect(validPoint(point)).toBe(false);
    expect(validPoint({ x: -500, y: -200 })).toBe(true);
  });
});

describe('Minimum native companion bridge (mocked Tauri)', () => {
  it('reuses the configured singleton through repeated show/hide without stealing focus', async () => {
    mocks.native = true;
    const main = nativeWindow('main');
    const companion = nativeWindow('vanessa-companion');
    mocks.windows = [main, companion];
    for (let i = 0; i < 3; i++) {
      await showCompanion();
      await hideCompanion();
    }
    expect(companion.show).toHaveBeenCalledTimes(3);
    expect(companion.hide).toHaveBeenCalledTimes(3);
    expect(companion.setFocus).not.toHaveBeenCalled();
    expect(readCompanionPosition()).toEqual({ x: 1684, y: 724 });
    expect(main.show).not.toHaveBeenCalled();
    await openMainWindow();
    expect(main.unminimize).toHaveBeenCalledOnce();
    expect(main.show).toHaveBeenCalledOnce();
    expect(main.setFocus).toHaveBeenCalledOnce();
    await dragCompanion();
    expect(companion.startDragging).toHaveBeenCalledOnce();
    expect(mocks.windows).toHaveLength(2);
  });
  it('does not replace a missing native window or create a browser popup', async () => {
    await expect(showCompanion()).rejects.toThrow('requires the native');
    mocks.native = true;
    await expect(showCompanion()).rejects.toThrow('no duplicate was created');
  });
  it('hides even when saving the position fails', async () => {
    mocks.native = true;
    const companion = nativeWindow('vanessa-companion');
    mocks.windows = [companion];
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage blocked');
    });
    await expect(hideCompanion()).rejects.toThrow('Storage blocked');
    expect(companion.hide).toHaveBeenCalledOnce();
  });
  it('cleans up pending position timers and event listeners', async () => {
    vi.useFakeTimers();
    mocks.native = true;
    const companion = nativeWindow('vanessa-companion');
    companion.onMoved.mockImplementation((callback) => {
      mocks.moved = callback;
      return Promise.resolve(companion.movedStop);
    });
    companion.onScaleChanged.mockImplementation((callback) => {
      mocks.scaled = callback;
      return Promise.resolve(companion.scaledStop);
    });
    mocks.windows = [companion];
    const stop = await trackCompanionPosition(vi.fn());
    mocks.moved?.({ payload: { x: 420, y: 300 } });
    stop();
    await vi.runAllTimersAsync();
    expect(companion.setPosition).not.toHaveBeenCalled();
    expect(companion.movedStop).toHaveBeenCalledOnce();
    expect(companion.scaledStop).toHaveBeenCalledOnce();
    expect(readCompanionPosition()).toEqual({ x: 420, y: 300 });
  });
});

it('keeps native-only controls unavailable in a normal browser and never calls inference', () => {
  const fetcher = vi.fn(() => {
    throw new Error('No HTTP request is allowed');
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <>
      <DesktopCompanionSettings />
      <DesktopCompanionAvatar />
    </>,
  );
  expect(screen.getByRole('button', { name: 'Show companion' })).toBeDisabled();
  expect(screen.getByText(/Browser mode cannot create/)).toBeInTheDocument();
  expect(screen.getByRole('img')).toHaveAccessibleName('Vanessa, original companion placeholder');
  act(() => screen.getByRole('img').querySelector('img')!.dispatchEvent(new Event('error')));
  expect(screen.getByRole('img').querySelector('img')).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

it('keeps exactly one hidden frameless native companion with no remote/create/shell capability', () => {
  const windows = shellConfig.app.windows.filter((window) => window.label === 'vanessa-companion');
  expect(windows).toHaveLength(1);
  expect(windows[0]).toMatchObject({
    transparent: true,
    visible: false,
    focus: false,
    decorations: false,
    shadow: false,
    resizable: false,
    skipTaskbar: true,
  });
  expect(companionCapability.windows).toEqual(['vanessa-companion']);
  expect(companionCapability).not.toHaveProperty('remote');
  expect(companionCapability.permissions.join(' ')).not.toMatch(
    /allow-create|shell:|fs:|http:|process:|opener:/,
  );
});
