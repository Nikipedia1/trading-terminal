import { registerPanelType } from '../registry'
import { OrderflowHeatmapPanel } from './OrderflowHeatmapPanel'

registerPanelType({
  kind: 'orderflow',
  title: 'Order Flow Heatmap',
  minW: 4,
  minH: 10,
  defaultW: 6,
  defaultH: 16,
  component: OrderflowHeatmapPanel,
})

export { OrderflowHeatmapPanel }
