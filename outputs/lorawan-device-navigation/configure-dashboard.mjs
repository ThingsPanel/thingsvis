// Applies the three device-list links to a ThingsVis dashboard configuration in memory.
// The caller controls whether to preview or save the result.
export function configureDashboard(source) {
  const board = structuredClone(source)
  const layers = board.canvasConfig.layerOrder
  for (const [label, status] of [['设备总数', 'all'], ['在线设备', '1'], ['离线设备', '0']]) {
    const title = board.nodes.find(node => node.id === label)
    const number = board.nodes.find(node => node.id === label + '数值')
    if (!title || !number) throw new Error('缺少指标组件 ' + label)

    // Preserve the center of the number while making room for three digits.
    const width = Math.max(180, number.size.width)
    number.position.x -= (width - number.size.width) / 2
    number.size.width = width

    const id = 'device-list-link-' + status
    const left = Math.min(title.position.x, number.position.x)
    const top = Math.min(title.position.y, number.position.y)
    const right = Math.max(title.position.x + title.size.width, number.position.x + width)
    const bottom = Math.max(title.position.y + title.size.height, number.position.y + number.size.height)
    const hotspot = {
      id,
      name: label + '跳转',
      type: 'basic/rectangle',
      position: { x: left, y: top },
      size: { width: right - left, height: bottom - top },
      props: { fill: 'transparent', opacity: 1 },
      events: [{ event: 'click', actions: [{ type: 'navigate', url: '/device/manage?is_online=' + status, target: '_top' }] }]
    }
    const at = board.nodes.findIndex(node => node.id === id)
    if (at === -1) board.nodes.push(hotspot)
    else board.nodes[at] = hotspot
    if (!layers.includes(id)) layers.push(id)
  }
  return board
}
