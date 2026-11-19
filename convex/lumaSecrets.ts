// Ciphertexts may be stored in Convex; the encryption key stays in deployment secrets.
function bytes(hex: string) {
  return Uint8Array.from(hex.match(/../g) || [], (s) => parseInt(s, 16));
}
function hex(value: ArrayBuffer | Uint8Array) {
  return Array.from(new Uint8Array(value), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
async function key() {
  const secret = process.env.LUMA_ENCRYPTION_KEY;
  if (!secret || !/^[a-f0-9]{64}$/.test(secret))
    throw Error("Calendar credential storage is not configured.");
  return crypto.subtle.importKey("raw", bytes(secret), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
export async function seal(value: string, owner: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(owner) },
    await key(),
    new TextEncoder().encode(value),
  );
  return hex(iv) + "." + hex(ciphertext);
}
export async function unseal(value: string, owner: string) {
  const [iv, ciphertext] = value.split(".");
  if (!/^[a-f0-9]{24}$/.test(iv || "") || !/^[a-f0-9]+$/.test(ciphertext || ""))
    throw Error("Reconnect your calendar.");
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes(iv),
        additionalData: new TextEncoder().encode(owner),
      },
      await key(),
      bytes(ciphertext),
    ),
  );
}
