import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ErrorMessage, SuccessMessage } from "@/components/forms/field";
import { TotpSetup } from "@/components/app/totp-setup";
import { t } from "@/lib/strings-pt";
import { verifiedTotp } from "@/server/services/mfa";
import { getSession } from "@/server/session";
import { removeTotpAction } from "./actions";

const strings = t.security;

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ error?: string; success?: string }> }) {
  const { error, success } = await searchParams;
  const { user } = await getSession();
  const factor = verifiedTotp(user)[0];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6">
      <PageHeader icon={ShieldCheck} title={strings.title} description={strings.intro} />
      {error && <ErrorMessage>{strings.errors[error] ?? strings.errors.failed}</ErrorMessage>}
      {success === "disabled" && <SuccessMessage>{strings.disabled}</SuccessMessage>}

      <section className="panel space-y-3 p-5">
        <h2 className="text-base font-semibold">{strings.mfaTitle}</h2>
        {factor ? (
          <>
            <p className="text-sm">{strings.mfaOn}</p>
            <form action={removeTotpAction}>
              <input type="hidden" name="factorId" value={factor.id} />
              <button className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted">{strings.disable}</button>
            </form>
          </>
        ) : (
          <>
            <p className="text-sm">{strings.mfaOff}</p>
            <TotpSetup />
          </>
        )}
        <p className="text-xs text-muted-foreground">{strings.lostPhone}</p>
      </section>
    </div>
  );
}
