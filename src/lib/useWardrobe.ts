'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Gender, Item, Occasion, WearLog } from './types'
import type { RecentWear } from './recommend'
import { outfitKey } from './recommend'
import {
  clearOutfitFeedback,
  createItem,
  deleteItem,
  deriveRatingSignals,
  listItems,
  listWearLogs,
  loadRecentWear,
  logWear,
  rateWearLog,
  sendFeedback,
  setItemStatus,
  signOut,
  updateItem,
} from './data'
import { DEMO_ITEMS, DEMO_WEAR } from './demo'
import { localDateStr } from './date'
import {
  loadCachedItems,
  loadCachedLogs,
  pendingCount,
  pushPending,
  saveCachedItems,
  saveCachedLogs,
} from './offlineStore'
import { syncPending } from './sync'

const GENDER_KEY = 'wardrobe:gender'

const EMPTY_RECENT: RecentWear = {
  wornItemDates: {},
  likedItemIds: new Set(),
  dislikedItemIds: new Set(),
  dislikedOutfitKeys: new Set(),
  likedOutfitKeys: new Set(),
  highRatedItemIds: new Set(),
  lowRatedItemIds: new Set(),
  highRatedOutfitKeys: new Set(),
  lowRatedOutfitKeys: new Set(),
}

/**
 * 全局衣橱状态与数据动作 Hook。
 *
 * 把原来堆在 AppShell 里的拉取、缓存、离线队列、增删改查和反馈逻辑抽出来，
 * 让视图层只关心展示与交互。
 */
export function useWardrobe(demo: boolean, authLoading: boolean) {
  const [items, setItems] = useState<Item[]>([])
  const [logs, setLogs] = useState<WearLog[]>([])
  const [recent, setRecent] = useState<RecentWear>(EMPTY_RECENT)
  const [booting, setBooting] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendingOps, setPendingOps] = useState(0)

  const [gender, setGender] = useState<Gender | null>(() => {
    if (typeof window === 'undefined') return null
    const v = localStorage.getItem(GENDER_KEY)
    return v === 'men' || v === 'women' ? v : null
  })

  useEffect(() => {
    if (gender) localStorage.setItem(GENDER_KEY, gender)
    else localStorage.removeItem(GENDER_KEY)
  }, [gender])

  const today = useMemo(() => localDateStr(), [])

  // ---- 启动加载（离线缓存优先 + 云端刷新） ----
  useEffect(() => {
    let alive = true
    async function boot() {
      setBooting(true)
      setError(null)
      try {
        if (demo) {
          setItems(DEMO_ITEMS)
          setLogs(
            DEMO_WEAR.map((w, i) => ({
              ...w,
              id: `demo-log-${i}`,
              created_at: '',
            })) as WearLog[],
          )
          const wornItemDates: Record<string, string[]> = {}
          for (const w of DEMO_WEAR) {
            for (const id of w.item_ids) {
              ;(wornItemDates[id] ??= []).push(w.worn_date)
            }
          }
          if (alive) {
            setRecent({
              ...EMPTY_RECENT,
              wornItemDates,
              ...deriveRatingSignals(DEMO_WEAR),
            })
          }
        } else {
          const cachedItems = loadCachedItems()
          const cachedLogs = loadCachedLogs()
          if (cachedItems.length && alive) {
            setItems(cachedItems)
            setBooting(false)
          }
          if (cachedLogs.length && alive) setLogs(cachedLogs)

          try {
            const [its, ls, r] = await Promise.all([
              listItems(),
              listWearLogs(90),
              loadRecentWear(),
            ])
            if (!alive) return
            setItems(its)
            setLogs(ls)
            setRecent(r)
            saveCachedItems(its)
            saveCachedLogs(ls)
          } catch {
            if (alive && !cachedItems.length) {
              setError('当前离线，显示的是本地缓存。联网后会自动同步。')
            }
          }

          setPendingOps(pendingCount())
          syncPending().then((r) => {
            if (!alive) return
            setPendingOps(r.remaining)
            if (r.ok && r.pushed > 0) setError(null)
          })
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : '加载失败')
      } finally {
        if (alive) setBooting(false)
      }
    }
    if (!authLoading) boot()
    return () => {
      alive = false
    }
  }, [demo, authLoading])

  // ---- 恢复在线自动补推 ----
  useEffect(() => {
    if (demo) return
    async function flush() {
      const r = await syncPending()
      setPendingOps(r.remaining)
      if (r.ok && r.pushed > 0) {
        setError(null)
        try {
          const its = await listItems()
          setItems(its)
          saveCachedItems(its)
        } catch {
          /* 下次再同步 */
        }
      }
    }
    window.addEventListener('online', flush)
    return () => window.removeEventListener('online', flush)
  }, [demo])

  const retrySync = useCallback(async () => {
    const r = await syncPending()
    setPendingOps(r.remaining)
    if (r.ok) {
      setError(null)
      try {
        const its = await listItems()
        setItems(its)
        saveCachedItems(its)
      } catch {
        /* 忽略 */
      }
    }
  }, [])

  const recordOutfitWear = useCallback(
    async (
      outfit: { title: string; items: Item[] },
      occasion: Occasion | null,
      temp: number | null,
    ) => {
      const row: WearLog = {
        id: `local-${Date.now()}`,
        worn_date: today,
        item_ids: outfit.items.map((i) => i.id),
        outfit_title: outfit.title,
        occasion,
        temp,
        rating: null,
        note: null,
        created_at: new Date().toISOString(),
      }

      setLogs((l) => {
        const rest = l.filter(
          (x) => !(x.worn_date === today && x.outfit_title === outfit.title),
        )
        const next = [row, ...rest]
        if (!demo) saveCachedLogs(next)
        return next
      })
      setItems((its) => {
        const next = its.map((it) =>
          outfit.items.some((x) => x.id === it.id)
            ? { ...it, times_worn: it.times_worn + 1, last_worn: today }
            : it,
        )
        if (!demo) saveCachedItems(next)
        return next
      })
      setRecent((r) => {
        const m = { ...r.wornItemDates }
        for (const it of outfit.items) m[it.id] = [today, ...(m[it.id] ?? [])]
        return { ...r, wornItemDates: m }
      })

      if (!demo) {
        try {
          const saved = await logWear({
            worn_date: today,
            item_ids: row.item_ids,
            outfit_title: row.outfit_title ?? undefined,
            occasion: occasion ?? undefined,
            temp: temp ?? undefined,
          })
          setLogs((ls) => {
            const next = ls.map((x) => (x.id === row.id ? saved : x))
            saveCachedLogs(next)
            return next
          })
        } catch {
          pushPending({
            kind: 'logWear',
            localId: row.id,
            row: {
              worn_date: today,
              item_ids: row.item_ids,
              outfit_title: row.outfit_title,
              occasion,
              temp,
              rating: null,
              note: null,
            },
            at: Date.now(),
          })
          setPendingOps(pendingCount())
        }
      }
    },
    [demo, today],
  )

  const toggleFeedback = useCallback(
    (outfitItems: Item[], targetSignal: 'like' | 'dislike') => {
      const key = outfitKey(outfitItems)
      const isLike = targetSignal === 'like'
      const already = isLike
        ? recent.likedOutfitKeys?.has(key) ?? false
        : recent.dislikedOutfitKeys?.has(key) ?? false

      setRecent((r) => {
        const likes = new Set(r.likedOutfitKeys ?? [])
        const dislikes = new Set(r.dislikedOutfitKeys ?? [])
        if (isLike) {
          if (already) likes.delete(key)
          else {
            likes.add(key)
            dislikes.delete(key)
          }
        } else {
          if (already) dislikes.delete(key)
          else {
            dislikes.add(key)
            likes.delete(key)
          }
        }
        return { ...r, likedOutfitKeys: likes, dislikedOutfitKeys: dislikes }
      })

      if (!demo) {
        const opposite = isLike ? 'dislike' : 'like'
        clearOutfitFeedback(key, opposite).catch(() => {})
        if (already) {
          clearOutfitFeedback(key, targetSignal).catch(() => {})
        } else {
          sendFeedback({ outfit_key: key, signal: targetSignal }).catch(() => {
            pushPending({
              kind: 'feedback',
              outfitKey: key,
              signal: targetSignal,
              at: Date.now(),
            })
            setPendingOps(pendingCount())
          })
        }
      }
    },
    [demo, recent.likedOutfitKeys, recent.dislikedOutfitKeys],
  )

  const createNewItem = useCallback(
    async (patch: Partial<Item> & { category: Item['category'] }) => {
      const withGender = { ...patch, gender: patch.gender ?? gender ?? 'unisex' }
      const tempId = `${demo ? 'demo-new' : 'local'}-${Date.now()}`
      const optimistic: Item = {
        id: tempId,
        name: withGender.name ?? null,
        category: withGender.category,
        gender: withGender.gender,
        subcategory: withGender.subcategory ?? null,
        color_name: withGender.color_name ?? null,
        color_hex: withGender.color_hex ?? '#888888',
        secondary_colors: withGender.secondary_colors ?? [],
        pattern: withGender.pattern ?? 'solid',
        material: withGender.material ?? null,
        style_tags: withGender.style_tags ?? [],
        season: withGender.season ?? [],
        formality: withGender.formality ?? 3,
        warmth: withGender.warmth ?? 3,
        fit: withGender.fit ?? 'regular',
        image_url: withGender.image_url ?? null,
        cutout_url: null,
        brand: null,
        status: 'active',
        times_worn: 0,
        last_worn: null,
        favorite: false,
        notes: null,
        created_at: new Date().toISOString(),
      }

      setItems((its) => {
        const next = [optimistic, ...its]
        if (!demo) saveCachedItems(next)
        return next
      })

      if (demo) return

      try {
        const created = await createItem(withGender)
        setItems((its) => {
          const next = its.map((x) => (x.id === tempId ? created : x))
          saveCachedItems(next)
          return next
        })
      } catch {
        pushPending({ kind: 'createItem', tempId, patch: withGender, at: Date.now() })
        setPendingOps(pendingCount())
      }
    },
    [demo, gender],
  )

  const rateLog = useCallback(
    async (logId: string, rating: number) => {
      setLogs((ls) => {
        const next = ls.map((l) => (l.id === logId ? { ...l, rating } : l))
        if (!demo) saveCachedLogs(next)
        const rated = deriveRatingSignals(next)
        setRecent((r) => ({ ...r, ...rated }))
        return next
      })
      if (!demo) {
        try {
          await rateWearLog(logId, rating)
        } catch {
          /* 静默失败 */
        }
      }
    },
    [demo],
  )

  const toggleStoreItem = useCallback(
    async (it: Item) => {
      const nextStatus: Item['status'] = it.status === 'stored' ? 'active' : 'stored'
      setItems((its) => {
        const next = its.map((x) => (x.id === it.id ? { ...x, status: nextStatus } : x))
        if (!demo) saveCachedItems(next)
        return next
      })
      if (!demo) {
        try {
          await setItemStatus(it.id, nextStatus)
        } catch {
          pushPending({
            kind: 'updateItem',
            id: it.id,
            patch: { status: nextStatus },
            at: Date.now(),
          })
          setPendingOps(pendingCount())
        }
      }
    },
    [demo],
  )

  const removeItem = useCallback(
    async (it: Item) => {
      setItems((its) => {
        const next = its.filter((x) => x.id !== it.id)
        if (!demo) saveCachedItems(next)
        return next
      })
      if (!demo) {
        try {
          await deleteItem(it.id)
        } catch {
          pushPending({ kind: 'deleteItem', id: it.id, at: Date.now() })
          setPendingOps(pendingCount())
        }
      }
    },
    [demo],
  )

  const patchItem = useCallback(
    async (it: Item, patch: Partial<Item>): Promise<Item> => {
      const optimistic = { ...it, ...patch } as Item
      setItems((its) => {
        const next = its.map((x) => (x.id === it.id ? optimistic : x))
        if (!demo) saveCachedItems(next)
        return next
      })
      if (demo) return optimistic
      try {
        const saved = await updateItem(it.id, patch)
        setItems((its) => {
          const next = its.map((x) => (x.id === it.id ? saved : x))
          saveCachedItems(next)
          return next
        })
        return saved
      } catch {
        pushPending({ kind: 'updateItem', id: it.id, patch, at: Date.now() })
        setPendingOps(pendingCount())
        return optimistic
      }
    },
    [demo],
  )

  const signOutUser = useCallback(async () => {
    try {
      await signOut()
    } catch {
      /* 即使离线也清本地状态 */
    }
    setItems([])
    setLogs([])
    setRecent(EMPTY_RECENT)
  }, [])

  return {
    items,
    logs,
    recent,
    today,
    booting,
    error,
    pendingOps,
    gender,
    setGender,
    retrySync,
    recordOutfitWear,
    toggleFeedback,
    createNewItem,
    rateLog,
    toggleStoreItem,
    removeItem,
    patchItem,
    signOutUser,
  }
}
