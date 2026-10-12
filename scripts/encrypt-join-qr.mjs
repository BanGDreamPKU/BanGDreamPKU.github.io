import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { encryptQr, decryptQr } from '../join/qr-crypto.mjs';

const [source, destination] = process.argv.slice(2);
const passphrase = process.env.JOIN_PASSPHRASE;
delete process.env.JOIN_PASSPHRASE;

if (!source || !destination || !passphrase?.trim() || process.argv.length !== 4) {
    console.error('Usage: JOIN_PASSPHRASE=<passphrase> node scripts/encrypt-join-qr.mjs <private.png> <qr.enc>');
    process.exit(1);
}

const temporary = `${destination}.${process.pid}.tmp`;
try {
    const png = await readFile(source);
    const encrypted = await encryptQr(png, passphrase);
    const verified = Buffer.from(await (await decryptQr(encrypted, passphrase)).arrayBuffer());
    if (!png.equals(verified)) throw new Error('Encryption verification failed');
    await writeFile(temporary, encrypted, { flag: 'wx' });
    await rename(temporary, destination);
    console.log('Encrypted QR written and verified.');
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
} finally {
    await rm(temporary, { force: true });
}
