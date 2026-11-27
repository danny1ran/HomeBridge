import { lazy, Suspense, type ComponentProps } from "react";
import { Loading } from "./lib";

const Map = lazy(() =>
  import("./property-map").then((module) => ({ default: module.PropertyMap })),
);

export function PropertyMap(props: ComponentProps<typeof Map>) {
  return (
    <Suspense fallback={<Loading />}>
      <Map {...props} />
    </Suspense>
  );
}
