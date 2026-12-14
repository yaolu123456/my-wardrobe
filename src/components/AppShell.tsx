'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Item } from '@/lib/types'
import { useAuth } from './AuthGate'
import { useWardrobe } from '@/lib/useWardrobe'
import { TodayScreen } from './TodayScreen'
import { ClosetScreen } from './ClosetScreen'
import { AddScreen } from './AddScreen'
import { LogScreen } from './LogScreen'
import { ItemSheet } from './ItemSheet'

type Tab = 'today' | 'closet' | 'add' | 'log'

const TITLES: Record<Tab, string> = {
  today: '今日穿搭',
  closet: '我的衣柜',
  add: '拍衣入库',
  log: '穿着记录',
}

export function AppShell() {
  const { demo, loading: authLoading, exitDemo } = useAuth()
  const {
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
  } = useWardrobe(demo, authLoading)

  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === 'undefined') return 'today'
    const h = window.location.hash.replace('#', '') as Tab
    return (['today', 'closet', 'add', 'log'] as Tab[]).includes(h) ? h : 'today'
  })
  const [open, setOpen] = useState<Item | null>(null)
  const [pinnedItemId, setPinnedItemId] = useState<string | null>(null)
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    mainRef.current?.scrollTo(0, 0)
    if (typeof window !== 'undefined') window.scrollTo(0, 0)
  }, [tab])

  const neverWornCount = useMemo(
    () => items.filter((i) => i.times_worn === 0).length,
    [items],
  )
  const itemColors = useMemo(
    () => Object.fromEntries(items.map((i) => [i.id, i.color_hex])),
    [items],
  )
  const itemsById = useMemo(
    () => Object.fromEntries(items.map((i) => [i.id, i])),
    [items],
  )
  const pinnedItem = pinnedItemId ? itemsById[pinnedItemId] ?? null : null

  if (booting || authLoading) {
    return (
      <div className="min-h-dvh grid place-items-center text-sm text-ink3">加载中…</div>
    )
  }

  return (
    <div className="min-h-dvh flex flex-col max-w-[440px] mx-auto bg-bg">
      <header className="px-5 pt-4 pb-2.5 shrink-0">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight leading-none">
              {tab === 'today' && items.length === 0 ? '先录几件衣服' : TITLES[tab]}
            </h1>
            <div className="text-[11.5px] text-ink3 mt-1">
              {tab === 'today' && `${fmtCnDate(today)} · ${items.length} 件在衣柜里`}
              {tab === 'closet' && `${items.length} 件 · ${neverWornCount} 件从未穿过`}
              {tab === 'add' && '拍照 → 自动打标 → 确认入库'}
              {tab === 'log' && `近 90 天 ${new Set(logs.map((l) => l.worn_date)).size} 天有记录`}
            </div>
          </div>

          <div className="flex items-center gap-2 mb-0.5">
            {demo ? (
              <button
                onClick={exitDemo}
                className="rounded-pill border border-line bg-card px-2.5 py-1 text-[11px] text-ink2 active:scale-95 transition"
              >
                退出示例
              </button>
            ) : (
              <button
                onClick={signOutUser}
                className="rounded-pill border border-line bg-card px-2.5 py-1 text-[11px] text-ink2 active:scale-95 transition"
              >
                退出登录
              </button>
            )}
          </div>
        </div>
      </header>

      {error && (
        <div className="mx-4 mb-2 rounded-xl bg-[#fdf3e7] border border-[#f2dfc4] text-[#9b6523] text-xs px-3 py-2">
          {error}
        </div>
      )}

      {!demo && pendingOps > 0 && (
        <button
          onClick={retrySync}
          className="mx-4 mb-2 rounded-xl bg-accentSoft text-accent text-xs px-3 py-1.5 text-left flex items-center justify-between"
        >
          <span>有 {pendingOps} 条离线改动待同步</span>
          <span className="underline underline-offset-2 font-medium">重试</span>
        </button>
      )}

      <main ref={mainRef} className="flex-1 overflow-y-auto px-4 pb-24 no-scrollbar">
        {tab === 'today' && (
          <TodayScreen
            items={items}
            recent={recent}
            gender={gender}
            onGenderChange={setGender}
            pinnedItem={pinnedItem}
            onClearPin={() => setPinnedItemId(null)}
            onInspectItem={setOpen}
            onGoAdd={() => setTab('add')}
            onLogWear={recordOutfitWear}
            onDislike={(o) => toggleFeedback(o.items, 'dislike')}
            onLike={(o) => toggleFeedback(o.items, 'like')}
          />
        )}
        {tab === 'closet' && (
          <ClosetScreen
            items={items}
            today={today}
            gender={gender}
            onGenderChange={setGender}
            onOpen={setOpen}
            onPin={(it) => {
              setPinnedItemId(it.id)
              setTab('today')
            }}
            onUpload={() => setTab('add')}
          />
        )}
        {tab === 'add' && (
          <AddScreen
            demo={demo}
            onCreate={createNewItem}
            onDone={() => setTab('closet')}
          />
        )}
        {tab === 'log' && (
          <LogScreen
            logs={logs}
            items={items}
            totalItems={items.length}
            neverWornCount={neverWornCount}
            itemColors={itemColors}
            itemsById={itemsById}
            onOpenItem={setOpen}
            onGoCloset={() => setTab('closet')}
            onRate={rateLog}
          />
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 max-w-[440px] mx-auto bg-white/92 backdrop-blur-xl border-t border-line pb-safe z-30">
        <div className="flex px-3 pt-1.5 pb-1.5 gap-1">
          {(
            [
              ['today', '✦', '今日'],
              ['closet', '▦', '衣柜'],
              ['add', '＋', '入库'],
              ['log', '◷', '记录'],
            ] as const
          ).map(([k, icon, label]) => {
            const active = tab === k
            return (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`flex-1 flex flex-col items-center gap-0.5 py-1.5 rounded-xl text-[10.5px] font-semibold transition active:scale-95 ${
                  active ? 'bg-accentSoft/65 text-accent' : 'text-ink3'
                }`}
              >
                <span className="text-[18px] leading-none">{icon}</span>
                {label}
              </button>
            )
          })}
        </div>
      </nav>

      <ItemSheet
        item={open}
        onClose={() => setOpen(null)}
        onWear={async (it) => {
          setOpen(null)
          await recordOutfitWear(
            { title: `${it.name ?? '单品'} 单穿`, items: [it] },
            null,
            null,
          )
        }}
        onPin={(it) => {
          setPinnedItemId(it.id)
          setOpen(null)
          setTab('today')
        }}
        onStore={async (it) => {
          setOpen(null)
          await toggleStoreItem(it)
        }}
        onDelete={async (it) => {
          if (pinnedItemId === it.id) setPinnedItemId(null)
          setOpen(null)
          await removeItem(it)
        }}
        onUpdate={async (it, patch) => {
          const optimistic = { ...it, ...patch } as Item
          setOpen((cur) => (cur && cur.id === it.id ? optimistic : cur))
          const saved = await patchItem(it, patch)
          setOpen((cur) => (cur && cur.id === it.id ? saved : cur))
        }}
      />
    </div>
  )
}

function fmtCnDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`)
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  return `${d.getMonth() + 1}月${d.getDate()}日 ${wd}`
}
