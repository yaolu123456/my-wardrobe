'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import type { Gender, Item, Occasion, RecommendContext, Season } from '@/lib/types'
import {
  currentSeason,
  guessOccasion,
  OCCASION_LABEL,
  SEASON_LABEL,
  SEASON_ORDER,
  seasonFromTemp,
} from '@/lib/occasion'
import { isAccessory } from '@/lib/display'
import { weatherLabel } from '@/lib/weather'
import type { Weather } from '@/lib/weather'
import { getWeather } from '@/lib/weatherClient'
import { localDateStr } from '@/lib/date'
import {
  outfitCoreKey,
  outfitKey,
  outfitWarmth,
  scoreOutfit,
  totalScore,
  type RecentWear,
} from '@/lib/recommend'
import { recommendOutfits } from '@/lib/recommendClient'
import { autoTitle } from '@/lib/llm'
import { buildReason } from '@/lib/reason'
import { tintOf, type RecommendedOutfit } from './OutfitCard'
import {
  dressedSlotsToItems,
  emptyDressedSlots,
  itemsToDressedSlots,
  LookbookCanvas,
  type DressedSlots,
  type TraySlot,
} from './LookbookCanvas'

const OCCASIONS: Occasion[] = ['work', 'casual', 'date', 'sport', 'formal']

const GENDER_OPTIONS: { value: Gender | null; label: string }[] = [
  { value: null, label: '不限' },
  { value: 'men', label: '男装' },
  { value: 'women', label: '女装' },
]

const TRAY_TABS: { key: TraySlot; label: string }[] = [
  { key: 'upper', label: '上装' },
  { key: 'lower', label: '下装' },
  { key: 'dress', label: '连衣裙' },
  { key: 'outer', label: '外套' },
  { key: 'shoes', label: '鞋' },
  { key: 'acc', label: '配饰' },
]

interface Props {
  items: Item[]
  recent: RecentWear
  gender?: Gender | null
  onGenderChange?: (g: Gender | null) => void
  pinnedItem?: Item | null
  onClearPin?: () => void
  onInspectItem?: (item: Item) => void
  onGoAdd?: () => void
  onLogWear: (outfit: RecommendedOutfit, occasion: Occasion, temp: number) => Promise<void>
  onDislike: (outfit: RecommendedOutfit) => void
  onLike: (outfit: RecommendedOutfit) => void
}

export function TodayScreen({
  items,
  recent,
  gender = null,
  onGenderChange,
  pinnedItem = null,
  onClearPin,
  onInspectItem,
  onGoAdd,
  onLogWear,
  onDislike,
  onLike,
}: Props) {
  const now = useMemo(() => new Date(), [])
  const today = useMemo(() => localDateStr(now), [now])

  // ---- 环境情景（天气 + 季节 + 场合） ----
  const [weather, setWeather] = useState<Weather | null>(null)
  const [locating, setLocating] = useState(false)
  const [envOpen, setEnvOpen] = useState(false)
  const [tempOverride, setTempOverride] = useState<number | null>(null)
  const [rainOverride, setRainOverride] = useState<boolean | null>(null)
  const [season, setSeason] = useState<Season>(() => currentSeason(now))
  const [seasonTouched, setSeasonTouched] = useState(false)
  const [occasion, setOccasion] = useState<Occasion>(() => guessOccasion({ date: now }))

  // ---- 推荐结果与「换一批」 ----
  const [outfits, setOutfits] = useState<RecommendedOutfit[]>([])
  const [activeIdx, setActiveIdx] = useState(0)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)
  const [swapDepth, setSwapDepth] = useState(0)
  const [seenKeys, setSeenKeys] = useState<Set<string>>(() => new Set())
  const [seenCores, setSeenCores] = useState<Set<string>>(() => new Set())
  const [exhausted, setExhausted] = useState(false)

  // ---- Lookbook 实时试搭槽位 ----
  const [customSlots, setCustomSlots] = useState<DressedSlots | null>(null)
  const [activeTraySlot, setActiveTraySlot] = useState<TraySlot>('upper')
  const [wornKeysToday, setWornKeysToday] = useState<Set<string>>(() => new Set())

  const effectiveFeelsLike = tempOverride ?? weather?.feelsLike ?? 18
  const effectiveRainChance =
    rainOverride !== null ? (rainOverride ? 0.8 : 0) : weather?.rainChance ?? 0
  const hasWeatherOverride = tempOverride !== null || rainOverride !== null
  const rainy = effectiveRainChance > 0.4

  const resetSwapState = useCallback(() => {
    setSeenKeys(new Set())
    setSeenCores(new Set())
    setSwapDepth(0)
    setExhausted(false)
  }, [])

  // ---- 拉天气 ----
  useEffect(() => {
    let alive = true
    getWeather().then((w) => {
      if (alive) setWeather(w)
    })
    return () => {
      alive = false
    }
  }, [])

  const ctx = useMemo<RecommendContext>(
    () => ({
      occasion,
      feelsLike: effectiveFeelsLike,
      rainChance: effectiveRainChance,
      season,
      today,
      ...(gender ? { gender } : {}),
      ...(pinnedItem ? { pinItemId: pinnedItem.id } : {}),
    }),
    [occasion, effectiveFeelsLike, effectiveRainChance, season, today, gender, pinnedItem],
  )

  const fetchRecommend = useCallback(
    async (excludeKeys?: string[], excludeCoreKeys?: string[]) => {
      setLoading(true)
      setNotice(null)
      try {
        const j = await recommendOutfits({
          items,
          recent: serializeRecent(recent),
          context: ctx,
          exclude: excludeKeys,
          excludeCores: excludeCoreKeys,
        })
        if (j.cold) {
          setNotice(j.message ?? '衣橱件数还不够，先自由混搭试试')
          setOutfits([])
        } else if (j.outfits?.length) {
          setOutfits(j.outfits)
          setActiveIdx(0)
          setCustomSlots(null)
          setExhausted(Boolean(j.exhausted))
        } else {
          setNotice(j.message ?? '当前条件下没凑出整套，可在下方自由微调或调整环境')
          setOutfits([])
        }
      } catch {
        setNotice('推荐服务暂时不可用，可在下方自由挑衣搭配')
        setOutfits([])
      } finally {
        setLoading(false)
      }
    },
    [items, recent, ctx],
  )

  const prevGender = useRef(gender)
  useEffect(() => {
    if (prevGender.current === gender) return
    prevGender.current = gender
    resetSwapState()
    setCustomSlots(null)
  }, [gender, resetSwapState])

  const prevPin = useRef(pinnedItem?.id ?? null)
  useEffect(() => {
    const nextId = pinnedItem?.id ?? null
    if (prevPin.current === nextId) return
    prevPin.current = nextId
    resetSwapState()
    setCustomSlots(null)
  }, [pinnedItem?.id, resetSwapState])

  useEffect(() => {
    if (!weather) return
    fetchRecommend()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weather, effectiveFeelsLike, effectiveRainChance, occasion, season, gender, pinnedItem?.id])

  // 当衣柜单品被编辑/删除时，同步自定义槽位
  useEffect(() => {
    if (!customSlots) return
    const map = new Map(items.map((i) => [i.id, i]))
    setCustomSlots((cur) => {
      if (!cur) return null
      let changed = false
      const next = { ...cur }
      ;(Object.keys(next) as (keyof DressedSlots)[]).forEach((k) => {
        const prev = next[k]
        if (!prev) return
        const latest = map.get(prev.id) ?? null
        if (latest !== prev) {
          next[k] = latest
          changed = true
        }
      })
      return changed ? next : cur
    })
  }, [items, customSlots])

  const handleLocateWeather = useCallback(async () => {
    setLocating(true)
    try {
      const w = await getWeather({ forceRefresh: true, useGeo: true })
      setWeather(w)
      setTempOverride(null)
      setRainOverride(null)
      if (!seasonTouched) setSeason(currentSeason(now))
      resetSwapState()
    } finally {
      setLocating(false)
    }
  }, [now, seasonTouched, resetSwapState])

  const adjustTemp = useCallback(
    (delta: number) => {
      const next = Math.max(-10, Math.min(40, Math.round(effectiveFeelsLike) + delta))
      setTempOverride(next)
      if (!seasonTouched) {
        setSeason((cur) => seasonFromTemp(next, cur))
      }
      resetSwapState()
    },
    [effectiveFeelsLike, seasonTouched, resetSwapState],
  )

  const swapAll = useCallback(() => {
    if (!weather) return
    const shownKeys = outfits.map((o) => outfitKey(o.items))
    const shownCores = outfits.map((o) => outfitCoreKey(o.items))
    const nextSeen = new Set([...seenKeys, ...shownKeys])
    const nextSeenCores = new Set([...seenCores, ...shownCores])

    if (swapDepth >= 6) {
      resetSwapState()
      fetchRecommend()
      return
    }

    setSeenKeys(nextSeen)
    setSeenCores(nextSeenCores)
    setSwapDepth((d) => d + 1)
    fetchRecommend(Array.from(nextSeen), Array.from(nextSeenCores))
  }, [outfits, weather, swapDepth, seenKeys, seenCores, resetSwapState, fetchRecommend])

  // ---- 当前展示在画板上的套装（推荐方案 OR 用户微调） ----
  const selectedRec = outfits[activeIdx] ?? outfits[0] ?? null
  const isCustom = customSlots !== null

  const activeSlots = useMemo<DressedSlots>(() => {
    if (customSlots) return customSlots
    if (selectedRec) return itemsToDressedSlots(selectedRec.items)
    // 冷启动或无推荐时，自动预填衣柜里第一套可穿单品方便上手
    const active = items.filter(
      (i) => i.status === 'active' && (!gender || i.gender === gender || i.gender === 'unisex'),
    )
    const fallback: Item[] = []
    const u = active.find((i) => i.category === 'upper')
    const l = active.find((i) => i.category === 'lower')
    const d = active.find((i) => i.category === 'dress')
    const s = active.find((i) => i.category === 'shoes')
    if (u && l) fallback.push(u, l)
    else if (d) fallback.push(d)
    else if (u) fallback.push(u)
    if (s) fallback.push(s)
    return itemsToDressedSlots(fallback)
  }, [customSlots, selectedRec, items, gender])

  const activeItems = useMemo(() => dressedSlotsToItems(activeSlots), [activeSlots])
  const hasCoreOutfit = Boolean(activeSlots.dress || (activeSlots.upper && activeSlots.lower))

  const activeOutfit = useMemo<RecommendedOutfit | null>(() => {
    if (activeItems.length === 0) return null
    if (!isCustom && selectedRec) return selectedRec
    if (!hasCoreOutfit) return null
    const breakdown = scoreOutfit(activeItems, ctx, recent)
    const score = totalScore(breakdown)
    return {
      title: autoTitle(activeItems, ctx, 0),
      reason: buildReason(activeItems, ctx, breakdown),
      items: activeItems,
      score,
    }
  }, [activeItems, isCustom, selectedRec, hasCoreOutfit, ctx, recent])

  const liveStats = useMemo(() => {
    if (!hasCoreOutfit) return null
    const b = scoreOutfit(activeItems, ctx, recent)
    return {
      score: !isCustom && selectedRec?.score !== undefined ? selectedRec.score : totalScore(b),
      color: b.color,
      warmth: outfitWarmth(activeItems),
    }
  }, [hasCoreOutfit, activeItems, ctx, recent, isCustom, selectedRec])

  const activeKey = activeItems.length > 0 ? outfitKey(activeItems) : ''
  const liked = Boolean(activeKey && recent.likedOutfitKeys?.has(activeKey))
  const disliked = Boolean(activeKey && recent.dislikedOutfitKeys?.has(activeKey))
  const wornNow = Boolean(activeKey && wornKeysToday.has(activeKey))

  // ---- 选衣托盘过滤与排序 ----
  const trayItems = useMemo(() => {
    const pool = items.filter((it) => {
      if (it.status !== 'active') return false
      if (gender && it.gender !== gender && it.gender !== 'unisex') return false
      if (activeTraySlot === 'acc') return isAccessory(it.category)
      return it.category === activeTraySlot
    })
    return pool.slice().sort((a, b) => {
      const aFit = a.season.length === 0 || a.season.includes(season) ? 0 : 1
      const bFit = b.season.length === 0 || b.season.includes(season) ? 0 : 1
      return aFit - bFit
    })
  }, [items, gender, activeTraySlot, season])

  const toggleTrayItem = (it: Item) => {
    const base = customSlots ?? activeSlots
    const next = { ...base }
    const slotKey = it.category as keyof DressedSlots
    if (base[slotKey]?.id === it.id) {
      next[slotKey] = null
    } else if (it.category === 'dress') {
      next.upper = null
      next.lower = null
      next.dress = it
    } else if (it.category === 'upper' || it.category === 'lower') {
      next.dress = null
      next[it.category] = it
    } else {
      next[slotKey] = it
    }
    setCustomSlots(next)
  }

  const handleRemoveSlot = (cat: Item['category']) => {
    const base = customSlots ?? activeSlots
    setCustomSlots({ ...base, [cat]: null })
  }

  const isTraySlotFilled = (slot: TraySlot): boolean => {
    if (slot === 'acc') {
      return Boolean(
        activeSlots.bag ||
          activeSlots.hat ||
          activeSlots.scarf ||
          activeSlots.jewelry ||
          activeSlots.accessory,
      )
    }
    return Boolean(activeSlots[slot])
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl bg-card border border-line p-8 text-center mt-2">
        <div className="text-3xl mb-2">🧺</div>
        <p className="text-sm font-medium text-ink mb-1">衣柜还是空的</p>
        <p className="text-xs text-ink3 mb-4 leading-relaxed">
          拍几件衣服入库后，每天早上一键看搭配并自由微调
        </p>
        {onGoAdd && (
          <button
            onClick={onGoAdd}
            className="rounded-xl bg-ink text-white px-5 py-2.5 text-sm font-semibold active:scale-[.98] transition"
          >
            去录第一件
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="pb-2 space-y-2.5">
      {/* 1. 紧凑环境条（天气 + 季节 + 性别 + 调温折叠面板） */}
      <section className="rounded-2xl bg-gradient-to-br from-accent to-[#396b5d] text-[#eef5f2] px-3.5 py-2.5 shadow-[0_6px_18px_rgba(47,93,80,.18)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xl leading-none">
              {rainy ? '🌧' : (weather?.code ?? 0) === 0 ? '☀️' : '☁️'}
            </span>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[22px] font-bold leading-none tracking-tight tabular-nums">
                  {weather ? Math.round(effectiveFeelsLike) : '--'}°
                </span>
                <span className="text-[11px] opacity-85 truncate">
                  {weather
                    ? `${weather.city} · ${weatherLabel(weather.code)}`
                    : '取天气中…'}
                </span>
              </div>
              <div className="text-[10.5px] opacity-75 mt-0.5 flex items-center gap-1.5">
                <span>{SEASON_LABEL[season]}季</span>
                <span>·</span>
                <span>{gender === 'men' ? '男装' : gender === 'women' ? '女装' : '不限性别'}</span>
                {hasWeatherOverride && (
                  <span className="px-1.5 py-0.2 rounded bg-white/20 text-white text-[9.5px]">
                    已调温
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleLocateWeather}
              disabled={locating}
              className="rounded-pill bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-medium active:scale-95 transition disabled:opacity-50"
            >
              {locating ? '定位中' : '定位'}
            </button>
            <button
              type="button"
              onClick={() => setEnvOpen((v) => !v)}
              className={`rounded-pill px-2.5 py-1 text-[11px] font-medium active:scale-95 transition ${
                envOpen || hasWeatherOverride || seasonTouched
                  ? 'bg-white text-accent'
                  : 'bg-white/15 hover:bg-white/25'
              }`}
            >
              {envOpen ? '收起' : '调温/季节'}
            </button>
          </div>
        </div>

        {envOpen && (
          <div className="mt-2.5 pt-2.5 border-t border-white/15 space-y-2">
            {/* 温度与雨天 */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] opacity-80">体感</span>
                <button
                  type="button"
                  onClick={() => adjustTemp(-2)}
                  className="w-6 h-6 rounded-md bg-white/15 text-xs font-bold active:scale-95 transition"
                >
                  −
                </button>
                <span className="text-xs font-semibold tabular-nums w-8 text-center">
                  {Math.round(effectiveFeelsLike)}°C
                </span>
                <button
                  type="button"
                  onClick={() => adjustTemp(2)}
                  className="w-6 h-6 rounded-md bg-white/15 text-xs font-bold active:scale-95 transition"
                >
                  +
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setRainOverride(!rainy)
                    resetSwapState()
                  }}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    rainy ? 'bg-white text-accent' : 'bg-white/15'
                  }`}
                >
                  {rainy ? '🌧 雨天防湿鞋' : '设为雨天'}
                </button>
                {(hasWeatherOverride || seasonTouched) && (
                  <button
                    type="button"
                    onClick={() => {
                      setTempOverride(null)
                      setRainOverride(null)
                      setSeason(currentSeason(now))
                      setSeasonTouched(false)
                      resetSwapState()
                    }}
                    className="text-[11px] underline underline-offset-2 opacity-90 px-1"
                  >
                    恢复默认
                  </button>
                )}
              </div>
            </div>

            {/* 季节与性别 */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                <span className="text-[11px] opacity-80 mr-0.5">季</span>
                {SEASON_ORDER.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setSeason(s)
                      setSeasonTouched(true)
                      resetSwapState()
                    }}
                    className={`w-6 h-6 rounded-full text-[11px] font-medium transition ${
                      season === s ? 'bg-white text-accent' : 'bg-white/15 text-white/90'
                    }`}
                  >
                    {SEASON_LABEL[s]}
                  </button>
                ))}
              </div>

              {onGenderChange && (
                <div className="flex items-center gap-1">
                  {GENDER_OPTIONS.map((opt) => {
                    const active = (gender ?? null) === opt.value
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => onGenderChange(opt.value)}
                        className={`rounded-pill px-2 py-0.5 text-[11px] font-medium transition ${
                          active ? 'bg-white text-accent' : 'bg-white/15 text-white/90'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 2. 场合选择胶囊 */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {OCCASIONS.map((o) => {
          const active = occasion === o
          return (
            <button
              key={o}
              type="button"
              onClick={() => {
                setOccasion(o)
                resetSwapState()
                setCustomSlots(null)
              }}
              className={`shrink-0 rounded-pill px-3 py-1 text-[12px] border transition active:scale-95 ${
                active
                  ? 'bg-ink text-white border-ink font-medium'
                  : 'bg-card text-ink2 border-line'
              }`}
            >
              {OCCASION_LABEL[o]}
            </button>
          )
        })}
      </div>

      {/* 核心锁定单品提示 */}
      {pinnedItem && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-accentSoft/80 border border-accent/25 px-3 py-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-3 h-3 rounded-full shrink-0 border border-black/10"
              style={{ background: pinnedItem.color_hex }}
            />
            <span className="text-[11.5px] text-accent font-medium truncate">
              围绕「{pinnedItem.name ?? pinnedItem.subcategory ?? '单品'}」搭配
            </span>
          </div>
          {onClearPin && (
            <button
              type="button"
              onClick={onClearPin}
              className="text-[11px] text-accent underline underline-offset-2 shrink-0"
            >
              取消
            </button>
          )}
        </div>
      )}

      {notice && !loading && (
        <div className="rounded-xl bg-[#fdf3e7] border border-[#f2dfc4] text-[#9b6523] text-[11.5px] px-3 py-2">
          {notice}
        </div>
      )}

      {/* 3. 主穿搭工作室：方案切换 + Lookbook 实装画板 + 理由 + 就穿这套 */}
      <section className="rounded-[22px] bg-card border border-line p-3 shadow-[0_8px_24px_rgba(28,26,23,.05)]">
        {/* 方案切换栏 */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1">
            {loading ? (
              <span className="text-[11.5px] text-ink3 px-1">正在算今天的三套…</span>
            ) : (
              <>
                {outfits.map((_, i) => {
                  const active = !isCustom && activeIdx === i
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setActiveIdx(i)
                        setCustomSlots(null)
                      }}
                      className={`rounded-pill px-2.5 py-1 text-[11.5px] font-medium transition active:scale-95 ${
                        active
                          ? 'bg-ink text-white'
                          : 'bg-[#f4f1eb] text-ink2 hover:text-ink'
                      }`}
                    >
                      方案 {i + 1}
                    </button>
                  )
                })}
                {isCustom && (
                  <span className="rounded-pill px-2.5 py-1 text-[11.5px] font-semibold bg-accentSoft text-accent">
                    自选微调
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isCustom && outfits.length > 0 && (
              <button
                type="button"
                onClick={() => setCustomSlots(null)}
                className="text-[11px] text-ink3 underline underline-offset-2"
              >
                还原
              </button>
            )}
            {isCustom && (
              <button
                type="button"
                onClick={() => setCustomSlots(emptyDressedSlots())}
                className="text-[11px] text-ink3 hover:text-ink2"
              >
                清空
              </button>
            )}
            <button
              type="button"
              onClick={swapAll}
              disabled={loading || !weather}
              className="rounded-pill bg-accentSoft/70 text-accent px-2.5 py-1 text-[11px] font-semibold active:scale-95 transition disabled:opacity-50"
            >
              ↻ 换一批
            </button>
          </div>
        </div>

        {/* Lookbook 实装画板 */}
        {loading ? (
          <LookbookSkeleton />
        ) : (
          <LookbookCanvas
            slots={activeSlots}
            activeSlot={activeTraySlot}
            pinnedItemId={pinnedItem?.id ?? null}
            onSelectSlot={setActiveTraySlot}
            onRemoveSlot={handleRemoveSlot}
            onInspectItem={onInspectItem}
          />
        )}

        {/* 理由、指标与操作区 */}
        {!loading && activeOutfit && liveStats ? (
          <div className="mt-2.5 pt-2.5 border-t border-line/70 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12.5px] font-semibold text-ink truncate">
                {activeOutfit.title}
              </div>
              <div className="flex items-center gap-1.5 text-[10.5px] text-ink3 shrink-0 tabular-nums">
                <span className="text-accent font-bold">契合 {Math.round(liveStats.score * 100)}</span>
                <span>·</span>
                <span>配色 {Math.round(liveStats.color * 100)}</span>
                <span>·</span>
                <span>保暖 {liveStats.warmth.toFixed(1)}/5</span>
              </div>
            </div>

            <p className="text-[11.5px] leading-relaxed text-ink2 bg-[#faf9f7] rounded-xl px-3 py-2 border-l-2 border-accentSoft">
              {activeOutfit.reason}
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  setWornKeysToday((prev) => new Set([...prev, activeKey]))
                  await onLogWear(activeOutfit, occasion, effectiveFeelsLike)
                }}
                className={`flex-1 rounded-xl py-2.5 text-[13px] font-semibold transition active:scale-[.98] ${
                  wornNow ? 'bg-accent text-white' : 'bg-ink text-white'
                }`}
              >
                {wornNow ? '✓ 已记录今日穿搭' : '就穿这套'}
              </button>
              <button
                type="button"
                onClick={() => onDislike(activeOutfit)}
                aria-label={disliked ? '取消不要这套' : '不要这套'}
                aria-pressed={disliked}
                title="不要这套"
                className={`rounded-xl w-10 py-2.5 text-[13px] leading-none transition active:scale-95 ${
                  disliked ? 'bg-[#f7e8e8] text-warn' : 'bg-[#f2f0ec] text-ink3'
                }`}
              >
                ✕
              </button>
              <button
                type="button"
                onClick={() => onLike(activeOutfit)}
                aria-label={liked ? '取消收藏' : '收藏这套'}
                aria-pressed={liked}
                title="收藏这套"
                className={`rounded-xl w-10 py-2.5 text-[14px] leading-none transition active:scale-95 ${
                  liked ? 'bg-accentSoft text-accent' : 'bg-[#f2f0ec] text-ink3'
                }`}
              >
                {liked ? '♥' : '♡'}
              </button>
            </div>
          </div>
        ) : (
          !loading && (
            <div className="mt-2.5 pt-2 text-[11px] text-ink3 text-center">
              选齐「上装 + 下装」或「连衣裙」后，可实时评分并一键记录今日穿搭
            </div>
          )
        )}

        {!loading && exhausted && outfits.length > 0 && (
          <p className="text-[11px] text-warn text-center mt-2">
            这个温度场合下的推荐已轮完一圈，可在下方自由微调或切换场合
          </p>
        )}
      </section>

      {/* 4. 实时选衣微调托盘 */}
      <section className="rounded-2xl bg-card border border-line p-2.5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex gap-1 overflow-x-auto no-scrollbar">
            {TRAY_TABS.map((t) => {
              const active = activeTraySlot === t.key
              const filled = isTraySlotFilled(t.key)
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTraySlot(t.key)}
                  className={`shrink-0 rounded-pill px-2.5 py-1 text-[11.5px] border transition active:scale-95 flex items-center gap-1 ${
                    active
                      ? 'bg-ink text-white border-ink font-medium'
                      : 'bg-[#faf9f7] text-ink2 border-line'
                  }`}
                >
                  {t.label}
                  {filled && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        active ? 'bg-[#8be0c5]' : 'bg-accent'
                      }`}
                    />
                  )}
                </button>
              )
            })}
          </div>
          <span className="text-[10.5px] text-ink3 shrink-0">点选即换</span>
        </div>

        {trayItems.length === 0 ? (
          <div className="py-4 text-center text-xs text-ink3">
            当前筛选下没有这类单品
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {trayItems.map((it) => {
              const worn = activeSlots[it.category as keyof DressedSlots]?.id === it.id
              const offSeason = it.season.length > 0 && !it.season.includes(season)
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => toggleTrayItem(it)}
                  className={`shrink-0 w-[68px] rounded-xl border overflow-hidden text-left transition active:scale-95 ${
                    worn
                      ? 'border-accent ring-2 ring-accent/25 bg-accentSoft/30'
                      : 'border-line bg-card'
                  } ${offSeason ? 'opacity-60' : ''}`}
                >
                  <div
                    className="aspect-square relative grid place-items-center"
                    style={{ background: tintOf(it.color_hex) }}
                  >
                    {it.image_url ? (
                      <Image
                        src={it.image_url}
                        alt={it.name ?? '单品'}
                        fill
                        sizes="68px"
                        className="object-cover"
                      />
                    ) : (
                      <span
                        className="w-5 h-5 rounded-full shadow-[inset_0_-5px_10px_rgba(0,0,0,.14)]"
                        style={{ background: it.color_hex }}
                      />
                    )}
                    {worn && (
                      <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-accent text-white text-[9px] grid place-items-center shadow-sm">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="px-1.5 py-1">
                    <div className="text-[10px] font-medium truncate">
                      {it.name ?? it.subcategory ?? '未命名'}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

function LookbookSkeleton() {
  return (
    <div className="rounded-2xl border border-line/80 bg-[#faf8f4] p-4 animate-pulse">
      <div className="flex flex-col items-center gap-2">
        <div className="w-[116px] h-[104px] rounded-xl bg-line/70" />
        <div className="w-[116px] h-[108px] rounded-xl bg-line/70" />
        <div className="w-[82px] h-[60px] rounded-xl bg-line/70" />
      </div>
    </div>
  )
}

export function serializeRecent(r: RecentWear) {
  return {
    wornItemDates: r.wornItemDates,
    likedItemIds: Array.from(r.likedItemIds),
    dislikedItemIds: Array.from(r.dislikedItemIds ?? []),
    dislikedOutfitKeys: Array.from(r.dislikedOutfitKeys ?? []),
    likedOutfitKeys: Array.from(r.likedOutfitKeys ?? []),
    highRatedItemIds: Array.from(r.highRatedItemIds ?? []),
    lowRatedItemIds: Array.from(r.lowRatedItemIds ?? []),
    highRatedOutfitKeys: Array.from(r.highRatedOutfitKeys ?? []),
    lowRatedOutfitKeys: Array.from(r.lowRatedOutfitKeys ?? []),
  }
}

export { OCCASION_LABEL }
