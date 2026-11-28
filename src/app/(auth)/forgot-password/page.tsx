import Link from "next/link";
import { ErrorMessage, Field, SubmitButton, SuccessMessage } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { forgotPasswordAction } from "../actions";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { sent, error } = await searchParams;
  return (
    <>
      <h1 className="text-xl font-semibold">{t.forgotPassword.title}</h1>
      <p className="text-sm">{t.forgotPassword.intro}</p>
      {sent && <SuccessMessage>{t.forgotPassword.sent}</SuccessMessage>}
      {error && (
        <ErrorMessage>
          {error === "rate_limited" ? t.forgotPassword.errors.rate_limited : t.forgotPassword.errors.invalid}
        </ErrorMessage>
      )}
      <form action={forgotPasswordAction} className="space-y-3">
        <Field label={t.fields.email} name="email" type="email" autoComplete="email" required />
        <SubmitButton>{t.forgotPassword.submit}</SubmitButton>
      </form>
      <p className="text-sm">
        <Link href="/login" className="underline">{t.forgotPassword.back}</Link>
      </p>
    </>
  );
}
