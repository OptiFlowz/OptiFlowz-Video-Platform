import type { ReactNode } from "react";

export function VideoSectionHeading({ icon, children, id, htmlFor, as: Heading = "h2" }: {
  icon: ReactNode; children: ReactNode; id?: string; htmlFor?: string; as?: "h2" | "h3" | "label";
}) {
  return <Heading className="videoSectionHeading" id={id} htmlFor={htmlFor}><span aria-hidden="true">{icon}</span>{children}</Heading>;
}
