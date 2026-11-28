import { Mail } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import Link from "next/link";
import { ErrorMessage, SuccessMessage } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";
import { getPreferences, PREFERENCE_KEYS } from "@/server/services/notification-preferences";
import type { ServiceError } from "@/server/services/result";
import { getSession } from "@/server/session";
import { savePreferencesAction } from "./actions";

const strings = t.notificationSettings;

export default async function NotificationSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const { error, success } = await searchParams;
  const { db, user } = await getSession();
  const preferences = await getPreferences(db, user.id);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6">
      <PageHeader icon={Mail} title={strings.title} description={strings.intro} />
      {error && <ErrorMessage>{t.common.errors[error as ServiceError] ?? t.common.errors.failed}</ErrorMessage>}
      {success === "saved" && <SuccessMessage>{strings.saved}</SuccessMessage>}

      {!preferences.ok ? (
        <ErrorMessage>{strings.loadError}</ErrorMessage>
      ) : (
        <form action={savePreferencesAction} className="space-y-4">
          <ul className="panel divide-y overflow-hidden">
            {PREFERENCE_KEYS.map((key) => (
              <li key={key}>
                <label className="flex cursor-pointer items-start gap-4 p-4 text-sm transition-colors hover:bg-muted/40">
                  <span className="flex-1 space-y-0.5">
                    <span className="block font-medium">{strings.options[key].label}</span>
                    <span className="block text-muted-foreground">{strings.options[key].hint}</span>
                  </span>
                  <input type="checkbox" name={key} defaultChecked={preferences.data[key]} className="peer sr-only" />
                  {/* Chave visual; o checkbox de verdade continua no formulario e no leitor de tela. */}
                  <span
                    aria-hidden
                    className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-muted-foreground/30 transition-colors peer-checked:bg-primary peer-focus-visible:ring-3 peer-focus-visible:ring-primary/30 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
                  />
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm shadow-primary/30 transition-colors hover:bg-primary/85">
              {strings.save}
            </button>
            <Link href="/settings/email-log" prefetch={false} className="text-sm underline underline-offset-4">
              {strings.seeLog}
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
