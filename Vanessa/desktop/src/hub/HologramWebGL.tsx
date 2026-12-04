import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import vanessaHologram from '../assets/avatars/vanessa-hologram.svg';
import { useAppearance } from '../appearance';
import { createHolographicScene, loadLocalAvatar, type HologramControls } from './holographicScene';
import { hologramStateLabels } from './hologramState';
import type { HologramState } from './hologramState';

type RendererStatus = 'starting' | 'active' | 'unsupported' | 'lost' | 'error';

interface RenderMetrics {
  status: RendererStatus;
  fps: number;
  frameMs: number;
  model: 'procedural' | 'local asset';
  issue: string;
}

const qualityProfiles = {
  high: { pixelRatio: 1.65, fps: 60, antialias: true, particles: 48 },
  balanced: { pixelRatio: 1.15, fps: 30, antialias: false, particles: 24 },
  low: { pixelRatio: 0.8, fps: 20, antialias: false, particles: 8 },
} as const;

export function HologramWebGL({ state, modelUrl }: { state: HologramState; modelUrl?: string }) {
  const appearance = useAppearance();
  const figure = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderFrame = useRef<() => void>(() => {});
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);
  const [metrics, setMetrics] = useState<RenderMetrics>({
    status: 'starting',
    fps: 0,
    frameMs: 0,
    model: modelUrl ? 'local asset' : 'procedural',
    issue: '',
  });
  const reducedMotion = appearance.reducedMotion || systemReducedMotion;
  const controls = useRef<Omit<HologramControls, 'time' | 'delta'>>({
    state,
    pointer: new THREE.Vector2(),
    intensity: appearance.holographicIntensity,
    animationIntensity:
      appearance.animationIntensity === 'high'
        ? 1.5
        : appearance.animationIntensity === 'normal'
          ? 1
          : 0.55,
    particleCount: Math.min(
      appearance.particleDensity === 'high' ? 48 : appearance.particleDensity === 'low' ? 8 : 24,
      qualityProfiles[appearance.quality].particles,
    ),
    particlesEnabled: appearance.particles,
    hudEffects: appearance.hudEffects,
    avatarVisible: appearance.avatarVisible,
    reducedMotion,
  });
  controls.current = {
    ...controls.current,
    state,
    intensity: appearance.holographicIntensity,
    animationIntensity:
      appearance.animationIntensity === 'high'
        ? 1.5
        : appearance.animationIntensity === 'normal'
          ? 1
          : 0.55,
    particleCount: Math.min(
      appearance.particleDensity === 'high' ? 48 : appearance.particleDensity === 'low' ? 8 : 24,
      qualityProfiles[appearance.quality].particles,
    ),
    particlesEnabled: appearance.particles,
    hudEffects: appearance.hudEffects,
    avatarVisible: appearance.avatarVisible,
    reducedMotion,
  };

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const host = figure.current;
    const target = canvas.current;
    if (!host || !target) return;
    const pointerSurface = host.parentElement ?? host;
    setMetrics((current) => ({ ...current, status: 'starting', issue: '' }));

    if (
      typeof window.WebGLRenderingContext === 'undefined' &&
      typeof window.WebGL2RenderingContext === 'undefined'
    ) {
      setMetrics((current) => ({
        ...current,
        status: 'unsupported',
        issue: 'WebGL is unavailable; showing the local hologram artwork.',
      }));
      return;
    }

    const profile = qualityProfiles[appearance.quality];
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: target,
        alpha: true,
        antialias: profile.antialias,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false,
      });
    } catch (cause) {
      setMetrics((current) => ({
        ...current,
        status: 'error',
        issue:
          cause instanceof Error
            ? `WebGL could not start: ${cause.message}`
            : 'WebGL could not start; showing the local hologram artwork.',
      }));
      return;
    }

    let world: ReturnType<typeof createHolographicScene>;
    try {
      world = createHolographicScene();
    } catch (cause) {
      renderer.dispose();
      setMetrics((current) => ({
        ...current,
        status: 'error',
        issue:
          cause instanceof Error
            ? `The holographic scene could not be created: ${cause.message}`
            : 'The holographic scene could not be created; showing local artwork.',
      }));
      return;
    }
    let frame = 0;
    let lastFrameAt = 0;
    let lastMetricsAt = performance.now();
    let frameCount = 0;
    let elapsed = 0;
    let hasRendered = false;
    let intersecting = true;
    let disposed = false;
    let activeAction: 'running' | 'stopped' = 'stopped';
    const pointer = controls.current.pointer;

    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatio));

    function sizeRenderer() {
      const bounds = figure.current?.getBoundingClientRect();
      if (!bounds) return;
      const width = Math.max(1, Math.round(bounds.width));
      const height = Math.max(1, Math.round(bounds.height));
      renderer.setSize(width, height, false);
      world.setSize(width, height);
    }

    function canRender() {
      return (
        !disposed &&
        intersecting &&
        document.visibilityState !== 'hidden' &&
        controls.current.avatarVisible
      );
    }

    function stop() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      activeAction = 'stopped';
    }

    function draw(now: number) {
      frame = 0;
      if (!canRender()) {
        activeAction = 'stopped';
        return;
      }

      const options = controls.current;
      const interval = options.reducedMotion ? 0 : 1000 / profile.fps;
      if (interval && now - lastFrameAt < interval) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const delta = lastFrameAt ? Math.min((now - lastFrameAt) / 1000, 0.05) : 0;
      lastFrameAt = now;
      if (!options.reducedMotion) elapsed += delta;
      let frameMs: number;
      try {
        world.update({ ...options, pointer, time: elapsed, delta });
        const started = performance.now();
        renderer.render(world.scene, world.camera);
        frameMs = performance.now() - started;
      } catch (cause) {
        stop();
        setMetrics((current) => ({
          ...current,
          status: 'error',
          issue:
            cause instanceof Error
              ? `WebGL rendering stopped: ${cause.message}`
              : 'WebGL rendering stopped; showing the local hologram artwork.',
        }));
        return;
      }
      frameCount++;
      if (!hasRendered) {
        hasRendered = true;
        setMetrics((current) => ({ ...current, status: 'active' }));
      }

      if (options.reducedMotion) {
        setMetrics((current) => ({
          ...current,
          status: 'active',
          fps: 0,
          frameMs: Math.round(frameMs * 10) / 10,
        }));
      } else if (now - lastMetricsAt >= 1000) {
        setMetrics((current) => ({
          ...current,
          status: 'active',
          fps: Math.round((frameCount * 1000) / (now - lastMetricsAt)),
          frameMs: Math.round(frameMs * 10) / 10,
        }));
        lastMetricsAt = now;
        frameCount = 0;
      }
      if (!options.reducedMotion) frame = requestAnimationFrame(draw);
      else activeAction = 'stopped';
    }

    function start() {
      if (activeAction === 'running' || !canRender()) return;
      activeAction = 'running';
      frame = requestAnimationFrame(draw);
    }

    function syncVisibility() {
      if (canRender()) start();
      else stop();
    }

    function movePointer(event: PointerEvent) {
      const bounds = pointerSurface.getBoundingClientRect();
      pointer.set(
        Math.max(
          -1,
          Math.min(1, ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * 2 - 1),
        ),
        Math.max(
          -1,
          Math.min(1, 1 - ((event.clientY - bounds.top) / Math.max(bounds.height, 1)) * 2),
        ),
      );
      if (controls.current.reducedMotion) renderFrame.current();
    }

    function clearPointer() {
      pointer.set(0, 0);
      if (controls.current.reducedMotion) renderFrame.current();
    }

    function contextLost(event: Event) {
      event.preventDefault();
      stop();
      setMetrics((current) => ({
        ...current,
        status: 'lost',
        issue: 'WebGL context was lost; showing the local hologram artwork.',
      }));
    }

    function contextRestored() {
      renderer.resetState();
      sizeRenderer();
      hasRendered = false;
      setMetrics((current) => ({ ...current, status: 'starting', issue: '' }));
      start();
    }

    sizeRenderer();
    renderFrame.current = () => {
      if (!controls.current.avatarVisible) {
        stop();
        return;
      }
      if (controls.current.reducedMotion && canRender()) {
        stop();
        frame = requestAnimationFrame(draw);
      } else {
        start();
      }
    };

    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sizeRenderer);
    resizeObserver?.observe(host);
    const intersectionObserver =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            intersecting = entry.isIntersecting;
            syncVisibility();
          });
    intersectionObserver?.observe(host);

    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('resize', sizeRenderer);
    pointerSurface.addEventListener('pointermove', movePointer);
    pointerSurface.addEventListener('pointerleave', clearPointer);
    target.addEventListener('webglcontextlost', contextLost);
    target.addEventListener('webglcontextrestored', contextRestored);
    start();

    if (modelUrl) {
      void loadLocalAvatar(modelUrl)
        .then((model) => {
          if (disposed) {
            model.dispose();
            return;
          }
          world.setAvatar(model);
          setMetrics((current) => ({ ...current, model: 'local asset', issue: '' }));
          renderFrame.current();
        })
        .catch((cause) => {
          if (!disposed) {
            setMetrics((current) => ({
              ...current,
              model: 'procedural',
              issue:
                cause instanceof Error
                  ? `Local avatar model unavailable: ${cause.message}`
                  : 'Local avatar model unavailable; using the generated hologram.',
            }));
          }
        });
    }

    return () => {
      disposed = true;
      stop();
      renderFrame.current = () => {};
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('resize', sizeRenderer);
      pointerSurface.removeEventListener('pointermove', movePointer);
      pointerSurface.removeEventListener('pointerleave', clearPointer);
      target.removeEventListener('webglcontextlost', contextLost);
      target.removeEventListener('webglcontextrestored', contextRestored);
      world.dispose();
      renderer.dispose();
    };
  }, [appearance.quality, modelUrl]);

  useEffect(() => {
    renderFrame.current();
  }, [
    appearance.animationIntensity,
    appearance.avatarVisible,
    appearance.holographicIntensity,
    appearance.hudEffects,
    appearance.particleDensity,
    appearance.particles,
    appearance.reducedMotion,
    appearance.quality,
    reducedMotion,
    state,
    systemReducedMotion,
  ]);

  const stateDescription =
    state === 'listening'
      ? 'Text input is focused; microphone access is not active.'
      : hologramStateLabels[state];

  return (
    <figure
      ref={figure}
      className="hub-hologram"
      data-state={state}
      data-renderer={metrics.status}
      data-avatar-visible={appearance.avatarVisible}
      data-hud-effects={appearance.hudEffects}
      role={appearance.avatarVisible ? 'img' : undefined}
      aria-hidden={!appearance.avatarVisible || undefined}
      aria-label={
        appearance.avatarVisible
          ? `Vanessa, a three-dimensional holographic feminine AI projection. ${stateDescription}.`
          : undefined
      }
    >
      <img
        className="hub-hologram-art hub-hud-animation"
        src={vanessaHologram}
        alt=""
        draggable={false}
      />
      <canvas className="hub-hologram-canvas" ref={canvas} aria-hidden="true" />
      <div className="hub-hologram-effects" aria-hidden="true">
        <span className="hub-hologram-scanlines" />
        <span className="hub-hologram-scanbeam hub-hud-animation" />
        <span className="hub-hologram-particle particle-one hub-hud-animation" />
        <span className="hub-hologram-particle particle-two hub-hud-animation" />
        <span className="hub-hologram-particle particle-three hub-hud-animation" />
      </div>
      {metrics.issue && (
        <figcaption className="hub-hologram-note" role="status">
          {metrics.issue}
        </figcaption>
      )}
      {appearance.performanceDiagnostics && (
        <figcaption className="hub-render-diagnostics" aria-live="off">
          <span>WEBGL {metrics.status.toUpperCase()}</span>
          <span>{metrics.fps} FPS</span>
          <span>{metrics.frameMs.toFixed(1)} MS</span>
          <span>{appearance.quality.toUpperCase()}</span>
          <span>{metrics.model.toUpperCase()}</span>
        </figcaption>
      )}
    </figure>
  );
}
