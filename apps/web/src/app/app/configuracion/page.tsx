import Link from 'next/link';
import { Card, CardContent } from '@flowfinance/ui';
import { pushConfig } from '@/lib/push/send';
import {
  BellRing,
  Briefcase,
  ChevronRight,
  Compass,
  Download,
  Flag,
  HandCoins,
  Heart,
  Landmark,
  Mail,
  Plane,
  Receipt,
  Send,
  ShieldCheck,
  Sparkles,
  Tags,
  Target,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

/**
 * Menú de Configuración: aquí se cuelgan los aspectos de la app que el usuario puede personalizar (catálogos como las
 * categorías de gasto). Para sumar uno, agrega una entrada a SECCIONES y crea su pantalla en /app/configuracion/<ruta>.
 */
const SECCIONES: { href: string; title: string; description: string; icon: LucideIcon }[] = [
  {
    href: '/app/configuracion/seguridad',
    title: 'Seguridad',
    description: 'Cómo entras a tu cuenta y cómo la proteges.',
    icon: ShieldCheck,
  },
  {
    href: '/app/configuracion/mis-datos',
    title: 'Mis datos',
    description: 'Descarga una copia de todo lo que has registrado, o elimina tu cuenta.',
    icon: Download,
  },
  {
    href: '/app/configuracion/inteligencia-artificial',
    title: 'Inteligencia artificial',
    description: 'Qué datos se envían a la IA y cómo apagarla.',
    icon: Sparkles,
  },
  {
    href: '/app/configuracion/avisos',
    title: 'Avisos en el teléfono',
    description: 'Un aviso por la mañana si se acerca un pago o te toca cobrar.',
    icon: BellRing,
  },
  {
    href: '/app/configuracion/correos',
    title: 'Correos automáticos',
    description: 'Tu reporte mensual y el estado de cuenta que reciben quienes te deben.',
    icon: Mail,
  },
  {
    href: '/app/configuracion/categorias',
    title: 'Categorías de gasto',
    description: 'Agrega las tuyas, renómbralas y oculta las que no usas.',
    icon: Tags,
  },
  {
    href: '/app/configuracion/tipos-de-ingreso',
    title: 'Tipos de ingreso',
    description: 'Cómo clasificas lo que cobras. Agrega los tuyos y renombra los que ya hay.',
    icon: HandCoins,
  },
  {
    href: '/app/configuracion/bancos',
    title: 'Bancos',
    description: 'Los bancos de tus cuentas y tarjetas. Agrega una cooperativa o renombra uno.',
    icon: Landmark,
  },
  {
    href: '/app/configuracion/categorias-de-prestamo',
    title: 'Categorías de destino',
    description: 'Para qué se usó el dinero de un préstamo familiar. Agrega las tuyas y renombra las que ya hay.',
    icon: Target,
  },
  {
    href: '/app/configuracion/modalidades-de-entrega',
    title: 'Modalidades de entrega',
    description: 'Cómo entregas el dinero de un préstamo: efectivo, transferencia, tarjeta y las que agregues.',
    icon: Send,
  },
  {
    href: '/app/configuracion/contactos',
    title: 'Contactos',
    description: 'Tus deudores y acreedores de siempre. Regístralos una vez y elígelos al crear un préstamo o una deuda.',
    icon: Users,
  },
  {
    href: '/app/configuracion/parentescos',
    title: 'Parentescos',
    description: 'La relación con tus contactos: hermano/a, amigo/a, vecino/a. Agrega los tuyos.',
    icon: Heart,
  },
  {
    href: '/app/configuracion/tipos-de-meta',
    title: 'Tipos de meta',
    description: 'Para qué ahorras: fondo de emergencia, viaje, retiro. Agrega los tuyos y renombra los que ya hay.',
    icon: Flag,
  },
  {
    href: '/app/configuracion/tipos-de-activo',
    title: 'Tipos de activo',
    description: 'Lo que tienes y suma a tu patrimonio: bienes raíces, vehículo, colección. Agrega los tuyos.',
    icon: Briefcase,
  },
  {
    href: '/app/configuracion/tipos-de-deuda',
    title: 'Tipos de deuda',
    description: 'Cómo clasificas lo que debes, en deudas y pasivos: préstamo, hipoteca. Agrega los tuyos.',
    icon: Receipt,
  },
  {
    href: '/app/configuracion/categorias-de-viaje',
    title: 'Categorías de gasto de viaje',
    description: 'En qué gastas durante un viaje: transporte, hospedaje, comida. Agrega las tuyas y renombra las que ya hay.',
    icon: Plane,
  },
  {
    href: '/app/configuracion/tipos-de-espacio',
    title: 'Tipos de espacio compartido',
    description: 'Para qué es un espacio: pareja, familia, compañeros de cuarto. Agrega los tuyos y renombra los que ya hay.',
    icon: UsersRound,
  },
  {
    href: '/app/configuracion/preferencias-de-viaje',
    title: 'Preferencias de viaje',
    description: 'Lo que te gusta hacer al viajar: playas, museos, aventura. MiCartera las lee al armar tu itinerario.',
    icon: Compass,
  },
];

export default function ConfigurationPage() {
  const sections = pushConfig()
    ? SECCIONES
    : SECCIONES.filter((section) => section.href !== '/app/configuracion/avisos');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl">Configuración</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Personaliza las listas y opciones que usa la app. Lo que ya registraste no cambia.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {sections.map(({ href, title, description, icon: Icon }, i) => (
          <Link key={href} href={href} className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card
              className="animate-fade-in-up h-full transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-landing-terracotta/50"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <CardContent className="flex items-center gap-3 py-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-ff-blue/10">
                  <Icon className="h-5 w-5 text-ff-blue" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
