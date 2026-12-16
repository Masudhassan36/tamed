import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";
import Logo from "@/components/Logo";
import { FacebookIcon, InstagramIcon } from "@/components/Icons";
import { editorialCategories } from "@/lib/content";

const links = [
  { label: "Home", href: "/" },
  { label: "The Ten", href: "/the-ten" },
  { label: "Roundtable", href: "/roundtable" },
  { label: "About", href: "/about" },
  { label: "Authors", href: "/authors" },
  { label: "My TAMED", href: "/account" },
  { label: "Top rated", href: "/top-rated" },
  { label: "Archive", href: "/archive" },
  { label: "Feedback", href: "/feedback" },
  { label: "Contact", href: "/contact" },
];

export default function Navbar() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Logo />
        <nav className="primary-nav" aria-label="Main navigation">
          {links.map((link) => (
            <Link key={link.label} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="social-placeholders">
          <a href="https://www.instagram.com/tamed.81/" aria-label="TAMED on Instagram (@tamed.81)" title="@tamed.81"><InstagramIcon /></a>
          <span aria-label="Facebook" title="Facebook"><FacebookIcon /></span>
          <ThemeToggle />
        </div>
      </div>
      <nav className="category-nav" aria-label="Browse categories">
        {editorialCategories.map((category) => (
          <Link key={category.slug} href={`/the-ten/${category.slug}`}>{category.title}</Link>
        ))}
      </nav>
    </header>
  );
}

