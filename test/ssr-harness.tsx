/* Test-only harness (imported by *.test.tsx only): renders a route tree the
   way the server does (static handler + renderToString, root loader data
   included) and hydrates that HTML the way entry.client does. Used by the
   time-of-day tests to prove the hero markup is the same at every phase
   and that hydration never mismatches. */
import type { ReactNode } from "react";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  createMemoryRouter,
  createStaticHandler,
  createStaticRouter,
  RouterProvider,
  StaticRouterProvider,
} from "react-router";

// React's act() needs this flag outside a jest-like environment.
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

export interface HarnessRoute {
  path: string;
  element: ReactNode;
}

const routesFor = (rootData: unknown, pages: HarnessRoute[]) => [
  {
    id: "root",
    path: "/",
    loader: () => rootData,
    children: pages.map((p) =>
      p.path === "/"
        ? { index: true, element: p.element }
        : { path: p.path.slice(1), element: p.element },
    ),
  },
];

/** Server render of `url` with the given root loader data. */
export async function ssr(
  url: string,
  rootData: unknown,
  pages: HarnessRoute[],
): Promise<{ html: string; loaderData: Record<string, unknown> }> {
  const { query, dataRoutes } = createStaticHandler(routesFor(rootData, pages));
  const ctx = await query(new Request(`http://localhost${url}`));
  if (ctx instanceof Response) throw new Error("unexpected redirect");
  const router = createStaticRouter(dataRoutes, ctx);
  const html = renderToString(
    <StaticRouterProvider router={router} context={ctx} hydrate={false} />,
  );
  return { html, loaderData: ctx.loaderData };
}

/** Hydrates server HTML; returns the hydration errors React reported. */
export async function hydrate(
  url: string,
  rootData: unknown,
  pages: HarnessRoute[],
  serverHtml: string,
  loaderData: Record<string, unknown>,
) {
  const container = document.createElement("div");
  container.innerHTML = serverHtml;
  document.body.appendChild(container);
  const errors: unknown[] = [];
  const router = createMemoryRouter(routesFor(rootData, pages), {
    initialEntries: [url],
    hydrationData: { loaderData },
  });
  const root = await act(async () =>
    hydrateRoot(container, <RouterProvider router={router} />, {
      onRecoverableError: (e) => errors.push(e),
    }),
  );
  return {
    container,
    errors,
    cleanup: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}
