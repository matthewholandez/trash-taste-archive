// Design-runtime shim for next/image — renders a plain <img> so components
// render standalone in claude.ai/design (Next's image optimizer/loader isn't
// available there). Drops Next-only props that a raw <img> rejects.
import * as React from "react";

type ImageProps = {
  src: string | { src: string };
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  priority?: boolean;
  sizes?: string;
  quality?: number;
  fill?: boolean;
  placeholder?: string;
  blurDataURL?: string;
  loader?: unknown;
  loading?: "lazy" | "eager";
  [key: string]: unknown;
};

export default function Image({
  src,
  priority: _priority,
  quality: _quality,
  fill,
  placeholder: _placeholder,
  blurDataURL: _blurDataURL,
  loader: _loader,
  style,
  ...rest
}: ImageProps) {
  const url = typeof src === "string" ? src : src?.src ?? "";
  const fillStyle = fill
    ? { position: "absolute" as const, inset: 0, width: "100%", height: "100%", objectFit: "cover" as const }
    : undefined;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} style={{ ...fillStyle, ...(style as object) }} {...rest} />
  );
}
