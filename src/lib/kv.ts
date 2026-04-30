// Key-value store backed by Vercel Blob.
// Each key is stored as a JSON file at blob path `kv/<key>.json`.
// Falls back to in-memory when BLOB_READ_WRITE_TOKEN is absent (local dev).

import { put, get as blobGet, del as blobDel, list } from '@vercel/blob'

const mem: Record<string, unknown> = {}
const USE_BLOB = !!process.env.BLOB_READ_WRITE_TOKEN

function blobPath(key: string) {
  // Replace characters that are invalid in blob paths
  return `kv/${key.replace(/[^a-zA-Z0-9._\-:/]/g, '_')}.json`
}

async function blobRead(key: string): Promise<unknown> {
  try {
    const path = blobPath(key)
    // list to find the blob URL first
    const { blobs } = await list({ prefix: path })
    const found = blobs.find(b => b.pathname === path)
    if (!found) return null
    const res = await fetch(found.url)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

async function blobWrite(key: string, value: unknown): Promise<void> {
  await put(blobPath(key), JSON.stringify(value), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
  })
}

async function blobDelete(key: string): Promise<void> {
  try {
    const path = blobPath(key)
    const { blobs } = await list({ prefix: path })
    const found = blobs.find(b => b.pathname === path)
    if (found) await blobDel(found.url)
  } catch {}
}

async function blobKeys(pattern: string): Promise<string[]> {
  const prefix = blobPath(pattern.replace('*', ''))
  const { blobs } = await list({ prefix })
  return blobs.map(b => {
    // Convert pathname back to key: strip "kv/" prefix and ".json" suffix
    return b.pathname.replace(/^kv\//, '').replace(/\.json$/, '')
  })
}

export const store = {
  get: async (key: string): Promise<unknown> => {
    if (USE_BLOB) return blobRead(key)
    return mem[key] ?? null
  },
  set: async (key: string, value: unknown): Promise<void> => {
    if (USE_BLOB) { await blobWrite(key, value); return }
    mem[key] = value
  },
  del: async (key: string): Promise<void> => {
    if (USE_BLOB) { await blobDelete(key); return }
    delete mem[key]
  },
  keys: async (pattern: string): Promise<string[]> => {
    if (USE_BLOB) return blobKeys(pattern)
    const prefix = pattern.replace('*', '')
    return Object.keys(mem).filter(k => k.startsWith(prefix))
  },
}
