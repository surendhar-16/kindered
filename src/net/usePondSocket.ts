import { useCallback, useEffect, useRef, useState } from 'react';
import type { PondCanvasHandle } from '../game/PondCanvas';
import type {
  ClientToServerMessage,
  EmoteKind,
  PlayerState,
  PondStage,
  ServerToClientMessage,
} from '../shared/types';

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export interface HudStats {
  roomCode: string;
  isPublic: boolean;
  harmony: number;
  lanternsLitCount: number;
  blossomsOpenedCount: number;
  resonancesCount: number;
  stage: PondStage;
  players: PlayerState[];
}

const INITIAL_HUD: HudStats = {
  roomCode: 'POND',
  isPublic: true,
  harmony: 0,
  lanternsLitCount: 0,
  blossomsOpenedCount: 0,
  resonancesCount: 0,
  stage: 0,
  players: [],
};

export function usePondSocket(canvasRef: React.RefObject<PondCanvasHandle | null>) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [hud, setHud] = useState<HudStats>(INITIAL_HUD);
  const [localPlayerId, setLocalPlayerId] = useState<string>('');

  const wsRef = useRef<WebSocket | null>(null);
  const joinConfigRef = useRef<{ roomCode: string; name: string; color: string } | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const intentionalCloseRef = useRef(false);
  const retryAttemptRef = useRef(0);

  const sendMessage = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const connectInternal = useCallback(() => {
    const config = joinConfigRef.current;
    if (!config) return;

    if (wsRef.current) {
      intentionalCloseRef.current = true;
      wsRef.current.close();
      wsRef.current = null;
    }

    intentionalCloseRef.current = false;
    setConnectionState(retryAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      retryAttemptRef.current = 0;
      setConnectionState('connected');
      ws.send(
        JSON.stringify({
          type: 'join',
          roomCode: config.roomCode,
          name: config.name,
          color: config.color,
        } satisfies ClientToServerMessage)
      );
    };

    ws.onmessage = (event) => {
      let msg: ServerToClientMessage;
      try {
        msg = JSON.parse(event.data as string) as ServerToClientMessage;
      } catch {
        return;
      }

      const canvas = canvasRef.current;

      switch (msg.type) {
        case 'init': {
          setLocalPlayerId(msg.playerId);
          setHud({
            roomCode: msg.room.roomCode,
            isPublic: msg.room.isPublic,
            harmony: msg.room.harmony,
            lanternsLitCount: msg.room.lanternsLitCount,
            blossomsOpenedCount: msg.room.blossomsOpenedCount,
            resonancesCount: msg.room.resonancesCount,
            stage: msg.room.stage,
            players: msg.room.players,
          });
          canvas?.applyInit(msg.playerId, msg.serverTime, msg.room);
          break;
        }
        case 'state': {
          setHud((prev) => {
            if (
              prev.harmony === msg.room.harmony &&
              prev.lanternsLitCount === msg.room.lanternsLitCount &&
              prev.blossomsOpenedCount === msg.room.blossomsOpenedCount &&
              prev.resonancesCount === msg.room.resonancesCount &&
              prev.stage === msg.room.stage &&
              prev.players.length === msg.room.players.length
            ) {
              return prev;
            }
            return {
              roomCode: msg.room.roomCode,
              isPublic: msg.room.isPublic,
              harmony: msg.room.harmony,
              lanternsLitCount: msg.room.lanternsLitCount,
              blossomsOpenedCount: msg.room.blossomsOpenedCount,
              resonancesCount: msg.room.resonancesCount,
              stage: msg.room.stage,
              players: msg.room.players,
            };
          });
          canvas?.applyState(msg.serverTime, msg.room);
          break;
        }
        case 'player:joined': {
          setHud((prev) => {
            if (prev.players.some((p) => p.id === msg.player.id)) return prev;
            return { ...prev, players: [...prev.players, msg.player] };
          });
          canvas?.applyPlayerJoined(msg.player);
          break;
        }
        case 'player:left': {
          setHud((prev) => ({
            ...prev,
            players: prev.players.filter((p) => p.id !== msg.playerId),
          }));
          canvas?.applyPlayerLeft(msg.playerId);
          break;
        }
        case 'player:moved': {
          canvas?.applyPlayerMoved(msg.playerId, msg.x, msg.y);
          break;
        }
        case 'ripple:created': {
          canvas?.applyRippleCreated(msg.ripple);
          break;
        }
        case 'current:applied': {
          canvas?.applyCurrentApplied(msg.x, msg.y, msg.dx, msg.dy, msg.color);
          break;
        }
        case 'emote:triggered': {
          canvas?.applyEmoteTriggered(msg.emote);
          break;
        }
        case 'wish:released': {
          canvas?.applyWishReleased(msg.wish);
          break;
        }
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      if (intentionalCloseRef.current || !joinConfigRef.current) {
        setConnectionState('idle');
        return;
      }
      setConnectionState('reconnecting');
      const delay = Math.min(5000, 600 * Math.pow(1.6, retryAttemptRef.current));
      retryAttemptRef.current += 1;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = window.setTimeout(() => {
        connectInternal();
      }, delay);
    };

    ws.onerror = () => {
      // Let onclose trigger reconnect cleanly
    };
  }, [canvasRef]);

  const joinRoom = useCallback(
    (roomCode: string, name: string, color: string) => {
      joinConfigRef.current = { roomCode, name, color };
      retryAttemptRef.current = 0;
      connectInternal();
    },
    [connectInternal]
  );

  const leaveRoom = useCallback(() => {
    joinConfigRef.current = null;
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      intentionalCloseRef.current = true;
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnectionState('idle');
    setHud(INITIAL_HUD);
  }, []);

  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        intentionalCloseRef.current = true;
        wsRef.current.close();
      }
    };
  }, []);

  const sendMove = useCallback(
    (x: number, y: number) => sendMessage({ type: 'move', x, y }),
    [sendMessage]
  );

  const sendRipple = useCallback(
    (localNonce: string, x: number, y: number, strength: number, noteIndex: number) =>
      sendMessage({ type: 'ripple', localNonce, x, y, strength, noteIndex }),
    [sendMessage]
  );

  const sendCurrent = useCallback(
    (x: number, y: number, dx: number, dy: number) =>
      sendMessage({ type: 'current', x, y, dx, dy }),
    [sendMessage]
  );

  const sendEmote = useCallback(
    (kind: EmoteKind, x: number, y: number) =>
      sendMessage({ type: 'emote', kind, x, y }),
    [sendMessage]
  );

  const sendWish = useCallback(
    (text: string, x: number, y: number) =>
      sendMessage({ type: 'wish', text, x, y }),
    [sendMessage]
  );

  return {
    connectionState,
    hud,
    localPlayerId,
    joinRoom,
    leaveRoom,
    sendMove,
    sendRipple,
    sendCurrent,
    sendEmote,
    sendWish,
  };
}
