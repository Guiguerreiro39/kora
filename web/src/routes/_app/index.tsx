import { createFileRoute } from "@tanstack/react-router";
import { UserCheck } from "lucide-react";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";

export const Route = createFileRoute("/_app/")({
  component: DashboardPage,
});

function DashboardPage() {
  const { user } = Route.useRouteContext();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Top Welcome Section */}
      <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-foreground text-3xl font-bold tracking-tight">
              tanstack-open-api
            </h1>
            {user.role && (
              <Badge className="text-xs font-bold uppercase" variant="outline">
                {user.role}
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground mt-1 text-sm">
            Welcome back,{" "}
            <span className="text-foreground font-semibold">{user.name || user.email}</span>!
            Authenticated workspace overview.
          </p>
        </div>
      </div>

      {/* Profile Overview Card */}
      <Card className="shadow-tactile">
        <CardHeader className="flex flex-row items-center gap-4 space-y-0">
          <div className="bg-primary/10 text-primary flex size-12 items-center justify-center rounded-2xl">
            <UserCheck className="size-6" />
          </div>
          <div>
            <CardTitle className="text-lg">User Profile</CardTitle>
            <CardDescription>Your authenticated Better Auth session details</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="border-outline-variant/40 bg-surface-container-lowest rounded-xl border p-4">
            <span className="text-muted-foreground text-xs font-medium">Full Name</span>
            <p className="text-foreground mt-1 font-semibold">{user.name || "N/A"}</p>
          </div>
          <div className="border-outline-variant/40 bg-surface-container-lowest rounded-xl border p-4">
            <span className="text-muted-foreground text-xs font-medium">Email Address</span>
            <p className="text-foreground mt-1 font-semibold">{user.email}</p>
          </div>
          <div className="border-outline-variant/40 bg-surface-container-lowest rounded-xl border p-4">
            <span className="text-muted-foreground text-xs font-medium">Role</span>
            <p className="text-foreground mt-1 font-semibold capitalize">{user.role || "viewer"}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
