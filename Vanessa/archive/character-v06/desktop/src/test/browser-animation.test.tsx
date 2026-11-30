import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  avatarManifest,
  characterStates,
  characterWarnings,
  motionFor,
  validateAvatarManifest,
} from '../browser-companion/manifest';
import { VanessaAnimationController } from '../browser-companion/VanessaAnimationController';
import { CharacterAvatar } from '../browser-companion/CharacterAvatar';
import {
  defaultCompanionPreferences,
  normalizeCompanionPreferences,
} from '../browser-companion/preferences';
afterEach(() => {
  vi.useRealTimers();
});
describe('Canonical character', () => {
  it('validates the local master and rejects missing assets or registration', () => {
    expect(characterWarnings).toEqual([]);
    expect(
      validateAvatarManifest({ ...avatarManifest, default_image: '/avatars/missing.svg' }),
    ).not.toEqual([]);
    expect(
      validateAvatarManifest({ ...avatarManifest, asset_paths: ['https://example.com/x.png'] }),
    ).not.toEqual([]);
    expect(
      validateAvatarManifest({ ...avatarManifest, frame_size: { width: 1, height: 1 } }),
    ).not.toEqual([]);
    expect(validateAvatarManifest(null)).not.toEqual([]);
  });
  it('preserves the identical master across every presentation state', () => {
    const { container, rerender } = render(
      <CharacterAvatar animation={{ state: 'idle', motion: 'breathe', sequence: 0 }} />,
    );
    const original = container.querySelector('img')?.src;
    characterStates.forEach((state, sequence) => {
      rerender(<CharacterAvatar animation={{ state, motion: motionFor(state), sequence }} />);
      expect(container.querySelector('img')?.src).toBe(original);
      expect(container.querySelector('button')).toHaveAttribute('data-character', 'vanessa');
    });
    expect(avatarManifest.available_expressions).toEqual(['neutral']);
    expect(motionFor('blink')).toBe('still');
    expect(motionFor('wave')).toBe('still');
  });
  it('uses an accessible fallback after a real asset load failure', () => {
    const { container } = render(
      <CharacterAvatar animation={{ state: 'idle', motion: 'still', sequence: 0 }} />,
    );
    fireEvent.error(container.querySelector('img')!);
    expect(screen.getByRole('img', { name: 'Vanessa character unavailable' })).toBeVisible();
    expect(container.querySelector('img')).toBeNull();
  });
  it('disambiguates single and double clicks and cancels pending callbacks on unmount', () => {
    vi.useFakeTimers();
    const react = vi.fn(),
      back = vi.fn();
    const { unmount } = render(
      <CharacterAvatar
        animation={{ state: 'idle', motion: 'still', sequence: 0 }}
        onReact={react}
        onReturn={back}
      />,
    );
    const button = screen.getByRole('button');
    fireEvent.click(button, { detail: 1 });
    act(() => vi.advanceTimersByTime(240));
    expect(react).toHaveBeenCalledTimes(1);
    fireEvent.click(button, { detail: 1 });
    fireEvent.click(button, { detail: 2 });
    fireEvent.doubleClick(button);
    act(() => vi.advanceTimersByTime(240));
    expect(react).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
    fireEvent.click(button, { detail: 1 });
    unmount();
    vi.runAllTimers();
    expect(react).toHaveBeenCalledTimes(1);
  });
  it('normalizes preferences and strips arbitrary input', () => {
    expect(
      normalizeCompanionPreferences({ token: 'private', size: 'huge', enabled: 'yes' }),
    ).toEqual(defaultCompanionPreferences);
    expect(normalizeCompanionPreferences({ bubbles: 'off', reducedMotion: true }).bubbles).toBe(
      'off',
    );
  });
});
describe('VanessaAnimationController', () => {
  it('enforces priorities and resumes conversation state after an interaction', () => {
    vi.useFakeTimers();
    const c = new VanessaAnimationController(() => 0);
    c.configure({ idleAnimation: true, reducedMotion: false });
    c.setContext('thinking');
    expect(c.request('notification', 'notification')).toBe(false);
    expect(c.request('happy', 'interaction', 1000)).toBe(true);
    c.setContext('thinking');
    expect(c.request('look_left', 'ambient')).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(c.getSnapshot().state).toBe('thinking');
    c.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('schedules bounded ambient tilts and never needs model requests', () => {
    vi.useFakeTimers();
    const c = new VanessaAnimationController(() => 0);
    const network = vi.spyOn(globalThis, 'fetch');
    c.configure({ idleAnimation: true, reducedMotion: false });
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(8000);
    expect(c.getSnapshot().state).toBe('look_left');
    vi.advanceTimersByTime(1500);
    expect(c.getSnapshot().state).toBe('idle');
    expect(vi.getTimerCount()).toBe(1);
    expect(network).not.toHaveBeenCalled();
    c.dispose();
    network.mockRestore();
  });
  it('cancels superseded playback and fires completion once', () => {
    vi.useFakeTimers();
    const c = new VanessaAnimationController(),
      first = vi.fn(),
      second = vi.fn();
    c.request('happy', 'interaction', 1000, first);
    c.request('playful', 'interaction', 1000, second);
    expect(first).toHaveBeenCalledExactlyOnceWith('cancelled');
    vi.advanceTimersByTime(1000);
    expect(second).toHaveBeenCalledExactlyOnceWith('completed');
    c.dispose();
  });
  it('pauses all timers while hidden and cleans up subscriptions', () => {
    vi.useFakeTimers();
    const c = new VanessaAnimationController(() => 0);
    const listener = vi.fn();
    const off = c.subscribe(listener);
    c.configure({ idleAnimation: true, reducedMotion: false });
    c.pause(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(c.getSnapshot().motion).toBe('still');
    expect(c.request('happy', 'interaction')).toBe(false);
    c.pause(false);
    expect(vi.getTimerCount()).toBe(1);
    off();
    const calls = listener.mock.calls.length;
    c.dispose();
    vi.advanceTimersByTime(30000);
    expect(listener).toHaveBeenCalledTimes(calls);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('honors reduced motion and disabled idle behavior', () => {
    vi.useFakeTimers();
    const c = new VanessaAnimationController();
    c.configure({ idleAnimation: true, reducedMotion: true });
    expect(vi.getTimerCount()).toBe(0);
    c.request('happy', 'interaction');
    expect(c.getSnapshot().motion).toBe('still');
    c.cancel();
    c.configure({ idleAnimation: false, reducedMotion: false });
    expect(vi.getTimerCount()).toBe(0);
    expect(c.getSnapshot().motion).toBe('still');
    c.dispose();
  });
});
