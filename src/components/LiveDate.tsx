"use client";

import { useSyncExternalStore } from "react";

function formatToday(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dhaka",
  }).format(date);
}

function subscribe(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(timer);
}

const getToday = () => formatToday(new Date());

export default function LiveDate({ initialDate }: { initialDate: string }) {
  // Hydrate with the build's date, then immediately read the current Dhaka date.
  const today = useSyncExternalStore(subscribe, getToday, () => formatToday(new Date(initialDate)));
  return <time dateTime={today}>{today}</time>;
}
