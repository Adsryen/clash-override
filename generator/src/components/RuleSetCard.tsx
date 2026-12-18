import { useEffect, useState } from 'react'
import type { RuleSetConfig } from '../domain/config'
import { isHttpUrl } from '../domain/webdav'
import { Dropdown, type DropdownOption } from './Dropdown'

const behaviorOptions: DropdownOption[] = [
  { value: 'classical', label: 'classical', description: '按域名、IP、关键词等传统规则匹配' },
  { value: 'domain', label: 'domain', description: '按域名匹配规则' },
  { value: 'ipcidr', label: 'ipcidr', description: '按 IP 段匹配规则' },
]

const formatOptions: DropdownOption[] = [
  { value: 'text', label: 'text', description: '文本规则，兼容性最好' },
  { value: 'mrs', label: 'mrs', description: 'Mihomo 规则集，体积更小' },
  { value: 'yaml', label: 'yaml', description: 'YAML 格式规则集' },
]

export function formatInterval(seconds: number): string {
  if (seconds > 0 && seconds % 3600 === 0) return `${seconds / 3600} 小时`
  if (seconds > 0 && seconds % 60 === 0) return `${seconds / 60} 分钟`
  return `${seconds} 秒`
}

function isRuleSetBehavior(value: string): value is RuleSetConfig['behavior'] {
  return value === 'classical' || value === 'domain' || value === 'ipcidr'
}

function isRuleSetFormat(value: string): value is RuleSetConfig['format'] {
  return value === 'text' || value === 'mrs' || value === 'yaml'
}

interface RuleSetCardProps {
  name: string
  ruleSet: RuleSetConfig
  builtIn: boolean
  onChange: (changes: Partial<RuleSetConfig>) => void
  onDelete: () => void
}

export function RuleSetCard({ name, ruleSet, builtIn, onChange, onDelete }: RuleSetCardProps) {
  const [intervalText, setIntervalText] = useState(String(ruleSet.interval))
  const [intervalError, setIntervalError] = useState('')
  const [urlText, setUrlText] = useState(ruleSet.url)
  const [urlError, setUrlError] = useState('')
  const [pathText, setPathText] = useState(ruleSet.path)
  const [pathError, setPathError] = useState('')

  useEffect(() => {
    setIntervalText(String(ruleSet.interval))
    setIntervalError('')
  }, [ruleSet.interval])

  useEffect(() => {
    setUrlText(ruleSet.url)
    setUrlError('')
  }, [ruleSet.url])

  useEffect(() => {
    setPathText(ruleSet.path)
    setPathError('')
  }, [ruleSet.path])

  const intervalNumber = Number(intervalText)
  const intervalValid = intervalText.trim() !== '' && Number.isFinite(intervalNumber) && intervalNumber > 0

  return (
    <article className="card ruleset-card" aria-label={`规则集 ${name}`}>
      <div className="ruleset-head">
        <div className="row gap-12 align-center">
          <span className="monogram monogram--light">RS</span>
          <div>
            <div className="row gap-8 wrap align-center">
              <h3 className="display-heading">{name}</h3>
              <span className={`tag ${builtIn ? 'tag--neutral' : 'tag--accent'}`}>{builtIn ? '内置' : '自定义'}</span>
              <span className="tag tag--success">
                <span className="dot dot--success" />
                已启用
              </span>
            </div>
            <p className="muted small">外部规则集 · 每 {formatInterval(ruleSet.interval)}更新</p>
          </div>
        </div>
        <button type="button" className="btn btn--danger btn--sm" onClick={onDelete}>
          {builtIn ? `禁用规则集 ${name}` : `删除规则集 ${name}`}
        </button>
      </div>

      <div className="rule-set-fields">
        <div className="field">
          <span className="field-label">行为</span>
          <Dropdown
            label={`规则集行为 ${name}`}
            value={ruleSet.behavior}
            options={behaviorOptions}
            onChange={(value) => {
              if (isRuleSetBehavior(value)) onChange({ behavior: value })
            }}
          />
        </div>
        <div className="field">
          <span className="field-label">格式</span>
          <Dropdown
            label={`规则集格式 ${name}`}
            value={ruleSet.format}
            options={formatOptions}
            onChange={(value) => {
              if (isRuleSetFormat(value)) onChange({ format: value })
            }}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`ruleset-interval-${name}`}>
            更新周期（秒）
          </label>
          <input
            id={`ruleset-interval-${name}`}
            className={`input${intervalError ? ' is-error' : ''}`}
            type="number"
            min={1}
            aria-label={`更新周期（秒） ${name}`}
            aria-invalid={intervalError ? true : undefined}
            value={intervalText}
            onChange={(event) => {
              const value = event.target.value
              setIntervalText(value)
              const next = Number(value)
              if (value.trim() !== '' && Number.isFinite(next) && next > 0) {
                setIntervalError('')
                onChange({ interval: next })
              } else {
                setIntervalError('请输入大于 0 的更新周期')
              }
            }}
            onBlur={() => {
              if (!intervalValid) {
                setIntervalText(String(ruleSet.interval))
                setIntervalError('')
              }
            }}
          />
          <p className={`field-help${intervalError ? ' field-help--error' : ''}`}>
            {intervalError || `等于 ${formatInterval(ruleSet.interval)}`}
          </p>
        </div>
        <div className="field">
          <span className="field-label">更新行为</span>
          <div className="note-box note-box--soft">
            <strong>按路径定时下载</strong>
            <span>并转换为 Mihomo rule-provider。</span>
          </div>
        </div>
        <div className="field field--full">
          <label className="field-label" htmlFor={`ruleset-url-${name}`}>
            规则集地址
          </label>
          <input
            id={`ruleset-url-${name}`}
            className={`input${urlError ? ' is-error' : ''}`}
            aria-label={`规则集地址 ${name}`}
            aria-invalid={urlError ? true : undefined}
            value={urlText}
            spellCheck={false}
            onChange={(event) => {
              const value = event.target.value
              setUrlText(value)
              if (value.trim() && isHttpUrl(value.trim())) {
                setUrlError('')
                onChange({ url: value.trim() })
              } else {
                setUrlError('请输入以 http:// 或 https:// 开头的规则集地址')
              }
            }}
            onBlur={() => {
              if (!urlText.trim() || !isHttpUrl(urlText.trim())) {
                setUrlText(ruleSet.url)
                setUrlError('')
              }
            }}
          />
          {urlError && <p className="field-help field-help--error">{urlError}</p>}
        </div>
        <div className="field field--full">
          <label className="field-label" htmlFor={`ruleset-path-${name}`}>
            规则集路径
          </label>
          <input
            id={`ruleset-path-${name}`}
            className={`input${pathError ? ' is-error' : ''}`}
            aria-label={`规则集路径 ${name}`}
            aria-invalid={pathError ? true : undefined}
            value={pathText}
            spellCheck={false}
            onChange={(event) => {
              const value = event.target.value
              setPathText(value)
              if (value.trim()) {
                setPathError('')
                onChange({ path: value.trim() })
              } else {
                setPathError('请填写规则集路径')
              }
            }}
            onBlur={() => {
              if (!pathText.trim()) {
                setPathText(ruleSet.path)
                setPathError('')
              }
            }}
          />
          {pathError && <p className="field-help field-help--error">{pathError}</p>}
        </div>
      </div>

      <div className="ruleset-foot">
        <span className="status-line">
          <span className="dot dot--accent" />
          已自动保存到本机
        </span>
        <span className="muted small">改动会立即写入生成脚本</span>
      </div>
    </article>
  )
}