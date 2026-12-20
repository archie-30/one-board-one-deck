// 公告：在期限前第一次進到主畫面時跳一次（core/news.ts）。
// id 換一個新的就會再跳一次。games＝介紹新玩法（模式卡片的封面），feature＝介紹新功能（各自的小動畫，NewsDialog 照它換內容）。
export const NEWS: {
  id: string
  until: number
  games: string[]
  extra?: 'board3d' | 'gift'
  feature?: 'toss'
} = {
  // 新玩法：拱豬（v1.5.0）＋海戰棋（v1.3.0）
  // 換了 id（v1.5.2 加上禮物那一行）：看過上一版公告的人也會再跳一次
  id: 'modes-2026-12-gongzhu-gift',
  /** 截止時間：手機自己的時間，2026/12/23 23:59 之前（含）才跳（使用者定的） */
  until: new Date(2026, 11, 23, 23, 59, 59).getTime(),
  games: ['gongzhu', 'battleship'],
  /** 改版禮物：送 5 點轉蛋點數（core/gacha.ts 的 GIFTS v1.5.2） */
  extra: 'gift',
}
