import LegalDoc from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

// /refund/ — refunds and cancellation render as a document with the copy's
// two actions under the lead (see LegalDoc).
export default function RefundPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
