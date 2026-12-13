// 扭蛋機點數燈的位置（em）：5 格時從 1.1em 開始、每格 1.27em；格數少的時候往中間挪
export const PIP_GAP = 1.27
export const pipLeft = (i: number, cost: number) => 1.1 + ((5 - cost) * PIP_GAP) / 2 + i * PIP_GAP
