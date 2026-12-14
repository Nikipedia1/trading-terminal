import { registerPanelType } from '../registry'
import { LiveTvPanel } from './LiveTvPanel'

registerPanelType({
  kind: 'livetv',
  title: 'Terminale TV',
  minW: 4,
  minH: 8,
  defaultW: 6,
  defaultH: 14,
  component: LiveTvPanel,
})

export { LiveTvPanel } from './LiveTvPanel'
export type { LiveTvChannel, LiveTvConfigFile } from './types'
