import { isTauri } from '@tauri-apps/api/core';
import { LogicalSize, PhysicalPosition } from '@tauri-apps/api/dpi';
import {
  availableMonitors,
  getAllWindows,
  getCurrentWindow,
  primaryMonitor,
} from '@tauri-apps/api/window';
import type { Window as NativeWindow } from '@tauri-apps/api/window';
import settings from '../../../config/desktop-companion.json';
import { placeCompanion, validPoint } from './geometry';
import type { Point, WorkArea } from './geometry';

export const companionLabel = settings.label;
const positionKey = 'vanessa-companion-position';
export const nativeCompanionAvailable = () => isTauri();

async function namedWindow(label: string): Promise<NativeWindow> {
  if (!isTauri()) throw new Error('Desktop Companion requires the native Tauri application.');
  const target = (await getAllWindows()).find((window) => window.label === label);
  if (!target)
    throw new Error('The native window is unavailable. Restart Vanessa; no duplicate was created.');
  return target;
}

export function readCompanionPosition(): Point | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(positionKey) ?? 'null');
    return validPoint(saved) ? { x: saved.x, y: saved.y } : null;
  } catch {
    return null;
  }
}
function savePosition(point: Point) {
  localStorage.setItem(
    positionKey,
    JSON.stringify({ x: Math.round(point.x), y: Math.round(point.y) }),
  );
}

async function positionWindow(target: NativeWindow, desired: Point | null) {
  const [monitors, primary] = await Promise.all([availableMonitors(), primaryMonitor()]);
  if (!primary) throw new Error('No primary monitor work area is available.');
  const area = (monitor: typeof primary): WorkArea => ({
    ...monitor.workArea,
    scaleFactor: monitor.scaleFactor,
  });
  // Logical dimensions scale with WebView2 DPI. Re-clamp after moving because
  // crossing a monitor can change the physical outer dimensions.
  await target.setSize(new LogicalSize(settings.width, settings.height));
  for (let attempt = 0; attempt < 2; attempt++) {
    const size = await target.outerSize();
    const position = placeCompanion(
      desired,
      size,
      monitors.map(area),
      area(primary),
      settings.work_area_margin,
    );
    const current = await target.outerPosition();
    if (current.x !== position.x || current.y !== position.y)
      await target.setPosition(new PhysicalPosition(position.x, position.y));
    desired = position;
  }
  const position = await target.outerPosition();
  savePosition(position);
}

export async function showCompanion(reset = false) {
  const target = await namedWindow(companionLabel);
  await positionWindow(target, reset ? null : readCompanionPosition());
  await target.show(); // Deliberately no setFocus: showing must not steal typing.
}
export async function hideCompanion() {
  const target = await namedWindow(companionLabel);
  // Dismissal must keep working even when local preference storage is blocked.
  try {
    savePosition(await target.outerPosition());
  } finally {
    await target.hide();
  }
}
export async function openMainWindow() {
  const main = await namedWindow('main');
  await main.unminimize();
  await main.show();
  await main.setFocus(); // Only an explicit Open Vanessa action calls this.
}
export async function companionIsVisible() {
  return isTauri() ? (await namedWindow(companionLabel)).isVisible() : false;
}
export async function dragCompanion() {
  if (!isTauri()) throw new Error('Dragging requires the native Tauri application.');
  const current = getCurrentWindow();
  if (current.label !== companionLabel) throw new Error('Drag is restricted to the companion.');
  await current.startDragging();
}

export async function trackCompanionPosition(onError: (message: string) => void) {
  const target = await namedWindow(companionLabel);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let lastPosition: Point | null = null;
  const unlisten: Array<() => void> = [];
  const settle = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (disposed) return;
      void target
        .outerPosition()
        .then((position) => positionWindow(target, position))
        .catch(() => {
          if (!disposed) onError('Could not save or recover the desktop position.');
        });
    }, 250);
  };
  const cleanup = () => {
    disposed = true;
    clearTimeout(timer);
    unlisten.forEach((stop) => stop());
    if (lastPosition) {
      try {
        savePosition(lastPosition);
      } catch {
        /* Explicit show reports storage errors. */
      }
    }
  };
  try {
    unlisten.push(
      await target.onMoved((event) => {
        lastPosition = event.payload;
        settle();
      }),
    );
    unlisten.push(await target.onScaleChanged(settle));
  } catch (error) {
    cleanup();
    throw error;
  }
  return cleanup;
}
