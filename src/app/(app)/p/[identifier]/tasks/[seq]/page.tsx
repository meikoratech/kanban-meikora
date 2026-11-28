import { notFound } from "next/navigation";
import TasksPage from "../page";

/**
 * Link direto para uma task. A tela e a mesma do board: o painel abre pelo numero
 * na URL. Vindo do proprio board, a URL muda sem nova requisicao ao servidor.
 */
export default async function TaskPage({ params }: { params: Promise<{ identifier: string; seq: string }> }) {
  const { identifier, seq } = await params;
  if (!/^[1-9]\d{0,8}$/.test(seq)) notFound();
  return <TasksPage params={Promise.resolve({ identifier })} />;
}
