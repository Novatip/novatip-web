"use client";

/**
 * app/dashboard/settings/page.tsx
 *
 * Profile settings — edit display name, bio and avatar URL, and rename the
 * creator's public slug.
 *
 * The page loads the creator once from the shared context and passes it to two
 * sub-components: ProfileForm and SlugRenameCard. Each owns its own state.
 */

import { useWallet } from "@/contexts/WalletContext";
import { useCreator } from "@/contexts/CreatorContext";
import { getTipUrl } from "@/lib/tipUrl";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { Button } from "@/components/ui/Button";
import { CopyFallback } from "@/components/CopyFallback";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { NotificationPreferences } from "@/components/NotificationPreferences";
import { ProfileForm } from "@/components/settings/ProfileForm";
import { SlugRenameCard } from "@/components/settings/SlugRenameCard";

export default function SettingsPage() {
  const { jwt } = useWallet();
  const { creator, loading, error: loadError, refresh, setCreator } = useCreator();
  const { copied, failed, copy, reset } = useCopyToClipboard();
  const tipUrl = creator ? getTipUrl(creator.slug) : "";

  return (
    <div className="flex flex-col gap-6 animate-fade-in max-w-2xl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-fg">Settings</h1>
        <p className="text-sm text-fg-subtle mt-1">Manage your public profile and tip page link.</p>
      </div>

      {/* Load error */}
      {loadError && <ErrorPanel message={loadError} onRetry={refresh} retrying={loading} />}

      {/* Loading skeleton */}
      {loading && (
        <Card glass={false}>
          <CardHeader>
            <CardTitle level={2}>Public profile</CardTitle>
          </CardHeader>
          <div className="flex flex-col gap-4 animate-pulse">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-full bg-hairline shrink-0" />
              <div className="flex-1 h-10 rounded-xl bg-hairline" />
            </div>
            <div className="h-10 rounded-xl bg-hairline" />
            <div className="h-24 rounded-xl bg-hairline" />
          </div>
        </Card>
      )}

      {/* Profile form */}
      {!loading && jwt && creator && (
        <ProfileForm jwt={jwt} creator={creator} onUpdate={setCreator} disabled={!!loadError} />
      )}

      {/* Notification preferences */}
      {jwt && creator && <NotificationPreferences jwt={jwt} />}

      {/* Public link */}
      <Card>
        <CardHeader>
          <CardTitle level={2}>Your link</CardTitle>
        </CardHeader>
        {loading ? (
          <div className="h-5 w-48 rounded bg-hairline animate-pulse" />
        ) : creator ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-fg-subtle font-mono truncate">
                {tipUrl.replace(/^https?:\/\//, "")}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void copy(tipUrl)}
                aria-label="Copy tip link"
              >
                {failed ? "Failed" : copied ? "Copied!" : "Copy"}
              </Button>
            </div>
            {failed && <CopyFallback text={tipUrl} onDismiss={reset} noun="tip link" />}
          </div>
        ) : null}
      </Card>

      {/* Slug rename */}
      {!loading && jwt && creator && (
        <SlugRenameCard jwt={jwt} creator={creator} onUpdate={setCreator} />
      )}
    </div>
  );
}
