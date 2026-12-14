"use client";
import { useSyncExternalStore } from 'react';
import { roundtable } from './roundtable-client';
export type CommunityRating = { slug: string; points: number; score: number | null; count: number; blueCount:number;untamedCount:number; editorialCount:number; editorialScore:number|null };
const empty={ratings:[] as CommunityRating[],error:''};
let snapshot=empty,cached:Promise<CommunityRating[]>|undefined,expires=0,timer:ReturnType<typeof setInterval>|undefined;
const listeners=new Set<()=>void>();
async function refresh(){
 if(document.hidden)return;
 if(!cached||Date.now()>expires){expires=Date.now()+30000;cached=roundtable<{pieces:CommunityRating[]}>('archive-ratings').then(result=>result.pieces).catch(error=>{cached=undefined;throw error;});}
 try{const ratings=await cached;snapshot={ratings,error:''};}catch{snapshot={...snapshot,error:'Community ratings are temporarily unavailable.'};}
 for(const listener of listeners)listener();
}
function subscribe(listener:()=>void){listeners.add(listener);if(listeners.size===1){void refresh();timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);}return()=>{listeners.delete(listener);if(!listeners.size){clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);}};}
export function ratingsChanged(){cached=undefined;void refresh();}
export function useCommunityRatings(){return useSyncExternalStore(subscribe,()=>snapshot,()=>empty);}
