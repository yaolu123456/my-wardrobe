'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import type { Item, WearLog } from '@/lib/types'
import { OCCASION_LABEL } from '@/lib/occasion'
import { daysAgoLocalStr, localDateStr } from '@/lib/date'
import { tintOf } from './OutfitCard'

/**
 * 记录页：穿着时间线 + 衣橱利用率洞察 + 评分反哺。
 */
export function LogScreen({
  logs,
  items = [],
  totalItems,
  neverWornCount,
  itemColors,
  itemsById = {},
  onOpenItem,
  onGoCloset,
  onRate,
}: {
  logs: WearLog[]
  items?: Item[]
  totalItems: number
  neverWornCount: number
  itemColors: Record<string, string>
  itemsById?: Record<string, Item>
  onOpenItem?: (item: Item) => void
  onGoCloset?: () => void
  onRate: (logId: string, rating: number) => void
}) {
  const [range, setRange] = useState<'30' | '90' | 'all'>('30')

  const shown = useMemo(() => {
    if (range === 'all') return logs
    const n = range === '30' ? 30 : 90
    const iso = daysAgoLocalStr(n)
    return logs.filter((l) => l.worn_date >= iso)
  }, [logs, range])

  const distinctDays = useMemo(() => new Set(shown.map((l) => l.worn_date)).size, [shown])

  const avgRating = useMemo(() => {
    const rated = shown.filter((l) => typeof l.rating === 'number')
    if (!rated.length) return null
    const sum = rated.reduce((s, l) => s + (l.rating ?? 0), 0)
    return (sum / rated.length).toFixed(1)
  }, [shown])

  const topWorn = useMemo(() => {
    return items
      .filter((i) => i.times_worn > 0)
      .slice()
      .sort((a, b) => b.times_worn - a.times_worn)
      .slice(0, 3)
  }, [items])

  const utilRate = useMemo(() => {
    if (totalItems === 0) return 0
    return Math.round(((totalItems - neverWornCount) / totalItems) * 100)
  }, [totalItems, neverWornCount])

  return (
    <div>
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-3">
        {(
          [
            ['30', '近 30 天'],
            ['90', '近 90 天'],
            ['all', '全部'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setRange(k)}
            className={`shrink-0 rounded-pill px-3.5 py-1.5 text-[12.5px] border transition active:scale-95 ${
              range === k ? 'bg-ink text-white border-ink font-medium' : 'bg-card text-ink2 border-line'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 统计卡 */}
      <div className="rounded-2xl bg-card border border-line p-4 mb-3.5 shadow-[0_4px_16px_rgba(28,26,23,.04)]">
        <div className="flex gap-3">
          <Stat label="有记录" value={distinctDays} unit="天" />
          <Stat label="衣橱利用率" value={utilRate} unit="%" />
          <Stat
            label="待唤醒"
            value={neverWornCount}
            unit="件"
            tone={neverWornCount > 0 ? 'warn' : undefined}
          />
          {avgRating && <Stat label="平均满意" value={Number(avgRating)} unit="★" />}
        </div>

        {topWorn.length > 0 && (
          <div className="mt-3 pt-3 border-t border-line/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <span className="text-[11px] text-ink3 shrink-0">高频单品</span>
              {topWorn.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={onOpenItem ? () => onOpenItem(it) : undefined}
                  className="inline-flex items-center gap-1 rounded-pill bg-[#faf9f7] border border-line px-2 py-0.5 text-[11px] text-ink2 active:scale-95 transition"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: it.color_hex }}
                  />
                  <span className="truncate max-w-[78px]">
                    {it.name ?? it.subcategory}
                  </span>
                  <span className="text-ink3 tabular-nums">{it.times_worn}次</span>
                </button>
              ))}
            </div>
            {neverWornCount > 0 && onGoCloset && (
              <button
                type="button"
                onClick={onGoCloset}
                className="text-[11px] text-accent font-medium shrink-0"
              >
                逛衣柜 →
              </button>
            )}
          </div>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl bg-card border border-line p-8 text-center">
          <div className="text-2xl mb-2">📓</div>
          <p className="text-sm text-ink2 leading-relaxed">
            这段时间还没有记录。
            <br />
            在「今日」点一次「就穿这套」，这里就会记录下来。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((l) => (
            <DayRow
              key={l.id}
              log={l}
              itemColors={itemColors}
              itemsById={itemsById}
              onOpenItem={onOpenItem}
              onRate={onRate}
            />
          ))}
        </div>
      )}

      <p className="text-[11px] text-ink3 text-center leading-relaxed mt-5">
        打 4–5 星的搭配会在推荐里加权，1–2 星会自动少出现
      </p>
    </div>
  )
}

function Stat({
  label,
  value,
  unit,
  tone,
}: {
  label: string
  value: number
  unit: string
  tone?: 'warn'
}) {
  return (
    <div className="flex-1 min-w-0">
      <div className="text-[10.5px] text-ink3 truncate">{label}</div>
      <div
        className={`text-[20px] font-bold tracking-tight leading-tight mt-0.5 tabular-nums ${
          tone === 'warn' ? 'text-warn' : 'text-ink'
        }`}
      >
        {value}
        <span className="text-[10.5px] font-medium text-ink3 ml-0.5">{unit}</span>
      </div>
    </div>
  )
}

function DayRow({
  log,
  itemColors,
  itemsById,
  onOpenItem,
  onRate,
}: {
  log: WearLog
  itemColors: Record<string, string>
  itemsById: Record<string, Item>
  onOpenItem?: (item: Item) => void
  onRate: (id: string, r: number) => void
}) {
  const d = new Date(`${log.worn_date}T00:00:00`)
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  const isToday = log.worn_date === localDateStr()

  return (
    <div className="flex gap-2.5">
      <div className="w-11 shrink-0 text-center pt-1">
        <div className="text-[10px] text-ink3 font-semibold">{isToday ? '今天' : wd}</div>
        <div
          className={`text-[17px] font-bold leading-tight tracking-tight ${
            isToday ? 'text-accent' : ''
          }`}
        >
          {d.getDate()}
        </div>
      </div>

      <div className="flex-1 rounded-2xl bg-card border border-line px-3.5 py-3 shadow-[0_2px_10px_rgba(28,26,23,.03)]">
        <div className="flex items-start justify-between gap-2">
          <div className="text-[12.5px] font-semibold leading-snug">
            {log.outfit_title ?? '未命名搭配'}
          </div>
          <div className="text-[10.5px] text-ink3 shrink-0">
            {log.temp != null ? `${Math.round(log.temp)}°` : ''}
            {log.occasion ? ` · ${OCCASION_LABEL[log.occasion]}` : ''}
          </div>
        </div>

        <div className="flex gap-1.5 mt-2 flex-wrap">
          {log.item_ids.slice(0, 8).map((id) => {
            const it = itemsById[id]
            const color = it?.color_hex ?? itemColors[id] ?? '#ccc'
            const label = it?.name ?? it?.subcategory
            const chip = (
              <>
                {it?.image_url ? (
                  <span className="relative w-4 h-4 rounded overflow-hidden shrink-0">
                    <Image
                      src={it.image_url}
                      alt={label ?? '单品'}
                      fill
                      sizes="16px"
                      className="object-cover"
                    />
                  </span>
                ) : (
                  <i
                    className="w-3 h-3 rounded-full block shrink-0 shadow-[inset_0_-3px_6px_rgba(0,0,0,.15)]"
                    style={{ background: color }}
                  />
                )}
                {label && (
                  <span className="text-[10.5px] text-ink2 max-w-[72px] truncate">{label}</span>
                )}
              </>
            )
            if (it && onOpenItem) {
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpenItem(it)}
                  className="inline-flex items-center gap-1 rounded-lg border border-line px-1.5 py-0.5 active:scale-95 transition"
                  style={{ background: tintOf(color) }}
                >
                  {chip}
                </button>
              )
            }
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-1.5 py-0.5"
                style={{ background: tintOf(color) }}
              >
                {chip}
              </span>
            )
          })}
        </div>

        <div className="flex items-center gap-1.5 mt-2.5">
          <span className="text-[10.5px] text-ink3">穿得怎么样</span>
          {[1, 2, 3, 4, 5].map((s) => (
            <button
              key={s}
              onClick={() => onRate(log.id, s)}
              className={`text-[13px] leading-none transition active:scale-90 ${
                (log.rating ?? 0) >= s ? 'text-[#c9932f]' : 'text-line'
              }`}
              aria-label={`${s} 星`}
            >
              ★
            </button>
          ))}
        </div>

        {log.note && <p className="text-[11px] text-ink2 mt-1.5">{log.note}</p>}
      </div>
    </div>
  )
}

export function colorMapOf(items: { id: string; color_hex: string }[]): Record<string, string> {
  return Object.fromEntries(items.map((i) => [i.id, i.color_hex]))
}

export { tintOf }
