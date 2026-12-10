/* eslint-disable */
/* tslint:disable */

export interface ProductSpecification {
  weight?: number;
  dimensions?: {
    length?: number;
    width?: number;
    height?: number;
  };
  color?: string;
  colors?: string | string[];
  quality?: string;
  material?: string;
  warranty?: string;
  features?: string[];
  technical_details?: Record<string, string | number | boolean>;
  [key: string]: any;
}

export interface ProductsResponse {
  first: number;
  prev?: number;
  next?: number;
  last: number;
  pages: number;
  items: number;
  data: Product[];
}

export interface Product {
  id: string;
  sku?: string | null;
  name: string;
  slug: string;
  description?: string | null;
  price: number;
  retail_price?: number | null;
  sale_price?: number | null;
  stock?: number;
  min_stock_alert?: number;
  category_id?: string | null;
  brand_id?: string | null;
  model_id?: string | null;
  image_url?: string | null;
  gallery_urls?: string[]; // array of strings (text[])
  specifications?: ProductSpecification; // jsonb
  featured?: boolean; // map to 'is_featured' but typically used as 'featured' in frontend, maybe both
  is_featured?: boolean;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
  barcode?: string | null;
  currency?: string;
  convertedPrice?: number;
  tenant_id?: string;
  is_global?: boolean;
  deleted_at?: string | null;
  branch_id?: string | null;
  // properties for strategic UI and joins:
  category_name?: string | null;
  discount_percentage?: number | null;
  category?: { id: string; name: string; slug: string } | null;
  // some properties kept for backwards compatibility in UI:
  regular_price?: number;
  
  // SEO fields
  meta_title?: string | null;
  meta_description?: string | null;
  og_image?: string | null;
}

export type PageNumber = number;
export type PageSize = number;

export interface ProductsParams extends Partial<Product> {
  _page?: PageNumber;
  _per_page?: PageSize;
  _sort?: string;
  _order?: 'asc' | 'desc';
  category_ids?: string[];
  min_price?: number;
  max_price?: number;
  q?: string;
  ids?: string[];
  include_inactive?: boolean;
  minimal?: boolean;
  /** Use the public aggregate stock RPC instead of embedding raw stock rows. */
  public_stock?: boolean;
  stock_status?: 'all' | 'low_stock' | 'out_of_stock';
  is_paginated?: boolean;
  completeness_filter?: 'all' | 'missing_image' | 'missing_desc' | 'missing_seo' | 'missing_codes' | 'active' | 'inactive';
}
