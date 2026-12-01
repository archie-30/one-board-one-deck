// 「新玩法」公告：在期限前第一次進到這個版本時跳一次（core/news.ts）。
// id 換一個新的就會再跳一次（例如下次又加了新玩法）。
export const NEWS = {
  // 加了「所有棋類支援 3D」那一行：換新 id，看過角力棋公告的人再跳一次（使用者要的）
  id: 'modes-2026-12-abalone-3d',
  /** 截止時間：手機自己的時間，2026/12/3 23:59 之前（含）才跳（使用者定的） */
  until: new Date(2026, 11, 3, 23, 59, 59).getTime(),
  /** 介紹哪幾個玩法（註冊表的 id，照這個順序） */
  games: ['abalone'],
  /** 公告下面多一行的話（S.title.newsExtra 裡的哪一句；沒有就不放） */
  extra: 'board3d' as const,
}
