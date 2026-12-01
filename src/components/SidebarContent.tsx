import type { SessionUser } from '../types/auth';
import { ACCOUNT_CATEGORIES, type AccountCategory, type VaultStatus } from '../types/vault';
import { Avatar } from './Avatar';
import { BrandMark } from './BrandMark';
import { ButtonSpinner } from './ButtonSpinner';

export type DashboardView = 'vault' | 'security' | 'account';

interface SidebarContentProps {
  user: SessionUser;
  activeView: DashboardView;
  selectedCategory: 'All' | AccountCategory;
  vaultStatus: VaultStatus;
  totalCount: number;
  categoryCounts: Record<AccountCategory, number>;
  isSigningOut: boolean;
  onSelectVaultCategory: (category: 'All' | AccountCategory) => void;
  onSelectView: (view: DashboardView) => void;
  onLockVault: () => void;
  onSignOut: () => void;
  /** Provided when rendered inside the mobile drawer so a Close button appears. */
  onClose?: () => void;
}

export function SidebarContent({
  user,
  activeView,
  selectedCategory,
  vaultStatus,
  totalCount,
  categoryCounts,
  isSigningOut,
  onSelectVaultCategory,
  onSelectView,
  onLockVault,
  onSignOut,
  onClose,
}: SidebarContentProps) {
  const isUnlocked = vaultStatus === 'unlocked';

  const statusText =
    vaultStatus === 'unlocked'
      ? 'Vault unlocked'
      : vaultStatus === 'needs-setup'
        ? 'Setup required'
        : vaultStatus === 'loading'
          ? 'Syncing…'
          : 'Vault locked';

  const navItemClass = (isActive: boolean): string =>
    `flex min-h-11 lg:min-h-9 w-full items-center justify-between gap-2.5 rounded-xl px-3 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
      isActive
        ? 'bg-slate-900 text-white'
        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        {/* Brand header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">Very Safe Web</p>
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${
                    isUnlocked ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                {statusText}
              </p>
            </div>
          </div>

          {onClose ? (
            <button
              type="button"
              autoFocus
              onClick={onClose}
              aria-label="Close navigation menu"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <svg className="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
              </svg>
            </button>
          ) : null}
        </div>

        {/* Navigation links */}
        <nav aria-label="Dashboard navigation" className="space-y-6 px-3 py-4">
          <div>
            <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Vault
            </p>
            <div className="mt-2 space-y-1">
              <button
                type="button"
                aria-current={activeView === 'vault' && selectedCategory === 'All' ? 'page' : undefined}
                onClick={() => onSelectVaultCategory('All')}
                className={navItemClass(activeView === 'vault' && selectedCategory === 'All')}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <svg className="size-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path
                      fillRule="evenodd"
                      d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span className="truncate">All Accounts</span>
                </span>
                {isUnlocked ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      activeView === 'vault' && selectedCategory === 'All'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {totalCount}
                  </span>
                ) : null}
              </button>

              {isUnlocked ? (
                <div className="mt-2 space-y-0.5 pl-2">
                  {ACCOUNT_CATEGORIES.map((category) => {
                    const active = activeView === 'vault' && selectedCategory === category;
                    const count = categoryCounts[category];
                    return (
                      <button
                        key={category}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => onSelectVaultCategory(category)}
                        className={`flex min-h-10 lg:min-h-8 w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                          active
                            ? 'bg-slate-100 text-slate-900 font-semibold'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <span className="truncate">{category}</span>
                        <span className="text-[11px] text-slate-400">{count}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>

          <div>
            <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Manage
            </p>
            <div className="mt-2 space-y-1">
              <button
                type="button"
                aria-current={activeView === 'security' ? 'page' : undefined}
                onClick={() => onSelectView('security')}
                className={navItemClass(activeView === 'security')}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <svg className="size-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path
                      fillRule="evenodd"
                      d="M9.661 2.237a.531.531 0 0 1 .678 0 11.947 11.947 0 0 0 7.078 2.749.5.5 0 0 1 .479.425c.069.52.104 1.05.104 1.59 0 5.162-3.26 9.563-7.834 11.256a.48.48 0 0 1-.332 0C5.26 16.564 2 12.163 2 7c0-.538.035-1.069.104-1.589a.5.5 0 0 1 .48-.425 11.947 11.947 0 0 0 7.077-2.75Zm4.196 5.954a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span className="truncate">Backup &amp; Security</span>
                </span>
              </button>

              <button
                type="button"
                aria-current={activeView === 'account' ? 'page' : undefined}
                onClick={() => onSelectView('account')}
                className={navItemClass(activeView === 'account')}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <svg className="size-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path d="M10 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.465 14.493a1.23 1.23 0 0 0 .41 1.412A9.957 9.957 0 0 0 10 18c2.31 0 4.438-.784 6.131-2.1.43-.333.604-.903.408-1.41a7.002 7.002 0 0 0-13.074.003Z" />
                  </svg>
                  <span className="truncate">Account &amp; Profile</span>
                </span>
              </button>
            </div>
          </div>
        </nav>
      </div>

      {/* User & quick session controls */}
      <div className="border-t border-slate-100 p-3 space-y-2.5">
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-2.5 py-2">
          <Avatar name={user.name} src={user.picture} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-[11px] text-slate-500">{user.email}</p>
          </div>
        </div>

        <div className="flex gap-2">
          {isUnlocked ? (
            <button
              type="button"
              onClick={onLockVault}
              className="inline-flex min-h-10 lg:min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <svg className="size-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                  clipRule="evenodd"
                />
              </svg>
              Lock
            </button>
          ) : null}

          <button
            type="button"
            disabled={isSigningOut}
            onClick={onSignOut}
            className="inline-flex min-h-10 lg:min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60"
          >
            {isSigningOut ? (
              <ButtonSpinner className="size-3.5 text-slate-600" />
            ) : (
              <svg className="size-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M3 4.75A1.75 1.75 0 0 1 4.75 3h4.5a.75.75 0 0 1 0 1.5h-4.5a.25.25 0 0 0-.25.25v10.5c0 .138.112.25.25.25h4.5a.75.75 0 0 1 0 1.5h-4.5A1.75 1.75 0 0 1 3 15.25V4.75Zm9.47 2.22a.75.75 0 0 1 1.06 0l3 3a.75.75 0 0 1 0 1.06l-3 3a.75.75 0 1 1-1.06-1.06l1.72-1.72H8.75a.75.75 0 0 1 0-1.5h5.44l-1.72-1.72a.75.75 0 0 1 0-1.06Z"
                  clipRule="evenodd"
                />
              </svg>
            )}
            {isSigningOut ? 'Logging out…' : 'Logout'}
          </button>
        </div>
      </div>
    </div>
  );
}
