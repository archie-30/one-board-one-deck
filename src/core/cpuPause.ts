/** 牌類電腦出牌前停一下的時間（毫秒）：電腦算好就出，只留一點時間讓人看得出輪到誰（v0.58.5 使用者要的：不用等好幾秒） */
export function cpuPause(): number {
  return 500 + Math.random() * 350
}
