import { type Game, direction, distance, deep, clear } from './game.ts'

export type HUD = 'normal' | 'detailed' | 'hidden'
export function nextHUD(hud: HUD): HUD {
  return hud === 'normal' ? 'detailed' : hud === 'detailed' ? 'hidden' : 'normal'
}
export function warning(g: Game, detailed: boolean) {
  const { p } = g
  const pit = deep(p) || g.near({ x: 0, z: 24 }, 15)
  if (g.inside) return ''
  if (g.wet)
    return (
      'Под водой   ·   ' +
      (pit ? 'К воздуху  ' + direction(p, { x: 12, z: 24 }, g.yaw) : 'Найдите мелководье')
    )
  if (g.mode === 'chase')
    return (detailed ? 'Вас преследуют   ' : 'Тяжёлые шаги   ') + direction(p, g.beast, g.yaw)
  if (detailed && g.mode === 'search') return 'Шорох у последнего следа'
  if (g.power && distance(p, g.beast) < 10 && clear(p, g.beast))
    return 'Скрежет   ' + direction(p, g.beast, g.yaw)
  return pit ? 'Глубина   ·   К воздуху  ' + direction(p, { x: 12, z: 24 }, g.yaw) : ''
}
export function profile(search: string, driver: string) {
  const choice = new URLSearchParams(search).get('quality')
  const software =
    choice === 'eco' || (choice !== 'full' && /swiftshader|llvmpipe|software rasterizer/i.test(driver))
  return { software, scale: software ? 0.77 : 1 }
}
