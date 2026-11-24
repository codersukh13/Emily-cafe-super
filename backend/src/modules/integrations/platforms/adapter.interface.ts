export interface NormalizedOrderItem {
  name: string;
  quantity: number;
  price: number;
  menuItemId?: string;
  variantId?: string;
  instructions?: string;
}

export interface NormalizedCustomer {
  name: string;
  phone?: string;
  address?: string;
}

export interface NormalizedOrder {
  platform: 'ZOMATO' | 'SWIGGY';
  externalOrderId: string;
  branchId: string;
  customer: NormalizedCustomer;
  items: NormalizedOrderItem[];
  itemTotal: number;
  packagingCharge: number;
  deliveryCharge: number;
  taxes: number;
  discount: number;
  grandTotal: number;
  platformCommission: number;
  orderTime: Date;
  rawPayload: any;
}

export interface PlatformAdapter {
  platform: 'ZOMATO' | 'SWIGGY';
  parseOrder(branchId: string, payload: any): NormalizedOrder;
  formatMenuForSync(menuItems: any[]): any;
}

