import { useEffect, useState } from 'react';
import { Check, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import type { UserProfile, UserStatus } from '../types/workspace';
import { createPeerIdFromName } from '../utils/transfer';
import { validateProfileForm } from '../utils/validation';

interface ProfileViewProps {
  profile: UserProfile;
  isDemoMode: boolean;
  onSaveProfile: (
    patch: Pick<
      UserProfile,
      'displayName' | 'photoURL' | 'role' | 'department' | 'bio' | 'status' | 'peerId' | 'notificationsEnabled'
    >
  ) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function ProfileView({
  profile,
  isDemoMode,
  onSaveProfile,
  onGoogleSignIn,
  onSignOut,
}: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [role, setRole] = useState(profile.role);
  const [department, setDepartment] = useState(profile.department);
  const [bio, setBio] = useState(profile.bio);
  const [status, setStatus] = useState<UserStatus>(profile.status);
  const [peerId, setPeerId] = useState(profile.peerId);
  const [notificationsEnabled, setNotificationsEnabled] = useState(profile.notificationsEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setRole(profile.role);
    setDepartment(profile.department);
    setBio(profile.bio);
    setStatus(profile.status);
    setPeerId(profile.peerId);
    setNotificationsEnabled(profile.notificationsEnabled);
  }, [profile]);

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

    setError(null);
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveProfile({
        ...check.sanitized,
        photoURL: profile.photoURL,
        notificationsEnabled,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* Account Status Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {profile.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-lg font-semibold shrink-0">
              {profile.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 truncate">
              {profile.displayName}
            </h2>
            <p className="text-xs text-slate-600 truncate">{profile.email}</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {isDemoMode
                  ? 'Local Preview Session · Stored in browser'
                  : 'Google Account Connected · Synced with Firestore'}
              </span>
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {isDemoMode ? (
            <button
              type="button"
              onClick={() => void onGoogleSignIn()}
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Connect Google Account
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </section>

      {/* Editable Profile Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Profile &amp; PeerJS Identity
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Customize how classmates see you during calls and configure your PeerJS address.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1">
              Display Name
            </label>
            <input
              id="prof-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="prof-status" className="block text-xs font-medium text-slate-700 mb-1">
              Availability Status
            </label>
            <select
              id="prof-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as UserStatus)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="available">Available</option>
              <option value="in-class">In Class</option>
              <option value="busy">Busy</option>
              <option value="away">Away</option>
            </select>
          </div>

          <div>
            <label htmlFor="prof-role" className="block text-xs font-medium text-slate-700 mb-1">
              Role / Title
            </label>
            <input
              id="prof-role"
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="prof-dept" className="block text-xs font-medium text-slate-700 mb-1">
              Department / Cohort
            </label>
            <input
              id="prof-dept"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="prof-peerid" className="block text-xs font-medium text-slate-700 mb-1">
              Shareable PeerJS ID
            </label>
            <div className="flex gap-2">
              <input
                id="prof-peerid"
                type="text"
                value={peerId}
                onChange={(e) => setPeerId(e.target.value)}
                className="flex-1 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => setPeerId(createPeerIdFromName(displayName))}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Regenerate</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="prof-bio" className="block text-xs font-medium text-slate-700 mb-1">
              Short Bio
            </label>
            <textarea
              id="prof-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2 flex items-center gap-2.5 pt-1">
            <input
              id="prof-notifications"
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <label htmlFor="prof-notifications" className="text-sm text-slate-700">
              Enable class schedule reminders and countdown alerts
            </label>
          </div>

          {error && (
            <div className="md:col-span-2">
              <p role="alert" className="text-xs text-red-700">
                {error}
              </p>
            </div>
          )}

          <div className="md:col-span-2 flex items-center justify-between pt-2 border-t border-slate-100">
            <div className="text-xs text-emerald-700 flex items-center gap-1.5">
              {savedNotice && (
                <>
                  <Check className="w-4 h-4" />
                  <span>Profile changes saved</span>
                </>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
