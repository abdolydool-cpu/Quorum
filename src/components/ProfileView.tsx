import { useEffect, useState } from 'react';
import { Check, Copy, Link2, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import type { UserProfile, UserStatus } from '../types/workspace';
import { buildInviteLink, generateFourDigitPeerId } from '../utils/transfer';
import { isValidPhotoUrl, validateProfileForm } from '../utils/validation';

const PRESET_AVATARS = [
  './avatars/avatar-1.svg',
  './avatars/avatar-2.svg',
  './avatars/avatar-3.svg',
  './avatars/avatar-4.svg',
  './avatars/avatar-5.svg',
  './avatars/avatar-6.svg',
];

interface ProfileViewProps {
  profile: UserProfile;
  googlePhotoUrl?: string | null;
  onSaveProfile: (
    patch: Pick<
      UserProfile,
      'displayName' | 'photoURL' | 'role' | 'department' | 'bio' | 'status' | 'peerId' | 'notificationsEnabled'
    >
  ) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function ProfileView({
  profile,
  googlePhotoUrl,
  onSaveProfile,
  onSignOut,
}: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [photoURL, setPhotoURL] = useState(profile.photoURL);
  const [customPhotoInput, setCustomPhotoInput] = useState('');
  const [showCustomUrl, setShowCustomUrl] = useState(false);
  const [role, setRole] = useState(profile.role);
  const [department, setDepartment] = useState(profile.department);
  const [bio, setBio] = useState(profile.bio);
  const [status, setStatus] = useState<UserStatus>(profile.status);
  const [peerId, setPeerId] = useState(profile.peerId);
  const [notificationsEnabled, setNotificationsEnabled] = useState(profile.notificationsEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setPhotoURL(profile.photoURL);
    setRole(profile.role);
    setDepartment(profile.department);
    setBio(profile.bio);
    setStatus(profile.status);
    setPeerId(profile.peerId);
    setNotificationsEnabled(profile.notificationsEnabled);
  }, [profile]);

  const avatarOptions = googlePhotoUrl
    ? [googlePhotoUrl, ...PRESET_AVATARS]
    : PRESET_AVATARS;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(peerId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyInvite = async () => {
    try {
      const url = buildInviteLink(window.location.origin, window.location.pathname, peerId);
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateProfileForm({
      displayName,
      role,
      department,
      bio,
      peerId,
      status,
    });

    if (!check.ok || !check.sanitized) {
      setError(check.error || 'Please review your profile details.');
      return;
    }

    const nextPhoto = showCustomUrl && customPhotoInput.trim()
      ? customPhotoInput.trim()
      : photoURL;

    if (!isValidPhotoUrl(nextPhoto)) {
      setError('Enter a valid image URL (https://...) under 500 characters.');
      return;
    }

    setError(null);
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveProfile({
        ...check.sanitized,
        photoURL: nextPhoto,
        notificationsEnabled,
      });
      setPeerId(check.sanitized.peerId);
      setPhotoURL(nextPhoto);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Account Status */}
      <section className="bg-white border border-[#E4E8F0] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {photoURL ? (
            <img
              src={photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-[#E4E8F0] shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-[#0B5CFF] text-white flex items-center justify-center text-lg font-semibold shrink-0">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-base font-semibold text-[#131619] truncate">
              {profile.displayName}
            </h1>
            <p className="text-xs text-[#5B6472] truncate">{profile.email}</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#5B6472]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Google Account verified</span>
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </section>

      {/* Editable Profile */}
      <section className="bg-white border border-[#E4E8F0] rounded-2xl p-6 space-y-5">
        <h2 className="font-display text-base font-semibold text-[#131619]">Profile</h2>

        <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 space-y-2">
            <span className="block text-xs font-medium text-[#131619]">Profile Picture</span>
            <div className="flex flex-wrap items-center gap-2">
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
                    aria-label={idx === 0 && googlePhotoUrl ? 'Google Photo' : `Avatar ${idx + 1}`}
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
                Custom URL
              </button>
            </div>
            {showCustomUrl && (
              <input
                type="url"
                aria-label="Custom profile picture URL"
                value={customPhotoInput}
                onChange={(e) => {
                  setCustomPhotoInput(e.target.value);
                  if (isValidPhotoUrl(e.target.value) && e.target.value.trim()) {
                    setPhotoURL(e.target.value.trim());
                  }
                }}
                placeholder="https://example.com/photo.jpg"
                className="w-full px-3 py-2 text-xs bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            )}
          </div>

          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-[#131619] mb-1">
              Username
            </label>
            <input
              id="prof-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="prof-status" className="block text-xs font-medium text-[#131619] mb-1">
              Status
            </label>
            <select
              id="prof-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as UserStatus)}
              className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            >
              <option value="available">Available</option>
              <option value="in-class">In Class</option>
              <option value="busy">Busy</option>
              <option value="away">Away</option>
            </select>
          </div>

          <div>
            <label htmlFor="prof-role" className="block text-xs font-medium text-[#131619] mb-1">
              Role
            </label>
            <input
              id="prof-role"
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="prof-dept" className="block text-xs font-medium text-[#131619] mb-1">
              Department
            </label>
            <input
              id="prof-dept"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="prof-peerid" className="block text-xs font-medium text-[#131619] mb-1">
              4-Digit Peer Code (e.g. 4829)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="prof-peerid"
                type="text"
                inputMode="numeric"
                value={peerId}
                onChange={(e) => setPeerId(e.target.value)}
                className="flex-1 min-w-[180px] px-3 py-2 text-sm font-mono tabular-nums bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
              <button
                type="button"
                onClick={() => void handleCopyId()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId ? 'Copied' : 'Copy Code'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Link Copied' : 'Invite Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPeerId(generateFourDigitPeerId())}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>New Code</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="prof-bio" className="block text-xs font-medium text-[#131619] mb-1">
              Bio
            </label>
            <textarea
              id="prof-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            />
          </div>

          <div className="md:col-span-2 flex items-center gap-2.5 pt-1">
            <input
              id="prof-notifications"
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-[#D7DFEA] text-[#0B5CFF] focus:ring-[#0B5CFF]"
            />
            <label htmlFor="prof-notifications" className="text-sm text-[#131619]">
              Enable schedule reminders
            </label>
          </div>

          {error && (
            <div className="md:col-span-2">
              <p role="alert" className="text-xs text-red-700">
                {error}
              </p>
            </div>
          )}

          <div className="md:col-span-2 flex items-center justify-between pt-2 border-t border-[#EEF1F6]">
            <div className="text-xs text-emerald-700 flex items-center gap-1.5">
              {savedNotice && (
                <>
                  <Check className="w-4 h-4" />
                  <span>Saved</span>
                </>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
