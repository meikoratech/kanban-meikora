import { notFound } from "next/navigation";
import DocsPage from "../page";

/** Link direto para uma pagina. A tela e a mesma: a pagina abre pelo id na URL. */
export default async function DocPage({ params }: { params: Promise<{ identifier: string; pageId: string }> }) {
  const { identifier, pageId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pageId)) notFound();
  return <DocsPage params={Promise.resolve({ identifier, pageId: pageId.toLowerCase() })} />;
}
