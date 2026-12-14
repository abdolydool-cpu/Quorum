import { useState } from 'react';
import { CalendarClock, FileUp, ShieldCheck, Video, ArrowRight } from 'lucide-react';
import { WORKSPACE_ASSETS } from '../utils/assets';

interface AuthGateProps {
  onGoogleSignIn: () => Promise<void>;
  onEnterDemo: () => void;
  authError: string | null;
  isSigningIn: boolean;
}

export function AuthGate({
  onGoogleSignIn,
  onEnterDemo,
  authError,
  isSigningIn,
}: AuthGateProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Quorum
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#scheduling" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Class Scheduling
            </a>
            <a href="#peer-network" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              PeerJS Network
            </a>
          </nav>
          <div className="shrink-0">
            <button
              type="button"
              onClick={onEnterDemo}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Preview Workspace
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
          <p className="text-xs font-medium text-indigo-700 tracking-wide">
            Peer-to-Peer Classroom &amp; Team Workspace
          </p>
          <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-tight text-balance">
            Video classes, scheduling, and direct file sharing without server bloat.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            Connect directly with classmates and instructors over PeerJS WebRTC, manage active connections in real time, schedule classes with reminders, and transfer files or images straight from your browser.
          </p>

          {authError && (
            <div
              role="alert"
              className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              {authError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void onGoogleSignIn()}
              disabled={isSigningIn}
              className="inline-flex items-center gap-3 px-5 py-2.5 bg-white border border-slate-300 hover:border-slate-400 hover:bg-slate-50 text-slate-900 text-sm font-medium rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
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
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            <button
              type="button"
              onClick={onEnterDemo}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Workspace Demo</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div
            id="capabilities"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-6 border-t border-slate-200"
          >
            <div className="flex items-start gap-3">
              <Video className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">PeerJS Video &amp; Screen</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Direct browser-to-browser calls using shareable Peer IDs.
                </p>
              </div>
            </div>
            <div id="scheduling" className="flex items-start gap-3">
              <CalendarClock className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Class Reminders</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Live countdowns, desktop alerts, and .ics calendar exports.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileUp className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Direct File &amp; Image Chat</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Transfer images, documents, and code over WebRTC channels.
                </p>
              </div>
            </div>
            <div id="peer-network" className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">GitHub Pages Ready</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Lightweight static bundle with relative asset paths.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 flex">
          <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-white flex flex-col">
            {!imgFailed ? (
              <img
                src={WORKSPACE_ASSETS.hero}
                alt="Sunlit modern study desk with laptop displaying a collaborative video classroom grid"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-72 lg:h-full object-cover"
              />
            ) : (
              <div className="w-full h-72 lg:h-full bg-slate-100 flex flex-col items-center justify-center p-8 text-center">
                <Video className="w-10 h-10 text-indigo-600 mb-3" />
                <p className="font-display text-base font-semibold text-slate-900">
                  Quorum Collaborative Studio
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  PeerJS WebRTC calling, class scheduling, and P2P file transfer.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
