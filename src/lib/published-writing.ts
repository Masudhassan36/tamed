import type { ArticleCardData } from './articles';
import { findCategory } from './content';
import type { ScoreData } from '../components/ScoreSummary';
import {withdrawnArticleIds} from './publication-policy';

export type PublishedWriting = ScoreData & {id:string;source?:string;issue:number|null;title:string;byline:string;cover:string;field:string;href:string;publishedAt:number};

/** The printed archive and released Roundtable pieces belong to one journal. */
export function mergePublishedWriting(archive:ArticleCardData[], published:PublishedWriting[], field?:string) {
 const sources=new Set(archive.map(article=>article.id));
 const live:ArticleCardData[]=published.flatMap(piece=>{
  if(!piece.issue || withdrawnArticleIds.has(piece.id) || withdrawnArticleIds.has(piece.source||'') || sources.has(piece.id) || (piece.source && sources.has(piece.source)))return [];
  const categories=piece.field.split(/[,;]+/).flatMap(value=>{const category=findCategory(value.trim().toLowerCase().replace(/\s+/g,'-'));return category?[category]:[];});
  const category=field?categories.find(item=>item.slug===field):categories[0];
  if(field&&!category)return [];
  return [{id:piece.source||piece.id,slug:piece.id,href:piece.href,title:piece.title,field:category?.slug||piece.field,fieldTitle:categories.map(item=>item.title).join(', ')||piece.field||'Writing',author:piece.byline,coverImage:piece.cover||'/images/tamed-logo.svg',imageAlt:'Cover of '+piece.title,publishedAt:new Date(piece.publishedAt).toISOString().slice(0,10),issue:piece.issue,editorialRating:null,firstLine:null,scores:{score:piece.score,count:piece.count,editorialScore:piece.editorialScore,editorialCount:piece.editorialCount,blueCount:piece.blueCount,untamedCount:piece.untamedCount}}];
 });
 return [...archive,...live].sort((a,b)=>b.issue-a.issue || (b.publishedAt||'').localeCompare(a.publishedAt||'') || a.id.localeCompare(b.id));
}
