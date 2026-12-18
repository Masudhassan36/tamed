"use client";

import { useEffect, useState } from "react";
import { PublishedByline } from "@/components/PublishedBylines";
import Image from "next/image";
import Link from "next/link";

type Slide = { slug: string; title: string; author: string; genre: string; image: string };
const slideDuration = 6500;

export default function FeaturedSlideshow({ slides }: { slides: Slide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    function update() { setReducedMotion(preference.matches); }
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (slides.length < 2 || paused || hovered || focused || reducedMotion) return;
    const timeout = window.setTimeout(() => setIndex(current => (current + 1) % slides.length), slideDuration);
    return () => window.clearTimeout(timeout);
  }, [index, slides.length, paused, hovered, focused, reducedMotion]);

  const slide = slides[index];

  function move(direction: number) {
    setIndex(current => (current + direction + slides.length) % slides.length);
  }

  return (
    <div className="featured-slideshow" role="region" aria-label="Featured writing slideshow"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <div className={slide ? "featured-stage" : "featured-stage featured-stage--empty"}>
        {slide && <div key={"poster-" + slide.slug} className="featured-stage__poster" aria-hidden="true">
          <Image src={slide.image} alt="" fill preload={index === 0} sizes="(max-width: 720px) 100vw, 75vw" />
        </div>}
        <h1 id="hero-title" className="issue-wordmark">
          <Image src="/images/tamed-wordmark.svg" alt="TAMED" width={692} height={144} preload />
        </h1>
        {slide && <div className="featured-stage__caption" key={"caption-" + slide.slug} aria-live={paused || reducedMotion ? "polite" : "off"}>
          <p className="featured-stage__genre">{slide.genre}</p>
          <h2><Link href={`/article/${slide.slug}`} prefetch={false}>{slide.title} <span aria-hidden="true">↗</span></Link></h2>
          {slide.author && <p>By <PublishedByline slug={slide.slug} name={slide.author} /></p>}
        </div>}
      </div>
      {slides.length > 1 && (
        <div className="featured-slideshow__controls">
          <button type="button" onClick={() => move(-1)} aria-label="Previous featured piece">←</button>
          <span aria-live={paused || reducedMotion ? "polite" : "off"}>{index + 1} / {slides.length}</span>
          <button type="button" onClick={() => move(1)} aria-label="Next featured piece">→</button>
          {!reducedMotion && <button type="button" onClick={() => setPaused(value => !value)}>{paused ? "Play" : "Pause"}</button>}
        </div>
      )}
    </div>
  );
}
