import { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, QrCode, ScanLine, Settings } from 'lucide-react'
import Avatar from '../components/Avatar'
import CirculoWordmark from '../components/CirculoWordmark'
import InviteBackdrop from '../components/InviteBackdrop'
import NavBar from '../components/NavBar'
import QrScanner from '../components/QrScanner'
import { useAuth } from '../hooks/useAuth'
import { useConnectionRequests } from '../hooks/useConnectionRequests'
import { createInvite, formatCountdown, inviteUrl, tokenFromScan } from '../lib/invites'

const TABS = [
  { id: 'scan', label: 'Escanear', icon: ScanLine },
  { id: 'qr', label: 'Meu QR', icon: QrCode },
]

export default function AdicionarAmigo() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const highlightedRequestId = searchParams.get('pedido')
  const { user } = useAuth()
  const { incomingRequests, outgoingRequests, acceptRequest, declineRequest } = useConnectionRequests()
  const [requestBusyId, setRequestBusyId] = useState('')
  const [requestError, setRequestError] = useState('')
  const [tab, setTab] = useState('qr')
  const [token, setToken] = useState('')
  const [expiresAt, setExpiresAt] = useState(null)
  const [qrImage, setQrImage] = useState('')
  const [countdown, setCountdown] = useState({ remaining: 0, label: '20:00' })
  const [error, setError] = useState('')
  const [shareStatus, setShareStatus] = useState('')
  const [scanError, setScanError] = useState('')
  const [scanning, setScanning] = useState(false)
  const [creating, setCreating] = useState(false)

  const link = token ? inviteUrl(token) : ''

  const generateInvite = useCallback(async () => {
    if (!user?.id) return
    setCreating(true)
    setError('')
    const result = await createInvite({
      userId: user.id,
      name: user.user_metadata?.name || user.email?.split('@')[0],
      avatarUrl: user.user_metadata?.avatar_url || null,
    })
    setCreating(false)

    if (result.error) {
      setError(result.error.message || 'Não foi possível gerar o convite.')
      return
    }

    setToken(result.token)
    setExpiresAt(result.expiresAt)
  }, [user])

  useEffect(() => {
    generateInvite()
  }, [generateInvite])

  useEffect(() => {
    if (!token) return undefined
    QRCode.toDataURL(inviteUrl(token), { width: 280, margin: 1 }).then(setQrImage)
  }, [token])

  useEffect(() => {
    if (!expiresAt) return undefined

    const tick = () => {
      const next = formatCountdown(expiresAt)
      setCountdown(next)
      if (next.remaining === 0) {
        generateInvite()
      }
    }

    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [expiresAt, generateInvite])

  const handleShare = async () => {
    if (!link) return
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Círculo',
          text: 'Entra no meu Círculo',
          url: link,
        })
        return
      } catch (error) {
        if (error?.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(link)
      setShareStatus('Link copiado')
      window.setTimeout(() => setShareStatus(''), 1600)
    } catch {
      setError('Não foi possível compartilhar.')
    }
  }

  const handleAcceptRequest = async (requestId) => {
    setRequestBusyId(requestId)
    setRequestError('')
    const result = await acceptRequest(requestId)
    setRequestBusyId('')
    if (result.error) {
      setRequestError(result.error.message || 'Não foi possível aceitar o pedido.')
    }
  }

  const handleDeclineRequest = async (requestId) => {
    setRequestBusyId(requestId)
    setRequestError('')
    const result = await declineRequest(requestId)
    setRequestBusyId('')
    if (result.error) {
      setRequestError(result.error.message || 'Não foi possível recusar o pedido.')
    }
  }

  const handleDecoded = (raw) => {
    const parsed = tokenFromScan(raw)
    if (!parsed) {
      setScanError('Esse QR Code não é um convite do Círculo.')
      setScanning(false)
      return
    }
    setScanning(false)
    navigate(`/convite/${parsed}`)
  }

  return (
    <div className="qr-invite-page relative mx-auto flex min-h-screen max-w-md flex-col px-5 pb-28 pt-3">
      <InviteBackdrop />
      <header className="relative z-10 mb-5">
        <div className="mb-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#3e312a]"
            aria-label="Voltar ao círculo"
          >
            <ChevronLeft size={26} strokeWidth={1.75} />
          </button>
          <CirculoWordmark />
          <button
            type="button"
            onClick={() => navigate('/perfil')}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#3e312a]"
            aria-label="Abrir perfil"
          >
            <Settings size={22} strokeWidth={1.75} />
          </button>
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-[#8a7f78]">conectar</p>
        <h1 className="mt-1 text-[1.85rem] font-semibold leading-tight tracking-[-0.03em] text-[#3e312a]">
          Adicionar ao meu Círculo
        </h1>
      </header>

      {incomingRequests.length > 0 ? (
        <section className="relative z-10 mb-4 rounded-[28px] bg-white p-5 shadow-[0_16px_40px_rgba(176,132,96,0.12)]">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8a7f78]">pedidos</p>
          <h2 className="mt-1 text-lg font-semibold text-[#3e312a]">Querem entrar no seu Círculo</h2>
          <div className="mt-4 space-y-3">
            {incomingRequests.map((request) => (
              <div
                key={request.id}
                className={`rounded-[22px] border px-3 py-3 ${
                  highlightedRequestId === request.id
                    ? 'border-[#ff6c03] bg-[#ffeadb]'
                    : 'border-[#f0e4d8] bg-[#fffaf6]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Avatar name={request.name} src={request.avatar_url} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#3e312a]">{request.name}</p>
                    <p className="text-xs text-[#8d7c6b]">Pediu para se conectar com você.</p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={requestBusyId === request.id}
                    onClick={() => handleAcceptRequest(request.id)}
                    className="rounded-full bg-[#ff6c03] px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                  >
                    Aceitar
                  </button>
                  <button
                    type="button"
                    disabled={requestBusyId === request.id}
                    onClick={() => handleDeclineRequest(request.id)}
                    className="rounded-full border border-[#f0c2a8] bg-white px-3 py-2 text-sm text-[#5c534c] disabled:opacity-60"
                  >
                    Recusar
                  </button>
                </div>
              </div>
            ))}
          </div>
          {requestError ? <p className="mt-3 text-sm text-[#a63f35]">{requestError}</p> : null}
        </section>
      ) : null}

      {outgoingRequests.length > 0 ? (
        <section className="relative z-10 mb-4 rounded-[28px] bg-white p-5 shadow-[0_16px_40px_rgba(176,132,96,0.12)]">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8a7f78]">aguardando</p>
          <div className="mt-3 space-y-2">
            {outgoingRequests.map((request) => (
              <div key={request.id} className="flex items-center gap-3">
                <Avatar name={request.name} src={request.avatar_url} size={36} />
                <p className="text-sm text-[#5c534c]">Pedido enviado para {request.name}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="relative z-10 mb-4 grid grid-cols-2 gap-3">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id)
              setScanError('')
              setScanning(id === 'scan')
            }}
            className={`flex w-full items-center justify-center gap-2 rounded-full border px-4 py-3 text-center text-[12px] font-semibold uppercase tracking-[0.12em] ${
              tab === id
                ? 'border-[#e39a62] bg-[#ffeadb] text-[#c46a32]'
                : 'border-[#e6e0d9] bg-white text-[#70635e]'
            }`}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </div>

      <div className="relative z-10 rounded-[32px] bg-white px-5 py-5 shadow-[0_18px_44px_rgba(176,132,96,0.14)]">
        {tab === 'scan' ? (
          scanning ? (
            <QrScanner onDecode={handleDecoded} onCancel={() => setScanning(false)} />
          ) : (
            <div className="space-y-3 text-center">
              <p className="text-sm text-[#7d6d62]">Aponte a câmera para o QR Code de outra pessoa.</p>
              {scanError ? <p className="text-sm text-[#a63f35]">{scanError}</p> : null}
              <button
                type="button"
                onClick={() => {
                  setScanError('')
                  setScanning(true)
                }}
                className="w-full rounded-full bg-[#ff6c03] px-4 py-3 text-sm font-medium text-white"
              >
                {scanError ? 'Tentar novamente' : 'Abrir câmera'}
              </button>
            </div>
          )
        ) : null}

        {tab === 'qr' ? (
          <div className="text-center">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[15px] font-medium text-[#3e312a]">Seu convite</p>
              <span className="text-[13px] tabular-nums text-[#b0a59c]">{countdown.label}</span>
            </div>
            <div className="mx-auto flex h-[13.5rem] w-[13.5rem] items-center justify-center rounded-[28px] border border-[#f0e6dc] bg-white">
              {qrImage ? (
                <img src={qrImage} alt="QR Code de convite" className="h-[11.5rem] w-[11.5rem]" />
              ) : (
                <p className="text-sm text-[#9a8e80]">{creating ? 'Gerando…' : '…'}</p>
              )}
            </div>
            <p className="mt-3 text-xs text-[#9a918a]">Válido por 20 minutos</p>
            <button
              type="button"
              onClick={handleShare}
              className="mt-5 w-full rounded-full bg-[#ff6c03] px-3 py-3 text-sm font-semibold text-white"
            >
              {shareStatus || 'Compartilhar'}
            </button>
          </div>
        ) : null}

        {error ? <p className="mt-4 text-sm text-[#a63f35]">{error}</p> : null}
      </div>

      <NavBar tone="invite" />
    </div>
  )
}
