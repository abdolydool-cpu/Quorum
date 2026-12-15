import { useState } from 'react';
import type { User } from 'firebase/auth';
import { RefreshCw, Video } from 'lucide-react';
import { generateFourDigitPeerId } from '../utils/transfer';
import { clampString, FIELD_LIMITS, isValidPeerId, isValidPhotoUrl, sanitizePeerId } from '../utils/validation';

const PRESET_AVATARS = [
  './avatars/avatar-1.svg',
  './avatars/avatar-2.svg',
  './avatars/avatar-3.svg',
  './avatars/avatar-4.svg',
  './avatars/avatar-5.svg',
  './avatars/avatar-6.svg',
];

interface OnboardingProfileScreenProps {
  user: User;
  onComplete: (input: {
    displayName: string;
    photoURL: string;
    role: string;
    peerId: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function OnboardingProfileScreen({
  user,
  onComplete,
  onSignOut,
}: OnboardingProfileScreenProps) {
  const defaultName =
    user.displayName || user.email?.split('@')[0] || 'Member';
  const [displayName, setDisplayName] = useState(defaultName);
  const [photoURL, setPhotoURL] = useState(user.photoURL || PRESET_AVATARS[0]);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [showCustomUrl, setShowCustomUrl] = useState(false);
  const [role, setRole] = useState('Member');
  const [peerId, setPeerId] = useState(() => generateFourDigitPeerId());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const avatarOptions = user.photoURL
    ? [user.photoURL, ...PRESET_AVATARS]
    : PRESET_AVATARS;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clampString(displayName, FIELD_LIMITS.displayNameMax);
    if (!cleanName) {
      setError('Please enter a username.');
      return;
    }

    const cleanPeerId = sanitizePeerId(peerId);
    if (!isValidPeerId(cleanPeerId)) {
      setError('Your 4-digit code must be valid (letters or numbers, at least 3 chars).');
      return;
    }

    const chosenPhoto = showCustomUrl && customUrlInput.trim()
      ? customUrlInput.trim()
      : photoURL;

    if (!isValidPhotoUrl(chosenPhoto)) {
      setError('Enter a valid image URL (https://...) under 500 characters.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onComplete({
        displayName: cleanName,
        photoURL: chosenPhoto,
        role: clampString(role, FIELD_LIMITS.roleMax) || 'Member',
        peerId: cleanPeerId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-workspace-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#DCE4F0] rounded-2xl p-7 shadow-[0_22px_54px_-24px_rgba(15,23,42,0.18)] space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0B5CFF] text-white flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(11,92,255,0.45)] shrink-0">
              <Video className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-display text-base font-semibold text-[#131619]">
                Create your profile
              </h1>
              <p className="text-xs text-[#5B6472] truncate max-w-[210px]">
                {user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-xs font-medium text-[#5B6472] hover:text-[#131619] cursor-pointer"
          >
            Switch account
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {/* Avatar Selection */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-4">
              {photoURL ? (
                <img
                  src={photoURL}
                  alt={displayName || 'Profile'}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-2xl object-cover border border-[#E4E8F0] shrink-0 bg-[#F6F8FB]"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-[#0B5CFF] text-white flex items-center justify-center text-lg font-semibold shrink-0">
                  {(displayName || 'U').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-medium text-[#131619]">Profile picture</p>
                <p className="text-xs text-[#5B6472]">Choose an avatar or paste a photo link.</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {avatarOptions.map((src, idx) => {
                const selected = !showCustomUrl && photoURL === src;
                return (
                  <button
                    key={src}
                    type="button"
                    onClick={() => {
                      setShowCustomUrl(false);
                      setPhotoURL(src);
                    }}
                    aria-label={idx === 0 && user.photoURL ? 'Use Google photo' : `Avatar ${idx + 1}`}
                    className={`w-10 h-10 rounded-xl overflow-hidden border transition-all cursor-pointer ${
                      selected
                        ? 'border-[#0B5CFF] ring-2 ring-[#0B5CFF]/30 scale-105'
                        : 'border-[#E4E8F0] hover:border-[#B6C2D4]'
                    }`}
                  >
                    <img
                      src={src}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setShowCustomUrl((v) => !v)}
                className={`px-2.5 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                  showCustomUrl
                    ? 'bg-[#EBF3FF] text-[#0B5CFF] border-[#0B5CFF]'
                    : 'bg-[#F6F8FB] text-[#5B6472] border-[#E4E8F0] hover:text-[#131619]'
                }`}
              >
                URL
              </button>
            </div>

            {showCustomUrl && (
              <input
                type="url"
                aria-label="Custom profile picture URL"
                value={customUrlInput}
                onChange={(e) => {
                  setCustomUrlInput(e.target.value);
                  if (isValidPhotoUrl(e.target.value) && e.target.value.trim()) {
                    setPhotoURL(e.target.value.trim());
                  }
                }}
                placeholder="https://example.com/photo.jpg"
                className="w-full px-3 py-2 text-xs bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            )}
          </div>

          {/* Username */}
          <div>
            <label htmlFor="onboard-username" className="block text-xs font-medium text-[#131619] mb-1">
              Username
            </label>
            <input
              id="onboard-username"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Role */}
            <div>
              <label htmlFor="onboard-role" className="block text-xs font-medium text-[#131619] mb-1">
                Role
              </label>
              <input
                id="onboard-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Member / Student"
                className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            </div>

            {/* 4-Digit Numerical Code */}
            <div>
              <label htmlFor="onboard-code" className="block text-xs font-medium text-[#131619] mb-1">
                Your 4-Digit Code
              </label>
              <div className="flex gap-1.5">
                <input
                  id="onboard-code"
                  type="text"
                  inputMode="numeric"
                  value={peerId}
                  onChange={(e) => setPeerId(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 text-sm font-mono tabular-nums bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setPeerId(generateFourDigitPeerId())}
                  aria-label="Generate new 4-digit code"
                  className="p-2 text-[#5B6472] bg-[#F3F5F8] hover:bg-[#E7EBF2] hover:text-[#131619] rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 text-sm font-semibold text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-xl shadow-[0_10px_24px_-8px_rgba(11,92,255,0.5)] transition-all cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Saving...' : 'Continue to Quorum Workspace'}
          </button>
        </form>
      </div>
    </div>
  );
}
