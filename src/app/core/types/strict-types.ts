/**
 * Strict Types for Type Safety
 * Replaces all 'any' usage with proper interfaces
 */

// Domain Types
export interface Tenant {
  id: string;
  name: string;
  slug: string;
  database: {
    schema: string;
  };
  isMain: boolean;
  settings?: Record<string, unknown>;
  subscription_status?: 'active' | 'moroso' | 'cancelado' | 'suspendido';
  // Mercado Libre integration
  ml_access_token?: string;
  ml_refresh_token?: string;
  ml_user_id?: string;
  ml_markup_percentage?: number;
  ml_expires_in?: number;
  ml_token_updated_at?: string;
  // WhatsApp Meta Cloud API
  whatsapp_access_token?: string;
  whatsapp_phone_id?: string;
  whatsapp_business_account_id?: string;
  whatsapp_enabled?: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: string;
  tenant_id?: string;
  branch_id?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  notes?: string;
  is_guest?: boolean;
}

export interface CourseData {
  title: string;
  description: string;
  duration: string;
  schedule: string;
  level: string;
  price: number;
  sale_price?: number;
  image_url: string;
  instructor_name?: string;
  is_active?: boolean;
}

export interface ModuleData {
  id?: string;
  title: string;
  description: string;
  order: number;
  course_id?: string;
}

// API Response Types
export interface ApiResponse<T> {
  data: T;
  error?: {
    message: string;
    code?: string;
    details?: unknown;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  count: number;
  page: number;
  totalPages: number;
}

// Form Types
export interface ContactForm {
  name: string;
  email: string;
  phone?: string;
  message: string;
  subject?: string;
}

export interface ProjectData {
  id: string;
  title: string;
  description: string;
  images: string[];
  category: string;
  featured: boolean;
  order: number;
}

// Type Guards
function isRecord(obj: unknown): obj is Record<string, unknown> {
  return typeof obj === 'object' && obj !== null;
}

export function isValidTenant(obj: unknown): obj is Tenant {
  if (!isRecord(obj)) return false;
  return (
    'database' in obj &&
    'isMain' in obj &&
    typeof obj['id'] === 'string' &&
    typeof obj['name'] === 'string' &&
    typeof obj['slug'] === 'string'
  );
}

export function isValidUserProfile(obj: unknown): obj is UserProfile {
  if (!isRecord(obj)) return false;
  return (
    typeof obj['id'] === 'string' &&
    typeof obj['email'] === 'string' &&
    typeof obj['name'] === 'string' &&
    typeof obj['role'] === 'string'
  );
}

export function isValidContactForm(obj: unknown): obj is ContactForm {
  if (!isRecord(obj)) return false;
  return (
    typeof obj['name'] === 'string' &&
    typeof obj['email'] === 'string' &&
    typeof obj['message'] === 'string'
  );
}
