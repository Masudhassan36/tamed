"use client";
import {useEffect,useMemo,useState} from 'react';
import type {ArticleCardData} from './articles';
import {mergePublishedWriting,type PublishedWriting} from './published-writing';
let cached:PublishedWriting[]=[],loadedAt=0,pending:Promise<PublishedWriting[]>|null=null;
async function load(){
 if(Date.now()-loadedAt<60000)return cached;
 if(!pending)pending=fetch('/api/community/public',{cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error('Publications are temporarily unavailable.');const result=await response.json();cached=result.pieces;loadedAt=Date.now();return cached;}).finally(()=>{pending=null;});
 return pending;
}
export function usePublishedWriting(){
 const [pieces,setPieces]=useState<PublishedWriting[]>([]);
 useEffect(()=>{let active=true;const refresh=()=>{if(!document.hidden)void load().then(value=>{if(active)setPieces(value);}).catch(()=>{});};refresh();const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh);};},[]);
 return pieces;
}
export function useJournalArticles(archive:ArticleCardData[],field?:string){
 const published=usePublishedWriting();
 return useMemo(()=>mergePublishedWriting(archive,published,field),[archive,published,field]);
}
