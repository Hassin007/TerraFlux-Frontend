// ── TerraFlux Master Single-Page Application (SPA) Root ───────────────────

import React, { lazy, Suspense, useEffect } from 'react';
import { useWorkspaceAccount } from './hooks/useWorkspaceAccount';
import { useViewStore } from './stores/useViewStore';
import { useAgentStore } from './stores/useAgentStore';
import { useStudioStore } from './stores/useStudioStore';
import { NavigationHeader } from './components/layout/NavigationHeader';
import { CommandPalette } from './components/layout/CommandPalette';
import { HomeLandingPage } from './components/home/HomeLandingPage';
import { GuideFaqView } from './components/guide/GuideFaqView';

const AppWorkspaceView = lazy(() =>
  import('./components/app/AppWorkspaceView').then(({ AppWorkspaceView }) => ({ default: AppWorkspaceView }))
);

export default function App() {
  const workspace = useWorkspaceAccount();
  const approved = workspace.status === 'approved';
  const { activeView, setCmdkOpen, isCmdkOpen, initUrlListener } = useViewStore();
  const { togglePopover } = useAgentStore();
  const { closeStudio, isStudioOpen } = useStudioStore();

  // Initialize browser URL & Popstate navigation listener
  useEffect(() => {
    const cleanup = initUrlListener();
    return cleanup;
  }, [initUrlListener]);

  // Global Keyboard Shortcuts (Ctrl+K, Esc, Ctrl+/)
  useEffect(() => {

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!approved) return;

      // Ctrl+K / Cmd+K -> Command Palette
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setCmdkOpen(!isCmdkOpen);
      }

      // Ctrl+/ / Cmd+/ -> Climate Assistant toggle
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        togglePopover();
      }

      // Escape -> close open modals or command palette
      if (e.key === 'Escape') {
        if (isCmdkOpen) setCmdkOpen(false);
        else if (isStudioOpen) closeStudio();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [approved, isCmdkOpen, isStudioOpen, setCmdkOpen, togglePopover, closeStudio]);

  const isAppView = activeView === 'app';

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#F5F6F2] text-[#17211D] font-sans antialiased selection:bg-[#176B63]/20 selection:text-[#17211D] ${
        isAppView ? 'h-screen overflow-hidden' : 'overflow-x-hidden overflow-y-auto'
      }`}
    >
      {/* 1. Persistent Top Navigation Header */}
      <NavigationHeader
        approved={approved}
        accountEmail={workspace.account?.email}
        busy={workspace.busy}
        signOut={workspace.leaveWorkspace}
      />

      {/* 2. Global Command Palette (Ctrl+K) */}
      {approved && <CommandPalette />}

      {/* 3. Main Route Switching: Home Prologue vs Mode 1/2 Workspace */}
      <main
        className={`flex-1 w-full relative pt-16 ${
          isAppView ? 'h-full overflow-hidden flex flex-col' : 'min-h-screen'
        }`}
      >
        {activeView === 'home' ? (
          <HomeLandingPage />
        ) : activeView === 'guide' ? (
          <GuideFaqView />
        ) : approved ? (
          <Suspense fallback={
            <div role="status" className="grid h-full place-items-center text-sm font-medium text-[#176B63]">
              Loading workspace…
            </div>
          }>
            <AppWorkspaceView key={workspace.account?.uid} />
          </Suspense>
        ) : (
          <section className="flex flex-1 items-center justify-center p-6">
            <div className="w-full max-w-md rounded-2xl border border-[#DDE3DA] bg-white p-8 shadow-sm">
              <h1 className="font-display text-2xl font-bold text-[#17211D]">
                {workspace.status === 'denied' ? 'Invitation required' : 'Sign in to TerraFlux'}
              </h1>
              <p className="mt-3 text-sm text-[#65716B]">
                {workspace.status === 'checking'
                  ? 'Checking your account…'
                  : 'Use your invited Google account to open Explore, Figure Studio, and chat.'}
              </p>
              {workspace.error && <p role="alert" className="mt-4 text-sm text-red-700">{workspace.error}</p>}
              {workspace.status !== 'checking' && (
                <button
                  onClick={workspace.continueWithGoogle}
                  disabled={workspace.busy}
                  className="mt-6 w-full rounded-lg bg-[#176B63] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {workspace.status === 'denied' ? 'Use a different Google account' : 'Continue with Google'}
                </button>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
