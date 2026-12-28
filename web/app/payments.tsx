import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Camera, Upload } from 'lucide-react'
import {
  frequencies,
  makeCode,
  message,
  money,
  readCode,
  templateRoute,
  type PayCode,
  type Wallet,
} from '@veyra/api-client'
import { api } from './actions'

export function Calendar({
  wallet,
  hidden,
  create,
  refresh,
}: {
  wallet: Wallet
  hidden: boolean
  create: () => void
  refresh: () => void
}) {
  const [confirm, choose] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  return (
    <>
      <h2>Плановые переводы</h2>
      <p className="muted">
        Между своими рублёвыми счетами или клиенту Veyra. На дату оплаты на счёте должно хватать денег.
      </p>
      <button className="primary full" onClick={create}>
        <CalendarDays size={18} />
        Запланировать перевод
      </button>
      {error && <p role="alert">{error}</p>}
      {wallet.schedules.map((s) => (
        <div key={s.id} className="plan-info">
          <b>{templateRoute(s, wallet.accounts)}</b>
          <small>
            {frequencies[s.frequency]} · {new Date(s.nextDue).toLocaleString('ru-RU')}
          </small>
          <div className="field">
            {hidden
              ? '••••'
              : money(
                  s.amount,
                  false,
                  wallet.accounts.find((a) => a.account.id === s.accountId)?.account.currency,
                )}
            {s.status === 'ACTIVE' ? (
              <button className="all" disabled={busy} onClick={() => choose(s.id)}>
                Отменить
              </button>
            ) : s.status === 'DONE' ? (
              <span className="positive">Выполнен</span>
            ) : (
              <span className="danger">
                {s.failure === 'insufficient_funds' ? 'Недостаточно средств' : 'Не выполнен'}
              </span>
            )}
          </div>
          {confirm === s.id && (
            <div className="tabs">
              <button onClick={() => choose('')}>Оставить</button>
              <button
                className="danger"
                disabled={busy}
                onClick={async () => {
                  wait(true)
                  try {
                    await api.cancelSchedule(s.id)
                    choose('')
                    refresh()
                  } catch (e) {
                    warn(message(e))
                  } finally {
                    wait(false)
                  }
                }}
              >
                Отменить перевод
              </button>
            </div>
          )}
        </div>
      ))}
    </>
  )
}

async function decode(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1200 / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const { default: jsQR } = await import('jsqr')
  return jsQR(data, canvas.width, canvas.height)?.data
}

export function QR({
  username,
  pay,
  login,
}: {
  username: string | null
  pay: (code: PayCode) => void
  login: () => void
}) {
  const [sum, edit] = useState('')
  const [camera, start] = useState(false)
  const [error, warn] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const [code, input] = useState('')
  let encoded
  try {
    if (username) encoded = makeCode(username, sum)
  } catch {}
  function useCode(value?: string) {
    try {
      const recipient = readCode(value ?? '')
      if (recipient.username === username) {
        warn('Выберите QR-код другого клиента')
        return
      }
      pay(recipient)
    } catch (e) {
      warn(message(e))
    }
  }
  useEffect(() => {
    if (!camera) return
    let active = true
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout>
    const cleanup = () => {
      active = false
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
    async function connect() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (!active || !video.current) {
          cleanup()
          return
        }
        const player = video.current
        player.srcObject = stream
        await player.play()
        async function scan() {
          if (!active) return
          const value = await decode(player, player.videoWidth, player.videoHeight).catch(
            () => undefined,
          )
          if (!active) return
          if (value) {
            start(false)
            useCode(value)
          } else timer = setTimeout(scan, 300)
        }
        void scan()
      } catch {
        if (active) {
          start(false)
          warn('Камера недоступна. Загрузите изображение QR-кода.')
        }
      }
    }
    void connect()
    return cleanup
  }, [camera])
  if (!username)
    return (
      <>
        <h2>Оплата по QR</h2>
        <p className="muted">Для переводов по QR нужен профиль с логином.</p>
        <button className="primary full" onClick={login}>
          Войти в профиль
        </button>
      </>
    )
  return (
    <>
      <h2>Оплата по QR</h2>
      <p className="muted">
        Сканируйте код Veyra или загрузите его изображение. Получателя и сумму можно проверить перед
        переводом.
      </p>
      {camera && <video muted playsInline ref={video} className="scanner" />}
      <div className="qr-actions">
        <button
          className="secondary"
          onClick={() => {
            warn('')
            start(!camera)
          }}
        >
          <Camera size={17} />
          {camera ? 'Остановить' : 'Камера'}
        </button>
        <label className="secondary">
          <Upload size={17} />
          Загрузить
          <input
            type="file"
            accept="image/*"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              e.target.value = ''
              start(false)
              try {
                if (file.size > 12_000_000) throw new Error()
                const image = await createImageBitmap(file)
                try {
                  useCode(await decode(image, image.width, image.height))
                } finally {
                  image.close()
                }
              } catch {
                warn('Загрузите изображение QR-кода до 12 МБ.')
              }
            }}
          />
        </label>
      </div>
      <details>
        <summary>Ввести код вручную</summary>
        <input aria-label="Код Veyra" value={code} onChange={(e) => input(e.target.value)} />
        <button className="all" onClick={() => useCode(code)}>
          Проверить код
        </button>
      </details>
      {error && <p role="alert">{error}</p>}
      <h3>Мой QR · @{username}</h3>
      {encoded && (
        <svg
          aria-label="Мой QR-код"
          role="img"
          className="qr"
          viewBox={'0 0 ' + encoded.rows.length + ' ' + encoded.rows.length}
          shapeRendering="crispEdges"
        >
          <path
            fill="black"
            d={encoded.rows
              .map((row, y) =>
                row.map((dark, x) => (dark ? 'M' + x + ' ' + y + 'h1v1h-1Z' : '')).join(''),
              )
              .join('')}
          />
        </svg>
      )}
      <label>
        Сумма к получению, ₽
        <input
          inputMode="decimal"
          maxLength={11}
          placeholder="Укажет отправитель"
          value={sum}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      {!encoded ? <small>Проверьте сумму</small> : <small className="code">{encoded.data}</small>}
    </>
  )
}
