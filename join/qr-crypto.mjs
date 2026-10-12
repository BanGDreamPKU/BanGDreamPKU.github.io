// Version 1: magic (8), salt (16), IV (12), then AES-GCM ciphertext + tag (16).
// Only ciphertext is published. The passphrase is supplied by the visitor.
const MAGIC = new TextEncoder().encode('BDPKUQR1');
const HEADER_SIZE = 36;
const ITERATIONS = 210000;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export function isPng(bytes) {
    return bytes.length > PNG_SIGNATURE.length &&
        PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
}

async function deriveKey(passphrase, salt, usage) {
    const encoded = new TextEncoder().encode(passphrase.trim());
    if (!encoded.length) throw new Error('Passphrase is required');
    const material = await crypto.subtle.importKey('raw', encoded, 'PBKDF2', false, ['deriveKey']);
    encoded.fill(0);
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        [usage]
    );
}

export async function encryptQr(png, passphrase) {
    if (!isPng(png)) throw new Error('Expected a PNG image');
    const header = new Uint8Array(HEADER_SIZE);
    header.set(MAGIC);
    crypto.getRandomValues(header.subarray(8, 24));
    crypto.getRandomValues(header.subarray(24, 36));
    const key = await deriveKey(passphrase, header.subarray(8, 24), 'encrypt');
    const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: header.subarray(24, 36), additionalData: header, tagLength: 128 },
        key,
        png
    );
    const result = new Uint8Array(HEADER_SIZE + ciphertext.byteLength);
    result.set(header);
    result.set(new Uint8Array(ciphertext), HEADER_SIZE);
    return result;
}

export async function decryptQr(encrypted, passphrase) {
    const bytes = new Uint8Array(encrypted);
    if (bytes.length <= HEADER_SIZE + 16 || !MAGIC.every((byte, index) => bytes[index] === byte)) {
        throw new Error('Invalid encrypted QR format');
    }
    const header = bytes.subarray(0, HEADER_SIZE);
    const key = await deriveKey(passphrase, header.subarray(8, 24), 'decrypt');
    const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: header.subarray(24, 36), additionalData: header, tagLength: 128 },
        key,
        bytes.subarray(HEADER_SIZE)
    );
    if (!isPng(new Uint8Array(plaintext))) throw new Error('Expected a PNG image');
    return new Blob([plaintext], { type: 'image/png' });
}
