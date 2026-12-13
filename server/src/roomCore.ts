// 房間規則（純邏輯，不碰網路、不碰 Cloudflare，方便測試）。
// 伺服器說了算：誰是房主、誰能換模式、什麼時候開始倒數、什麼時候開局，都在這裡決定；
// 客戶端只送「意圖」（準備、觀戰、換模式、推薦、離開、回到房間），不能送整個房間。
//
// 規則（跟 src/core/online.ts 開頭的註解一樣）：
// - 一間最多 4 人。房主開房，一開始「未選擇模式」。
// - 只有房主能換模式；其他人推薦（同一人只留最新一個）。換模式會取消大家的準備。
// - 大家都準備、對戰人數不超過模式人數 → 倒數 3 秒 → 開局（伺服器通知所有人同時開始）。
// - 倒數中有人取消準備、改觀戰、換模式、有人加入／斷線 → 倒數停下來。
// - 開局後不能加入；大家都回到房間才回到「等待中」。
// - 房主按離開＝解散房間；其他人離開就只是自己走。
// - 斷線：位子留一段時間（GRACE_MS）等他連回來；過了就移出房間。房主斷線 30 秒（HOST_GRACE_MS）就換最早進來、還連著的人當房主。
// - 再玩一次：一局打完，大家都還在對局畫面、每個對戰的人都按了「再玩一次」（again）就直接再開一局（不回房間、不倒數）；
//   有人回到房間（back）就不能再玩一次。
// - 對局中離開房間：他的位子由電腦代打；房主對局中離開不解散，換下一位當房主。
//   這一局還沒打完前，他用房號加回來（帶著離開前的編號與憑證）就回到原本的座位接著打（leftMid）。
// - 閒置：房間 10 分鐘（IDLE_MS）都沒開始遊戲，就問每個人「還在嗎」（check）；10 秒內沒按「我還在」（here）的人移出房間，
//   全部的人都移出就關房（不要有沒人用的房間一直佔著伺服器）。
import { GAME_SEATS, parseRules, seatsFor } from './games'
import { canMatch, matchTick, schedule, startMatch, type LogEntry, type MatchState } from './match/run'

export const ROOM_MAX = 4
export const COUNTDOWN_MS = 3000
/** 斷線後位子保留多久 */
export const GRACE_MS = 45_000
/** 開房／加入後，多久內要連上 WebSocket（不然當作斷線） */
export const CONNECT_MS = 20_000
/** 房主斷線多久就換人當房主 */
export const HOST_GRACE_MS = 30_000
/** 房間多久沒開始遊戲就問大家「還在嗎」 */
export const IDLE_MS = 10 * 60_000
/** 問「還在嗎」之後幾毫秒內要回答（畫面上 10 秒，多給一點網路延遲） */
export const CHECK_MS = 10_000 + 1500

export interface Profile {
  name: string
  look?: { shape: string; tone: string; fill: string; acc?: string; acc2?: string }
  level?: number
  titles?: string[]
  /** 戰績：[玩了幾場, 贏幾場]（對局裡長按頭像看個人資料用） */
  rec?: [number, number]
  /** 這位玩家幫電腦取的名字（依電腦編號）；房主的那份給房間裡的電腦補位用 */
  bots?: string[]
}

/** 電腦對手的數量（名字最多收幾個） */
export const BOT_COUNT = 30

export interface Member extends Profile {
  /** 公開的玩家編號（大家看得到） */
  id: string
  /** 私密憑證（只有本人知道，之後靠它認人） */
  token: string
  host: boolean
  ready: boolean
  spectator: boolean
  /** 斷線中：幾點之前要連回來（0＝連線中） */
  away: number
  /** 斷線的時間（房主斷太久就換人；0＝連線中或還沒連上過） */
  lostAt?: number
  /** 開局後還在對局裡（還沒回到房間） */
  inGame: boolean
  joined: number
}

export type Phase = 'lobby' | 'countdown' | 'playing'

export interface RoomState {
  code: string
  gameId: string
  players: Member[]
  recommends: { playerId: string; gameId: string }[]
  phase: Phase
  /** 倒數結束、開局的時間（伺服器時間） */
  startAt: number
  /** 開局用的亂數種子 */
  seed: number
  /** 房主的規則設定（開局時照這份；房主換模式、按準備時送上來） */
  rules?: { gameId: string; options: Record<string, string | boolean> }
  /** 進行中的對局（能同步的玩法才有；大家都回到房間就清掉） */
  match?: MatchState
  /** 這個房間開過幾局 */
  matchN?: number
  /** 幾點要問大家「還在嗎」（等待中才算；0＝對局中） */
  idleAt?: number
  /** 正在問「還在嗎」：幾點前要回答、已經回答的人 */
  check?: { until: number; ok: string[] }
  /** 打完按了「再玩一次」的人 */
  again?: string[]
  /** 大家都按了「再玩一次」：幾點開下一局（0＝沒有） */
  againAt?: number
  /** 對局中離開的人（這一局打完前用房號加回來，可以回到原本的座位）：編號與憑證 */
  leftMid?: { id: string; token: string }[]
}

/** 對局中離開、想加回原本座位的人帶的東西：離開前的玩家編號與憑證 */
export interface Rejoin {
  pid: string
  token: string
}

export type Intent =
  | { t: 'ready'; on: boolean }
  | { t: 'spectate'; on: boolean }
  | { t: 'mode'; gameId: string }
  | { t: 'recommend'; gameId: string }
  | { t: 'leave' }
  | { t: 'back' }
  | { t: 'rules'; gameId: string; options: Record<string, string | boolean> }
  /** 房主把某人請出房間 */
  | { t: 'kick'; id: string }
  /** 回答「還在嗎」：我還在 */
  | { t: 'here' }
  /** 打完：再玩一次 */
  | { t: 'again' }

/** 對局中出牌：內容由各玩法自己檢查（match/defs.ts 的 parse） */
export type Act = { t: 'act'; a: unknown }

export type Hello = { t: 'hello'; pid: string; token: string }

/** 對局中丟道具（v1.1.6）：只是外觀，伺服器不存，直接轉給房間裡其他人；to 是絕對座位 */
/** lv：道具等級 1～3（v1.1.12；舊版客戶端沒送） */
export type Toss = { t: 'toss'; to: number; item: string; lv?: number }

/** 丟道具：誰（座位）丟給誰。不在對局、觀戰的人、座位不對、丟自己都不算 */
export function tossRelay(room: RoomState, pid: string, msg: Toss): { from: number; to: number; item: string; lv?: number } | null {
  const m = room.match
  if (!m || room.phase !== 'playing') return null
  const from = m.seats.findIndex((x) => x.pid === pid)
  if (from < 0 || msg.to < 0 || msg.to >= m.seats.length || msg.to === from) return null
  return msg.lv ? { from, to: msg.to, item: msg.item, lv: msg.lv } : { from, to: msg.to, item: msg.item }
}

/** 房間關掉的原因 */
export type CloseReason = 'disbanded' | 'empty'

// ── 檢查客戶端送來的東西 ──

const WORD = /^[A-Za-z0-9_-]{1,24}$/
/** 名字：去掉控制字元、頭尾空白，最多 16 個字 */
function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = [...v.replace(/[\p{C}]/gu, '').trim()].slice(0, 16).join('')
  return s ? s : null
}
/** 一則訊息最多幾個字 */
export const MAX_MESSAGE = 1024

/** 個人資料（名字、頭像、等級、稱號）：格式不對就整份不收 */
export function parseProfile(raw: unknown): Profile | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = cleanName(r.name)
  if (!name) return null
  const out: Profile = { name }
  if (r.look !== undefined) {
    const l = r.look as Record<string, unknown>
    if (!l || typeof l !== 'object') return null
    for (const k of ['shape', 'tone', 'fill']) if (typeof l[k] !== 'string' || !WORD.test(l[k] as string)) return null
    for (const k of ['acc', 'acc2']) if (l[k] !== undefined && (typeof l[k] !== 'string' || !WORD.test(l[k] as string))) return null
    // acc2＝第二個飾品（v1.2.9）
    out.look = { shape: l.shape as string, tone: l.tone as string, fill: l.fill as string, ...(l.acc ? { acc: l.acc as string } : {}), ...(l.acc && l.acc2 ? { acc2: l.acc2 as string } : {}) }
  }
  if (r.level !== undefined) {
    if (typeof r.level !== 'number' || !Number.isInteger(r.level) || r.level < 1 || r.level > 100000) return null
    out.level = r.level
  }
  if (r.titles !== undefined) {
    if (!Array.isArray(r.titles) || r.titles.length > 2 || !r.titles.every((t) => typeof t === 'string' && WORD.test(t))) return null
    out.titles = r.titles as string[]
  }
  if (r.rec !== undefined) {
    const ok = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 10_000_000
    if (!Array.isArray(r.rec) || r.rec.length !== 2 || !r.rec.every(ok) || r.rec[1] > r.rec[0]) return null
    out.rec = [r.rec[0], r.rec[1]]
  }
  if (r.bots !== undefined) {
    // 每個名字最多 12 字；留空的格子照收（那一位用預設名字）
    if (!Array.isArray(r.bots) || r.bots.length > BOT_COUNT || !r.bots.every((t) => typeof t === 'string' && t.length <= 40)) return null
    out.bots = (r.bots as string[]).map((t) => [...t.replace(/[\p{C}]/gu, '').trim()].slice(0, 12).join(''))
  }
  return out
}

/** 一則 WebSocket 訊息：只收認得的意圖，欄位型別、長度都要對 */
export function parseMessage(raw: unknown): Intent | Hello | Act | Toss | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return null
  let m: unknown
  try {
    m = JSON.parse(raw)
  } catch {
    return null
  }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null
  const o = m as Record<string, unknown>
  switch (o.t) {
    case 'hello':
      return typeof o.pid === 'string' && /^[0-9a-f]{8,32}$/.test(o.pid) && typeof o.token === 'string' && /^[0-9a-f]{32,64}$/.test(o.token) ? { t: 'hello', pid: o.pid, token: o.token } : null
    case 'ready':
    case 'spectate':
      return typeof o.on === 'boolean' ? { t: o.t, on: o.on } : null
    case 'mode':
    case 'recommend':
      return typeof o.gameId === 'string' && o.gameId in GAME_SEATS ? { t: o.t, gameId: o.gameId } : null
    case 'leave':
    case 'back':
    case 'here':
    case 'again':
      return { t: o.t }
    case 'kick':
      return typeof o.id === 'string' && /^[0-9a-f]{4,32}$/.test(o.id) ? { t: 'kick', id: o.id } : null
    case 'rules': {
      const r = parseRules(o.gameId, o.options)
      return r ? { t: 'rules', ...r } : null
    }
    case 'toss':
      if (!(typeof o.to === 'number' && Number.isInteger(o.to) && o.to >= 0 && o.to < 8 && typeof o.item === 'string' && /^[a-z]{2,16}$/.test(o.item))) return null
      // 道具等級（1～3）：不合法就當沒送
      return o.lv === 1 || o.lv === 2 || o.lv === 3 ? { t: 'toss', to: o.to, item: o.item, lv: o.lv } : { t: 'toss', to: o.to, item: o.item }
    case 'act':
      return o.a && typeof o.a === 'object' && !Array.isArray(o.a) ? { t: 'act', a: o.a } : null
    default:
      return null
  }
}

/** 加回對局帶的編號與憑證（格式不對就當作沒帶） */
export function parseRejoin(raw: unknown): Rejoin | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  return typeof o.pid === 'string' && typeof o.token === 'string' && /^[0-9a-f]{4,32}$/.test(o.pid) && /^[0-9a-f]{16,64}$/.test(o.token) ? { pid: o.pid, token: o.token } : null
}

/** 比對憑證（逐字比完，不提早結束） */
export function sameToken(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

// ── 房間 ──

/** rand(n)：n 個位元組的十六進位亂數字串（伺服器用 crypto，測試可以換掉） */
export type Rand = (bytes: number) => string

function newMember(p: Profile, host: boolean, now: number, rand: Rand): Member {
  return { ...p, id: rand(4), token: rand(24), host, ready: false, spectator: false, away: now + CONNECT_MS, inGame: false, joined: now }
}

export function createRoomState(code: string, host: Profile, now: number, rand: Rand): { room: RoomState; member: Member } {
  const member = newMember(host, true, now, rand)
  return { room: { code, gameId: '', players: [member], recommends: [], phase: 'lobby', startAt: 0, seed: 0, idleAt: now + IDLE_MS }, member }
}

export type JoinFail = 'full' | 'started'
export function addMember(room: RoomState, p: Profile, now: number, rand: Rand, rejoin?: Rejoin | null): Member | JoinFail {
  if (room.phase === 'playing') return rejoinMatch(room, p, now, rejoin) ?? 'started'
  if (room.players.length >= ROOM_MAX) return 'full'
  let m = newMember(p, false, now, rand)
  while (room.players.some((x) => x.id === m.id)) m = newMember(p, false, now, rand)
  room.players.push(m)
  syncCountdown(room, now)
  return m
}

/** 對局中離開的人加回來：這一局還沒打完、編號與憑證對得上，就回到原本的座位（電腦不再代打） */
function rejoinMatch(room: RoomState, p: Profile, now: number, rejoin?: Rejoin | null): Member | null {
  const m = room.match
  if (!rejoin || !m || m.over || room.players.length >= ROOM_MAX) return null
  const was = room.leftMid?.find((x) => x.id === rejoin.pid && sameToken(x.token, rejoin.token))
  const seat = m.seats.findIndex((s) => s.pid === rejoin.pid)
  if (!was || seat < 0) return null
  room.leftMid = room.leftMid!.filter((x) => x !== was)
  const member: Member = { ...p, id: was.id, token: was.token, host: false, ready: false, spectator: false, away: now + CONNECT_MS, inGame: true, joined: now }
  room.players.push(member)
  // 換回自己出（連上 WebSocket 之後；之前照樣由電腦代打）
  m.idle[seat] = 0
  m.seats[seat].name = member.name
  return member
}

/** 開始的條件：選好模式、對戰人數 1～模式人數、每個人（含觀戰）都準備好、沒有人斷線 */
export function canStart(room: RoomState): boolean {
  const seats = seatsFor(room.gameId, room.rules?.gameId === room.gameId ? room.rules.options : null)
  if (!seats) return false
  const playing = room.players.filter((p) => !p.spectator).length
  return playing >= 1 && playing <= seats && room.players.length > 0 && room.players.every((p) => p.ready && !p.away)
}

/** 每次有變動後：條件成立就開始倒數；倒數中條件不成立就停下來 */
export function syncCountdown(room: RoomState, now: number) {
  if (room.phase === 'playing') return
  const ok = canStart(room)
  if (ok && room.phase === 'lobby') {
    room.phase = 'countdown'
    room.startAt = now + COUNTDOWN_MS
  } else if (!ok && room.phase === 'countdown') {
    room.phase = 'lobby'
    room.startAt = 0
  }
}

export interface IntentResult {
  /** 有沒有改到房間（要存檔、通知大家） */
  changed: boolean
  /** 這個人離開了 */
  left?: boolean
  /** 房間關掉了 */
  closed?: CloseReason
  /** 被房主請出房間的人 */
  kicked?: string
}

/** 處理一個意圖。誰送的（pid）由伺服器從連線認出來，不信客戶端說自己是誰 */
export function applyIntent(room: RoomState, pid: string, it: Intent, now: number): IntentResult {
  const me = room.players.find((p) => p.id === pid)
  if (!me) return { changed: false }
  switch (it.t) {
    case 'ready':
      // 對局中（還有人沒回到房間）不能準備
      if (room.phase === 'playing' || me.ready === it.on) return { changed: false }
      if (it.on && !room.gameId) return { changed: false }
      me.ready = it.on
      break
    case 'spectate':
      if (me.spectator === it.on) return { changed: false }
      me.spectator = it.on
      me.ready = false
      break
    case 'mode': {
      // 只有房主能換模式
      if (!me.host || room.gameId === it.gameId || room.phase === 'playing') return { changed: false }
      const seats = seatsFor(it.gameId, room.rules?.gameId === it.gameId ? room.rules.options : null)
      room.gameId = it.gameId
      room.recommends = room.recommends.filter((r) => r.gameId !== it.gameId)
      for (const p of room.players) {
        p.ready = false
        if (seats >= room.players.length) p.spectator = false
      }
      break
    }
    case 'recommend':
      if (room.gameId === it.gameId) return { changed: false }
      room.recommends = [...room.recommends.filter((r) => r.playerId !== pid), { playerId: pid, gameId: it.gameId }]
      break
    case 'leave':
      // 房主離開＝解散（對局中離開不解散：別人還在打，換下一位當房主，他的位子由電腦代打）
      if (me.host && (room.phase !== 'playing' || room.players.length === 1)) return { changed: true, left: true, closed: 'disbanded' }
      // 對局還沒打完就離開：記住他，這一局打完前可以用房號加回原本的座位
      if (room.phase === 'playing' && room.match && !room.match.over && room.match.seats.some((s) => s.pid === pid))
        room.leftMid = [...(room.leftMid ?? []), { id: me.id, token: me.token }]
      removeMember(room, pid, now)
      syncCountdown(room, now)
      return { changed: true, left: true, closed: room.players.length ? undefined : 'empty' }
    case 'kick': {
      // 只有房主能請人出去；不能請自己；對局中（還有人沒回到房間）不行
      const who = room.players.find((p) => p.id === it.id)
      if (!me.host || !who || who === me || room.phase === 'playing') return { changed: false }
      removeMember(room, who.id, now)
      syncCountdown(room, now)
      return { changed: true, kicked: who.id }
    }
    case 'again': {
      // 一局打完、大家都還在對局畫面才能再玩一次
      if (!canAgain(room) || me.spectator) return { changed: false }
      room.again = [...new Set([...(room.again ?? []), pid])]
      if (againReady(room)) room.againAt = now
      return { changed: true }
    }
    case 'back':
      if (!me.inGame) return { changed: false }
      me.inGame = false
      // 有人回到房間：不能再玩一次了
      room.again = []
      room.againAt = 0
      // 離開對局：他的位子改由電腦代打
      schedule(room, now)
      if (room.phase === 'playing' && !room.players.some((p) => p.inGame)) toLobby(room, now)
      break
    case 'here': {
      // 回答「還在嗎」：大家都回答了就不問了，重新計時
      const c = room.check
      if (!c || c.ok.includes(pid)) return { changed: false }
      c.ok.push(pid)
      if (room.players.every((p) => c.ok.includes(p.id))) {
        room.check = undefined
        room.idleAt = now + IDLE_MS
      }
      return { changed: true }
    }
    case 'rules':
      // 只有房主能定規則
      if (!me.host) return { changed: false }
      room.rules = { gameId: it.gameId, options: it.options }
      return { changed: true }
  }
  syncCountdown(room, now)
  return { changed: true }
}

/** 能不能「再玩一次」：一局打完、還沒有人回到房間 */
export function canAgain(room: RoomState): boolean {
  return room.phase === 'playing' && !!room.match?.over && room.players.every((p) => p.inGame)
}
/** 每個對戰的人都按了「再玩一次」 */
function againReady(room: RoomState): boolean {
  const players = room.players.filter((p) => !p.spectator)
  return canAgain(room) && players.length > 0 && players.every((p) => room.again?.includes(p.id))
}

function removeMember(room: RoomState, pid: string, now: number) {
  const gone = room.players.find((p) => p.id === pid)
  room.players = room.players.filter((p) => p.id !== pid)
  room.recommends = room.recommends.filter((r) => r.playerId !== pid)
  // 房主走了（斷線太久）：最早進來的人接手
  if (gone?.host && room.players.length) room.players[0].host = true
  if (room.phase === 'playing' && !room.players.some((p) => p.inGame)) toLobby(room, now)
  if (room.check) room.check.ok = room.check.ok.filter((id) => id !== pid)
  if (room.again) room.again = room.again.filter((id) => id !== pid)
  // 走掉的是唯一還沒按「再玩一次」的人：剩下的人直接再開一局
  if (againReady(room)) room.againAt = now
}

/** 大家都回到房間：對局收掉，回到等待中 */
function toLobby(room: RoomState, now: number) {
  room.phase = 'lobby'
  room.match = undefined
  room.leftMid = undefined
  // 打完回到房間：重新計時「還在嗎」
  room.idleAt = now + IDLE_MS
}

/** 斷線：取消準備，位子留一段時間 */
export function disconnect(room: RoomState, pid: string, now: number): boolean {
  const m = room.players.find((p) => p.id === pid)
  if (!m || m.away) return false
  m.away = now + GRACE_MS
  m.lostAt = now
  m.ready = false
  syncCountdown(room, now)
  // 對局中斷線：輪到他時由電腦代打
  schedule(room, now)
  return true
}
/** 連上（或連回來） */
export function connect(room: RoomState, pid: string, now = 0): boolean {
  const m = room.players.find((p) => p.id === pid)
  if (!m || !m.away) return false
  m.away = 0
  m.lostAt = 0
  // 連回來：輪到他時又換回自己出（倒數重新算）
  schedule(room, now)
  return true
}

/** 時間到要處理的事：斷線太久的人移出房間、倒數結束開局 */
export function tick(room: RoomState, now: number, seed: number): { changed: boolean; started: boolean; rematch?: boolean; closed?: CloseReason; entries: LogEntry[]; removed: string[] } {
  let changed = false
  const removed: string[] = []
  for (const p of [...room.players]) {
    if (p.away && p.away <= now) {
      removeMember(room, p.id, now)
      changed = true
    }
  }
  // 房主斷線 30 秒：換最早進來、還連著的人當房主（斷線的人位子照樣留著等他連回來）
  const host = room.players.find((p) => p.host)
  if (host?.away && host.lostAt && now >= host.lostAt + HOST_GRACE_MS - 50) {
    const next = room.players.find((p) => p !== host && !p.away)
    if (next) {
      host.host = false
      next.host = true
      changed = true
    }
  }
  // 閒置：等待中太久沒開始遊戲就問大家「還在嗎」；時間到沒回答的人移出房間
  if (room.phase === 'lobby') {
    if (!room.idleAt) room.idleAt = now + IDLE_MS
    if (room.check && now >= room.check.until - 50) {
      const ok = room.check.ok
      for (const p of [...room.players])
        if (!ok.includes(p.id)) {
          removed.push(p.id)
          removeMember(room, p.id, now)
        }
      room.check = undefined
      room.idleAt = now + IDLE_MS
      changed = true
    } else if (!room.check && now >= room.idleAt - 50) {
      room.check = { until: now + CHECK_MS, ok: [] }
      changed = true
    }
  }
  if (!room.players.length) return { changed: true, started: false, closed: 'empty', entries: [], removed }
  if (changed) syncCountdown(room, now)
  let started = false
  if (room.phase === 'countdown' && room.startAt <= now + 50) {
    if (canStart(room)) {
      room.phase = 'playing'
      room.seed = seed
      room.startAt = 0
      for (const p of room.players) {
        p.ready = false
        p.inGame = true
      }
      // 能同步的玩法：伺服器發牌、當裁判（其他玩法還是各自在自己的裝置上跟電腦打）
      if (canMatch(room.gameId)) startMatch(room, seed, now)
      started = true
      // 開始遊戲了：不用問「還在嗎」
      room.check = undefined
      room.idleAt = 0
    } else room.phase = 'lobby'
    changed = true
  }
  // 再玩一次：大家都按了，直接開下一局（大家還在對局畫面，不倒數、不送 start）
  if (room.againAt && now >= room.againAt - 50) {
    room.againAt = 0
    if (againReady(room)) {
      room.again = []
      startMatch(room, seed, now)
      return { changed: true, started: false, rematch: true, entries: [], removed }
    }
  }
  // 對局：電腦出牌、真人時間到
  const entries = started ? [] : matchTick(room, now)
  return { changed, started, entries, removed }
}

/** 下一次要叫醒伺服器的時間（0＝不用） */
export function nextWake(room: RoomState): number {
  const times = room.players.map((p) => p.away).filter((t) => t > 0)
  const host = room.players.find((p) => p.host)
  if (host?.away && host.lostAt && room.players.some((p) => !p.away)) times.push(host.lostAt + HOST_GRACE_MS)
  if (room.phase === 'lobby') times.push(room.check ? room.check.until : room.idleAt || 1)
  if (room.phase === 'countdown') times.push(room.startAt)
  if (room.againAt) times.push(room.againAt)
  if (room.match && !room.match.over && room.match.nextAt) times.push(room.match.nextAt)
  if (room.match && !room.match.over && room.match.undoUntil) times.push(room.match.undoUntil)
  return times.length ? Math.min(...times) : 0
}

/** 給某一位玩家看的房間（每個人的視角各自算：不含別人的憑證；之後對局的私密資料也從這裡分開給） */
export interface RoomView {
  code: string
  gameId: string
  phase: Phase
  /** 離開局還有幾毫秒（倒數中才有） */
  startIn: number
  /** 正在問「還在嗎」：還有幾毫秒要回答（0＝沒在問） */
  checkIn: number
  /** 自己已經回答「我還在」 */
  checked: boolean
  /** 這一局打完了（可以再玩一次） */
  matchOver: boolean
  /** 按了「再玩一次」的人 */
  again: string[]
  /** 房主的規則設定（大家看得到；只送會影響對局的） */
  rules: { gameId: string; options: Record<string, string | boolean> } | null
  players: { id: string; name: string; host: boolean; me: boolean; ready: boolean; spectator: boolean; away: boolean; inGame: boolean; look?: Profile['look']; level?: number; titles?: string[]; rec?: [number, number] }[]
  recommends: { playerId: string; gameId: string }[]
  /** 電腦補位用的名字：跟著房主 */
  botNames: string[]
  /** 只給這位玩家的資料（之後放手牌等；現在是空的） */
  private: Record<string, never>
}
export function viewFor(room: RoomState, pid: string, now: number): RoomView {
  return {
    code: room.code,
    gameId: room.gameId,
    phase: room.phase,
    startIn: room.phase === 'countdown' ? Math.max(0, room.startAt - now) : 0,
    checkIn: room.check ? Math.max(0, room.check.until - now) : 0,
    checked: !!room.check?.ok.includes(pid),
    rules: room.rules ?? null,
    matchOver: !!room.match?.over,
    again: room.again ?? [],
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      host: p.host,
      me: p.id === pid,
      ready: p.ready,
      spectator: p.spectator,
      away: !!p.away,
      inGame: p.inGame,
      ...(p.look ? { look: p.look } : {}),
      ...(p.level ? { level: p.level } : {}),
      ...(p.titles ? { titles: p.titles } : {}),
      ...(p.rec ? { rec: p.rec } : {}),
    })),
    recommends: room.recommends.slice(),
    botNames: room.players.find((p) => p.host)?.bots ?? [],
    private: {},
  }
}
