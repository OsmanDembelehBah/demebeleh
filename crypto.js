const VaultCrypto = (() => {
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function toB64(buf) {
    return btoa(String.fromCharCode(...new Uint8Array(buf)));
  }

  function fromB64(str) {
    return Uint8Array.from(atob(str), c => c.charCodeAt(0));
  }

  function randomSalt() {
    return toB64(crypto.getRandomValues(new Uint8Array(16)));
  }

  async function hashPin(pin, saltB64) {
    const data = enc.encode(`${saltB64}:${pin}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return toB64(digest);
  }

  async function deriveKey(pin, saltB64) {
    const baseKey = await crypto.subtle.importKey(
      "raw",
      enc.encode(pin),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: fromB64(saltB64),
        iterations: 100000,
        hash: "SHA-256",
      },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptText(plain, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      enc.encode(plain)
    );
    return { cipher: toB64(cipher), iv: toB64(iv) };
  }

  async function decryptText(cipherB64, ivB64, key) {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(ivB64) },
      key,
      fromB64(cipherB64)
    );
    return dec.decode(plain);
  }

  return { randomSalt, hashPin, deriveKey, encryptText, decryptText };
})();
