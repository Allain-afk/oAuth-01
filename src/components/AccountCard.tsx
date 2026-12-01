import { formatDate } from '../lib/format';
import type { DecryptedAccountEntry } from '../types/vault';

interface AccountCardProps {
  entry: DecryptedAccountEntry;
  isRevealed: boolean;
  copiedField: 'user' | 'pass' | null;
  onToggleReveal: () => void;
  onCopy: (field: 'user' | 'pass', value: string) => void;
  onEdit: () => void;
  onDelete: () => void;
}

function toSafeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function CheckIcon() {
  return (
    <svg className="size-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function AccountCard({
  entry,
  isRevealed,
  copiedField,
  onToggleReveal,
  onCopy,
  onEdit,
  onDelete,
}: AccountCardProps) {
  const safeUrl = toSafeHttpUrl(entry.url);
  const monogram = entry.service.trim().charAt(0).toUpperCase() || '?';
  const userCopied = copiedField === 'user';
  const passCopied = copiedField === 'pass';

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition-colors hover:border-slate-300 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-700"
          >
            {monogram}
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-slate-900">{entry.service}</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {entry.category}
              </span>
              {entry.corrupted ? (
                <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                  Decryption failed
                </span>
              ) : null}
            </div>

            {safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-0.5 inline-block max-w-full truncate text-xs text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-800"
              >
                {safeUrl}
              </a>
            ) : entry.url ? (
              <p className="mt-0.5 truncate text-xs text-slate-400">{entry.url}</p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={entry.corrupted}
            onClick={onEdit}
            className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex min-h-9 items-center rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            Delete
          </button>
        </div>
      </div>

      {!entry.corrupted ? (
        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                Username / Email
              </p>
              <p className="truncate text-sm font-medium text-slate-900">{entry.username}</p>
            </div>
            <button
              type="button"
              onClick={() => onCopy('user', entry.username)}
              className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                userCopied
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {userCopied ? <CheckIcon /> : null}
              {userCopied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                Password
              </p>
              <p className="truncate font-mono text-sm text-slate-900">
                {isRevealed ? entry.password : '••••••••••••'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-pressed={isRevealed}
                aria-label={
                  isRevealed
                    ? `Hide password for ${entry.service}`
                    : `Show password for ${entry.service}`
                }
                onClick={onToggleReveal}
                className={`min-h-8 rounded-lg border px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                  isRevealed
                    ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isRevealed ? 'Hide' : 'Show'}
              </button>
              <button
                type="button"
                onClick={() => onCopy('pass', entry.password)}
                className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                  passCopied
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {passCopied ? <CheckIcon /> : null}
                {passCopied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {entry.notes ? (
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 break-words whitespace-pre-wrap text-slate-600">
          {entry.notes}
        </p>
      ) : null}

      <p className="mt-3 text-[11px] text-slate-400">Updated {formatDate(entry.updatedAt)}</p>
    </article>
  );
}
