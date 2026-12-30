"use client";
// The site's shared chrome: the header row and the footer. Both render the
// layout kit's Header / Footer (their classes come from app/frame.css; the
// look — colour, type, spacing — is the site's own stylesheet, app/globals.css).
// The kit mounts SiteEvents inside Header, Footer and ToolFrame, so every page
// reports page_view and the tool's steps without this file doing anything.
// Config comes in as a prop from each server page; the chrome itself only
// reads the current path (usePathname) to mark the active nav link.
import { usePathname } from "next/navigation";
import { Header, Footer, Brand } from "@/components/Layout";
import { AccountArea } from "@/components/AccountArea";
import { uiStringsFor } from "@/lib/ui-strings";
import type { SiteConfig } from "@/lib/site-config";

/** The header row: brand at the left, the nav links grouped close, current page marked. */
export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const pathname = usePathname();
  const t = uiStringsFor(config.language ?? "en");
  const path = currentPath ?? pathname ?? "/";
  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipToContent}
      </a>
      <Header
        brand={<Brand name={config.brandName} logo={config.brandLogo} href="/" />}
        links={config.nav.map((link) => (
          <a key={link.href} href={link.href} aria-current={link.href === path ? "page" : undefined}>
            {link.label}
          </a>
        ))}
        menuLabel={t.menu}
        // The account area sits at the header's right end on every width;
        // sign-in turns live when the owner's Google bridge secrets bind.
        actions={<AccountArea pricingHref={null} />}
      />
    </>
  );
}

/** The footer: one column per group from the config, then the site's small print. */
export function SiteFooter({ config }: { config: SiteConfig }) {
  const t = uiStringsFor(config.language ?? "en");
  return (
    <Footer
      smallprint={
        <>
          <p>{config.footerNote}</p>
          <p>
            <a href="https://shipsite.ai" rel="noopener noreferrer">
              {t.shipsiteCredit}
            </a>
          </p>
        </>
      }
    >
      {(config.footerGroups ?? []).map((group) => (
        <nav key={group.title} aria-label={group.title}>
          <h2>{group.title}</h2>
          <ul>
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </Footer>
  );
}
