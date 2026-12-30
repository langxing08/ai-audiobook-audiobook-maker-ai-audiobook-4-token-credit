import LegalDoc from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

// /terms/ — the terms render as a document (see LegalDoc).
export default function TermsPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
