import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import PricingPage from "./PricingPage";
import AudiobookMakerPricingPage from "./AudiobookMakerPricingPage";
import HowToMakeAnAudiobookPage from "./HowToMakeAnAudiobookPage";
import EpubToAudiobookPage from "./EpubToAudiobookPage";
import PdfToAudiobookPage from "./PdfToAudiobookPage";
import M4bAudiobookPage from "./M4bAudiobookPage";
import TextToAudiobookPage from "./TextToAudiobookPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/pricing/": PricingPage,
  "/audiobook-maker-pricing-how-much/": AudiobookMakerPricingPage,
  "/how-to-make-an-audiobook/": HowToMakeAnAudiobookPage,
  "/epub-to-audiobook/": EpubToAudiobookPage,
  "/pdf-to-audiobook/": PdfToAudiobookPage,
  "/m4b-audiobook/": M4bAudiobookPage,
  "/text-to-audiobook/": TextToAudiobookPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
};
