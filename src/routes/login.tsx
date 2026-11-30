import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/afterglow";
import { settingsQuery } from "@/lib/queries";
import { useRedirectAdmin } from "@/components/SiteChrome";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — SONARA" },
      {
        name: "description",
        content: "Sign in or create an SONARA account to book karaoke rooms.",
      },
      { property: "og:title", content: "Sign in — SONARA" },
      { property: "og:description", content: "Sign in or create an SONARA account." },
    ],
  }),
  component: Login,
});

type Mode = "signin" | "signup" | "forgot";

function Login() {
  useRedirectAdmin();

  const [mode, setMode] = useState<Mode>("signin");
  const [showPassword, setShowPassword] = useState(false);
  const hash = useLocation({ select: (l) => l.hash });

  useEffect(() => {
    setMode(hash === "signup" ? "signup" : "signin");
  }, [hash]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [acceptedTermsAndPrivacy, setAcceptedTermsAndPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [legalDialogOpen, setLegalDialogOpen] = useState(false);
  const {
    data: settings,
    isLoading: settingsLoading,
    error: settingsError,
  } = useQuery(settingsQuery);
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === "signup" && !acceptedTermsAndPrivacy) {
      toast.error("Please agree to the Terms of Service and Privacy Policy.");
      return;
    }

    setBusy(true);

    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) throw userError;

        let destination: "/admin" | "/staff" | "/" = "/";

        if (user) {
          const { data: roles, error: roleError } = await supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", user.id)
            .in("role", ["admin", "staff"]);

          if (roleError) throw roleError;

          const isAdmin = roles?.some((item) => item.role === "admin");
          const isStaff = roles?.some((item) => item.role === "staff");

          if (isStaff) {
            const { data: profile, error: profileError } = await supabase
              .from("profiles")
              .select("is_active")
              .eq("id", user.id)
              .maybeSingle();

            if (profileError) throw profileError;

            if (!profile?.is_active) {
              await supabase.auth.signOut();
              throw new Error("This staff account has been deactivated.");
            }
          }

          if (isAdmin) {
            destination = "/admin";
          } else if (isStaff) {
            destination = "/staff";
          }
        }

        toast.success("Welcome back!");
        navigate({ to: destination, replace: true });
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              full_name: `${name.trim()} ${lastName.trim()}`.trim(),
              phone,
              terms_accepted: true,
              privacy_policy_accepted: true,
            },
          },
        });

        if (error) throw error;

        setSent("Check your email to confirm your account, then sign in.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });

        if (error) throw error;

        setSent("If that email has an account, a reset link is on its way.");
      }
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-20">
      <div className="rounded-2xl border border-border bg-card p-8 glow-primary">
        <h1 className="font-display text-3xl font-bold">
          {mode === "signin"
            ? "Welcome back"
            : mode === "signup"
              ? "Create account"
              : "Reset password"}
        </h1>

        {sent ? (
          <div className="mt-6">
            <p className="text-muted-foreground">{sent}</p>

            <Button
              variant="outline"
              className="mt-6"
              onClick={() => {
                setSent(null);
                setMode("signin");
              }}
            >
              Back to sign in
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "signup" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="first">First name</Label>
                    <Input
                      id="first"
                      required
                      maxLength={50}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>

                  <div>
                    <Label htmlFor="last">Last name</Label>
                    <Input
                      id="last"
                      required
                      maxLength={50}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    maxLength={20}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </>
            )}

            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            {mode !== "forgot" && (
              <div>
                <Label htmlFor="pw">Password</Label>

                <div className="relative">
                  <Input
                    id="pw"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="login-password-input pr-11"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white transition-colors hover:text-white/80"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>
            )}

            <Button
              type="submit"
              variant="glow"
              className="w-full"
              disabled={busy || (mode === "signup" && !acceptedTermsAndPrivacy)}
            >
              {busy
                ? "Please wait…"
                : mode === "signin"
                  ? "Sign in"
                  : mode === "signup"
                    ? "Create account"
                    : "Send reset link"}
            </Button>
          </form>
        )}

        {!sent && (
          <div className="mt-6 flex flex-col gap-2 text-sm text-muted-foreground">
            {mode === "signup" && (
              <div className="flex items-start gap-2">
                <Checkbox
                  id="signup-terms-privacy-accepted"
                  className="mt-0.5"
                  aria-label="I've read and agree with the Terms of Service and our Privacy Policy"
                  checked={acceptedTermsAndPrivacy}
                  onCheckedChange={(checked) => setAcceptedTermsAndPrivacy(checked === true)}
                />
                <div className="text-sm leading-5">
                  I've read and agree with{" "}
                  <button
                    type="button"
                    className="text-primary underline"
                    onClick={() => setLegalDialogOpen(true)}
                  >
                    Terms of Service
                  </button>{" "}
                  and our{" "}
                  <button
                    type="button"
                    className="text-primary underline"
                    onClick={() => setLegalDialogOpen(true)}
                  >
                    Privacy Policy
                  </button>
                  .
                </div>
              </div>
            )}

            {mode === "signin" && (
              <>
                <button
                  className="text-left hover:text-foreground"
                  onClick={() => {
                    setShowPassword(false);
                    setMode("forgot");
                  }}
                >
                  Forgot password?
                </button>

                <p>
                  New here?{" "}
                  <button
                    className="text-primary"
                    onClick={() => {
                      setShowPassword(false);
                      setMode("signup");
                    }}
                  >
                    Create an account
                  </button>
                </p>
              </>
            )}

            {mode !== "signin" && (
              <button
                className="text-left text-primary"
                onClick={() => {
                  setShowPassword(false);
                  setMode("signin");
                }}
              >
                Back to sign in
              </button>
            )}
          </div>
        )}
      </div>
      <Dialog open={legalDialogOpen} onOpenChange={setLegalDialogOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto rounded-xl border-border bg-card sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Terms of Service &amp; Privacy Policy</DialogTitle>
            <DialogDescription>
              Please review both documents before agreeing to them on the sign-up form.
            </DialogDescription>
          </DialogHeader>

          {settingsLoading ? (
            <p className="text-sm text-muted-foreground">
              Loading Terms of Service and Privacy Policy...
            </p>
          ) : settingsError ? (
            <p className="text-sm text-destructive">
              Unable to load the Terms of Service and Privacy Policy.
            </p>
          ) : (
            <div className="space-y-6">
              <section>
                <h2 className="font-semibold">Terms of Service</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                  {settings?.terms_of_service?.trim() || "Terms of Service have not been set."}
                </p>
              </section>

              <section>
                <h2 className="font-semibold">Privacy Policy</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                  {settings?.privacy_policy?.trim() || "Privacy Policy has not been set."}
                </p>
              </section>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLegalDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
