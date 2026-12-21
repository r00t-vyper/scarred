import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WORD_CODE_LIST,
  decryptNetPacket,
  derivePasswordProof,
  derivePeerId,
  deriveRoomCipherKey,
  encryptNetPacket,
  generateRoomCode,
  generateSaltHex,
  isRoomCodeFormat,
  normalizeRoomCode,
  verifyPasswordProof,
} from './roomCode';

describe('roomCode & E2EE net crypto', () => {
  it('generates 4-word room codes strictly from the curated wordlist', () => {
    const code = generateRoomCode();
    const parts = code.split('-');
    assert.equal(parts.length, 4);
    for (const part of parts) {
      assert.ok(WORD_CODE_LIST.includes(part), `Unexpected word: ${part}`);
    }
    assert.equal(isRoomCodeFormat(code), true);
  });

  it('normalizes messy user room codes and distinguishes IP/URL addresses', () => {
    assert.equal(normalizeRoomCode('  KEY  Brown_Max  ZERO '), 'key-brown-max-zero');
    assert.equal(isRoomCodeFormat('KEY brown max zero'), true);
    assert.equal(isRoomCodeFormat('pine-ridge-wolf'), true);
    assert.equal(isRoomCodeFormat('192.168.1.12:3000'), false);
    assert.equal(isRoomCodeFormat('ws://localhost:3000/ws'), false);
    assert.equal(isRoomCodeFormat('wss://example.com/ws'), false);
  });

  it('derives deterministic privacy-preserving PeerJS IDs', async () => {
    const a = await derivePeerId('key-brown-max-zero');
    const b = await derivePeerId('KEY Brown Max ZERO');
    const c = await derivePeerId('pine-dust-iron-wolf');
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.ok(a.startsWith('scarred-p2p-'));
    assert.ok(!a.includes('brown'));
  });

  it('encrypts and decrypts packets with AES-256-GCM and rejects wrong passwords', async () => {
    const code = 'key-brown-max-zero';
    const hostKey = await deriveRoomCipherKey(code, 'hunter2-wyoming');
    const goodClientKey = await deriveRoomCipherKey(code, 'hunter2-wyoming');
    const badClientKey = await deriveRoomCipherKey(code, 'wrong-password');

    const payload = JSON.stringify({ type: 'chat', text: 'Meet by the pine bridge.' });
    const env1 = await encryptNetPacket(hostKey, payload);
    const env2 = await encryptNetPacket(hostKey, payload);

    assert.notEqual(env1.iv, env2.iv, 'Each packet must use a fresh random IV');
    assert.notEqual(env1.ct, env2.ct);

    const decrypted = await decryptNetPacket(goodClientKey, env1);
    assert.equal(decrypted, payload);

    await assert.rejects(() => decryptNetPacket(badClientKey, env1));

    const tampered = { ...env1, ct: env1.ct.slice(0, -2) + (env1.ct.endsWith('AA') ? 'BB' : 'AA') };
    await assert.rejects(() => decryptNetPacket(goodClientKey, tampered));
  });

  it('verifies salted PBKDF2 password proofs with constant-time equality', async () => {
    const salt = generateSaltHex(16);
    const expected = await derivePasswordProof('frost-cabin-99', salt);
    const matching = await derivePasswordProof('frost-cabin-99', salt);
    const wrong = await derivePasswordProof('frost-cabin-98', salt);

    assert.equal(await verifyPasswordProof(matching, expected), true);
    assert.equal(await verifyPasswordProof(wrong, expected), false);
    assert.equal(await verifyPasswordProof('', expected), false);
  });
});
