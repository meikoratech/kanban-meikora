import Link from "next/link";
import { ErrorMessage, Field, SubmitButton } from "@/components/forms/field";
import { safeNext } from "@/lib/auth/validation";
import { t } from "@/lib/strings-pt";
import { loginAction } from "../actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  return (
    <>
      <h1 className="text-xl font-semibold">{t.login.title}</h1>
      {error && <ErrorMessage>{error === "rate_limited" ? t.login.errors.rate_limited : t.login.errors.invalid}</ErrorMessage>}
      <form action={loginAction} className="space-y-3">
        <input type="hidden" name="next" value={safeNext(next)} />
        <Field label={t.fields.email} name="email" type="email" autoComplete="email" required />
        <Field label={t.fields.password} name="password" type="password" autoComplete="current-password" required />
        <SubmitButton>{t.login.submit}</SubmitButton>
      </form>
      <p className="text-sm">
        <Link href="/forgot-password" className="underline">{t.login.forgot}</Link>
      </p>
    </>
  );
}
