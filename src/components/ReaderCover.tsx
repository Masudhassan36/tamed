"use client";
import Image from 'next/image';
import { useRef } from 'react';
export default function ReaderCover({ title, image, alt, onNext }: { title: string; image: string; alt: string; onNext: () => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return <div className="reader-cover-page" aria-label="Book cover" onTouchStart={event => { const point = event.touches[0]; start.current = point ? { x: point.clientX, y: point.clientY } : null; }} onTouchEnd={event => {
    const point = event.changedTouches[0], first = start.current; start.current = null;
    if (first && point && first.x - point.clientX > 55 && first.x - point.clientX > Math.abs(first.y - point.clientY) * 1.5) onNext();
  }}>
    <figure className="reader-cover-art"><Image src={image} alt={alt} fill priority sizes="(max-width: 700px) 90vw, 650px" unoptimized /></figure>
    <h1>{title}</h1>
  </div>;
}
