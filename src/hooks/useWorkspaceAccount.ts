import { useEffect, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { ApiError, apiClient } from '../api/client';
import { firebaseAuth } from '../firebase';
import { cancelAgentStream } from './useAgentStream';
import { useAgentStore } from '../stores/useAgentStore';
import { useViewStore } from '../stores/useViewStore';

type Account = { uid: string; email: string };
type Status = 'checking' | 'signed-out' | 'approved' | 'denied' | 'unavailable';

export function useWorkspaceAccount() {
  const [status, setStatus] = useState<Status>('checking');
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      localStorage.removeItem('terraflux_agent_state');
      localStorage.removeItem('terraflux_anonymous_id');
    } catch {
      // Auth and chat can run when browser storage is unavailable.
    }

    let auth;
    try {
      auth = firebaseAuth();
    } catch (configurationError) {
      setStatus('unavailable');
      setError((configurationError as Error).message);
      return;
    }

    let check: AbortController | undefined;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      check?.abort();
      cancelAgentStream();
      useAgentStore.setState(useAgentStore.getInitialState());
      setAccount(null);
      setError('');
      if (!user) {
        setStatus('signed-out');
        return;
      }
      const current = new AbortController();
      check = current;
      setStatus('checking');
      try {
        const approved = await apiClient<Account>('/api/auth/me', { signal: current.signal });
        if (current.signal.aborted) return;
        setAccount(approved);
        setStatus('approved');
      } catch (requestError) {
        if (current.signal.aborted) return;
        if (requestError instanceof ApiError && requestError.status === 403) {
          setStatus('denied');
          setError(requestError.message);
        } else {
          setStatus('unavailable');
          setError('Could not verify your account. Try signing in again.');
        }
      }
    });

    return () => {
      check?.abort();
      unsubscribe();
    };
  }, []);

  async function continueWithGoogle() {
    setBusy(true);
    setError('');
    try {
      const auth = firebaseAuth();
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (signInError) {
      const code = (signInError as { code?: string }).code;
      if (code === 'auth/unauthorized-domain') {
        setError('This hostname has not been authorized for Firebase sign-in.');
      } else if (code === 'auth/popup-blocked') {
        setError('Allow popups for TerraFlux and try again.');
      } else if (code !== 'auth/popup-closed-by-user') {
        setError((signInError as Error).message || 'Google sign-in failed. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function leaveWorkspace() {
    setBusy(true);
    try {
      await signOut(firebaseAuth());
      setAccount(null);
      setStatus('signed-out');
      useAgentStore.setState(useAgentStore.getInitialState());
      useViewStore.getState().setActiveView('home');
    } catch {
      setError('Sign-out did not finish. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return { status, account, error, busy, continueWithGoogle, leaveWorkspace };
}
