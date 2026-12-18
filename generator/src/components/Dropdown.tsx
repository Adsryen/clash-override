import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { IconCheck, IconChevronDown } from './Icons'

export interface DropdownOption {
  value: string
  label: string
  description?: string
  disabled?: boolean
}

interface DropdownProps {
  label: string
  value: string
  options: DropdownOption[]
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  error?: boolean
  className?: string
  menuClassName?: string
}

function firstEnabledIndex(options: DropdownOption[], from: number, direction: 1 | -1): number {
  if (!options.length) return -1
  for (let step = 1; step <= options.length; step += 1) {
    const index = (from + step * direction + options.length * step) % options.length
    if (!options[index]?.disabled) return index
  }
  return -1
}

export function Dropdown({
  label,
  value,
  options,
  onChange,
  placeholder = '请选择',
  disabled = false,
  error = false,
  className = '',
  menuClassName = '',
}: DropdownProps) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  const selectedIndex = options.findIndex((option) => option.value === value)
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
    }
  }, [open])

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  const openMenu = () => {
    if (disabled) return
    const start = selectedIndex >= 0 && !options[selectedIndex]?.disabled
      ? selectedIndex
      : firstEnabledIndex(options, -1, 1)
    setActiveIndex(start)
    setOpen(true)
  }

  const select = (index: number) => {
    const option = options[index]
    if (!option || option.disabled) return
    onChange(option.value)
    setOpen(false)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) openMenu()
      else setActiveIndex((current) => firstEnabledIndex(options, current, 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) openMenu()
      else setActiveIndex((current) => firstEnabledIndex(options, current === -1 ? 0 : current, -1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      if (open) setActiveIndex(firstEnabledIndex(options, -1, 1))
    } else if (event.key === 'End') {
      event.preventDefault()
      if (open) setActiveIndex(firstEnabledIndex(options, 0, -1))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open) openMenu()
      else if (activeIndex >= 0) select(activeIndex)
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault()
        setOpen(false)
      }
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className={`dropdown ${className}`.trim()} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`select-trigger${open ? ' is-open' : ''}${selectedOption ? '' : ' is-placeholder'}${error ? ' is-error' : ''}`}
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined}
        aria-invalid={error || undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
      >
        <span className="select-value">{selectedOption?.label ?? placeholder}</span>
        <IconChevronDown size={14} className="select-chevron" />
      </button>

      {open && (
        <ul id={listId} className={`select-menu ${menuClassName}`.trim()} role="listbox" aria-label={label}>
          {options.map((option, index) => {
            const selected = index === selectedIndex
            const active = index === activeIndex
            return (
              <li
                key={option.value}
                id={`${listId}-option-${index}`}
                role="option"
                aria-selected={selected}
                aria-disabled={option.disabled || undefined}
                className={`select-option${selected ? ' is-selected' : ''}${active ? ' is-active' : ''}${option.disabled ? ' is-disabled' : ''}`}
                onMouseEnter={() => {
                  if (!option.disabled) setActiveIndex(index)
                }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(index)}
              >
                <span className="select-option-copy">
                  <span className="select-option-label">{option.label}</span>
                  {option.description && (
                    <span className="select-option-description">{option.description}</span>
                  )}
                </span>
                {selected && <IconCheck size={14} className="select-option-check" />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}