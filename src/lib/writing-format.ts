/** Versioned text format: existing plain manuscripts keep their exact rendering. */
export const DOCUMENT_PREFIX = 'TAMED-DOCUMENT/1\n';
export function writingSource(text: string) { return text.startsWith(DOCUMENT_PREFIX) ? text.slice(DOCUMENT_PREFIX.length) : text; }
export function formattedWriting(text: string) { return DOCUMENT_PREFIX + writingSource(text); }
export function imageLink(value: string) {
 try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
}

export function formatSelection(source:string,start:number,end:number,before:string,after='',placeholder='Your words'){
 start=Math.max(0,Math.min(start,source.length));end=Math.max(start,Math.min(end,source.length));const chosen=source.slice(start,end)||placeholder;
 return {text:source.slice(0,start)+before+chosen+after+source.slice(end),start:start+before.length,end:start+before.length+chosen.length};
}
export function paragraphFont(source:string,start:number,end:number,font:string){
 const preceding=start<2?-1:source.lastIndexOf('\n\n',start-2),begin=preceding<0?0:preceding+2,following=source.indexOf('\n\n',Math.max(start,end)),finish=following<0?source.length:following;
 const original=source.slice(begin,finish),parts=original.split('\n\n'),prefix='::font '+font+'\n',updated=parts.map(part=>prefix+part.replace(/^::font [a-z0-9-]+\n/,'')).join('\n\n'),delta=prefix.length-(original.match(/^::font [a-z0-9-]+\n/)?.[0].length||0);
 return {text:source.slice(0,begin)+updated+source.slice(finish),start:Math.max(begin,start+delta),end:Math.min(begin+updated.length,end+updated.length-original.length)};
}
