import { redirect } from "next/navigation";
import { ErrorMessage, Field, SubmitButton } from "@/components/forms/field";
import { safeNext } from "@/lib/auth/validation";
import { t } from "@/lib/strings-pt";
import { needsSecondFactor, sessionAal } from "@/server/services/mfa";
import { createClient } from "@/server/supabase/server";
import { logoutAction } from "../../../(app)/actions";
import { loginMfaAction } from "../../actions";

const strings = t.mfa;

export default async function LoginMfaPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) redirect("/login");
  if (!needsSecondFactor(data.user, await sessionAal(db))) redirect(safeNext(next));

  return (
    <>
      <h1 className="text-xl font-semibold">{strings.title}</h1>
      <p className="text-sm">{strings.intro}</p>
      {error && <ErrorMessage>{error === "rate_limited" ? strings.errors.rate_limited : strings.errors.invalid}</ErrorMessage>}
      <form action={loginMfaAction} className="space-y-3">
        <input type="hidden" name="next" value={safeNext(next)} />
        <Field
          label={strings.code}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
        />
        <SubmitButton>{strings.submit}</SubmitButton>
      </form>
      <form action={logoutAction}>
        <button className="text-sm underline">{strings.otherAccount}</button>
      </form>
    </>
  );
}
