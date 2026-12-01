'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { Camera, Upload, X, ZoomIn } from 'lucide-react'

export function RobotPhoto({
  url,
  history,
  currentEventCode,
  season,
  eventCode,
  teamNumber,
  onUploaded,
  isScout,
  getEventName,
}: {
  url: string | null
  history: { url: string; eventCode: string; uploadedAt: string }[]
  currentEventCode: string
  season: string
  eventCode: string
  teamNumber: string
  onUploaded: () => void
  isScout: boolean
  getEventName: (code: string) => string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!uploading) return
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [uploading])

  function compressImage(file: File): Promise<File> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file)
      const img = new window.Image()
      img.onload = () => {
        URL.revokeObjectURL(url)
        const MAX = 1920
        let { naturalWidth: w, naturalHeight: h } = img
        if (w > MAX || h > MAX) {
          if (w >= h) { h = Math.round(h * MAX / w); w = MAX }
          else        { w = Math.round(w * MAX / h); h = MAX }
        }
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
        canvas.toBlob(
          blob => blob
            ? resolve(new File([blob], 'photo.jpg', { type: 'image/jpeg' }))
            : reject(new Error('Compression failed')),
          'image/jpeg',
          0.82
        )
      }
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read image')) }
      img.src = url
    })
  }

  async function handleFile(file: File) {
    setUploading(true)
    setError(null)
    try {
      let uploadFile: File
      try { uploadFile = await compressImage(file) }
      catch { uploadFile = file }

      const form = new FormData()
      form.append('file', uploadFile)
      form.append('season', season)
      form.append('eventCode', eventCode)
      form.append('teamNumber', teamNumber)

      const res = await fetch('/api/photos/upload', { method: 'POST', body: form })
      const contentType = res.headers.get('content-type') ?? ''
      const data = contentType.includes('application/json') ? await res.json() : {}

      if (!res.ok) throw new Error(data.error ?? `Upload failed (${res.status})`)
      onUploaded()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  // Photos from earlier events this season — exclude current event and anything
  // uploaded after the current event's photo (e.g. a future championship)
  const primaryPhoto = history.find(h => h.eventCode === currentEventCode) ?? history[0] ?? null
  const pastPhotos = history.filter(h =>
    h.eventCode !== currentEventCode &&
    primaryPhoto !== null &&
    new Date(h.uploadedAt) < new Date(primaryPhoto.uploadedAt)
  )

  return (
    <>
      {/* Upload overlay — blocks navigation while upload is in flight */}
      {uploading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl px-6 py-5 flex flex-col items-center gap-3 mx-4 max-w-xs w-full text-center shadow-2xl">
            <div className="w-8 h-8 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium text-zinc-200">Uploading photo…</p>
            <p className="text-xs text-zinc-500">Please wait before switching tabs or navigating away</p>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {/* Main photo */}
        <div
          className="relative w-full aspect-square rounded-lg border border-zinc-800 bg-zinc-900 overflow-hidden group"
          onClick={() => url && setLightboxUrl(url)}
          style={{ cursor: url ? 'zoom-in' : 'default' }}
        >
          {url ? (
            <>
              <Image src={url} alt="Robot photo" fill className="object-contain" />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <ZoomIn className="w-8 h-8 text-white" />
              </div>
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-zinc-600">
              <Camera className="w-10 h-10" />
              <span className="text-xs">No photo yet</span>
            </div>
          )}
        </div>

        {/* Upload button — scout only */}
        {isScout && (
          <>
            <button
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="flex items-center justify-center gap-1.5 text-xs py-1.5 px-3 rounded-md border border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200 transition-colors disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Uploading…' : url ? 'Replace photo' : 'Add robot photo'}
            </button>
            {error && <p className="text-xs text-red-400 text-center">{error}</p>}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0]
                if (file) handleFile(file)
                e.target.value = ''
              }}
            />
          </>
        )}

        {/* Photo history strip — previous events this season */}
        {pastPhotos.length > 0 && (
          <div>
            <p className="text-[10px] text-zinc-600 mb-1">Earlier this season</p>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {[...pastPhotos].reverse().map(h => (
                <button
                  key={h.eventCode}
                  onClick={() => setLightboxUrl(h.url)}
                  title={getEventName(h.eventCode)}
                  className="shrink-0"
                >
                  <div className="w-14 h-14 rounded border border-zinc-700 overflow-hidden relative hover:border-zinc-500 transition-colors">
                    <Image src={h.url} alt={getEventName(h.eventCode)} fill className="object-cover" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            className="absolute top-4 right-4 text-white bg-zinc-800/80 rounded-full p-2 hover:bg-zinc-700 transition-colors"
            onClick={() => setLightboxUrl(null)}
          >
            <X className="w-5 h-5" />
          </button>
          <div
            className="relative w-full h-full max-w-3xl max-h-[90vh] m-8"
            onClick={e => e.stopPropagation()}
          >
            <Image src={lightboxUrl} alt="Robot photo" fill className="object-contain" />
          </div>
        </div>
      )}
    </>
  )
}
