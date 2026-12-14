'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import type { Gender, Item, Season } from '@/lib/types'
import {
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  itemMeta,
  wearLabel,
  sleepingDays,
} from '@/lib/display'
import { SEASON_LABEL, SEASON_ORDER } from '@/lib/occasion'
import { tintOf } from './OutfitCard'

const GENDER_OPTIONS: { value: Gender | null; label: string }[] = [
  { value: null, label: '不限' },
  { value: 'men', label: '男装' },
  { value: 'women', label: '女装' },
]

export function ClosetScreen({
  items,
  today,
  gender,
  onGenderChange,
  onOpen,
  onPin,
  onUpload,
}: {
  items: Item[]
  today: string
  gender?: Gender | null
  onGenderChange?: (g: Gender | null) => void
  onOpen: (item: Item) => void
  /** 快捷「以这件为核心去今日页搭一套」 */
  onPin?: (item: Item) => void
  onUpload: () => void
}) {
  const [cat, setCat] = useState<Item['category'] | 'all'>('all')
  const [seasonFilter, setSeasonFilter] = useState<Season | 'all'>('all')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'never' | 'sleeping' | 'stored'>('all')
  const [filterOpen, setFilterOpen] = useState(false)

  const byGenderAndSeason = useMemo(
    () =>
      items.filter((i) => {
        if (gender && i.gender !== gender && i.gender !== 'unisex') return false
        if (seasonFilter !== 'all' && i.season.length > 0 && !i.season.includes(seasonFilter)) {
          return false
        }
        return true
      }),
    [items, gender, seasonFilter],
  )

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of byGenderAndSeason) m.set(i.category, (m.get(i.category) ?? 0) + 1)
    return m
  }, [byGenderAndSeason])

  const statusCounts = useMemo(() => {
    let never = 0
    let sleeping = 0
    let stored = 0
    for (const i of byGenderAndSeason) {
      if (i.times_worn === 0) never++
      const s = sleepingDays(i, today)
      if (s !== null && s >= 30 && i.times_worn > 0) sleeping++
      if (i.status === 'stored') stored++
    }
    return { never, sleeping, stored }
  }, [byGenderAndSeason, today])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return byGenderAndSeason.filter((i) => {
      if (cat !== 'all' && i.category !== cat) return false
      if (statusFilter === 'never' && i.times_worn !== 0) return false
      if (statusFilter === 'sleeping') {
        const s = sleepingDays(i, today)
        if (!(s !== null && s >= 30 && i.times_worn > 0)) return false
      }
      if (statusFilter === 'stored' && i.status !== 'stored') return false
      if (q) {
        const hay = [
          i.name,
          i.subcategory,
          i.color_name,
          i.material,
          CATEGORY_LABEL[i.category],
          ...i.style_tags,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [byGenderAndSeason, cat, statusFilter, query, today])

  const activeFilterCount =
    (gender ? 1 : 0) + (seasonFilter !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0)
  const filtering = activeFilterCount > 0 || cat !== 'all' || query.trim().length > 0

  return (
    <div>
      {/* 搜索 + 筛选抽屉开关（同一行，省出空间给衣物网格） */}
      <div className="flex items-center gap-2 mb-2.5">
        <div className="relative flex-1">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜名称、颜色、材质、风格…"
            className="w-full rounded-xl bg-card border border-line pl-3.5 pr-8 py-2 text-[13px] text-ink placeholder:text-ink3 focus:outline-none focus:border-accent transition"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="清空搜索"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink3 text-xs px-1"
            >
              ✕
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          className={`shrink-0 rounded-xl border px-3 py-2 text-[12.5px] font-medium transition active:scale-95 flex items-center gap-1 ${
            filterOpen || activeFilterCount > 0
              ? 'bg-accentSoft text-accent border-accent/40'
              : 'bg-card text-ink2 border-line'
          }`}
        >
          <span>筛选</span>
          {activeFilterCount > 0 && (
            <span className="w-4 h-4 rounded-full bg-accent text-white text-[10px] grid place-items-center">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* 展开的精细筛选抽屉（性别 + 季节 + 状态） */}
      {filterOpen && (
        <div className="rounded-2xl bg-card border border-line p-3 mb-2.5 space-y-2.5">
          {onGenderChange && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-ink3 w-8 shrink-0">性别</span>
              <div className="flex gap-1.5 flex-wrap">
                {GENDER_OPTIONS.map((opt) => {
                  const active = (gender ?? null) === opt.value
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onGenderChange(opt.value)}
                      className={`rounded-pill px-2.5 py-0.5 text-[11.5px] border transition ${
                        active
                          ? 'bg-accent text-white border-accent'
                          : 'bg-[#faf9f7] text-ink2 border-line'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-ink3 w-8 shrink-0">季节</span>
            <div className="flex gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setSeasonFilter('all')}
                className={`rounded-pill px-2.5 py-0.5 text-[11.5px] border transition ${
                  seasonFilter === 'all'
                    ? 'bg-accent text-white border-accent'
                    : 'bg-[#faf9f7] text-ink2 border-line'
                }`}
              >
                不限
              </button>
              {SEASON_ORDER.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSeasonFilter(s)}
                  className={`rounded-pill px-2.5 py-0.5 text-[11.5px] border transition ${
                    seasonFilter === s
                      ? 'bg-accent text-white border-accent'
                      : 'bg-[#faf9f7] text-ink2 border-line'
                  }`}
                >
                  {SEASON_LABEL[s]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-ink3 w-8 shrink-0">状态</span>
            <div className="flex gap-1.5 flex-wrap">
              {(
                [
                  ['all', '全部'],
                  ['never', `未穿过 ${statusCounts.never}`],
                  ['sleeping', `沉睡 ${statusCounts.sleeping}`],
                  ['stored', `已收纳 ${statusCounts.stored}`],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`rounded-pill px-2.5 py-0.5 text-[11.5px] border transition ${
                    statusFilter === k
                      ? 'bg-ink text-white border-ink'
                      : 'bg-[#faf9f7] text-ink2 border-line'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 类目横向胶囊 */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2.5">
        <Chip active={cat === 'all'} onClick={() => setCat('all')}>
          全部 {byGenderAndSeason.length}
        </Chip>
        {CATEGORY_ORDER.map((c) => {
          const n = counts.get(c) ?? 0
          if (n === 0) return null
          return (
            <Chip key={c} active={cat === c} onClick={() => setCat(c)}>
              {CATEGORY_LABEL[c]} {n}
            </Chip>
          )
        })}
      </div>

      {filtering && (
        <div className="flex items-center justify-between text-[11.5px] text-ink3 mb-2">
          <span>筛出 {shown.length} 件</span>
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setCat('all')
              setSeasonFilter('all')
              setStatusFilter('all')
            }}
            className="text-accent underline underline-offset-2"
          >
            重置筛选
          </button>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="rounded-2xl bg-card border border-line p-8 text-center">
          <div className="text-2xl mb-2">🧺</div>
          <p className="text-sm text-ink2 mb-4">
            {filtering ? '没有符合条件的单品' : '这里还是空的'}
          </p>
          {filtering ? (
            <button
              onClick={() => {
                setQuery('')
                setCat('all')
                setSeasonFilter('all')
                setStatusFilter('all')
              }}
              className="rounded-xl bg-[#f2f0ec] text-ink2 px-5 py-2.5 text-sm font-semibold active:scale-[.98] transition"
            >
              清空筛选
            </button>
          ) : (
            <button
              onClick={onUpload}
              className="rounded-xl bg-ink text-white px-5 py-2.5 text-sm font-semibold active:scale-[.98] transition"
            >
              去录第一件
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {shown.map((it) => {
            const sleep = sleepingDays(it, today)
            const badge = wearLabel(it)
            const isStored = it.status === 'stored'
            return (
              <div
                key={it.id}
                className={`rounded-2xl bg-card border border-line overflow-hidden shadow-[0_2px_8px_rgba(28,26,23,.03)] ${
                  isStored ? 'opacity-65' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpen(it)}
                  className="w-full text-left active:scale-[.97] transition block"
                >
                  <div
                    className="aspect-[1/1.08] grid place-items-center relative"
                    style={{ background: tintOf(it.color_hex) }}
                  >
                    {it.image_url ? (
                      <Image
                        src={it.image_url}
                        alt={it.name ?? '单品'}
                        fill
                        sizes="120px"
                        className={`object-cover ${isStored ? 'grayscale-[40%]' : ''}`}
                      />
                    ) : (
                      <span
                        className="w-9 h-9 rounded-[9px] shadow-[inset_0_-8px_16px_rgba(0,0,0,.16),0_2px_5px_rgba(0,0,0,.1)]"
                        style={{ background: it.color_hex }}
                      />
                    )}
                    {isStored ? (
                      <span className="absolute top-1.5 right-1.5 text-[9px] px-1.5 py-0.5 rounded-full font-semibold bg-ink/75 text-white backdrop-blur">
                        已收纳
                      </span>
                    ) : (
                      badge && (
                        <span
                          className={`absolute top-1.5 right-1.5 text-[9px] px-1.5 py-0.5 rounded-full font-semibold text-white backdrop-blur ${
                            it.times_worn === 0 ? 'bg-warn/90' : 'bg-ink/70'
                          }`}
                        >
                          {badge}
                        </span>
                      )
                    )}
                    {!isStored && sleep !== null && sleep >= 30 && it.times_worn > 0 && (
                      <span className="absolute top-1.5 left-1.5 text-[9px] px-1.5 py-0.5 rounded-full bg-ink/50 text-white">
                        {sleep} 天
                      </span>
                    )}
                  </div>
                  <div className="px-2 pt-1.5 pb-1">
                    <div className="text-[11px] font-semibold leading-tight truncate">
                      {it.name ?? it.subcategory ?? '未命名'}
                    </div>
                    <div className="text-[9.5px] text-ink3 mt-0.5 truncate">{itemMeta(it)}</div>
                  </div>
                </button>
                {onPin && !isStored && (
                  <button
                    type="button"
                    onClick={() => onPin(it)}
                    className="w-full border-t border-line/60 py-1 text-[10px] font-medium text-accent hover:bg-accentSoft/40 transition"
                  >
                    以它搭一套
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-pill px-3 py-1.5 text-[12.5px] border transition active:scale-95 ${
        active ? 'bg-ink text-white border-ink font-medium' : 'bg-card text-ink2 border-line'
      }`}
    >
      {children}
    </button>
  )
}
