#!/usr/bin/env node
import { webcrypto } from 'node:crypto';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

function bytesToBase64Url(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function main() {
  const rawOutputArg = process.argv[2];
  if (!rawOutputArg || rawOutputArg.trim().length === 0) {
    process.stderr.write(
      'Usage: node push-worker/scripts/generate-vapid-keys.mjs <output-file-path>\n',
    );
    process.exit(1);
  }

  const outputPath = resolve(rawOutputArg);
  const keyPair = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );

  const rawPublicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', keyPair.publicKey),
  );
  const privateJwk = await webcrypto.subtle.exportKey(
    'jwk',
    keyPair.privateKey,
  );

  if (rawPublicKey.byteLength !== 65 || rawPublicKey[0] !== 0x04) {
    throw new Error('Unexpected uncompressed P-256 public key format');
  }
  if (typeof privateJwk.d !== 'string' || privateJwk.d.length === 0) {
    throw new Error('Missing private key scalar d in exported JWK');
  }

  const publicKey = bytesToBase64Url(rawPublicKey);
  const privateKey = privateJwk.d;

  const content = [
    '# VAPID P-256 keys — DO NOT COMMIT THIS FILE',
    `VAPID_PUBLIC_KEY=${publicKey}`,
    `VAPID_PRIVATE_KEY=${privateKey}`,
    '',
  ].join('\n');

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, content, { encoding: 'utf8', mode: 0o600 });
  chmodSync(outputPath, 0o600);

  // Intentional: never print the private key to stdout/stderr.
  process.stdout.write(`VAPID_PUBLIC_KEY=${publicKey}\n`);
  process.stdout.write(`Saved keys (mode 600) to: ${outputPath}\n`);
}

main().catch((err) => {
  process.stderr.write(
    `Failed to generate VAPID keys: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
