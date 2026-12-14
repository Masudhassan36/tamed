export type Recommendation = {id:string;field?:string;editorialScore?:number|null;blueCount?:number;score?:number|null;publishedAt?:string|number|null};
export function editorialFirst(a:Recommendation,b:Recommendation) {
 return (b.editorialScore??-1)-(a.editorialScore??-1)||(b.blueCount??0)-(a.blueCount??0)||(b.score??-1)-(a.score??-1)||String(b.publishedAt??'').localeCompare(String(a.publishedAt??''))||a.id.localeCompare(b.id);
}
export function personalise<T extends Recommendation>(pieces:T[],interests:string[],signals:{articleId:string;weight:number}[]) {
 const genres=new Map<string,number>(),byId=new Map(pieces.map(piece=>[piece.id,piece])),seen=new Set<string>();
 for(const field of interests)genres.set(field,8);
 for(const signal of signals){const field=byId.get(signal.articleId)?.field;if(field)genres.set(field,Math.min(20,(genres.get(field)||0)+signal.weight));seen.add(signal.articleId);}
 const maximum=Math.max(1,...genres.values());
 const score=(piece:T)=>(piece.editorialScore==null?-5:piece.editorialScore*2)+(genres.get(piece.field||'')||0)/maximum*10+(seen.has(piece.id)?-3:2)+Math.min(piece.blueCount||0,5)*.1;
 return [...pieces].sort((a,b)=>score(b)-score(a)||editorialFirst(a,b));
}
