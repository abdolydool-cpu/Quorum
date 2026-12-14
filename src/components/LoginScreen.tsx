import { Video } from 'lucide-react';

interface LoginScreenProps {
  isSigningIn: boolean;
  authError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onDismissError: () => void;
}

export function LoginScreen({
  isSigningIn,
  authError,
  onGoogleSignIn,
  onDismissError,
}: LoginScreenProps) {
  return (
    <div className="min-h-screen bg-[#F6F8FB] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white border border-[#E4E8F0] rounded-2xl p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#0B5CFF] text-white flex items-center justify-center">
            <Video className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-semibold tracking-tight text-[#131619]">
              Quorum Workspace
            </h1>
            <p className="text-xs text-[#5B6472]">Sign in to continue</p>
          </div>
        </div>

        {authError && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-3.5 py-2.5 text-xs flex items-start justify-between gap-2"
          >
            <span className="leading-relaxed">{authError}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="text-red-700 font-medium hover:underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={isSigningIn}
          onClick={() => void onGoogleSignIn()}
          className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-medium text-[#131619] bg-white border border-[#D7DFEA] hover:bg-[#F6F8FB] rounded-xl transition-colors cursor-pointer disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
          <span>{isSigningIn ? 'Signing in...' : 'Continue with Google'}</span>
        </button>
      </div>
    </div>
  );
}
