// Design-runtime shim for next/link — renders a plain anchor so components
// that navigate with <Link> render standalone in claude.ai/design (there is
// no Next.js router in the design runtime).
import * as React from "react";

type LinkProps = {
  href: string | { pathname?: string };
  children?: React.ReactNode;
  className?: string;
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
  shallow?: boolean;
  passHref?: boolean;
  [key: string]: unknown;
};

export default function Link({
  href,
  children,
  prefetch: _prefetch,
  replace: _replace,
  scroll: _scroll,
  shallow: _shallow,
  passHref: _passHref,
  ...rest
}: LinkProps) {
  const url = typeof href === "string" ? href : href?.pathname ?? "#";
  return (
    <a href={url} {...rest}>
      {children}
    </a>
  );
}
