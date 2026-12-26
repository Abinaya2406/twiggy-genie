import type { Request, Response } from "express";
import * as cartService from "./cart.service.js";

export async function getCart(req: Request, res: Response): Promise<void> {
  const cart = await cartService.buildCartView(req.user!.id);
  res.status(200).json({ cart });
}

export async function addItem(req: Request, res: Response): Promise<void> {
  const cart = await cartService.addItemToCart(req.user!.id, req.body);
  res.status(200).json({ cart });
}

export async function updateItem(req: Request, res: Response): Promise<void> {
  const cart = await cartService.updateCartItem(req.user!.id, req.params.menuItemId, req.body);
  res.status(200).json({ cart });
}

export async function removeItem(req: Request, res: Response): Promise<void> {
  const cart = await cartService.removeCartItem(req.user!.id, req.params.menuItemId);
  res.status(200).json({ cart });
}

export async function clear(req: Request, res: Response): Promise<void> {
  const cart = await cartService.clearCart(req.user!.id);
  res.status(200).json({ cart });
}

