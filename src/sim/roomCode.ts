/**
 * Room Code Generation, Normalization & End-to-End AES-256-GCM Encryption
 *
 * Enables zero-port-forwarding public multiplayer using friendly 3-4 word room
 * codes (e.g. "key-brown-max-zero") with optional password protection.
 * Uses only standard Web Crypto APIs (works identically in browsers, Electron,
 * and Node.js 19+ with zero native addons or API keys).
 */

export const WORD_CODE_LIST: readonly string[] = [
  'ash', 'axe', 'bag', 'bay', 'bed', 'birch', 'black', 'blue', 'bolt', 'bone',
  'boot', 'bow', 'brass', 'brick', 'brook', 'brown', 'buck', 'burn', 'bush', 'camp',
  'cane', 'cape', 'cart', 'cave', 'cedar', 'chalk', 'clay', 'cliff', 'cloud', 'coal',
  'coat', 'cold', 'copper', 'cord', 'core', 'cove', 'coyote', 'creek', 'crest', 'crow',
  'crag', 'dusk', 'dust', 'east', 'edge', 'elk', 'elm', 'ember', 'fall', 'fang',
  'farm', 'fern', 'field', 'fire', 'flint', 'fog', 'ford', 'fork', 'fort', 'fox',
  'frost', 'gate', 'glen', 'gold', 'grain', 'grass', 'gray', 'green', 'grit', 'gull',
  'half', 'hall', 'hare', 'hawk', 'haze', 'heat', 'helm', 'herb', 'hide', 'high',
  'hill', 'hoof', 'horn', 'hunt', 'ice', 'ink', 'iron', 'isle', 'jade', 'jar',
  'jay', 'joint', 'keen', 'kelp', 'key', 'kiln', 'kit', 'knot', 'lake', 'lamp',
  'lane', 'lark', 'latch', 'lead', 'leaf', 'ledge', 'lime', 'line', 'link', 'loaf',
  'lock', 'loft', 'log', 'lone', 'long', 'loop', 'low', 'lynx', 'main', 'map',
  'marsh', 'mast', 'max', 'mesa', 'mill', 'mint', 'mist', 'moon', 'moss', 'moth',
  'mud', 'mule', 'nail', 'near', 'nest', 'next', 'night', 'north', 'oak', 'oar',
  'oat', 'ochre', 'old', 'ore', 'owl', 'pack', 'pail', 'pale', 'palm', 'pass',
  'path', 'peak', 'peat', 'pelt', 'pen', 'pick', 'pier', 'pine', 'pipe', 'pit',
  'plain', 'plum', 'pond', 'port', 'post', 'pry', 'puma', 'quartz', 'rail', 'rain',
  'ram', 'range', 'raven', 'red', 'reed', 'ridge', 'rim', 'ring', 'river', 'road',
  'roam', 'rock', 'rod', 'roof', 'root', 'rope', 'rose', 'row', 'rust', 'rye',
  'safe', 'sage', 'salt', 'sand', 'saw', 'scar', 'seed', 'shade', 'shale', 'shed',
  'shell', 'shore', 'shot', 'silt', 'sky', 'slab', 'slate', 'sled', 'slope', 'smoke',
  'snow', 'soap', 'soil', 'song', 'soot', 'south', 'span', 'spar', 'spike', 'spur',
  'stag', 'star', 'stem', 'step', 'stone', 'storm', 'sun', 'swamp', 'tall', 'tan',
  'tar', 'tarn', 'teal', 'tent', 'thorn', 'tide', 'tile', 'tin', 'toad', 'toll',
  'tone', 'top', 'torch', 'trail', 'trap', 'tree', 'trim', 'trout', 'vale', 'vane',
  'vault', 'veil', 'vent', 'vine', 'void', 'wall', 'ward', 'warm', 'wash', 'watch',
  'wave', 'wax', 'way', 'web', 'well', 'west', 'wheat', 'wheel', 'white', 'wick',
  'wild', 'wind', 'wing', 'wire', 'wolf', 'wood', 'wool', 'wren', 'yard', 'zero',
];

const ROOM_WORD_COUNT = 4;
const PBKDF2_ITERATIONS = 100_000;
const ENCRYPTED_ENVELOPE_VERSION = 1;
const ROOM_CODE_PATTERN = /^[a-z]{2,12}(?:-[a-z]{2,12}){2,4}$/;

export interface EncryptedNetEnvelope {
  v: number;
  iv: string; // base64 12-byte GCM IV
  ct: string; // base64 ciphertext + 16-byte GCM auth tag
}

function getSubtleCrypto(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  return c.subtle;
}

function getRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function constantTimeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  return constantTimeEqual(enc.encode(a), enc.encode(b));
}

/**
 * Generates a cryptographically random 3-4 word room code such as `key-brown-max-zero`.
 */
export function generateRoomCode(wordCount = ROOM_WORD_COUNT): string {
  const count = Math.max(3, Math.min(5, Math.floor(wordCount)));
  const randomWords = new Uint32Array(count);
  globalThis.crypto.getRandomValues(randomWords);
  const chosen: string[] = [];
  for (let i = 0; i < count; i++) {
    chosen.push(WORD_CODE_LIST[randomWords[i] % WORD_CODE_LIST.length]);
  }
  return chosen.join('-');
}

/**
 * Normalizes user input such as "KEY  Brown_Max Zero" -> "key-brown-max-zero".
 */
export function normalizeRoomCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

/**
 * Returns true if the input looks like a word-based room code rather than an IP/URL.
 */
export function isRoomCodeFormat(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  if (/^wss?:\/\//i.test(trimmed) || /^https?:\/\//i.test(trimmed)) return false;
  if (trimmed.includes(':') || /\d/.test(trimmed) || trimmed.includes('.')) return false;
  return ROOM_CODE_PATTERN.test(normalizeRoomCode(trimmed));
}

/**
 * Derives a stable PeerJS signaling ID from the room code without leaking the raw code.
 */
export async function derivePeerId(roomCode: string): Promise<string> {
  const norm = normalizeRoomCode(roomCode);
  const enc = new TextEncoder();
  const digest = await getSubtleCrypto().digest(
    'SHA-256',
    enc.encode(`scarred-p2p-v1:${norm}`),
  );
  return `scarred-p2p-${toHex(new Uint8Array(digest)).slice(0, 28)}`;
}

/**
 * Derives an AES-256-GCM session key from room code + optional password using PBKDF2-SHA256.
 */
export async function deriveRoomCipherKey(
  roomCode: string,
  password: string,
  customSalt?: Uint8Array,
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const enc = new TextEncoder();
  const norm = normalizeRoomCode(roomCode);
  const pass = String(password || '');
  const material = await subtle.importKey(
    'raw',
    enc.encode(`${norm}::${pass}`),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  const saltBytes = customSalt
    ? new Uint8Array(customSalt.buffer, customSalt.byteOffset, customSalt.byteLength)
    : enc.encode(`scarred-room-aes-salt-v1:${norm}`);
  const saltCopy = new Uint8Array(saltBytes.byteLength);
  saltCopy.set(saltBytes);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts a UTF-8 JSON string into an authenticated AES-256-GCM envelope with a fresh 12-byte IV.
 */
export async function encryptNetPacket(
  key: CryptoKey,
  plaintext: string,
): Promise<EncryptedNetEnvelope> {
  const iv = getRandomBytes(12);
  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);
  const encoded = new TextEncoder().encode(plaintext);
  const ctBuf = await getSubtleCrypto().encrypt(
    { name: 'AES-GCM', iv: ivCopy },
    key,
    encoded,
  );
  return {
    v: ENCRYPTED_ENVELOPE_VERSION,
    iv: toBase64(ivCopy),
    ct: toBase64(new Uint8Array(ctBuf)),
  };
}

/**
 * Decrypts and authenticates an AES-256-GCM envelope. Throws if password/key or integrity fails.
 */
export async function decryptNetPacket(
  key: CryptoKey,
  envelope: EncryptedNetEnvelope,
): Promise<string> {
  if (!envelope || envelope.v !== ENCRYPTED_ENVELOPE_VERSION || typeof envelope.iv !== 'string' || typeof envelope.ct !== 'string') {
    throw new Error('Invalid encrypted packet envelope.');
  }
  const ivRaw = fromBase64(envelope.iv);
  if (ivRaw.byteLength !== 12) {
    throw new Error('Invalid IV length.');
  }
  const ctRaw = fromBase64(envelope.ct);
  const ivCopy = new Uint8Array(ivRaw.byteLength);
  ivCopy.set(ivRaw);
  const ctCopy = new Uint8Array(ctRaw.byteLength);
  ctCopy.set(ctRaw);
  const plainBuf = await getSubtleCrypto().decrypt(
    { name: 'AES-GCM', iv: ivCopy },
    key,
    ctCopy,
  );
  return new TextDecoder().decode(plainBuf);
}

/**
 * Derives a salted PBKDF2-SHA256 hex digest for password authentication (challenge-response safe).
 */
export async function derivePasswordProof(
  password: string,
  saltHex: string,
): Promise<string> {
  const subtle = getSubtleCrypto();
  const enc = new TextEncoder();
  const key = await subtle.importKey(
    'raw',
    enc.encode(String(password || '')),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltBytes = enc.encode(`scarred-auth-v1:${saltHex}`);
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

export function generateSaltHex(byteLength = 16): string {
  return toHex(getRandomBytes(Math.max(8, Math.min(32, byteLength))));
}

/**
 * Constant-time verification of a password proof against the expected salted PBKDF2 hash.
 */
export async function verifyPasswordProof(
  providedProofHex: string,
  expectedProofHex: string,
): Promise<boolean> {
  if (typeof providedProofHex !== 'string' || typeof expectedProofHex !== 'string') return false;
  if (providedProofHex.length !== expectedProofHex.length || providedProofHex.length === 0) return false;
  return constantTimeEqualStr(providedProofHex, expectedProofHex);
}

export function isEncryptedEnvelope(val: unknown): val is EncryptedNetEnvelope {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const o = val as Record<string, unknown>;
  return o.v === ENCRYPTED_ENVELOPE_VERSION && typeof o.iv === 'string' && typeof o.ct === 'string';
}
