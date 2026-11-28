"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { confirmTotpAction, startTotpAction } from "@/app/(app)/settings/security/actions";
import { ErrorMessage, SuccessMessage } from "@/components/forms/field";
import { t } from "@/lib/strings-pt";

const strings = t.security;

type Enrollment = { factorId: string; qrCode: string; secret: string };

export function TotpSetup() {
  const router = useRouter();
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  function start() {
    setError(null);
    startTransition(async () => {
      const result = await startTotpAction();
      if (result.ok) setEnrollment(result.data);
      else setError(strings.errors[result.error] ?? strings.errors.failed);
    });
  }

  function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (!enrollment) return;
    setError(null);
    startTransition(async () => {
      const result = await confirmTotpAction({ factorId: enrollment.factorId, code });
      if (result.ok) {
        setDone(true);
        router.refresh();
      } else {
        setError(strings.errors[result.error] ?? strings.errors.failed);
      }
    });
  }

  if (done) return <SuccessMessage>{strings.enabled}</SuccessMessage>;

  if (!enrollment) {
    return (
      <div className="space-y-2">
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <button
          onClick={start}
          disabled={pending}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:bg-primary/80 disabled:opacity-60"
        >
          {pending ? t.common.loading : strings.enable}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={confirm} className="space-y-3">
      <p className="text-sm">{strings.scan}</p>
      {/* O Auth devolve o QR code como SVG em data URI. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrollment.qrCode} alt={strings.qrAlt} width={176} height={176} className="rounded-md bg-white p-2" />
      <p className="text-sm">
        {strings.secretLabel}: <code className="break-all rounded bg-muted px-1 py-0.5 font-mono text-xs">{enrollment.secret}</code>
      </p>
      <label className="block space-y-1 text-sm">
        <span>{strings.typeCode}</span>
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          className="w-40 rounded-md border border-input bg-background p-2 text-base"
        />
      </label>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex gap-2">
        <button
          disabled={pending}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:bg-primary/80 disabled:opacity-60"
        >
          {strings.confirm}
        </button>
        <button type="button" onClick={() => setEnrollment(null)} className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted">
          {strings.cancel}
        </button>
      </div>
    </form>
  );
}
