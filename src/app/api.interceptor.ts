import { HttpInterceptorFn } from '@angular/common/http';
import { environment } from '../environments/environment';

export function apiUrl(path: string): string {
  return `${environment.apiBaseUrl}${path}`;
}

export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/')) return next(request);

  return next(request.clone({
    url: apiUrl(request.url),
    withCredentials: true,
  }));
};
