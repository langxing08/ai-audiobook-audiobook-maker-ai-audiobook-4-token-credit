import LegalDoc from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

// /cookies/ — the cookie policy renders as a document (see LegalDoc).
export default function CookiesPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
