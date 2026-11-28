import { KanbanLogo } from "@/components/app/kanban-logo";
import { redirect } from "next/navigation";
import { describeRedirect } from "@/lib/oauth/redirect-host";
import { t } from "@/lib/strings-pt";
import { needsSecondFactor, sessionAal, trustOAuthClient, verifiedTotp } from "@/server/services/mfa";
import { createClient } from "@/server/supabase/server";

const strings = t.consent;

async function decide(formData: FormData) {
  "use server";
  const id = String(formData.get("authorization_id"));
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user || needsSecondFactor(auth.user, await sessionAal(supabase))) {
    redirect(`/login/mfa?next=${encodeURIComponent(`/oauth/consent?authorization_id=${id}`)}`);
  }
  if (formData.get("decision") === "approve" && verifiedTotp(auth.user).length > 0) {
    const details = await supabase.auth.oauth.getAuthorizationDetails(id);
    if (details.data && "client" in details.data) {
      const trusted = await trustOAuthClient(supabase, { clientId: details.data.client.id });
      if (!trusted.ok) redirect(`/oauth/consent?authorization_id=${encodeURIComponent(id)}`);
    }
  }
  const { data, error } =
    formData.get("decision") === "approve"
      ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  // Pedido vencido ou ja respondido: a pagina mostra o aviso, sem tela de erro.
  redirect(error || !data ? `/oauth/consent?authorization_id=${encodeURIComponent(id)}` : data.redirect_url);
}

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string }>;
}) {
  const { authorization_id: id } = await searchParams;
  if (!id) return <p className="p-8">{strings.missing}</p>;

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    redirect(`/login?next=${encodeURIComponent(`/oauth/consent?authorization_id=${id}`)}`);
  }
  // O token do Claude nasce aal1: o segundo fator e exigido aqui, antes de autorizar.
  if (needsSecondFactor(auth.user, await sessionAal(supabase))) {
    redirect(`/login/mfa?next=${encodeURIComponent(`/oauth/consent?authorization_id=${id}`)}`);
  }

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) {
    return <p className="p-8">{strings.invalid}</p>;
  }
  if ("redirect_url" in data) redirect(data.redirect_url);
  const destination = describeRedirect(data.redirect_uri);

  return (
    <main className="auth-backdrop flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <KanbanLogo stacked />
        <div className="space-y-4 rounded-2xl border bg-card/80 p-6 shadow-xl shadow-black/5 backdrop-blur-sm dark:shadow-black/40">
      <h1 className="text-xl font-semibold">{strings.title(data.client.name || strings.unnamedApp)}</h1>
      <p className="text-sm">
        {strings.actsAs} <strong>{data.user.email}</strong>{strings.actsAsSuffix}
      </p>
      <div className="space-y-1">
        <p className="text-sm">{strings.redirectHost}</p>
        <p className="break-all font-mono text-lg font-semibold">{destination.host}</p>
      </div>
      {!destination.known && (
        <div role="alert" className="space-y-1 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm">
          <p className="font-semibold text-destructive">{strings.unknownHostTitle}</p>
          <p>{strings.unknownHost}</p>
        </div>
      )}
      <p className="break-all text-sm text-muted-foreground">{strings.returnsTo(data.redirect_uri)}</p>
      <form action={decide} className="flex gap-2">
        <input type="hidden" name="authorization_id" value={data.authorization_id} />
        <button name="decision" value="approve" className="rounded bg-primary px-4 py-2 text-primary-foreground">{strings.approve}</button>
        <button name="decision" value="deny" className="rounded border px-4 py-2">{strings.deny}</button>
      </form>
        </div>
      </div>
    </main>
  );
}
