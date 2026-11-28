/* Review N3 (feat/hero-tod): the root loader resolves the hero pack once per
   document. Its shouldRevalidate keeps that data for the whole visit: a
   search-param change, a same-URL navigation and an action's revalidation
   do not re-run it, and the hero player (HeroMount) is never unmounted or
   remounted by them. The control run (React Router's default) shows the
   same navigations DO re-run a root loader without it. */
import { render, waitFor } from "@testing-library/react";
import { act, useEffect } from "react";
import {
  createMemoryRouter,
  Outlet,
  RouterProvider,
  type ShouldRevalidateFunction,
} from "react-router";

import { SceneShell } from "~/components/scene/scene-shell";
import { DEFAULT_FEATURES } from "~/features";
import { FALLBACK_HERO_PACK } from "~/scene/hero-packs";

const life = vi.hoisted(() => ({ mounts: 0, unmounts: 0 }));
vi.mock("~/components/scene/hero-mount", () => ({
  HeroMount: () => {
    useEffect(() => {
      life.mounts++;
      return () => {
        life.unmounts++;
      };
    }, []);
    return null;
  },
}));
vi.mock("~/server/scene-config.server", () => ({
  sceneDepsFromEnv: () => {
    throw new Error("the root loader is not called in this test");
  },
}));

const { shouldRevalidate } = await import("./root");

async function visit(revalidate: ShouldRevalidateFunction | undefined) {
  let loads = 0;
  const router = createMemoryRouter(
    [
      {
        id: "root",
        path: "/",
        loader: () => {
          loads++;
          return {
            features: DEFAULT_FEATURES,
            heroPack: FALLBACK_HERO_PACK.id,
          };
        },
        ...(revalidate ? { shouldRevalidate: revalidate } : {}),
        element: <Outlet />,
        children: [
          {
            index: true,
            element: <SceneShell motion />,
            action: async () => ({ ok: true }),
          },
        ],
      },
    ],
    { initialEntries: ["/"] },
  );
  const { unmount } = render(<RouterProvider router={router} />);
  await waitFor(() => expect(router.state.initialized).toBe(true));
  const go = async (...args: Parameters<typeof router.navigate>) => {
    await act(async () => {
      await router.navigate(...args);
    });
  };
  return {
    router,
    loads: () => loads,
    go,
    cleanup: unmount,
  };
}

const NAVS = async (v: Awaited<ReturnType<typeof visit>>) => {
  await v.go("/?tab=1"); // search-param change
  await v.go("/?tab=2");
  await v.go("/?tab=2"); // same-URL navigation
  const formData = new FormData();
  formData.set("x", "1");
  // An action on the index route (?index), then its revalidation.
  await v.go("/?index&tab=2", { formMethod: "post", formData });
};

beforeEach(() => {
  life.mounts = 0;
  life.unmounts = 0;
});

describe("root shouldRevalidate (review N3)", () => {
  it("is a function that always says no", () => {
    expect(
      shouldRevalidate({
        defaultShouldRevalidate: true,
      } as Parameters<ShouldRevalidateFunction>[0]),
    ).toBe(false);
  });

  it("search params, same-URL and post-action navigations never re-run the root loader", async () => {
    const v = await visit(shouldRevalidate);
    expect(v.loads()).toBe(1);
    expect(life.mounts).toBe(1);
    await NAVS(v);
    expect(v.router.state.location.search).toBe("?index&tab=2");
    expect(Object.values(v.router.state.actionData ?? {})).toEqual([
      { ok: true },
    ]);
    expect(v.loads()).toBe(1);
    // The hero player stayed mounted throughout.
    expect(life.mounts).toBe(1);
    expect(life.unmounts).toBe(0);
    v.cleanup();
  });

  it("control: without it, the same navigations re-run the root loader", async () => {
    const v = await visit(undefined);
    expect(v.loads()).toBe(1);
    await NAVS(v);
    expect(Object.values(v.router.state.actionData ?? {})).toEqual([
      { ok: true },
    ]);
    expect(v.loads()).toBe(5); // initial + 3 navigations + the action
    v.cleanup();
  });
});
