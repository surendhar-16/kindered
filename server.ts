import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { UPLIFTING_QUOTES } from './src/shared/types.ts';
import type {
  ClientToServerMessage,
  EmoteBroadcast,
  FlowerKind,
  KoiEntity,
  KoiVariant,
  LanternEntity,
  LotusEntity,
  PlayerState,
  PondStage,
  RippleBroadcast,
  RoomSnapshot,
  ServerToClientMessage,
  WishBroadcast,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface InternalPlayer extends PlayerState {
  ws: WebSocket;
  lastMoveBroadcast: number;
}

interface RecentRipple {
  id: string;
  playerId: string;
  playerName: string;
  x: number;
  y: number;
  time: number;
}

interface KoiInternal extends KoiEntity {
  targetX: number;
  targetY: number;
  turnBias: number;
  curiosityTimer: number;
}

interface InternalRoom {
  roomCode: string;
  isPublic: boolean;
  harmony: number;
  lanternsLitCount: number;
  blossomsOpenedCount: number;
  resonancesCount: number;
  quoteIndex: number;
  stage: PondStage;
  players: Map<string, InternalPlayer>;
  lotuses: LotusEntity[];
  lanterns: LanternEntity[];
  kois: KoiInternal[];
  recentRipples: RecentRipple[];
  lastEmptyAt: number;
}

const rooms = new Map<string, InternalRoom>();
let nextEntityCounter = 1;

function makeId(prefix: string): string {
  nextEntityCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${nextEntityCounter.toString(36)}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function computeStage(harmony: number): PondStage {
  if (harmony >= 45) return 3;
  if (harmony >= 25) return 2;
  if (harmony >= 10) return 1;
  return 0;
}

const FLOWER_KINDS: FlowerKind[] = ['lotus', 'waterlily', 'cherry_blossom', 'jasmine', 'iris'];

function createLotus(idSeed?: string, indexHint = 0): LotusEntity {
  return {
    id: idSeed ?? makeId('lotus'),
    x: 0.12 + Math.random() * 0.76,
    y: 0.14 + Math.random() * 0.72,
    vx: (Math.random() - 0.5) * 0.004,
    vy: (Math.random() - 0.5) * 0.004,
    bloom: 0,
    petalHue: Math.floor(Math.random() * 3),
    kind: FLOWER_KINDS[indexHint % FLOWER_KINDS.length],
    rotation: Math.random() * Math.PI * 2,
    size: 0.022 + Math.random() * 0.008,
    cooldown: 0,
    contributors: [],
  };
}

function createLantern(idSeed?: string): LanternEntity {
  return {
    id: idSeed ?? makeId('lantern'),
    x: 0.14 + Math.random() * 0.72,
    y: 0.16 + Math.random() * 0.68,
    vx: (Math.random() - 0.5) * 0.005,
    vy: (Math.random() - 0.5) * 0.005,
    charge: 0,
    lit: false,
    litTimer: 0,
    noteIndex: Math.floor(Math.random() * 8),
    contributors: [],
    contributorIds: [],
  };
}

const KOI_VARIANTS: KoiVariant[] = [
  'kohaku',
  'gold',
  'indigo',
  'calico',
  'pearl',
  'emerald',
  'sunburst',
  'moonstone',
];

function createKoi(index: number): KoiInternal {
  const x = 0.12 + Math.random() * 0.76;
  const y = 0.12 + Math.random() * 0.76;
  return {
    id: `koi_${index}`,
    x,
    y,
    angle: Math.random() * Math.PI * 2,
    speed: 0.028 + Math.random() * 0.02,
    size: 0.02 + (index % 3) * 0.004,
    variant: KOI_VARIANTS[index % KOI_VARIANTS.length],
    targetX: 0.18 + Math.random() * 0.64,
    targetY: 0.18 + Math.random() * 0.64,
    turnBias: (Math.random() - 0.5) * 0.4,
    curiosityTimer: 0,
  };
}

function createRoom(rawCode: string): InternalRoom {
  const roomCode = normalizeRoomCode(rawCode);
  const isPublic = roomCode === 'POND';
  const lotuses: LotusEntity[] = [];
  for (let i = 0; i < 12; i++) {
    lotuses.push(createLotus(`lotus_init_${i}`, i));
  }
  const lanterns: LanternEntity[] = [];
  for (let i = 0; i < 6; i++) {
    lanterns.push(createLantern(`lantern_init_${i}`));
  }
  const kois: KoiInternal[] = [];
  for (let i = 0; i < 18; i++) {
    kois.push(createKoi(i));
  }

  const room: InternalRoom = {
    roomCode,
    isPublic,
    harmony: 0,
    lanternsLitCount: 0,
    blossomsOpenedCount: 0,
    resonancesCount: 0,
    quoteIndex: 0,
    stage: 0,
    players: new Map(),
    lotuses,
    lanterns,
    kois,
    recentRipples: [],
    lastEmptyAt: Date.now(),
  };

  rooms.set(roomCode, room);
  return room;
}

function normalizeRoomCode(code: string): string {
  const cleaned = (code || 'POND').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return cleaned.length > 0 ? cleaned : 'POND';
}

function getOrCreateRoom(code: string): InternalRoom {
  const normalized = normalizeRoomCode(code);
  return rooms.get(normalized) ?? createRoom(normalized);
}

function serializePlayer(p: InternalPlayer): PlayerState {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    x: p.x,
    y: p.y,
    ripplesCreated: p.ripplesCreated,
    lanternsLit: p.lanternsLit,
    blossomsOpened: p.blossomsOpened,
  };
}

function serializeKoi(k: KoiInternal): KoiEntity {
  return {
    id: k.id,
    x: k.x,
    y: k.y,
    angle: k.angle,
    speed: k.speed,
    size: k.size,
    variant: k.variant,
  };
}

function serializeRoom(room: InternalRoom): RoomSnapshot {
  return {
    roomCode: room.roomCode,
    isPublic: room.isPublic,
    harmony: room.harmony,
    lanternsLitCount: room.lanternsLitCount,
    blossomsOpenedCount: room.blossomsOpenedCount,
    resonancesCount: room.resonancesCount,
    stage: room.stage,
    players: Array.from(room.players.values()).map(serializePlayer),
    lotuses: room.lotuses,
    lanterns: room.lanterns,
    kois: room.kois.map(serializeKoi),
  };
}

function sendTo(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoom(room: InternalRoom, msg: ServerToClientMessage, excludeId?: string): void {
  const payload = JSON.stringify(msg);
  for (const player of room.players.values()) {
    if (excludeId && player.id === excludeId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(payload);
    }
  }
}

function stepRoomSimulation(room: InternalRoom, dt: number, now: number): void {
  // Prune expired ripples (> 2.2s)
  room.recentRipples = room.recentRipples.filter((r) => now - r.time < 2200);

  // Update lotuses
  for (const lotus of room.lotuses) {
    lotus.x += lotus.vx * dt;
    lotus.y += lotus.vy * dt;
    lotus.vx *= 0.96;
    lotus.vy *= 0.96;
    lotus.rotation += 0.08 * dt;

    // Gentle margin bounce
    if (lotus.x < 0.08) {
      lotus.x = 0.08;
      lotus.vx = Math.abs(lotus.vx) + 0.002;
    } else if (lotus.x > 0.92) {
      lotus.x = 0.92;
      lotus.vx = -Math.abs(lotus.vx) - 0.002;
    }
    if (lotus.y < 0.1) {
      lotus.y = 0.1;
      lotus.vy = Math.abs(lotus.vy) + 0.002;
    } else if (lotus.y > 0.9) {
      lotus.y = 0.9;
      lotus.vy = -Math.abs(lotus.vy) - 0.002;
    }

    if (lotus.bloom >= 1) {
      lotus.cooldown -= dt;
      if (lotus.cooldown <= 0) {
        // Gently close & drift to a new quiet corner soon after blooming
        lotus.bloom = 0;
        lotus.contributors = [];
        lotus.kind = FLOWER_KINDS[Math.floor(Math.random() * FLOWER_KINDS.length)];
        lotus.x = 0.12 + Math.random() * 0.76;
        lotus.y = 0.14 + Math.random() * 0.72;
        lotus.vx = (Math.random() - 0.5) * 0.006;
        lotus.vy = (Math.random() - 0.5) * 0.006;
      }
    } else if (lotus.bloom > 0) {
      // Very slow natural settling if not nourished
      lotus.bloom = Math.max(0, lotus.bloom - 0.012 * dt);
    }
  }

  // Update lanterns
  for (const lantern of room.lanterns) {
    lantern.x += lantern.vx * dt;
    lantern.y += lantern.vy * dt;
    lantern.vx *= 0.97;
    lantern.vy *= 0.97;

    if (lantern.x < 0.09) {
      lantern.x = 0.09;
      lantern.vx = Math.abs(lantern.vx) + 0.003;
    } else if (lantern.x > 0.91) {
      lantern.x = 0.91;
      lantern.vx = -Math.abs(lantern.vx) - 0.003;
    }
    if (lantern.y < 0.11) {
      lantern.y = 0.11;
      lantern.vy = Math.abs(lantern.vy) + 0.003;
    } else if (lantern.y > 0.89) {
      lantern.y = 0.89;
      lantern.vy = -Math.abs(lantern.vy) - 0.003;
    }

    if (lantern.lit) {
      lantern.litTimer += dt;
      if (lantern.litTimer >= 7) {
        // Re-seed as a fresh unlit lantern peacefully soon after lighting
        lantern.lit = false;
        lantern.litTimer = 0;
        lantern.charge = 0;
        lantern.contributors = [];
        lantern.contributorIds = [];
        lantern.x = 0.14 + Math.random() * 0.72;
        lantern.y = 0.16 + Math.random() * 0.68;
        lantern.vx = (Math.random() - 0.5) * 0.006;
        lantern.vy = (Math.random() - 0.5) * 0.006;
        lantern.noteIndex = Math.floor(Math.random() * 8);
      }
    } else if (lantern.charge > 0) {
      lantern.charge = Math.max(0, lantern.charge - 0.015 * dt);
    }
  }

  // Update koi
  for (const koi of room.kois) {
    if (koi.curiosityTimer > 0) {
      koi.curiosityTimer -= dt;
    }
    const dToTarget = dist(koi.x, koi.y, koi.targetX, koi.targetY);
    if (dToTarget < 0.06 || Math.random() < 0.015) {
      koi.targetX = 0.12 + Math.random() * 0.76;
      koi.targetY = 0.12 + Math.random() * 0.76;
    }

    const desiredAngle = Math.atan2(koi.targetY - koi.y, koi.targetX - koi.x);
    let angleDiff = desiredAngle - koi.angle;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const turnRate = koi.curiosityTimer > 0 ? 1.8 : 1.1;
    koi.angle += clamp(angleDiff, -turnRate * dt, turnRate * dt) + Math.sin(now * 0.001 + koi.turnBias * 10) * 0.012;

    const currentSpeed = koi.curiosityTimer > 0 ? koi.speed * 1.45 : koi.speed;
    koi.x += Math.cos(koi.angle) * currentSpeed * dt;
    koi.y += Math.sin(koi.angle) * currentSpeed * dt;

    // Keep koi softly within pond bounds
    if (koi.x < 0.06 || koi.x > 0.94 || koi.y < 0.07 || koi.y > 0.93) {
      koi.targetX = 0.5;
      koi.targetY = 0.5;
      koi.x = clamp(koi.x, 0.04, 0.96);
      koi.y = clamp(koi.y, 0.05, 0.95);
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const publicRoom = getOrCreateRoom('POND');
    res.json({
      publicPond: {
        roomCode: publicRoom.roomCode,
        players: publicRoom.players.size,
        harmony: publicRoom.harmony,
        stage: publicRoom.stage,
      },
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  // Pre-seed the public sanctuary pond
  getOrCreateRoom('POND');

  wss.on('connection', (ws) => {
    const playerId = makeId('p');
    let currentRoom: InternalRoom | null = null;
    let currentPlayer: InternalPlayer | null = null;

    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'join') {
        // Leave previous room if re-joining
        if (currentRoom && currentPlayer) {
          currentRoom.players.delete(currentPlayer.id);
          broadcastRoom(currentRoom, { type: 'player:left', playerId: currentPlayer.id });
          if (currentRoom.players.size === 0) {
            currentRoom.lastEmptyAt = Date.now();
          }
        }

        const room = getOrCreateRoom(msg.roomCode);
        const safeName = (msg.name || 'Wanderer').trim().slice(0, 16) || 'Wanderer';
        const safeColor = /^#[0-9A-Fa-f]{6}$/.test(msg.color) ? msg.color : '#E8A855';

        const player: InternalPlayer = {
          id: playerId,
          name: safeName,
          color: safeColor,
          x: 0.35 + Math.random() * 0.3,
          y: 0.35 + Math.random() * 0.3,
          ripplesCreated: 0,
          lanternsLit: 0,
          blossomsOpened: 0,
          ws,
          lastMoveBroadcast: 0,
        };

        room.players.set(playerId, player);
        currentRoom = room;
        currentPlayer = player;

        sendTo(ws, {
          type: 'init',
          playerId,
          serverTime: Date.now(),
          room: serializeRoom(room),
        });

        broadcastRoom(
          room,
          {
            type: 'player:joined',
            player: serializePlayer(player),
          },
          playerId
        );
        return;
      }

      if (!currentRoom || !currentPlayer) return;

      if (msg.type === 'move') {
        currentPlayer.x = clamp(msg.x, 0.02, 0.98);
        currentPlayer.y = clamp(msg.y, 0.02, 0.98);
        const now = Date.now();
        if (now - currentPlayer.lastMoveBroadcast >= 30) {
          currentPlayer.lastMoveBroadcast = now;
          broadcastRoom(
            currentRoom,
            {
              type: 'player:moved',
              playerId: currentPlayer.id,
              x: currentPlayer.x,
              y: currentPlayer.y,
            },
            currentPlayer.id
          );
        }
        return;
      }

      if (msg.type === 'ripple') {
        const now = Date.now();
        const rx = clamp(msg.x, 0.02, 0.98);
        const ry = clamp(msg.y, 0.02, 0.98);
        const strength = clamp(msg.strength || 1, 0.5, 1.5);
        const noteIndex = clamp(Math.floor(msg.noteIndex || 0), 0, 11);

        currentPlayer.x = rx;
        currentPlayer.y = ry;
        currentPlayer.ripplesCreated += 1;

        // Check cooperative resonance with another player's recent ripple
        let resonance: RippleBroadcast['resonance'] | undefined;
        const partnerNames = new Set<string>();
        let resX = rx;
        let resY = ry;

        for (const prev of currentRoom.recentRipples) {
          if (prev.playerId !== currentPlayer.id && now - prev.time < 1900) {
            const d = dist(rx, ry, prev.x, prev.y);
            if (d < 0.19) {
              partnerNames.add(prev.playerName);
              resX = (rx + prev.x) * 0.5;
              resY = (ry + prev.y) * 0.5;
            }
          }
        }

        if (partnerNames.size > 0) {
          resonance = {
            x: resX,
            y: resY,
            partnerNames: Array.from(partnerNames),
          };
          currentRoom.resonancesCount += 1;
          currentRoom.harmony += 2;
        }

        const rippleId = makeId('rip');
        currentRoom.recentRipples.push({
          id: rippleId,
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          x: rx,
          y: ry,
          time: now,
        });

        const bloomedLotusIds: string[] = [];
        const litLanternIds: string[] = [];
        const influenceRadius = 0.14 * strength;

        // Affect lotuses
        for (const lotus of currentRoom.lotuses) {
          const d = dist(rx, ry, lotus.x, lotus.y);
          if (d < influenceRadius) {
            const falloff = 1 - d / influenceRadius;
            const pushX = d > 0.001 ? ((lotus.x - rx) / d) * 0.015 * falloff : 0;
            const pushY = d > 0.001 ? ((lotus.y - ry) / d) * 0.015 * falloff : 0;
            lotus.vx += pushX;
            lotus.vy += pushY;

            if (lotus.bloom < 1) {
              const prevBloom = lotus.bloom;
              const boost = (resonance ? 0.62 : 0.38) * (0.5 + 0.5 * falloff);
              lotus.bloom = clamp(lotus.bloom + boost, 0, 1);
              if (!lotus.contributors.includes(currentPlayer.name)) {
                lotus.contributors.push(currentPlayer.name);
              }
              if (prevBloom < 1 && lotus.bloom >= 1) {
                lotus.cooldown = 5.5;
                bloomedLotusIds.push(lotus.id);
                currentRoom.blossomsOpenedCount += 1;
                currentRoom.harmony += 1;
                currentPlayer.blossomsOpened += 1;
              }
            }
          }
        }

        // Affect lanterns
        for (const lantern of currentRoom.lanterns) {
          const d = dist(rx, ry, lantern.x, lantern.y);
          if (d < influenceRadius * 1.1) {
            const falloff = 1 - d / (influenceRadius * 1.1);
            const pushX = d > 0.001 ? ((lantern.x - rx) / d) * 0.018 * falloff : 0;
            const pushY = d > 0.001 ? ((lantern.y - ry) / d) * 0.018 * falloff : 0;
            lantern.vx += pushX;
            lantern.vy += pushY;

            if (!lantern.lit) {
              if (!lantern.contributorIds.includes(currentPlayer.id)) {
                lantern.contributorIds.push(currentPlayer.id);
                lantern.contributors.push(currentPlayer.name);
              }
              const coopBonus = lantern.contributorIds.length > 1 || resonance ? 1.45 : 1;
              lantern.charge = clamp(lantern.charge + 0.44 * coopBonus * (0.5 + 0.5 * falloff), 0, 1);
              if (lantern.charge >= 1) {
                lantern.lit = true;
                lantern.litTimer = 0;
                litLanternIds.push(lantern.id);
                currentRoom.lanternsLitCount += 1;
                currentRoom.harmony += 2;
                currentPlayer.lanternsLit += 1;
              }
            }
          }
        }

        // Attract up to 2 nearby koi gently
        let attracted = 0;
        for (const koi of currentRoom.kois) {
          if (dist(rx, ry, koi.x, koi.y) < 0.34 && attracted < 2) {
            koi.targetX = clamp(rx + (Math.random() - 0.5) * 0.06, 0.1, 0.9);
            koi.targetY = clamp(ry + (Math.random() - 0.5) * 0.06, 0.1, 0.9);
            koi.curiosityTimer = 3.5;
            attracted += 1;
          }
        }

        currentRoom.stage = computeStage(currentRoom.harmony);

        let quote: string | undefined;
        if (bloomedLotusIds.length > 0 || litLanternIds.length > 0) {
          const totalMilestones = currentRoom.lanternsLitCount + currentRoom.blossomsOpenedCount;
          if (totalMilestones > 0 && totalMilestones % 2 === 0) {
            quote = UPLIFTING_QUOTES[currentRoom.quoteIndex % UPLIFTING_QUOTES.length];
            currentRoom.quoteIndex += 1;
          }
        }

        const rippleMsg: RippleBroadcast = {
          id: rippleId,
          localNonce: msg.localNonce,
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          color: currentPlayer.color,
          x: rx,
          y: ry,
          strength,
          noteIndex,
          resonance,
          bloomedLotusIds,
          litLanternIds,
          quote,
        };

        broadcastRoom(currentRoom, {
          type: 'ripple:created',
          ripple: rippleMsg,
        });
        return;
      }

      if (msg.type === 'current') {
        const cx = clamp(msg.x, 0.02, 0.98);
        const cy = clamp(msg.y, 0.02, 0.98);
        const dx = clamp(msg.dx, -0.08, 0.08);
        const dy = clamp(msg.dy, -0.08, 0.08);

        for (const lotus of currentRoom.lotuses) {
          const d = dist(cx, cy, lotus.x, lotus.y);
          if (d < 0.14) {
            const f = 1 - d / 0.14;
            lotus.vx += dx * 0.45 * f;
            lotus.vy += dy * 0.45 * f;
          }
        }
        for (const lantern of currentRoom.lanterns) {
          const d = dist(cx, cy, lantern.x, lantern.y);
          if (d < 0.16) {
            const f = 1 - d / 0.16;
            lantern.vx += dx * 0.55 * f;
            lantern.vy += dy * 0.55 * f;
          }
        }

        broadcastRoom(
          currentRoom,
          {
            type: 'current:applied',
            playerId: currentPlayer.id,
            color: currentPlayer.color,
            x: cx,
            y: cy,
            dx,
            dy,
          },
          currentPlayer.id
        );
        return;
      }

      if (msg.type === 'emote') {
        const emote: EmoteBroadcast = {
          id: makeId('emo'),
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          color: currentPlayer.color,
          kind: msg.kind,
          x: clamp(msg.x, 0.05, 0.95),
          y: clamp(msg.y, 0.05, 0.95),
        };
        broadcastRoom(currentRoom, {
          type: 'emote:triggered',
          emote,
        });
        return;
      }

      if (msg.type === 'wish') {
        const cleanText = (msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 64);
        if (!cleanText) return;
        currentRoom.harmony += 1;
        currentRoom.lanternsLitCount += 1;
        currentPlayer.lanternsLit += 1;
        currentRoom.stage = computeStage(currentRoom.harmony);

        const wish: WishBroadcast = {
          id: makeId('wish'),
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          color: currentPlayer.color,
          text: cleanText,
          x: clamp(msg.x, 0.12, 0.88),
          y: clamp(msg.y, 0.18, 0.85),
        };
        broadcastRoom(currentRoom, {
          type: 'wish:released',
          wish,
        });
      }
    });

    ws.on('close', () => {
      if (currentRoom && currentPlayer) {
        currentRoom.players.delete(currentPlayer.id);
        broadcastRoom(currentRoom, { type: 'player:left', playerId: currentPlayer.id });
        if (currentRoom.players.size === 0) {
          currentRoom.lastEmptyAt = Date.now();
        }
      }
    });
  });

  // Authoritative simulation tick (15Hz) & snapshot sync (10Hz)
  let lastTick = Date.now();
  let syncAccumulator = 0;

  setInterval(() => {
    const now = Date.now();
    const dt = Math.min((now - lastTick) / 1000, 0.1);
    lastTick = now;
    syncAccumulator += dt;

    for (const [code, room] of rooms.entries()) {
      // Clean up empty private rooms after 5 minutes
      if (!room.isPublic && room.players.size === 0 && now - room.lastEmptyAt > 300_000) {
        rooms.delete(code);
        continue;
      }
      if (room.players.size > 0 || room.isPublic) {
        stepRoomSimulation(room, dt, now);
      }
    }

    if (syncAccumulator >= 0.1) {
      syncAccumulator = 0;
      for (const room of rooms.values()) {
        if (room.players.size > 0) {
          broadcastRoom(room, {
            type: 'state',
            serverTime: now,
            room: serializeRoom(room),
          });
        }
      }
    }
  }, 66);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Kindered server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
