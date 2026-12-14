'use client'

import Image from 'next/image'
import type { Item } from '@/lib/types'
import { CATEGORY_LABEL } from '@/lib/display'
import { tintOf } from './OutfitCard'

export interface DressedSlots {
  upper: Item | null
  lower: Item | null
  dress: Item | null
  outer: Item | null
  shoes: Item | null
  bag: Item | null
  hat: Item | null
  scarf: Item | null
  jewelry: Item | null
  accessory: Item | null
}

export type TraySlot = 'upper' | 'lower' | 'dress' | 'outer' | 'shoes' | 'acc'

export function emptyDressedSlots(): DressedSlots {
  return {
    upper: null,
    lower: null,
    dress: null,
    outer: null,
    shoes: null,
    bag: null,
    hat: null,
    scarf: null,
    jewelry: null,
    accessory: null,
  }
}

export function itemsToDressedSlots(list: Item[]): DressedSlots {
  const next = emptyDressedSlots()
  for (const it of list) {
    if (it.category === 'upper') next.upper = it
    else if (it.category === 'lower') next.lower = it
    else if (it.category === 'dress') next.dress = it
    else if (it.category === 'outer') next.outer = it
    else if (it.category === 'shoes') next.shoes = it
    else if (it.category === 'bag') next.bag = it
    else if (it.category === 'hat') next.hat = it
    else if (it.category === 'scarf') next.scarf = it
    else if (it.category === 'jewelry') next.jewelry = it
    else if (it.category === 'accessory') next.accessory = it
  }
  if (next.dress) {
    next.upper = null
    next.lower = null
  }
  return next
}

export function dressedSlotsToItems(s: DressedSlots): Item[] {
  return [
    s.upper,
    s.lower,
    s.dress,
    s.outer,
    s.shoes,
    s.bag,
    s.hat,
    s.scarf,
    s.jewelry,
    s.accessory,
  ].filter((x): x is Item => x !== null)
}

/**
 * 自适应编辑风实装 Lookbook 画板。
 *
 * - 无外套且无配饰时：单轴居中放大展示「上装 → 下装 → 鞋」，不留大片空白占位框
 * - 有外套或配饰时：自然展开双列杂志拼贴，左轴看全身比例，右轴看外搭与配饰
 * - 照片表面保持干净，品名置于卡片下方；点图切换下方选衣部位，点品名查看详情
 */
export function LookbookCanvas({
  slots,
  activeSlot,
  pinnedItemId,
  onSelectSlot,
  onRemoveSlot,
  onInspectItem,
}: {
  slots: DressedSlots
  activeSlot?: TraySlot
  pinnedItemId?: string | null
  onSelectSlot?: (slot: TraySlot) => void
  onRemoveSlot?: (cat: Item['category']) => void
  onInspectItem?: (item: Item) => void
}) {
  const lowerKind = classifyLower(slots.lower)
  const accessories = [
    slots.hat,
    slots.scarf,
    slots.bag,
    slots.jewelry,
    slots.accessory,
  ].filter((x): x is Item => x !== null)

  const hasSideColumn = Boolean(slots.outer) || accessories.length > 0
  const allItems = dressedSlotsToItems(slots)

  if (allItems.length === 0) {
    return (
      <div className="rounded-2xl bg-[#faf8f4] border border-dashed border-line py-10 px-4 text-center">
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-accentSoft text-accent text-base mb-2">
          ✦
        </div>
        <p className="text-xs font-medium text-ink2">从下方选衣托盘点选单品</p>
        <p className="text-[11px] text-ink3 mt-1">或点击右上角「换一批」获取今日推荐方案</p>
      </div>
    )
  }

  return (
    <div
      className="rounded-2xl border border-line/80 px-3 pt-3 pb-2.5 select-none"
      style={{
        backgroundColor: '#faf8f4',
        backgroundImage: 'radial-gradient(#dcd6cb 0.7px, transparent 0.7px)',
        backgroundSize: '14px 14px',
      }}
    >
      <div
        className={`flex items-center justify-center ${
          hasSideColumn ? 'gap-3.5' : 'gap-0'
        }`}
      >
        {/* 主穿着轴（上装/裙 → 下装 → 鞋） */}
        <div className="flex flex-col items-center gap-1.5">
          {slots.dress ? (
            <LookbookTile
              item={slots.dress}
              label="连衣裙"
              sizeClass={hasSideColumn ? 'w-[116px] h-[156px]' : 'w-[134px] h-[176px]'}
              selected={activeSlot === 'dress'}
              pinned={pinnedItemId === slots.dress.id}
              onSelect={onSelectSlot ? () => onSelectSlot('dress') : undefined}
              onRemove={onRemoveSlot ? () => onRemoveSlot('dress') : undefined}
              onInspect={onInspectItem ? () => onInspectItem(slots.dress!) : undefined}
            />
          ) : (
            <>
              {slots.upper ? (
                <LookbookTile
                  item={slots.upper}
                  label={slots.outer ? '内搭' : '上装'}
                  sizeClass={hasSideColumn ? 'w-[104px] h-[94px]' : 'w-[122px] h-[108px]'}
                  selected={activeSlot === 'upper'}
                  pinned={pinnedItemId === slots.upper.id}
                  onSelect={onSelectSlot ? () => onSelectSlot('upper') : undefined}
                  onRemove={onRemoveSlot ? () => onRemoveSlot('upper') : undefined}
                  onInspect={onInspectItem ? () => onInspectItem(slots.upper!) : undefined}
                />
              ) : (
                <MiniPlaceholder
                  label="+ 选上装"
                  sizeClass={hasSideColumn ? 'w-[104px] h-[88px]' : 'w-[122px] h-[98px]'}
                  selected={activeSlot === 'upper'}
                  onClick={onSelectSlot ? () => onSelectSlot('upper') : undefined}
                />
              )}

              {slots.lower ? (
                <LookbookTile
                  item={slots.lower}
                  label={
                    lowerKind === 'skirt'
                      ? '半裙'
                      : lowerKind === 'shorts'
                        ? '短裤'
                        : '下装'
                  }
                  sizeClass={
                    hasSideColumn
                      ? lowerKind === 'shorts'
                        ? 'w-[104px] h-[78px]'
                        : lowerKind === 'skirt'
                          ? 'w-[104px] h-[90px]'
                          : 'w-[104px] h-[100px]'
                      : lowerKind === 'shorts'
                        ? 'w-[122px] h-[86px]'
                        : lowerKind === 'skirt'
                          ? 'w-[122px] h-[100px]'
                          : 'w-[122px] h-[112px]'
                  }
                  selected={activeSlot === 'lower'}
                  pinned={pinnedItemId === slots.lower.id}
                  onSelect={onSelectSlot ? () => onSelectSlot('lower') : undefined}
                  onRemove={onRemoveSlot ? () => onRemoveSlot('lower') : undefined}
                  onInspect={onInspectItem ? () => onInspectItem(slots.lower!) : undefined}
                />
              ) : (
                <MiniPlaceholder
                  label="+ 选下装"
                  sizeClass={hasSideColumn ? 'w-[104px] h-[92px]' : 'w-[122px] h-[104px]'}
                  selected={activeSlot === 'lower'}
                  onClick={onSelectSlot ? () => onSelectSlot('lower') : undefined}
                />
              )}
            </>
          )}

          {slots.shoes ? (
            <LookbookTile
              item={slots.shoes}
              label="鞋履"
              sizeClass={hasSideColumn ? 'w-[76px] h-[60px]' : 'w-[86px] h-[68px]'}
              selected={activeSlot === 'shoes'}
              pinned={pinnedItemId === slots.shoes.id}
              onSelect={onSelectSlot ? () => onSelectSlot('shoes') : undefined}
              onRemove={onRemoveSlot ? () => onRemoveSlot('shoes') : undefined}
              onInspect={onInspectItem ? () => onInspectItem(slots.shoes!) : undefined}
            />
          ) : (
            <MiniPlaceholder
              label="+ 选鞋"
              sizeClass="w-[78px] h-[48px]"
              selected={activeSlot === 'shoes'}
              onClick={onSelectSlot ? () => onSelectSlot('shoes') : undefined}
            />
          )}
        </div>

        {/* 右侧：外搭与配饰列（仅在有外套或配饰时展开） */}
        {hasSideColumn && (
          <div className="flex flex-col items-start gap-2 w-[108px]">
            {slots.outer ? (
              <LookbookTile
                item={slots.outer}
                label="外套"
                sizeClass="w-[104px] h-[108px]"
                selected={activeSlot === 'outer'}
                pinned={pinnedItemId === slots.outer.id}
                onSelect={onSelectSlot ? () => onSelectSlot('outer') : undefined}
                onRemove={onRemoveSlot ? () => onRemoveSlot('outer') : undefined}
                onInspect={onInspectItem ? () => onInspectItem(slots.outer!) : undefined}
              />
            ) : (
              <MiniPlaceholder
                label="+ 加外套"
                sizeClass="w-[104px] h-[72px]"
                selected={activeSlot === 'outer'}
                onClick={onSelectSlot ? () => onSelectSlot('outer') : undefined}
              />
            )}

            {accessories.length > 0 && (
              <div className="flex flex-wrap gap-1.5 w-full">
                {accessories.slice(0, 4).map((it) => (
                  <LookbookTile
                    key={it.id}
                    item={it}
                    label={CATEGORY_LABEL[it.category]}
                    sizeClass="w-[48px] h-[48px]"
                    compact
                    selected={activeSlot === 'acc'}
                    pinned={pinnedItemId === it.id}
                    onSelect={onSelectSlot ? () => onSelectSlot('acc') : undefined}
                    onRemove={onRemoveSlot ? () => onRemoveSlot(it.category) : undefined}
                    onInspect={onInspectItem ? () => onInspectItem(it) : undefined}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 底部色卡与快捷加配饰栏 */}
      <div className="mt-2.5 pt-2 border-t border-line/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] text-ink3 shrink-0">色板</span>
          <div className="flex items-center gap-1 overflow-hidden">
            {allItems.slice(0, 6).map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={onInspectItem ? () => onInspectItem(it) : undefined}
                title={`${it.name ?? CATEGORY_LABEL[it.category]} · 点击看详情`}
                className="w-4 h-4 rounded-full border border-black/10 shadow-[inset_0_-2px_4px_rgba(0,0,0,.15)] shrink-0 active:scale-90 transition"
                style={{ background: it.color_hex }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!slots.outer && onSelectSlot && (
            <button
              type="button"
              onClick={() => onSelectSlot('outer')}
              className={`rounded-pill px-2 py-0.5 text-[10.5px] border transition ${
                activeSlot === 'outer'
                  ? 'bg-accentSoft text-accent border-accent/40 font-medium'
                  : 'bg-white text-ink2 border-line'
              }`}
            >
              + 外套
            </button>
          )}
          {accessories.length === 0 && onSelectSlot && (
            <button
              type="button"
              onClick={() => onSelectSlot('acc')}
              className={`rounded-pill px-2 py-0.5 text-[10.5px] border transition ${
                activeSlot === 'acc'
                  ? 'bg-accentSoft text-accent border-accent/40 font-medium'
                  : 'bg-white text-ink2 border-line'
              }`}
            >
              + 配饰
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function LookbookTile({
  item,
  label,
  sizeClass,
  selected = false,
  pinned = false,
  compact = false,
  onSelect,
  onRemove,
  onInspect,
}: {
  item: Item
  label: string
  sizeClass: string
  selected?: boolean
  pinned?: boolean
  compact?: boolean
  onSelect?: () => void
  onRemove?: () => void
  onInspect?: () => void
}) {
  const title = item.name ?? item.subcategory ?? label

  return (
    <div className="flex flex-col items-center">
      <div
        className={`relative rounded-xl overflow-hidden bg-white p-[3px] shadow-[0_3px_10px_rgba(28,26,23,0.07)] transition ${sizeClass} ${
          selected
            ? 'ring-2 ring-accent border border-accent'
            : pinned
              ? 'ring-1 ring-accent/60 border border-accent'
              : 'border border-line'
        }`}
      >
        <button
          type="button"
          onClick={onSelect}
          title={`${title}（点击在下方替换${label}）`}
          className="relative w-full h-full rounded-[9px] overflow-hidden block active:scale-[0.97] transition-transform focus:outline-none"
          style={{ background: tintOf(item.color_hex) }}
        >
          {item.image_url ? (
            <Image
              src={item.image_url}
              alt={title}
              fill
              sizes="150px"
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full grid place-items-center">
              <span
                className="w-7 h-7 rounded-full shadow-[inset_0_-5px_10px_rgba(0,0,0,.16)]"
                style={{ background: item.color_hex }}
              />
            </div>
          )}
        </button>

        {pinned && (
          <span className="absolute top-1 left-1 rounded px-1 py-0.5 text-[8.5px] leading-none bg-accent text-white font-semibold pointer-events-none">
            核心
          </span>
        )}

        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`取下${title}`}
            className="absolute top-1 right-1 w-4 h-4 rounded-full bg-white/95 border border-line text-ink3 hover:text-warn text-[9px] leading-none grid place-items-center shadow-sm active:scale-90 transition z-10"
          >
            ✕
          </button>
        )}
      </div>

      {!compact && (
        <button
          type="button"
          onClick={onInspect ?? onSelect}
          className="mt-0.5 max-w-[110px] text-[10px] text-ink2 truncate hover:text-accent transition"
          title="点击查看或编辑单品"
        >
          {title}
        </button>
      )}
    </div>
  )
}

function MiniPlaceholder({
  label,
  sizeClass,
  selected = false,
  onClick,
}: {
  label: string
  sizeClass: string
  selected?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border border-dashed bg-white/80 text-[11px] grid place-items-center transition active:scale-95 ${sizeClass} ${
        selected
          ? 'border-accent text-accent bg-accentSoft/30 font-medium'
          : 'border-[#d6d0c4] text-ink3 hover:text-ink2'
      }`}
    >
      {label}
    </button>
  )
}

function classifyLower(it: Item | null): 'skirt' | 'shorts' | 'pants' {
  if (!it) return 'pants'
  const s = `${it.name ?? ''} ${it.subcategory ?? ''}`
  if (s.includes('裙')) return 'skirt'
  if (s.includes('短裤')) return 'shorts'
  return 'pants'
}
