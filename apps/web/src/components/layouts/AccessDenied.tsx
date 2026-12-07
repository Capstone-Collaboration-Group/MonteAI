import { useNavigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { Button, Card } from "@monteai/ui";

/**
 * Rendered inside AppLayout when a signed-in account opens a route its role
 * cannot use. The server still enforces every action; this is the UX guard.
 */
export default function AccessDenied() {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-full items-center justify-center bg-surface-container-low/60 p-6">
      <Card className="w-full max-w-lg p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-error/10 text-error">
          <ShieldAlert aria-hidden="true" className="h-7 w-7" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold text-on-surface">
          Access restricted
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-on-surface-variant">
          Your account role doesn't include this workspace area. If you believe
          this is a mistake, contact the research administrator.
        </p>
        <Button
          type="button"
          className="mt-6 rounded-full"
          onClick={() => navigate("/home")}
        >
          Back to workspace
        </Button>
      </Card>
    </div>
  );
}
