import type { Weather } from './weather'
import { fetchWeather, DEFAULT_COORDS } from './weather'

/**
 * 客户端天气入口。
 *
 * 和推荐同样的三层降级：
 *   1. 先试服务端代理 /api/weather（有 30 分钟缓存，也能藏住用户 IP）
 *   2. 服务端不可用（静态导出后的 APK）→ 直连 Open-Meteo
 *   3. 都没网 → 温和兜底 18°C，推荐照常出
 *
 * 天气只是推荐的一个输入，它挂了不该让整个页面白掉。
 */

let serverDownUntil = 0
const DOWN_COOLDOWN_MS = 60_000

const CACHE_KEY = 'wardrobe:weather'
const CACHE_TTL_MS = 30 * 60 * 1000

interface Cached {
  at: number
  w: Weather
}

function readCache(): Weather | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const c = JSON.parse(raw) as Cached
    if (Date.now() - c.at > CACHE_TTL_MS) return null
    return c.w
  } catch {
    return null
  }
}

function writeCache(w: Weather) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), w }))
  } catch {
    /* 隐私模式/配额满，忽略 */
  }
}

/** 尝试通过浏览器定位拿当前坐标；拒绝或超时返回 null */
function tryGeolocation(timeoutMs = 3500): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    let settled = false
    const done = (v: { lat: number; lon: number } | null) => {
      if (settled) return
      settled = true
      resolve(v)
    }
    const timer = setTimeout(() => done(null), timeoutMs)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer)
        done({
          lat: Number(pos.coords.latitude.toFixed(4)),
          lon: Number(pos.coords.longitude.toFixed(4)),
        })
      },
      () => {
        clearTimeout(timer)
        done(null)
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 15 * 60 * 1000 },
    )
  })
}

/** 拿坐标：按需优先浏览器定位，失败退回默认城市 */
async function resolveCoords(
  useGeo: boolean,
): Promise<{ lat: number; lon: number; city: string; located: boolean }> {
  if (useGeo) {
    const geo = await tryGeolocation()
    if (geo) return { lat: geo.lat, lon: geo.lon, city: '当前位置', located: true }
  }
  const lat0 = Number(process.env.NEXT_PUBLIC_DEFAULT_LAT ?? DEFAULT_COORDS.lat)
  const lon0 = Number(process.env.NEXT_PUBLIC_DEFAULT_LON ?? DEFAULT_COORDS.lon)
  const city0 = process.env.NEXT_PUBLIC_DEFAULT_CITY ?? DEFAULT_COORDS.city
  return { lat: lat0, lon: lon0, city: city0, located: false }
}

export async function getWeather(opts?: {
  forceRefresh?: boolean
  useGeo?: boolean
}): Promise<Weather> {
  if (!opts?.forceRefresh) {
    const cached = readCache()
    if (cached) return cached
  }

  // 默认仅在显式请求定位、或浏览器已授予权限时触发定位，避免首屏弹出侵入式权限框
  let shouldGeo = Boolean(opts?.useGeo)
  if (!shouldGeo && typeof navigator !== 'undefined' && 'permissions' in navigator) {
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName })
      if (status.state === 'granted') shouldGeo = true
    } catch {
      /* 部分 WebView 不支持 permissions.query，忽略 */
    }
  }

  const { lat, lon, city } = await resolveCoords(shouldGeo)

  // 1. 服务端代理
  if (Date.now() > serverDownUntil) {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 6000)
      const res = await fetch(
        `/api/weather?lat=${lat}&lon=${lon}&city=${encodeURIComponent(city)}`,
        { signal: ctrl.signal },
      )
      clearTimeout(timer)
      if (res.ok) {
        const w = (await res.json()) as Weather
        writeCache(w)
        return w
      }
    } catch {
      serverDownUntil = Date.now() + DOWN_COOLDOWN_MS
    }
  }

  // 2. 直连 Open-Meteo（APK 里没有服务端，走这条）
  const w = await fetchWeather(lat, lon, city)
  // fetchWeather 失败时 city 会带"离线兜底"后缀，那种不写缓存
  if (!w.city.includes('离线兜底')) writeCache(w)
  return w
}
