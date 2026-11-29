// Chiffrement de bout en bout (WebCrypto). La clé de données (32 octets aléatoires) ne quitte
// jamais l'appareil en clair : le serveur ne reçoit que son enveloppe, chiffrée par une clé
// dérivée du mot de passe et par une autre dérivée du code de secours (PBKDF2, 600 000 tours).
// Les données sont compressées (gzip) puis chiffrées en AES-256-GCM.

const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto?.subtle;
export const supported = () => !!subtle();

export const KDF = { name: 'PBKDF2', iter: 600000, hash: 'SHA-256' };

export const toB64 = (bytes) => {
  const u = new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); // par blocs : pas de limite d'arguments
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const RC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // même alphabet que le serveur : pas de 0/O ni 1/I
/** Code de secours tiré localement : XXXX-XXXX-XXXX-XXXX. */
export const newRecoveryCode = () => Array.from(randomBytes(16), (b) => RC_ALPHABET[b % 32]).join('').match(/.{4}/g).join('-');
export const fromB64 = (s) => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Clé d'enveloppe dérivée d'un secret (mot de passe ou code de secours) et d'un sel. */
export async function deriveWrappingKey(secret, saltB64, kdf = KDF) {
  const base = await subtle().importKey('raw', enc.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', salt: fromB64(saltB64), iterations: kdf.iter, hash: kdf.hash }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Le code de secours est accepté avec ou sans tirets, en majuscules ou non. */
export const normalizeRecovery = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const newDataKey = () => toB64(randomBytes(32));
export const newSalt = () => toB64(randomBytes(16));

async function aesKey(rawB64, usages) {
  return subtle().importKey('raw', fromB64(rawB64), 'AES-GCM', false, usages);
}

/** Enveloppe la clé de données avec une clé d'enveloppe : { iv, ct }. */
export async function wrapDataKey(rawB64, wrappingKey) {
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, wrappingKey, fromB64(rawB64));
  return { iv: toB64(iv), ct: toB64(ct) };
}

/** Ouvre une enveloppe ; lève une erreur si le secret est faux. */
export async function unwrapDataKey(wrap, wrappingKey) {
  const raw = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(wrap.iv) }, wrappingKey, fromB64(wrap.ct));
  return toB64(raw);
}

async function gzip(bytes, mode) {
  if (typeof CompressionStream === 'undefined') return null;
  const S = mode === 'gzip' ? CompressionStream : DecompressionStream;
  const stream = new Blob([bytes]).stream().pipeThrough(new S('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Chiffre un objet JSON : { v: 1, iv, ct }. */
export async function encryptJSON(obj, rawB64) {
  const key = await aesKey(rawB64, ['encrypt']);
  const plain = enc.encode(JSON.stringify(obj));
  const packed = await gzip(plain, 'gzip');
  const body = packed ? new Uint8Array([1, ...packed]) : new Uint8Array([0, ...plain]); // premier octet : compressé ou non
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, body);
  return { v: 1, iv: toB64(iv), ct: toB64(ct) };
}

export async function decryptJSON(blob, rawB64) {
  const key = await aesKey(rawB64, ['decrypt']);
  const body = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv) }, key, fromB64(blob.ct)));
  const payload = body.subarray(1);
  if (body[0] === 1 && typeof DecompressionStream === 'undefined') { const e = new Error('no_decompress'); e.code = 'no_decompress'; throw e; }
  const plain = body[0] === 1 ? await gzip(payload, 'gunzip') : payload;
  return JSON.parse(dec.decode(plain));
}
