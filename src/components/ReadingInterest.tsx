"use client";
import {useEffect} from 'react';
export default function ReadingInterest({article}:{article:string}){
 useEffect(()=>{let timer:ReturnType<typeof setTimeout>|undefined,recorded=false;const controller=new AbortController();function schedule(){clearTimeout(timer);if(!document.hidden&&!recorded)timer=setTimeout(()=>{recorded=true;void fetch('/api/community/reading',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({article}),signal:controller.signal}).catch(()=>{});},15000);}schedule();document.addEventListener('visibilitychange',schedule);return()=>{clearTimeout(timer);controller.abort();document.removeEventListener('visibilitychange',schedule);};},[article]);return null;
}
