// 公告：在期限前第一次進到主畫面時跳一次（core/news.ts）。
// id 換一個新的就會再跳一次。games＝介紹新玩法（模式卡片的封面），feature＝介紹新功能（各自的小動畫，NewsDialog 照它換內容）。
export const NEWS: {
  id: string
  until: number
  games: string[]
  extra?: 'board3d'
  feature?: 'toss'
} = {
  // 新功能：丟道具（v1.1.4 使用者要的）
  id: 'feature-2026-12-toss',
  /** 截止時間：手機自己的時間，2026/12/13 23:59 之前（含）才跳（使用者定的） */
  until: new Date(2026, 11, 13, 23, 59, 59).getTime(),
  games: [],
  feature: 'toss',
}
