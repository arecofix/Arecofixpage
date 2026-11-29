import {
  Component,
  inject,
  OnInit,
  OnDestroy,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';
import { AuthService } from '@app/core/services/auth.service';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import {
  ReactiveFormsModule,
  FormBuilder,
  Validators,
  FormGroup,
  AbstractControl,
  ValidationErrors,
} from '@angular/forms';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { HydrationPreserveDirective } from '@app/shared/directives/hydration-preserve.directive';

@Component({
  selector: 'app-register',
  templateUrl: './register.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush, // Mejor rendimiento
  imports: [ReactiveFormsModule, RouterLink, CommonModule, HydrationPreserveDirective],
})
export class RegisterComponent implements OnInit, OnDestroy {
  form: FormGroup;
  loading = false;
  error = '';
  success = '';
  showPassword = false;
  showConfirmPassword = false;
  agreedToTerms = false;
  returnUrl = '';

  // Estado para la barra de fuerza de la contraseña (Evita calcular en el HTML)
  passwordStrength = {
    text: '',
    colorClass: '',
    widthClass: 'w-0',
  };

  passwordStrengthRequirements = {
    hasUpperCase: false,
    hasLowerCase: false,
    hasNumeric: false,
    hasSpecialChar: false,
  };

  currentYear = new Date().getFullYear();
  socialLoading: { [key: string]: boolean } = {
    google: false,
    github: false,
    facebook: false,
  };

  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef); // Para actualizar la vista con OnPush
  private destroy$ = new Subject<void>();

  constructor() {
    this.form = this.fb.group(
      {
        first_name: ['', [Validators.required, Validators.minLength(2)]],
        last_name: ['', [Validators.required, Validators.minLength(2)]],
        email: ['', [Validators.required, Validators.email]],
        phone: ['', [Validators.required, Validators.pattern(/^[0-9\-\+\s\(\)]+$/)]],
        password: [
          '',
          [
            Validators.required,
            Validators.minLength(8),
            this.passwordStrengthValidator,
          ],
        ],
        confirmPassword: ['', [Validators.required]],
        referral_code: [''],
        terms: [false, [Validators.requiredTrue]],
      },
      { validators: this.passwordMatchValidator },
    );
  }

  ngOnInit() {
    this.returnUrl = this.route.snapshot.queryParams['returnUrl'] || '';
    if (typeof window !== 'undefined') {
      localStorage.setItem('arecofix_return_url', this.returnUrl);
    }

    // Redirigir si ya está logueado
    this.authService.authState$
      .pipe(takeUntil(this.destroy$))
      .subscribe((state) => {
        if (state.user) {
          this.router.navigateByUrl(this.returnUrl || '/');
        }
      });

    // Actualizar medidor de contraseña
    this.password?.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.updatePasswordStrength();
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // Getters
  get first_name() { return this.form.get('first_name'); }
  get last_name() { return this.form.get('last_name'); }
  get email() { return this.form.get('email'); }
  get phone() { return this.form.get('phone'); }
  get password() { return this.form.get('password'); }
  get confirmPassword() { return this.form.get('confirmPassword'); }
  get terms() { return this.form.get('terms'); }

  updatePasswordStrength() {
    const value = this.password?.value || '';
    this.passwordStrengthRequirements = {
      hasUpperCase: /[A-Z]/.test(value),
      hasLowerCase: /[a-z]/.test(value),
      hasNumeric: /[0-9]/.test(value),
      hasSpecialChar: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(value),
    };

    const score = Object.values(this.passwordStrengthRequirements).filter(Boolean).length;

    // Mapeo de colores según la guía de estilos Arecofix
    if (score < 2) {
      this.passwordStrength = { text: 'Débil', colorClass: 'text-[#AB4948]', widthClass: 'w-1/4 bg-[#AB4948]' };
    } else if (score < 3) {
      this.passwordStrength = { text: 'Media', colorClass: 'text-yellow-500', widthClass: 'w-2/4 bg-yellow-500' };
    } else if (score < 4) {
      this.passwordStrength = { text: 'Fuerte', colorClass: 'text-[#4CAA47]', widthClass: 'w-3/4 bg-[#4CAA47]' };
    } else {
      this.passwordStrength = { text: 'Muy Fuerte', colorClass: 'text-[#61D95B]', widthClass: 'w-full bg-[#61D95B]' };
    }
  }

  // Validadores
  passwordStrengthValidator(control: AbstractControl): ValidationErrors | null {
    const value = control.value;
    if (!value) return null;

    const hasUpperCase = /[A-Z]/.test(value);
    const hasLowerCase = /[a-z]/.test(value);
    const hasNumeric = /[0-9]/.test(value);
    const hasSpecialChar = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(value);

    const passwordValid = hasUpperCase && hasLowerCase && hasNumeric && hasSpecialChar;

    if (!passwordValid) {
      return {
        passwordStrength: { hasUpperCase, hasLowerCase, hasNumeric, hasSpecialChar },
      };
    }
    return null;
  }

  passwordMatchValidator(group: AbstractControl): ValidationErrors | null {
    const password = group.get('password');
    const confirmPassword = group.get('confirmPassword');
    if (!password || !confirmPassword) return null;
    return password.value === confirmPassword.value ? null : { passwordMismatch: true };
  }

  async handleRegister() {
    this.error = '';
    this.success = '';

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error = 'Por favor completa correctamente todos los campos.';
      this.cdr.markForCheck();
      return;
    }

    this.loading = true;
    this.cdr.markForCheck();

    const { email, password, first_name, last_name, phone, referral_code } = this.form.value;

    try {
      const res = await this.authService.signUp(email, password, {
        first_name,
        last_name,
        phone,
        display_name: `${first_name} ${last_name}`,
      });

      if (res.error) {
        this.error = this.parseAuthError(res.error);
        this.loading = false;
        this.cdr.markForCheck();
        return;
      }

      this.success = res.data?.user
        ? '¡Cuenta creada exitosamente! Redirigiendo...'
        : 'Te enviamos un enlace de acceso por correo. Revisa tu bandeja de entrada para confirmar tu cuenta.';

      this.cdr.markForCheck();

      // Procesar referido si existe
      if (referral_code?.trim() && res.data?.user) {
        try {
          const supabase = this.authService.getSupabaseClient();
          await supabase.rpc('apply_referral', {
            new_user_id: res.data.user.id,
            ref_code: referral_code.trim(),
          });
        } catch (rpcErr) {
          console.error('Error aplicando código de referido:', rpcErr);
        }
      }

      // Redirigir después de un breve delay
      setTimeout(async () => {
        this.loading = false;
        if (this.returnUrl) {
          await this.router.navigate(['/login'], { queryParams: { returnUrl: this.returnUrl } });
        } else {
          await this.router.navigate(['/login']);
        }
      }, 2000);

    } catch (err) {
      this.loading = false;
      this.error = 'Error al crear la cuenta. Intenta nuevamente.';
      console.error('Registration error:', err);
      this.cdr.markForCheck();
    }
  }

  async handleGoogleLogin() {
    this.error = '';
    this.socialLoading['google'] = true;
    this.cdr.markForCheck();
    try {
      const res = await this.authService.signInWithGoogle();
      if (res.error) this.error = this.parseAuthError(res.error);
    } catch (err) {
      this.error = 'Error al iniciar sesión con Google.';
      console.error(err);
    } finally {
      this.socialLoading['google'] = false;
      this.cdr.markForCheck();
    }
  }

  async loginWithFacebook() {
    this.error = '';
    this.socialLoading['facebook'] = true;
    this.cdr.markForCheck();
    try {
      const res = await this.authService.signInWithFacebook();
      if (res.error) this.error = this.parseAuthError(res.error);
    } catch (err) {
      this.error = 'Error al iniciar sesión con Facebook.';
      console.error(err);
    } finally {
      this.socialLoading['facebook'] = false;
      this.cdr.markForCheck();
    }
  }

  async loginWithGithub() {
    this.error = '';
    this.socialLoading['github'] = true;
    this.cdr.markForCheck();
    try {
      const res = await this.authService.signInWithGithub();
      if (res.error) this.error = this.parseAuthError(res.error);
    } catch (err) {
      this.error = 'Error al iniciar sesión con GitHub.';
      console.error(err);
    } finally {
      this.socialLoading['github'] = false;
      this.cdr.markForCheck();
    }
  }

  togglePasswordVisibility() { this.showPassword = !this.showPassword; }
  toggleConfirmPasswordVisibility() { this.showConfirmPassword = !this.showConfirmPassword; }

  private parseAuthError(error: any): string {
    const errorMsg = error?.message || error || '';
    const errorMap: { [key: string]: string } = {
      'User already registered': 'Este email ya está registrado.',
      'Weak password': 'La contraseña no es lo suficientemente segura.',
      'Invalid email': 'Por favor ingresa un email válido.',
      'Email already exists': 'Este email ya está registrado.',
      'Database error saving new user': 'Este email ya está registrado. Intentá iniciar sesión.',
      'duplicate key value violates unique constraint': 'Este email ya está registrado. Intentá iniciar sesión.',
      'unexpected_failure': 'Este email ya está registrado. Intentá iniciar sesión.',
    };

    for (const [key, value] of Object.entries(errorMap)) {
      if (typeof errorMsg === 'string' && errorMsg.toLowerCase().includes(key.toLowerCase())) {
        return value;
      }
    }
    return typeof errorMsg === 'string' ? errorMsg : 'Error al crear la cuenta.';
  }
}