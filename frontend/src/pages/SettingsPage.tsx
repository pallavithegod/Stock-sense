import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AuthPage } from '../auth/AuthPage'
import { useAuth } from '../auth/useAuth'
import { Avatar } from '../components/Avatar'
import { CardTitle, PageHeader } from '../components/ui'
import { displayName, imageToAvatar, removeAvatar, saveAvatar, useAvatar } from '../state/profile'

type Notice = { tone: 'ok' | 'error'; text: string } | null

export function SettingsPage() {
  const { loading, recovery, user } = useAuth()
  if (loading) return <div className="empty-note" role="status">Checking your sign-in session...</div>
  if (!user || recovery) return <AuthPage />
  return <SettingsForm />
}

function SettingsForm() {
  const { user, updateProfile, updatePassword } = useAuth()
  const fileRef = useRef<HTMLInputElement>(null)
  const meta = (user?.user_metadata ?? {}) as { full_name?: string; phone?: string }
  const [fullName, setFullName] = useState(meta.full_name ?? '')
  const [phone, setPhone] = useState(meta.phone ?? '')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [profileNotice, setProfileNotice] = useState<Notice>(null)
  const [photoNotice, setPhotoNotice] = useState<Notice>(null)
  const [passwordNotice, setPasswordNotice] = useState<Notice>(null)
  const photo = useAvatar(user?.id)

  async function pickPhoto(file: File | undefined) {
    if (!file || !user) return
    setPhotoNotice(null)
    try {
      saveAvatar(user.id, await imageToAvatar(file))
      setPhotoNotice({ tone: 'ok', text: 'Profile photo updated on this device.' })
    } catch (error) {
      setPhotoNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not use that image.' })
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setProfileNotice(null)
    try {
      await updateProfile({ fullName, phone })
      setProfileNotice({ tone: 'ok', text: 'Personal details saved.' })
    } catch (error) {
      setProfileNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not save your details.' })
    } finally {
      setSaving(false)
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setPasswordNotice(null)
    try {
      await updatePassword(password)
      setPassword('')
      setPasswordNotice({ tone: 'ok', text: 'Password changed.' })
    } catch (error) {
      setPasswordNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not change the password.' })
    } finally {
      setSaving(false)
    }
  }

  const banner = (notice: Notice) => (notice ? <p className={notice.tone === 'ok' ? 'banner-ok' : 'banner-error'} role={notice.tone === 'ok' ? 'status' : 'alert'}>{notice.text}</p> : null)

  return (
    <>
      <PageHeader title="Settings" subtitle="Your personal details and profile photo." />
      <div className="settings-grid">
        <div className="card">
          <CardTitle icon="fa-camera">Profile photo</CardTitle>
          <div className="photo-row">
            <Avatar size={96} user={user} />
            <div className="photo-actions">
              <p className="muted">JPG, PNG or WebP. The photo is cropped to a square and kept on this device only.</p>
              <div className="form-actions">
                <button className="btn btn--primary" onClick={() => fileRef.current?.click()} type="button"><i aria-hidden="true" className="fa-solid fa-upload" /> {photo ? 'Change photo' : 'Upload photo'}</button>
                {photo ? <button className="btn btn--danger" onClick={() => user && removeAvatar(user.id)} type="button">Remove</button> : null}
              </div>
              <input accept="image/*" aria-label="Choose profile photo" className="sr-only" onChange={(event) => void pickPhoto(event.target.files?.[0])} ref={fileRef} type="file" />
            </div>
          </div>
          {banner(photoNotice)}
        </div>

        <form className="card settings-form" onSubmit={(event) => void saveProfile(event)}>
          <CardTitle icon="fa-id-card">Personal details</CardTitle>
          <label>Full name
            <input autoComplete="name" onChange={(event) => setFullName(event.target.value)} placeholder={displayName(user)} value={fullName} />
          </label>
          <label>Email
            <input disabled readOnly value={user?.email ?? ''} />
            <span className="hint">Your sign-in email cannot be changed here.</span>
          </label>
          <label>Phone number
            <input autoComplete="tel" inputMode="tel" onChange={(event) => setPhone(event.target.value)} placeholder="+91 98765 43210" value={phone} />
          </label>
          {banner(profileNotice)}
          <div className="form-actions"><button className="btn btn--primary" disabled={saving} type="submit">Save details</button></div>
        </form>

        <form className="card settings-form" onSubmit={(event) => void savePassword(event)}>
          <CardTitle icon="fa-lock">Password</CardTitle>
          <label>New password
            <input autoComplete="new-password" minLength={8} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" required type="password" value={password} />
          </label>
          {banner(passwordNotice)}
          <div className="form-actions"><button className="btn" disabled={saving || password.length < 8} type="submit">Change password</button></div>
        </form>
      </div>
    </>
  )
}
