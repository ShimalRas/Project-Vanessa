import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Avatar } from '../components/Avatar';
import { VisualSettings } from '../components/VisualSettings';
import { defaultAppearance, readAppearance, saveAppearance } from '../appearance';
import {
  avatarCandidates,
  expressionStates,
  resolveAvatarAsset,
  themePresets,
  visualConfigWarnings,
  visualProfile,
} from '../visualIdentity';
import type { VisualProfile } from '../visualIdentity';

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Local avatar assets', () => {
  it('loads a bundled portrait and switches between all eight expression slots', () => {
    expect(visualConfigWarnings).toEqual([]);
    const { container, rerender } = render(<Avatar size="portrait" />);
    const neutral = container.querySelector('img')!.getAttribute('src');
    expect(neutral).toBe(resolveAvatarAsset(visualProfile.portrait_asset_path));
    expect(screen.getByRole('img')).toHaveAccessibleName('Vanessa avatar, idle presentation');
    for (const state of expressionStates) {
      rerender(<Avatar size="portrait" state={state} />);
      expect(screen.getByRole('img')).toHaveAttribute('data-expression', state);
      expect(container.querySelector('img')).toHaveAttribute(
        'src',
        avatarCandidates(visualProfile, state, 'portrait')[0],
      );
    }
    rerender(<Avatar state="playful" />);
    expect(container.querySelector('img')!.getAttribute('src')).not.toBe(neutral);
    // Legacy v0.4 inputs retain their accessible names and map to v0.5 states.
    rerender(<Avatar state="thinking" />);
    expect(screen.getByRole('img')).toHaveAttribute('data-expression', 'thoughtful');
  });

  it('falls back from failed expression art to base portrait, then accessible monogram', () => {
    const { container, rerender } = render(<Avatar state="playful" />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      resolveAvatarAsset(visualProfile.portrait_asset_path),
    );
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('img')).toHaveAttribute('data-fallback', 'monogram');
    expect(screen.getByRole('img')).toHaveAccessibleName('Vanessa avatar, playful presentation');
    // An independent, healthy expression remains available after another fails.
    rerender(<Avatar state="thoughtful" />);
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      resolveAvatarAsset('/avatars/vanessa-thoughtful.svg'),
    );
  });

  it.each([
    'https://cloud.example/private.png',
    '//cloud.example/private.png',
    'http://127.0.0.1:9999/track.png',
    'data:image/svg+xml,<svg/>',
    '/avatars/../private.svg',
    '/avatars/%2e%2e/private.svg',
    '/avatars/vanessa-portrait.svg?private=message',
    '/avatars/vanessa-portrait.svg#fragment',
    '/avatars/vanessa-portrait.svg/extra',
    '/avatars\\vanessa-portrait.svg',
    '/avatars/missing.png',
    null,
  ])('rejects an unbundled or unsafe image source before DOM assignment: %s', (path) => {
    const fetcher = vi.fn(() => {
      throw new Error('Unexpected outbound request');
    });
    vi.stubGlobal('fetch', fetcher);
    expect(resolveAvatarAsset(path)).toBeNull();
    const identity: VisualProfile = {
      ...visualProfile,
      portrait_asset_path: path,
      expression_variants: {
        ...visualProfile.expression_variants,
        idle: { ...visualProfile.expression_variants.idle, portrait_asset_path: path },
      },
    };
    const { container } = render(<Avatar profile={identity} />);
    expect(container.querySelector('img')).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('supports future forms with expression/base/portrait fallback without a floating window', () => {
    const { container, rerender } = render(<Avatar mode="chibi" />);
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      resolveAvatarAsset('/avatars/vanessa-companion-placeholder.svg'),
    );
    rerender(<Avatar mode="chibi" profile={{ ...visualProfile, chibi_asset_path: null }} />);
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      resolveAvatarAsset(visualProfile.portrait_asset_path),
    );
    const identity = { ...visualProfile, full_body_asset_path: '/avatars/vanessa-thoughtful.svg' };
    rerender(<Avatar mode="full-body" profile={identity} />);
    expect(screen.getByRole('img')).toHaveAttribute('data-display-mode', 'full-body');
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      resolveAvatarAsset(identity.full_body_asset_path),
    );
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      resolveAvatarAsset(visualProfile.portrait_asset_path),
    );
  });
});

describe('Visual preferences', () => {
  it('migrates old preferences and recovers from malformed or untrusted storage', () => {
    localStorage.setItem(
      'vanessa-appearance',
      JSON.stringify({ theme: 'rose', textSize: 'large' }),
    );
    expect(readAppearance()).toEqual({ ...defaultAppearance, theme: 'rose', textSize: 'large' });
    for (const bad of [
      '{',
      'null',
      '[]',
      '42',
      '{"theme":"cloud","avatarSize":"huge","avatarVisible":"no"}',
    ]) {
      localStorage.setItem('vanessa-appearance', bad);
      expect(readAppearance()).toEqual(defaultAppearance);
    }
    saveAppearance({ ...defaultAppearance, token: 'private-sentinel' } as never);
    expect(localStorage.getItem('vanessa-appearance')).not.toContain('private-sentinel');
  });

  it('wires settings, preview, visibility, size, theme, and persistence together', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Avatar size="large" />
        <VisualSettings />
      </>,
    );
    const settings = within(screen.getByRole('region', { name: 'Visual identity settings' }));
    await user.selectOptions(settings.getByLabelText('Expression preview'), 'playful');
    expect(settings.getByRole('img')).toHaveAttribute('data-expression', 'playful');
    await user.click(settings.getByRole('checkbox', { name: /Show Vanessa/ }));
    expect(screen.getAllByRole('img')).toHaveLength(1); // Settings preview stays available.
    await user.selectOptions(settings.getByLabelText('Avatar size'), 'large');
    expect(settings.getByRole('img')).toHaveClass('avatar-size-large');
    await user.click(settings.getByRole('button', { name: 'Quiet rose' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'rose');
    expect(document.documentElement.style.getPropertyValue('--base')).toBe(
      themePresets.rose.colors.base,
    );
    expect(readAppearance()).toMatchObject({
      avatarVisible: false,
      avatarSize: 'large',
      theme: 'rose',
    });
    await user.click(settings.getByRole('button', { name: 'Reset visual preferences' }));
    expect(readAppearance()).toEqual(defaultAppearance);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(settings.queryByLabelText('Display mode')).not.toBeInTheDocument();
  });

  it('applies cross-window changes and reports storage failures without losing the preview', async () => {
    render(<VisualSettings />);
    localStorage.setItem(
      'vanessa-appearance',
      JSON.stringify({ ...defaultAppearance, avatarSize: 'small' }),
    );
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'vanessa-appearance' })));
    expect(screen.getByLabelText('Avatar size')).toHaveValue('small');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    await userEvent.selectOptions(screen.getByLabelText('Avatar size'), 'large');
    expect(screen.getByRole('alert')).toHaveTextContent('Appearance changed for this window');
    expect(screen.getByRole('img')).toHaveClass('avatar-size-large');
    expect(screen.getByLabelText('Avatar size')).toHaveValue('large');
    expect(readAppearance().avatarSize).toBe('large');
    vi.restoreAllMocks();
    act(() => saveAppearance(defaultAppearance));
  });
});
