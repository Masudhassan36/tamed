import settings from '../config/adsense.json';
export type AdPlacement = 'articleEnd' | 'homeFeed';
export function publisherId(value: unknown): string | null {
 return typeof value === 'string' && /^(?:ca-)?pub-\d{16}$/.test(value) ? value.startsWith('ca-') ? value : 'ca-'+value : null;
}
export function adSlot(value: unknown): string | null { return typeof value === 'string' && /^\d{6,20}$/.test(value) ? value : null; }
export function adConfiguration(config: typeof settings = settings) {
 const client = publisherId(config.publisherId);
 return {client,enabled:!!client && config.enabled === true && config.siteApproved === true && config.consentConfigured === true,
  slots:{articleEnd:adSlot(config.slots.articleEnd),homeFeed:adSlot(config.slots.homeFeed)}};
}
export const adsense = adConfiguration();

export function isAdPage(pathname:string){return pathname==='/'||pathname==='/read'||/^\/article\/[^/]+\/?$/.test(pathname);}
