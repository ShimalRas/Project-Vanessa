import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { hologramStates } from './hologramState';
import type { HologramState } from './hologramState';

const vertexShader = `
  varying vec3 vNormalView;
  varying vec3 vPositionView;
  varying vec2 vUv;

  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vPositionView = viewPosition.xyz;
    vUv = uv;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const fragmentShader = `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uPulse;
  uniform float uEffects;
  uniform vec3 uStateColor;
  varying vec3 vNormalView;
  varying vec3 vPositionView;
  varying vec2 vUv;

  void main() {
    float facing = abs(dot(normalize(vNormalView), normalize(-vPositionView)));
    float rim = pow(1.0 - facing, 2.3);
    float scanWave = sin(vPositionView.y * 54.0 - uTime * 1.4) * 0.5 + 0.5;
    float scan = smoothstep(0.965, 1.0, scanWave) * uEffects;
    float gridX = smoothstep(0.94, 1.0, sin(vUv.x * 92.0) * 0.5 + 0.5) * uEffects;
    float gridY = smoothstep(0.965, 1.0, sin(vUv.y * 58.0) * 0.5 + 0.5) * uEffects;
    float detail = max(gridX, gridY);
    vec3 cyan = vec3(0.22, 0.82, 1.0);
    vec3 color = mix(cyan, uStateColor, clamp(rim * 0.58 + detail * 0.22, 0.0, 0.85));
    float alpha = (0.12 + rim * 0.48 + scan * 0.17 + detail * 0.12) * uIntensity * uPulse;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.82));
  }
`;

const stateColors: Record<HologramState, number> = {
  idle: 0xb7b2ff,
  greeting: 0xc5b7ff,
  listening: 0x79f4ff,
  preparing: 0x8ddfff,
  thinking: 0x9beaff,
  responding: 0xa2e9ff,
  working: 0xa0e7f2,
  executing_tool: 0x75edff,
  success: 0x9affdf,
  warning: 0xffc477,
  error: 0xff8595,
  offline: 0x9b9bb9,
};

const assetStateAliases: Record<string, HologramState> = {
  greet: 'greeting',
  tool: 'executing_tool',
  success: 'success',
  warning: 'warning',
  error: 'error',
};

export interface HologramControls {
  state: HologramState;
  pointer: THREE.Vector2;
  intensity: number;
  animationIntensity: number;
  particleCount: number;
  particlesEnabled: boolean;
  hudEffects: boolean;
  avatarVisible: boolean;
  reducedMotion: boolean;
  time: number;
  delta: number;
}

export interface LoadedAvatar {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  actions: Map<HologramState, THREE.AnimationAction>;
  dispose: () => void;
}

interface ProceduralAvatar extends LoadedAvatar {
  head: THREE.Group;
  pupils: THREE.Mesh[];
  eyeLids: THREE.Mesh[];
  shellMaterials: THREE.ShaderMaterial[];
}

export interface HolographicScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (controls: HologramControls) => void;
  setSize: (width: number, height: number) => void;
  setAvatar: (avatar: LoadedAvatar) => void;
  dispose: () => void;
}

function disposeObject(root: THREE.Object3D) {
  root.traverse((object) => {
    if (
      object instanceof THREE.Mesh ||
      object instanceof THREE.LineSegments ||
      object instanceof THREE.Points
    ) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        Object.values(material).forEach((value) => {
          if (value instanceof THREE.Texture) value.dispose();
        });
        material.dispose();
      });
    }
  });
}

function curveSegments(curves: THREE.Vector3[][]): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const points of curves) {
    const curve = new THREE.CatmullRomCurve3(points);
    const samples = curve.getPoints(18);
    for (let index = 0; index < samples.length - 1; index++) {
      positions.push(
        samples[index].x,
        samples[index].y,
        samples[index].z,
        samples[index + 1].x,
        samples[index + 1].y,
        samples[index + 1].z,
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

function makeProceduralAvatar(): ProceduralAvatar {
  const root = new THREE.Group();
  root.name = 'Vanessa procedural hologram';
  const shell = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.72 },
      uPulse: { value: 1 },
      uEffects: { value: 1 },
      uStateColor: { value: new THREE.Color(stateColors.idle) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const strands = new THREE.LineBasicMaterial({
    color: 0x82eaff,
    transparent: true,
    opacity: 0.66,
    blending: THREE.AdditiveBlending,
  });
  const hairLines = new THREE.LineBasicMaterial({
    color: 0xbebaff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
  });
  const eyeMaterial = new THREE.MeshBasicMaterial({
    color: 0x9af8ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const pupilMaterial = new THREE.MeshBasicMaterial({
    color: 0xf1ffff,
    toneMapped: false,
  });

  const torso = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, -2.02),
        new THREE.Vector2(0.4, -2.02),
        new THREE.Vector2(0.55, -1.82),
        new THREE.Vector2(0.77, -1.42),
        new THREE.Vector2(0.86, -1.14),
        new THREE.Vector2(0.64, -0.94),
        new THREE.Vector2(0.21, -0.82),
        new THREE.Vector2(0, -0.8),
      ],
      40,
    ),
    shell,
  );
  torso.scale.z = 0.64;
  root.add(torso);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.22, 0.012, 6, 48),
    new THREE.MeshBasicMaterial({
      color: 0x9aefff,
      transparent: true,
      opacity: 0.64,
      blending: THREE.AdditiveBlending,
    }),
  );
  collar.position.set(0, -0.83, 0.02);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1.5, 0.68, 1);
  root.add(collar);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.48, 24), shell);
  neck.position.set(0, -0.72, 0);
  root.add(neck);

  const head = new THREE.Group();
  head.name = 'Vanessa head and gaze';
  head.position.y = 0.27;
  root.add(head);

  const face = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, -0.54),
        new THREE.Vector2(0.16, -0.51),
        new THREE.Vector2(0.31, -0.39),
        new THREE.Vector2(0.44, -0.12),
        new THREE.Vector2(0.51, 0.2),
        new THREE.Vector2(0.49, 0.49),
        new THREE.Vector2(0.39, 0.74),
        new THREE.Vector2(0.19, 0.92),
        new THREE.Vector2(0, 0.95),
      ],
      40,
    ),
    shell,
  );
  face.scale.z = 0.72;
  head.add(face);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), shell);
  hairCap.scale.set(0.59, 0.46, 0.47);
  hairCap.position.set(0, 0.79, -0.035);
  head.add(hairCap);

  const eyes: THREE.Mesh[] = [];
  const pupils: THREE.Mesh[] = [];
  const eyeLids: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), eyeMaterial);
    eye.scale.set(0.105, 0.052, 0.037);
    eye.position.set(side * 0.205, 0.25, 0.391);
    head.add(eye);
    eyes.push(eye);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.027, 12, 8), pupilMaterial);
    pupil.position.set(side * 0.205, 0.25, 0.425);
    head.add(pupil);
    pupils.push(pupil);

    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 8),
      new THREE.MeshBasicMaterial({
        color: 0x14233b,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      }),
    );
    lid.scale.set(0.11, 0.002, 0.04);
    lid.position.set(side * 0.205, 0.25, 0.402);
    head.add(lid);
    eyeLids.push(lid);
  }

  const facialCurves = [
    [
      new THREE.Vector3(-0.31, 0.34, 0.33),
      new THREE.Vector3(-0.21, 0.39, 0.39),
      new THREE.Vector3(-0.11, 0.35, 0.41),
    ],
    [
      new THREE.Vector3(0.11, 0.35, 0.41),
      new THREE.Vector3(0.21, 0.39, 0.39),
      new THREE.Vector3(0.31, 0.34, 0.33),
    ],
    [
      new THREE.Vector3(-0.03, 0.22, 0.42),
      new THREE.Vector3(-0.035, 0.03, 0.45),
      new THREE.Vector3(0, -0.035, 0.456),
      new THREE.Vector3(0.035, 0.03, 0.45),
    ],
    [
      new THREE.Vector3(-0.13, -0.16, 0.421),
      new THREE.Vector3(-0.065, -0.19, 0.439),
      new THREE.Vector3(0, -0.2, 0.444),
      new THREE.Vector3(0.065, -0.19, 0.439),
      new THREE.Vector3(0.13, -0.16, 0.421),
    ],
    [
      new THREE.Vector3(-0.47, 0.46, 0.04),
      new THREE.Vector3(-0.5, 0.08, 0.07),
      new THREE.Vector3(-0.44, -0.36, 0.12),
      new THREE.Vector3(-0.29, -0.52, 0.19),
    ],
    [
      new THREE.Vector3(0.47, 0.46, 0.04),
      new THREE.Vector3(0.5, 0.08, 0.07),
      new THREE.Vector3(0.44, -0.36, 0.12),
      new THREE.Vector3(0.29, -0.52, 0.19),
    ],
  ];
  head.add(new THREE.LineSegments(curveSegments(facialCurves), strands));

  const hairCurves: THREE.Vector3[][] = [];
  for (let index = 0; index < 17; index++) {
    const amount = index / 16;
    const side = index < 9 ? -1 : 1;
    const local = index < 9 ? amount : (index - 8) / 8;
    const startX = side * (0.03 + local * 0.43);
    const endX = side * (0.43 + local * 0.27);
    hairCurves.push([
      new THREE.Vector3(startX, 0.94 - Math.abs(local - 0.5) * 0.16, 0.15),
      new THREE.Vector3(startX * 0.9, 0.66, 0.31),
      new THREE.Vector3(endX * 0.78, 0.24, 0.27),
      new THREE.Vector3(endX, -0.42 - local * 0.28, 0.11),
      new THREE.Vector3(endX * 1.08, -0.93 - local * 0.25, -0.08),
    ]);
  }
  head.add(new THREE.LineSegments(curveSegments(hairCurves), hairLines));

  const circuitry: THREE.Vector3[][] = [
    [
      new THREE.Vector3(-0.76, -1.34, 0.29),
      new THREE.Vector3(-0.46, -1.42, 0.45),
      new THREE.Vector3(-0.18, -1.55, 0.51),
      new THREE.Vector3(0, -1.68, 0.53),
    ],
    [
      new THREE.Vector3(0.76, -1.34, 0.29),
      new THREE.Vector3(0.46, -1.42, 0.45),
      new THREE.Vector3(0.18, -1.55, 0.51),
      new THREE.Vector3(0, -1.68, 0.53),
    ],
    [
      new THREE.Vector3(-0.47, -1.88, 0.38),
      new THREE.Vector3(-0.21, -1.79, 0.49),
      new THREE.Vector3(0, -1.83, 0.52),
      new THREE.Vector3(0.21, -1.79, 0.49),
      new THREE.Vector3(0.47, -1.88, 0.38),
    ],
    [
      new THREE.Vector3(-0.79, -1.14, 0.25),
      new THREE.Vector3(-0.56, -1.07, 0.4),
      new THREE.Vector3(-0.32, -1.1, 0.48),
    ],
    [
      new THREE.Vector3(0.79, -1.14, 0.25),
      new THREE.Vector3(0.56, -1.07, 0.4),
      new THREE.Vector3(0.32, -1.1, 0.48),
    ],
  ];
  root.add(new THREE.LineSegments(curveSegments(circuitry), strands));

  const particlesGeometry = new THREE.BufferGeometry();
  const particlePositions: number[] = [];
  for (let index = 0; index < 48; index++) {
    const angle = index * 2.399963;
    const radius = 0.62 + ((index * 17) % 31) / 100;
    particlePositions.push(
      Math.cos(angle) * radius,
      -1.68 + ((index * 23) % 370) / 100,
      Math.sin(angle) * 0.32,
    );
  }
  particlesGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(particlePositions, 3),
  );
  const particles = new THREE.Points(
    particlesGeometry,
    new THREE.PointsMaterial({
      color: 0xb9f9ff,
      size: 0.025,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  particles.name = 'Holographic particles';
  root.add(particles);

  return {
    root,
    head,
    pupils,
    eyeLids,
    shellMaterials: [shell],
    mixer: null,
    actions: new Map(),
    dispose: () => disposeObject(root),
  };
}

function fitAvatar(root: THREE.Object3D) {
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.y) || size.y <= 0) {
    throw new Error('The local avatar model has no measurable height.');
  }
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 3.45 / size.y;
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -center.y * scale - 0.1, -center.z * scale);
}

export async function loadLocalAvatar(url: string): Promise<LoadedAvatar> {
  const resolved = new URL(url, window.location.origin);
  if (resolved.origin !== window.location.origin) {
    throw new Error('Avatar models must be served from this local Vanessa Hub origin.');
  }
  if (!resolved.pathname.toLowerCase().endsWith('.glb')) {
    throw new Error('Avatar models must use the local binary GLB format.');
  }
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((resource) => {
    if (resource.startsWith('data:')) return resource;
    const dependency = new URL(resource, resolved.href);
    if (dependency.origin !== window.location.origin) {
      throw new Error(
        'Avatar model dependencies must be served from this local Vanessa Hub origin.',
      );
    }
    return dependency.href;
  });
  const gltf = await new GLTFLoader(manager).loadAsync(resolved.href);
  const root = gltf.scene;
  fitAvatar(root);
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const originals = Array.isArray(object.material) ? object.material : [object.material];
    object.material = originals.map((original) => {
      const holographic =
        original instanceof THREE.MeshStandardMaterial
          ? original.clone()
          : new THREE.MeshStandardMaterial();
      holographic.color.set(0x82dfff);
      holographic.emissive.set(0x126b99);
      holographic.emissiveIntensity = 0.8;
      holographic.transparent = true;
      holographic.opacity = 0.38;
      holographic.depthWrite = false;
      holographic.blending = THREE.AdditiveBlending;
      return holographic;
    });
  });
  const mixer = gltf.animations.length ? new THREE.AnimationMixer(root) : null;
  const actions = new Map<HologramState, THREE.AnimationAction>();
  for (const clip of gltf.animations) {
    const normalized = clip.name.toLowerCase().replace(/[\s_-]/g, '');
    const state =
      Object.entries(assetStateAliases).find(([alias]) => normalized.includes(alias))?.[1] ??
      hologramStates.find((candidate) => normalized.includes(candidate.replaceAll('_', '')));
    if (state && mixer) actions.set(state, mixer.clipAction(clip));
  }
  return {
    root,
    mixer,
    actions,
    dispose: () => disposeObject(root),
  };
}

export function createHolographicScene(): HolographicScene {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 40);
  camera.position.set(0, -0.12, 8.6);
  camera.lookAt(0, -0.16, 0);

  const avatar = makeProceduralAvatar();
  scene.add(avatar.root);
  const platformMaterial = new THREE.MeshBasicMaterial({
    color: 0x71eaff,
    transparent: true,
    opacity: 0.54,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const platform = new THREE.Group();
  platform.position.set(0, -2.02, 0);
  for (const [radius, thickness, scaleY] of [
    [0.86, 0.012, 0.32],
    [0.67, 0.007, 0.32],
    [0.4, 0.005, 0.32],
  ]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, thickness, 5, 88),
      platformMaterial,
    );
    ring.scale.y = scaleY;
    platform.add(ring);
  }
  const emitter = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 14, 10),
    new THREE.MeshBasicMaterial({
      color: 0xd4ffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  emitter.position.set(0, -1.98, 0.16);
  scene.add(platform, emitter);

  let currentAvatar: LoadedAvatar = avatar;
  let activeAction: THREE.AnimationAction | null = null;
  let blinkAt = 4;
  let blinkUntil = 0;
  let lastState: HologramState = 'idle';
  let lastIntensity = 0.72;

  function setAvatar(next: LoadedAvatar) {
    scene.remove(currentAvatar.root);
    if (currentAvatar !== avatar) currentAvatar.dispose();
    currentAvatar = next;
    scene.add(next.root);
    activeAction = null;
    lastState = 'idle';
  }

  function update(controls: HologramControls) {
    const { state, time, delta, pointer, intensity, animationIntensity, particleCount } = controls;
    currentAvatar.root.visible = controls.avatarVisible;
    const procedural = currentAvatar === avatar;
    const shellColor = new THREE.Color(stateColors[state]);
    avatar.shellMaterials.forEach((material) => {
      material.uniforms.uTime.value = time;
      material.uniforms.uIntensity.value = intensity;
      material.uniforms.uStateColor.value.copy(shellColor);
      material.uniforms.uEffects.value = controls.hudEffects ? 1 : 0;
      material.uniforms.uPulse.value =
        state === 'success' || state === 'greeting'
          ? 0.92 + Math.sin(time * 4) * 0.14
          : state === 'error' || state === 'warning'
            ? 0.92 + Math.sin(time * 5) * 0.06
            : 1;
    });

    if (!procedural && (state !== lastState || intensity !== lastIntensity)) {
      currentAvatar.root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if (!(material instanceof THREE.MeshStandardMaterial)) return;
          material.color.set(stateColors[state]);
          material.emissive.set(stateColors[state]);
          material.emissiveIntensity = intensity;
          material.opacity = 0.2 + intensity * 0.2;
        });
      });
    }

    if (currentAvatar.mixer) {
      const action = currentAvatar.actions.get(state) ?? currentAvatar.actions.get('idle') ?? null;
      if (action !== activeAction) {
        activeAction?.fadeOut(0.25);
        action?.reset().fadeIn(0.25).play();
        activeAction = action;
      }
      currentAvatar.mixer.timeScale = controls.reducedMotion ? 0 : animationIntensity;
      currentAvatar.mixer.update(delta);
    }

    if (procedural) {
      const motion = controls.reducedMotion ? 0 : animationIntensity;
      const root = avatar.root;
      const head = avatar.head;
      root.position.y = Math.sin(time * 1.2) * 0.025 * motion;
      root.scale.y = 1 + Math.sin(time * 1.35) * 0.012 * motion;
      head.rotation.y = pointer.x * 0.13 + Math.sin(time * 0.43) * 0.025 * motion;
      head.rotation.x = -pointer.y * 0.07 + Math.sin(time * 0.67) * 0.012 * motion;
      if (state === 'listening') head.rotation.z = Math.sin(time * 1.6) * 0.035;
      else if (state === 'greeting') head.rotation.z = Math.sin(time * 2.2) * 0.025;
      else head.rotation.z = 0;
      avatar.pupils.forEach((pupil, index) => {
        pupil.position.x = (index === 0 ? -0.205 : 0.205) + pointer.x * 0.018;
        pupil.position.y = 0.25 - pointer.y * 0.012;
      });
      if (time >= blinkAt) {
        blinkUntil = time + 0.13;
        blinkAt = time + 4.2 + (Math.sin(time * 1.71) + 1) * 1.4;
      }
      const blinkScale = time < blinkUntil ? 0.75 : 0;
      avatar.eyeLids.forEach((lid) => {
        lid.scale.y = blinkScale ? 0.052 : 0.001;
      });
      const points = root.getObjectByName('Holographic particles') as THREE.Points | undefined;
      if (points) {
        points.visible = controls.particlesEnabled && state !== 'offline';
        points.geometry.setDrawRange(0, Math.max(0, Math.min(48, particleCount)));
        points.rotation.y = time * 0.035 * motion;
      }
    } else {
      currentAvatar.root.rotation.y = pointer.x * 0.12 * (state === 'offline' ? 0.2 : 1);
    }
    lastState = state;
    lastIntensity = intensity;
  }

  function setSize(width: number, height: number) {
    camera.aspect = Math.max(width, 1) / Math.max(height, 1);
    camera.updateProjectionMatrix();
  }

  function dispose() {
    currentAvatar.dispose();
    if (currentAvatar !== avatar) avatar.dispose();
    disposeObject(platform);
    disposeObject(emitter);
  }

  return { scene, camera, update, setSize, setAvatar, dispose };
}
