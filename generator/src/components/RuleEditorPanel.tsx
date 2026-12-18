import { useEffect, useState } from 'react'
import type { CustomRule } from '../domain/config'
import { Dropdown, type DropdownOption } from './Dropdown'
import { IconCheck, IconClose } from './Icons'

export const customRuleTargetOptions = [
  'DIRECT',
  'REJECT',
  '直连',
  '默认节点',
  '下载软件',
  '国内网站',
  '其他外网',
  '其他节点',
  '日本网站',
  '香港网站',
  '美国网站',
  '俄罗斯网站',
  '游戏专用',
  '跟踪分析',
  '广告过滤',
  '苹果服务',
  '微软服务',
  'Github',
  '谷歌服务',
  '国外AI',
  'YouTube',
  '巴哈姆特',
  'Disney+',
  'NETFLIX',
  'Tiktok',
  'Spotify',
  'Pixiv',
  'HBO',
  'TVB',
  'Prime Video',
  'Hulu',
  'Telegram',
  'WhatsApp',
  'Line',
  '哔哩哔哩东南亚',
] as const

const customTargetValue = '__custom__'

const listFields = [
  ['domainSuffix', '域名后缀'],
  ['domainKeyword', '域名关键词'],
  ['domain', '精确域名'],
  ['processName', '进程名'],
] as const

function parseLineList(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function formatLineList(values: string[]): string {
  return values.join('\n')
}

interface RuleEditorPanelProps {
  name: string
  rule: CustomRule
  ruleSetNames: string[]
  builtIn: boolean
  onChange: (changes: Partial<CustomRule>) => void
  onDelete: () => void
  onClose: () => void
}

export function RuleEditorPanel({
  name,
  rule,
  ruleSetNames,
  builtIn,
  onChange,
  onDelete,
  onClose,
}: RuleEditorPanelProps) {
  const [targetText, setTargetText] = useState(rule.target)

  useEffect(() => {
    setTargetText(rule.target)
  }, [name])

  const targetOptions: DropdownOption[] = [
    { value: customTargetValue, label: '自定义目标' },
    ...customRuleTargetOptions.map((option) => ({ value: option, label: option })),
  ]
  const selectedTarget = customRuleTargetOptions.includes(
    rule.target as (typeof customRuleTargetOptions)[number],
  )
    ? rule.target
    : customTargetValue

  return (
    <section className="card editor-card" aria-label={`编辑规则 ${name}`}>
      <div className="editor-head">
        <div className="row gap-10 align-center">
          <span className="monogram monogram--soft">{builtIn ? '内' : '规'}</span>
          <div>
            <h2 className="card-title-lg">编辑规则 {name}</h2>
            <p className="muted small">
              {builtIn ? '内置规则可调整匹配条件与目标策略；禁用后仍可恢复。' : '自定义规则会追加到生成脚本的规则列表中。'}
            </p>
          </div>
        </div>
        <button type="button" className="icon-btn" aria-label="收起编辑" onClick={onClose}>
          <IconClose size={16} />
        </button>
      </div>

      <div className="editor-grid">
        {listFields.map(([field, label]) => (
          <label className="field" key={field}>
            <span className="field-label">
              {label} {name}
            </span>
            <textarea
              className="textarea"
              rows={3}
              value={formatLineList(rule[field])}
              placeholder="每行一条"
              onChange={(event) =>
                onChange({ [field]: parseLineList(event.target.value) } as Partial<CustomRule>)
              }
            />
          </label>
        ))}
      </div>

      <fieldset className="rule-set-selector">
        <legend className="field-label">规则集 {name}</legend>
        {ruleSetNames.length > 0 ? (
          <div className="inline-check-list">
            {ruleSetNames.map((ruleSetName) => {
              const checked = rule.ruleSets.includes(ruleSetName)
              return (
                <label key={ruleSetName} className="inline-check">
                  <input
                    type="checkbox"
                    className="toggle-input"
                    aria-label={`规则集 ${ruleSetName} ${name}`}
                    checked={checked}
                    onChange={(event) =>
                      onChange({
                        ruleSets: event.target.checked
                          ? [...rule.ruleSets, ruleSetName]
                          : rule.ruleSets.filter((item) => item !== ruleSetName),
                      })
                    }
                  />
                  <span className="inline-check-box" aria-hidden="true">
                    {checked && <IconCheck size={11} />}
                  </span>
                  <span>{ruleSetName}</span>
                </label>
              )
            })}
          </div>
        ) : (
          <p className="empty-hint">暂无可用规则集，请先在「规则集」页面创建。</p>
        )}
      </fieldset>

      <div className="editor-target-row">
        <label className="field grow">
          <span className="field-label">规则目标 {name}</span>
          <input
            className="input"
            value={targetText}
            onChange={(event) => {
              const nextTarget = event.target.value
              setTargetText(nextTarget)
              if (nextTarget.trim()) onChange({ target: nextTarget })
            }}
            onBlur={() => {
              if (!targetText.trim()) setTargetText(rule.target)
            }}
          />
        </label>
        <div className="field grow">
          <span className="field-label">常用策略组 {name}</span>
          <Dropdown
            label={`常用策略组 ${name}`}
            value={selectedTarget}
            options={targetOptions}
            onChange={(value) => {
              if (value === customTargetValue) return
              setTargetText(value)
              onChange({ target: value })
            }}
          />
        </div>
      </div>

      <div className="editor-foot">
        <span className="muted small">改动会立即写入生成脚本并保存在当前浏览器。</span>
        <button type="button" className="btn btn--danger btn--sm" onClick={onDelete}>
          {builtIn ? `禁用内置规则 ${name}` : `删除规则 ${name}`}
        </button>
      </div>
    </section>
  )
}
