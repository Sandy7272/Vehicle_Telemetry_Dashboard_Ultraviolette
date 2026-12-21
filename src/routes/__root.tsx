import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AppShell } from "@/components/shell/app-shell";
import { LogoMark } from "@/components/common/ui-kit";

const BTN =
  "inline-flex h-9 items-center justify-center rounded-lg px-3.5 text-[14px] font-medium transition-colors duration-150";

function FullScreenMessage(props: {
  code?: string;
  title: string;
  message: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-surface p-8 text-center">
        <span className="mx-auto flex w-fit items-center gap-2">
          <LogoMark />
          <span className="font-wordmark text-[13px] text-foreground">Motor Lab</span>
        </span>
        {props.code && <p className="num mt-6 text-[13px] text-dim">{props.code}</p>}
        <h1
          className={
            props.code
              ? "mt-1 text-[26px] font-semibold tracking-[-0.02em] text-foreground"
              : "mt-6 text-[26px] font-semibold tracking-[-0.02em] text-foreground"
          }
        >
          {props.title}
        </h1>
        <p className="mt-2 text-[14px] leading-5 text-muted-foreground">{props.message}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">{props.children}</div>
      </div>
    </div>
  );
}

function NotFoundComponent() {
  return (
    <FullScreenMessage
      code="404"
      title="Page not found"
      message="This page doesn't exist or has moved. Your loaded data is still in this browser tab."
    >
      <Link
        to="/"
        className={`${BTN} bg-primary font-semibold text-primary-foreground hover:bg-primary-hover`}
      >
        Go to Ride Overview
      </Link>
    </FullScreenMessage>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <FullScreenMessage
      title="This page didn't load"
      message="Something went wrong while rendering it. Try again, or go back to the overview."
    >
      <button
        type="button"
        onClick={() => {
          router.invalidate();
          reset();
        }}
        className={`${BTN} bg-primary font-semibold text-primary-foreground hover:bg-primary-hover`}
      >
        Try again
      </button>
      <a
        href="/"
        className={`${BTN} border border-border-strong bg-surface text-foreground hover:bg-surface-2`}
      >
        Go to Ride Overview
      </a>
    </FullScreenMessage>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Motor Lab · Telemetry Explorer" },
      {
        name: "description",
        content:
          "Explore recorded electric-motorcycle ride telemetry: synchronized charts, rule-based events, ride comparison, map replay and a grounded AI assistant. Synthetic data demo.",
      },
      { name: "theme-color", content: "#0b1017" },
      { property: "og:title", content: "Motor Lab · Telemetry Explorer" },
      {
        property: "og:description",
        content:
          "Vehicle telemetry explorer running on synthetic demo data. Not an official product.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600&family=Geist:wght@400;500;600;700&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "alternate icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <AppShell>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
      </AppShell>
    </QueryClientProvider>
  );
}
