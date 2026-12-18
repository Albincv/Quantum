import Image from "next/image";
import { cn } from "cn";
import { avatarUrl } from "@/lib/data";

export function UserAvatar({
  avatar,
  alt,
  size = 32,
  className,
}: {
  avatar?: string | null;
  alt: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative inline-block shrink-0 overflow-hidden rounded-full bg-raised ring-1 ring-white/15",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <Image
        src={avatarUrl(avatar)}
        alt={alt}
        fill
        sizes={`${size}px`}
        className="object-cover"
      />
    </span>
  );
}
