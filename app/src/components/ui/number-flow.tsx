/**
 * Number Flow, adapted from the 21st.dev component by educalvolpz (part 25): a number whose
 * digits roll when it changes. Only the rolling digits are kept; the original's plus and
 * minus buttons and its fixed three boxes are not. The keyframes live in index.css.
 */
import { useEffect, useRef, useState } from 'react'

export interface DigitSlot {
  digit: string
  /** The digit this slot showed before; empty when the slot is new. */
  from: string
  rolls: boolean
}

/** One slot per digit of `value`, aligned to the right with `prev`. */
export function digitSlots(prev: number, value: number): DigitSlot[] {
  const next = String(Math.max(0, Math.round(value)))
  const before = String(Math.max(0, Math.round(prev))).padStart(next.length, ' ')
  const old = before.slice(before.length - next.length)
  return [...next].map((digit, k) => {
    const from = old[k].trim()
    return { digit, from, rolls: from !== digit }
  })
}

function animateDigit(prevElement: HTMLElement | null, nextElement: HTMLElement | null, isIncreasing: boolean) {
  if (!prevElement || !nextElement) return
  const [out, into] = isIncreasing ? ['slide-out-up', 'slide-in-up'] : ['slide-out-down', 'slide-in-down']
  prevElement.classList.add(out)
  nextElement.classList.add(into)
  const handleAnimationEnd = () => {
    prevElement.classList.remove('slide-out-up', 'slide-out-down')
    nextElement.classList.remove('slide-in-up', 'slide-in-down')
    nextElement.removeEventListener('animationend', handleAnimationEnd)
  }
  nextElement.addEventListener('animationend', handleAnimationEnd)
}

function Digit({ slot, increasing, stamp }: { slot: DigitSlot; increasing: boolean; stamp: number }) {
  const prevRef = useRef<HTMLSpanElement>(null)
  const nextRef = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (slot.rolls) animateDigit(prevRef.current, nextRef.current, increasing)
    // `stamp` changes with every new value, so a slot rolls once per change.
  }, [stamp, slot.rolls, increasing])
  return (
    <span className="relative inline-block overflow-hidden" style={{ width: '0.62em', height: '1em', lineHeight: 1 }}>
      <span ref={prevRef} className="absolute inset-0 flex items-center justify-center" style={{ transform: 'translateY(-100%)' }} aria-hidden="true">
        {slot.from}
      </span>
      <span ref={nextRef} className="absolute inset-0 flex items-center justify-center">
        {slot.digit}
      </span>
    </span>
  )
}

export interface NumberFlowProps {
  value: number
  className?: string
}

export default function NumberFlow({ value, className = '' }: NumberFlowProps) {
  const [shown, setShown] = useState({ value, prev: value, stamp: 0 })
  if (shown.value !== value) setShown({ value, prev: shown.value, stamp: shown.stamp + 1 })
  const slots = digitSlots(shown.prev, shown.value)
  return (
    <span className={`num inline-flex ${className}`}>
      <span className="sr-only">{value}</span>
      <span className="inline-flex" aria-hidden="true">
        {slots.map((slot, k) => (
          <Digit key={slots.length - k} slot={slot} increasing={shown.value > shown.prev} stamp={shown.stamp} />
        ))}
      </span>
    </span>
  )
}
