import { ErrorMessage, Field, SubmitButton } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { acceptInviteAction } from "../actions";

const errors = t.acceptInvite.errors;

/** Como na redefinicao de senha, o token so e gasto ao enviar o formulario. */
export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; error?: string }>;
}) {
  const { token_hash: tokenHash, error } = await searchParams;

  if (!tokenHash || error === "expired") {
    return (
      <>
        <h1 className="text-xl font-semibold">{t.acceptInvite.title}</h1>
        <ErrorMessage>{t.acceptInvite.invalidLink}</ErrorMessage>
      </>
    );
  }

  const message = error && error in errors ? errors[error as keyof typeof errors] : null;

  return (
    <>
      <h1 className="text-xl font-semibold">{t.acceptInvite.title}</h1>
      <p className="text-sm">{t.acceptInvite.intro}</p>
      {message && <ErrorMessage>{message}</ErrorMessage>}
      <form action={acceptInviteAction} className="space-y-3">
        <input type="hidden" name="tokenHash" value={tokenHash} />
        <Field label={t.fields.fullName} name="fullName" autoComplete="name" required />
        <Field label={t.fields.password} hint={t.fields.passwordHint} name="password" type="password" autoComplete="new-password" minLength={10} required />
        <Field label={t.fields.confirmPassword} name="confirm" type="password" autoComplete="new-password" minLength={10} required />
        <SubmitButton>{t.acceptInvite.submit}</SubmitButton>
      </form>
    </>
  );
}
