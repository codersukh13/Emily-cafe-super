import { NormalizedOrder, NormalizedOrderItem, PlatformAdapter } from './adapter.interface';

export class ZomatoAdapter implements PlatformAdapter {
  platform = 'ZOMATO' as const;

  parseOrder(branchId: string, payload: any): NormalizedOrder {
    // Support either direct format or standard Zomato webhook schema
    const externalOrderId = String(payload.order_id || payload.orderId || payload.id || `ZOM-${Date.now()}`);
    const customerRaw = payload.customer || {};
    const customer = {
      name: customerRaw.name || payload.customer_name || 'Zomato Customer',
      phone: customerRaw.phone || customerRaw.mobile || payload.customer_phone || '9999999999',
      address: customerRaw.address || payload.delivery_address || 'Online Delivery',
    };

    const rawItems: any[] = payload.items || payload.order_items || [];
    const items: NormalizedOrderItem[] = rawItems.map((item) => ({
      name: item.name || item.item_name || 'Online Item',
      quantity: Number(item.quantity || item.qty || 1),
      price: Number(item.price || item.unit_price || 0),
      menuItemId: item.menu_item_id || item.menuItemId || undefined,
      instructions: item.instructions || item.special_notes || undefined,
    }));

    const itemTotal = items.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const packagingCharge = Number(payload.packaging_charge || payload.packagingCharge || 15);
    const deliveryCharge = Number(payload.delivery_charge || payload.deliveryCharge || 0);
    const taxes = Number(payload.taxes || payload.gst || Math.round(itemTotal * 0.05 * 100) / 100);
    const discount = Number(payload.discount || payload.promo_discount || 0);
    const grandTotal = Number(payload.grand_total || payload.total || (itemTotal + packagingCharge + deliveryCharge + taxes - discount));
    const platformCommission = Number(payload.commission || payload.platform_commission || Math.round(grandTotal * 0.18 * 100) / 100);

    return {
      platform: this.platform,
      externalOrderId,
      branchId,
      customer,
      items,
      itemTotal,
      packagingCharge,
      deliveryCharge,
      taxes,
      discount,
      grandTotal,
      platformCommission,
      orderTime: payload.created_at ? new Date(payload.created_at) : new Date(),
      rawPayload: payload,
    };
  }

  formatMenuForSync(menuItems: any[]) {
    return {
      source: 'ZOMATO_SYNC',
      outlet_id: 'auto',
      items: menuItems.map((item) => ({
        item_id: item.id,
        title: item.name,
        price: item.priceOverride ?? item.basePrice ?? item.base_price,
        food_type: item.foodType ?? item.food_type ?? 'veg',
        is_available: item.branchIsAvailable !== 0 && item.itemStatus !== 'inactive',
        category: item.categoryName ?? 'General',
      })),
      timestamp: new Date().toISOString(),
    };
  }
}

