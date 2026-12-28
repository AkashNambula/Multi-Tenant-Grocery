import type { PasswordCredential } from '../types/domain'
import { demoPassword } from '../constants/demo'

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' }, key, 256)
  return encode(new Uint8Array(bits))
}

export async function createCredential(password: string): Promise<PasswordCredential> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return { salt: encode(salt), hash: await derive(password, salt) }
}

export async function matchesPassword(password: string, credential?: PasswordCredential) {
  if (!credential) return password === demoPassword
  try {
    const salt = Uint8Array.from(atob(credential.salt), character => character.charCodeAt(0))
    return await derive(password, salt) === credential.hash
  } catch {
    return false
  }
}
