import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

type RequestKind = 'access' | 'information';

@Component({
  selector: 'app-request-form',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './request-form.html',
  styleUrl: './request-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestForm implements OnInit {
  readonly kind = input.required<RequestKind>();
  readonly planInterest = input<string | null>(null);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly saving = signal(false);
  protected readonly sent = signal(false);
  protected readonly confirmationSent = signal(false);
  protected readonly error = signal('');
  protected readonly form = new FormGroup({
    workshopName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(200), Validators.pattern(/^[^\r\n]*\S[^\r\n]*$/)] }),
    contactName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(200), Validators.pattern(/^[^\r\n]*\S[^\r\n]*$/)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(7), Validators.maxLength(30), Validators.pattern(/^[+\d\s().-]+$/)] }),
    address: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(5), Validators.maxLength(300), Validators.pattern(/^[^\r\n]*\S[^\r\n]*$/)] }),
    message: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(5), Validators.maxLength(2000), Validators.pattern(/[\s\S]*\S[\s\S]*/)] }),
  });

  ngOnInit(): void {
    if (this.kind() === 'access') this.form.controls.message.disable();
    else {
      this.form.controls.workshopName.disable();
      this.form.controls.address.disable();
    }
  }

  protected submit(): void {
    if (this.saving()) return;
    for (const control of Object.values(this.form.controls)) control.setValue(control.value.trim());
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.error.set('Revisa los campos indicados antes de enviar.');
      return;
    }
    const value = this.form.getRawValue();
    const message = this.planInterest() && this.kind() === 'information'
      ? `Consulta sobre ${this.planInterest()}.\n${value.message}` : value.message;
    if (this.kind() === 'information' && message.length > 2000) {
      this.error.set('La consulta, incluido el plan seleccionado, no puede superar 2000 caracteres.');
      return;
    }
    const body = this.kind() === 'access'
      ? { kind: 'access', workshopName: value.workshopName, contactName: value.contactName, email: value.email, phone: value.phone, address: value.address }
      : { kind: 'information', contactName: value.contactName, email: value.email, phone: value.phone, message };
    this.error.set('');
    this.saving.set(true);
    this.http.post<{ sent: boolean; confirmationSent: boolean }>('/api/public/requests', body)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.saving.set(false);
          if (result.sent === true) {
            this.confirmationSent.set(result.confirmationSent === true);
            this.sent.set(true);
          }
          else this.error.set('No pudimos confirmar el envío. Consulta con nosotros antes de reenviar.');
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.error.set(error instanceof HttpErrorResponse && error.status === 429
            ? 'Se han realizado demasiados intentos. Espera un momento antes de volver a intentarlo.'
            : error instanceof HttpErrorResponse && error.status === 400
              ? 'Revisa que los datos sean válidos e inténtalo de nuevo.'
              : 'No pudimos confirmar el envío. Consulta con nosotros antes de reenviar.');
        },
      });
  }

  protected reset(): void {
    this.form.reset();
    this.sent.set(false);
    this.confirmationSent.set(false);
    this.error.set('');
  }
}
