/** The loading screen (part 25): the mark, centred, while the app's data arrives. */
import { HOME_LOGO } from './Home'

export function Loading() {
  return (
    <main className="flex h-full items-center justify-center bg-surface" role="status" aria-label="Loading Caddie">
      <img src={HOME_LOGO} alt="" width={96} height={96} className="loading-mark h-24 w-24" />
    </main>
  )
}
