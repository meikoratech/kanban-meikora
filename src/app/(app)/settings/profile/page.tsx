import { UserRound } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ErrorMessage, Field, SubmitButton, SuccessMessage } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { getSession } from "@/server/session";
import { updateNameAction } from "./actions";

const strings = t.profile;

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ error?: string; success?: string }> }) {
  const { error, success } = await searchParams;
  const { db, user } = await getSession();
  const { data: profile } = await db.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle();
  const name = profile?.full_name?.trim() ?? "";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6">
      <PageHeader icon={UserRound} title={strings.title} description={strings.intro} />
      {error && <ErrorMessage>{strings.errors[error] ?? strings.errors.failed}</ErrorMessage>}
      {success === "saved" && <SuccessMessage>{strings.saved}</SuccessMessage>}

      <section className="panel p-5">
        <form action={updateNameAction} className="max-w-sm space-y-4">
          <Field
            label={strings.nameLabel}
            name="fullName"
            autoComplete="name"
            required
            maxLength={120}
            defaultValue={name}
            autoFocus={!name}
            hint={strings.nameHint}
          />
          <Field
            label={strings.emailLabel}
            name="email"
            type="email"
            value={profile?.email ?? user.email ?? ""}
            readOnly
            disabled
            hint={strings.emailHint}
          />
          <SubmitButton>{strings.save}</SubmitButton>
        </form>
      </section>
    </div>
  );
}
