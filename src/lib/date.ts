/**
 * 本地时区日期工具。
 *
 * 不能用 `new Date().toISOString().slice(0, 10)`：那是 UTC 日期，
 * 在东八区早上 0:00–7:59 会退成昨天，导致「就这套」记错日期、
 * 沉睡天数和「今天」标签全部偏移一天。
 */

export function localDateStr(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function daysAgoLocalStr(days: number, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days)
  return localDateStr(d)
}
