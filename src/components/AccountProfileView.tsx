import { formatDate } from '../lib/format';
import type { SessionUser } from '../types/auth';
import { Avatar } from './Avatar';

interface DetailRowProps {
  label: string;
  value: string;
  hint?: string;
}

function DetailRow({ label, value, hint }: DetailRowProps) {
  return (
    <div className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className="min-w-0 text-sm font-medium break-words text-slate-900 sm:text-right">
        {value}
        {hint ? <span className="mt-0.5 block text-xs font-normal text-slate-400">{hint}</span> : null}
      </dd>
    </div>
  );
}

interface AccountProfileViewProps {
  user: SessionUser;
  onRequestDeleteAccount: () => void;
}

export function AccountProfileView({ user, onRequestDeleteAccount }: AccountProfileViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Account &amp; Profile
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Your Google sign-in details synced through Firebase Authentication.
        </p>
      </div>

      {/* Profile Summary */}
      <section
        aria-labelledby="profile-heading"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
      >
        <h2 id="profile-heading" className="sr-only">
          Profile summary
        </h2>

        <div className="flex items-center gap-4 border-b border-slate-100 px-6 py-6">
          <Avatar name={user.name} src={user.picture} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-sm text-slate-500">{user.email}</p>
          </div>
          <span className="ml-auto hidden shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            Signed in
          </span>
        </div>

        <dl className="divide-y divide-slate-100">
          <DetailRow label="Name" value={user.name} />
          <DetailRow label="Email Address" value={user.email} />
          <DetailRow
            label="Account Created"
            value={formatDate(user.accountCreatedAt)}
            hint="Synced across devices via Firebase Authentication"
          />
        </dl>
      </section>

      {/* Account Deletion */}
      <section
        aria-labelledby="deletion-heading"
        className="rounded-2xl border border-red-200 bg-white p-6 shadow-2xs"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="deletion-heading" className="text-sm font-semibold text-slate-900">
              Account Deletion
            </h2>
            <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">
              Permanently remove your profile, stored vault entries, and Firebase account for this
              app. Your Google Account itself is never affected.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestDeleteAccount}
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-white px-4 text-sm font-medium text-red-700 shadow-2xs transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            Request account deletion
          </button>
        </div>
      </section>
    </div>
  );
}
