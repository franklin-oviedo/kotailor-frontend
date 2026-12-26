import { DecimalPipe, NgOptimizedImage } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { RequestForm } from '../public-requests/request-form';
import { environment } from '../../environments/environment';

interface PublicPlan {
  code: string;
  monthlyUsdCents: number | null;
  annualUsdCents: number | null;
  administratorLimit: number | null;
  monthlyOrderLimit: number | null;
}

interface DisplayPlan { name: string; monthly: number; annual: number; users: number; orders: number; description: string }

function isPublicPlan(value: unknown): value is PublicPlan {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return typeof record['code'] === 'string'
    && ['monthlyUsdCents', 'annualUsdCents', 'administratorLimit', 'monthlyOrderLimit']
      .every((key) => record[key] === null || typeof record[key] === 'number');
}

@Component({
  selector: 'app-landing',
  imports: [DecimalPipe, NgOptimizedImage, RouterLink, RequestForm],
  templateUrl: './landing.html',
  styleUrls: ['./landing.scss', './landing-pricing.scss', './landing-motion.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Landing {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly plans = signal<DisplayPlan[]>(environment.subscriptionCatalogEnabled ? [] : [
    { name: 'Starter', monthly: 25, annual: 250, users: 2, orders: 50, description: 'Para organizar tu sastrería.' },
    { name: 'Professional', monthly: 50, annual: 500, users: 5, orders: 200, description: 'Equilibrio entre capacidad, producción y rentabilidad.' },
    { name: 'Business', monthly: 95, annual: 950, users: 15, orders: 500, description: 'Para una operación con mayor capacidad.' },
  ]);
  protected readonly plansLoading = signal(false);
  protected readonly plansError = signal(false);
  protected readonly starterUsers = computed(() => this.plans().find((plan) => plan.name === 'Starter')?.users);
  protected readonly twoMonthsSaved = computed(() => this.plans().length === 3
    && this.plans().every((plan) => plan.annual === plan.monthly * 10));
  protected readonly billingPeriod = signal<'monthly' | 'annual'>('monthly');
  protected readonly selectedPlan = signal<string | null>(null);
  protected readonly illustrativeRate = 62;

  constructor() { if (environment.subscriptionCatalogEnabled) this.loadPlans(); }

  protected loadPlans(): void {
    if (this.plansLoading()) return;
    this.plansLoading.set(true); this.plansError.set(false);
    this.http.get<unknown>('/api/subscription-plans').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        const descriptions = [
          { code: 'starter', name: 'Starter', description: 'Para organizar tu sastrería.' },
          { code: 'professional', name: 'Professional', description: 'Equilibrio entre capacidad, producción y rentabilidad.' },
          { code: 'business', name: 'Business', description: 'Para una operación con mayor capacidad.' },
        ];
        if (!result || typeof result !== 'object' || !('plans' in result) || !Array.isArray(result.plans)
          || result.plans.length !== 4 || !result.plans.every(isPublicPlan)
          || result.plans.filter((plan) => plan.code === 'enterprise' && plan.monthlyUsdCents === null
            && plan.annualUsdCents === null && plan.administratorLimit === null && plan.monthlyOrderLimit === null).length !== 1) {
          this.plansLoading.set(false); this.plansError.set(true); return;
        }
        const display: DisplayPlan[] = [];
        for (const definition of descriptions) {
          const matches = result.plans.filter((plan) => plan.code === definition.code);
          const plan = matches[0];
          if (matches.length !== 1 || !plan || plan.monthlyUsdCents === null || plan.annualUsdCents === null
            || plan.administratorLimit === null || plan.monthlyOrderLimit === null
            || ![plan.monthlyUsdCents, plan.annualUsdCents, plan.administratorLimit, plan.monthlyOrderLimit]
              .every((value) => Number.isSafeInteger(value) && value > 0)) {
            this.plansLoading.set(false); this.plansError.set(true); return;
          }
          display.push({ name: definition.name, description: definition.description, monthly: plan.monthlyUsdCents / 100,
            annual: plan.annualUsdCents / 100, users: plan.administratorLimit, orders: plan.monthlyOrderLimit });
        }
        this.plans.set(display); this.plansLoading.set(false);
      },
      error: () => { this.plansLoading.set(false); this.plansError.set(true); },
    });
  }

  protected selectPlan(name: string): void {
    const period = this.billingPeriod() === 'monthly' ? 'mensual' : 'anual';
    this.selectedPlan.set(name === 'Enterprise' ? name : `${name} (${period})`);
  }
  protected readonly features = [
    {
      title: 'Clientes y medidas',
      description:
        'Organiza las fichas de tus clientes, sus contornos por prenda y el historial de medidas verificadas.',
    },
    {
      title: 'Órdenes y producción',
      description:
        'Acompaña cada encargo por sus etapas, coordina las entregas y consulta la bitácora de cambios.',
    },
    {
      title: 'Agenda conectada',
      description:
        'Gestiona citas y conecta Google Calendar con una autorización independiente del inicio de sesión.',
    },
    {
      title: 'Pagos y cobros',
      description:
        'Registra abonos, pagos parciales y devoluciones. Consulta el saldo de cada documento y el acumulado del cliente.',
    },
    {
      title: 'Facturas con tu identidad',
      description:
        'Incluye nombre comercial, razón social, RNC, dirección, contacto, logo y sello. Configura el ITBIS de tu sastrería.',
    },
    {
      title: 'Resumen ejecutivo',
      description:
        'Consulta ingresos, saldos pendientes y producción con filtros por fecha, cliente y estado.',
    },
  ];
  protected readonly steps = [
    {
      title: 'Solicita tu acceso',
      description:
        'Solicita el acceso desde la página de inicio de sesión. Un administrador revisará tu solicitud y podrá enviarte una invitación.',
    },
    {
      title: 'Accede con Google',
      description:
        'Utiliza tu cuenta autorizada, sin crear otra contraseña. Selecciona tu sastrería si perteneces a más de una.',
    },
    {
      title: 'Organiza tu operación',
      description:
        'Configura tu identidad fiscal y comienza a gestionar clientes, medidas, encargos, citas y cobros.',
    },
  ];
  protected readonly questions = [
    {
      title: '¿Puedo crear una cuenta sin invitación?',
      answer:
        'El acceso a las sastrerías requiere una invitación o autorización de un administrador. Los clientes reciben su enlace de vinculación de la sastrería que los atiende.',
    },
    {
      title: '¿Google Calendar es obligatorio?',
      answer:
        'No. El acceso utiliza únicamente Google para verificar tu identidad. Conectar un calendario es opcional y requiere una autorización adicional desde la agenda.',
    },
    {
      title: '¿Qué pasa si cambio los datos de mi sastrería?',
      answer:
        'Las nuevas emisiones utilizan la configuración fiscal vigente. Las facturas ya emitidas conservan los datos, el logo y el sello que se guardaron al emitirlas.',
    },
  ];
}
