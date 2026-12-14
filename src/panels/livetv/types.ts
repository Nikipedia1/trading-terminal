/** Channel entry for Terminale TV / Live TV panel */
export interface LiveTvChannel {
  id: string
  name: string
  /** YouTube channel id → embed live_stream?channel= */
  channelId?: string
  /** Specific video / live video id → embed VIDEO_ID */
  videoId?: string
  /** Twitch channel login */
  twitch?: string
  /** External URL (opens new tab) */
  ext?: string
  /** Search query for live discovery */
  find?: string
  group?: string
  /** Short command keyword */
  key?: string
}

export interface LiveTvConfigFile {
  version?: number
  defaultChannelId?: string
  channels: LiveTvChannel[]
}

export type TileContent = LiveTvChannel | null
