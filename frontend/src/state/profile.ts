import { useSyncExternalStore } from 'react'
import type { User } from '@supabase/supabase-js'

/**
 * Profile photo, kept in this browser only (keyed by user id).
 * It is deliberately not stored in the Supabase user metadata: that metadata is copied into every
 * access token, so a photo there would bloat each API request.
 */
const KEY_PREFIX = 'stocksense.avatar.'
const listeners = new Set<() => void>()

function read(userId: string): string | null {
  try {
    return window.localStorage.getItem(KEY_PREFIX + userId)
  } catch {
    return null
  }
}

function notify() {
  for (const listener of listeners) listener()
}

export function saveAvatar(userId: string, dataUrl: string) {
  window.localStorage.setItem(KEY_PREFIX + userId, dataUrl)
  notify()
}

export function removeAvatar(userId: string) {
  try {
    window.localStorage.removeItem(KEY_PREFIX + userId)
  } catch {
    // Storage can be blocked; nothing to remove then.
  }
  notify()
}

export function useAvatar(userId: string | undefined): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      window.addEventListener('storage', listener)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', listener)
      }
    },
    () => (userId ? read(userId) : null),
    () => null,
  )
}

const AVATAR_SIZE = 256
export const MAX_AVATAR_BYTES = 8 * 1024 * 1024

/** Center-crops the picked image to a square and returns a compressed JPEG data URL (about 20 to 40 kB). */
export async function imageToAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file (JPG, PNG or WebP).')
  if (file.size > MAX_AVATAR_BYTES) throw new Error('That image is larger than 8 MB. Choose a smaller one.')
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_SIZE
  canvas.height = AVATAR_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot process images.')
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}

export function displayName(user: User | null | undefined): string {
  const meta = user?.user_metadata as { full_name?: string } | undefined
  return meta?.full_name?.trim() || user?.email?.split('@')[0] || 'Guest'
}

export function initialsOf(user: User | null | undefined): string {
  const parts = displayName(user).split(/[\s._-]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? 'G') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')).toUpperCase()
}