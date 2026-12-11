import { notFound } from "next/navigation";

// Addresses that match no page land here, so the "not found" page renders inside the
// site's layout (header, footer, and the visitor's language) instead of a bare 404.
export default function CatchAll() {
  notFound();
}
