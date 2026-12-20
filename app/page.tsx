import NativeHome from "./native-home/NativeHome";
import PublishedCatalog from "./native-home/PublishedCatalog";
import { accessConfiguration } from "../lib/rumbo-access";
import { hasCatalogDatabase, readCatalog } from "../lib/hostinger-catalog";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!hasCatalogDatabase() && accessConfiguration()) return <NativeHome />;
  return <PublishedCatalog catalog={await readCatalog()} />;
}
