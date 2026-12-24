/**
 * Zero-Port-Forwarding Public P2P Bridge (PeerJS WebRTC DataChannel + AES-256-GCM)
 *
 * - Host registers a public word-code room (e.g. "key-brown-max-zero") using PeerJS
 *   free TLS signaling and public Google/Cloudflare STUN relays (zero IP entry,
 *   zero port forwarding, zero API keys, zero setup).
 * - Every game message sent over WebRTC DataChannels is end-to-end encrypted with
 *   AES-256-GCM (derived from roomCode + optional password via PBKDF2-SHA256).
 * - Host transparently bridges each authenticated peer into the authoritative local
 *   WebSocket multiplayer server (embedded Electron `mpServerBundle.cjs` or same-origin
 *   dev/prod server) so all gameplay, physics, combat, and loot stay server-authoritative.
 */

import Peer, { type DataConnection } from 'peerjs';
import {
  decryptNetPacket,
  derivePasswordProof,
  derivePeerId,
  deriveRoomCipherKey,
  encryptNetPacket,
  type EncryptedNetEnvelope,
  generateSaltHex,
  isEncryptedEnvelope,
  normalizeRoomCode,
  verifyPasswordProof,
} from '../sim/roomCode';

function buildPublicIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:openrelay.metered.ca:80' },
  ];
  const envMeta = (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string | undefined> }).env) || undefined;
  const customTurnUrl = envMeta?.VITE_TURN_URL;
  if (customTurnUrl) {
    servers.push({
      urls: customTurnUrl,
      username: envMeta?.VITE_TURN_USER || undefined,
      credential: envMeta?.VITE_TURN_CRED || undefined,
    });
  }
  return servers;
}

const PUBLIC_ICE_SERVERS: RTCIceServer[] = buildPublicIceServers();

type P2pControlFrame =
  | { kind: 'auth_challenge'; salt: string; requiresPassword: boolean }
  | { kind: 'auth_response'; proof: string }
  | { kind: 'auth_ok' }
  | { kind: 'auth_fail'; message: string };

interface HostedPeerSession {
  conn: DataConnection;
  fastConn: DataConnection | null;
  salt: string;
  authenticated: boolean;
  localWs: WebSocket | null;
  pendingToLocal: string[];
  failedAttempts: number;
  recvDepth: number;
  authFailCloseTimer: number;
  sendChain: Promise<void>;
  recvChain: Promise<void>;
}

export interface P2pHostCallbacks {
  onReady?: (roomCode: string, peerId: string) => void;
  onPeerCountChange?: (count: number) => void;
  onError?: (message: string) => void;
  onClosed?: () => void;
}

export class ScarredP2pHost {
  private peer: Peer | null = null;
  private cipherKey: CryptoKey | null = null;
  private roomCode = '';
  private password = '';
  private localWsUrl = '';
  private readonly callbacks: P2pHostCallbacks;
  private readonly sessions = new Map<string, HostedPeerSession>();
  private openTimeout = 0;
  private reconnectTimer = 0;
  private reconnectAttempts = 0;
  private stopped = false;

  constructor(callbacks: P2pHostCallbacks = {}) {
    this.callbacks = callbacks;
  }

  getRoomCode(): string { return this.roomCode; }
  getConnectedPeerCount(): number {
    let n = 0;
    for (const s of this.sessions.values()) if (s.authenticated) n++;
    return n;
  }

  async start(opts: {
    roomCode: string;
    password?: string;
    localWsUrl: string;
  }): Promise<string> {
    this.stop();
    this.stopped = false;
    this.roomCode = normalizeRoomCode(opts.roomCode);
    this.password = String(opts.password || '');
    this.localWsUrl = opts.localWsUrl;

    const peerId = await derivePeerId(this.roomCode);
    this.cipherKey = await deriveRoomCipherKey(this.roomCode, this.password);

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const peer = new Peer(peerId, {
        debug: 0,
        secure: true,
        config: { iceServers: PUBLIC_ICE_SERVERS, iceCandidatePoolSize: 4 },
      });
      this.peer = peer;

      this.openTimeout = window.setTimeout(() => {
        this.openTimeout = 0;
        if (!settled) {
          settled = true;
          const msg = 'Could not register room code on public signaling relay (timeout).';
          this.callbacks.onError?.(msg);
          this.stop();
          reject(new Error(msg));
        }
      }, 10_000);

      peer.on('open', (id) => {
        window.clearTimeout(this.openTimeout);
        this.openTimeout = 0;
        this.reconnectAttempts = 0;
        if (this.stopped) return;
        settled = true;
        this.callbacks.onReady?.(this.roomCode, id);
        resolve(id);
      });

      peer.on('connection', (conn) => {
        if (this.stopped) {
          try { conn.close(); } catch { /* ignore */ }
          return;
        }
        this.handleIncomingPeer(conn);
      });

      peer.on('error', (err) => {
        window.clearTimeout(this.openTimeout);
        this.openTimeout = 0;
        const rawMsg = err instanceof Error ? err.message : String((err as { type?: string })?.type || err);
        const friendly = rawMsg.includes('unavailable-id')
          ? `Room code "${this.roomCode}" is already active. Generate a new code.`
          : `Public P2P relay error: ${rawMsg}`;
        this.callbacks.onError?.(friendly);
        if (!settled) {
          settled = true;
          reject(new Error(friendly));
        }
      });

      peer.on('disconnected', () => {
        if (!this.stopped && this.peer && !this.peer.destroyed && this.reconnectAttempts < 6) {
          const delay = Math.min(15_000, 1000 * Math.pow(1.8, this.reconnectAttempts));
          this.reconnectAttempts++;
          window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = 0;
            if (!this.stopped && this.peer && !this.peer.destroyed) {
              try { this.peer.reconnect(); } catch { /* ignore */ }
            }
          }, delay);
        }
      });

      peer.on('close', () => {
        if (!this.stopped) this.callbacks.onClosed?.();
      });
    });
  }

  private handleIncomingPeer(conn: DataConnection): void {
    const meta = conn.metadata as { channel?: string } | undefined;
    if (meta?.channel === 'fast') {
      const existing = this.sessions.get(conn.peer);
      if (!existing || !existing.authenticated) {
        // Close early or unauthenticated fastConn so sockets never leak
        try { conn.close(); } catch { /* ignore */ }
        return;
      }
      if (existing.fastConn && existing.fastConn !== conn) {
        try { existing.fastConn.close(); } catch { /* ignore */ }
      }
      existing.fastConn = conn;
      let fastRecvDepth = 0;
      conn.on('data', (rawData) => {
        if (this.stopped || !existing.authenticated || !this.cipherKey || !isEncryptedEnvelope(rawData)) return;
        if (fastRecvDepth >= 16) return;
        fastRecvDepth++;
        void decryptNetPacket(this.cipherKey, rawData)
          .then((json) => {
            if (existing.localWs && existing.localWs.readyState === WebSocket.OPEN) {
              existing.localWs.send(json);
            }
          })
          .catch(() => { /* drop invalid ciphertext */ })
          .finally(() => { fastRecvDepth = Math.max(0, fastRecvDepth - 1); });
      });
      const detachFast = () => {
        if (existing.fastConn === conn) {
          existing.fastConn = null;
          try { conn.close(); } catch { /* ignore */ }
        }
      };
      conn.on('close', detachFast);
      conn.on('error', detachFast);
      return;
    }

    // Tear down any superseded session for the same peer ID before overwriting
    const prev = this.sessions.get(conn.peer);
    if (prev) {
      window.clearTimeout(prev.authFailCloseTimer);
      if (prev.fastConn) {
        try { prev.fastConn.close(); } catch { /* ignore */ }
        prev.fastConn = null;
      }
      if (prev.localWs) {
        try { prev.localWs.close(); } catch { /* ignore */ }
        prev.localWs = null;
      }
      try { prev.conn.close(); } catch { /* ignore */ }
      this.sessions.delete(conn.peer);
    }

    const salt = generateSaltHex(16);
    const session: HostedPeerSession = {
      conn,
      fastConn: null,
      salt,
      authenticated: false,
      localWs: null,
      pendingToLocal: [],
      failedAttempts: 0,
      recvDepth: 0,
      authFailCloseTimer: 0,
      sendChain: Promise.resolve(),
      recvChain: Promise.resolve(),
    };
    this.sessions.set(conn.peer, session);

    conn.on('open', () => {
      const challenge: P2pControlFrame = {
        kind: 'auth_challenge',
        salt,
        requiresPassword: this.password.length > 0,
      };
      try { conn.send(challenge); } catch { /* ignore */ }
    });

    conn.on('data', (rawData) => {
      if (this.stopped || session.recvDepth >= 64) return;
      session.recvDepth++;
      session.recvChain = session.recvChain
        .then(async () => {
          if (this.stopped || this.sessions.get(conn.peer) !== session) return;
          try {
            if (!session.authenticated) {
              if (session.failedAttempts >= 2) return;
              const ctrl = rawData as Partial<P2pControlFrame>;
              if (!ctrl || ctrl.kind !== 'auth_response' || typeof ctrl.proof !== 'string') {
                return;
              }
              const expected = await derivePasswordProof(this.password, session.salt);
              const ok = await verifyPasswordProof(ctrl.proof, expected);
              if (!ok) {
                session.failedAttempts++;
                const fail: P2pControlFrame = { kind: 'auth_fail', message: 'Wrong room password.' };
                try { conn.send(fail); } catch { /* ignore */ }
                if (session.failedAttempts >= 2) {
                  window.clearTimeout(session.authFailCloseTimer);
                  session.authFailCloseTimer = window.setTimeout(() => {
                    session.authFailCloseTimer = 0;
                    try { conn.close(); } catch { /* ignore */ }
                  }, 120);
                }
                return;
              }
              session.authenticated = true;
              const okFrame: P2pControlFrame = { kind: 'auth_ok' };
              try { conn.send(okFrame); } catch { /* ignore */ }
              this.openLocalBridge(conn.peer, session);
              this.callbacks.onPeerCountChange?.(this.getConnectedPeerCount());
              return;
            }

            // Authenticated game packets MUST be valid AES-256-GCM encrypted envelopes
            if (!this.cipherKey || !isEncryptedEnvelope(rawData)) return;
            const json = await decryptNetPacket(this.cipherKey, rawData);
            if (session.localWs && session.localWs.readyState === WebSocket.OPEN) {
              session.localWs.send(json);
            } else if (session.pendingToLocal.length < 128) {
              session.pendingToLocal.push(json);
            }
          } catch {
            // Drop invalid/tampered ciphertext silently
          }
        })
        .finally(() => {
          session.recvDepth = Math.max(0, session.recvDepth - 1);
        });
    });

    const cleanup = () => {
      window.clearTimeout(session.authFailCloseTimer);
      session.authFailCloseTimer = 0;
      if (this.sessions.get(conn.peer) !== session) return;
      this.sessions.delete(conn.peer);
      if (session.fastConn) {
        try { session.fastConn.close(); } catch { /* ignore */ }
        session.fastConn = null;
      }
      if (session.localWs) {
        try { session.localWs.close(); } catch { /* ignore */ }
        session.localWs = null;
      }
      this.callbacks.onPeerCountChange?.(this.getConnectedPeerCount());
    };
    conn.on('close', cleanup);
    conn.on('error', cleanup);
  }

  private openLocalBridge(_peerKey: string, session: HostedPeerSession): void {
    try {
      const ws = new WebSocket(this.localWsUrl);
      session.localWs = ws;

      ws.onopen = () => {
        const pending = session.pendingToLocal;
        for (let i = 0; i < pending.length && ws.readyState === WebSocket.OPEN; i++) {
          const item = pending[i];
          if (item) ws.send(item);
        }
        pending.length = 0;
      };

      let hostSendDepth = 0;
      let fastSendDepth = 0;
      ws.onmessage = (evt) => {
        if (!this.cipherKey || typeof evt.data !== 'string' || !session.conn.open) return;
        const payload = evt.data;
        const key = this.cipherKey;
        const isFast =
          session.fastConn !== null &&
          session.fastConn.open &&
          payload.startsWith('{"type":"snapshot"');
        if (isFast) {
          if (fastSendDepth >= 8) return; // drop stale snapshot under backpressure
          const fc = session.fastConn!;
          fastSendDepth++;
          void this.encryptShared(key, payload)
            .then((encrypted) => {
              if (fc.open && !this.stopped) fc.send(encrypted);
            })
            .catch(() => { /* ignore closed peer race */ })
            .finally(() => { fastSendDepth = Math.max(0, fastSendDepth - 1); });
          return;
        }
        if (hostSendDepth >= 64) return;
        hostSendDepth++;
        session.sendChain = session.sendChain
          .then(async () => {
            if (!session.conn.open || this.stopped) return;
            try {
              const encrypted = await this.encryptShared(key, payload);
              if (session.conn.open) session.conn.send(encrypted);
            } catch {
              // ignore closed peer race
            }
          })
          .finally(() => { hostSendDepth = Math.max(0, hostSendDepth - 1); });
      };

      ws.onclose = () => {
        if (session.localWs === ws) session.localWs = null;
        try { session.conn.close(); } catch { /* ignore */ }
      };

      ws.onerror = () => {
        if (session.localWs === ws) session.localWs = null;
        try { session.conn.close(); } catch { /* ignore */ }
      };
    } catch {
      session.localWs = null;
      try { session.conn.close(); } catch { /* ignore */ }
    }
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.openTimeout);
    this.openTimeout = 0;
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = 0;
    this.reconnectAttempts = 0;
    for (const s of this.sessions.values()) {
      window.clearTimeout(s.authFailCloseTimer);
      s.authFailCloseTimer = 0;
      if (s.fastConn) {
        try { s.fastConn.close(); } catch { /* ignore */ }
        s.fastConn = null;
      }
      if (s.localWs) {
        try { s.localWs.close(); } catch { /* ignore */ }
        s.localWs = null;
      }
      try { s.conn.close(); } catch { /* ignore */ }
    }
    this.sessions.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
    this.cipherKey = null;
    this.password = '';
    this.sharedEncPayload = '';
    this.sharedEncPromise = null;
  }

  private sharedEncPayload = '';
  private sharedEncPromise: Promise<EncryptedNetEnvelope> | null = null;
  private sharedEncTimeMs = 0;

  private encryptShared(key: CryptoKey, payload: string): Promise<EncryptedNetEnvelope> {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.sharedEncPromise && this.sharedEncPayload === payload && now - this.sharedEncTimeMs < 75) {
      return this.sharedEncPromise;
    }
    this.sharedEncPayload = payload;
    this.sharedEncTimeMs = now;
    const p = encryptNetPacket(key, payload);
    this.sharedEncPromise = p;
    return p;
  }
}

export interface P2pTransportSocket {
  send: (jsonText: string, unreliable?: boolean) => void;
  close: () => void;
}

/**
 * Connects a joining player to a hosted room code over encrypted WebRTC DataChannel.
 */
export async function connectScarredP2pClient(opts: {
  roomCode: string;
  password?: string;
  timeoutMs?: number;
  onOpen: () => void;
  onMessage: (jsonText: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}): Promise<P2pTransportSocket> {
  const roomCode = normalizeRoomCode(opts.roomCode);
  const password = String(opts.password || '');
  const targetPeerId = await derivePeerId(roomCode);
  const cipherKey = await deriveRoomCipherKey(roomCode, password);

  let closed = false;
  let authenticated = false;
  let conn: DataConnection | null = null;
  let fastConn: DataConnection | null = null;
  const peer = new Peer({
    debug: 0,
    secure: true,
    config: { iceServers: PUBLIC_ICE_SERVERS, iceCandidatePoolSize: 4 },
  });

  const timeoutMs = opts.timeoutMs ?? 12_000;
  let timer = 0;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    window.clearTimeout(timer);
    if (fastConn) {
      try { fastConn.close(); } catch { /* ignore */ }
      fastConn = null;
    }
    if (conn) {
      try { conn.close(); } catch { /* ignore */ }
      conn = null;
    }
    try { peer.destroy(); } catch { /* ignore */ }
  };

  timer = window.setTimeout(() => {
    if (!authenticated && !closed) {
      opts.onError(`Could not reach room "${roomCode}". Confirm the host is online and code is exact.`);
      cleanup();
    }
  }, timeoutMs);

  let sendChain: Promise<void> = Promise.resolve();
  let sendDepth = 0;
  let recvChain: Promise<void> = Promise.resolve();
  let recvDepth = 0;

  peer.on('open', () => {
    if (closed) return;
    conn = peer.connect(targetPeerId, { reliable: true, serialization: 'binary' });
    conn.on('data', (rawData) => {
      if (closed || recvDepth >= 64) return;
      recvDepth++;
      recvChain = recvChain
        .then(async () => {
          if (closed) return;
          try {
            if (!authenticated) {
              const ctrl = rawData as Partial<P2pControlFrame>;
              if (!ctrl || typeof ctrl.kind !== 'string') return;
              if (ctrl.kind === 'auth_challenge' && typeof ctrl.salt === 'string') {
                if (ctrl.requiresPassword && !password) {
                  opts.onError('This room requires a password.');
                  cleanup();
                  return;
                }
                const proof = await derivePasswordProof(password, ctrl.salt);
                if (closed || !conn) return;
                conn.send({ kind: 'auth_response', proof } satisfies P2pControlFrame);
                return;
              }
              if (ctrl.kind === 'auth_ok') {
                window.clearTimeout(timer);
                authenticated = true;
                // Open fast unreliable channel strictly after auth completes
                fastConn = peer.connect(targetPeerId, {
                  reliable: false,
                  serialization: 'binary',
                  metadata: { channel: 'fast' },
                });
                let fastRecvDepth = 0;
                fastConn.on('data', (fastRaw) => {
                  if (closed || !authenticated || !isEncryptedEnvelope(fastRaw)) return;
                  if (fastRecvDepth >= 16) return;
                  fastRecvDepth++;
                  void decryptNetPacket(cipherKey, fastRaw)
                    .then((json) => {
                      if (!closed) opts.onMessage(json);
                    })
                    .catch(() => { /* drop invalid ciphertext */ })
                    .finally(() => { fastRecvDepth = Math.max(0, fastRecvDepth - 1); });
                });
                fastConn.on('error', () => {
                  const fc = fastConn;
                  fastConn = null;
                  if (fc) { try { fc.close(); } catch { /* ignore */ } }
                });
                fastConn.on('close', () => {
                  fastConn = null;
                });
                opts.onOpen();
                return;
              }
              if (ctrl.kind === 'auth_fail') {
                opts.onError(ctrl.message || 'Invalid room password.');
                cleanup();
                return;
              }
              return;
            }

            if (!isEncryptedEnvelope(rawData)) return;
            const json = await decryptNetPacket(cipherKey, rawData);
            if (!closed) opts.onMessage(json);
          } catch {
            if (!authenticated) {
              opts.onError('Failed to verify encrypted room handshake.');
              cleanup();
            }
          }
        })
        .finally(() => {
          recvDepth = Math.max(0, recvDepth - 1);
        });
    });

    conn.on('close', () => {
      if (closed) return;
      cleanup();
      opts.onClose();
    });

    conn.on('error', () => {
      if (closed) return;
      opts.onError(`Lost encrypted connection to room "${roomCode}".`);
      cleanup();
    });
  });

  let clientReconnectAttempts = 0;
  let clientReconnectTimer = 0;
  peer.on('disconnected', () => {
    if (closed) return;
    if (!peer.destroyed && clientReconnectAttempts < 4) {
      const delay = Math.min(8000, 900 * Math.pow(1.8, clientReconnectAttempts));
      clientReconnectAttempts++;
      window.clearTimeout(clientReconnectTimer);
      clientReconnectTimer = window.setTimeout(() => {
        clientReconnectTimer = 0;
        if (!closed && !peer.destroyed) {
          try { peer.reconnect(); } catch { /* ignore */ }
        }
      }, delay);
      return;
    }
    opts.onError(`Disconnected from signaling relay for room "${roomCode}".`);
    cleanup();
    opts.onClose();
  });

  peer.on('close', () => {
    if (closed) return;
    cleanup();
    opts.onClose();
  });

  peer.on('error', (err) => {
    if (closed) return;
    const rawMsg = err instanceof Error ? err.message : String((err as { type?: string })?.type || err);
    const msg = rawMsg.includes('peer-unavailable')
      ? `Room "${roomCode}" not found. Check spelling or ask the host if the lobby is open.`
      : `Unable to connect to room "${roomCode}": ${rawMsg}`;
    opts.onError(msg);
    cleanup();
  });

  return {
    send: (jsonText: string, unreliable?: boolean) => {
      if (closed || !authenticated || !conn || !conn.open) return;
      const isFast =
        fastConn !== null &&
        fastConn.open &&
        (unreliable === true || jsonText.startsWith('{"type":"input"'));
      if (isFast) {
        if (sendDepth >= 8) return;
        const fc = fastConn!;
        sendDepth++;
        void encryptNetPacket(cipherKey, jsonText)
          .then((env) => {
            if (!closed && fc.open) fc.send(env);
          })
          .catch(() => { /* ignore closed channel race */ })
          .finally(() => { sendDepth = Math.max(0, sendDepth - 1); });
        return;
      }
      if (sendDepth >= 64) return;
      sendDepth++;
      sendChain = sendChain
        .then(async () => {
          if (closed || !authenticated || !conn || !conn.open) return;
          try {
            const env = await encryptNetPacket(cipherKey, jsonText);
            if (!closed && conn && conn.open) conn.send(env);
          } catch {
            // ignore closed channel race
          }
        })
        .finally(() => {
          sendDepth = Math.max(0, sendDepth - 1);
        });
    },
    close: () => {
      const wasClosed = closed;
      cleanup();
      if (!wasClosed) opts.onClose();
    },
  };
}
