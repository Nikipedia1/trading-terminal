/**
 * Persistent compliance strip for the trading desk.
 * No env strings — only product identity + legal links.
 */

import { BRAND } from '@/brand'
import { DISCLAIMER_SHORT, DISCLAIMER_LIVE, LEGAL_LINKS } from './disclaimers'

export function DeskTrustBar() {
  return (
    <div
      className="px-3 py-1 border-t border-[#1e2329]/70 bg-[#080b0f]/90 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9px] leading-snug text-[#5e6673]"
      role="contentinfo"
      aria-label="Informazioni legali e versione"
    >
      <span className="text-[#848e9c] max-w-[36rem]">{DISCLAIMER_SHORT}</span>
      <span className="hidden md:inline text-[#4d5666]" title={DISCLAIMER_LIVE}>
        Trading a rischio di capitale.
      </span>
      <nav className="flex flex-wrap items-center gap-x-2" aria-label="Documenti legali">
        <a
          className="underline decoration-[#2b3139] hover:text-[#c8d0dc] hover:decoration-[#848e9c]"
          href={LEGAL_LINKS.risk}
          target="_blank"
          rel="noopener noreferrer"
        >
          Rischi
        </a>
        <a
          className="underline decoration-[#2b3139] hover:text-[#c8d0dc] hover:decoration-[#848e9c]"
          href={LEGAL_LINKS.terms}
          target="_blank"
          rel="noopener noreferrer"
        >
          Termini
        </a>
        <a
          className="underline decoration-[#2b3139] hover:text-[#c8d0dc] hover:decoration-[#848e9c]"
          href={LEGAL_LINKS.privacy}
          target="_blank"
          rel="noopener noreferrer"
        >
          Privacy
        </a>
      </nav>
      <span
        className="ml-auto shrink-0 font-mono tabular-nums text-[#667080]"
        title={`${BRAND.name} · non è un broker`}
      >
        {BRAND.shortName} {BRAND.versionLabel}
      </span>
    </div>
  )
}
