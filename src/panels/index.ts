/**
 * Desk panel extensions.
 * Side-effect imports register panel types via registerPanelType.
 */
import './news'
import './calendar'
import './livetv'
import './learn'
import './ops'
import './onchain'
import './quantlab'
import './battlefield'
import './orderblock'
import './orderflow'
import './tradingdesk'
import './opscanner'

export {
  registerPanelType,
  getRegisteredPanel,
  listRegisteredPanels,
  getRegisteredPanelMeta,
} from './registry'
export type { PanelTypeRegistration } from './registry'
export { NewsPanel } from './news'
export { CalendarPanel } from './calendar'
export { LiveTvPanel } from './livetv'
export { LearnPanel } from './learn'
export { OpsHealthPanel } from './ops'
export { OnchainPanel } from './onchain'
export { QuantLabPanel } from './quantlab'
export { BattlefieldPanel } from './battlefield'
export { OrderBlockPanel } from './orderblock'
export { OrderflowHeatmapPanel } from './orderflow'
export { TradingDeskPanel } from './tradingdesk'
export { OpsScannerPanel } from './opscanner'
export type { NewsItem, NewsAssetFilter, NewsPanelProps } from './news'
