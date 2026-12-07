import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useToasts } from '../hooks/useToasts';
import { useVault } from '../hooks/useVault';
import { ACCOUNT_CATEGORIES, type AccountCategory } from '../types/vault';
import { AccountProfileView } from './AccountProfileView';
import { Avatar } from './Avatar';
import { BrandMark } from './BrandMark';
import { ButtonSpinner } from './ButtonSpinner';
import { MobileDrawer } from './MobileDrawer';
import { SecurityBackupView } from './SecurityBackupView';
import { SidebarContent, type DashboardView } from './SidebarContent';
import { ToastRegion } from './ToastRegion';
import { VaultGate } from './VaultGate';
import { VaultSection } from './VaultSection';

export function Dashboard() {
  const { user, signOut, deleteAccountData, sessionError } = useAuth();
  const vault = useVault(user);
  const { toasts, liveMessage, notify, dismiss, pauseAutoDismiss, resumeAutoDismiss } =
    useToasts();

  const [activeView, setActiveView] = useState<DashboardView>('vault');
  const [selectedCategory, setSelectedCategory] = useState<'All' | AccountCategory>('All');
  const [isMobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [isDeletionDialogOpen, setDeletionDialogOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const drawerId = useId();
  const deletionDialogRef = useRef<HTMLDialogElement | null>(null);
  const deleteHeadingId = useId();
  const deleteDescId = useId();

  useEffect(() => {
    const dialog = deletionDialogRef.current;
    if (!dialog) return;

    if (isDeletionDialogOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isDeletionDialogOpen]);

  const categoryCounts = useMemo(() => {
    const counts: Record<AccountCategory, number> = {
      Personal: 0,
      Work: 0,
      Finance: 0,
      Social: 0,
      Dev: 0,
      Other: 0,
    };
    for (const entry of vault.entries) {
      if (ACCOUNT_CATEGORIES.includes(entry.category)) {
        counts[entry.category] += 1;
      }
    }
    return counts;
  }, [vault.entries]);

  // App only renders the dashboard for an authenticated user; this narrows the type.
  if (!user) return null;

  const handleSignOut = async (): Promise<void> => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      setMobileDrawerOpen(false);
      vault.lockVault();
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleDeleteAccount = async (): Promise<void> => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      const deleted = await deleteAccountData();
      if (deleted) {
        setDeletionDialogOpen(false);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSelectVaultCategory = (category: 'All' | AccountCategory): void => {
    setSelectedCategory(category);
    setActiveView('vault');
    setMobileDrawerOpen(false);
  };

  const handleSelectView = (view: DashboardView): void => {
    setActiveView(view);
    setMobileDrawerOpen(false);
  };

  const handleLockVault = (): void => {
    vault.lockVault('Vault locked.');
    setMobileDrawerOpen(false);
    notify('Vault locked.', 'info');
  };

  const handleUnlockWithPassphrase = async (passphrase: string): Promise<boolean> => {
    const ok = await vault.unlockVault(passphrase);
    if (ok) notify('Vault unlocked.', 'success');
    return ok;
  };

  const handleUnlockWithPasskey = async (): Promise<boolean> => {
    const ok = await vault.unlockWithPasskey();
    if (ok) notify('Vault unlocked with Passkey.', 'success');
    return ok;
  };

  const handleRecoverWithRecoveryKey = async (
    recoveryKey: string,
    newPassphrase: string,
    newHint?: string,
  ): Promise<boolean> => {
    const ok = await vault.recoverWithRecoveryKey(recoveryKey, newPassphrase, newHint);
    if (ok) notify('Master Passphrase reset and vault unlocked.', 'success');
    return ok;
  };

  const mobileBarTitle =
    activeView === 'security'
      ? 'Backup & Security'
      : activeView === 'account'
        ? 'Account & Profile'
        : selectedCategory === 'All'
          ? 'Vault'
          : selectedCategory;

  const renderSidebar = (isDrawer: boolean) => (
    <SidebarContent
      user={user}
      activeView={activeView}
      selectedCategory={selectedCategory}
      vaultStatus={vault.status}
      totalCount={vault.entries.length}
      categoryCounts={categoryCounts}
      isSigningOut={isSigningOut}
      onSelectVaultCategory={handleSelectVaultCategory}
      onSelectView={handleSelectView}
      onLockVault={handleLockVault}
      onSignOut={() => void handleSignOut()}
      onClose={isDrawer ? () => setMobileDrawerOpen(false) : undefined}
    />
  );

  const showVaultGate = vault.status !== 'unlocked' || vault.pendingRecoveryKey !== null;

  return (
    <div className="flex min-h-dvh bg-slate-50">
      {/* Persistent Desktop Sidebar */}
      <aside
        aria-label="Primary sidebar"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white"
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile Swipe-Dismissible Navigation Drawer */}
      <MobileDrawer
        id={drawerId}
        isOpen={isMobileDrawerOpen}
        onOpenChange={setMobileDrawerOpen}
      >
        {renderSidebar(true)}
      </MobileDrawer>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Header */}
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={isMobileDrawerOpen}
              aria-controls={drawerId}
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <svg className="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M2 4.75A.75.75 0 0 1 2.75 4h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 4.75Zm0 5A.75.75 0 0 1 2.75 9h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 9.75Zm0 5a.75.75 0 0 1 .75-.75h14.5a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1-.75-.75Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
            <BrandMark size="sm" />
            <span className="truncate text-sm font-semibold text-slate-900">{mobileBarTitle}</span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {vault.status === 'unlocked' ? (
              <button
                type="button"
                onClick={handleLockVault}
                aria-label="Lock vault"
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                Lock
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => handleSelectView('account')}
              aria-label="Open account and profile"
              className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <Avatar name={user.name} src={user.picture} size="sm" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {activeView === 'vault' ? (
            showVaultGate ? (
              <VaultGate
                status={vault.status}
                vaultMeta={vault.vaultMeta}
                pendingRecoveryKey={vault.pendingRecoveryKey}
                hasPasskeyOnCurrentDomain={vault.currentDomainPasskeys.length > 0}
                error={vault.error}
                notice={vault.notice}
                isBusy={vault.isBusy}
                onRetry={vault.reloadVaultMeta}
                onAcknowledgeRecoveryKey={() => {
                  vault.acknowledgeRecoveryKey();
                  notify('Vault is unlocked and ready.', 'success');
                }}
                onSetup={vault.setupVault}
                onUnlock={handleUnlockWithPassphrase}
                onUnlockWithPasskey={handleUnlockWithPasskey}
                onRecoverWithRecoveryKey={handleRecoverWithRecoveryKey}
              />
            ) : (
              <VaultSection
                entries={vault.entries}
                selectedCategory={selectedCategory}
                showV1UpgradeBanner={vault.vaultMeta?.version === 1}
                error={vault.error}
                isBusy={vault.isBusy}
                onResetCategory={() => setSelectedCategory('All')}
                onOpenSecurity={() => handleSelectView('security')}
                onNotify={notify}
                onAddEntry={vault.addEntry}
                onUpdateEntry={vault.updateEntry}
                onDeleteEntry={vault.deleteEntry}
                onDeleteCorruptedEntries={vault.deleteCorruptedEntries}
              />
            )
          ) : activeView === 'security' ? (
            <SecurityBackupView
              vaultStatus={vault.status}
              vaultMeta={vault.vaultMeta}
              passkeys={vault.passkeys}
              entryCount={vault.entries.length}
              error={vault.error}
              isBusy={vault.isBusy}
              onNotify={notify}
              onLockVault={handleLockVault}
              onGoToVault={() => handleSelectView('vault')}
              onChangeMasterPassphrase={vault.changeMasterPassphrase}
              onRotateRecoveryKey={vault.rotateRecoveryKey}
              onRegisterPasskey={vault.registerPasskey}
              onRemovePasskey={vault.removePasskey}
              onUpgradeV1ToV2={vault.upgradeV1VaultToV2}
              onExportBackup={vault.exportEncryptedBackup}
              onImportBackup={vault.importEncryptedBackup}
            />
          ) : (
            <AccountProfileView
              user={user}
              onRequestDeleteAccount={() => setDeletionDialogOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Account Deletion native <dialog> */}
      <dialog
        ref={deletionDialogRef}
        aria-labelledby={deleteHeadingId}
        aria-describedby={deleteDescId}
        onCancel={(event) => {
          if (isDeleting) {
            event.preventDefault();
            return;
          }
          setDeletionDialogOpen(false);
        }}
        className="m-auto w-[min(100%-2rem,28rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h1
          id={deleteHeadingId}
          className="text-base font-semibold tracking-tight text-slate-900"
        >
          Delete your account data?
        </h1>
        <p id={deleteDescId} className="mt-2 text-sm leading-6 text-slate-500">
          This app will permanently delete your Firebase user record, passkey slots, and any saved
          vault entries, then sign you out. Your Google Account and everything Google holds are not
          touched. This cannot be undone.
        </p>
        {sessionError ? (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {sessionError}
          </p>
        ) : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            autoFocus
            disabled={isDeleting}
            onClick={() => setDeletionDialogOpen(false)}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => void handleDeleteAccount()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-red-600 px-3.5 text-sm font-medium text-white shadow-xs hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDeleting ? <ButtonSpinner /> : null}
            {isDeleting ? 'Deleting…' : 'Delete my data'}
          </button>
        </div>
      </dialog>

      {/* Non-intrusive top-layer toast notifications */}
      <ToastRegion
        toasts={toasts}
        liveMessage={liveMessage}
        onDismiss={dismiss}
        onPause={pauseAutoDismiss}
        onResume={resumeAutoDismiss}
      />
    </div>
  );
}
