import { SearchX } from "lucide-react";
import Link from "next/link";
import { t } from "@/lib/strings-pt";

export function NotFoundView() {
  return (
    <div className="m-auto flex max-w-md flex-col items-center gap-3 p-6 text-center">
      <SearchX className="size-8 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-semibold">{t.notFound.title}</h1>
      <p className="text-sm text-muted-foreground">{t.notFound.description}</p>
      <div className="flex flex-wrap justify-center gap-2 text-sm">
        <Link href="/my-tasks" prefetch={false} className="rounded-md bg-primary px-3 py-1.5 text-primary-foreground hover:bg-primary/80">
          {t.notFound.myTasks}
        </Link>
        <Link href="/projects" prefetch={false} className="rounded-md border px-3 py-1.5 hover:bg-muted">
          {t.notFound.back}
        </Link>
      </div>
    </div>
  );
}
