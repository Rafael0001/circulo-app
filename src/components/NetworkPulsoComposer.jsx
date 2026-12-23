import { Camera, ChevronRight, ImagePlus, Plus, Send, Video, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import {
  PULSO_MEDIA_ACCEPT,
  isPulsoVideo,
  validatePulsoMediaFile,
} from '../lib/pulsoPhotos'

const PULSO_TEXT_MAX = 280

const AUDIENCE_OPTIONS = [
  { id: 'friends_of_friends', label: 'Amigos de amigos' },
  { id: 'expanded_circle', label: 'Círculo expandido' },
]

export default function NetworkPulsoComposer({ open, onClose, onCreatePulso }) {
  const galleryRef = useRef(null)
  const cameraRef = useRef(null)
  const menuRef = useRef(null)
  const menuId = useId()
  const [text, setText] = useState('')
  const [media, setMedia] = useState([])
  const [audience, setAudience] = useState('friends_of_friends')
  const [menuOpen, setMenuOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined

    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) onClose?.()
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, busy, onClose])

  useEffect(() => {
    if (!menuOpen) return undefined

    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [menuOpen])

  if (!open) return null

  const resetAndClose = () => {
    media.forEach((item) => {
      if (item.url?.startsWith('blob:')) URL.revokeObjectURL(item.url)
    })
    setText('')
    setMedia([])
    setAudience('friends_of_friends')
    setMenuOpen(false)
    setError('')
    onClose?.()
  }

  const handleFiles = async (fileList) => {
    const file = Array.from(fileList || [])[0]
    if (!file) return

    const prepared = await validatePulsoMediaFile(file, { allowVideo: true })
    if (prepared.error || !prepared.file || !prepared.mime) {
      setError(prepared.error || 'Não foi possível processar a foto ou o vídeo.')
      return
    }

    media.forEach((item) => {
      if (item.url?.startsWith('blob:')) URL.revokeObjectURL(item.url)
    })

    setMedia([
      {
        id: crypto.randomUUID(),
        url: URL.createObjectURL(prepared.file),
        file: prepared.file,
        mime: prepared.mime,
        isNew: true,
        sort_order: 0,
      },
    ])
    setError('')
    setMenuOpen(false)
  }

  const removeMedia = () => {
    media.forEach((item) => {
      if (item.url?.startsWith('blob:')) URL.revokeObjectURL(item.url)
    })
    setMedia([])
  }

  const handleCreate = async () => {
    const content = text.trim()
    if ((!content && media.length === 0) || typeof onCreatePulso !== 'function') return

    setBusy(true)
    setError('')
    const { error: createError } = await onCreatePulso({
      content,
      photos: media,
      audience,
      is_importante: false,
      is_urgente: false,
    })
    setBusy(false)

    if (createError) {
      setError(createError.message || 'Não foi possível publicar o pulso.')
      return
    }

    resetAndClose()
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#1a1715]/55 px-4 py-6"
      onClick={() => {
        if (!busy) resetAndClose()
      }}
    >
      <div
        className="relative my-auto max-h-[min(100%,520px)] w-full max-w-[300px] overflow-y-auto rounded-[22px] border border-[#e8ddd0] bg-[#fff8f0] p-3 shadow-[0_18px_38px_rgba(50,40,32,0.2)]"
        onClick={(event) => event.stopPropagation()}
        style={{ animation: 'modalIn 0.22s ease-out' }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 h-7 w-7 overflow-hidden rounded-tl-[22px]"
        >
          <div className="absolute -left-2 -top-2.5 h-8 w-8 rounded-full bg-[#7ec9bb]/40" />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 h-8 w-8 overflow-hidden rounded-br-[22px]"
        >
          <div className="absolute -bottom-2.5 -right-2.5 h-9 w-9 rounded-full bg-[#f15a22]/35" />
        </div>

        <div className="relative mb-2.5 flex items-center justify-between">
          <button
            type="button"
            onClick={resetAndClose}
            disabled={busy}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#5c534c] hover:bg-[#f3ebe2]"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" strokeWidth={2.25} />
          </button>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#3a342f]">
            Novo{' '}
            <span className="relative inline-block">
              Pulso
              <span className="absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-[#f15a22]" />
            </span>
          </p>
        </div>

        <div className="relative">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value.slice(0, PULSO_TEXT_MAX))}
            rows={3}
            maxLength={PULSO_TEXT_MAX}
            placeholder="Escreva seu pulso..."
            className="w-full resize-none rounded-2xl border border-[#e8ddd0] bg-[#fffcf8] px-2.5 py-2 pb-6 text-sm leading-5 text-[#2f2c2a] outline-none placeholder:text-[#b0a396] focus:border-[#f0b089]"
          />
          <span className="pointer-events-none absolute bottom-1.5 right-2.5 text-[10px] tabular-nums text-[#b0a396]">
            {text.length}/{PULSO_TEXT_MAX}
          </span>
        </div>

        <div className="relative mt-2">
          {media.length > 0 ? (
            <div className="relative mb-2 h-[72px] overflow-hidden rounded-2xl">
              {isPulsoVideo(media[0]) ? (
                <video src={media[0].url} className="h-full w-full object-cover" muted playsInline />
              ) : (
                <img src={media[0].url} alt="" className="h-full w-full object-cover" />
              )}
              <button
                type="button"
                disabled={busy}
                onClick={removeMedia}
                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-white"
                aria-label="Remover mídia"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <div ref={menuRef} className="relative">
              <input
                ref={galleryRef}
                type="file"
                accept={PULSO_MEDIA_ACCEPT}
                className="hidden"
                disabled={busy}
                onChange={(event) => {
                  handleFiles(event.target.files)
                  event.target.value = ''
                }}
              />
              <input
                ref={cameraRef}
                type="file"
                accept="image/*,video/*"
                capture="environment"
                className="hidden"
                disabled={busy}
                onChange={(event) => {
                  handleFiles(event.target.files)
                  event.target.value = ''
                }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => setMenuOpen((current) => !current)}
                className="flex w-full items-center gap-2.5 rounded-2xl border border-dashed border-[#d6c7b6] bg-[#fffcf8] px-2.5 py-2 text-left transition hover:border-[#e0b08a] hover:bg-[#fff8f1] disabled:opacity-50"
                aria-label="Adicionar foto ou vídeo"
                aria-expanded={menuOpen}
                aria-controls={menuId}
              >
                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#efe8df] text-[#5c534c]">
                  <Camera className="h-4 w-4" strokeWidth={1.75} />
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#f15a22] text-white shadow-sm">
                    <Plus className="h-2 w-2" strokeWidth={3} />
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-semibold text-[#2f2c2a]">
                    Adicionar foto ou vídeo
                  </span>
                  <span className="mt-0.5 block text-[10px] text-[#9a8e80]">Toque para selecionar</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#c4b5a5]" strokeWidth={2} />
              </button>

              {menuOpen ? (
                <div
                  id={menuId}
                  role="menu"
                  className="relative z-20 mt-2 overflow-hidden rounded-2xl border border-[#eddcc7] bg-white shadow-[0_12px_28px_rgba(60,40,20,0.14)]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setMenuOpen(false)
                      cameraRef.current?.click()
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-3 text-left text-sm text-[#2f2c2a] hover:bg-[#fff4e4] disabled:opacity-50"
                  >
                    <Camera className="h-4 w-4 text-[#8a7463]" strokeWidth={1.75} />
                    Câmera
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setMenuOpen(false)
                      galleryRef.current?.click()
                    }}
                    className="flex w-full items-center gap-2.5 border-t border-[#f0e2d3] px-3.5 py-3 text-left text-sm text-[#2f2c2a] hover:bg-[#fff4e4] disabled:opacity-50"
                  >
                    <ImagePlus className="h-4 w-4 text-[#8a7463]" strokeWidth={1.75} />
                    Foto da galeria
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setMenuOpen(false)
                      galleryRef.current?.click()
                    }}
                    className="flex w-full items-center gap-2.5 border-t border-[#f0e2d3] px-3.5 py-3 text-left text-sm text-[#2f2c2a] hover:bg-[#fff4e4] disabled:opacity-50"
                  >
                    <Video className="h-4 w-4 text-[#8a7463]" strokeWidth={1.75} />
                    Vídeo da galeria
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {error ? <p className="mt-1.5 text-xs text-[#b42318]">{error}</p> : null}

        <div className="relative mt-2 grid grid-cols-2 gap-1.5">
          {AUDIENCE_OPTIONS.map((option) => {
            const active = audience === option.id
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setAudience(option.id)}
                className="rounded-2xl border px-1.5 py-2 text-[10px] font-semibold leading-4 tracking-[-0.01em] transition"
                style={{
                  borderColor: active ? '#f15a22' : '#e5d9cc',
                  background: active ? '#fff1e8' : '#fffcf8',
                  color: active ? '#f15a22' : '#8a8178',
                }}
              >
                {option.label}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={handleCreate}
          disabled={busy || (!text.trim() && media.length === 0)}
          className="relative z-10 mx-auto mt-2.5 flex w-[88%] items-center justify-center gap-1.5 rounded-full bg-[#f15a22] px-3 py-1.5 text-[12px] font-semibold text-white shadow-[0_4px_10px_rgba(241,90,34,0.2)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-3 w-3" strokeWidth={2} />
          {busy ? 'Enviando...' : 'Enviar'}
        </button>
      </div>
    </div>
  )
}
