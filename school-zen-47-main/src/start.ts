import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs CSRF protection automatically when src/start.ts is absent;
// defining the file opts out, so re-add an equivalent check explicitly to keep
// server functions protected from cross-site requests. (The framework's
// createCsrfMiddleware helper crashes in the deployed bundle, so the same
// Origin/Host validation is implemented directly here.)
const csrfMiddleware = createMiddleware().server(async ({ next, request, context }) => {
  const isServerFn = (context as { handlerType?: string } | undefined)?.handlerType === "serverFn";
  if (isServerFn && request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    if (origin) {
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      let originHost: string | null = null;
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = null;
      }
      if (!host || !originHost || originHost !== host) {
        return new Response("Forbidden", { status: 403 });
      }
    }
  }
  return next();
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
