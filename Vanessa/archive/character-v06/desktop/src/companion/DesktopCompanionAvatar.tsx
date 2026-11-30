import defaults from '../../../config/desktop-companion.json';
import { resolveAvatarAsset, visualProfile } from '../visualIdentity';
import { useState } from 'react';

// Stage B intentionally stays static until the real native window is verified.
// Later forms/expressions can reuse the v0.5 registry without any model calls.
export function DesktopCompanionAvatar() {
  const [failed, setFailed] = useState(false);
  const source = resolveAvatarAsset(defaults.placeholder_asset_path);
  return (
    <span
      className="desktop-character"
      role="img"
      aria-label={`${visualProfile.name}, original companion placeholder`}
    >
      {source && !failed ? (
        <img
          src={source}
          alt=""
          aria-hidden="true"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="desktop-monogram" aria-hidden="true">
          V
        </span>
      )}
    </span>
  );
}
