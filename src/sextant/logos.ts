// Real token logos only: the launch's own image from Montra's API, else the asset logo Montra's composites site uses
// (copied into /logos from composites.montramarkets.xyz/logos/assets on 2026-12-19). Nothing is drawn to look like a logo:
// a token with neither gets a plain ticker badge.
import { img } from "../api";

const LOCAL: Record<string, string> = {
  HYPE: "/logos/HYPE.svg", WHYPE: "/logos/HYPE.svg", KNTQ: "/logos/KNTQ.svg", USDC: "/logos/USDC.svg",
  WNVDAX: "/logos/wNVDAx.svg", WSPYX: "/logos/wSPYx.svg", WQQQX: "/logos/wQQQx.png",
  EQAAPL: "/logos/EQAAPL.svg", EQAMZN: "/logos/EQAMZN.svg", EQANT: "/logos/EQANT.svg", EQGOOG: "/logos/EQGOOG.svg", EQMETA: "/logos/EQMETA.svg",
  EQMSFT: "/logos/EQMSFT.svg", EQMU: "/logos/EQMU.svg", EQNVDA: "/logos/EQNVDA.svg", EQSPCX: "/logos/EQSPCX.svg", EQTSLA: "/logos/EQTSLA.svg",
};

export function logoFor(symbol?: string | null, imageUrl?: string | null): string | undefined {
  if (imageUrl) return img(imageUrl);
  return symbol ? LOCAL[symbol.toUpperCase()] : undefined;
}
