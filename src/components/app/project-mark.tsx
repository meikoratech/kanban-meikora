import { projectLogoUrl } from "@/lib/projects/logo";
import { cn } from "@/lib/utils";

/**
 * Marca do projeto: a logo, quando existe, ou o quadradinho com a cor do projeto.
 * Decorativa: o nome do projeto sempre aparece ao lado.
 */
const sizes = {
  sm: { logo: "size-4", dot: "size-2.5" },
  md: { logo: "size-5", dot: "size-3" },
  lg: { logo: "size-7 rounded-md", dot: "size-3" },
};

export function ProjectMark({
  color,
  logoPath,
  size = "sm",
  className,
}: {
  color: string | null;
  logoPath?: string | null;
  size?: keyof typeof sizes;
  className?: string;
}) {
  if (logoPath) {
    return (
      // A logo vem do Storage publico do Supabase; o otimizador do Next nao roda no Worker.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={projectLogoUrl(logoPath)}
        alt=""
        aria-hidden
        loading="lazy"
        className={cn("shrink-0 rounded-sm bg-muted object-cover", sizes[size].logo, className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn("shrink-0 rounded-sm bg-muted-foreground", sizes[size].dot, className)}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}
