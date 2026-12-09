import React, { useEffect, useImperativeHandle, useRef } from 'react';
import type {
  EmoteBroadcast,
  EmoteKind,
  FlowerKind,
  KoiEntity,
  KoiVariant,
  LanternEntity,
  LotusEntity,
  PlayerState,
  PondStage,
  RippleBroadcast,
  RoomSnapshot,
  WishBroadcast,
} from '../shared/types';
import { pondAudio } from '../audio/pondAudio';

export type BreathingPatternId = 'box' | '478' | 'coherent';

export interface PondCanvasHandle {
  applyInit: (playerId: string, serverTime: number, room: RoomSnapshot) => void;
  applyState: (serverTime: number, room: RoomSnapshot) => void;
  applyPlayerJoined: (player: PlayerState) => void;
  applyPlayerLeft: (playerId: string) => void;
  applyPlayerMoved: (playerId: string, x: number, y: number) => void;
  applyRippleCreated: (ripple: RippleBroadcast) => void;
  applyCurrentApplied: (x: number, y: number, dx: number, dy: number, color: string) => void;
  applyEmoteTriggered: (emote: EmoteBroadcast) => void;
  applyWishReleased: (wish: WishBroadcast) => void;
  triggerLocalEmote: (kind: EmoteKind) => void;
  triggerLocalWish: (text: string) => void;
  triggerSessionComplete: () => void;
}

interface PondCanvasProps {
  active: boolean;
  paused: boolean;
  showBreathingGuide: boolean;
  breathingPattern: BreathingPatternId;
  rainIntensity: number; // 0..1
  localColor: string;
  localName: string;
  onMoveSend: (x: number, y: number) => void;
  onRippleSend: (localNonce: string, x: number, y: number, strength: number, noteIndex: number) => void;
  onCurrentSend: (x: number, y: number, dx: number, dy: number) => void;
  onEmoteSend: (kind: EmoteKind, x: number, y: number) => void;
  onWishSend: (text: string, x: number, y: number) => void;
}

interface VisualRipple {
  id: string;
  localNonce?: string;
  x: number;
  y: number;
  color: string;
  age: number;
  maxAge: number;
  maxRadius: number;
  isResonance: boolean;
  isRaindrop?: boolean;
}

interface VisualParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  color: string;
  kind: 'petal' | 'firefly' | 'spark';
  rotation: number;
  vRot: number;
  z: number;
}

interface SkyLantern3D {
  x: number;
  y: number;
  z: number; // 0 at surface -> rises into depth > 0
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  color: string;
  text?: string;
  author?: string;
}

interface RainStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface VisualTrailPoint {
  x: number;
  y: number;
  age: number;
  color: string;
}

interface FloatingCue {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
}

interface PondQuoteBanner {
  text: string;
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

interface InterpPlayer {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
}

interface InterpKoi extends KoiEntity {
  targetX: number;
  targetY: number;
  targetAngle: number;
  phase: number;
}

interface InterpLotus extends LotusEntity {
  targetX: number;
  targetY: number;
  targetBloom: number;
  pulseScale: number;
}

interface InterpLantern extends LanternEntity {
  targetX: number;
  targetY: number;
  targetCharge: number;
  pulseScale: number;
}

interface LilyPad {
  x: number;
  y: number;
  radius: number;
  angle: number;
  notch: number;
  hueShift: number;
}

interface RiverStone {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  shade: string;
  depth: number; // 1 = rim, 2 = deep riverbed
}

interface WaterWeed {
  x: number;
  y: number;
  len: number;
  phase: number;
}

const LILY_PADS: LilyPad[] = [
  { x: 0.12, y: 0.22, radius: 0.036, angle: 0.4, notch: 0.45, hueShift: 0 },
  { x: 0.16, y: 0.28, radius: 0.025, angle: 1.9, notch: 0.4, hueShift: 8 },
  { x: 0.86, y: 0.19, radius: 0.038, angle: 3.1, notch: 0.42, hueShift: -5 },
  { x: 0.81, y: 0.25, radius: 0.026, angle: 4.5, notch: 0.48, hueShift: 6 },
  { x: 0.14, y: 0.78, radius: 0.034, angle: 5.2, notch: 0.44, hueShift: 3 },
  { x: 0.85, y: 0.81, radius: 0.04, angle: 2.4, notch: 0.4, hueShift: -4 },
  { x: 0.79, y: 0.75, radius: 0.023, angle: 0.9, notch: 0.46, hueShift: 10 },
  { x: 0.48, y: 0.11, radius: 0.028, angle: 2.8, notch: 0.4, hueShift: 4 },
];

const RIVER_STONES: RiverStone[] = [
  { x: 0.05, y: 0.12, rx: 0.048, ry: 0.032, angle: 0.3, shade: '#1D3338', depth: 1 },
  { x: 0.08, y: 0.07, rx: 0.035, ry: 0.024, angle: -0.4, shade: '#243D42', depth: 1 },
  { x: 0.94, y: 0.11, rx: 0.052, ry: 0.03, angle: -0.35, shade: '#1B3035', depth: 1 },
  { x: 0.96, y: 0.86, rx: 0.046, ry: 0.034, angle: 0.5, shade: '#1E3439', depth: 1 },
  { x: 0.91, y: 0.93, rx: 0.032, ry: 0.022, angle: -0.2, shade: '#253E43', depth: 1 },
  { x: 0.05, y: 0.89, rx: 0.05, ry: 0.032, angle: -0.25, shade: '#1B2F34', depth: 1 },
  // Deep submerged riverbed stones for 3D parallax
  { x: 0.28, y: 0.45, rx: 0.034, ry: 0.024, angle: 0.2, shade: '#0B2328', depth: 2 },
  { x: 0.68, y: 0.38, rx: 0.04, ry: 0.026, angle: -0.4, shade: '#0A2126', depth: 2 },
  { x: 0.54, y: 0.72, rx: 0.032, ry: 0.022, angle: 0.7, shade: '#0B2328', depth: 2 },
  { x: 0.38, y: 0.82, rx: 0.026, ry: 0.018, angle: -0.1, shade: '#0D262B', depth: 2 },
];

const WATER_WEEDS: WaterWeed[] = [
  { x: 0.11, y: 0.34, len: 0.07, phase: 0.2 },
  { x: 0.13, y: 0.37, len: 0.055, phase: 1.4 },
  { x: 0.87, y: 0.32, len: 0.065, phase: 2.1 },
  { x: 0.83, y: 0.72, len: 0.072, phase: 3.3 },
  { x: 0.18, y: 0.84, len: 0.06, phase: 4.5 },
];

const STAGE_PALETTES: Record<
  PondStage,
  { top: [number, number, number]; bottom: [number, number, number]; glow: string; beam: string }
> = {
  0: {
    top: [15, 48, 53],
    bottom: [10, 34, 39],
    glow: 'rgba(130, 200, 185, 0.09)',
    beam: 'rgba(210, 240, 232, 0.035)',
  },
  1: {
    top: [17, 52, 56],
    bottom: [12, 37, 43],
    glow: 'rgba(229, 141, 122, 0.09)',
    beam: 'rgba(248, 214, 204, 0.04)',
  },
  2: {
    top: [14, 38, 48],
    bottom: [9, 25, 34],
    glow: 'rgba(232, 168, 85, 0.1)',
    beam: 'rgba(244, 198, 130, 0.042)',
  },
  3: {
    top: [9, 24, 34],
    bottom: [6, 16, 25],
    glow: 'rgba(168, 199, 250, 0.1)',
    beam: 'rgba(186, 212, 252, 0.038)',
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getKoiColors(variant: KoiVariant): { body: string; accent: string; fin: string } {
  switch (variant) {
    case 'kohaku':
      return { body: '#F4EFE6', accent: '#D85A42', fin: 'rgba(244, 239, 230, 0.55)' };
    case 'gold':
      return { body: '#EAB254', accent: '#F7D888', fin: 'rgba(234, 178, 84, 0.5)' };
    case 'indigo':
      return { body: '#5D879C', accent: '#C6D9E2', fin: 'rgba(140, 178, 198, 0.5)' };
    case 'calico':
      return { body: '#EFE9DE', accent: '#C96E4B', fin: 'rgba(239, 233, 222, 0.5)' };
    case 'pearl':
      return { body: '#F8F4F0', accent: '#E8A5AE', fin: 'rgba(248, 244, 240, 0.6)' };
    case 'emerald':
      return { body: '#6BB8A6', accent: '#E8C574', fin: 'rgba(124, 198, 184, 0.55)' };
    case 'sunburst':
      return { body: '#F3B46F', accent: '#FFF1D0', fin: 'rgba(243, 180, 111, 0.55)' };
    case 'moonstone':
      return { body: '#B8C4E0', accent: '#F2E9F7', fin: 'rgba(184, 196, 224, 0.55)' };
  }
}

function createInitialTitleKois(): InterpKoi[] {
  const variants: KoiVariant[] = [
    'kohaku',
    'gold',
    'indigo',
    'calico',
    'pearl',
    'emerald',
    'sunburst',
    'moonstone',
    'kohaku',
    'gold',
    'pearl',
    'indigo',
    'emerald',
    'sunburst',
    'calico',
  ];
  return variants.map((variant, i) => ({
    id: `title_koi_${i}`,
    x: 0.1 + ((i * 0.17) % 0.8),
    y: 0.12 + ((i * 0.23) % 0.76),
    targetX: 0.5,
    targetY: 0.5,
    angle: i * 0.9,
    targetAngle: i * 0.9,
    speed: 0.026 + (i % 4) * 0.007,
    size: 0.018 + (i % 3) * 0.004,
    variant,
    phase: i * 1.4,
  }));
}

function createInitialTitleLotuses(): InterpLotus[] {
  const kinds: FlowerKind[] = ['lotus', 'waterlily', 'cherry_blossom', 'jasmine', 'iris'];
  const coords = [
    [0.24, 0.3],
    [0.72, 0.28],
    [0.64, 0.68],
    [0.32, 0.72],
    [0.52, 0.44],
    [0.84, 0.46],
    [0.18, 0.54],
    [0.58, 0.18],
    [0.42, 0.82],
  ];
  return coords.map(([x, y], i) => ({
    id: `title_lotus_${i}`,
    x,
    y,
    targetX: x,
    targetY: y,
    vx: 0,
    vy: 0,
    bloom: i % 2 === 0 ? 0.92 : 0.35,
    targetBloom: i % 2 === 0 ? 0.92 : 0.35,
    petalHue: i % 3,
    kind: kinds[i % kinds.length],
    rotation: i * 0.9,
    size: 0.026,
    cooldown: 0,
    contributors: [],
    pulseScale: 1,
  }));
}

function createInitialTitleLanterns(): InterpLantern[] {
  const coords = [
    [0.36, 0.26],
    [0.78, 0.54],
    [0.44, 0.78],
  ];
  return coords.map(([x, y], i) => ({
    id: `title_lantern_${i}`,
    x,
    y,
    targetX: x,
    targetY: y,
    vx: 0,
    vy: 0,
    charge: i === 1 ? 1 : 0.35,
    targetCharge: i === 1 ? 1 : 0.35,
    lit: i === 1,
    litTimer: 0,
    noteIndex: i * 2,
    contributors: [],
    contributorIds: [],
    pulseScale: 1,
  }));
}

export const PondCanvas = React.forwardRef<PondCanvasHandle, PondCanvasProps>(
  function PondCanvas(
    {
      active,
      paused,
      showBreathingGuide,
      breathingPattern,
      rainIntensity,
      localColor,
      localName,
      onMoveSend,
      onRippleSend,
      onCurrentSend,
      onEmoteSend,
      onWishSend,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const callbacksRef = useRef({
      onMoveSend,
      onRippleSend,
      onCurrentSend,
      onEmoteSend,
      onWishSend,
    });
    callbacksRef.current = {
      onMoveSend,
      onRippleSend,
      onCurrentSend,
      onEmoteSend,
      onWishSend,
    };

    const flagsRef = useRef({
      active,
      paused,
      showBreathingGuide,
      breathingPattern,
      rainIntensity,
      localColor,
      localName,
    });
    flagsRef.current = {
      active,
      paused,
      showBreathingGuide,
      breathingPattern,
      rainIntensity,
      localColor,
      localName,
    };

    const simRef = useRef({
      localPlayerId: '' as string,
      serverTimeOffset: 0,
      stage: 0 as PondStage,
      bgColor: { top: [15, 48, 53], bottom: [10, 34, 39] },
      localCursor: { x: 0.5, y: 0.5 },
      parallax: { x: 0, y: 0 },
      lastSentMove: { x: 0.5, y: 0.5, time: 0 },
      isPointerDown: false,
      pointerDownPos: { x: 0.5, y: 0.5 },
      lastDragPos: { x: 0.5, y: 0.5 },
      dragDistance: 0,
      lastCurrentSend: 0,
      noteCounter: 0,
      heldKeys: new Set<string>(),
      players: new Map<string, InterpPlayer>(),
      kois: createInitialTitleKois(),
      lotuses: createInitialTitleLotuses(),
      lanterns: createInitialTitleLanterns(),
      ripples: [] as VisualRipple[],
      skyLanterns: [] as SkyLantern3D[],
      rainStreaks: Array.from({ length: 42 }, (): RainStreak => ({
        x: Math.random(),
        y: Math.random(),
        len: 0.015 + Math.random() * 0.02,
        speed: 0.65 + Math.random() * 0.45,
        alpha: 0.14 + Math.random() * 0.16,
      })),
      trails: [] as VisualTrailPoint[],
      cues: [] as FloatingCue[],
      quotes: [] as PondQuoteBanner[],
      particles: Array.from({ length: 180 }, (): VisualParticle => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        age: 0,
        maxAge: 1,
        size: 3,
        color: '#E8A855',
        kind: 'firefly',
        rotation: 0,
        vRot: 0,
        z: 0,
      })),
      ambientDropTimer: 1.5,
      ambientPetalTimer: 0.8,
      rainRippleTimer: 0.3,
    });

    const spawnParticles = (
      x: number,
      y: number,
      count: number,
      kind: 'petal' | 'firefly' | 'spark',
      color: string
    ) => {
      const pool = simRef.current.particles;
      let spawned = 0;
      for (let i = 0; i < pool.length && spawned < count; i++) {
        const p = pool[i];
        if (!p.active) {
          const angle = Math.random() * Math.PI * 2;
          const speed = kind === 'petal' ? 0.015 + Math.random() * 0.025 : 0.02 + Math.random() * 0.045;
          p.active = true;
          p.x = x + (Math.random() - 0.5) * 0.015;
          p.y = y + (Math.random() - 0.5) * 0.015;
          p.vx = Math.cos(angle) * speed;
          p.vy = Math.sin(angle) * speed - (kind === 'firefly' ? 0.015 : 0);
          p.age = 0;
          p.maxAge = kind === 'petal' ? 3.5 + Math.random() * 2.5 : 1.4 + Math.random() * 1.4;
          p.size = kind === 'petal' ? 4 + Math.random() * 3.5 : 2 + Math.random() * 2.5;
          p.color = color;
          p.kind = kind;
          p.rotation = Math.random() * Math.PI * 2;
          p.vRot = (Math.random() - 0.5) * 2.2;
          p.z = Math.random() * 0.4;
          spawned += 1;
        }
      }
    };

    const spawnSkyLantern = (
      x: number,
      y: number,
      color: string,
      text?: string,
      author?: string
    ) => {
      const sim = simRef.current;
      sim.skyLanterns.push({
        x,
        y,
        z: 0.02,
        vx: (Math.random() - 0.5) * 0.012,
        vy: -0.024 - Math.random() * 0.01,
        vz: 0.11 + Math.random() * 0.04,
        age: 0,
        maxAge: text ? 11.5 : 8.5,
        color,
        text,
        author,
      });
      if (sim.skyLanterns.length > 24) {
        sim.skyLanterns.shift();
      }
    };

    const addCue = (x: number, y: number, text: string, color: string) => {
      simRef.current.cues.push({
        x,
        y,
        text,
        color,
        age: 0,
        maxAge: 2.8,
      });
      if (simRef.current.cues.length > 12) {
        simRef.current.cues.shift();
      }
    };

    const triggerLocalRipple = (x: number, y: number, strength = 1) => {
      const sim = simRef.current;
      const flags = flagsRef.current;
      const noteIndex = sim.noteCounter % 10;
      sim.noteCounter += 1;

      const localNonce = `loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      sim.ripples.push({
        id: localNonce,
        localNonce,
        x,
        y,
        color: flags.localColor,
        age: 0,
        maxAge: 2.3,
        maxRadius: 0.145 * strength,
        isResonance: false,
      });

      pondAudio.unlock();
      pondAudio.playRippleNote(noteIndex, true, strength);
      spawnParticles(x, y, 5, 'spark', flags.localColor);

      if (flags.active) {
        callbacksRef.current.onRippleSend(localNonce, x, y, strength, noteIndex);
      }
    };

    useImperativeHandle(ref, () => ({
      applyInit(playerId, serverTime, room) {
        const sim = simRef.current;
        sim.localPlayerId = playerId;
        sim.serverTimeOffset = serverTime - Date.now();
        sim.stage = room.stage;

        sim.players.clear();
        for (const p of room.players) {
          sim.players.set(p.id, {
            id: p.id,
            name: p.name,
            color: p.color,
            x: p.x,
            y: p.y,
            targetX: p.x,
            targetY: p.y,
          });
          if (p.id === playerId) {
            sim.localCursor.x = p.x;
            sim.localCursor.y = p.y;
          }
        }

        sim.kois = room.kois.map((k, idx) => ({
          ...k,
          targetX: k.x,
          targetY: k.y,
          targetAngle: k.angle,
          phase: idx * 1.4,
        }));

        sim.lotuses = room.lotuses.map((l) => ({
          ...l,
          targetX: l.x,
          targetY: l.y,
          targetBloom: l.bloom,
          pulseScale: 1,
        }));

        sim.lanterns = room.lanterns.map((ln) => ({
          ...ln,
          targetX: ln.x,
          targetY: ln.y,
          targetCharge: ln.charge,
          pulseScale: 1,
        }));
      },

      applyState(serverTime, room) {
        const sim = simRef.current;
        sim.serverTimeOffset = serverTime - Date.now();
        sim.stage = room.stage;

        const activeIds = new Set<string>();
        for (const p of room.players) {
          activeIds.add(p.id);
          if (p.id === sim.localPlayerId) continue;
          const existing = sim.players.get(p.id);
          if (existing) {
            existing.targetX = p.x;
            existing.targetY = p.y;
            existing.name = p.name;
            existing.color = p.color;
          } else {
            sim.players.set(p.id, {
              id: p.id,
              name: p.name,
              color: p.color,
              x: p.x,
              y: p.y,
              targetX: p.x,
              targetY: p.y,
            });
          }
        }
        for (const id of sim.players.keys()) {
          if (!activeIds.has(id)) sim.players.delete(id);
        }

        for (const k of room.kois) {
          const existing = sim.kois.find((ek) => ek.id === k.id);
          if (existing) {
            existing.targetX = k.x;
            existing.targetY = k.y;
            existing.targetAngle = k.angle;
            existing.speed = k.speed;
          } else {
            sim.kois.push({
              ...k,
              targetX: k.x,
              targetY: k.y,
              targetAngle: k.angle,
              phase: Math.random() * 6,
            });
          }
        }

        for (const l of room.lotuses) {
          const existing = sim.lotuses.find((el) => el.id === l.id);
          if (existing) {
            existing.targetX = l.x;
            existing.targetY = l.y;
            existing.targetBloom = l.bloom;
            existing.kind = l.kind;
            existing.contributors = l.contributors;
          } else {
            sim.lotuses.push({
              ...l,
              targetX: l.x,
              targetY: l.y,
              targetBloom: l.bloom,
              pulseScale: 1,
            });
          }
        }

        for (const ln of room.lanterns) {
          const existing = sim.lanterns.find((eln) => eln.id === ln.id);
          if (existing) {
            existing.targetX = ln.x;
            existing.targetY = ln.y;
            existing.targetCharge = ln.charge;
            existing.lit = ln.lit;
            existing.litTimer = ln.litTimer;
            existing.contributors = ln.contributors;
          } else {
            sim.lanterns.push({
              ...ln,
              targetX: ln.x,
              targetY: ln.y,
              targetCharge: ln.charge,
              pulseScale: 1,
            });
          }
        }
      },

      applyPlayerJoined(player) {
        const sim = simRef.current;
        if (player.id === sim.localPlayerId) return;
        if (!sim.players.has(player.id)) {
          sim.players.set(player.id, {
            id: player.id,
            name: player.name,
            color: player.color,
            x: player.x,
            y: player.y,
            targetX: player.x,
            targetY: player.y,
          });
          addCue(player.x, player.y - 0.03, `${player.name} joined`, player.color);
          spawnParticles(player.x, player.y, 7, 'firefly', player.color);
        }
      },

      applyPlayerLeft(playerId) {
        simRef.current.players.delete(playerId);
      },

      applyPlayerMoved(playerId, x, y) {
        const p = simRef.current.players.get(playerId);
        if (p) {
          p.targetX = x;
          p.targetY = y;
        }
      },

      applyRippleCreated(ripple) {
        const sim = simRef.current;
        const isLocalEcho = ripple.playerId === sim.localPlayerId;

        const existing = sim.ripples.find(
          (r) => r.id === ripple.id || (ripple.localNonce && r.localNonce === ripple.localNonce)
        );
        if (existing) {
          existing.id = ripple.id;
        } else {
          sim.ripples.push({
            id: ripple.id,
            localNonce: ripple.localNonce,
            x: ripple.x,
            y: ripple.y,
            color: ripple.color,
            age: 0,
            maxAge: 2.3,
            maxRadius: 0.145 * ripple.strength,
            isResonance: false,
          });
          if (!isLocalEcho) {
            pondAudio.playRippleNote(ripple.noteIndex, false, ripple.strength);
            spawnParticles(ripple.x, ripple.y, 5, 'spark', ripple.color);
          }
        }

        if (ripple.resonance) {
          sim.ripples.push({
            id: `${ripple.id}_res`,
            x: ripple.resonance.x,
            y: ripple.resonance.y,
            color: '#F4D58D',
            age: 0,
            maxAge: 2.8,
            maxRadius: 0.22,
            isResonance: true,
          });
          pondAudio.playResonanceChord();
          spawnParticles(ripple.resonance.x, ripple.resonance.y, 16, 'firefly', '#F4D58D');
          addCue(
            ripple.resonance.x,
            ripple.resonance.y - 0.03,
            `Resonance · ${ripple.resonance.partnerNames.join(' & ')}`,
            '#F4D58D'
          );
        }

        for (const lotusId of ripple.bloomedLotusIds) {
          const lotus = sim.lotuses.find((l) => l.id === lotusId);
          if (lotus) {
            lotus.pulseScale = 1.26;
            spawnParticles(lotus.x, lotus.y, 12, 'petal', '#F2B8B5');
            addCue(lotus.x, lotus.y - 0.03, 'Blossom Opened', '#F2B8B5');
          }
        }

        for (const lanternId of ripple.litLanternIds) {
          const lantern = sim.lanterns.find((l) => l.id === lanternId);
          if (lantern) {
            lantern.pulseScale = 1.3;
            pondAudio.playLanternLit();
            spawnParticles(lantern.x, lantern.y, 14, 'firefly', '#E8A855');
            spawnSkyLantern(lantern.x, lantern.y, '#E8A855');
            addCue(lantern.x, lantern.y - 0.035, 'Lantern Lit', '#E8A855');
          }
        }

        if (ripple.quote) {
          // Pick a non-overlapping spot across left, center, or right pond zones
          const candidateSpots: [number, number][] = [
            [0.24, 0.28],
            [0.76, 0.28],
            [0.5, 0.24],
            [0.24, 0.56],
            [0.76, 0.56],
            [0.5, 0.72],
            [0.28, 0.74],
            [0.72, 0.74],
          ];
          // Shuffle candidates gently so placement feels organic
          const shuffled = [...candidateSpots].sort(() => Math.random() - 0.5);
          let bestSpot = shuffled[0];
          let bestMinDist = -1;

          for (const spot of shuffled) {
            if (sim.quotes.length === 0) {
              bestSpot = spot;
              break;
            }
            let minDist = Infinity;
            for (const activeQ of sim.quotes) {
              const d = Math.hypot((spot[0] - activeQ.x) * 1.1, (spot[1] - activeQ.y) * 1.4);
              if (d < minDist) minDist = d;
            }
            if (minDist > bestMinDist) {
              bestMinDist = minDist;
              bestSpot = spot;
            }
            if (minDist >= 0.34) break;
          }

          sim.quotes.push({
            text: ripple.quote,
            x: bestSpot[0],
            y: bestSpot[1],
            age: 0,
            maxAge: 6.5,
          });
          if (sim.quotes.length > 4) sim.quotes.shift();
          pondAudio.playWishLantern();
          spawnParticles(bestSpot[0], bestSpot[1], 16, 'firefly', '#F7D888');
        }
      },

      applyCurrentApplied(x, y, _dx, _dy, color) {
        simRef.current.trails.push({ x, y, age: 0, color });
        if (simRef.current.trails.length > 180) {
          simRef.current.trails.shift();
        }
      },

      applyEmoteTriggered(emote) {
        const sim = simRef.current;
        if (emote.kind === 'chime') {
          pondAudio.playChime();
          spawnParticles(emote.x, emote.y, 14, 'firefly', emote.color);
          addCue(emote.x, emote.y - 0.03, `${emote.playerName} · Chime`, emote.color);
        } else if (emote.kind === 'wave') {
          sim.ripples.push({
            id: emote.id,
            x: emote.x,
            y: emote.y,
            color: emote.color,
            age: 0,
            maxAge: 2.6,
            maxRadius: 0.19,
            isResonance: true,
          });
          pondAudio.playRippleNote(4, emote.playerId === sim.localPlayerId, 1.15);
        } else if (emote.kind === 'breathe') {
          spawnParticles(emote.x, emote.y, 10, 'petal', '#A8C7FA');
          addCue(emote.x, emote.y - 0.03, `${emote.playerName} · Calm Breath`, '#A8C7FA');
        }
      },

      applyWishReleased(wish) {
        pondAudio.playWishLantern();
        spawnSkyLantern(wish.x, wish.y, wish.color || '#F4D58D', wish.text, wish.playerName);
        spawnParticles(wish.x, wish.y, 14, 'firefly', '#F4D58D');
        simRef.current.ripples.push({
          id: wish.id,
          x: wish.x,
          y: wish.y,
          color: '#F4D58D',
          age: 0,
          maxAge: 2.8,
          maxRadius: 0.16,
          isResonance: true,
        });
      },

      triggerLocalEmote(kind) {
        const sim = simRef.current;
        pondAudio.unlock();
        if (flagsRef.current.active) {
          callbacksRef.current.onEmoteSend(kind, sim.localCursor.x, sim.localCursor.y);
        }
      },

      triggerLocalWish(text) {
        const sim = simRef.current;
        pondAudio.unlock();
        if (flagsRef.current.active) {
          callbacksRef.current.onWishSend(text, sim.localCursor.x, sim.localCursor.y);
        }
      },

      triggerSessionComplete() {
        pondAudio.unlock();
        pondAudio.playSessionBell();
        spawnParticles(0.5, 0.5, 24, 'firefly', '#F4D58D');
        addCue(0.5, 0.46, 'Calm Session Complete · Take a deep breath', '#F4D58D');
      },
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = window.innerWidth;
        const height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      resize();
      window.addEventListener('resize', resize);

      const toNorm = (clientX: number, clientY: number) => {
        const rect = canvas.getBoundingClientRect();
        return {
          x: clamp((clientX - rect.left) / Math.max(1, rect.width), 0.02, 0.98),
          y: clamp((clientY - rect.top) / Math.max(1, rect.height), 0.02, 0.98),
        };
      };

      const onPointerDown = (e: PointerEvent) => {
        if (!flagsRef.current.active || flagsRef.current.paused) return;
        pondAudio.unlock();
        const pos = toNorm(e.clientX, e.clientY);
        const sim = simRef.current;
        sim.isPointerDown = true;
        sim.pointerDownPos = { ...pos };
        sim.lastDragPos = { ...pos };
        sim.dragDistance = 0;
        sim.localCursor.x = pos.x;
        sim.localCursor.y = pos.y;
      };

      const onPointerMove = (e: PointerEvent) => {
        const pos = toNorm(e.clientX, e.clientY);
        const sim = simRef.current;
        sim.localCursor.x = pos.x;
        sim.localCursor.y = pos.y;

        if (!flagsRef.current.active || flagsRef.current.paused) return;

        const now = performance.now();
        if (now - sim.lastSentMove.time > 34) {
          const moved = Math.hypot(pos.x - sim.lastSentMove.x, pos.y - sim.lastSentMove.y);
          if (moved > 0.004) {
            sim.lastSentMove = { x: pos.x, y: pos.y, time: now };
            callbacksRef.current.onMoveSend(pos.x, pos.y);
          }
        }

        if (sim.isPointerDown) {
          const dx = pos.x - sim.lastDragPos.x;
          const dy = pos.y - sim.lastDragPos.y;
          const stepDist = Math.hypot(dx, dy);
          sim.dragDistance += stepDist;
          if (stepDist > 0.008) {
            sim.trails.push({
              x: pos.x,
              y: pos.y,
              age: 0,
              color: flagsRef.current.localColor,
            });
            if (sim.trails.length > 180) sim.trails.shift();

            if (now - sim.lastCurrentSend > 45) {
              sim.lastCurrentSend = now;
              callbacksRef.current.onCurrentSend(
                pos.x,
                pos.y,
                clamp(dx * 2.5, -0.06, 0.06),
                clamp(dy * 2.5, -0.06, 0.06)
              );
            }
            sim.lastDragPos = { ...pos };
          }
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        const sim = simRef.current;
        if (!sim.isPointerDown) return;
        sim.isPointerDown = false;
        if (!flagsRef.current.active || flagsRef.current.paused) return;

        const pos = toNorm(e.clientX, e.clientY);
        if (sim.dragDistance < 0.025) {
          triggerLocalRipple(pos.x, pos.y, 1.0);
        }
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (!flagsRef.current.active || flagsRef.current.paused) return;

        const key = e.key.toLowerCase();
        const sim = simRef.current;

        if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
          sim.heldKeys.add(key);
        }

        if (!e.repeat && key === ' ') {
          e.preventDefault();
          triggerLocalRipple(sim.localCursor.x, sim.localCursor.y, 1.08);
        } else if (!e.repeat && key === '1') {
          pondAudio.unlock();
          callbacksRef.current.onEmoteSend('chime', sim.localCursor.x, sim.localCursor.y);
        } else if (!e.repeat && key === '2') {
          pondAudio.unlock();
          callbacksRef.current.onEmoteSend('wave', sim.localCursor.x, sim.localCursor.y);
        } else if (!e.repeat && key === '3') {
          pondAudio.unlock();
          callbacksRef.current.onEmoteSend('breathe', sim.localCursor.x, sim.localCursor.y);
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        simRef.current.heldKeys.delete(e.key.toLowerCase());
      };

      const onBlur = () => {
        simRef.current.heldKeys.clear();
        simRef.current.isPointerDown = false;
      };

      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);

      let rafId = 0;
      let lastFrame = performance.now();

      const drawKoi = (
        koi: InterpKoi,
        w: number,
        h: number,
        minDim: number,
        timeSec: number,
        parX: number,
        parY: number
      ) => {
        const depthOffset = 0.012;
        const px = koi.x * w - parX * depthOffset * w;
        const py = koi.y * h - parY * depthOffset * h;
        const depthBob = 1 + Math.sin(timeSec * 0.9 + koi.phase) * 0.04;
        const len = koi.size * minDim * 2.1 * depthBob;
        const bodyWidth = koi.size * minDim * 0.56 * depthBob;
        const colors = getKoiColors(koi.variant);
        const swimPhase = timeSec * (3.2 + koi.speed * 40) + koi.phase;

        // 3D depth cast shadow onto riverbed
        ctx.save();
        ctx.translate(px + 8 - parX * 14, py + 14 - parY * 14);
        ctx.rotate(koi.angle);
        ctx.fillStyle = 'rgba(3, 12, 16, 0.34)';
        ctx.beginPath();
        ctx.ellipse(0, 0, len * 0.44, bodyWidth * 0.68, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(koi.angle);

        // Pectoral fins
        const finFlap = Math.sin(swimPhase) * 0.25;
        ctx.fillStyle = colors.fin;
        ctx.beginPath();
        ctx.ellipse(len * 0.12, -bodyWidth * 0.72, len * 0.16, bodyWidth * 0.36, -0.5 + finFlap, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(len * 0.12, bodyWidth * 0.72, len * 0.16, bodyWidth * 0.36, 0.5 - finFlap, 0, Math.PI * 2);
        ctx.fill();

        // Tail fin with sinusoidal wave
        const tailWag = Math.sin(swimPhase - 1.2) * bodyWidth * 0.65;
        ctx.fillStyle = colors.fin;
        ctx.beginPath();
        ctx.moveTo(-len * 0.36, 0);
        ctx.quadraticCurveTo(-len * 0.58, tailWag - bodyWidth * 0.75, -len * 0.72, tailWag - bodyWidth * 0.45);
        ctx.quadraticCurveTo(-len * 0.54, tailWag, -len * 0.72, tailWag + bodyWidth * 0.45);
        ctx.quadraticCurveTo(-len * 0.58, tailWag + bodyWidth * 0.75, -len * 0.36, 0);
        ctx.fill();

        // Main smooth koi body
        const midWag = Math.sin(swimPhase - 0.5) * bodyWidth * 0.22;
        ctx.fillStyle = colors.body;
        ctx.beginPath();
        ctx.moveTo(len * 0.45, 0);
        ctx.bezierCurveTo(len * 0.32, -bodyWidth * 0.9, -len * 0.05, midWag - bodyWidth * 0.8, -len * 0.42, tailWag * 0.4);
        ctx.bezierCurveTo(-len * 0.05, midWag + bodyWidth * 0.8, len * 0.32, bodyWidth * 0.9, len * 0.45, 0);
        ctx.fill();

        // Subtle 3D dorsal highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.beginPath();
        ctx.ellipse(len * 0.1, midWag * 0.2, len * 0.24, bodyWidth * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();

        // Koi dorsal pattern spots
        ctx.fillStyle = colors.accent;
        ctx.beginPath();
        ctx.ellipse(len * 0.18, -bodyWidth * 0.12, len * 0.13, bodyWidth * 0.38, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-len * 0.08, midWag * 0.6 + bodyWidth * 0.1, len * 0.1, bodyWidth * 0.28, -0.3, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      const drawLotus = (lotus: InterpLotus, w: number, h: number, minDim: number, timeSec: number) => {
        const px = lotus.x * w;
        const py = lotus.y * h;
        const r = lotus.size * minDim * lotus.pulseScale;
        const bloom = lotus.bloom;
        const kind: FlowerKind = lotus.kind || 'lotus';

        const petalColors = [
          ['#E58D7A', '#F4C1B6'],
          ['#EAE2D0', '#FAF7F0'],
          ['#C8AEDF', '#E6D9F2'],
        ][lotus.petalHue % 3];

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(lotus.rotation + Math.sin(timeSec * 0.6 + lotus.x * 10) * 0.06);

        // Soft 3D underwater shadow
        ctx.fillStyle = 'rgba(4, 15, 18, 0.32)';
        ctx.beginPath();
        ctx.arc(4, 6, r * 1.36, 0, Math.PI * 2);
        ctx.fill();

        // Leaf / pad underneath flower
        ctx.fillStyle = kind === 'cherry_blossom' ? 'rgba(34, 86, 70, 0.85)' : 'rgba(26, 78, 69, 0.9)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.35, 0.22, Math.PI * 2 - 0.22);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        if (bloom > 0.22) {
          const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * (1.8 + bloom * 1.4));
          glow.addColorStop(0, `rgba(248, 224, 176, ${0.34 * bloom})`);
          glow.addColorStop(1, 'rgba(248, 224, 176, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, r * 3.2, 0, Math.PI * 2);
          ctx.fill();
        }

        const openScale = 0.45 + bloom * 0.65;

        if (kind === 'waterlily') {
          // Pointed starry 12-petal waterlily
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            ctx.save();
            ctx.rotate(ang);
            ctx.fillStyle = i % 2 === 0 ? '#FAF5EA' : '#F3C5C5';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(r * 0.6 * openScale, -r * 0.2, r * 1.08 * openScale, 0);
            ctx.quadraticCurveTo(r * 0.6 * openScale, r * 0.2, 0, 0);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#F7C948';
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.24 + bloom * 0.1), 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === 'cherry_blossom') {
          // 5 notched sakura petals
          for (let i = 0; i < 5; i++) {
            const ang = (i / 5) * Math.PI * 2;
            ctx.save();
            ctx.rotate(ang);
            ctx.fillStyle = '#F7C9D4';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(r * 0.4 * openScale, -r * 0.42, r * 0.95 * openScale, -r * 0.34, r * 1.0 * openScale, -r * 0.08);
            ctx.lineTo(r * 0.82 * openScale, 0);
            ctx.lineTo(r * 1.0 * openScale, r * 0.08);
            ctx.bezierCurveTo(r * 0.95 * openScale, r * 0.34, r * 0.4 * openScale, r * 0.42, 0, 0);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#D95D7A';
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.18 + bloom * 0.08), 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === 'jasmine') {
          // 6 crisp star-white fragrant petals
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2;
            ctx.save();
            ctx.rotate(ang);
            ctx.fillStyle = '#FAF8F2';
            ctx.beginPath();
            ctx.ellipse(r * 0.56 * openScale, 0, r * 0.52 * openScale, r * 0.17, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#F3C969';
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.19 + bloom * 0.09), 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === 'iris') {
          // 3 wide outer falls + 3 slender inner standards
          for (let i = 0; i < 3; i++) {
            const ang = (i / 3) * Math.PI * 2;
            ctx.save();
            ctx.rotate(ang);
            ctx.fillStyle = '#A88EE0';
            ctx.beginPath();
            ctx.ellipse(r * 0.55 * openScale, 0, r * 0.54 * openScale, r * 0.32, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          for (let i = 0; i < 3; i++) {
            const ang = (i / 3) * Math.PI * 2 + Math.PI / 3;
            ctx.save();
            ctx.rotate(ang);
            ctx.fillStyle = '#DFD2FA';
            ctx.beginPath();
            ctx.ellipse(r * 0.42 * openScale, 0, r * 0.4 * openScale, r * 0.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#F6C85F';
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.18 + bloom * 0.1), 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Classic layered lotus
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2;
            ctx.save();
            ctx.rotate(ang);
            ctx.fillStyle = petalColors[0];
            ctx.beginPath();
            ctx.ellipse(r * 0.55 * openScale, 0, r * 0.52 * openScale, r * 0.24, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2 + 0.35;
            ctx.save();
            ctx.rotate(ang);
            ctx.fillStyle = petalColors[1];
            ctx.beginPath();
            ctx.ellipse(r * 0.36 * openScale, 0, r * 0.36 * openScale, r * 0.18, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = bloom > 0.8 ? '#F7D070' : '#D9A75A';
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.2 + bloom * 0.12), 0, Math.PI * 2);
          ctx.fill();
        }

        if (bloom > 0.04 && bloom < 0.99) {
          ctx.strokeStyle = 'rgba(244, 213, 141, 0.58)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * bloom);
          ctx.stroke();
        }

        ctx.restore();
      };

      const drawLantern = (lantern: InterpLantern, w: number, h: number, minDim: number, timeSec: number) => {
        const px = lantern.x * w;
        const py = lantern.y * h + Math.sin(timeSec * 1.4 + lantern.x * 8) * 2.5;
        const size = minDim * 0.024 * lantern.pulseScale;
        const glowPower = lantern.lit ? 1 : lantern.charge * 0.55;

        ctx.save();
        ctx.translate(px, py);

        // 3D drop shadow on water
        ctx.fillStyle = 'rgba(4, 15, 18, 0.32)';
        ctx.beginPath();
        ctx.roundRect(-size * 1.1 + 4, -size * 1.1 + 6, size * 2.3, size * 2.3, 5);
        ctx.fill();

        if (glowPower > 0.05) {
          const halo = ctx.createRadialGradient(0, 0, size * 0.3, 0, 0, size * (2.6 + glowPower * 2.8));
          halo.addColorStop(0, `rgba(232, 168, 85, ${0.44 * glowPower})`);
          halo.addColorStop(0.5, `rgba(232, 168, 85, ${0.15 * glowPower})`);
          halo.addColorStop(1, 'rgba(232, 168, 85, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, size * 5.4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#3B2820';
        ctx.beginPath();
        ctx.roundRect(-size * 1.15, -size * 1.15, size * 2.3, size * 2.3, 5);
        ctx.fill();

        const flicker = lantern.lit ? 0.92 + Math.sin(timeSec * 7 + lantern.x * 20) * 0.08 : 1;
        ctx.fillStyle = lantern.lit
          ? `rgba(252, 224, 162, ${flicker})`
          : `rgba(${Math.round(lerp(185, 245, lantern.charge))}, ${Math.round(lerp(175, 206, lantern.charge))}, ${Math.round(lerp(160, 140, lantern.charge))}, 0.92)`;
        ctx.beginPath();
        ctx.roundRect(-size * 0.85, -size * 0.85, size * 1.7, size * 1.7, 3);
        ctx.fill();

        if (lantern.lit || lantern.charge > 0.15) {
          ctx.fillStyle = lantern.lit ? '#FFF3D1' : 'rgba(232, 168, 85, 0.7)';
          ctx.beginPath();
          ctx.arc(0, 0, size * (lantern.lit ? 0.38 : 0.24), 0, Math.PI * 2);
          ctx.fill();
        }

        if (!lantern.lit && lantern.charge > 0.04) {
          ctx.strokeStyle = 'rgba(232, 168, 85, 0.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, size * 1.48, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lantern.charge);
          ctx.stroke();
        }

        ctx.restore();
      };

      const drawSkyLantern3D = (
        sl: SkyLantern3D,
        w: number,
        h: number,
        minDim: number,
        timeSec: number,
        parX: number,
        parY: number
      ) => {
        const t = sl.age / sl.maxAge;
        const alpha = t < 0.1 ? t / 0.1 : t > 0.75 ? (1 - t) / 0.25 : 1;
        const perspective = 1 / (1 + sl.z * 0.78);
        const sway = Math.sin(timeSec * 1.8 + sl.x * 12) * 0.008;

        const px = (sl.x + sway) * w + parX * sl.z * 28;
        const py = sl.y * h + parY * sl.z * 28;
        const s = minDim * 0.022 * perspective;

        // Soft 3D water reflection beneath rising lantern
        ctx.save();
        ctx.globalAlpha = alpha * 0.16 * perspective;
        const refGrad = ctx.createRadialGradient(px, py + s * 4.5, 2, px, py + s * 4.5, s * 2.4);
        refGrad.addColorStop(0, sl.color);
        refGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = refGrad;
        ctx.beginPath();
        ctx.ellipse(px, py + s * 4.5, s * 2.2, s * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 3D Lantern Body
        ctx.save();
        ctx.translate(px, py);
        ctx.globalAlpha = alpha;

        const halo = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, s * 3.8);
        halo.addColorStop(0, 'rgba(255, 232, 175, 0.45)');
        halo.addColorStop(0.5, 'rgba(232, 168, 85, 0.14)');
        halo.addColorStop(1, 'rgba(232, 168, 85, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, s * 3.8, 0, Math.PI * 2);
        ctx.fill();

        // Tapered 3D lantern silhouette
        ctx.fillStyle = '#FBE2AD';
        ctx.beginPath();
        ctx.moveTo(-s * 0.75, -s * 0.9);
        ctx.quadraticCurveTo(0, -s * 1.15, s * 0.75, -s * 0.9);
        ctx.lineTo(s * 0.55, s * 0.85);
        ctx.quadraticCurveTo(0, s * 0.98, -s * 0.55, s * 0.85);
        ctx.closePath();
        ctx.fill();

        // Inner ember
        ctx.fillStyle = '#FFF9E6';
        ctx.beginPath();
        ctx.arc(0, s * 0.18, s * 0.34, 0, Math.PI * 2);
        ctx.fill();

        // Optional Wish Message gently floating beside lantern
        if (sl.text) {
          ctx.font = '500 12px "Fraunces", Georgia, serif';
          ctx.fillStyle = 'rgba(249, 244, 232, 0.92)';
          ctx.textAlign = 'center';
          ctx.fillText(`“${sl.text}”`, 0, s * 1.7 + 12);
          if (sl.author) {
            ctx.font = '400 10px "Plus Jakarta Sans", sans-serif';
            ctx.fillStyle = 'rgba(242, 239, 233, 0.6)';
            ctx.fillText(`— ${sl.author}`, 0, s * 1.7 + 26);
          }
        }

        ctx.restore();
      };

      const step = (now: number) => {
        const rawDt = (now - lastFrame) / 1000;
        lastFrame = now;
        const dt = Math.min(rawDt, 0.05);
        const timeSec = now / 1000;

        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        const minDim = Math.min(w, h);
        const sim = simRef.current;
        const flags = flagsRef.current;

        // Smooth 3D parallax camera target
        const targetParX = (sim.localCursor.x - 0.5) * 1.4;
        const targetParY = (sim.localCursor.y - 0.5) * 1.4;
        sim.parallax.x = lerp(sim.parallax.x, targetParX, 3.2 * dt);
        sim.parallax.y = lerp(sim.parallax.y, targetParY, 3.2 * dt);

        // Held WASD / Arrow glide
        if (flags.active && !flags.paused && sim.heldKeys.size > 0) {
          let vx = 0;
          let vy = 0;
          if (sim.heldKeys.has('w') || sim.heldKeys.has('arrowup')) vy -= 1;
          if (sim.heldKeys.has('s') || sim.heldKeys.has('arrowdown')) vy += 1;
          if (sim.heldKeys.has('a') || sim.heldKeys.has('arrowleft')) vx -= 1;
          if (sim.heldKeys.has('d') || sim.heldKeys.has('arrowright')) vx += 1;
          if (vx !== 0 || vy !== 0) {
            const mag = Math.hypot(vx, vy);
            const speed = 0.34;
            sim.localCursor.x = clamp(sim.localCursor.x + (vx / mag) * speed * dt, 0.03, 0.97);
            sim.localCursor.y = clamp(sim.localCursor.y + (vy / mag) * speed * dt, 0.03, 0.97);

            sim.trails.push({
              x: sim.localCursor.x,
              y: sim.localCursor.y,
              age: 0,
              color: flags.localColor,
            });
            if (sim.trails.length > 180) sim.trails.shift();

            if (now - sim.lastSentMove.time > 34) {
              sim.lastSentMove = { x: sim.localCursor.x, y: sim.localCursor.y, time: now };
              callbacksRef.current.onMoveSend(sim.localCursor.x, sim.localCursor.y);
            }
          }
        }

        // Title screen ambient koi & drops
        if (!flags.active) {
          for (const koi of sim.kois) {
            const d = Math.hypot(koi.targetX - koi.x, koi.targetY - koi.y);
            if (d < 0.06 || Math.random() < 0.01) {
              koi.targetX = 0.16 + Math.random() * 0.68;
              koi.targetY = 0.16 + Math.random() * 0.68;
            }
            const desired = Math.atan2(koi.targetY - koi.y, koi.targetX - koi.x);
            koi.angle = lerpAngle(koi.angle, desired, 1.4 * dt);
            koi.x += Math.cos(koi.angle) * koi.speed * dt;
            koi.y += Math.sin(koi.angle) * koi.speed * dt;
          }

          sim.ambientDropTimer -= dt;
          if (sim.ambientDropTimer <= 0) {
            sim.ambientDropTimer = 1.9 + Math.random() * 2.2;
            sim.ripples.push({
              id: `amb_${now}`,
              x: 0.25 + Math.random() * 0.65,
              y: 0.18 + Math.random() * 0.64,
              color: '#88C9BE',
              age: 0,
              maxAge: 2.6,
              maxRadius: 0.12,
              isResonance: false,
            });
          }
        } else {
          const follow = 1 - Math.exp(-11 * dt);
          for (const p of sim.players.values()) {
            p.x = lerp(p.x, p.targetX, follow);
            p.y = lerp(p.y, p.targetY, follow);
          }
          for (const koi of sim.kois) {
            koi.x = lerp(koi.x, koi.targetX, follow * 0.75);
            koi.y = lerp(koi.y, koi.targetY, follow * 0.75);
            koi.angle = lerpAngle(koi.angle, koi.targetAngle, follow);
          }
          for (const lotus of sim.lotuses) {
            lotus.x = lerp(lotus.x, lotus.targetX, follow);
            lotus.y = lerp(lotus.y, lotus.targetY, follow);
            lotus.bloom = lerp(lotus.bloom, lotus.targetBloom, follow * 0.8);
            lotus.pulseScale = lerp(lotus.pulseScale, 1, 5 * dt);
          }
          for (const ln of sim.lanterns) {
            ln.x = lerp(ln.x, ln.targetX, follow);
            ln.y = lerp(ln.y, ln.targetY, follow);
            ln.charge = lerp(ln.charge, ln.targetCharge, follow * 0.85);
            ln.pulseScale = lerp(ln.pulseScale, 1, 5 * dt);
          }
        }

        // Rain micro-ripples when rainIntensity > 0
        if (flags.rainIntensity > 0.05) {
          sim.rainRippleTimer -= dt;
          if (sim.rainRippleTimer <= 0) {
            sim.rainRippleTimer = Math.max(0.08, 0.45 - flags.rainIntensity * 0.34);
            const rx = 0.06 + Math.random() * 0.88;
            const ry = 0.08 + Math.random() * 0.84;
            sim.ripples.push({
              id: `rain_${now}_${Math.random()}`,
              x: rx,
              y: ry,
              color: 'rgba(186, 224, 224, 0.7)',
              age: 0,
              maxAge: 1.25,
              maxRadius: 0.045,
              isResonance: false,
              isRaindrop: true,
            });
            if (Math.random() < 0.28) {
              pondAudio.playRaindropPlink();
            }
          }
        }

        // Gentle drifting ambient petals
        if (!flags.active || sim.stage >= 1) {
          sim.ambientPetalTimer -= dt;
          if (sim.ambientPetalTimer <= 0) {
            sim.ambientPetalTimer = 0.75 + Math.random() * 0.9;
            spawnParticles(Math.random() * 0.9 + 0.05, -0.02, 1, 'petal', '#F2C1BE');
          }
        }

        // Stage water background
        const targetPalette = STAGE_PALETTES[flags.active ? sim.stage : 0];
        const colorRate = 1 - Math.exp(-1.5 * dt);
        for (let i = 0; i < 3; i++) {
          sim.bgColor.top[i] = lerp(sim.bgColor.top[i], targetPalette.top[i], colorRate);
          sim.bgColor.bottom[i] = lerp(sim.bgColor.bottom[i], targetPalette.bottom[i], colorRate);
        }

        const waterGrad = ctx.createLinearGradient(0, 0, 0, h);
        waterGrad.addColorStop(
          0,
          `rgb(${Math.round(sim.bgColor.top[0])}, ${Math.round(sim.bgColor.top[1])}, ${Math.round(sim.bgColor.top[2])})`
        );
        waterGrad.addColorStop(
          1,
          `rgb(${Math.round(sim.bgColor.bottom[0])}, ${Math.round(sim.bgColor.bottom[1])}, ${Math.round(sim.bgColor.bottom[2])})`
        );
        ctx.fillStyle = waterGrad;
        ctx.fillRect(0, 0, w, h);

        // Soft volumetric sunbeams / moonbeams
        for (let b = 0; b < 3; b++) {
          const beamX = (0.2 + b * 0.3 + Math.sin(timeSec * 0.14 + b) * 0.05) * w - sim.parallax.x * 16;
          const beamGrad = ctx.createLinearGradient(beamX, 0, beamX + w * 0.18, h);
          beamGrad.addColorStop(0, targetPalette.beam);
          beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = beamGrad;
          ctx.beginPath();
          ctx.moveTo(beamX - w * 0.05, 0);
          ctx.lineTo(beamX + w * 0.12, 0);
          ctx.lineTo(beamX + w * 0.34, h);
          ctx.lineTo(beamX + w * 0.08, h);
          ctx.closePath();
          ctx.fill();
        }

        // Caustic light mesh shimmer on deep pond bed
        ctx.save();
        ctx.strokeStyle = 'rgba(180, 232, 224, 0.04)';
        ctx.lineWidth = 1.5;
        for (let c = 0; c < 6; c++) {
          const cx = ((0.18 + (c * 0.15) % 0.72) + Math.sin(timeSec * 0.3 + c) * 0.03) * w - sim.parallax.x * 24;
          const cy = ((0.22 + (c * 0.21) % 0.62) + Math.cos(timeSec * 0.25 + c) * 0.03) * h - sim.parallax.y * 24;
          const cr = minDim * (0.08 + Math.sin(timeSec * 0.7 + c * 2) * 0.015);
          ctx.beginPath();
          ctx.ellipse(cx, cy, cr * 1.4, cr * 0.85, timeSec * 0.08 + c, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();

        const ambientGlow = ctx.createRadialGradient(w * 0.5, h * 0.45, minDim * 0.05, w * 0.5, h * 0.45, Math.max(w, h) * 0.65);
        ambientGlow.addColorStop(0, targetPalette.glow);
        ambientGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ambientGlow;
        ctx.fillRect(0, 0, w, h);

        if (flags.active && sim.stage === 3) {
          for (let i = 0; i < 18; i++) {
            const sx = (((i * 197 + 43) % 100) / 100) * w;
            const sy = (((i * 271 + 19) % 100) / 100) * h;
            const twinkle = 0.12 + 0.18 * Math.sin(timeSec * 1.4 + i * 2.1);
            ctx.fillStyle = `rgba(218, 232, 255, ${twinkle})`;
            ctx.beginPath();
            ctx.arc(sx, sy, 1.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Deep submerged riverbed pebbles & swaying waterweeds (z = -2 parallax)
        for (const stone of RIVER_STONES) {
          const parScale = stone.depth === 2 ? 26 : 8;
          ctx.save();
          ctx.translate(stone.x * w - sim.parallax.x * parScale, stone.y * h - sim.parallax.y * parScale);
          ctx.rotate(stone.angle);
          ctx.fillStyle = stone.shade;
          ctx.beginPath();
          ctx.ellipse(0, 0, stone.rx * minDim, stone.ry * minDim, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = stone.depth === 2 ? 'rgba(255,255,255,0.025)' : 'rgba(255, 255, 255, 0.05)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }

        for (const weed of WATER_WEEDS) {
          const wx = weed.x * w - sim.parallax.x * 22;
          const wy = weed.y * h - sim.parallax.y * 22;
          const sway = Math.sin(timeSec * 1.1 + weed.phase) * minDim * 0.018;
          const tipY = wy - weed.len * minDim;
          ctx.strokeStyle = 'rgba(30, 86, 76, 0.45)';
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.quadraticCurveTo(wx + sway * 0.6, (wy + tipY) * 0.5, wx + sway, tipY);
          ctx.stroke();
        }

        // Koi layer (z = -1)
        for (const koi of sim.kois) {
          drawKoi(koi, w, h, minDim, timeSec, sim.parallax.x, sim.parallax.y);
        }

        // Gentle current trails
        for (let i = sim.trails.length - 1; i >= 0; i--) {
          const t = sim.trails[i];
          t.age += dt;
          if (t.age >= 1.1) {
            sim.trails.splice(i, 1);
            continue;
          }
          const alpha = (1 - t.age / 1.1) * 0.28;
          ctx.fillStyle = t.color;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(t.x * w, t.y * h, (1 - t.age / 1.1) * 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        // Surface Water Ripples with subtle 3D specular highlight & inner trough
        for (let i = sim.ripples.length - 1; i >= 0; i--) {
          const r = sim.ripples[i];
          r.age += dt;
          if (r.age >= r.maxAge) {
            sim.ripples.splice(i, 1);
            continue;
          }
          const progress = r.age / r.maxAge;
          const eased = 1 - Math.pow(1 - progress, 2.2);
          const radius = eased * r.maxRadius * minDim;
          const baseAlpha = r.isRaindrop ? 0.3 : r.isResonance ? 0.65 : 0.48;
          const alpha = (1 - progress) * baseAlpha;

          ctx.save();
          // Outer crest
          ctx.strokeStyle = r.color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = r.isResonance ? 2.4 : r.isRaindrop ? 1.1 : 1.7;
          ctx.beginPath();
          ctx.arc(r.x * w, r.y * h, radius, 0, Math.PI * 2);
          ctx.stroke();

          // Specular highlight arc for 3D surface curvature
          if (!r.isRaindrop && radius > 12) {
            ctx.strokeStyle = 'rgba(248, 245, 238, 0.55)';
            ctx.globalAlpha = alpha * 0.65;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(r.x * w, r.y * h, radius - 1.5, Math.PI * 1.1, Math.PI * 1.75);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(242, 239, 233, 0.45)';
            ctx.globalAlpha = alpha * 0.48;
            ctx.beginPath();
            ctx.arc(r.x * w, r.y * h, radius * 0.7, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Lily Pads
        for (const pad of LILY_PADS) {
          const bobX = Math.sin(timeSec * 0.7 + pad.x * 12) * 2;
          const bobY = Math.cos(timeSec * 0.6 + pad.y * 12) * 2;
          const px = pad.x * w + bobX;
          const py = pad.y * h + bobY;
          const rad = pad.radius * minDim;

          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(pad.angle + Math.sin(timeSec * 0.35 + pad.x * 5) * 0.04);

          ctx.fillStyle = 'rgba(5, 18, 20, 0.28)';
          ctx.beginPath();
          ctx.arc(4, 6, rad, pad.notch * 0.5, Math.PI * 2 - pad.notch * 0.5);
          ctx.lineTo(4, 6);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = `hsl(${164 + pad.hueShift}, 42%, 23%)`;
          ctx.beginPath();
          ctx.arc(0, 0, rad, pad.notch * 0.5, Math.PI * 2 - pad.notch * 0.5);
          ctx.lineTo(0, 0);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(180, 220, 200, 0.16)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }

        // Lotuses & Paper Lanterns
        for (const lotus of sim.lotuses) {
          drawLotus(lotus, w, h, minDim, timeSec);
        }
        for (const lantern of sim.lanterns) {
          drawLantern(lantern, w, h, minDim, timeSec);
        }

        // 3D Rising Sky Lanterns & Wish Lanterns (z > 0)
        for (let i = sim.skyLanterns.length - 1; i >= 0; i--) {
          const sl = sim.skyLanterns[i];
          sl.age += dt;
          if (sl.age >= sl.maxAge) {
            sim.skyLanterns.splice(i, 1);
            continue;
          }
          sl.x += sl.vx * dt;
          sl.y += sl.vy * dt;
          sl.z += sl.vz * dt;
          drawSkyLantern3D(sl, w, h, minDim, timeSec, sim.parallax.x, sim.parallax.y);
        }

        // Pooled Particles
        for (const p of sim.particles) {
          if (!p.active) continue;
          p.age += dt;
          if (p.age >= p.maxAge || p.y > 1.05) {
            p.active = false;
            continue;
          }
          p.x += p.vx * dt + (p.kind === 'petal' ? Math.sin(timeSec * 1.6 + p.rotation) * 0.008 * dt : 0);
          p.y += p.vy * dt + (p.kind === 'petal' ? 0.016 * dt : 0);
          p.rotation += p.vRot * dt;

          const lifeFade = Math.sin((p.age / p.maxAge) * Math.PI);
          ctx.save();
          ctx.translate(p.x * w + sim.parallax.x * p.z * 16, p.y * h + sim.parallax.y * p.z * 16);
          ctx.rotate(p.rotation);
          ctx.globalAlpha = lifeFade * 0.85;
          ctx.fillStyle = p.color;

          if (p.kind === 'petal') {
            ctx.beginPath();
            ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(0, 0, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Gentle Rain Streaks overlay
        if (flags.rainIntensity > 0.05) {
          const activeStreaks = Math.ceil(sim.rainStreaks.length * flags.rainIntensity);
          ctx.save();
          ctx.strokeStyle = 'rgba(210, 235, 238, 0.35)';
          ctx.lineWidth = 1;
          for (let i = 0; i < activeStreaks; i++) {
            const st = sim.rainStreaks[i];
            st.y += st.speed * dt;
            st.x -= st.speed * 0.14 * dt;
            if (st.y > 1.05 || st.x < -0.05) {
              st.y = -0.04;
              st.x = Math.random() * 1.1;
            }
            ctx.globalAlpha = st.alpha * flags.rainIntensity;
            ctx.beginPath();
            ctx.moveTo(st.x * w, st.y * h);
            ctx.lineTo((st.x - 0.006) * w, (st.y + st.len) * h);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Synchronized Breathing Guide Ring (multi-pattern)
        if (flags.active && flags.showBreathingGuide) {
          const syncedSeconds = (Date.now() + sim.serverTimeOffset) / 1000;
          let phaseLabel = 'Inhale';
          let scale = 0.52;

          if (flags.breathingPattern === '478') {
            // 4s Inhale, 7s Hold, 8s Exhale (19s total)
            const cycle = syncedSeconds % 19;
            if (cycle < 4) {
              const t = cycle / 4;
              scale = 0.52 + 0.48 * (0.5 - 0.5 * Math.cos(t * Math.PI));
              phaseLabel = `Inhale · ${Math.ceil(4 - cycle)}`;
            } else if (cycle < 11) {
              scale = 1.0;
              phaseLabel = `Hold · ${Math.ceil(11 - cycle)}`;
            } else {
              const t = (cycle - 11) / 8;
              scale = 1.0 - 0.48 * (0.5 - 0.5 * Math.cos(t * Math.PI));
              phaseLabel = `Exhale · ${Math.ceil(19 - cycle)}`;
            }
          } else if (flags.breathingPattern === 'coherent') {
            // 5s Inhale, 5s Exhale (10s total)
            const cycle = syncedSeconds % 10;
            if (cycle < 5) {
              const t = cycle / 5;
              scale = 0.52 + 0.48 * (0.5 - 0.5 * Math.cos(t * Math.PI));
              phaseLabel = `Inhale · ${Math.ceil(5 - cycle)}`;
            } else {
              const t = (cycle - 5) / 5;
              scale = 1.0 - 0.48 * (0.5 - 0.5 * Math.cos(t * Math.PI));
              phaseLabel = `Exhale · ${Math.ceil(10 - cycle)}`;
            }
          } else {
            // 4-4-4 Box Calm (12s total)
            const cycle = syncedSeconds % 12;
            if (cycle < 4) {
              const t = cycle / 4;
              scale = 0.52 + 0.48 * (0.5 - 0.5 * Math.cos(t * Math.PI));
              phaseLabel = `Inhale · ${Math.ceil(4 - cycle)}`;
            } else if (cycle < 8) {
              scale = 1.0;
              phaseLabel = `Hold · ${Math.ceil(8 - cycle)}`;
            } else {
              const t = (cycle - 8) / 4;
              scale = 1.0 - 0.48 * (0.5 - 0.5 * Math.cos(t * Math.PI));
              phaseLabel = `Exhale · ${Math.ceil(12 - cycle)}`;
            }
          }

          const baseR = minDim * 0.165;
          const ringR = baseR * scale;

          ctx.save();
          ctx.translate(w * 0.5, h * 0.5);

          ctx.strokeStyle = 'rgba(242, 239, 233, 0.14)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, baseR, 0, Math.PI * 2);
          ctx.stroke();

          // Rotating sacred lotus geometry petals inside breathing ring
          const petalRot = timeSec * 0.15;
          ctx.strokeStyle = 'rgba(124, 198, 184, 0.22)';
          ctx.lineWidth = 1;
          for (let i = 0; i < 6; i++) {
            const ang = petalRot + (i / 6) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * ringR * 0.25, Math.sin(ang) * ringR * 0.25, ringR * 0.72, 0, Math.PI * 2);
            ctx.stroke();
          }

          const ringGlow = ctx.createRadialGradient(0, 0, ringR * 0.2, 0, 0, ringR);
          ringGlow.addColorStop(0, 'rgba(124, 198, 184, 0.04)');
          ringGlow.addColorStop(1, 'rgba(124, 198, 184, 0.18)');
          ctx.fillStyle = ringGlow;
          ctx.beginPath();
          ctx.arc(0, 0, ringR, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(242, 239, 233, 0.65)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, ringR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
          ctx.fillStyle = 'rgba(242, 239, 233, 0.88)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(phaseLabel, 0, 0);
          ctx.restore();
        }

        // Player spirit cursors
        if (flags.active) {
          for (const p of sim.players.values()) {
            const px = p.x * w;
            const py = p.y * h;
            ctx.save();
            ctx.translate(px, py);

            const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
            aura.addColorStop(0, p.color);
            aura.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.globalAlpha = 0.45;
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(0, 0, 22, 0, Math.PI * 2);
            ctx.fill();

            ctx.globalAlpha = 0.95;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
            ctx.fill();

            ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
            ctx.fillStyle = 'rgba(242, 239, 233, 0.84)';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(p.name, 12, 0);
            ctx.restore();
          }

          const lx = sim.localCursor.x * w;
          const ly = sim.localCursor.y * h;
          ctx.save();
          ctx.translate(lx, ly);

          const localAura = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
          localAura.addColorStop(0, flags.localColor);
          localAura.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = 0.34;
          ctx.fillStyle = localAura;
          ctx.beginPath();
          ctx.arc(0, 0, 24, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = flags.localColor;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 8, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#F2EFE9';
          ctx.beginPath();
          ctx.arc(0, 0, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Uplifting Pond Quotes shown across left, center, and right without overlapping
        for (let i = sim.quotes.length - 1; i >= 0; i--) {
          const q = sim.quotes[i];
          q.age += dt;
          if (q.age >= q.maxAge) {
            sim.quotes.splice(i, 1);
            continue;
          }
          const t = q.age / q.maxAge;
          const alpha = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
          const fontSize = Math.max(16, Math.min(26, w * 0.032));
          const displayLabel = `“${q.text}”`;

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = `400 ${Math.round(fontSize)}px "Fraunces", Georgia, serif`;
          const textWidth = ctx.measureText(displayLabel).width;
          const halfPad = textWidth * 0.5 + 18;
          const qx = clamp(q.x * w, halfPad, Math.max(halfPad, w - halfPad));
          const qy = clamp(q.y * h - t * 22, 86, Math.max(110, h - 96));

          // Soft ambient light behind quote
          const glowRx = Math.min(w * 0.44, Math.max(120, textWidth * 0.65));
          const qGlow = ctx.createRadialGradient(qx, qy, 8, qx, qy, glowRx);
          qGlow.addColorStop(0, 'rgba(13, 38, 43, 0.76)');
          qGlow.addColorStop(0.65, 'rgba(13, 38, 43, 0.38)');
          qGlow.addColorStop(1, 'rgba(13, 38, 43, 0)');
          ctx.fillStyle = qGlow;
          ctx.beginPath();
          ctx.ellipse(qx, qy, glowRx, 48, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#F7DF9C';
          ctx.fillText(displayLabel, qx, qy);
          ctx.restore();
        }

        // Floating calm cues
        for (let i = sim.cues.length - 1; i >= 0; i--) {
          const c = sim.cues[i];
          c.age += dt;
          if (c.age >= c.maxAge) {
            sim.cues.splice(i, 1);
            continue;
          }
          const t = c.age / c.maxAge;
          const alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
          const rise = t * 24;

          ctx.save();
          ctx.globalAlpha = alpha * 0.94;
          ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = c.color;
          ctx.fillText(c.text, c.x * w, c.y * h - rise);
          ctx.restore();
        }

        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
        canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
      };
    }, []);

    return (
      <div className="fixed inset-0 z-0 overflow-hidden bg-[#0D262B]">
        <canvas
          ref={canvasRef}
          className="block h-full w-full cursor-crosshair touch-none"
          aria-label="Interactive Kindered koi pond"
        />
      </div>
    );
  }
);
