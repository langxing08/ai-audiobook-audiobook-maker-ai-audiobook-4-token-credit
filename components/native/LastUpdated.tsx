// The freshness marker the strategy commits to: a visible "Last updated"
// line whose <time dateTime> carries the page's schema dateModified, so the
// date a visitor sees and the date the page declares are one value. The date
// itself lives in the page's content file — the single source of truth.
import { inline } from "@/components/Layout";
import type { PageContent } from "@/lib/content";

type SchemaNode = { dateModified?: string };

/** The page's declared dateModified, from the schema node that carries one. */
export function schemaDate(content: PageContent): string | undefined {
  const schema = (content as { schema?: { dateModified?: string; "@graph"?: SchemaNode[] } }).schema;
  if (typeof schema?.dateModified === "string") return schema.dateModified;
  const node = schema?.["@graph"]?.find((entry) => typeof entry.dateModified === "string");
  return node?.dateModified;
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function LastUpdated({ content }: { content: PageContent }) {
  const date = schemaDate(content);
  if (!date) return null;
  return (
    <p className="abm-updated">
      {inline("Last updated: ")}
      <time dateTime={date}>{formatDate(date)}</time>
    </p>
  );
}
