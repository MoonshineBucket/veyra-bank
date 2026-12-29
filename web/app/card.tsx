import { Snowflake } from 'lucide-react'
import { useEffect, useRef, useEffectEvent, type PointerEvent } from 'react'
import { swipeStep, type Details } from '@veyra/api-client'

export function Logo() {
  return (
    <span className="brand">
      <svg width="37" height="34" viewBox="0 0 42 36" aria-hidden="true">
        <path d="M0 3H12.8L26.2 32H14Z" fill="currentColor" />
        <path d="M14 32 27.8 3H41L26.2 32Z" fill="currentColor" opacity=".77" />
      </svg>
      Veyra
    </span>
  )
}

// Each strand follows the same two bends with a changing phase, like engraved linework.
function Silk() {
  return (
    <svg className="silk" viewBox="0 0 420 252" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="wave" x1="0" x2="1" y1="0" y2=".6">
          <stop stopColor="#5740cd" />
          <stop offset=".31" stopColor="#aa8eff" />
          <stop offset=".54" stopColor="#d2cdff" />
          <stop offset=".76" stopColor="#7447f8" />
          <stop offset="1" stopColor="#f9bff2" />
        </linearGradient>
        <linearGradient id="shine" x1="0" x2="1" y1="1" y2="0">
          <stop stopColor="#5732d7" />
          <stop offset=".34" stopColor="#8f61ff" />
          <stop offset=".57" stopColor="#ffe7fd" />
          <stop offset=".79" stopColor="#9761ff" />
          <stop offset="1" stopColor="#c281fe" />
        </linearGradient>
      </defs>
      {Array.from({ length: 105 }, (_, i) => (
        <path
          key={i}
          d={`M-12 ${235 + i * 0.9} C 130 ${25 + i * 2.7}, ${222 + i * 0.38} ${300 - i * 1.35}, ${326 + i * 1.45} -15`}
          fill="none"
          stroke="url(#wave)"
          strokeWidth=".94"
          opacity=".76"
        />
      ))}
      {Array.from({ length: 90 }, (_, i) => (
        <path
          key={i}
          d={`M${70 + i * 1.85} 270 C${268 + i * 1.6} ${214 - i * 0.76}, ${260 - i * 1.1} ${-12 + i * 2.48}, 440 ${58 + i * 1.72}`}
          fill="none"
          stroke="url(#shine)"
          strokeWidth=".85"
          opacity=".87"
        />
      ))}
    </svg>
  )
}

export function BankCard({
  details,
  index,
  hidden,
  onOpen,
  onMove,
}: {
  details: Details
  index: number
  hidden: boolean
  onOpen: () => void
  onMove: (step: number) => void
}) {
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const moved = useRef(false)
  const card = useRef<HTMLButtonElement>(null)
  const moveFromTrackpad = useEffectEvent(onMove)
  useEffect(() => {
    const element = card.current
    if (!element) return
    let last = -Infinity
    let distance = 0
    let switched = false
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || !event.deltaX || Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.4) return
      if (event.cancelable) event.preventDefault()
      // Treat the inertia at the end of one trackpad gesture as part of the same swipe.
      if (event.timeStamp - last > 180) {
        switched = false
        distance = 0
      }
      last = event.timeStamp
      if (switched) return
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element!.offsetWidth : 1
      distance -= event.deltaX * scale
      const step = swipeStep(distance, 0, element!.offsetWidth)
      if (step) {
        switched = true
        moveFromTrackpad(step)
      }
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [])

  function start(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0) return
    moved.current = false
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const p = drag.current
    if (!p || p.id !== e.pointerId) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (Math.hypot(dx, dy) > 8) moved.current = true
    if (!moved.current || Math.abs(dx) < Math.abs(dy) * 1.4) return
    e.currentTarget.classList.add('dragging')
    e.currentTarget.style.transform = 'translateX(' + Math.min(85, Math.max(-85, dx * 0.56)) + 'px)'
  }
  function finish(e: PointerEvent<HTMLButtonElement>) {
    const p = drag.current
    if (!p || p.id !== e.pointerId) return
    drag.current = null
    const el = e.currentTarget
    el.classList.remove('dragging')
    el.style.removeProperty('transform')
    const step = e.type === 'pointerup' ? swipeStep(e.clientX - p.x, e.clientY - p.y, el.offsetWidth) : 0
    if (step) {
      moved.current = true
      onMove(step)
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        el.animate(
          [
            { transform: 'translateX(' + step * 50 + 'px)', opacity: 0.5 },
            { transform: 'translateX(0)', opacity: 1 },
          ],
          { duration: 195, easing: 'ease-out' },
        )
    }
  }

  return (
    <button
      ref={card}
      aria-label="Управление картой"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onClick={(e) => {
        if (!moved.current || e.detail === 0) onOpen()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          onMove(e.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
      className={'bankcard tone' + index}
    >
      <Silk />
      <span className="card-top">
        <Logo />
        <svg
          width="26"
          height="28"
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          viewBox="0 0 26 28"
          aria-hidden="true"
        >
          <path d="M4 10Q7 14 4 18M9 7Q14 14 9 21M14 4Q21 14 14 24M19 1Q28 14 19 27" />
        </svg>
      </span>
      <svg className="chip" width="40" height="32" viewBox="0 0 40 32" aria-hidden="true">
        <defs>
          <linearGradient id="metal" x1="0" y1="1" x2="1" y2=".1">
            <stop stopColor="#a5a2bd" />
            <stop offset=".5" stopColor="#ede9f4" />
            <stop offset="1" stopColor="#b2b1ca" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="38" height="30" rx="7" fill="url(#metal)" />
        <path
          d="M7 1l7 7h12l7-7m0 30-7-7H14l-7 7m7-23v16m12 0V8M1 12h13M1 20h13m12-8h13m-13 8h13"
          stroke="#484367"
          opacity=".64"
          fill="none"
        />
      </svg>
      <span className="card-number">
        •••• <b>{hidden ? '••••' : details.card.lastFour}</b>
      </span>
      <span className="card-label">
        {details.account.currency} · {details.card.creditLimit ? 'CREDIT' : 'DEBIT'}
      </span>
      {details.card.frozen && (
        <span className="frost">
          <Snowflake />
          Карта заморожена
        </span>
      )}
    </button>
  )
}
