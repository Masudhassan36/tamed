"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";

type Slide = {
  slug: string;
  title: string;
  author: string;
  genre: string;
  image: string;
};

export default function FeaturedSlideshow({ slides }: { slides: Slide[] }) {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  if (!slide) return null;

  function move(direction: number) {
    setIndex(current => (current + direction + slides.length) % slides.length);
  }

  return (
    <section className="featured-slideshow page-width" aria-label="Featured writing slideshow">
      <Link href={`/article/${slide.slug}`} prefetch={false} className="featured-slide" aria-live="polite">
        <div className="featured-slide__image">
          <Image key={slide.slug} src={slide.image} alt="" fill sizes="(max-width: 720px) 100vw, 55vw" />
        </div>
        <div className="featured-slide__copy">
          <p className="featured-slide__genre">{slide.genre}</p>
          <h2>{slide.title}</h2>
          {slide.author && <p>By {slide.author}</p>}
          <span className="featured-slide__read">Read the piece <span aria-hidden="true">↗</span></span>
        </div>
      </Link>
      {slides.length > 1 && (
        <div className="featured-slideshow__controls">
          <button type="button" onClick={() => move(-1)} aria-label="Previous featured piece">←</button>
          <span aria-live="polite">{index + 1} / {slides.length}</span>
          <button type="button" onClick={() => move(1)} aria-label="Next featured piece">→</button>
        </div>
      )}
    </section>
  );
}
