import assert from 'node:assert/strict';
import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { decryptQr, encryptQr } from '../join/qr-crypto.mjs';

// A public, one-pixel PNG fixture; never use the private group QR in tests.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=', 'base64');
const passphrase = '测试编号-1234567';

test('round trip produces a PNG blob and accepts surrounding whitespace', async () => {
    const encrypted = await encryptQr(png, ` ${passphrase}\n`);
    const result = await decryptQr(encrypted.buffer, passphrase);
    assert.equal(result.type, 'image/png');
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), png);
    assert.equal(encrypted.length, png.length + 52);
});

test('ciphertext can be decrypted by the independent Node crypto implementation', async () => {
    const encrypted = Buffer.from(await encryptQr(png, passphrase));
    assert.equal(encrypted.subarray(0, 8).toString(), 'BDPKUQR1');
    const key = pbkdf2Sync(passphrase, encrypted.subarray(8, 24), 210000, 32, 'sha256');
    const decipher = createDecipheriv('aes-256-gcm', key, encrypted.subarray(24, 36));
    decipher.setAAD(encrypted.subarray(0, 36));
    decipher.setAuthTag(encrypted.subarray(-16));
    assert.deepEqual(Buffer.concat([decipher.update(encrypted.subarray(36, -16)), decipher.final()]), png);
});

test('wrong passphrases, changed salt, IV, ciphertext and tag are rejected', async () => {
    const encrypted = await encryptQr(png, passphrase);
    await assert.rejects(decryptQr(encrypted, 'wrong-number'), { name: 'OperationError' });
    for (const offset of [8, 24, 36, encrypted.length - 1]) {
        const changed = encrypted.slice();
        changed[offset] ^= 1;
        await assert.rejects(decryptQr(changed, passphrase), { name: 'OperationError' });
    }
});

test('invalid files and empty passphrases fail without showing an image', async () => {
    await assert.rejects(decryptQr(new Uint8Array(), passphrase), /format/);
    await assert.rejects(decryptQr(new TextEncoder().encode('<html>404 Not found</html>'), passphrase), /format/);
    const encrypted = await encryptQr(png, passphrase);
    encrypted[0] ^= 1;
    await assert.rejects(decryptQr(encrypted, passphrase), /format/);
    await assert.rejects(encryptQr(png, '  '), /Passphrase/);
    await assert.rejects(encryptQr(new Uint8Array([1, 2, 3]), passphrase), /PNG/);
});

test('each encryption uses a fresh salt and IV', async () => {
    const first = await encryptQr(png, passphrase);
    const second = await encryptQr(png, passphrase);
    assert.notDeepEqual(first.subarray(8, 24), second.subarray(8, 24));
    assert.notDeepEqual(first.subarray(24, 36), second.subarray(24, 36));
});

test('CLI writes a verified encrypted file and preserves it on invalid input', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'bangdream-qr-test-'));
    const source = join(directory, 'source.png');
    const output = join(directory, 'qr.enc');
    const script = new URL('../scripts/encrypt-join-qr.mjs', import.meta.url).pathname;
    const options = { env: { ...process.env, JOIN_PASSPHRASE: passphrase }, encoding: 'utf8' };
    try {
        await writeFile(source, png);
        const success = spawnSync(process.execPath, [script, source, output], options);
        assert.equal(success.status, 0, success.stderr);
        assert.ok(!success.stdout.includes(passphrase));
        const encrypted = await readFile(output);
        assert.deepEqual(Buffer.from(await (await decryptQr(encrypted, passphrase)).arrayBuffer()), png);
        await writeFile(source, '<html>upstream failure</html>');
        const failure = spawnSync(process.execPath, [script, source, output], options);
        assert.equal(failure.status, 1);
        assert.deepEqual(await readFile(output), encrypted);
        const missingSecret = spawnSync(process.execPath, [script, source, output], {
            ...options, env: { ...options.env, JOIN_PASSPHRASE: '' }
        });
        assert.equal(missingSecret.status, 1);
        assert.deepEqual(await readFile(output), encrypted);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});
