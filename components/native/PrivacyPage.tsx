import LegalDoc from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

// /privacy/ — the privacy policy renders as a document (see LegalDoc).
export default function PrivacyPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
