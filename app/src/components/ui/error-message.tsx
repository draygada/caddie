/**
 * Error message, adapted from the 21st.dev component the owner supplied (part 29): a tinted
 * box with a title and one line under it. The original's red and neutral utilities are
 * replaced by the app's tokens, so it follows the theme, and it is announced as an alert.
 */
import { memo, type ReactNode } from 'react'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export interface ErrorMessageProps {
  title?: string
  message: string
  className?: string
  /** Buttons that answer the message, under the text. */
  children?: ReactNode
}

export const ErrorMessage = memo(function ErrorMessage({ title = 'Something went wrong', message, className, children }: ErrorMessageProps) {
  return (
    <div className={cn('flex justify-start', className)} role="alert">
      <div className="w-full rounded-lg border border-bad/40 bg-bad/10 px-4 py-2.5 text-caption">
        <div className="font-semibold text-ink">{title}</div>
        <div className="mt-0.5 text-ink-2">{message}</div>
        {children && <div className="mt-2 flex gap-2">{children}</div>}
      </div>
    </div>
  )
})

export default ErrorMessage
