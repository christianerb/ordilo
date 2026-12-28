import type { Metadata } from "next";
import { ShoppingLink } from "./shopping-link";
export const metadata: Metadata = {
  title: "Gemeinsamer Einkauf · Ordilo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default function Page() {
  return <ShoppingLink />;
}
