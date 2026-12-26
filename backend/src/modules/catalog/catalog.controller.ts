import type { Request, Response } from "express";
import * as catalogService from "./catalog.service.js";

export async function getFilters(_req: Request, res: Response): Promise<void> {
  const filters = await catalogService.getCatalogFilters();
  res.status(200).json({ filters });
}

export async function getRestaurants(req: Request, res: Response): Promise<void> {
  const result = await catalogService.listRestaurants(req.query as never);
  res.status(200).json(result);
}

export async function getRestaurant(req: Request, res: Response): Promise<void> {
  const restaurant = await catalogService.getRestaurantById(req.params.restaurantId);
  res.status(200).json({ restaurant });
}

export async function getRestaurantMenu(req: Request, res: Response): Promise<void> {
  const result = await catalogService.getRestaurantMenu(
    req.params.restaurantId,
    req.query as never,
    req.user?.id
  );
  res.status(200).json(result);
}

export async function getMenuItems(req: Request, res: Response): Promise<void> {
  const result = await catalogService.listMenuItems(req.query as never, req.user?.id);
  res.status(200).json(result);
}

export async function getMenuItem(req: Request, res: Response): Promise<void> {
  const item = await catalogService.getMenuItemById(req.params.itemId, req.user?.id);
  res.status(200).json({ item });
}

export async function createRestaurant(req: Request, res: Response): Promise<void> {
  const restaurant = await catalogService.createRestaurant(req.body);
  res.status(201).json({ restaurant });
}

export async function updateRestaurant(req: Request, res: Response): Promise<void> {
  const restaurant = await catalogService.updateRestaurant(req.params.restaurantId, req.body);
  res.status(200).json({ restaurant });
}

export async function deleteRestaurant(req: Request, res: Response): Promise<void> {
  await catalogService.removeRestaurant(req.params.restaurantId);
  res.status(200).json({ message: "Restaurant deleted." });
}

export async function createMenuItem(req: Request, res: Response): Promise<void> {
  const item = await catalogService.createMenuItem(req.params.restaurantId, req.body);
  res.status(201).json({ item });
}

export async function updateMenuItem(req: Request, res: Response): Promise<void> {
  const item = await catalogService.updateMenuItem(req.params.itemId, req.body);
  res.status(200).json({ item });
}

export async function deleteMenuItem(req: Request, res: Response): Promise<void> {
  await catalogService.removeMenuItem(req.params.itemId);
  res.status(200).json({ message: "Menu item deleted." });
}
