import { useEffect, useId, useRef } from 'react'
import { useMusicStatus } from '../../music/player'
import { useMotionPref } from '../../state/motionPref'
import { SPEED_RANGE, VOLUME_RANGE, changeSettings, useSettings } from '../../state/settings'

function Slider({
  label,
  value,
  range,
  disabled,
  onChange,
}: {
  label: string
  value: number
  range: { min: number; max: number; step: number }
  disabled?: boolean
  onChange: (value: number) => void
}) {
  const id = useId()
  return (
    <div className="hud-settings__slider">
      <label htmlFor={id}>{label}</label>
      <b>{value}%</b>
      <input
        id={id}
        type="range"
        {...range}
        value={value}
        disabled={disabled}
        aria-valuetext={`${value}%`}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

function Switch({
  label,
  on,
  text = on ? 'On' : 'Off',
  onChange,
}: {
  label: string
  on: boolean
  text?: string
  onChange: (on: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="hud-topbar__menu-popover-item hud-topbar__menu-popover-item--switch"
      onClick={() => onChange(!on)}
    >
      {label} <b>{text}</b>
    </button>
  )
}

/** Takes the place of the menu's entries. */
export function SettingsMenu({ onBack }: { onBack: () => void }) {
  const { zoomSpeed, rotationSpeed, music, musicVolume } = useSettings()
  const animations = useMotionPref((s) => s.on)
  const setAnimations = useMotionPref((s) => s.setOn)
  const failed = useMusicStatus((s) => s.failed)
  // The entry that was pressed is gone, and the keyboard would start over at the top of the page.
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => back.current?.focus(), [])
  return (
    <div className="hud-settings" role="group" aria-label="Settings">
      <button
        type="button"
        ref={back}
        className="hud-topbar__menu-popover-item hud-settings__back"
        aria-label="Back to the menu"
        onClick={onBack}
      >
        <span aria-hidden="true">‹</span> Settings
      </button>
      <Slider
        label="Zoom speed"
        value={zoomSpeed}
        range={SPEED_RANGE}
        onChange={(value) => changeSettings({ zoomSpeed: value })}
      />
      <Slider
        label="Rotation speed"
        value={rotationSpeed}
        range={SPEED_RANGE}
        onChange={(value) => changeSettings({ rotationSpeed: value })}
      />
      <Switch label="Animations" on={animations} onChange={setAnimations} />
      <Switch
        label="Music"
        on={music}
        text={music && failed ? 'Can’t load' : undefined}
        onChange={(on) => changeSettings({ music: on })}
      />
      <Slider
        label="Volume"
        value={musicVolume}
        range={VOLUME_RANGE}
        disabled={!music}
        onChange={(value) => changeSettings({ musicVolume: value })}
      />
    </div>
  )
}
