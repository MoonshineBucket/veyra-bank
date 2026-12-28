import { Snowflake } from 'lucide-react'
import type { Details } from '@veyra/api-client'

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
}: {
  details: Details
  index: number
  hidden: boolean
  onOpen: () => void
}) {
  return (
    <button aria-label="Управление картой" onClick={onOpen} className={'bankcard tone' + index}>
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
      <span className="card-label">DEBIT</span>
      {details.card.frozen && (
        <span className="frost">
          <Snowflake />
          Карта заморожена
        </span>
      )}
    </button>
  )
}
