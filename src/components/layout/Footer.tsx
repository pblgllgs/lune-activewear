import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronDown, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { EMAIL, LOCATION, SOCIAL } from "@/lib/constants";
import { CATEGORIES } from "@/lib/categories";
import { openCookiePreferences } from "@/lib/consent";
import { useContact } from "@/lib/use-contact";

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

const helpLinks = [
  { label: "Preguntas frecuentes", to: "/#preguntas" },
  { label: "Envíos y entregas", to: "/envios" },
  { label: "Cambios y devoluciones", to: "/cambios" },
  { label: "Guía de tallas", to: "/#preguntas" },
  { label: "Guías y consejos", to: "/guias" },
  { label: "Nosotros", to: "/nosotros" },
  { label: "Contacto", to: "/#contacto" },
  { label: "Términos y condiciones", to: "/terminos" },
  { label: "Política de datos", to: "/privacidad" },
];

function FooterAccordion({
  title,
  children,
  open,
  onToggle,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 text-left md:pointer-events-none"
        aria-expanded={open}
      >
        <h3 className="text-sm font-medium uppercase tracking-brand text-primary-foreground/60 sm:text-base">{title}</h3>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-primary-foreground/50 transition-transform md:hidden ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div className={`${open ? "mt-4 block" : "hidden"} md:mt-5 md:block`}>{children}</div>
    </div>
  );
}

export function Footer() {
  const [email, setEmail] = useState("");
  const [openSections, setOpenSections] = useState<string[]>([]);
  const { whatsappDisplay, whatsappUrl, whatsappLink } = useContact();

  const toggleSection = (section: string) =>
    setOpenSections((current) =>
      current.includes(section) ? current.filter((item) => item !== section) : [...current, section]
    );

  const handleNewsletter = (e: React.FormEvent) => {
    e.preventDefault();
    const text = `Hola Luné! Quiero recibir novedades y lanzamientos. Mi correo es: ${email}`;
    window.open(whatsappLink(text), "_blank", "noopener,noreferrer");
    setEmail("");
  };

  return (
    <footer className="bg-primary text-primary-foreground">
      <div className="container py-10 sm:py-12 md:py-16">
        <div className="grid grid-cols-1 gap-y-6 sm:gap-y-8 md:grid-cols-2 md:gap-12 lg:grid-cols-[1.5fr_1fr_1fr_1.3fr]">
          {/* Marca */}
          <div className="lg:col-span-1">
            <Link to="/" className="inline-flex flex-col leading-none">
              <span className="pl-[0.35em] font-display text-2xl font-semibold tracking-[0.35em]">
                LUNÉ
              </span>
              <span className="mt-1 pl-[0.45em] text-[8px] uppercase tracking-[0.45em] text-primary-foreground/60">
                Activewear
              </span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-primary-foreground/70 sm:mt-5">
              
            </p>
            <div className="mt-4 flex gap-2 sm:mt-6">
              <a
                href={SOCIAL.instagram}
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram de Luné"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-primary-foreground/25 transition hover:border-primary-foreground hover:bg-primary-foreground hover:text-primary"
              >
                <InstagramIcon className="h-4 w-4" />
              </a>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="WhatsApp de Luné"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-primary-foreground/25 transition hover:border-primary-foreground hover:bg-primary-foreground hover:text-primary"
              >
                <MessageCircle className="h-4 w-4" />
              </a>
            </div>
          </div>

          {/* Tienda */}
          <FooterAccordion
            title="Tienda"
            open={openSections.includes("tienda")}
            onToggle={() => toggleSection("tienda")}
          >
            <ul className="space-y-2.5 text-sm text-primary-foreground/80 sm:space-y-3">
              <li>
                <Link to="/tienda" className="transition hover:text-primary-foreground">
                  Ver todo
                </Link>
              </li>
              {CATEGORIES.map((cat) => (
                <li key={cat.id}>
                  <Link
                    to={`/categoria/${cat.id}`}
                    className="transition hover:text-primary-foreground"
                  >
                    {cat.label}
                  </Link>
                </li>
              ))}
            </ul>
          </FooterAccordion>

          {/* Ayuda */}
          <FooterAccordion
            title="Ayuda"
            open={openSections.includes("ayuda")}
            onToggle={() => toggleSection("ayuda")}
          >
            <ul className="space-y-2.5 text-sm text-primary-foreground/80 sm:space-y-3">
              {helpLinks.map((link) => (
                <li key={link.label}>
                  <Link to={link.to} className="transition hover:text-primary-foreground">
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={openCookiePreferences}
                  className="text-left transition hover:text-primary-foreground"
                >
                  Preferencias de cookies
                </button>
              </li>
            </ul>
          </FooterAccordion>

          {/* Contacto + newsletter */}
          <FooterAccordion
            title="Hablemos"
            className="lg:col-span-1"
            open={openSections.includes("hablemos")}
            onToggle={() => toggleSection("hablemos")}
          >
            <ul className="space-y-2.5 text-sm text-primary-foreground/80 sm:space-y-3">
              <li>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 transition hover:text-primary-foreground"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0" /> {whatsappDisplay}
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${EMAIL}`}
                  className="flex items-center gap-2 transition hover:text-primary-foreground"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" /> {EMAIL}
                </a>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 shrink-0" /> {LOCATION}
              </li>
            </ul>

            <h3 className="mt-5 text-sm font-medium uppercase tracking-brand text-primary-foreground/60 sm:mt-7 sm:text-base">
              Novedades
            </h3>
            <form onSubmit={handleNewsletter} className="mt-3 flex gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Tu correo"
                className="h-10 w-full min-w-0 rounded-md border border-primary-foreground/25 bg-transparent px-3 text-sm text-primary-foreground placeholder:text-primary-foreground/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-foreground/60"
              />
              <button
                type="submit"
                aria-label="Suscribirme a las novedades"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary-foreground text-primary transition hover:opacity-90"
              >
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </form>
            <p className="mt-2 text-[11px] text-primary-foreground/50">
              Lanzamientos y ofertas, directo a tu correo.
            </p>
          </FooterAccordion>
        </div>
      </div>

      <div className="border-t border-primary-foreground/15">
        <div className="container flex flex-col items-center justify-between gap-3 py-5 text-center text-[11px] text-primary-foreground/60 sm:flex-row sm:text-left">
          <p>© {new Date().getFullYear()} LUNÉ Activewear · Diseñado en Chillán, Chile</p>
          <div className="flex items-center gap-4">
            <p>Sporty · Feminine · Modern</p>
            <Link to="/admin" className="transition hover:text-primary-foreground">
              Administración
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
