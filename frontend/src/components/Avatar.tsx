import type { User } from '@supabase/supabase-js'
import { initialsOf, useAvatar } from '../state/profile'

/** Round profile picture, or initials when no photo is set. */
export function Avatar({ user, size = 28 }: { user: User | null | undefined; size?: number }) {
  const photo = useAvatar(user?.id)
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size / 2.8)) }
  return photo ? (
    <img alt="" className="avatar avatar--img" src={photo} style={style} />
  ) : (
    <span aria-hidden="true" className="avatar" style={style}>{initialsOf(user)}</span>
  )
}
