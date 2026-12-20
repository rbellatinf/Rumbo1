import NativeHome from "./native-home/NativeHome";
import PublishedCatalog from "./native-home/PublishedCatalog";
import { accessConfiguration } from "../lib/rumbo-access";
import { catalogPreview } from "../lib/published-catalog";

export const dynamic = "force-dynamic";

export default function Home() {
  return accessConfiguration() ? <NativeHome /> : <PublishedCatalog catalog={catalogPreview} />;
}
