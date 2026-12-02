/**
 * Drawer, adapted from the 21st.dev component by wensity (part 25), which wraps Base UI's
 * Drawer: swipe handling, snap points and the portal come from Base UI, and the motion is
 * CSS keyed to its swipe variables. This copy keeps the bottom sheet only and adds
 * `DrawerSheet`, a sheet that is always open and not modal: it rests on its first snap
 * point and the page beside it stays usable. The original's close button, title bar and
 * backdrop are left out.
 */
import { Drawer as BaseDrawer } from '@base-ui/react/drawer'
import { clsx, type ClassValue } from 'clsx'
import * as React from 'react'
import { twMerge } from 'tailwind-merge'

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export type DrawerSnapPoint = BaseDrawer.Root.SnapPoint

const drawerMotionBase = cn(
  'transition-[translate] duration-[500ms] ease-[cubic-bezier(0.23,1,0.32,1)]',
  'data-[swiping]:transition-none',
  'motion-reduce:transition-none',
)

const sheetMotion = cn(drawerMotionBase, 'translate-y-[calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y,0px))]')

export interface DrawerProps {
  /** The resting heights, smallest first: px strings or fractions of the viewport height. */
  snapPoints: DrawerSnapPoint[]
  snapPoint: DrawerSnapPoint
  onSnapPointChange: (snapPoint: DrawerSnapPoint) => void
  children: React.ReactNode
}

/** An always-open, non-modal bottom drawer. A swipe past the lowest point or Escape rests it there. */
export function Drawer({ snapPoints, snapPoint, onSnapPointChange, children }: DrawerProps) {
  return (
    <BaseDrawer.Root
      open
      modal={false}
      disablePointerDismissal
      swipeDirection="down"
      snapPoints={snapPoints}
      snapPoint={snapPoint}
      onSnapPointChange={(next) => onSnapPointChange(next ?? snapPoints[0])}
      onOpenChange={(open) => {
        if (!open) onSnapPointChange(snapPoints[0])
      }}
    >
      {children}
    </BaseDrawer.Root>
  )
}

export function DrawerScrollBody({ className, ...props }: React.ComponentPropsWithoutRef<typeof BaseDrawer.Content>) {
  return <BaseDrawer.Content data-drawer-scroll-body="" className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y', className)} {...props} />
}

export interface DrawerSheetProps {
  /** Read to screen readers; the sheet has no visible title. */
  title: string
  className?: string
  /** CSS height of the sheet at its tallest snap point. */
  height: string
  children: React.ReactNode
}

export function DrawerSheet({ title, className, height, children }: DrawerSheetProps) {
  return (
    <BaseDrawer.Portal>
      <BaseDrawer.Viewport className="pointer-events-none fixed inset-0 z-30 outline-none">
        <BaseDrawer.Popup
          data-wensity-primitive=""
          style={{ height }}
          className={cn('pointer-events-auto absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-md flex-col outline-none', sheetMotion, className)}
        >
          <BaseDrawer.Title className="sr-only">{title}</BaseDrawer.Title>
          {children}
        </BaseDrawer.Popup>
      </BaseDrawer.Viewport>
    </BaseDrawer.Portal>
  )
}
