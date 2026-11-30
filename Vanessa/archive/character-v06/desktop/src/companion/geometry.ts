export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface WorkArea {
  position: Point;
  size: Size;
  scaleFactor: number;
}

export function validPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const point = value as Point;
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Math.abs(point.x) < 10_000_000 &&
    Math.abs(point.y) < 10_000_000
  );
}

export function placeCompanion(
  desired: Point | null,
  size: Size,
  monitors: WorkArea[],
  primary: WorkArea,
  marginLogical = 16,
): Point {
  // Tauri reports work areas and outer sizes in physical pixels, including
  // negative monitor origins. Convert only the comfortable margin from DIP.
  const overlap = (area: WorkArea) =>
    desired
      ? Math.max(
          0,
          Math.min(desired.x + size.width, area.position.x + area.size.width) -
            Math.max(desired.x, area.position.x),
        ) *
        Math.max(
          0,
          Math.min(desired.y + size.height, area.position.y + area.size.height) -
            Math.max(desired.y, area.position.y),
        )
      : 0;
  const best = monitors.reduce<WorkArea | null>(
    (current, area) => (overlap(area) > (current ? overlap(current) : 0) ? area : current),
    null,
  );
  const area = best ?? primary;
  const margin = Math.max(0, Math.round(marginLogical * area.scaleFactor));
  const left = area.position.x + Math.min(margin, Math.max(0, (area.size.width - size.width) / 2));
  const top = area.position.y + Math.min(margin, Math.max(0, (area.size.height - size.height) / 2));
  const right = Math.max(left, area.position.x + area.size.width - size.width - margin);
  const bottom = Math.max(top, area.position.y + area.size.height - size.height - margin);
  const position = best && desired ? desired : { x: right, y: bottom };
  return {
    x: Math.round(Math.min(right, Math.max(left, position.x))),
    y: Math.round(Math.min(bottom, Math.max(top, position.y))),
  };
}
