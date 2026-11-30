import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { settingsQuery } from "@/lib/queries";

const acceptanceStorageKey = "sonara-disclaimer-accepted-version";

export function DisclaimerAcceptancePrompt() {
  const settingsQueryResult = useQuery(settingsQuery);
  const [acceptedVersion, setAcceptedVersion] = useState<number | null>(null);
  const [checkedStorageVersion, setCheckedStorageVersion] = useState<number | null>(null);
  const notifiedSettingsError = useRef(false);

  const settings = settingsQueryResult.data;
  const version = settings?.refund_disclaimer_version;
  const disclaimers = (settings?.refund_disclaimers ?? [])
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  useEffect(() => {
    if (!settings || version === undefined) return;

    try {
      const savedVersion = window.localStorage.getItem(acceptanceStorageKey);
      setAcceptedVersion(savedVersion === String(version) ? version : null);
    } catch {
      setAcceptedVersion(null);
      toast.error("Browser storage is unavailable. The disclaimer may appear again next time.");
    }

    setCheckedStorageVersion(version);
  }, [settings, version]);

  useEffect(() => {
    if (!settingsQueryResult.error) {
      notifiedSettingsError.current = false;
      return;
    }

    if (!notifiedSettingsError.current) {
      notifiedSettingsError.current = true;
      toast.error("Unable to load the current disclaimer. Please refresh and try again.");
    }
  }, [settingsQueryResult.error]);

  const shouldPrompt =
    !!settings?.show_disclaimer_on_site_load &&
    version !== undefined &&
    checkedStorageVersion === version &&
    acceptedVersion !== version &&
    disclaimers.length > 0;

  const acceptDisclaimer = () => {
    if (version === undefined) return;

    try {
      window.localStorage.setItem(acceptanceStorageKey, String(version));
      toast.success("Disclaimer accepted.");
    } catch {
      toast.error("Could not save acceptance on this browser. You may see the disclaimer again.");
    }

    setAcceptedVersion(version);
    setCheckedStorageVersion(version);
  };

  if (!shouldPrompt) return null;

  return (
    <AlertDialog open>
      <AlertDialogContent className="max-h-[85vh] overflow-y-auto rounded-xl border-border bg-card">
        <AlertDialogHeader>
          <AlertDialogTitle>Important Disclaimer</AlertDialogTitle>
          <AlertDialogDescription>
            Please review the current disclaimer. You must accept it to continue.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2 whitespace-pre-wrap text-sm text-muted-foreground">
          {disclaimers.map((paragraph, index) => (
            <p key={`${index}-${paragraph}`}>{paragraph}</p>
          ))}
        </div>

        <AlertDialogFooter>
          <Button type="button" variant="glow" onClick={acceptDisclaimer}>
            I accept
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
