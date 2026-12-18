import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function IconBase({ size = 16, children, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export function IconChevronDown(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 6 8 10.5 12.5 6" />
    </IconBase>
  )
}

export function IconChevronLeft(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 3.5 5.5 8 10 12.5" />
    </IconBase>
  )
}

export function IconChevronRight(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3.5 10.5 8 6 12.5" />
    </IconBase>
  )
}

export function IconCheck(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 8.2 6.4 11.5 13 4.8" />
    </IconBase>
  )
}

export function IconPlus(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M8 3v10M3 8h10" />
    </IconBase>
  )
}

export function IconClose(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5" />
    </IconBase>
  )
}

export function IconArrowRight(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.5 8h11M9.5 4l4 4-4 4" />
    </IconBase>
  )
}

export function IconExternal(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3.5h6.5V10M12.5 3.5 5 11M4 6.5v5.5h5.5" />
    </IconBase>
  )
}

export function IconUndo(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5.5 4 2.5 7l3 3M3 7h6.2a3.8 3.8 0 1 1 0 7.6H7" />
    </IconBase>
  )
}