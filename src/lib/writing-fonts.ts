export const writingFonts = [
  {
    "id": "serif",
    "name": "Literary serif",
    "family": "Georgia, serif"
  },
  {
    "id": "sans",
    "name": "Clean sans serif",
    "family": "Arial, sans-serif"
  },
  {
    "id": "mono",
    "name": "Typewriter",
    "family": "Courier New, monospace"
  },
  {
    "id": "lora",
    "name": "Lora",
    "family": "'TAMED Lora', serif"
  },
  {
    "id": "merriweather",
    "name": "Merriweather",
    "family": "'TAMED Merriweather', serif"
  },
  {
    "id": "libre-baskerville",
    "name": "Libre Baskerville",
    "family": "'TAMED Libre Baskerville', serif"
  },
  {
    "id": "playfair-display",
    "name": "Playfair Display",
    "family": "'TAMED Playfair Display', serif"
  },
  {
    "id": "cormorant-garamond",
    "name": "Cormorant Garamond",
    "family": "'TAMED Cormorant Garamond', serif"
  },
  {
    "id": "eb-garamond",
    "name": "EB Garamond",
    "family": "'TAMED EB Garamond', serif"
  },
  {
    "id": "crimson-pro",
    "name": "Crimson Pro",
    "family": "'TAMED Crimson Pro', serif"
  },
  {
    "id": "spectral",
    "name": "Spectral",
    "family": "'TAMED Spectral', serif"
  },
  {
    "id": "literata",
    "name": "Literata",
    "family": "'TAMED Literata', serif"
  },
  {
    "id": "vollkorn",
    "name": "Vollkorn",
    "family": "'TAMED Vollkorn', serif"
  },
  {
    "id": "alegreya",
    "name": "Alegreya",
    "family": "'TAMED Alegreya', serif"
  },
  {
    "id": "source-serif-4",
    "name": "Source Serif 4",
    "family": "'TAMED Source Serif 4', serif"
  },
  {
    "id": "noto-serif",
    "name": "Noto Serif",
    "family": "'TAMED Noto Serif', serif"
  },
  {
    "id": "bitter",
    "name": "Bitter",
    "family": "'TAMED Bitter', serif"
  },
  {
    "id": "dm-serif-display",
    "name": "DM Serif Display",
    "family": "'TAMED DM Serif Display', serif"
  },
  {
    "id": "inter",
    "name": "Inter",
    "family": "'TAMED Inter', serif"
  },
  {
    "id": "dm-sans",
    "name": "DM Sans",
    "family": "'TAMED DM Sans', serif"
  },
  {
    "id": "nunito-sans",
    "name": "Nunito Sans",
    "family": "'TAMED Nunito Sans', serif"
  },
  {
    "id": "work-sans",
    "name": "Work Sans",
    "family": "'TAMED Work Sans', serif"
  },
  {
    "id": "manrope",
    "name": "Manrope",
    "family": "'TAMED Manrope', serif"
  },
  {
    "id": "josefin-sans",
    "name": "Josefin Sans",
    "family": "'TAMED Josefin Sans', serif"
  },
  {
    "id": "space-grotesk",
    "name": "Space Grotesk",
    "family": "'TAMED Space Grotesk', serif"
  },
  {
    "id": "ibm-plex-mono",
    "name": "IBM Plex Mono",
    "family": "'TAMED IBM Plex Mono', serif"
  },
  {
    "id": "inconsolata",
    "name": "Inconsolata",
    "family": "'TAMED Inconsolata', serif"
  },
  {
    "id": "noto-serif-bengali",
    "name": "Noto Serif Bengali",
    "family": "'TAMED Noto Serif Bengali', serif"
  },
  {
    "id": "noto-sans-bengali",
    "name": "Noto Sans Bengali",
    "family": "'TAMED Noto Sans Bengali', serif"
  },
  {
    "id": "hind-siliguri",
    "name": "Hind Siliguri",
    "family": "'TAMED Hind Siliguri', serif"
  },
  {
    "id": "baloo-da-2",
    "name": "Baloo Da 2",
    "family": "'TAMED Baloo Da 2', serif"
  }
] as const;
export const writingFontIds = new Set<string>(writingFonts.map(font=>font.id));
