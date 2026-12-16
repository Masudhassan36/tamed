"use client";
import {useEffect} from 'react';
import {adsense,isAdPage} from '../lib/adsense';
/** A new document prevents a public-page ad script surviving into private work. */
export default function AdSenseNavigationBoundary(){
 useEffect(()=>{if(!adsense.enabled)return;const navigate=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;const anchor=event.target.closest('a[href]') as HTMLAnchorElement|null;if(!anchor||anchor.hasAttribute('download')||(anchor.target&&anchor.target!=='_self'))return;const destination=new URL(anchor.href,location.href);if(destination.origin===location.origin&&isAdPage(destination.pathname)!==isAdPage(location.pathname)){event.preventDefault();event.stopPropagation();location.assign(destination.href);}};document.addEventListener('click',navigate,true);return()=>document.removeEventListener('click',navigate,true);},[]);
 return null;
}
