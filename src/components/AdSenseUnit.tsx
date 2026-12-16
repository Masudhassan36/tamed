"use client";
import Script from 'next/script';
import {useEffect,useRef,useState} from 'react';
import {adsense,type AdPlacement} from '../lib/adsense';
declare global { interface Window { adsbygoogle?: object[]; } }
/** Only mounted beside public journal content. Never pass private writer data. */
export default function AdSenseUnit({placement}:{placement:AdPlacement}){
 const slot=adsense.slots[placement],enabled=adsense.enabled&&!!slot;
 const section=useRef<HTMLElement>(null),unit=useRef<HTMLModElement>(null),requested=useRef(false);
 const [near,setNear]=useState(false),[loaded,setLoaded]=useState(false),[unavailable,setUnavailable]=useState(false);
 useEffect(()=>{if(!enabled||!section.current)return;const target=section.current;if(!('IntersectionObserver' in window)){queueMicrotask(()=>setNear(true));return;}const observer=new IntersectionObserver(entries=>{if(entries.some(item=>item.isIntersecting)){setNear(true);observer.disconnect();}},{rootMargin:'200px'});observer.observe(target);return()=>observer.disconnect();},[enabled]);
 useEffect(()=>{if(!enabled||!near||!loaded||!unit.current||unavailable)return;const target=unit.current;
  const request=()=>{if(requested.current||target.offsetWidth===0)return;requested.current=true;try{(window.adsbygoogle ||= []).push({});}catch{setUnavailable(true);}};
  const size=typeof ResizeObserver==='undefined'?null:new ResizeObserver(request);size?.observe(target);
  const status=new MutationObserver(()=>{if(target.getAttribute('data-ad-status')==='unfilled')setUnavailable(true);});status.observe(target,{attributes:true,attributeFilter:['data-ad-status']});request();return()=>{size?.disconnect();status.disconnect();};
 },[enabled,near,loaded,unavailable]);
 if(!enabled||unavailable)return null;
 return <aside ref={section} className="journal-ad" aria-label="Advertisements"><p className="journal-ad-label">Advertisements</p>{near&&<><Script id="tamed-adsense" src={'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+adsense.client} strategy="afterInteractive" crossOrigin="anonymous" onReady={()=>setLoaded(true)} onError={()=>setUnavailable(true)}/><ins ref={unit} className="adsbygoogle" style={{display:'block',minHeight:250}} data-ad-client={adsense.client!} data-ad-slot={slot!} data-ad-format="auto" data-full-width-responsive="true"/></>}</aside>;
}
