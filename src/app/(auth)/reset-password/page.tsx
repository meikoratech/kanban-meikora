import Link from "next/link";
import { ErrorMessage, Field, SubmitButton } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { createClient } from "@/server/supabase/server";
import { resetPasswordAction } from "../actions";

const errors = t.resetPassword.errors;

/**
 * O token so e gasto no envio do formulario, nao ao abrir a pagina: filtros de
 * e-mail costumam visitar os links e queimariam um token validado no GET.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; error?: string }>;
}) {
  const { token_hash: tokenHash, error } = await searchParams;
  const message = error && error in errors ? errors[error as keyof typeof errors] : null;

  let canSubmit = Boolean(tokenHash);
  if (!canSubmit) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    canSubmit = Boolean(data.user);
  }

  if (!canSubmit) {
    return (
      <>
        <h1 className="text-xl font-semibold">{t.resetPassword.title}</h1>
        <ErrorMessage>{t.resetPassword.invalidLink}</ErrorMessage>
        <p className="text-sm">
          <Link href="/forgot-password" className="underline">{t.resetPassword.requestNew}</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-xl font-semibold">{t.resetPassword.title}</h1>
      {message && <ErrorMessage>{message}</ErrorMessage>}
      <form action={resetPasswordAction} className="space-y-3">
        {tokenHash && <input type="hidden" name="tokenHash" value={tokenHash} />}
        <Field label={t.fields.newPassword} hint={t.fields.passwordHint} name="password" type="password" autoComplete="new-password" minLength={10} required />
        <Field label={t.fields.confirmPassword} name="confirm" type="password" autoComplete="new-password" minLength={10} required />
        <SubmitButton>{t.resetPassword.submit}</SubmitButton>
      </form>
    </>
  );
}
