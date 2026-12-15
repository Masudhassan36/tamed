import Link from "next/link";
import Logo from "@/components/Logo";
import { FacebookIcon, InstagramIcon } from "@/components/Icons";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Logo />
          <p>Published by BCWO</p><p className="founder-credit">Founder &amp; developer<br/>MD. MAHEDI HASAN ONU</p>
        </div>
        <a href="mailto:tamed@bcwo.org">tamed@bcwo.org</a>
        <div className="footer-social" aria-label="Social media">
          <a href="https://www.instagram.com/tamed.81/" aria-label="TAMED on Instagram (@tamed.81)" title="@tamed.81"><InstagramIcon /></a>
          <span aria-label="Facebook" title="Facebook"><FacebookIcon /></span>
        </div>
        <Link className="back-to-top" href="#top">Back to top ↑</Link>
      </div>
      <div className="footer-bottom">
        <p className="footer-imprint">Bangladesh Creative Writing Olympiad · An independent literary journal</p>
        <nav className="footer-legal" aria-label="Legal">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}
