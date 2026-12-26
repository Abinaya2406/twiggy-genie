import type { Request, Response } from "express";
import * as ordersService from "./orders.service.js";

export async function preview(req: Request, res: Response): Promise<void> {
  const previewResult = await ordersService.previewOrder(req.user!.id);
  res.status(200).json({ preview: previewResult });
}

export async function create(req: Request, res: Response): Promise<void> {
  const order = await ordersService.placeOrder(req.user!.id, req.body);
  res.status(201).json({ order });
}

export async function list(req: Request, res: Response): Promise<void> {
  const { page, limit } = req.query as unknown as { page: number; limit: number };
  const result = await ordersService.listUserOrders(req.user!.id, page, limit);
  res.status(200).json(result);
}

export async function getOne(req: Request, res: Response): Promise<void> {
  const order = await ordersService.getUserOrderById(req.user!.id, req.params.orderId);
  res.status(200).json({ order });
}

export async function tracking(req: Request, res: Response): Promise<void> {
  const trackingInfo = await ordersService.getUserOrderTracking(req.user!.id, req.params.orderId);
  res.status(200).json({ tracking: trackingInfo });
}

export async function updateDetails(req: Request, res: Response): Promise<void> {
  const order = await ordersService.editUserOrderAddress(
    req.user!.id,
    req.params.orderId,
    req.body.deliveryAddress
  );
  res.status(200).json({ order });
}

export async function cancel(req: Request, res: Response): Promise<void> {
  const order = await ordersService.cancelUserOrder(req.user!.id, req.params.orderId);
  res.status(200).json({ order });
}

export async function adminUpdateStatus(req: Request, res: Response): Promise<void> {
  const order = await ordersService.adminUpdateOrderStatus(
    req.params.orderId,
    req.body.status,
    req.body.note
  );
  res.status(200).json({ order });
}

